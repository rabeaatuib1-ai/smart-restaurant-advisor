/**
 * Wave 13 · Sprint 2 — Inaction Urgency.
 *
 * Maps per-day SAR drip into urgency tier + priority-score multiplier
 * so that the same loss number drives ranking across surfaces.
 *
 * Pure functions, no I/O.
 */

export type UrgencyTier = "low" | "medium" | "high" | "critical";

export interface UrgencyVerdict {
  tier: UrgencyTier;
  /** 0..1 multiplier appliable to a priority score. */
  multiplier: number;
  label_en: string;
  label_ar: string;
}

export function urgencyFromPerDaySar(perDaySar: number): UrgencyVerdict {
  if (!Number.isFinite(perDaySar) || perDaySar <= 0) {
    return { tier: "low", multiplier: 0.6, label_en: "Low", label_ar: "منخفض" };
  }
  if (perDaySar >= 1500) {
    return { tier: "critical", multiplier: 1.0, label_en: "Critical", label_ar: "حرج" };
  }
  if (perDaySar >= 500) {
    return { tier: "high", multiplier: 0.9, label_en: "High", label_ar: "مرتفع" };
  }
  if (perDaySar >= 100) {
    return { tier: "medium", multiplier: 0.75, label_en: "Medium", label_ar: "متوسط" };
  }
  return { tier: "low", multiplier: 0.6, label_en: "Low", label_ar: "منخفض" };
}

/** Cumulative SAR foregone between `surfacedAt` and `now`. */
export function inactionElapsedSar(
  monthlyLossSar: number,
  surfacedAt: string,
  now: Date = new Date(),
): number {
  const surfaced = new Date(surfacedAt).getTime();
  const elapsedSec = Math.max(0, (now.getTime() - surfaced) / 1000);
  const perSec = Math.max(0, monthlyLossSar) / (30 * 24 * 60 * 60);
  return perSec * elapsedSec;
}
