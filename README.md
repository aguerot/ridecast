# RideCast

RideCast is a command-line weather assistant for motorcycle road trips.
It reads a GPX track, samples points along the route, fetches hourly forecast data, and computes a simple ride score to help decide whether conditions are favorable.

The current score uses:
- Precipitation forecast
- Wind speed forecast
- Temperature forecast

Results are rendered progressively in the terminal while data is being fetched.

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

## What the Output Means

- KM: Distance from start for sampled point
- ETA: Estimated arrival time at that point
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
