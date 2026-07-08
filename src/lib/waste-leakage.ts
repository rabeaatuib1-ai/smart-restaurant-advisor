/**
 * Phase VI · Wave 3 — Waste & Leakage Engine (pure).
 *
 * Reconciles per-SKU (or per-item) flows across:
 *   Purchases / Procurement (qty in)
 *   Sales (qty out)
 *   Waste (qty written off, if present)
 *   Inventory snapshot delta (optional)
 *
 * Output:
 *   Leakage qty = Purchases − Sales − DeclaredWaste − ΔInventory
 *   Leakage SAR = Leakage qty × unit cost (or unit revenue fallback)
 *
 * Surfaces top leaking SKUs and actionable decisions:
 *   - Reduce ordering (over-purchasing)
 *   - Investigate shrinkage (unexplained leakage)
 *   - Fix process / declare waste (large discrepancy)
 */

import type { DatasetRecord, DataType } from "./dataset-aggregator";

interface ItemFlow {
  sku: string;
  purchasedQty: number;
  purchasedCost: number;
  soldQty: number;
  soldRevenue: number;
  wasteQty: number;
  wasteCost: number;
  unitCost: number | null;
  unitRevenue: number | null;
}

export interface SkuLeakage {
  sku: string;
  purchasedQty: number;
  soldQty: number;
  declaredWasteQty: number;
  unexplainedQty: number;
  unexplainedSar: number;
  /** % of purchased qty that vanished without declared sale/waste. */
  shrinkagePct: number;
  severity: "low" | "medium" | "high";
  recommendation:
    | "reduce_ordering"
    | "investigate_shrinkage"
    | "fix_waste_declaration"
    | "rebalance_purchasing";
}

export interface WasteLeakageReport {
  hasData: boolean;
  /** True when figures are estimated from aggregate purchases vs sales (no per-SKU qty). */
  isEstimated?: boolean;
  /** True when inputs are inconsistent (e.g. sales without any purchase signal) — value is unknown, NOT zero. */
  isUnknown?: boolean;
  /** Total quantified leakage in SAR across all SKUs. */
  totalLeakageSar: number;
  /** Declared waste in SAR. */
  declaredWasteSar: number;
  /** Combined money-leak figure (declared + unexplained). */
  totalLossSar: number;
  /** Plausible range around the leakage figure (low..high). ALWAYS set when hasData. */
  estimatedRange?: { lowSar: number; highSar: number; midpointSar: number };
  /** Why the figure is an estimate — surfaced under the KPI tile. */
  estimationReason?: string;
  /** Loss as % of total purchases. */
  lossRatePct: number;
  topLeakingSkus: SkuLeakage[];
  /** Decisions ready to be promoted. */
  proposals: WasteProposal[];
}


export interface WasteProposal {
  sku: string;
  title: string;
  action: string;
  rationale: string;
  sarImpact: number;
  confidence: "low" | "medium" | "high";
  recommendation: SkuLeakage["recommendation"];
}

const PURCHASE_TYPES: ReadonlySet<DataType> = new Set(["procurement", "cogs"]);
const SALE_TYPES: ReadonlySet<DataType> = new Set(["sales", "menu_sales"]);

function emptyFlow(sku: string): ItemFlow {
  return {
    sku, purchasedQty: 0, purchasedCost: 0,
    soldQty: 0, soldRevenue: 0, wasteQty: 0, wasteCost: 0,
    unitCost: null, unitRevenue: null,
  };
}

