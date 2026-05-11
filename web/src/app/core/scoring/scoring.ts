import { Checkpoint, Decision } from '../models/domain.models';

/**
 * Simple score model — deprecated but kept for reference.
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

/**
 * Rider-centric scoring model.
 *
 * 100 = excellent riding
 * 70  = annoying but acceptable
 * 50  = tiring / uncomfortable
 * 30  = difficult
 * 0   = miserable / dangerous
 *
 * Main principles:
 * - cold + wet is multiplicative
 * - wind chill matters more than ambient temp
 * - moderate rain is acceptable in warm weather
 * - sustained strong wind increases fatigue
 */
export function computeScore2(
  rainMm: number,
  windKmh: number,
  tempC: number,
  ridingSpeedKmh: number = 75,
): number {
  let score = 100.0;

  // ---------------------------------------------------------
  // Wind chill
  // ---------------------------------------------------------

  const effectiveWind = Math.max(windKmh, ridingSpeedKmh);

  const feltTemp =
    13.12 +
    0.6215 * tempC -
    11.37 * Math.pow(effectiveWind, 0.16) +
    0.3965 * tempC * Math.pow(effectiveWind, 0.16);

  // ---------------------------------------------------------
  // Rain penalty
  // ---------------------------------------------------------

  if (rainMm >= 0.1) score -= 4;
  if (rainMm >= 0.3) score -= 6;
  if (rainMm >= 1.0) score -= 15;
  if (rainMm >= 3.0) score -= 25;
  if (rainMm >= 6.0) score -= 40;

  // ---------------------------------------------------------
  // Wind penalty
  // ---------------------------------------------------------

  if (windKmh >= 35) score -= 5;
  if (windKmh >= 50) score -= 10;
  if (windKmh >= 70) score -= 20;
  if (windKmh >= 90) score -= 35;

  // ---------------------------------------------------------
  // Felt temperature penalty
  // ---------------------------------------------------------

  if (feltTemp < 10) score -= 5;
  if (feltTemp < 5) score -= 10;
  if (feltTemp < 0) score -= 20;
  if (feltTemp < -5) score -= 35;

  // ---------------------------------------------------------
  // Cold + wet amplification
  // ---------------------------------------------------------

  if (feltTemp < 8 && rainMm > 0.2) score -= 10;
  if (feltTemp < 5 && rainMm > 0.5) score -= 20;
  if (feltTemp < 2 && rainMm > 1.0) score -= 35;

  // ---------------------------------------------------------
  // Hot weather fatigue
  // ---------------------------------------------------------

  if (tempC > 32) score -= 5;
  if (tempC > 36) score -= 15;

  // ---------------------------------------------------------
  // Clamp
  // ---------------------------------------------------------

  return Math.max(0, Math.min(100, Math.round(score)));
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
