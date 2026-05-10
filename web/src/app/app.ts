import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PlannerComponent } from './features/planner/planner.component';
import { MapComponent } from './features/map/map.component';
import { ResultsComponent } from './features/results/results.component';
import { I18nService } from './core/i18n/i18n.service';
import { AppStateService } from './core/state/app-state.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, PlannerComponent, MapComponent, ResultsComponent],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  readonly i18n = inject(I18nService);
  readonly state = inject(AppStateService);
  readonly t = this.i18n.t;

  toggleLang(): void {
    this.i18n.toggle();
  }
}
