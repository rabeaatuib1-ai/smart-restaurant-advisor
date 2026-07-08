/**
 * Phase VII · Wave A — SKU Cost Coverage Tracker.
 *
 * Computes % of revenue-bearing SKUs that have a linked unit cost. Drives the
 * Cost Activation Panel progress bar and feeds the Readiness Gate when
 * `trust.cogsCoverage` is not authoritative (e.g. uploads without explicit
 * cost columns but with downstream cogs_estimates).
 */
import type { DatasetRecord, DataType } from "./dataset-aggregator";
import { normalizeSku } from "./product-mapping";

export interface CostCoverageReport {
  totalSkus: number;
  skusWithCost: number;
  coveragePct: number; // 0..100
  missingTopSkus: Array<{ sku: string; soldRevenue: number }>;
}

const SALE_TYPES = new Set<DataType>(["sales", "menu_sales"]);
const COST_TYPES = new Set<DataType>(["procurement", "cogs"]);

export function computeCostCoverage(datasets: DatasetRecord[]): CostCoverageReport {
  const sold = new Map<string, { raw: string; revenue: number }>();
  const costed = new Set<string>();

  for (const ds of datasets) {
    const dt = ds.summary?.tags?.data_type as DataType | undefined;
    if (!dt) continue;
    const rows = ((ds.parsed_data ?? []) as unknown) as Array<Record<string, unknown>>;
    for (const r of rows) {
      const rawSku = String(r.item ?? r.sku ?? "").trim();
      if (!rawSku) continue;
      const key = normalizeSku(rawSku);
      if (!key) continue;
      if (SALE_TYPES.has(dt)) {
        const rev = Number(r.revenue ?? 0) || 0;
        const cur = sold.get(key) ?? { raw: rawSku, revenue: 0 };
        cur.revenue += rev;
        sold.set(key, cur);
      }
      if (COST_TYPES.has(dt)) {
        const cost = Number(r.cost ?? r.procurement ?? 0) || 0;
        if (cost > 0) costed.add(key);
      }
    }
  }

  const totalSkus = sold.size;
  let skusWithCost = 0;
  for (const key of sold.keys()) if (costed.has(key)) skusWithCost++;

  const coveragePct = totalSkus > 0 ? (skusWithCost / totalSkus) * 100 : 0;
  const missingTopSkus = Array.from(sold.entries())
    .filter(([key]) => !costed.has(key))
    .sort((a, b) => b[1].revenue - a[1].revenue)
    .slice(0, 8)
    .map(([, v]) => ({ sku: v.raw, soldRevenue: v.revenue }));

  return { totalSkus, skusWithCost, coveragePct, missingTopSkus };
}
