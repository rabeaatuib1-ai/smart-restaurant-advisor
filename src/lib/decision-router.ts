/**
 * Phase 8 · Wave 8.B — Decision Router.
 *
 * Single entrypoint that classifies any candidate insight into one of three
 * lanes — Execute / Test / Investigate — by composing the Wave 8.A
 * suppression layer with the readiness gate. UI surfaces consume the
 * `DecisionLane` to pick the correct card component.
 */
import { suppressionFor, type SuppressionResult } from "./decision-suppression";
import type { ProfitTrust } from "./profit-gate";
import type { ReadinessState } from "./readiness-gate";
import type { DataFix, DataHealthReport, DecisionKind } from "./data-health";
import { healthImpactOnDecision } from "./data-health";

export type DecisionLane = "execute" | "test" | "investigate";

export interface RoutedDecision {
  lane: DecisionLane;
  suppression: SuppressionResult;
  /** Reliability after Data Health cap is applied. */
  effectiveReliability: number;
  /** Fixes that, if resolved, would unblock or raise the decision. */
  blockingFixes: DataFix[];
  /** Bilingual one-line rationale for the chosen lane. */
  rationale_en: string;
  rationale_ar: string;
}

export function routeDecision(
  input: {
    reliability: number;
    monthlySavingsSAR?: number | null;
    /** Decision kind drives the Data Health → cap mapping (Wave 8.C). */
    kind?: DecisionKind;
  },
  trust: ProfitTrust,
  readiness: ReadinessState,
  health?: DataHealthReport,
): RoutedDecision {
  // Wave 8.C — apply Data Health cap to reliability when a report is provided.
  let effective = input.reliability;
  let blockingFixes: DataFix[] = [];
  let healthReason_en: string | null = null;
  let healthReason_ar: string | null = null;
  if (health) {
    const impact = healthImpactOnDecision(health, input.kind ?? "generic");
    blockingFixes = impact.blockingFixes;
    if (effective > impact.reliabilityCap) {
      effective = impact.reliabilityCap;
      healthReason_en = impact.reason_en;
      healthReason_ar = impact.reason_ar;
    }
  }

  const suppression = suppressionFor(
    { reliability: effective, decisionGrade: trust.decisionGrade, monthlySavingsSAR: input.monthlySavingsSAR ?? null },
    trust,
  );

  // Red readiness → always Investigate, no exceptions.
  if (readiness.level === "red") {
    return {
      lane: "investigate", suppression, effectiveReliability: effective, blockingFixes,
      rationale_en: healthReason_en ?? "Data not ready — investigate root cause before deciding.",
      rationale_ar: healthReason_ar ?? "البيانات غير جاهزة — حقّق في السبب قبل اتخاذ القرار.",
    };
  }

  // Force-hypothesis from suppression → Test.
  if (suppression.forceHypothesis) {
    return {
      lane: "test", suppression, effectiveReliability: effective, blockingFixes,
      rationale_en: "High potential impact on weak data — run a small pilot first.",
      rationale_ar: "أثر محتمل كبير على بيانات ضعيفة — جرّب على نطاق صغير أولًا.",
    };
  }

  // Green + decision-grade reliability → Execute.
  if (readiness.level === "green" && !suppression.showRange && effective >= 75) {
    return {
      lane: "execute", suppression, effectiveReliability: effective, blockingFixes,
      rationale_en: "Decision-grade data — safe to execute.",
      rationale_ar: "جودة بيانات تكفي للتنفيذ.",
    };
  }

  // Yellow OR medium confidence → Test.
  if (effective >= 60) {
    return {
      lane: "test", suppression, effectiveReliability: effective, blockingFixes,
      rationale_en: healthReason_en ?? "Medium confidence — validate with a short pilot.",
      rationale_ar: healthReason_ar ?? "ثقة متوسطة — تحقق بتجربة قصيرة.",
    };
  }

  return {
    lane: "investigate", suppression, effectiveReliability: effective, blockingFixes,
    rationale_en: healthReason_en ?? "Low confidence — gather data before testing.",
    rationale_ar: healthReason_ar ?? "ثقة منخفضة — اجمع البيانات قبل التجربة.",
  };
}
