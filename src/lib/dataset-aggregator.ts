/**
 * Maps tagged datasets to persona dashboards. Pure functions only — no I/O.
 * Consumes the canonical F&B summary written by parse-file.ts plus
 * user-supplied tags (data_type, temporal_range).
 */
import { computeFnbKpis, grossProfit, grossMarginPct, foodCostRatioPct, wasteRatePct } from "./metrics";
import { detectDataType } from "./data-type-detector";

export type DataType = "sales" | "expenses" | "menu_sales" | "waste" | "inventory" | "cogs" | "procurement" | "other";
export type TemporalRange = "daily" | "weekly" | "monthly" | "custom";

export interface DatasetTags {
  data_type: DataType;
  temporal_range: TemporalRange;
}

export interface NormalizedRow {
  date: string | null;
  item: string | null;
  quantity: number | null;
  revenue: number | null;
  cost: number | null;
  profit: number | null;
}

export interface DatasetSummary {
  rowCount: number;
  fnb?: {
    totalRevenue: number;
    totalCost: number;
    totalProfit: number;
    totalQuantity: number;
    uniqueItems: number;
    dateRange: { from: string | null; to: string | null };
    topItems: { item: string; revenue: number; quantity: number }[];
  };
  tags?: DatasetTags;
}

export interface DatasetRecord {
  id: string;
  name: string;
  created_at: string;
  summary: DatasetSummary | null;
  parsed_data?: NormalizedRow[] | null;
  /** Source Priority Engine — higher wins on overlapping rows (date+item). */
  source_priority?: number | null;
  source_system?: string | null;
}

export interface PersonaKpis {
  revenue: number;
  cost: number;            // COGS only (purchases + actual cogs). Excludes OPEX.
  operatingExpenses: number; // OPEX (rent, payroll, marketing, …) — never in profit.
  profit: number;          // Gross profit = revenue − cost (COGS).
  grossMarginPct: number;
  foodCostRatioPct: number;
  wasteCost: number;
  wasteRatePct: number;
  quantity: number;
  uniqueItems: number;
  datasetCount: number;
  hasActualCogs: boolean;
  timeseries: { date: string; revenue: number; cost: number; profit: number }[];
  topItems: { item: string; revenue: number; quantity: number }[];
  byDataType: Record<DataType, number>;
}

const EMPTY_BY_TYPE: Record<DataType, number> = {
  sales: 0, expenses: 0, menu_sales: 0, waste: 0, inventory: 0, cogs: 0, procurement: 0, other: 0,
};

/** Strict revenue whitelist — see profitability.ts. Expenses, procurement,
 *  waste, inventory NEVER add to revenue even if their normalized row stores
 *  a value in the `revenue` column. "other" is also excluded so untagged
 *  (e.g. products / catalog) CSVs cannot leak into Top KPIs. */
const REVENUE_TYPES: ReadonlySet<DataType> = new Set(["sales", "menu_sales"]);
/** Types that contribute to COGS (and therefore to the cost side of profit). */
const COGS_TYPES: ReadonlySet<DataType> = new Set(["cogs", "procurement"]);
/** OPEX — operating expenses that must stay OUT of the profit calc but are
 *  surfaced separately for net-income views. */
const OPEX_TYPES: ReadonlySet<DataType> = new Set(["expenses"]);

function inRange(dateStr: string | null, from: Date | null): boolean {
  if (!from) return true;
  if (!dateStr) return true;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return true;
  return d >= from;
}

