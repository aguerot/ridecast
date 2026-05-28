import { Component, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AppStateService } from '../../core/state/app-state.service';
import { RunService } from '../../core/services/run.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { parseGpxTrackPoints } from '../../core/utils/gpx-parser';

const TIMEZONES = [
  'Europe/Paris',
  'Europe/London',
  'Europe/Madrid',
  'Europe/Berlin',
  'Europe/Rome',
  'America/New_York',
  'America/Los_Angeles',
  'Asia/Tokyo',
  'UTC',
];

@Component({
  selector: 'app-planner',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './planner.component.html',
  styleUrl: './planner.component.scss',
})
export class PlannerComponent {
  private state = inject(AppStateService);
  private run = inject(RunService);
  readonly i18n = inject(I18nService);

  readonly t = this.i18n.t;

  readonly timezones = TIMEZONES;
  readonly isDragging = signal(false);
  readonly validationError = signal<string | null>(null);

  readonly form = this.state.form;
  readonly runStatus = this.state.runStatus;
  readonly runtimeError = this.state.errorMessage;
  readonly processedCount = this.state.processedCount;
  readonly totalPoints = this.state.totalPoints;
  readonly failedCount = this.state.failedCount;

  readonly isProcessing = computed(() => this.runStatus() === 'processing');
  readonly gpxReady = signal(false);
  readonly canRun = computed(() => this.gpxReady() && !!this.form().startDatetime && !this.isProcessing());

  // Raw points store for map — needed by RunService
  private rawPoints = signal<Array<[number, number, number | undefined]>>([]);
  private gpxText = signal('');

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(true);
  }

  onDragLeave(): void {
    this.isDragging.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(false);
    const file = event.dataTransfer?.files[0];
    if (file) this.handleFile(file);
  }

  onFileChange(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) this.handleFile(file);
  }

  private handleFile(file: File): void {
    this.validationError.set(null);
    this.state.errorMessage.set(null);

    if (!file.name.toLowerCase().endsWith('.gpx')) {
      this.validationError.set(this.t().errorGpxInvalidType);
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      this.validationError.set(this.t().errorGpxTooLarge);
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      this.gpxText.set(e.target?.result as string);
      try {
        const points = this.extractRawPoints(this.gpxText());
        this.rawPoints.set(points);
        this.gpxReady.set(points.length >= 2);
        if (points.length < 2) {
          this.validationError.set(this.t().errorGpxTooFewPoints);
        }
      } catch {
        this.gpxReady.set(false);
        this.validationError.set(this.t().errorGpxMalformed);
      }
    };
    reader.readAsText(file);

    this.state.form.update(f => ({ ...f, gpxFile: file }));
  }

  private extractRawPoints(xml: string): Array<[number, number, number | undefined]> {
    const parsed = parseGpxTrackPoints(xml);
    if (!parsed.hasTrackPoints) {
      throw new Error('Malformed GPX XML');
    }
    return parsed.points;
  }

  updateSpeed(value: string): void {
    this.state.form.update(f => ({ ...f, averageSpeedKmh: parseFloat(value) || 75 }));
  }

  updateSamplingDistance(value: string): void {
    this.state.form.update(f => ({ ...f, sampleDistanceKm: parseInt(value, 10) || 10 }));
  }

  updateStart(value: string): void {
    this.state.form.update(f => ({ ...f, startDatetime: value }));
  }

  updateTimezone(value: string): void {
    this.state.form.update(f => ({ ...f, timezone: value }));
  }

  async onRun(): Promise<void> {
    this.validationError.set(null);
    this.state.errorMessage.set(null);

    if (!this.gpxText()) {
      this.validationError.set(this.t().errorGpxRequired);
      return;
    }
    if (!this.form().startDatetime) {
      this.validationError.set(this.t().errorStartRequired);
      return;
    }
    if (this.rawPoints().length < 2) {
      this.validationError.set(this.t().errorGpxTooFewPoints);
      return;
    }

    await this.run.start(this.gpxText(), this.rawPoints());
  }

  onCancel(): void {
    this.run.cancel();
  }

  async onRetryFailed(): Promise<void> {
    await this.run.retryFailed();
  }
}
