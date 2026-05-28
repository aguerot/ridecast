/** GPX parser Web Worker — runs off the main thread */

const SAMPLE_DISTANCE_KM = 10;
const MAX_FILE_BYTES = 15 * 1024 * 1024;

import { parseGpxTrackPoints } from '../utils/gpx-parser';

export interface WorkerInput {
  gpxText: string;
  startIso: string;         // ISO string in chosen timezone
  averageSpeedKmh: number;
  sampleDistanceKm: number;
}

export interface WorkerPoint {
  index: number;
  lat: number;
  lon: number;
  distanceKm: number;
  etaIso: string;
  altitudeM?: number;
}

export type WorkerOutput =
  | { ok: true; points: WorkerPoint[]; totalDistanceKm: number }
  | { ok: false; error: string };

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) *
    Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function parseGpx(xml: string): Array<[number, number, number | undefined]> {
  const parsed = parseGpxTrackPoints(xml);
  if (!parsed.hasTrackPoints) {
    throw new Error('GPX XML parse error');
  }

  return parsed.points;
}

function sample(
  points: Array<[number, number, number | undefined]>,
  startMs: number,
  speedKmh: number,
  sampleDistanceKm: number,
): WorkerPoint[] {
  const sampled: WorkerPoint[] = [];
  let totalDist = 0;
  let nextSample = 0;
  let idx = 0;

  for (let i = 1; i < points.length; i++) {
    const [lat1, lon1] = points[i - 1];
    const [lat2, lon2, ele2] = points[i];
    totalDist += haversineKm(lat1, lon1, lat2, lon2);

    if (totalDist >= nextSample) {
      const travelHours = totalDist / speedKmh;
      const etaMs = startMs + travelHours * 3600000;
      sampled.push({
        index: idx++,
        lat: lat2,
        lon: lon2,
        distanceKm: Math.round(totalDist * 10) / 10,
        etaIso: new Date(etaMs).toISOString(),
        altitudeM: ele2,
      });
      nextSample += sampleDistanceKm;
    }
  }

  return sampled;
}

self.onmessage = (event: MessageEvent<WorkerInput>) => {
  try {
    const { gpxText, startIso, averageSpeedKmh } = event.data;
    const sampleDistanceKm = Math.min(100, Math.max(10, event.data.sampleDistanceKm || SAMPLE_DISTANCE_KM));

    if (gpxText.length > MAX_FILE_BYTES * 2) {
      self.postMessage({ ok: false, error: 'GPX file is too large.' } satisfies WorkerOutput);
      return;
    }

    const points = parseGpx(gpxText);

    if (points.length < 2) {
      self.postMessage({ ok: false, error: 'GPX file must contain at least 2 valid track points.' } satisfies WorkerOutput);
      return;
    }

    const startMs = new Date(startIso).getTime();
    const sampled = sample(points, startMs, averageSpeedKmh, sampleDistanceKm);

    let totalDist = 0;
    for (let i = 1; i < points.length; i++) {
      const [lat1, lon1] = points[i - 1];
      const [lat2, lon2] = points[i];
      totalDist += haversineKm(lat1, lon1, lat2, lon2);
    }

    self.postMessage({
      ok: true,
      points: sampled,
      totalDistanceKm: Math.round(totalDist * 10) / 10,
    } satisfies WorkerOutput);
  } catch (err: unknown) {
    self.postMessage({
      ok: false,
      error: err instanceof Error ? err.message : 'Unknown GPX processing error.',
    } satisfies WorkerOutput);
  }
};
