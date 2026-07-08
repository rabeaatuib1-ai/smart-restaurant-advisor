/**
 * Benchmark comparison helpers.
 * Maps a user KPI value to its position vs industry P25/P50/P75.
 */

export interface BenchmarkRow {
  segment: string;
  kpi: string;
  p25: number;
  p50: number;
  p75: number;
  unit: string;
}

export type BenchmarkPosition = "top" | "above" | "below" | "bottom";

export interface BenchmarkComparison {
  kpi: string;
  user: number;
  p25: number;
  p50: number;
  p75: number;
  unit: string;
  position: BenchmarkPosition;
  // For cost KPIs lower is better; for revenue KPIs higher is better.
  betterWhen: "lower" | "higher";
  deltaVsMedianPct: number;
}

const LOWER_IS_BETTER = new Set(["cogs_pct", "food_cost_pct", "labor_pct", "prime_cost_pct", "invoices_per_week"]);

export function compareToBenchmark(kpi: string, value: number, rows: BenchmarkRow[]): BenchmarkComparison | null {
  const b = rows.find((r) => r.kpi === kpi);
  if (!b) return null;
  const betterWhen: "lower" | "higher" = LOWER_IS_BETTER.has(kpi) ? "lower" : "higher";
  let position: BenchmarkPosition;
  if (betterWhen === "lower") {
    if (value <= b.p25) position = "top";
    else if (value <= b.p50) position = "above";
    else if (value <= b.p75) position = "below";
    else position = "bottom";
  } else {
    if (value >= b.p75) position = "top";
    else if (value >= b.p50) position = "above";
    else if (value >= b.p25) position = "below";
    else position = "bottom";
  }
  return {
    kpi,
    user: value,
    p25: b.p25, p50: b.p50, p75: b.p75,
    unit: b.unit,
    position,
    betterWhen,
    deltaVsMedianPct: b.p50 > 0 ? Math.round(((value - b.p50) / b.p50) * 1000) / 10 : 0,
  };
}

export const KPI_LABEL: Record<string, { ar: string; en: string }> = {
  cogs_pct:           { ar: "تكلفة البضاعة %", en: "COGS %" },
  food_cost_pct:      { ar: "تكلفة الطعام %",  en: "Food cost %" },
  labor_pct:          { ar: "تكلفة العمالة %", en: "Labor %" },
  prime_cost_pct:     { ar: "التكلفة الأساسية %", en: "Prime cost %" },
  avg_discount_pct:   { ar: "متوسط الخصم %",   en: "Avg discount %" },
  vendor_count:       { ar: "عدد الموردين",    en: "Vendor count" },
  invoices_per_week:  { ar: "فواتير/أسبوع",   en: "Invoices/week" },
};
