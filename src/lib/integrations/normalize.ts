/**
 * Data Normalization Layer
 *
 * NormalizedRow (from sync-engine) → dataset-aggregator-compatible summary.
 * Every POS, regardless of original schema, ends up in the same shape used
 * by metrics.ts (revenue, cost, waste, gross_margin_pct, cogs_pct).
 */
import type { NormalizedRow } from "./sync-engine";

export interface NormalizedSummary {
  revenue: number;
  cost: number;
  waste: number;
  units: number;
  gross_margin_pct: number;
  cogs_pct: number;
  waste_pct: number;
  row_count: number;
  branches: string[];
  categories: string[];
  date_range: { from: string | null; to: string | null };
  by_item: Array<{ name: string; revenue: number; cost: number; units: number }>;
}

export function normalizeToSummary(rows: NormalizedRow[]): NormalizedSummary {
  let revenue = 0, cost = 0, waste = 0, units = 0;
  const branches = new Set<string>();
  const categories = new Set<string>();
  const items = new Map<string, { revenue: number; cost: number; units: number }>();
  let from: string | null = null, to: string | null = null;

  for (const r of rows) {
    revenue += r.revenue ?? 0;
    cost    += r.cost ?? 0;
    waste   += r.waste ?? 0;
    units   += r.quantity ?? 0;
    if (r.branch) branches.add(r.branch);
    if (r.category) categories.add(r.category);
    if (r.itemName) {
      const cur = items.get(r.itemName) ?? { revenue: 0, cost: 0, units: 0 };
      cur.revenue += r.revenue ?? 0;
      cur.cost    += r.cost ?? 0;
      cur.units   += r.quantity ?? 0;
      items.set(r.itemName, cur);
    }
    if (r.date) {
      if (!from || r.date < from) from = r.date;
      if (!to || r.date > to) to = r.date;
    }
  }

  const gross_margin_pct = revenue > 0 ? ((revenue - cost) / revenue) * 100 : 0;
  const cogs_pct = revenue > 0 ? (cost / revenue) * 100 : 0;
  const waste_pct = revenue > 0 ? (waste / revenue) * 100 : 0;

  return {
    revenue, cost, waste, units,
    gross_margin_pct, cogs_pct, waste_pct,
    row_count: rows.length,
    branches: [...branches],
    categories: [...categories],
    date_range: { from, to },
    by_item: [...items.entries()]
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 50),
  };
}

/** Shape compatible with `datasets.parsed_data` + `datasets.summary` columns. */
export function toDatasetPayload(rows: NormalizedRow[]) {
  return {
    parsed_data: { rows: rows.map((r) => ({ ...r, raw: undefined })) },
    summary: normalizeToSummary(rows),
  };
}
