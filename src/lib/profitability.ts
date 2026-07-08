/**
 * Phase VI · Wave 1 — Profitability Engine.
 *
 * Computes profitability from existing normalized datasets, with two modes:
 *  - "actual"    → COGS is present in the data, profit is real.
 *  - "estimated" → COGS is missing, profit is derived from a ratio
 *                  (manual override → historical from this user's data →
 *                  industry benchmark fallback).
 *
 * Pure functions only. No I/O. Consumers (components / server fns) load
 * datasets and cogs_estimates rows and pass them in.
 */

import type { DatasetRecord, DataType } from "./dataset-aggregator";

/** Industry benchmark COGS ratio for F&B (food-service). Used when nothing
 *  better is available. Confidence kept low so the UI can flag it clearly. */
export const BENCHMARK_COGS_RATIO = 0.32;
export const BENCHMARK_CONFIDENCE = 0.35;
const MIN_PLAUSIBLE_COGS_RATIO = 0.12;
const MAX_PLAUSIBLE_COGS_RATIO = 0.65;

export type CogsMethod = "historical" | "benchmark" | "manual";

export interface CogsEstimate {
  scope: "sku" | "category" | "global";
  scope_value: string | null;
  cogs_ratio: number;
  method: CogsMethod;
  confidence: number;
}

export type ProfitMode = "actual" | "estimated";

export interface ProfitRow {
  key: string;          // SKU / category / branch label
  revenue: number;
  cost: number;
  profit: number;
  marginPct: number;
  contributionPct: number; // % of total profit
  mode: ProfitMode;
  cogsMethod?: CogsMethod;
  cogsConfidence?: number; // 0..1 — only meaningful when mode = "estimated"
}

export interface ProfitabilityResult {
  totals: {
    revenue: number;
    cost: number;
    profit: number;
    marginPct: number;
    mode: ProfitMode;
    /** Share of revenue that has actual COGS (0..1). 1.0 = fully real. */
    actualCoverage: number;
    /** Weighted average confidence across estimated rows. */
    estimatedConfidence: number;
  };
  bySku: ProfitRow[];
  byCategory: ProfitRow[];
  byBranch: ProfitRow[];
}

interface BucketAcc {
  revenue: number;
  actualCost: number;
  revenueWithActualCost: number;
  category?: string;
  branchLabel?: string;
}

const ACTUAL_COGS_DATA_TYPES: ReadonlySet<DataType> = new Set(["cogs"]);
/** Strict revenue whitelist — only these data types may contribute to revenue.
 *  Expenses, procurement, waste, inventory NEVER add to revenue, even if their
 *  row.revenue column happens to hold a positive value (common with expense
 *  imports that put the amount in a "value" column normalized into `revenue`).
 *  "other" is excluded so untagged demo/catalog CSVs cannot leak in. */
const REVENUE_DATA_TYPES: ReadonlySet<DataType> = new Set(["sales", "menu_sales"]);

