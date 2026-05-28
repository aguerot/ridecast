import {
  Component, inject, signal, effect, OnDestroy, ElementRef, ViewChild, AfterViewInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import * as maplibregl from 'maplibre-gl';
import { AppStateService } from '../../core/state/app-state.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { Checkpoint } from '../../core/models/domain.models';

// MapTiler key — scope is restricted to domain at MapTiler console
const MAPTILER_KEY = (window as any)['MAPTILER_KEY'] ?? 'Vg1cbzOijc94imdHmddk';

function scoreColor(score: number | null): string {
  if (score === null) return '#888';
  if (score >= 75) return '#22c55e';
  if (score >= 55) return '#f59e0b';
  return '#ef4444';
}

@Component({
  selector: 'app-map',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './map.component.html',
  styleUrl: './map.component.scss',
})
export class MapComponent implements AfterViewInit, OnDestroy {
  @ViewChild('mapEl', { static: true }) mapEl!: ElementRef<HTMLDivElement>;

  private state = inject(AppStateService);
  readonly i18n = inject(I18nService);

  private map!: maplibregl.Map;
  private markers: maplibregl.Marker[] = [];
  private popup: maplibregl.Popup | null = null;

  readonly isLoading = signal(true);

  private mapReady = false;

  constructor() {
    effect(() => {
      const pts = this.state.routePoints();
      if (this.mapReady) this.updateRoute(pts);
    });
    effect(() => {
      const cps = this.state.checkpoints();
      if (this.mapReady) this.updateMarkers(cps);
    });
    effect(() => {
      const idx = this.state.selectedCheckpointIndex();
      const cps = this.state.checkpoints();
      if (!this.mapReady) return;
      if (idx !== null && cps[idx]) {
        const cp = cps[idx];
        this.map.flyTo({ center: [cp.lon, cp.lat], zoom: Math.max(this.map.getZoom(), 10) });
        this.showPopup(cp);
      } else {
        this.popup?.remove();
      }
    });
  }

  ngAfterViewInit(): void {
    this.map = new maplibregl.Map({
      container: this.mapEl.nativeElement,
      style: `https://api.maptiler.com/maps/outdoor-v2/style.json?key=${MAPTILER_KEY}`,
      center: [2.3, 46.6],
      zoom: 5,
    });
    this.map.addControl(new maplibregl.NavigationControl(), 'top-right');
    this.map.addControl(new maplibregl.ScaleControl(), 'bottom-left');
    this.map.on('load', () => {
      this.isLoading.set(false);
      this.mapReady = true;
      this.addRouteLayer();
      const pts = this.state.routePoints();
      if (pts.length >= 2) this.updateRoute(pts);
      const cps = this.state.checkpoints();
      if (cps.length > 0) this.updateMarkers(cps);
    });
  }

  ngOnDestroy(): void {
    this.map?.remove();
  }

  private addRouteLayer(): void {
    this.map.addSource('route', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });

    this.map.addLayer({
      id: 'route-line',
      type: 'line',
      source: 'route',
      paint: {
        'line-color': '#3b82f6',
        'line-width': 3,
        'line-opacity': 0.85,
      },
    });
  }

  private updateRoute(pts: Array<[number, number]>): void {
    if (!this.map.getSource('route')) return;
    const source = this.map.getSource('route') as maplibregl.GeoJSONSource;
    if (pts.length < 2) {
      source.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    source.setData({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: pts.map(([lat, lon]) => [lon, lat]) },
      properties: {},
    });

    const bounds = pts.reduce(
      (b, [lat, lon]) => b.extend([lon, lat]),
      new maplibregl.LngLatBounds([pts[0][1], pts[0][0]], [pts[0][1], pts[0][0]])
    );
    this.map.fitBounds(bounds, { padding: 60, maxZoom: 12, duration: 800 });
  }

  private updateMarkers(checkpoints: Checkpoint[]): void {
    this.markers.forEach(m => m.remove());
    this.markers = [];

    const zoom = this.map.getZoom();
    // Adaptive density: low zoom shows fewer checkpoints
    const step = zoom < 7 ? 5 : zoom < 10 ? 2 : 1;

    checkpoints.forEach((cp, i) => {
      if (i % step !== 0 && i !== checkpoints.length - 1) return;

      const el = document.createElement('div');
      el.className = 'checkpoint-marker';
      el.style.background = scoreColor(cp.weather?.score ?? null);
      el.style.opacity = cp.status === 'pending' || cp.status === 'loading' ? '0.4' : '1';
      el.title = `${cp.distanceKm} km`;

      el.addEventListener('click', () => {
        this.state.selectCheckpoint(cp.index);
      });

      el.addEventListener('mouseenter', () => {
        this.showPopup(cp);
      });

      el.addEventListener('mouseleave', () => {
        const selectedIdx = this.state.selectedCheckpointIndex();
        if (selectedIdx === null) {
          this.popup?.remove();
        } else if (selectedIdx !== cp.index) {
          // Hovered over a non-selected marker; restore the selected checkpoint's popup
          const selectedCp = this.state.checkpoints()[selectedIdx];
          if (selectedCp) this.showPopup(selectedCp);
        }
      });

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([cp.lon, cp.lat])
        .addTo(this.map);

      this.markers.push(marker);
    });
  }

  private showPopup(cp: Checkpoint): void {
    this.popup?.remove();
    const t = this.i18n.t();
    const score = cp.weather?.score ?? null;

    const html = `
      <div class="map-popup">
        <strong>${cp.distanceKm} km</strong>
        <div>${t.detailEta}: ${cp.eta.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZone: this.state.form().timezone })}</div>
        ${cp.weather ? `
          <div>🌡 ${cp.weather.temperatureC.toFixed(1)}°C</div>
          <div>🌧 ${cp.weather.precipitationMm.toFixed(1)} mm</div>
          <div>💨 ${cp.weather.windKmh.toFixed(0)} km/h</div>
          <div style="color:${scoreColor(score)}; font-weight:600">Score: ${score}</div>
        ` : `<div>${t.checkpointUnavailable}</div>`}
      </div>`;

    this.popup = new maplibregl.Popup({ closeButton: false, offset: 12, closeOnClick: false })
      .setLngLat([cp.lon, cp.lat])
      .setHTML(html)
      .addTo(this.map);
  }
}
