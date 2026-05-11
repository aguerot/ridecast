from __future__ import annotations

import argparse
import math
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta, timezone
from io import BytesIO
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import gpxpy
import mercantile
import requests
from PIL import Image
from rich.console import Console
from rich.live import Live
from rich.table import Table

console = Console()

# -------------------------------------------------------------------
# Timezone handling
# -------------------------------------------------------------------

try:
	TZ = ZoneInfo('Europe/Paris')

except ZoneInfoNotFoundError:
	console.print(
		'[yellow]tzdata missing -> fallback UTC[/yellow]'
	)

	TZ = timezone.utc

# -------------------------------------------------------------------
# Config
# -------------------------------------------------------------------

RADAR_ZOOM = 8
SAMPLE_DISTANCE_KM = 10
RADAR_MAX_FRAME_AGE_MINUTES = 20

# -------------------------------------------------------------------
# Models
# -------------------------------------------------------------------


@dataclass
class RoutePoint:
	lat: float
	lon: float
	distance_km: float
	eta: datetime


@dataclass
class RadarFrame:
	time_unix: int
	path: str


# -------------------------------------------------------------------
# CLI
# -------------------------------------------------------------------


def parse_args() -> argparse.Namespace:
	parser = argparse.ArgumentParser()

	parser.add_argument(
		'gpx_file',
		help='Path to GPX file',
	)

	parser.add_argument(
		'--start',
		required=True,
		help=(
			'Departure datetime '
			'(examples: '
			'2026-05-14T09:00, '
			'2026-05-14T09:00+02:00, '
			'2026-05-14T07:00Z)'
		),
	)

	parser.add_argument(
		'--speed',
		type=float,
		default=75,
		help='Average speed km/h',
	)

	return parser.parse_args()


# -------------------------------------------------------------------
# Time helpers
# -------------------------------------------------------------------


def parse_departure_time(
	value: str,
) -> datetime:
	"""
	Parses ISO datetime safely.

	Naive datetime:
		Assumed Europe/Paris local time.

	Aware datetime:
		Preserved then normalized to Europe/Paris.
	"""

	dt = datetime.fromisoformat(value)

	if dt.tzinfo is None:
		dt = dt.replace(
			tzinfo=TZ
		)

	return dt.astimezone(TZ)


# -------------------------------------------------------------------
# Geometry
# -------------------------------------------------------------------


def haversine_km(
	lat1: float,
	lon1: float,
	lat2: float,
	lon2: float,
) -> float:
	r = 6371

	dlat = math.radians(lat2 - lat1)
	dlon = math.radians(lon2 - lon1)

	a = (
		math.sin(dlat / 2) ** 2
		+ math.cos(math.radians(lat1))
		* math.cos(math.radians(lat2))
		* math.sin(dlon / 2) ** 2
	)

	return 2 * r * math.asin(math.sqrt(a))


# -------------------------------------------------------------------
# GPX
# -------------------------------------------------------------------


def load_gpx_points(
	path: str,
) -> list[tuple[float, float]]:
	with open(path, 'r', encoding='utf-8') as file:
		gpx = gpxpy.parse(file)

	points: list[tuple[float, float]] = []

	for track in gpx.tracks:
		for segment in track.segments:
			for point in segment.points:
				points.append(
					(
						point.latitude,
						point.longitude,
					)
				)

	return points


def sample_route(
	points: list[tuple[float, float]],
	departure_time: datetime,
	average_speed_kmh: float,
) -> list[RoutePoint]:
	sampled: list[RoutePoint] = []

	total_distance = 0.0
	next_sample = 0.0

	for index in range(1, len(points)):
		prev = points[index - 1]
		curr = points[index]

		dist = haversine_km(
			prev[0],
			prev[1],
			curr[0],
			curr[1],
		)

		total_distance += dist

		if total_distance >= next_sample:
			travel_hours = (
				total_distance / average_speed_kmh
			)

			eta = departure_time + timedelta(
				hours=travel_hours
			)

			sampled.append(
				RoutePoint(
					lat=curr[0],
					lon=curr[1],
					distance_km=round(total_distance, 1),
					eta=eta,
				)
			)

			next_sample += SAMPLE_DISTANCE_KM

	return sampled


