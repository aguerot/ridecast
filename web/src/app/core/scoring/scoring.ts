import { Checkpoint, Decision } from '../models/domain.models';

/**
 * Port of Python scoring logic — fixed for v1.
 */
export function computeScore(rainMm: number, windKmh: number, tempC: number): number {
  let score = 100;

  score -= rainMm * 8;

  if (windKmh > 70) score -= 35;
  else if (windKmh > 50) score -= 20;
  else if (windKmh > 35) score -= 10;

  if (tempC < 5) score -= 20;
  else if (tempC < 10) score -= 10;

  return Math.max(0, Math.round(score));
}

export function computeDecision(globalScore: number): Decision {
  if (globalScore >= 75) return 'GO';
  if (globalScore >= 55) return 'BORDERLINE';
  return 'NO_GO';
}

export function computeGlobalScore(checkpoints: Checkpoint[]): number {
  const available = checkpoints.filter(c => c.weather && c.status !== 'unavailable');
  if (available.length === 0) return 0;
  const sum = available.reduce((acc, c) => acc + (c.weather?.score ?? 0), 0);
  return Math.round((sum / available.length) * 10) / 10;
}