function resolveRatio(
  sku: string | null,
  category: string | null,
  estimates: CogsEstimate[],
): { ratio: number; method: CogsMethod; confidence: number } {
  const normalize = (e: CogsEstimate) => {
    const ratio = e.cogs_ratio > 1 ? e.cogs_ratio / 100 : e.cogs_ratio;
    const bounded = Math.min(MAX_PLAUSIBLE_COGS_RATIO, Math.max(MIN_PLAUSIBLE_COGS_RATIO, ratio));
    const adjustedConfidence = bounded === ratio ? e.confidence : Math.min(e.confidence, 0.45);
    return { ratio: bounded, method: e.method, confidence: adjustedConfidence };
  };
  if (sku) {
    const e = estimates.find((x) => x.scope === "sku" && x.scope_value === sku);
    if (e) return normalize(e);
  }
  if (category) {
    const e = estimates.find((x) => x.scope === "category" && x.scope_value === category);
    if (e) return normalize(e);
  }
  const g = estimates.find((x) => x.scope === "global");
  if (g) return normalize(g);
  return { ratio: BENCHMARK_COGS_RATIO, method: "benchmark", confidence: BENCHMARK_CONFIDENCE };
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

function pct(n: number, d: number) {
  return d > 0 ? round((n / d) * 100) : 0;
}

function finalizeRow(
  key: string,
  acc: BucketAcc,
  estimates: CogsEstimate[],
  kind: "sku" | "category" | "branch",
  totalProfit: number,
): ProfitRow {
  const missingRev = Math.max(0, acc.revenue - acc.revenueWithActualCost);
  let estCost = 0;
  let methodForRow: CogsMethod | undefined;
  let confidenceForRow: number | undefined;

  if (missingRev > 0.01) {
    const r = resolveRatio(
      kind === "sku" ? key : null,
      kind === "category" ? key : acc.category ?? null,
      estimates,
    );
    estCost = missingRev * r.ratio;
    methodForRow = r.method;
    confidenceForRow = r.confidence;
  }

  const totalCost = acc.actualCost + estCost;
  const profit = acc.revenue - totalCost;
  const mode: ProfitMode = missingRev > 0.01 ? "estimated" : "actual";

  return {
    key,
    revenue: round(acc.revenue),
    cost: round(totalCost),
    profit: round(profit),
    marginPct: pct(profit, acc.revenue),
    contributionPct: pct(profit, totalProfit || 1),
    mode,
    cogsMethod: methodForRow,
    cogsConfidence: confidenceForRow,
  };
}

export function computeProfitability(
  datasets: DatasetRecord[],
  estimates: CogsEstimate[],
  opts: { from?: Date | null; branchId?: string } = {},
): ProfitabilityResult {
  const from = opts.from ?? null;
  const branchFilter = opts.branchId ?? "all";

  const skuBuckets = new Map<string, BucketAcc>();
  const catBuckets = new Map<string, BucketAcc>();
  const branchBuckets = new Map<string, BucketAcc>();

  let totalRevenue = 0;
  let totalActualCost = 0;
  let revenueWithActualCost = 0;
  let hasGlobalActualCogs = false;

  for (const ds of datasets) {
    if (branchFilter !== "all" && ds.id !== branchFilter) continue;
    const dt = ds.summary?.tags?.data_type ?? "other";
    const branchLabel = ds.name || "Unbranched";
    const rows = Array.isArray(ds.parsed_data) ? ds.parsed_data : [];

    for (const r of rows) {
      if (from && r.date && new Date(r.date) < from) continue;

      const rev = r.revenue ?? 0;
      const cst = r.cost ?? 0;

      // Only actual COGS can become profitability cost. Purchases, expenses,
      // and waste are separate control signals until reconciled, otherwise the
      // UI can show contradictory COGS/profit figures.
      if (ACTUAL_COGS_DATA_TYPES.has(dt)) {
        const br = branchBuckets.get(branchLabel) ?? {
          revenue: 0, actualCost: 0, revenueWithActualCost: 0, branchLabel,
        };
        br.actualCost += rev || cst; // procurement/expense rows store value in revenue col
        branchBuckets.set(branchLabel, br);
        totalActualCost += rev || cst;
        hasGlobalActualCogs = true;
        continue;
      }

      // Strict revenue gate: only sales/menu_sales/other contribute to revenue.
      // Expenses, procurement, waste, inventory are excluded entirely from the
      // profitability model — they belong to OPEX/control signals, not revenue.
      if (!REVENUE_DATA_TYPES.has(dt)) continue;

      if (rev <= 0 && cst <= 0) continue;

      totalRevenue += rev;
      const hasActual = cst > 0;
      if (hasActual) {
        totalActualCost += cst;
        revenueWithActualCost += rev;
      }

      const sku = (r.item ?? "").toString().trim() || "Unknown";
      const cat = ((r as { category?: string | null }).category ?? "Uncategorized")
        .toString().trim() || "Uncategorized";

      const s = skuBuckets.get(sku) ?? {
        revenue: 0, actualCost: 0, revenueWithActualCost: 0, category: cat,
      };
      s.revenue += rev;
      if (hasActual) { s.actualCost += cst; s.revenueWithActualCost += rev; }
      skuBuckets.set(sku, s);

      const c = catBuckets.get(cat) ?? {
        revenue: 0, actualCost: 0, revenueWithActualCost: 0,
      };
      c.revenue += rev;
      if (hasActual) { c.actualCost += cst; c.revenueWithActualCost += rev; }
      catBuckets.set(cat, c);

      const b = branchBuckets.get(branchLabel) ?? {
        revenue: 0, actualCost: 0, revenueWithActualCost: 0, branchLabel,
      };
      b.revenue += rev;
      if (hasActual) { b.actualCost += cst; b.revenueWithActualCost += rev; }
      branchBuckets.set(branchLabel, b);
    }
  }

  // First pass: figure out total profit so contribution % is computable.
  const effectiveRevenueWithActualCost = hasGlobalActualCogs && totalActualCost > 0 ? totalRevenue : revenueWithActualCost;
  const missingTotal = Math.max(0, totalRevenue - effectiveRevenueWithActualCost);
  const g = resolveRatio(null, null, estimates);
  const estTotalCost = missingTotal * g.ratio;
  const totalCost = totalActualCost + estTotalCost;
  const totalProfit = totalRevenue - totalCost;
  const totalMode: ProfitMode = missingTotal > 0.01 ? "estimated" : "actual";
  const actualCoverage = totalRevenue > 0 ? effectiveRevenueWithActualCost / totalRevenue : 1;

  const bySku = Array.from(skuBuckets.entries())
    .map(([k, a]) => finalizeRow(k, a, estimates, "sku", totalProfit))
    .sort((a, b) => b.revenue - a.revenue);

  const byCategory = Array.from(catBuckets.entries())
    .map(([k, a]) => finalizeRow(k, a, estimates, "category", totalProfit))
    .sort((a, b) => b.revenue - a.revenue);

  const byBranch = Array.from(branchBuckets.entries())
    .map(([k, a]) => finalizeRow(k, a, estimates, "branch", totalProfit))
    .sort((a, b) => b.revenue - a.revenue);

  // Weighted confidence over estimated rows.
  let confNum = 0, confDen = 0;
  for (const row of bySku) {
    if (row.mode === "estimated" && row.cogsConfidence != null) {
      confNum += row.cogsConfidence * row.revenue;
      confDen += row.revenue;
    }
  }
  const estimatedConfidence = confDen > 0 ? confNum / confDen : 0;

  return {
    totals: {
      revenue: round(totalRevenue),
      cost: round(totalCost),
      profit: round(totalProfit),
      marginPct: pct(totalProfit, totalRevenue),
      mode: totalMode,
      actualCoverage: round(actualCoverage * 100) / 100,
      estimatedConfidence: round(estimatedConfidence * 100) / 100,
    },
    bySku,
    byCategory,
    byBranch,
  };
}
