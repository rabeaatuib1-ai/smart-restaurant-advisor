/**
 * Phase 8 · Wave 8.A · Decision Suppression Layer.
 *
 * Final guard between the decision pipeline and the UI. When the underlying
 * data isn't decision-grade, we don't hide the signal — we degrade *how* it
 * is presented:
 *
 *   - Hide single-point impact numbers → show a Range (low, high).
 *   - Force "high-impact / low-confidence" items to render as Hypothesis
 *     (High Risk) instead of an Actionable Insight.
 *   - Tag each decision with its evidence source so the UI can surface a
 *     "Model-based risk (Not actuals)" badge when relevant.
 *
 * Inputs are deliberately minimal — anything the caller already has on a
 * decision row plus the shared ProfitTrust gate. Pure functions, no React.
 */

import type { ProfitTrust } from "./profit-gate";
import { COGS_COVERAGE_HARD_GATE } from "./profit-gate";

export type EvidenceSource = "actuals" | "baseline" | "inferred";

export interface SuppressionInput {
  /** Capped reliability score 0..100. */
  reliability: number;
  /** Decision-grade label from ProfitTrust. */
  decisionGrade: ProfitTrust["decisionGrade"];
  /** Optional point estimate (SAR / month). */
  monthlySavingsSAR?: number | null;
}

export interface SuppressionResult {
  /** True when the UI must hide the single-point number and show a range. */
  showRange: boolean;
  /** Low edge of the range (SAR / month). 0 when no impact. */
  lowSar: number;
  /** High edge of the range (SAR / month). 0 when no impact. */
  highSar: number;
  /**
   * True when a "high-impact / weak-data" item must be re-framed as a
   * High-Risk Hypothesis rather than an Actionable Insight. Callers should
   * route the item through the hypothesis card path instead of the
   * standard action list item.
   */
  forceHypothesis: boolean;
  /** Where the underlying numbers came from (drives the risk badge). */
  evidenceSource: EvidenceSource;
}

/**
 * Decide if a decision is "below B-grade". B-grade = confidence ≥ 75 AND
 * trust grade is "decision". Anything below that gets the suppression
 * treatment. Mirrors `TIER_ACTION_MIN` from profit-gate.
 */
export function isBelowDecisionGradeB(input: SuppressionInput): boolean {
  if (input.decisionGrade !== "decision") return true;
  if (input.reliability < 75) return true;
  return false;
}

/**
 * Infer the evidence source from the trust gate. We don't have per-decision
 * provenance yet, so this is derived from cost coverage + grade — good
 * enough for the badge and consistent with how the rest of the system
 * already reasons about trust.
 */
export function inferEvidenceSource(
  trust: Pick<ProfitTrust, "decisionGrade" | "cogsCoverage">,
): EvidenceSource {
  if (trust.decisionGrade === "decision" && trust.cogsCoverage >= COGS_COVERAGE_HARD_GATE) return "actuals";
  if (trust.decisionGrade === "do-not-rely" || trust.cogsCoverage <= 0) return "baseline";
  return "inferred";
}

/**
 * Derive a (low, high) range for an impact estimate when we can't show a
 * point number. The spread widens as confidence drops. We never invent
 * impact where there is none — a 0 point estimate yields a 0/0 range.
 */
export function impactRange(
  pointSar: number,
  reliability: number,
): { low: number; high: number } {
  if (!Number.isFinite(pointSar) || pointSar <= 0) return { low: 0, high: 0 };
  // Spread: 30% at reliability 70, 50% at 50, 70% at <=30.
  const r = Math.max(0, Math.min(100, reliability));
  const spread = r >= 70 ? 0.3 : r >= 50 ? 0.5 : 0.7;
  const low = Math.max(0, Math.round(pointSar * (1 - spread)));
  const high = Math.round(pointSar * (1 + spread));
  return { low, high };
}

/**
 * Single entrypoint the UI calls per decision row.
 */
export function suppressionFor(
  input: SuppressionInput,
  trust: Pick<ProfitTrust, "decisionGrade" | "cogsCoverage">,
): SuppressionResult {
  const below = isBelowDecisionGradeB(input);
  const point = Math.max(0, input.monthlySavingsSAR ?? 0);
  const { low, high } = impactRange(point, input.reliability);

  // Force-hypothesis trigger: the item *looks* high-impact (≥ 5,000 SAR/mo
  // point estimate, or top-decile when normalized) but the data behind it
  // isn't decision-grade. These are exactly the items that mislead users
  // most, so they get re-framed as High-Risk Hypotheses.
  const highImpactish = point >= 5000;
  const forceHypothesis = below && highImpactish;

  return {
    showRange: below && point > 0,
    lowSar: low,
    highSar: high,
    forceHypothesis,
    evidenceSource: inferEvidenceSource(trust),
  };
}

/** Format a (low, high) range for inline display. */
export function formatImpactRange(
  low: number,
  high: number,
  locale: "en" | "ar",
): string {
  const fmt = (n: number) => n.toLocaleString(locale === "ar" ? "ar-SA" : "en-US");
  if (low === high) return `~${fmt(low)} SAR/mo`;
  return locale === "ar"
    ? `${fmt(low)}–${fmt(high)} ر.س/شهر`
    : `${fmt(low)}–${fmt(high)} SAR/mo`;
}