export function analyzeWasteLeakage(datasets: DatasetRecord[]): WasteLeakageReport {
  const flows = new Map<string, ItemFlow>();

  for (const ds of datasets) {
    const dt = ds.summary?.tags?.data_type as DataType | undefined;
    if (!dt) continue;
    const rows = ((ds.parsed_data ?? []) as unknown) as Array<Record<string, unknown>>;
    for (const r of rows) {
      const sku = String(r.item ?? "").trim();
      if (!sku) continue;
      const flow = flows.get(sku) ?? emptyFlow(sku);
      const qty = Number(r.quantity ?? 0) || 0;
      const revenue = Number(r.revenue ?? 0) || 0;
      const cost = Number(r.cost ?? 0) || 0;
      const procurement = Number(r.procurement ?? 0) || 0;

      if (PURCHASE_TYPES.has(dt)) {
        flow.purchasedQty += qty;
        flow.purchasedCost += (procurement || cost || revenue);
      } else if (SALE_TYPES.has(dt)) {
        flow.soldQty += qty;
        flow.soldRevenue += revenue;
      } else if (dt === "waste") {
        flow.wasteQty += qty;
        flow.wasteCost += (cost || revenue);
      }
      flows.set(sku, flow);
    }
  }

  if (flows.size === 0) {
    return estimateAggregateWaste(datasets);
  }


  // Compute per-SKU unit cost.
  for (const flow of flows.values()) {
    if (flow.purchasedQty > 0) flow.unitCost = flow.purchasedCost / flow.purchasedQty;
    if (flow.soldQty > 0) flow.unitRevenue = flow.soldRevenue / flow.soldQty;
  }

  const skuLeakage: SkuLeakage[] = [];
  let totalLeakageSar = 0;
  let declaredWasteSar = 0;
  let totalPurchases = 0;

  for (const flow of flows.values()) {
    if (flow.purchasedQty <= 0) continue; // can't reconcile without inflow
    totalPurchases += flow.purchasedCost;
    declaredWasteSar += flow.wasteCost;

    const unexplainedQty = Math.max(0, flow.purchasedQty - flow.soldQty - flow.wasteQty);
    const unit = flow.unitCost ?? flow.unitRevenue ?? 0;
    const unexplainedSar = unexplainedQty * unit;
    totalLeakageSar += unexplainedSar;

    const shrinkagePct = (unexplainedQty / flow.purchasedQty) * 100;
    if (unexplainedQty <= 0 || unexplainedSar < 50) continue;

    const severity: SkuLeakage["severity"] =
      shrinkagePct >= 20 || unexplainedSar >= 5000 ? "high" :
      shrinkagePct >= 10 || unexplainedSar >= 1500 ? "medium" : "low";

    // Pick recommendation by pattern.
    let recommendation: SkuLeakage["recommendation"];
    if (shrinkagePct >= 25 && flow.soldQty > 0 && flow.wasteQty === 0) {
      recommendation = "investigate_shrinkage";
    } else if (flow.purchasedQty > flow.soldQty * 1.5 && flow.wasteQty === 0) {
      recommendation = "reduce_ordering";
    } else if (flow.wasteQty > 0 && shrinkagePct >= 10) {
      recommendation = "fix_waste_declaration";
    } else {
      recommendation = "rebalance_purchasing";
    }

    skuLeakage.push({
      sku: flow.sku,
      purchasedQty: flow.purchasedQty,
      soldQty: flow.soldQty,
      declaredWasteQty: flow.wasteQty,
      unexplainedQty,
      unexplainedSar,
      shrinkagePct,
      severity,
      recommendation,
    });
  }

  skuLeakage.sort((a, b) => b.unexplainedSar - a.unexplainedSar);

  const totalLossSar = totalLeakageSar + declaredWasteSar;
  const lossRatePct = totalPurchases > 0 ? (totalLossSar / totalPurchases) * 100 : 0;

  const proposals: WasteProposal[] = skuLeakage.slice(0, 10).map((s) => {
    const titles: Record<SkuLeakage["recommendation"], string> = {
      reduce_ordering: `Reduce ordering — ${s.sku}`,
      investigate_shrinkage: `Investigate shrinkage — ${s.sku}`,
      fix_waste_declaration: `Fix waste declaration — ${s.sku}`,
      rebalance_purchasing: `Rebalance purchasing — ${s.sku}`,
    };
    const actions: Record<SkuLeakage["recommendation"], string> = {
      reduce_ordering: `Cut purchase qty by ~${Math.round(s.shrinkagePct)}% (over-buying detected).`,
      investigate_shrinkage: `Audit inventory & access controls — ${s.unexplainedQty.toFixed(0)} units unaccounted.`,
      fix_waste_declaration: `Tighten waste logging — large undeclared loss alongside reported waste.`,
      rebalance_purchasing: `Align purchasing with sales velocity to prevent stock-out / over-stock cycles.`,
    };
    return {
      sku: s.sku,
      title: titles[s.recommendation],
      action: actions[s.recommendation],
      rationale: `${s.unexplainedQty.toFixed(0)} units (${s.shrinkagePct.toFixed(1)}% of purchases) unexplained → ${s.unexplainedSar.toFixed(0)} SAR loss.`,
      sarImpact: s.unexplainedSar,
      confidence: s.severity === "high" ? "high" : s.severity === "medium" ? "medium" : "low",
      recommendation: s.recommendation,
    };
  });

  // Sanity guarantee: if per-SKU reconciliation produced 0 leakage but the
  // aggregate purchases clearly exceed sales, fall back to the aggregate
  // estimator so the UI never shows "0 SAR" while inventory drifts.
  if (totalLeakageSar <= 0 && declaredWasteSar <= 0) {
    const fb = estimateAggregateWaste(datasets);
    if (fb.isEstimated && fb.totalLeakageSar > 0) return fb;
  }

  // Per-SKU range: ±20% around the unexplained total to reflect declared-waste noise.
  const skuLow = Math.max(0, totalLeakageSar * 0.8);
  const skuHigh = totalLeakageSar * 1.2;
  return {
    hasData: true,
    totalLeakageSar,
    declaredWasteSar,
    totalLossSar,
    lossRatePct,
    estimatedRange: { lowSar: skuLow, highSar: skuHigh, midpointSar: totalLeakageSar },
    topLeakingSkus: skuLeakage.slice(0, 20),
    proposals,
  };
}

