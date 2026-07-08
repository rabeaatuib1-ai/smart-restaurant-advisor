/**
 * Business Metrics Layer (Metric Definitions as Code)
 * Single source of truth for F&B KPI formulas. All dashboards, AI prompts,
 * and reports MUST consume metrics from here — never recompute inline.
 */

export interface FnbTotals {
  totalRevenue: number;
  totalCost: number;
  totalProfit: number;
  totalQuantity: number;
}

/** Gross Profit = Revenue - COGS */
export const grossProfit = (revenue: number, cogs: number): number =>
  Math.round((revenue - cogs) * 100) / 100;

/** Gross Margin % = (Revenue - COGS) / Revenue * 100 */
export const grossMarginPct = (revenue: number, cogs: number): number => {
  if (revenue <= 0) return 0;
  return Math.round(((revenue - cogs) / revenue) * 10000) / 100;
};

/** Food Cost Ratio % = COGS / Revenue * 100 (target: < 30% for most F&B) */
export const foodCostRatioPct = (revenue: number, cogs: number): number => {
  if (revenue <= 0) return 0;
  return Math.round((cogs / revenue) * 10000) / 100;
};

/** Average Order Value = Revenue / Order Count */
export const avgOrderValue = (revenue: number, orders: number): number => {
  if (orders <= 0) return 0;
  return Math.round((revenue / orders) * 100) / 100;
};

/** Waste Rate % = Wasted Cost / Total Cost * 100 */
export const wasteRatePct = (wastedCost: number, totalCost: number): number => {
  if (totalCost <= 0) return 0;
  return Math.round((wastedCost / totalCost) * 10000) / 100;
};

/** Catalog of metric definitions for AI prompts & UI tooltips */
export const METRIC_CATALOG = {
  gross_profit: {
    formula: "Revenue − COGS",
    description: "Profit before operating expenses.",
  },
  gross_margin_pct: {
    formula: "(Revenue − COGS) ÷ Revenue × 100",
    description: "Profit efficiency. F&B benchmark: 60–70%.",
  },
  food_cost_ratio_pct: {
    formula: "COGS ÷ Revenue × 100",
    description: "Cost efficiency. Healthy range: 28–35%.",
  },
  waste_rate_pct: {
    formula: "Wasted Cost ÷ Total Cost × 100",
    description: "Operational discipline. Target: < 5%.",
  },
  avg_order_value: {
    formula: "Revenue ÷ Order Count",
    description: "Per-ticket spend; pricing & upsell signal.",
  },
} as const;

export function computeFnbKpis(t: FnbTotals) {
  return {
    gross_profit: grossProfit(t.totalRevenue, t.totalCost),
    gross_margin_pct: grossMarginPct(t.totalRevenue, t.totalCost),
    food_cost_ratio_pct: foodCostRatioPct(t.totalRevenue, t.totalCost),
  };
}
