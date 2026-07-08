/**
 * Phase VII · Phase 2 — Progressive Decision Decomposition.
 *
 * Replaces a single large delta ("Reduce purchases by 30%") with a structured
 * three-step plan: diagnose → pilot → scale. Enforced by tierBehavior
 * (requirePilot = true) so direct large deltas are never rendered for
 * suggestion/insight tiers.
 */

import { clampActionPercentages, MAX_PRICE_INCREASE_PCT, MAX_COST_REDUCTION_PCT } from "./profit-gate";

export interface ProgressivePlan {
  diagnose: { en: string; ar: string };
  pilot:    { en: string; ar: string; deltaPct: number | null };
  scale:    { en: string; ar: string; deltaPct: number | null };
}

const PCT_RE = /(-?\d{1,3}(?:\.\d+)?)\s*%/;

/**
 * Decompose a raw recommendation into diagnose/pilot/scale.
 * If the original text contains a quantified delta, derive pilot ≈ 1/3 and
 * scale ≈ 2/3 of that delta (both clamped to operating bounds). Otherwise
 * fall back to qualitative phrasing.
 */
export function progressiveDecompose(
  raw: string | null | undefined,
  kind: "price" | "cost" | "generic" = "generic",
): ProgressivePlan {
  const text = (raw ?? "").trim();
  const m = text.match(PCT_RE);
  const original = m ? Number(m[1]) : null;
  const max = kind === "cost" ? MAX_COST_REDUCTION_PCT : MAX_PRICE_INCREASE_PCT;

  let pilotPct: number | null = null;
  let scalePct: number | null = null;
  if (original != null && Number.isFinite(original) && original > 0) {
    const safe = Math.min(original, max);
    pilotPct = Math.max(5, Math.round(safe / 3));
    scalePct = Math.max(pilotPct + 5, Math.round((safe * 2) / 3));
  }

  const noun_en = kind === "price" ? "price change" : kind === "cost" ? "cost reduction" : "change";
  const noun_ar = kind === "price" ? "تعديل السعر" : kind === "cost" ? "تخفيض التكلفة" : "التغيير";

  return {
    diagnose: {
      en: `Validate the signal: confirm inventory vs. sales mismatch and rule out timing / one-off effects before acting.`,
      ar: `تحقق من الإشارة: راجع الفجوة بين المخزون والمبيعات واستبعد التأثيرات المؤقتة قبل التنفيذ.`,
    },
    pilot: {
      en: pilotPct
        ? `Start with a small pilot — apply a ${pilotPct}% ${noun_en} on a limited scope for 1–2 weeks and measure impact.`
        : `Start with a small pilot on a limited scope for 1–2 weeks and measure impact before scaling.`,
      ar: pilotPct
        ? `ابدأ بتجربة صغيرة — طبّق ${pilotPct}% من ${noun_ar} على نطاق محدود لأسبوع أو اثنين وقِس الأثر.`
        : `ابدأ بتجربة صغيرة على نطاق محدود لأسبوع أو اثنين وقِس الأثر قبل التوسّع.`,
      deltaPct: pilotPct,
    },
    scale: {
      en: scalePct
        ? `If the pilot validates, scale to ${scalePct}% across the relevant scope while monitoring weekly.`
        : `If the pilot validates, extend gradually with weekly monitoring.`,
      ar: scalePct
        ? `إذا أكدت التجربة الجدوى، وسّع إلى ${scalePct}% عبر النطاق المعني مع مراقبة أسبوعية.`
        : `إذا أكدت التجربة الجدوى، وسّع تدريجيًا مع مراقبة أسبوعية.`,
      deltaPct: scalePct,
    },
  };
}

/** Render the plan as a single soft sentence — used where the UI cannot fit
 *  three lines but must still avoid a single hard delta. */
export function progressiveOneLiner(plan: ProgressivePlan, ar: boolean): string {
  const a = ar ? plan.pilot.ar : plan.pilot.en;
  const b = ar ? plan.scale.ar : plan.scale.en;
  return clampActionPercentages(`${a} ${b}`, "generic");
}
