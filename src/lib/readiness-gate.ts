/**
 * Phase VII · Wave A — Decision Readiness Gate.
 *
 * Single SSoT mapping (trust + completeness) → one of three readiness levels.
 * Components consume `readinessLevel(...)` instead of scattering ad-hoc checks
 * for `cogsCoverage`, `isProfitHidden`, `completeness.blocksProfitability`.
 *
 *   red    — sales OR cogs linkage missing → no decisions, insights only.
 *   yellow — financials / expenses missing → suggestions + diagnostics only.
 *   green  — coverage ≥ 80 AND cogsCoverage ≥ 0.7 → full decision mode.
 */
import type { ProfitTrust } from "./profit-gate";
import type { CompletenessResult } from "./data-completeness";

export type ReadinessLevel = "red" | "yellow" | "green";

export interface ReadinessState {
  level: ReadinessLevel;
  /** Pretty label for badges. */
  label_en: string;
  label_ar: string;
  /** One-line reason driving the gate. */
  reason_en: string;
  reason_ar: string;
  /** UI capability flags — every surface should consult these. */
  allowFullDecisions: boolean;   // green only
  allowSuggestions: boolean;     // yellow + green
  allowProfitActions: boolean;   // green only AND profit not hidden
  showInsightsOnly: boolean;     // red
}

export function readinessLevel(
  trust: Pick<ProfitTrust, "cogsCoverage" | "isProfitHidden" | "decisionGrade">,
  completeness: CompletenessResult,
): ReadinessState {
  const salesMissing = !completeness.details.sales.present;
  const cogsMissing = !completeness.details.cogs_linkage.present;
  const finMissing = !completeness.details.financial_statements.present;
  const expMissing = !completeness.details.expenses.present;
  const coverageLow = completeness.coverage < 80;
  const cogsLow = trust.cogsCoverage < 0.7;

  if (salesMissing || cogsMissing || trust.isProfitHidden) {
    return {
      level: "red",
      label_en: "Not ready",
      label_ar: "غير جاهز",
      reason_en: salesMissing
        ? "Sales data missing — upload revenue to begin analysis."
        : "COGS / item-cost linkage missing — decisions disabled.",
      reason_ar: salesMissing
        ? "بيانات المبيعات مفقودة — ارفع الإيرادات لبدء التحليل."
        : "تكلفة الصنف (COGS) غير مرتبطة — القرارات معطلة.",
      allowFullDecisions: false,
      allowSuggestions: false,
      allowProfitActions: false,
      showInsightsOnly: true,
    };
  }

  if (finMissing || expMissing || cogsLow || coverageLow) {
    return {
      level: "yellow",
      label_en: "Partial — insights mode",
      label_ar: "جزئي — وضع الرؤى",
      reason_en: cogsLow
        ? `Cost coverage ${(trust.cogsCoverage * 100).toFixed(0)}% — pricing decisions locked until ≥ 70%.`
        : finMissing
          ? "Financial statements missing — directional suggestions only."
          : "Operating expenses missing — full action mode locked.",
      reason_ar: cogsLow
        ? `تغطية التكلفة ${(trust.cogsCoverage * 100).toFixed(0)}% — قرارات التسعير مقفلة حتى ٧٠٪.`
        : finMissing
          ? "القوائم المالية مفقودة — اقتراحات توجيهية فقط."
          : "المصروفات التشغيلية مفقودة — وضع التنفيذ الكامل مقفل.",
      allowFullDecisions: false,
      allowSuggestions: true,
      allowProfitActions: false,
      showInsightsOnly: false,
    };
  }

  return {
    level: "green",
    label_en: "Decision ready",
    label_ar: "جاهز للقرار",
    reason_en: "Coverage and cost linkage meet the decision-grade threshold.",
    reason_ar: "التغطية وربط التكلفة يستوفيان حد جودة القرار.",
    allowFullDecisions: true,
    allowSuggestions: true,
    allowProfitActions: !trust.isProfitHidden,
    showInsightsOnly: false,
  };
}
