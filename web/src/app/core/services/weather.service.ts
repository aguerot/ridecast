import { Injectable } from '@angular/core';
import { DateTime } from 'luxon';
import { computeScore2 } from '../scoring/scoring';

const WEATHER_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_CONCURRENCY = 4;
const MAX_RETRIES = 2;

interface CacheEntry {
  data: HourlyWeather;
  ts: number;
}

export interface HourlyWeather {
  time: string[];
  temperature_2m: number[];
  precipitation: number[];
  windspeed_10m: number[];
  elevation?: number;
}

export interface WeatherResult {
  temperatureC: number;
  precipitationMm: number;
  windKmh: number;
  score: number;
  elevationM?: number;
}

function cacheKey(lat: number, lon: number): string {
  // Exact coordinates to mirror the Python script as closely as possible.
  return `${lat.toFixed(6)}_${lon.toFixed(6)}`;
}

const cache = new Map<string, CacheEntry>();

async function fetchWithRetry(url: string, signal: AbortSignal, retries = MAX_RETRIES): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const resp = await fetch(url, { signal });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      return resp;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      if (attempt === retries) throw err;
      await new Promise(r => setTimeout(r, 500 * Math.pow(2, attempt)));
    }
  }
  throw new Error('Max retries exceeded');
}

async function fetchWeatherGrid(
  lat: number,
  lon: number,
  timezone: string,
  abortSignal: AbortSignal,
): Promise<HourlyWeather & { elevation?: number }> {
  const key = cacheKey(lat, lon);
  const cached = cache.get(key);
  if (cached && Date.now() - cached.ts < WEATHER_CACHE_TTL_MS) {
    return cached.data;
  }

  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', lat.toString());
  url.searchParams.set('longitude', lon.toString());
  url.searchParams.set('hourly', 'temperature_2m,precipitation,windspeed_10m');
  url.searchParams.set('timezone', timezone);
  url.searchParams.set('forecast_days', '7');

  const resp = await fetchWithRetry(url.toString(), abortSignal);
  const json = await resp.json();
  const data: HourlyWeather & { elevation?: number } = {
    time: json.hourly.time,
    temperature_2m: json.hourly.temperature_2m,
    precipitation: json.hourly.precipitation,
    windspeed_10m: json.hourly.windspeed_10m,
    elevation: json.elevation,
  };
  cache.set(key, { data, ts: Date.now() });
  return data;
}

function exactHourIndex(times: string[], etaIso: string, timezone: string): number {
  const target = DateTime.fromISO(etaIso).setZone(timezone).toFormat("yyyy-MM-dd'T'HH:00");
  return times.indexOf(target);
}

function exactOrFallbackIndex(times: string[], etaIso: string, timezone: string): number {
  const idx = exactHourIndex(times, etaIso, timezone);
  return idx >= 0 ? idx : 0;
}

const elevationCache = new Map<string, number>();

async function fetchElevation(lat: number, lon: number, signal: AbortSignal): Promise<number | undefined> {
  const key = cacheKey(lat, lon);
  
  // Check cache first
  if (elevationCache.has(key)) {
    return elevationCache.get(key);
  }

  try {
    const url = new URL('https://api.open-meteo.com/v1/elevation');
    url.searchParams.set('latitude', lat.toString());
    url.searchParams.set('longitude', lon.toString());

    const resp = await fetchWithRetry(url.toString(), signal);
    const json = await resp.json();
    
    const elevation = json.elevation?.[0];
    if (typeof elevation === 'number' && Number.isFinite(elevation)) {
      elevationCache.set(key, elevation);
      return elevation;
    }
  } catch {
    // Silently fail - elevation is optional
  }
  
  return undefined;
}

@Injectable({ providedIn: 'root' })
export class WeatherService {

  async fetchBatch(
    checkpoints: Array<{ lat: number; lon: number; etaIso: string; index: number; altitudeM?: number }>,
    timezone: string,
    ridingSpeedKmh: number,
    onProgress: (index: number, result: WeatherResult | null) => void,
    abortSignal: AbortSignal,
  ): Promise<void> {
    // Bounded concurrency pool
    const queue = [...checkpoints];
    const running = new Set<Promise<void>>();

    const runNext = async (): Promise<void> => {
      const item = queue.shift();
      if (!item) return;

      const task = (async () => {
        try {
          if (abortSignal.aborted) { onProgress(item.index, null); return; }
          const response = await fetchWeatherGrid(item.lat, item.lon, timezone, abortSignal);
          const times = response.time;

          const idx = exactOrFallbackIndex(times, item.etaIso, timezone);
          const temp = response.temperature_2m[idx];
          const wind = response.windspeed_10m[idx];
          const rain = response.precipitation[idx];

          // Resolve altitude with fallback chain:
          // 1. GPX altitude (from parseGpx)
          // 2. Forecast elevation (from weather API)
          // 3. Fetch elevation API if neither available
          let elevationM = item.altitudeM ?? response.elevation;
          if (elevationM === undefined) {
            elevationM = await fetchElevation(item.lat, item.lon, abortSignal);
          }

          const score = computeScore2(rain, wind, temp, ridingSpeedKmh);
          onProgress(item.index, {
            temperatureC: temp,
            precipitationMm: rain,
            windKmh: wind,
            score,
            elevationM,
          });
        } catch {
          onProgress(item.index, null);
        }
      })();

      running.add(task);
      task.finally(() => {
        running.delete(task);
      });
    };

    // Fill up to MAX_CONCURRENCY and keep feeding
    const pump = async (): Promise<void> => {
      while (queue.length > 0 || running.size > 0) {
        while (running.size < MAX_CONCURRENCY && queue.length > 0) {
          await runNext();
        }
        if (running.size > 0) {
          await Promise.race(running);
        }
      }
    };

    await pump();
  }
}