export function aggregate(
  datasets: DatasetRecord[],
  opts: { from: Date | null; branchId: string },
): PersonaKpis {
  // Source Priority Engine: sort highest priority first so that when two
  // datasets overlap on the same (date, item) key, the higher-priority source
  // is processed first and the lower-priority one is suppressed.
  const scoped = datasets
    .filter((d) => opts.branchId === "all" || d.id === opts.branchId)
    .slice()
    .sort((a, b) => (b.source_priority ?? 50) - (a.source_priority ?? 50));

  const seen = new Set<string>(); // `${date}::${item}` keys already counted

  let revenue = 0, cost = 0, opex = 0, profit = 0, quantity = 0, wasteCost = 0;
  let hasActualCogs = false;
  const items = new Map<string, { revenue: number; quantity: number }>();
  const tsMap = new Map<string, { revenue: number; cost: number; profit: number }>();
  const byDataType: Record<DataType, number> = { ...EMPTY_BY_TYPE };

  for (const ds of scoped) {
    const tags = ds.summary?.tags;
    let dt: DataType = tags?.data_type ?? "other";
    // Wave 13.2 — backward-compat: if the user (or a legacy upload) left the
    // dataset tagged "other" but the parsed rows clearly look like sales /
    // cogs / procurement, use the detector's suggestion so the Financial
    // Engine stops silently dropping the file.
    if (dt === "other") {
      const rowsForDetect = Array.isArray(ds.parsed_data) ? ds.parsed_data : [];
      const mapped = (ds.summary as unknown as { fnb?: { mappedColumns?: Record<string, string | null> } } | null)?.fnb?.mappedColumns ?? {};
      const det = detectDataType(mapped, rowsForDetect as never);
      if (det.suggested !== "other" && det.confidence !== "low") dt = det.suggested;
    }
    byDataType[dt] = (byDataType[dt] ?? 0) + 1;

    const rows = Array.isArray(ds.parsed_data) ? ds.parsed_data : [];
    for (const r of rows) {
      if (!inRange(r.date, opts.from)) continue;

      // Conflict resolution: skip rows already covered by a higher-priority source.
      const dedupKey = `${dt}::${r.date ?? ""}::${r.item ?? ""}`;
      if (r.date && r.item && seen.has(dedupKey)) continue;
      if (r.date && r.item) seen.add(dedupKey);

      const rev = r.revenue ?? 0;
      const cst = r.cost ?? 0;
      const prf = r.profit ?? (rev - cst);
      const qty = r.quantity ?? 0;

      if (dt === "waste") {
        wasteCost += cst || rev;
        continue;
      }
      if (COGS_TYPES.has(dt)) {
        // Purchases / actual COGS rows store the amount in revenue or cost col.
        cost += rev || cst;
        if (dt === "cogs") hasActualCogs = true;
        continue;
      }
      if (OPEX_TYPES.has(dt)) {
        // Operating expenses are tracked separately and MUST NOT enter the
        // gross-profit calc. They never contribute to revenue.
        opex += rev || cst;
        continue;
      }
      if (!REVENUE_TYPES.has(dt)) continue; // inventory etc. — skipped

      revenue += rev;
      cost += cst;
      profit += prf;
      quantity += qty;

      if (r.item) {
        const cur = items.get(r.item) ?? { revenue: 0, quantity: 0 };
        cur.revenue += rev;
        cur.quantity += qty;
        items.set(r.item, cur);
      }

      if (r.date) {
        const cur = tsMap.get(r.date) ?? { revenue: 0, cost: 0, profit: 0 };
        cur.revenue += rev;
        cur.cost += cst;
        cur.profit += prf;
        tsMap.set(r.date, cur);
      }
    }

    // Fall back to summary aggregates when no rows-in-range (e.g. summary-only)
    if (rows.length === 0 && ds.summary?.fnb) {
      const f = ds.summary.fnb;
      if (dt === "waste") wasteCost += f.totalCost;
      else if (COGS_TYPES.has(dt)) { cost += f.totalRevenue || f.totalCost; if (dt === "cogs") hasActualCogs = true; }
      else if (OPEX_TYPES.has(dt)) { opex += f.totalRevenue || f.totalCost; }
      else if (REVENUE_TYPES.has(dt)) {
        revenue += f.totalRevenue;
        cost += f.totalCost;
        profit += f.totalProfit;
        quantity += f.totalQuantity;
        for (const it of f.topItems ?? []) {
          const cur = items.get(it.item) ?? { revenue: 0, quantity: 0 };
          cur.revenue += it.revenue;
          cur.quantity += it.quantity;
          items.set(it.item, cur);
        }
      }
    }
  }

  const timeseries = Array.from(tsMap.entries())
    .map(([date, v]) => ({ date, ...v }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-60);

  const topItems = Array.from(items.entries())
    .map(([item, v]) => ({ item, ...v }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  return {
    revenue: round(revenue),
    cost: round(cost),
    operatingExpenses: round(opex),
    profit: round(profit || grossProfit(revenue, cost)),
    grossMarginPct: grossMarginPct(revenue, cost),
    foodCostRatioPct: foodCostRatioPct(revenue, cost),
    wasteCost: round(wasteCost),
    wasteRatePct: wasteRatePct(wasteCost, cost || wasteCost),
    quantity,
    uniqueItems: items.size,
    datasetCount: scoped.length,
    hasActualCogs,
    timeseries,
    topItems,
    byDataType,
  };
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

export const DATA_TYPE_OPTIONS: { value: DataType; ar: string; en: string }[] = [
  { value: "sales", ar: "مبيعات", en: "Sales" },
  { value: "menu_sales", ar: "مبيعات الأصناف", en: "Menu Sales" },
  { value: "cogs", ar: "تكلفة المبيعات", en: "COGS" },
  { value: "procurement", ar: "المشتريات", en: "Procurement" },
  { value: "expenses", ar: "مصاريف", en: "Expenses" },
  { value: "waste", ar: "هدر", en: "Waste" },
  { value: "inventory", ar: "مخزون", en: "Inventory" },
  { value: "other", ar: "أخرى", en: "Other" },
];

export const TEMPORAL_OPTIONS: { value: TemporalRange; ar: string; en: string }[] = [
  { value: "daily", ar: "يومي", en: "Daily" },
  { value: "weekly", ar: "أسبوعي", en: "Weekly" },
  { value: "monthly", ar: "شهري", en: "Monthly" },
  { value: "custom", ar: "مخصص", en: "Custom" },
];
