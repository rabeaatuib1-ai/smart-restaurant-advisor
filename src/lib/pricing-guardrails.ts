/**
 * Wave 11 · Phase B — Hard Pricing Guardrails.
 *
 * Prevents catastrophic sell-at-loss situations. Given a SKU's cost and
 * current price, returns a verdict the menu/decision UI MUST respect:
 *   - block       → cost > price; item must be repriced or paused
 *   - warn        → margin < minimum acceptable
 *   - safe        → within healthy band
 *
 * Pure math; UI consumes the verdict.
 */

export type GuardrailVerdict = "safe" | "warn" | "block";

export interface SkuPricingInput {
  sku: string;
  costSar: number;
  priceSar: number;
  /** Min acceptable margin pct (e.g. 0.25 for 25%). */
  minMarginPct?: number;
}

export interface GuardrailResult {
  sku: string;
  verdict: GuardrailVerdict;
  marginPct: number;
  lossPerUnitSar: number;
  /** Suggested minimum price to clear the warn threshold. */
  suggestedMinPriceSar: number;
  message_en: string;
  message_ar: string;
}

export function evaluatePricingGuardrail(inp: SkuPricingInput): GuardrailResult {
  const minMargin = inp.minMarginPct ?? 0.2;
  const price = Math.max(0, inp.priceSar);
  const cost = Math.max(0, inp.costSar);
  const margin = price > 0 ? (price - cost) / price : -1;
  const loss = Math.max(0, cost - price);
  const suggestedMin = +(cost / (1 - minMargin)).toFixed(2);

  let verdict: GuardrailVerdict = "safe";
  let message_en = `Margin ${Math.round(margin * 100)}% — within healthy band.`;
  let message_ar = `الهامش ${Math.round(margin * 100)}% — ضمن النطاق الصحي.`;

  if (cost >= price) {
    verdict = "block";
    message_en = `Cost (${cost.toFixed(2)}) ≥ price (${price.toFixed(2)}). Lose ${loss.toFixed(2)} SAR per unit. Reprice to ≥${suggestedMin} SAR or pause item.`;
    message_ar = `التكلفة (${cost.toFixed(2)}) ≥ السعر (${price.toFixed(2)}). خسارة ${loss.toFixed(2)} ر.س لكل وحدة. ارفع السعر إلى ≥${suggestedMin} ر.س أو أوقف الصنف.`;
  } else if (margin < minMargin) {
    verdict = "warn";
    message_en = `Margin ${Math.round(margin * 100)}% < ${Math.round(minMargin * 100)}% floor. Raise to ≥${suggestedMin} SAR.`;
    message_ar = `الهامش ${Math.round(margin * 100)}% أقل من ${Math.round(minMargin * 100)}% الحد الأدنى. ارفع إلى ≥${suggestedMin} ر.س.`;
  }

  return {
    sku: inp.sku,
    verdict,
    marginPct: +margin.toFixed(3),
    lossPerUnitSar: +loss.toFixed(2),
    suggestedMinPriceSar: suggestedMin,
    message_en,
    message_ar,
  };
}

/** Apply guardrails to a batch and return only items that need attention. */
export function flagPricingViolations(items: SkuPricingInput[]): GuardrailResult[] {
  return items
    .map(evaluatePricingGuardrail)
    .filter((r) => r.verdict !== "safe")
    .sort((a, b) => b.lossPerUnitSar - a.lossPerUnitSar);
}
