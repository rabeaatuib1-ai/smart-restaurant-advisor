/**
 * Per-category Decision Accuracy aggregation.
 * Builds on adaptive-projections.computeCalibrationFactors and adds
 * a stable, ordered view for UI grids.
 */
import type { CalibrationFactor } from "./adaptive-projections";
import type { DecisionType } from "./decision-engine";

export interface CategoryAccuracyRow {
  type: DecisionType;
  sampleCount: number;
  avgAccuracyPct: number;
  factor: number;
  trend: "up" | "down" | "stable" | "n/a";
  band: "high" | "medium" | "low";
}

const TYPES: DecisionType[] = [
  "consolidation",
  "payment-terms",
  "discount-renegotiation",
  "cashflow-defense",
];

export function buildCategoryAccuracy(
  factors: Map<DecisionType, CalibrationFactor>,
): CategoryAccuracyRow[] {
  return TYPES.map((type) => {
    const cf = factors.get(type);
    if (!cf || cf.sampleCount === 0) {
      return { type, sampleCount: 0, avgAccuracyPct: 0, factor: 1, trend: "n/a" as const, band: "low" as const };
    }
    const acc = cf.avgAccuracyPct;
    const band: CategoryAccuracyRow["band"] = acc >= 80 ? "high" : acc >= 55 ? "medium" : "low";
    const trend: CategoryAccuracyRow["trend"] = cf.factor > 1.05 ? "up" : cf.factor < 0.95 ? "down" : "stable";
    return {
      type,
      sampleCount: cf.sampleCount,
      avgAccuracyPct: cf.avgAccuracyPct,
      factor: Math.round(cf.factor * 100) / 100,
      trend,
      band,
    };
  });
}

export const CATEGORY_LABEL: Record<DecisionType, { ar: string; en: string }> = {
  consolidation: { ar: "توحيد الموردين", en: "Consolidation" },
  "payment-terms": { ar: "شروط الدفع", en: "Payment Terms" },
  "discount-renegotiation": { ar: "تفاوض الخصم", en: "Discount" },
  "cashflow-defense": { ar: "دفاع نقدي", en: "Cashflow Defense" },
};
