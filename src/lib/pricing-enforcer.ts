/**
 * Wave 13 — Pricing Enforcer.
 *
 * Mandatory wrapper around `pricing-guardrails.ts`. Any decision that
 * touches SKU price MUST pass through `enforcePricing` first. A `block`
 * verdict throws → contract refuses to commit; UI must surface the
 * suggested minimum price.
 */

import {
  evaluatePricingGuardrail,
  type GuardrailResult,
  type SkuPricingInput,
} from "./pricing-guardrails";

export class PricingBlockedError extends Error {
  blocked: GuardrailResult[];
  constructor(blocked: GuardrailResult[]) {
    super(
      `Pricing blocked for ${blocked.length} SKU(s): ${blocked.map((b) => b.sku).join(", ")}.`,
    );
    this.name = "PricingBlockedError";
    this.blocked = blocked;
  }
}

export interface EnforcementBatchResult {
  blocked: GuardrailResult[];
  warn: GuardrailResult[];
  allowed: GuardrailResult[];
}

/** Evaluate a batch — returns lanes without throwing. */
export function classifyPricing(items: SkuPricingInput[]): EnforcementBatchResult {
  const blocked: GuardrailResult[] = [];
  const warn: GuardrailResult[] = [];
  const allowed: GuardrailResult[] = [];
  for (const item of items) {
    const r = evaluatePricingGuardrail(item);
    if (r.verdict === "block") blocked.push(r);
    else if (r.verdict === "warn") warn.push(r);
    else allowed.push(r);
  }
  return { blocked, warn, allowed };
}

/** Enforce — throws PricingBlockedError if any SKU is in block lane. */
export function enforcePricing(items: SkuPricingInput[]): EnforcementBatchResult {
  const result = classifyPricing(items);
  if (result.blocked.length > 0) {
    throw new PricingBlockedError(result.blocked);
  }
  return result;
}
