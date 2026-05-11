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

COLUMN_ORDER = [
	'km',
	'latlon',
	'eta',
	'alt',
	'wxdist',
	'temp',
	'rain',
	'wind',
	'score',
]

COLUMN_LABELS = {
	'km': 'KM',
	'latlon': 'Lat/Lon',
	'eta': 'ETA',
	'alt': 'Alt',
	'wxdist': 'WX dist',
	'temp': 'Temp',
	'rain': 'Rain',
	'wind': 'Wind',
	'score': 'Score',
}

# -------------------------------------------------------------------
# Models
# -------------------------------------------------------------------


@dataclass
class RoutePoint:
	lat: float
	lon: float
	altitude_m: float | None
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

	parser.add_argument(
		'--hide-columns',
		default='',
		help=(
			'Comma-separated output columns to hide. '
			'Available: '
			'km,latlon,eta,alt,wxdist,temp,rain,wind,score'
		),
	)

	return parser.parse_args()


def parse_hidden_columns(value: str) -> set[str]:
	if not value.strip():
		return set()

	return {
		part.strip().lower()
		for part in value.split(',')
		if part.strip()
	}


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
) -> list[tuple[float, float, float | None]]:
	with open(path, 'r', encoding='utf-8') as file:
		gpx = gpxpy.parse(file)

	points: list[tuple[float, float, float | None]] = []

	for track in gpx.tracks:
		for segment in track.segments:
			for point in segment.points:
				points.append(
					(
						point.latitude,
						point.longitude,
						point.elevation,
					)
				)

	return points


def sample_route(
	points: list[tuple[float, float, float | None]],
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
					altitude_m=curr[2],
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


def forecast_source_distance_km(
	forecast: dict,
	point_lat: float,
	point_lon: float,
) -> float | None:
	api_lat = forecast.get('latitude')
	api_lon = forecast.get('longitude')

	if not isinstance(api_lat, (int, float)):
		return None

	if not isinstance(api_lon, (int, float)):
		return None

	return haversine_km(
		point_lat,
		point_lon,
		float(api_lat),
		float(api_lon),
	)


def resolve_altitude_m(
	gpx_altitude_m: float | None,
	forecast: dict,
) -> float | None:
	if gpx_altitude_m is not None:
		return gpx_altitude_m

	forecast_elevation = forecast.get('elevation')

	if isinstance(forecast_elevation, (int, float)):
		return float(forecast_elevation)

	return None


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

def compute_score2(
	rain_mm: float,
	wind_kmh: float,
	temp_c: float,
	riding_speed_kmh: float = 75,
) -> int:
	"""
	Rider-centric scoring model.

	100 = excellent riding
	70  = annoying but acceptable
	50  = tiring / uncomfortable
	30  = difficult
	0   = miserable / dangerous

	Main principles:
	- cold + wet is multiplicative
	- wind chill matters more than ambient temp
	- moderate rain is acceptable in warm weather
	- sustained strong wind increases fatigue
	"""

	score = 100.0

	# ---------------------------------------------------------
	# Wind chill
	# ---------------------------------------------------------

	effective_wind = max(
		wind_kmh,
		riding_speed_kmh,
	)

	felt_temp = (
		13.12
		+ 0.6215 * temp_c
		- 11.37 * (effective_wind**0.16)
		+ 0.3965
		* temp_c
		* (effective_wind**0.16)
	)

	# ---------------------------------------------------------
	# Rain penalty
	# ---------------------------------------------------------

	if rain_mm >= 0.1:
		score -= 4

	if rain_mm >= 0.3:
		score -= 6

	if rain_mm >= 1.0:
		score -= 15

	if rain_mm >= 3.0:
		score -= 25

	if rain_mm >= 6.0:
		score -= 40

	# ---------------------------------------------------------
	# Wind penalty
	# ---------------------------------------------------------

	if wind_kmh >= 35:
		score -= 5

	if wind_kmh >= 50:
		score -= 10

	if wind_kmh >= 70:
		score -= 20

	if wind_kmh >= 90:
		score -= 35

	# ---------------------------------------------------------
	# Felt temperature penalty
	# ---------------------------------------------------------

	if felt_temp < 10:
		score -= 5

	if felt_temp < 5:
		score -= 10

	if felt_temp < 0:
		score -= 20

	if felt_temp < -5:
		score -= 35

	# ---------------------------------------------------------
	# Cold + wet amplification
	# ---------------------------------------------------------

	if felt_temp < 8 and rain_mm > 0.2:
		score -= 10

	if felt_temp < 5 and rain_mm > 0.5:
		score -= 20

	if felt_temp < 2 and rain_mm > 1.0:
		score -= 35

	# ---------------------------------------------------------
	# Hot weather fatigue
	# ---------------------------------------------------------

	if temp_c > 32:
		score -= 5

	if temp_c > 36:
		score -= 15

	# ---------------------------------------------------------
	# Clamp
	# ---------------------------------------------------------

	return max(
		0,
		min(100, round(score)),
	)

# -------------------------------------------------------------------
# Main
# -------------------------------------------------------------------


def main() -> None:
	args = parse_args()
	hidden_columns = parse_hidden_columns(
		args.hide_columns
	)

	unknown_columns = sorted(
		hidden_columns - set(COLUMN_ORDER)
	)

	if unknown_columns:
		console.print(
			'[red]Unknown column(s) in --hide-columns:[/red] '
			f"{', '.join(unknown_columns)}"
		)
		return

	visible_columns = [
		column
		for column in COLUMN_ORDER
		if column not in hidden_columns
	]

	if not visible_columns:
		console.print(
			'[red]All columns are hidden. Keep at least one visible column.[/red]'
		)
		return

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

	for column in visible_columns:
		table.add_column(
			COLUMN_LABELS[column]
		)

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

			wx_dist_km = forecast_source_distance_km(
				forecast,
				point.lat,
				point.lon,
			)

			wx_dist_text = (
				f'{wx_dist_km:.1f} km'
				if wx_dist_km is not None
				else 'N/A'
			)

			altitude_m = resolve_altitude_m(
				point.altitude_m,
				forecast,
			)

			alt_text = (
				f'{altitude_m:.0f} m'
				if altitude_m is not None
				else 'N/A'
			)

			score = compute_score2(
				rain_mm= rain,
				wind_kmh=wind,
				temp_c=temp,
    			riding_speed_kmh=args.speed,
			)

			scores.append(score)

			row_values = {
				'km': str(point.distance_km),
				'latlon': f'{point.lat:.5f}, {point.lon:.5f}',
				'eta': point.eta.strftime('%H:%M'),
				'alt': alt_text,
				'wxdist': wx_dist_text,
				'temp': f'{temp:.1f}°C',
				'rain': f'{rain:.1f} mm',
				'wind': f'{wind:.0f} km/h',
				'score': str(score),
			}

			table.add_row(
				*[row_values[column] for column in visible_columns],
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