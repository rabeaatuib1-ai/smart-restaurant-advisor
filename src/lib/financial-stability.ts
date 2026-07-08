/**
 * Phase 9 · Wave 9.A (Hardening) — Financial Stability Score.
 *
 * Composite 0..100 indicator combining four dimensions:
 *   - Food Cost Ratio (lower = better)
 *   - Purchase Efficiency (purchases vs sales, target band 25–50%)
 *   - Inventory Pressure (turnover; lower turnover = more pressure)
 *   - Sales Stability (smaller variance = more stable)
 *
 * Tier: Stable (>=80) / At Risk (50..79) / Critical (<50).
 *
 * Pure function — no React, no I/O. Inputs are optional; missing inputs
 * fall back to neutral (50) for that dimension so the score degrades
 * gracefully rather than misleading.
 */

export type StabilityTier = "stable" | "at_risk" | "critical";

export interface StabilityInput {
  foodCostRatio: number;            // 0..∞ (1.0 = breakeven)
  purchaseEfficiencyRatio?: number; // purchases / sales
  inventoryTurnover?: number;       // cogs / avg inventory
  salesVariancePct?: number;        // stddev / mean of recent daily sales
}

export interface StabilityScore {
  score: number;
  tier: StabilityTier;
  parts: {
    foodCost: number;
    purchaseEfficiency: number;
    inventory: number;
    salesStability: number;
  };
  label_en: string;
  label_ar: string;
  reason_en: string;
  reason_ar: string;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

function scoreFoodCost(ratio: number): number {
  // 0.30 → 100, 0.35 → 85, 0.50 → 60, 0.70 → 30, >=1.0 → 0
  if (!Number.isFinite(ratio) || ratio <= 0) return 50;
  if (ratio >= 1.0) return 0;
  if (ratio <= 0.30) return 100;
  return Math.round(100 - ((ratio - 0.30) / 0.70) * 100);
}

function scorePurchaseEfficiency(r?: number): number {
  if (r === undefined || !Number.isFinite(r) || r <= 0) return 50;
  // Target band 0.25–0.50 → 100. Outside → linear decay.
  if (r >= 0.25 && r <= 0.50) return 100;
  if (r < 0.25) return Math.round(100 * clamp01(r / 0.25) * 0.7 + 30);
  // r > 0.5
  if (r >= 1.0) return 0;
  return Math.round(100 * clamp01((1.0 - r) / 0.5));
}

function scoreInventory(t?: number): number {
  if (t === undefined || !Number.isFinite(t) || t <= 0) return 50;
  // Target turnover ~4+/period → 100. <1 → high pressure.
  if (t >= 4) return 100;
  if (t <= 0.5) return 0;
  return Math.round(((t - 0.5) / (4 - 0.5)) * 100);
}

function scoreSalesStability(v?: number): number {
  if (v === undefined || !Number.isFinite(v) || v < 0) return 50;
  // Variance pct 0 → 100, 0.5 → 0.
  return Math.round((1 - clamp01(v / 0.5)) * 100);
}

const WEIGHTS = { foodCost: 0.4, purchase: 0.25, inventory: 0.2, sales: 0.15 };

export function computeStability(input: StabilityInput): StabilityScore {
  const parts = {
    foodCost: scoreFoodCost(input.foodCostRatio),
    purchaseEfficiency: scorePurchaseEfficiency(input.purchaseEfficiencyRatio),
    inventory: scoreInventory(input.inventoryTurnover),
    salesStability: scoreSalesStability(input.salesVariancePct),
  };
  const score = Math.round(
    parts.foodCost * WEIGHTS.foodCost
    + parts.purchaseEfficiency * WEIGHTS.purchase
    + parts.inventory * WEIGHTS.inventory
    + parts.salesStability * WEIGHTS.sales,
  );
  const tier: StabilityTier = score >= 80 ? "stable" : score >= 50 ? "at_risk" : "critical";

  const label_en = tier === "stable" ? "Stable" : tier === "at_risk" ? "At Risk" : "Critical";
  const label_ar = tier === "stable" ? "مستقر" : tier === "at_risk" ? "تحت الخطر" : "حرج";

  // Top weakest dimension drives the reason.
  const weakest = (Object.entries(parts) as Array<[keyof typeof parts, number]>)
    .sort((a, b) => a[1] - b[1])[0];
  const REASONS: Record<keyof typeof parts, { en: string; ar: string }> = {
    foodCost: { en: "Food cost ratio is the primary drag.", ar: "نسبة تكلفة الغذاء هي السبب الرئيسي." },
    purchaseEfficiency: { en: "Purchase efficiency outside healthy band.", ar: "كفاءة الشراء خارج النطاق الصحي." },
    inventory: { en: "Inventory pressure (slow turnover).", ar: "ضغط مخزون (دوران بطيء)." },
    salesStability: { en: "Sales variance is high.", ar: "تذبذب المبيعات مرتفع." },
  };
  return {
    score, tier, parts,
    label_en, label_ar,
    reason_en: REASONS[weakest[0]].en,
    reason_ar: REASONS[weakest[0]].ar,
  };
}
