import { Component, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AppStateService } from '../../core/state/app-state.service';
import { I18nService } from '../../core/i18n/i18n.service';

function scoreColor(score: number): string {
  if (score >= 75) return 'score-good';
  if (score >= 55) return 'score-border';
  return 'score-bad';
}

@Component({
  selector: 'app-results',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './results.component.html',
  styleUrl: './results.component.scss',
})
export class ResultsComponent {
  private state = inject(AppStateService);
  readonly i18n = inject(I18nService);

  readonly t = this.i18n.t;
  readonly checkpoints = this.state.checkpoints;
  readonly globalScore = this.state.globalScore;
  readonly decision = this.state.decision;
  readonly runStatus = this.state.runStatus;
  readonly selectedIndex = this.state.selectedCheckpointIndex;

  readonly decisionLabel = computed(() => {
    const d = this.decision();
    const t = this.t();
    if (d === 'GO') return t.decisionGo;
    if (d === 'BORDERLINE') return t.decisionBorderline;
    return t.decisionNoGo;
  });

  readonly decisionClass = computed(() => {
    const d = this.decision();
    if (d === 'GO') return 'decision-go';
    if (d === 'BORDERLINE') return 'decision-border';
    return 'decision-nogo';
  });

  readonly hasResults = computed(() => this.checkpoints().some(c => c.status === 'ok' || c.status === 'retried'));

  scoreClass(score: number | null): string {
    if (score === null) return '';
    return scoreColor(score);
  }

  select(index: number): void {
    if (this.selectedIndex() === index) {
      this.state.selectCheckpoint(null);
    } else {
      this.state.selectCheckpoint(index);
    }
  }

  formatEta(eta: Date): string {
    const tz = this.state.form().timezone;
    return eta.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZone: tz });
  }

  formatAltitude(checkpoint: any): string {
    // Fallback chain: weather elevation > checkpoint altitude > N/A
    // This mirrors Python's resolve_altitude_m() logic
    const altitude = checkpoint.weather?.elevationM ?? checkpoint.altitudeM;
    return altitude !== undefined ? `${altitude.toFixed(0)} m` : 'N/A';
  }

}