# -------------------------------------------------------------------
# Weather forecast
# -------------------------------------------------------------------


def fetch_forecast(
	lat: float,
	lon: float,
) -> dict:
	url = 'https://api.open-meteo.com/v1/forecast'

	params = {
		'latitude': lat,
		'longitude': lon,
		'hourly': [
			'temperature_2m',
			'precipitation',
			'windspeed_10m',
		],
		'timezone': 'Europe/Paris',
	}

	response = requests.get(
		url,
		params=params,
		timeout=20,
	)

	response.raise_for_status()

	return response.json()


def closest_hour_index(
	hourly_times: list[str],
	target: datetime,
) -> int:
	target_local = target.astimezone(TZ)

	target_str = target_local.strftime(
		'%Y-%m-%dT%H:00'
	)

	for index, value in enumerate(hourly_times):
		if value == target_str:
			return index

	return 0


# -------------------------------------------------------------------
# RainViewer radar
# -------------------------------------------------------------------


def fetch_rainviewer_frames() -> list[RadarFrame]:
	url = (
		'https://api.rainviewer.com/public/weather-maps.json'
	)

	response = requests.get(
		url,
		headers={
			'Cache-Control': 'no-cache',
			'Pragma': 'no-cache',
		},
		timeout=20,
	)

	response.raise_for_status()

	data = response.json()

	frames: list[RadarFrame] = []

	for key in ('past', 'nowcast'):
		for frame in data.get('radar', {}).get(key, []):
			time_unix = frame.get('time')
			path = frame.get('path')

			if isinstance(time_unix, int) and isinstance(path, str):
				frames.append(
					RadarFrame(
						time_unix=time_unix,
						path=path,
					)
				)

	if not frames:
		raise RuntimeError(
			'No RainViewer radar frames available'
		)

	frames.sort(key=lambda frame: frame.time_unix)

	return frames


def select_rainviewer_frame(
	frames: list[RadarFrame],
	target_time: datetime,
) -> RadarFrame | None:
	target_unix = int(
		target_time
		.astimezone(UTC)
		.timestamp()
	)

	closest = min(
		frames,
		key=lambda frame: abs(
			frame.time_unix - target_unix
		),
	)

	max_age_seconds = (
		RADAR_MAX_FRAME_AGE_MINUTES * 60
	)

	if (
		abs(
			closest.time_unix - target_unix
		)
		> max_age_seconds
	):
		return None

	return closest


def latlon_to_tile_pixel(
	lat: float,
	lon: float,
	zoom: int,
) -> tuple[int, int, int, int]:
	tile = mercantile.tile(
		lon,
		lat,
		zoom,
	)

	n = 2**zoom

	x = (lon + 180.0) / 360.0 * n

	lat_rad = math.radians(lat)

	y = (
		1.0
		- math.asinh(
			math.tan(lat_rad)
		) / math.pi
	) / 2.0 * n

	pixel_x = int((x - tile.x) * 256)
	pixel_y = int((y - tile.y) * 256)

	return (
		tile.x,
		tile.y,
		pixel_x,
		pixel_y,
	)


def rainviewer_color_to_dbz(
	r: int,
	g: int,
	b: int,
) -> float:
	"""
	Approximate mapping from RainViewer color palette
	to radar reflectivity.
	"""

	brightness = (r + g + b) / 3

	if brightness < 40:
		return 55

	if brightness < 80:
		return 45

	if brightness < 120:
		return 35

	if brightness < 160:
		return 25

	if brightness < 200:
		return 15

	return 5


