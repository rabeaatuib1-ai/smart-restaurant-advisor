/**
 * Phase 9 · Wave 9.B — Decision Trust Composite.
 *
 * Single function the UI calls to decide "should we let the user act on
 * this?". Combines four upstream signals into one verdict:
 *   - dataHealth   → DataHealthReport.score
 *   - confidence   → AlertConfidence.score
 *   - modelTier    → AlertConfidence.tier ("high" | "medium" | "low")
 *   - stability    → StabilityScore.score
 *
 * Output is a 0..100 trust value plus a hard `canExecute` flag and a
 * humane reason.
 */

import type { AlertConfidence } from "./alert-confidence";
import type { DataHealthReport } from "./data-health";
import type { StabilityScore } from "./financial-stability";

export type TrustVerdict = "trusted" | "directional" | "blocked";

export interface DecisionTrust {
  score: number;
  verdict: TrustVerdict;
  canExecute: boolean;
  reason_en: string;
  reason_ar: string;
}

const WEIGHTS = { health: 0.3, confidence: 0.4, stability: 0.3 };

export function computeDecisionTrust(
  health: Pick<DataHealthReport, "score" | "band">,
  confidence: AlertConfidence,
  stability: Pick<StabilityScore, "score" | "tier">,
): DecisionTrust {
  const score = Math.round(
    health.score * WEIGHTS.health
    + confidence.score * WEIGHTS.confidence
    + stability.score * WEIGHTS.stability,
  );

  let verdict: TrustVerdict = "blocked";
  if (score >= 75 && confidence.tier !== "low" && health.band !== "red") verdict = "trusted";
  else if (score >= 50 && health.band !== "red") verdict = "directional";

  const canExecute = verdict === "trusted";

  const reason_en = canExecute
    ? "All trust signals are green — safe to execute."
    : verdict === "directional"
      ? "Directional only — execute with a pilot and review."
      : "Trust too low — resolve data health and confidence first.";
  const reason_ar = canExecute
    ? "كل إشارات الثقة خضراء — التنفيذ آمن."
    : verdict === "directional"
      ? "إرشادي فقط — نفّذ كاختبار محكم مع مراجعة."
      : "الثقة منخفضة — أصلح صحة البيانات والثقة أولاً.";

  return { score, verdict, canExecute, reason_en, reason_ar };
}
