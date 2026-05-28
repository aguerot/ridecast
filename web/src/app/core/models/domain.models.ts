export interface RoutePoint {
  lat: number;
  lon: number;
  distanceKm: number;
  eta: Date;
}

export type CheckpointStatus = 'pending' | 'loading' | 'ok' | 'retried' | 'unavailable';

export interface WeatherData {
  temperatureC: number;
  precipitationMm: number;
  windKmh: number;
  score: number;
  elevationM?: number;
  status: CheckpointStatus;
}

export interface Checkpoint {
  index: number;
  lat: number;
  lon: number;
  distanceKm: number;
  eta: Date;
  altitudeM?: number;
  weather: WeatherData | null;
  status: CheckpointStatus;
}

export type Decision = 'GO' | 'BORDERLINE' | 'NO_GO';

export interface RunResult {
  checkpoints: Checkpoint[];
  globalScore: number;
  decision: Decision;
  totalDistanceKm: number;
  estimatedDurationHours: number;
}

export interface PlannerFormValue {
  gpxFile: File | null;
  startDatetime: string;
  timezone: string;
  averageSpeedKmh: number;
  sampleDistanceKm: number;
}

export type RunStatus = 'idle' | 'processing' | 'done' | 'error';
