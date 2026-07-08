/**
 * Phase VII · Phase 6 — Adaptive Feasibility Pathing.
 *
 * Phase 5's Feasibility Guard prevents unrealistic claims by clamping. This
 * layer turns that "no" into a "yes, but in steps": when a proposed change
 * exceeds the realistic ceiling, it returns a stepwise path the user can
 * execute progressively, with a checkpoint metric between stages.
 */

import { clampSavings, type FeasibilityContext } from "./feasibility-guard";

export interface FeasibilityStep {
  label_en: string;
  label_ar: string;
  /** Target SAR for this step. */
  targetSar: number;
  /** Suggested window in days. */
  windowDays: number;
  /** Metric to validate before moving to next step. */
  checkpoint_en: string;
  checkpoint_ar: string;
}

export interface AdaptivePath {
  /** Total realistic ceiling (SAR) — may be less than originally proposed. */
  ceilingSar: number;
  /** True when the path is shorter than requested. */
  staged: boolean;
  steps: FeasibilityStep[];
  rationale_en: string | null;
  rationale_ar: string | null;
}

/** Build a 2- or 3-stage path toward the proposed savings target. */
export function buildAdaptivePath(
  proposedSar: number,
  ctx: FeasibilityContext,
): AdaptivePath {
  const clamp = clampSavings(proposedSar, ctx);
  const ceiling = clamp.value;
  if (ceiling <= 0) {
    return {
      ceilingSar: 0, staged: false, steps: [],
      rationale_en: clamp.reason_en, rationale_ar: clamp.reason_ar,
    };
  }
  // 3 stages by default; 2 if target is small.
  const stages = ceiling >= 20_000 ? 3 : 2;
  const fractions = stages === 3 ? [0.25, 0.5, 1.0] : [0.4, 1.0];
  const windows = stages === 3 ? [7, 14, 30] : [14, 30];
  const labels_en = stages === 3
    ? ["Pilot", "Expand", "Full rollout"]
    : ["Pilot", "Full rollout"];
  const labels_ar = stages === 3
    ? ["تجربة", "توسعة", "تعميم كامل"]
    : ["تجربة", "تعميم كامل"];

  const steps: FeasibilityStep[] = fractions.map((f, i) => ({
    label_en: labels_en[i],
    label_ar: labels_ar[i],
    targetSar: Math.round(ceiling * f),
    windowDays: windows[i],
    checkpoint_en: i < fractions.length - 1
      ? "Confirm ≥ 60% of target before advancing"
      : "Lock in if savings sustained for 2 weeks",
    checkpoint_ar: i < fractions.length - 1
      ? "تأكد من تحقيق ≥ 60% من الهدف قبل التوسع"
      : "ثبّت إذا استمر التوفير لأسبوعين",
  }));

  return {
    ceilingSar: ceiling,
    staged: clamp.capped || stages > 1,
    steps,
    rationale_en: clamp.reason_en,
    rationale_ar: clamp.reason_ar,
  };
}