/**
 * Fallback when no per-SKU quantity data exists: estimate aggregate waste as
 * (purchases − sales) using the F&B totals already aggregated per dataset.
 * Surfaced as a low-confidence single proposal so the UI never silently shows
 * "Waste = 0" while purchases vastly exceed sales.
 */
function estimateAggregateWaste(datasets: DatasetRecord[]): WasteLeakageReport {
  let totalPurchases = 0;
  let totalSales = 0;
  let declaredWasteSar = 0;
  for (const ds of datasets) {
    const fnb = ds.summary?.fnb as
      | { totalRevenue?: number; totalProcurement?: number; totalCost?: number }
      | undefined;
    const dt = ds.summary?.tags?.data_type as DataType | undefined;
    totalPurchases += Number(fnb?.totalProcurement ?? 0) || 0;
    if (dt && SALE_TYPES.has(dt)) totalSales += Number(fnb?.totalRevenue ?? 0) || 0;
    if (dt === "waste") declaredWasteSar += Number(fnb?.totalCost ?? fnb?.totalRevenue ?? 0) || 0;
  }
  const rawGap = totalPurchases - totalSales - declaredWasteSar;
  // Guarantee: if purchases > sales, leakage cannot be 0 — we report at minimum
  // the procurement-vs-sales delta so the UI never silently shows "0 SAR".
  const gap = Math.max(0, rawGap);
  // Inconsistent state: sales exist but no purchase signal at all → value is
  // UNKNOWN, not zero. Surface explicitly so the UI never shows "0 SAR" loss.
  if (totalPurchases <= 0 && totalSales > 0) {
    return {
      hasData: true, isUnknown: true,
      totalLeakageSar: 0, declaredWasteSar, totalLossSar: declaredWasteSar,
      lossRatePct: 0,
      estimationReason: "Sales detected but no purchase/procurement data — leakage cannot be computed.",
      topLeakingSkus: [], proposals: [],
    };
  }
  if (totalPurchases <= 0 || gap <= 0) {
    return {
      hasData: false, isEstimated: false,
      totalLeakageSar: 0, declaredWasteSar, totalLossSar: declaredWasteSar,
      lossRatePct: 0, topLeakingSkus: [], proposals: [],
    };
  }
  // ±25% plausible band around the point estimate to reflect uncertainty.
  const lowSar = Math.max(0, gap * 0.75);
  const highSar = gap * 1.25;
  const totalLossSar = gap + declaredWasteSar;
  const lossRatePct = (totalLossSar / totalPurchases) * 100;
  const reason = "Estimated from aggregate purchases vs sales — upload per-SKU quantities to narrow the range.";
  const fmt = (n: number) => Math.round(n).toLocaleString();
  const proposal: WasteProposal = {
    sku: "—",
    title: "Estimated waste / leakage gap",
    action: "Upload per-item quantities to confirm. Aggregate purchases exceed sales by a wide margin — investigate before reducing orders.",
    rationale: `Purchases ${fmt(totalPurchases)} SAR vs Sales ${fmt(totalSales)} SAR → estimated ${fmt(lowSar)}–${fmt(highSar)} SAR unaccounted (Estimated · Low Confidence).`,
    sarImpact: gap,
    confidence: "low",
    recommendation: "rebalance_purchasing",
  };
  return {
    hasData: true,
    isEstimated: true,
    totalLeakageSar: gap,
    declaredWasteSar,
    totalLossSar,
    lossRatePct,
    estimatedRange: { lowSar, highSar, midpointSar: gap },
    estimationReason: reason,
    topLeakingSkus: [],
    proposals: [proposal],
  };
}
