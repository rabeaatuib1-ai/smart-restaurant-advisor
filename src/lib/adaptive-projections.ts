/**
 * Adaptive projections — use historical actual-vs-projected accuracy of applied
 * decisions to calibrate future projections per decision type.
 */
import type { DecisionType } from "./decision-engine";

export interface CalibrationPoint {
  type: DecisionType;
  projected: number;
  actual: number;
}

export interface CalibrationFactor {
  type: DecisionType;
  factor: number;       // multiplier applied to raw projections (clamped 0.3..1.5)
  sampleCount: number;
  avgAccuracyPct: number;
}

export function computeCalibrationFactors(points: CalibrationPoint[]): Map<DecisionType, CalibrationFactor> {
  const buckets = new Map<DecisionType, { proj: number; act: number; n: number; accs: number[] }>();
  for (const p of points) {
    if (!p.projected || p.projected <= 0) continue;
    const b = buckets.get(p.type) ?? { proj: 0, act: 0, n: 0, accs: [] };
    b.proj += p.projected;
    b.act += Math.max(0, p.actual);
    b.n += 1;
    b.accs.push((p.actual / p.projected) * 100);
    buckets.set(p.type, b);
  }
  const out = new Map<DecisionType, CalibrationFactor>();
  for (const [type, b] of buckets) {
    const raw = b.act / Math.max(1, b.proj);
    const factor = Math.max(0.3, Math.min(1.5, raw));
    const avgAccuracy = Math.round(b.accs.reduce((s, x) => s + x, 0) / b.accs.length);
    out.set(type, { type, factor, sampleCount: b.n, avgAccuracyPct: avgAccuracy });
  }
  return out;
}

export function calibrateImpact(raw: number, type: DecisionType, factors: Map<DecisionType, CalibrationFactor>): number {
  const cf = factors.get(type);
  if (!cf || cf.sampleCount < 2) return raw;
  return Math.round(raw * cf.factor);
}
