/**
 * Phase VII · Phase 5 — Feasibility & Boundary Validation Layer.
 *
 * Before any projected monetary outcome reaches the UI, run it through this
 * guard so the system never displays unrealistic targets (e.g. "save 2M SAR
 * this month" against 800K SAR revenue).
 *
 * Inputs:  proposed savings/loss/uplift in SAR + business context
 * Output:  { value, capped, reason } — value is clamped if it violates bounds.
 *
 * Heuristics (industry-derived, restaurant ops):
 *   - Savings cannot exceed 25% of period revenue (extreme upper bound).
 *   - Savings cannot exceed 60% of current waste cost (more realistic).
 *   - Margin uplift cannot exceed 8 percentage points in one cycle.
 *   - Negative values (losses) are not clamped — losses are facts, not goals.
 */

export const MAX_SAVINGS_PCT_OF_REVENUE = 0.25;
export const MAX_SAVINGS_PCT_OF_WASTE = 0.6;
export const MAX_MARGIN_UPLIFT_PP = 8;

export interface FeasibilityContext {
  /** Monthly revenue baseline (SAR). */
  revenueSar: number;
  /** Current waste/leakage cost (SAR). */
  wasteCostSar?: number;
  /** Current margin (0..1) — for uplift sanity. */
  currentMargin?: number;
}

export interface FeasibilityResult {
  value: number;
  capped: boolean;
  reason_en: string | null;
  reason_ar: string | null;
}

export function clampSavings(
  proposedSar: number,
  ctx: FeasibilityContext,
): FeasibilityResult {
  if (!Number.isFinite(proposedSar) || proposedSar <= 0) {
    return { value: Math.max(0, proposedSar || 0), capped: false, reason_en: null, reason_ar: null };
  }
  const revCap = ctx.revenueSar > 0 ? ctx.revenueSar * MAX_SAVINGS_PCT_OF_REVENUE : Infinity;
  const wasteCap = (ctx.wasteCostSar ?? 0) > 0
    ? (ctx.wasteCostSar as number) * MAX_SAVINGS_PCT_OF_WASTE
    : Infinity;
  const cap = Math.min(revCap, wasteCap);
  if (proposedSar > cap && Number.isFinite(cap)) {
    const pctRev = (cap / ctx.revenueSar) * 100;
    return {
      value: Math.round(cap),
      capped: true,
      reason_en: `Clamped to realistic ceiling (~${pctRev.toFixed(0)}% of revenue).`,
      reason_ar: `قُيِّد عند سقف واقعي (~${pctRev.toFixed(0)}% من الإيراد).`,
    };
  }
  return { value: proposedSar, capped: false, reason_en: null, reason_ar: null };
}

export function clampMarginUplift(
  proposedPp: number,
): FeasibilityResult {
  if (!Number.isFinite(proposedPp)) {
    return { value: 0, capped: false, reason_en: null, reason_ar: null };
  }
  if (Math.abs(proposedPp) > MAX_MARGIN_UPLIFT_PP) {
    const sign = proposedPp < 0 ? -1 : 1;
    return {
      value: sign * MAX_MARGIN_UPLIFT_PP,
      capped: true,
      reason_en: `Margin uplift capped at ${MAX_MARGIN_UPLIFT_PP} pp per cycle.`,
      reason_ar: `سقف تحسين الهامش ${MAX_MARGIN_UPLIFT_PP} نقطة لكل دورة.`,
    };
  }
  return { value: proposedPp, capped: false, reason_en: null, reason_ar: null };
}

/** Detect & rewrite unrealistic monetary claims inside free-text outcomes. */
export function sanitizeOutcomeText(
  text: string,
  ctx: FeasibilityContext,
  locale: "en" | "ar" = "en",
): { text: string; capped: boolean } {
  if (!text) return { text: "", capped: false };
  const revCap = ctx.revenueSar > 0 ? ctx.revenueSar * MAX_SAVINGS_PCT_OF_REVENUE : Infinity;
  let capped = false;
  const out = text.replace(/(\d[\d,\.]*)\s*(SAR|ر\.س|USD|\$)/gi, (m, raw) => {
    const n = Number(String(raw).replace(/[,\s]/g, ""));
    if (!Number.isFinite(n) || n <= revCap) return m;
    capped = true;
    return locale === "ar" ? "[رقم غير واقعي مُخفى]" : "[unrealistic figure hidden]";
  });
  return { text: out, capped };
}
