/**
 * Phase 9 · Wave 9.A (Hardening) — Alert Confidence Adapter.
 *
 * Thin adapter that combines ProfitTrust + DataHealth into a single
 * confidence descriptor for any alert (cash-bleed banner, purchase guard,
 * future stability score). Pure function — no React, no I/O.
 */

import type { ProfitTrust } from "./profit-gate";
import type { DataHealthReport } from "./data-health";

export type ReliabilityTier = "high" | "medium" | "low";

export interface AlertConfidence {
  /** 0..100 composite score. */
  score: number;
  /** 0..100 — how complete the source data is. */
  completeness: number;
  /** Qualitative reliability tier for the model behind the alert. */
  tier: ReliabilityTier;
  label_en: string;
  label_ar: string;
}

export function deriveAlertConfidence(
  trust: Pick<ProfitTrust, "confidence" | "cogsCoverage" | "decisionGrade">,
  health: Pick<DataHealthReport, "score" | "band">,
): AlertConfidence {
  const trustScore = Math.round((trust.confidence ?? 0) * 100);
  const completeness = health.score;
  // Weighted: trust 55%, health 45%.
  const score = Math.max(0, Math.min(100, Math.round(trustScore * 0.55 + completeness * 0.45)));

  let tier: ReliabilityTier = "low";
  if (trust.decisionGrade === "decision" && health.band === "green" && score >= 75) tier = "high";
  else if (trust.decisionGrade !== "do-not-rely" && health.band !== "red" && score >= 50) tier = "medium";

  const labels = {
    high:   { en: "High confidence",   ar: "ثقة عالية" },
    medium: { en: "Medium confidence", ar: "ثقة متوسطة" },
    low:    { en: "Low confidence",    ar: "ثقة منخفضة" },
  } as const;

  return {
    score,
    completeness,
    tier,
    label_en: labels[tier].en,
    label_ar: labels[tier].ar,
  };
}
