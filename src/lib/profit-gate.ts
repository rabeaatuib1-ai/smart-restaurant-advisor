/**
 * Phase VI · Final — Profitability Trust Gate + Decision Guardrails.
 *
 * Single source of truth for "is profit trustworthy enough to act on?".
 * Used by:
 *   - Top KPIs (persona-views)  → mask Profit / Margin when untrusted.
 *   - Decision Conflict panel    → suppress pricing actions when untrusted.
 *   - Pending approvals          → demote pricing to suggestion-only.
 *
 * Also exports realistic clamps so the UI never surfaces aggressive
 * "raise price 40%" / "cut cost 65%" recommendations, plus a decision
 * tier classifier so the UI never frames a low-confidence finding as an
 * actionable command.
 */

import type { ProfitabilityResult } from "./profitability";

/** Confidence below this → profit is hidden / pricing actions suppressed. */
export const PROFIT_TRUST_THRESHOLD = 0.5;

/** Hard guardrails for decision text shown to the user. */
export const MAX_PRICE_INCREASE_PCT = 15;
export const MAX_PRICE_DECREASE_PCT = 15;
export const MAX_COST_REDUCTION_PCT = 30;

/** Confidence thresholds (0..100) for decision tier classification. */
export const TIER_ACTION_MIN = 75;     // >75% → ready-to-execute action
export const TIER_SUGGESTION_MIN = 60; // 60..75% → conditional suggestion
// <60% → exploratory insight (NO ACTION)

export type DecisionTier = "insight" | "suggestion" | "action";

/** Minimum COGS coverage (0..1) required for pricing / margin / menu-engineering
 *  decisions to be shown as actionable. Below this, profitability is "model-
 *  based, not actual" and those decision families are hard-locked. */
export const COGS_COVERAGE_HARD_GATE = 0.7;

export type DecisionGrade = "decision" | "directional" | "do-not-rely";

export interface ProfitTrust {
  /** True if profit/margin figures should be hidden in the UI. */
  isProfitHidden: boolean;
  /** True if profitability mode is estimated (vs actual). */
  isEstimated: boolean;
  /** Weighted estimated-confidence 0..1. */
  confidence: number;
  /** Share of revenue backed by actual COGS (0..1). */
  cogsCoverage: number;
  /** Decision-quality label derived from cost basis + coverage. */
  decisionGrade: DecisionGrade;
  /** Short reason string for the UI banner. */
  reason: string | null;
}

export interface TierBehavior {
  /** Whether an "Apply" / CTA button may be rendered. */
  allowCTA: boolean;
  /** Whether quantified deltas ("Reduce 30%", "Raise 15%") may be shown. */
  allowQuantifiedDelta: boolean;
  /** Whether the UI must surface a pilot step (small-scale trial). */
  requirePilot: boolean;
  /**
   * Phase VII · Phase 3 — Guided Action Mode (low-confidence).
   * When CTA is blocked, still allow a small, reversible micro-action
   * (1–2 items, 3–7 days, hard-clamped delta) so the user can validate
   * the signal instead of being fully blocked.
   */
  allowMicroAction: boolean;
  /** Max delta (%) permitted in a micro-action under uncertainty. */
  microActionMaxPct: number;
  /** Tone tag used by labels / badges. */
  tone: "neutral" | "warn" | "go";
}

/**
 * Single source of truth for how a tier behaves in the UI. Every action surface
 * (top-actions, action-cards, decision-conflict-panel, persona-views) MUST read
 * permission from here — never gate inline. Prevents "decision leakage" where
 * soft text frames a low-confidence finding as an executable command.
 */
export function tierBehavior(
  tier: DecisionTier,
  trust?: Pick<ProfitTrust, "decisionGrade" | "isProfitHidden"> | null,
): TierBehavior {
  // Force exploratory behavior if trust gate hard-blocks decisions.
  const hardBlocked = !!trust && (trust.decisionGrade === "do-not-rely" || trust.isProfitHidden);
  const effective: DecisionTier = hardBlocked && tier === "action" ? "suggestion" : tier;
  switch (effective) {
    case "action":
      return { allowCTA: true,  allowQuantifiedDelta: true,  requirePilot: false, allowMicroAction: true, microActionMaxPct: 15, tone: "go" };
    case "suggestion":
      return { allowCTA: true,  allowQuantifiedDelta: true,  requirePilot: true,  allowMicroAction: true, microActionMaxPct: 10, tone: "warn" };
    case "insight":
    default:
      // Guided micro-action allowed even when full CTA is blocked.
      return { allowCTA: false, allowQuantifiedDelta: false, requirePilot: true,  allowMicroAction: !hardBlocked, microActionMaxPct: 5, tone: "neutral" };
  }
}