def fetch_radar_intensity(
	lat: float,
	lon: float,
	frame_path: str,
	frame_time_unix: int,
) -> float:
	tile_x, tile_y, pixel_x, pixel_y = (
		latlon_to_tile_pixel(
			lat,
			lon,
			RADAR_ZOOM,
		)
	)

	tile_url = (
		f'https://tilecache.rainviewer.com'
		f'{frame_path}/256/'
		f'{RADAR_ZOOM}/'
		f'{tile_x}/'
		f'{tile_y}/'
		f'2/1_1.png'
		f'?ts={frame_time_unix}'
	)

	response = requests.get(
		tile_url,
		timeout=20,
	)

	response.raise_for_status()

	image = Image.open(
		BytesIO(response.content)
	).convert('RGBA')

	r, g, b, a = image.getpixel(
		(pixel_x, pixel_y)
	)

	if a == 0:
		return 0.0

	return rainviewer_color_to_dbz(
		r,
		g,
		b,
	)


# -------------------------------------------------------------------
# Scoring
# -------------------------------------------------------------------


def compute_score(
	rain_mm: float,
	wind: float,
	temp: float,
) -> int:
	score = 100

	# Forecast rain
	score -= rain_mm * 8

	# Wind
	if wind > 70:
		score -= 35

	elif wind > 50:
		score -= 20

	elif wind > 35:
		score -= 10

	# Cold
	if temp < 5:
		score -= 20

	elif temp < 10:
		score -= 10

	return max(0, int(score))


def decision(global_score: float) -> str:
	if global_score >= 75:
		return 'GO ✅'

	if global_score >= 55:
		return 'BORDERLINE ⚠️'

	return 'NO GO ❌'


# -------------------------------------------------------------------
# Main
# -------------------------------------------------------------------


def main() -> None:
	args = parse_args()

	departure_time = parse_departure_time(
		args.start
	)

	console.print(
		f'[dim]Departure: '
		f'{departure_time.isoformat()} '
		f'({departure_time.astimezone(UTC).isoformat()} UTC)'
		f'[/dim]'
	)

	points = load_gpx_points(
		args.gpx_file
	)

	route = sample_route(
		points,
		departure_time,
		args.speed,
	)

	table = Table(
		title='RideCast Forecast'
	)

	table.add_column('KM')
	table.add_column('ETA')
	table.add_column('Temp')
	table.add_column('Rain')
	table.add_column('Wind')
	table.add_column('Score')

	scores: list[int] = []
	total_points = len(route)

	with Live(
		table,
		console=console,
		refresh_per_second=6,
	) as live:
		for index, point in enumerate(route, start=1):
			forecast = fetch_forecast(
				point.lat,
				point.lon,
			)

			index_hour = closest_hour_index(
				forecast['hourly']['time'],
				point.eta,
			)

			temp = forecast['hourly'][
				'temperature_2m'
			][index_hour]

			rain = forecast['hourly'][
				'precipitation'
			][index_hour]

			wind = forecast['hourly'][
				'windspeed_10m'
			][index_hour]

			score = compute_score(
				rain,
				wind,
				temp,
			)

			scores.append(score)

			table.add_row(
				str(point.distance_km),
				point.eta.strftime('%H:%M'),
				f'{temp:.1f}°C',
				f'{rain:.1f} mm',
				f'{wind:.0f} km/h',
				str(score),
			)

			table.title = (
				f'RideCast Forecast '
				f'({index}/{total_points})'
			)

			live.update(table)

	table.title = 'RideCast Forecast'

	if not scores:
		console.print(
			'[yellow]No sampled route points found.[/yellow]'
		)
		return

	global_score = sum(scores) / len(scores)

	console.print(
		f'\nGlobal score: '
		f'[bold]{global_score:.1f}[/bold]'
	)

	console.print(
		f'Decision: '
		f'[bold]{decision(global_score)}[/bold]'
	)


if __name__ == '__main__':
	main()