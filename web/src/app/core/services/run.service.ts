import { Injectable, signal } from '@angular/core';
import { DateTime } from 'luxon';
import { AppStateService } from '../state/app-state.service';
import { WeatherService } from './weather.service';
import { Checkpoint } from '../models/domain.models';
import { WorkerInput, WorkerOutput } from '../workers/gpx.worker';

@Injectable({ providedIn: 'root' })
export class RunService {
  private abortController: AbortController | null = null;

  constructor(
    private state: AppStateService,
    private weather: WeatherService,
  ) {}

  async start(gpxText: string, rawPoints: Array<[number, number, number | undefined]>): Promise<void> {
    const form = this.state.form();
    if (!form.startDatetime) return;

    this.abortController = new AbortController();
    const signal = this.abortController.signal;

    this.state.runStatus.set('processing');
    this.state.errorMessage.set(null);
    this.state.checkpoints.set([]);
    // For map display, only use lat/lon
    this.state.routePoints.set(rawPoints.map(p => [p[0], p[1]] as [number, number]));

    // Parse GPX in worker
    const worker = new Worker(
      new URL('../workers/gpx.worker', import.meta.url),
      { type: 'module' }
    );

    const workerResult = await new Promise<WorkerOutput>((resolve) => {
      worker.onmessage = (e: MessageEvent<WorkerOutput>) => {
        resolve(e.data);
        worker.terminate();
      };
      worker.onerror = () => {
        resolve({ ok: false, error: 'GPX worker failed.' });
        worker.terminate();
      };

      const input: WorkerInput = {
        gpxText,
        startIso: DateTime.fromISO(form.startDatetime, { zone: form.timezone }).toISO() ?? new Date(form.startDatetime).toISOString(),
        averageSpeedKmh: form.averageSpeedKmh,
        sampleDistanceKm: form.sampleDistanceKm,
      };
      worker.postMessage(input);
    });

    if (!workerResult.ok) {
      this.state.runStatus.set('error');
      this.state.errorMessage.set('error' in workerResult ? workerResult.error : 'Unknown error');
      return;
    }

    const { points, totalDistanceKm } = workerResult;

    // Initialize pending checkpoints
    const checkpoints: Checkpoint[] = points.map(p => ({
      index: p.index,
      lat: p.lat,
      lon: p.lon,
      distanceKm: p.distanceKm,
      eta: new Date(p.etaIso),
      altitudeM: p.altitudeM,
      weather: null,
      status: 'pending',
    }));

    this.state.checkpoints.set([...checkpoints]);
    this.state.totalDistanceKm.set(totalDistanceKm);
    this.state.totalPoints.set(checkpoints.length);

    if (signal.aborted) { this.state.runStatus.set('idle'); return; }

    // Progressive weather fetch
    const inputs = points.map(p => ({ lat: p.lat, lon: p.lon, etaIso: p.etaIso, index: p.index, altitudeM: p.altitudeM }));

    // Mark all as loading
    this.state.checkpoints.update(cps => cps.map(c => ({ ...c, status: 'loading' })));

    await this.weather.fetchBatch(inputs, form.timezone, form.averageSpeedKmh, (index, result) => {
      this.state.checkpoints.update(cps => {
        const updated = [...cps];
        if (result) {
          // Merge altitude: prefer GPX altitude, fall back to API elevation
          const resolvedAltitude = updated[index].altitudeM ?? result.elevationM;
          updated[index] = {
            ...updated[index],
            altitudeM: resolvedAltitude,
            weather: { ...result, status: 'ok' },
            status: 'ok',
          };
        } else {
          updated[index] = {
            ...updated[index],
            status: 'unavailable',
          };
        }
        return updated;
      });
    }, signal);

    if (!signal.aborted) {
      this.state.savePreferences();
      this.state.runStatus.set('done');
    }
  }

  cancel(): void {
    this.abortController?.abort();
    this.state.runStatus.set('idle');
  }

  async retryFailed(): Promise<void> {
    const form = this.state.form();
    if (!form.startDatetime) return;

    const failed = this.state.checkpoints()
      .filter(c => c.status === 'unavailable')
      .map(c => ({ lat: c.lat, lon: c.lon, etaIso: c.eta.toISOString(), index: c.index, altitudeM: c.altitudeM }));

    if (failed.length === 0) return;

    this.abortController = new AbortController();
    const signal = this.abortController.signal;
    this.state.runStatus.set('processing');

    // Mark failed as loading
    this.state.checkpoints.update(cps =>
      cps.map(c => c.status === 'unavailable' ? { ...c, status: 'loading' } : c)
    );

    await this.weather.fetchBatch(failed, form.timezone, form.averageSpeedKmh, (index, result) => {
      this.state.checkpoints.update(cps => {
        const updated = [...cps];
        if (result) {
          const resolvedAltitude = updated[index].altitudeM ?? result.elevationM;
          updated[index] = {
            ...updated[index],
            altitudeM: resolvedAltitude,
            weather: { ...result, status: 'retried' },
            status: 'retried'
          };
        } else {
          updated[index] = { ...updated[index], status: 'unavailable' };
        }
        return updated;
      });
    }, signal);

    this.state.runStatus.set('done');
  }
}