/** Detect pricing / margin / menu-engineering families subject to the hard
 *  profit gate (cogsCoverage < 70%). */
export function isMarginSensitiveAction(
  input: { type?: string | null; title?: string | null; action?: string | null },
): boolean {
  const t = `${input.type ?? ""} ${input.title ?? ""} ${input.action ?? ""}`.toLowerCase();
  return /\b(price|pricing|reprice|markup|margin|menu[\s_-]?engineering|profitab)\b|سعر|تسعير|هامش|ربحية/.test(t);
}

/** Strip quantified percentage deltas ("Reduce 30%", "Raise prices 15%") from
 *  text — used when the tier policy disallows quantified deltas (exploratory
 *  insights). Conservative: leaves non-action numbers untouched. */
export function stripQuantifiedDeltas(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/\b(reduce|cut|lower|drop|decrease|raise|increase|grow|boost|hike|بزيادة|برفع|بتقليل|تخفيض|زيادة|رفع)\s+(?:\w+\s+){0,3}?(\d{1,3}(?:\.\d+)?)\s*%/gi, (_m, verb) => `${verb}`)
    .replace(/\b(by|to|بنسبة)\s+(\d{1,3}(?:\.\d+)?)\s*%/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Derive decision-grade label from cost basis + coverage. */
export function deriveDecisionGrade(
  cogsCoverage: number,
  basis: CostBasis,
): DecisionGrade {
  if (basis === "accrual" && cogsCoverage >= COGS_COVERAGE_HARD_GATE) return "decision";
  if (basis === "unknown" || cogsCoverage < 0.3) return "do-not-rely";
  return "directional";
}

export function deriveProfitTrust(result: ProfitabilityResult | null | undefined): ProfitTrust {
  if (!result || result.totals.revenue <= 0) {
    return {
      isProfitHidden: true, isEstimated: false, confidence: 0,
      cogsCoverage: 0, decisionGrade: "do-not-rely", reason: "no_revenue",
    };
  }
  const isEstimated = result.totals.mode === "estimated";
  const confidence = result.totals.estimatedConfidence;
  const isProfitHidden = isEstimated && confidence < PROFIT_TRUST_THRESHOLD;
  const cogsCoverage = result.totals.actualCoverage ?? 0;
  // We don't have the cost-basis here; inferCostBasis lives in the persona
  // layer. Approximate from coverage so the gate is independent of UI input.
  const basis: CostBasis =
    cogsCoverage >= COGS_COVERAGE_HARD_GATE ? "accrual"
    : cogsCoverage > 0 ? "mixed" : "unknown";
  const decisionGrade = deriveDecisionGrade(cogsCoverage, basis);
  return {
    isProfitHidden,
    isEstimated,
    confidence,
    cogsCoverage,
    decisionGrade,
    reason: isProfitHidden ? "low_confidence" : null,
  };
}

/** Detect a pricing-related action (used to suppress when profit untrusted). */
export function isPricingAction(input: { type?: string | null; title?: string | null; action?: string | null }): boolean {
  const t = `${input.type ?? ""} ${input.title ?? ""} ${input.action ?? ""}`.toLowerCase();
  return /\b(price|pricing|reprice|markup|raise.*price|increase.*price)\b|سعر|تسعير|رفع.*سعر/.test(t);
}

/** Clamp any "X%" appearance in a decision string to safe operating bounds.
 *  Heuristic — preserves text but rewrites unsafe numbers in-place. */
export function clampActionPercentages(text: string, kind: "price" | "cost" | "generic" = "generic"): string {
  const maxIncrease = kind === "cost" ? MAX_COST_REDUCTION_PCT : MAX_PRICE_INCREASE_PCT;
  return text.replace(/(\d{1,3})(\.\d+)?\s*%/g, (m, intPart) => {
    const n = Number(intPart);
    if (!Number.isFinite(n)) return m;
    if (n > maxIncrease) return `${maxIncrease}%`;
    return m;
  });
}

/**
 * Classify a 0..100 confidence score into a decision tier.
 *  - >75  → "action"      (ready to execute)
 *  - 60..75 → "suggestion" (conditional, needs review)
 *  - <60  → "insight"     (exploratory — NO ACTION)
 */
export function decisionTier(confidence: number | null | undefined): DecisionTier {
  const c = confidence ?? 0;
  if (c >= TIER_ACTION_MIN) return "action";
  if (c >= TIER_SUGGESTION_MIN) return "suggestion";
  return "insight";
}

export const TIER_LABELS: Record<DecisionTier, { en: string; ar: string; hint_en: string; hint_ar: string }> = {
  action: {
    en: "Action",
    ar: "إجراء",
    hint_en: "Decision-grade — confidence ≥ 75%.",
    hint_ar: "قرار قابل للتنفيذ — الثقة ≥ 75%.",
  },
  suggestion: {
    en: "Suggestion",
    ar: "اقتراح مشروط",
    hint_en: "Conditional — review before executing (60–75% confidence).",
    hint_ar: "يحتاج مراجعة قبل التنفيذ (ثقة 60–75%).",
  },
  insight: {
    en: "Exploratory Insight",
    ar: "ملاحظة استكشافية",
    hint_en: "Not decision-grade (<60% confidence). Investigate, do NOT execute.",
    hint_ar: "غير مؤهل للقرار (<60% ثقة). للاستقصاء فقط — لا يُنفذ.",
  },
};

/**
 * Soften over-reactive command language in recommendations so the UI never
 * tells a non-technical user to "Stop ALL purchases" off a partial dataset.
 * Replacements are conservative — they keep numbers intact and only rewrite
 * absolute verbs into measured / gradual variants.
 */
const OVERREACTION_PATTERNS_EN: Array<[RegExp, string]> = [
  [/\bstop\s+all\s+purchas\w*/gi, "gradually reduce purchasing and monitor"],
  [/\bhalt\s+all\s+\w+/gi, "pause and review"],
  [/\bcancel\s+all\s+\w+/gi, "scale back"],
  [/\bimmediately\s+stop\b/gi, "begin reducing"],
  [/\bfreeze\s+all\b/gi, "tighten"],
  [/\bshut\s+down\b/gi, "pause"],
];
const OVERREACTION_PATTERNS_AR: Array<[RegExp, string]> = [
  [/وقف\s*جميع\s*المشتريات/g, "تقليل المشتريات تدريجيًا مع المراقبة"],
  [/إيقاف\s*فوري/g, "تقليل تدريجي"],
  [/إلغاء\s*كل\b/g, "تقليص"],
  [/تجميد\s*كامل/g, "تشديد الرقابة"],
];

export function softenOverreactionLanguage(text: string | null | undefined): string {
  if (!text) return "";
  let out = text;
  for (const [re, sub] of OVERREACTION_PATTERNS_EN) out = out.replace(re, sub);
  for (const [re, sub] of OVERREACTION_PATTERNS_AR) out = out.replace(re, sub);
  return out;
}

/** Cost basis labels — exposed so every place the COGS ratio is shown can
 *  surface WHICH calculation is in play (accrual vs cash-based). */
export type CostBasis = "accrual" | "cash" | "mixed" | "unknown";

export const COST_BASIS_LABELS: Record<CostBasis, { en: string; ar: string; hint_en: string; hint_ar: string }> = {
  accrual: {
    en: "Accrual (COGS / Net Sales)",
    ar: "أساس الاستحقاق (COGS ÷ صافي المبيعات)",
    hint_en: "Uses actual cost-of-goods-sold matched to the period's sales.",
    hint_ar: "يستخدم تكلفة المبيعات الفعلية المطابقة لمبيعات الفترة.",
  },
  cash: {
    en: "Cash-based (Purchases / Sales)",
    ar: "أساس نقدي (المشتريات ÷ المبيعات)",
    hint_en: "Uses purchase invoices in the period — may swing when stock is built up or drawn down.",
    hint_ar: "يستخدم فواتير الشراء — قد يتذبذب عند بناء أو تصفية المخزون.",
  },
  mixed: {
    en: "Mixed basis",
    ar: "أساس مختلط",
    hint_en: "Combines actual COGS and purchase invoices — interpret with caution.",
    hint_ar: "يجمع بين COGS الفعلي وفواتير الشراء — يُفسَّر بحذر.",
  },
  unknown: {
    en: "Basis unknown",
    ar: "الأساس غير محدد",
    hint_en: "Cost source not tagged. Upload COGS or tag procurement rows.",
    hint_ar: "مصدر التكلفة غير موسوم. ارفع COGS أو وسم فواتير الشراء.",
  },
};

/** Infer cost basis from PersonaKpis-like input. */
export function inferCostBasis(input: { hasActualCogs?: boolean; byDataType?: Record<string, number> }): CostBasis {
  const hasCogs = !!input.hasActualCogs;
  const procCount = input.byDataType?.procurement ?? 0;
  if (hasCogs && procCount > 0) return "mixed";
  if (hasCogs) return "accrual";
  if (procCount > 0) return "cash";
  return "unknown";
}
