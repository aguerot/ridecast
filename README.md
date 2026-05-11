# RideCast

RideCast is a command-line weather assistant for motorcycle road trips.
It reads a GPX track, samples points along the route, fetches hourly forecast data, and computes a simple ride score to help decide whether conditions are favorable.

The current score uses:

- Precipitation forecast
- Wind speed forecast
- Temperature forecast

Results are rendered progressively in the terminal while data is being fetched.

## Scoring Algorithm

RideCast currently uses a rider-centric score (`compute_score2`) for each sampled checkpoint.

- Score starts at 100.
- Penalties are cumulative.
- Final score is rounded and clamped to the range 0-100.

### 1) Wind chill (felt temperature)

The model computes felt temperature from ambient temperature and an effective wind:

- effective wind = `max(forecast wind, riding speed)`
- default riding speed is 75 km/h (or `--speed` value)

Formula used:

```text
felt_temp = 13.12
            + 0.6215 * temp_c
            - 11.37 * (effective_wind ** 0.16)
            + 0.3965 * temp_c * (effective_wind ** 0.16)
```

### 2) Rain penalties (mm/h)

- `>= 0.1` -> `-4`
- `>= 0.3` -> `-6`
- `>= 1.0` -> `-15`
- `>= 3.0` -> `-25`
- `>= 6.0` -> `-40`

### 3) Wind penalties (km/h)

- `>= 35` -> `-5`
- `>= 50` -> `-10`
- `>= 70` -> `-20`
- `>= 90` -> `-35`

### 4) Felt temperature penalties (deg C)

- `< 10` -> `-5`
- `< 5` -> `-10`
- `< 0` -> `-20`
- `< -5` -> `-35`

### 5) Cold + wet amplification

Extra penalties when bad conditions combine:

- felt temp `< 8` and rain `> 0.2` -> `-10`
- felt temp `< 5` and rain `> 0.5` -> `-20`
- felt temp `< 2` and rain `> 1.0` -> `-35`

### 6) Hot weather fatigue

- temp `> 32` -> `-5`
- temp `> 36` -> `-15`

### 7) Interpretation bands

Per-checkpoint score meaning:

- 100: excellent riding
- 70: annoying but acceptable
- 50: tiring / uncomfortable
- 30: difficult
- 0: miserable / dangerous

Trip-level decision uses average checkpoint score:

- `>= 75` -> `GO`
- `>= 55` -> `BORDERLINE`
- `< 55` -> `NO GO`

## Requirements

- Python 3.14+
- Internet access (for Open-Meteo API calls)

## Installation

### Option 1: using uv (recommended)

```powershell
uv sync
```

### Option 2: using venv + pip

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e .
```

## Usage

Run the tool with a GPX file, departure time, and optional average speed.

```powershell
.\.venv\Scripts\python.exe .\ridecast.py .\trace.gpx --start 2026-05-10T09:00 --speed 75
```

Arguments:

- gpx_file: Path to GPX file
- --start: Departure datetime in local format YYYY-MM-DDTHH:MM
- --speed: Average speed in km/h (default: 75)
- --hide-columns: Comma-separated output columns to hide
  (available keys: km, latlon, eta, alt, wxdist, temp, rain, wind, score)

Example with hidden columns:

```powershell
.\.venv\Scripts\python.exe .\ridecast.py .\trace.gpx --start 2026-05-10T09:00 --speed 75 --hide-columns wxdist,alt
```

## What the Output Means

- KM: Distance from start for sampled point
- Lat/Lon: Route checkpoint coordinates for quick map lookup
- ETA: Estimated arrival time at that point
- Alt: GPX waypoint altitude when available, otherwise forecast terrain elevation
- WX dist: Distance between route checkpoint and Open-Meteo forecast source point
- Temp: Forecast temperature
- Rain: Forecast precipitation
- Wind: Forecast wind speed
- Score: Point-based riding suitability score (0-100)

At the end, RideCast prints:

- Global score: Average of all sampled-point scores
- Decision: GO, BORDERLINE, or NO GO

## Notes

- Sampling distance is currently fixed at 10 km between points.
- Timezone defaults to Europe/Paris.
- If no route points are sampled, the tool exits gracefully.
