import { Injectable, signal, computed } from '@angular/core';
import { Checkpoint, RunStatus, PlannerFormValue, Decision } from '../models/domain.models';
import { computeGlobalScore, computeDecision } from '../scoring/scoring';

@Injectable({ providedIn: 'root' })
export class AppStateService {
  // Planner form
  readonly form = signal<PlannerFormValue>({
    gpxFile: null,
    startDatetime: '',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    averageSpeedKmh: 60,
    sampleDistanceKm: 50,
  });

  // Route geometry for map
  readonly routePoints = signal<Array<[number, number]>>([]);

  // Run state
  readonly runStatus = signal<RunStatus>('idle');
  readonly checkpoints = signal<Checkpoint[]>([]);
  readonly totalDistanceKm = signal<number>(0);
  readonly totalPoints = signal<number>(0);
  readonly errorMessage = signal<string | null>(null);

  // Selection
  readonly selectedCheckpointIndex = signal<number | null>(null);

  // Derived
  readonly processedCount = computed(() =>
    this.checkpoints().filter(c => c.status !== 'pending' && c.status !== 'loading').length
  );

  readonly failedCount = computed(() =>
    this.checkpoints().filter(c => c.status === 'unavailable').length
  );

  readonly globalScore = computed(() => computeGlobalScore(this.checkpoints()));

  readonly decision = computed<Decision>(() => computeDecision(this.globalScore()));

  readonly estimatedDurationHours = computed(() => {
    const pts = this.checkpoints();
    if (pts.length === 0) return 0;
    const last = pts[pts.length - 1];
    if (!last.eta) return 0;
    const first = pts[0];
    return (last.eta.getTime() - first.eta.getTime()) / 3600000;
  });

  // Preference: default speed persisted
  readonly preferredSpeed = signal<number>(
    parseInt(localStorage.getItem('rc_speed') ?? '60', 10) || 60
  );

  savePreferences(): void {
    localStorage.setItem('rc_speed', String(this.form().averageSpeedKmh));
    localStorage.setItem('rc_tz', this.form().timezone);
  }

  reset(): void {
    this.checkpoints.set([]);
    this.routePoints.set([]);
    this.runStatus.set('idle');
    this.errorMessage.set(null);
    this.selectedCheckpointIndex.set(null);
    this.totalDistanceKm.set(0);
    this.totalPoints.set(0);
  }

  selectCheckpoint(index: number | null): void {
    this.selectedCheckpointIndex.set(index);
  }
}
