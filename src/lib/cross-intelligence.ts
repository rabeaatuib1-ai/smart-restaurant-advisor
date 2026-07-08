/**
 * Phase VI · Wave 4 — Cross-Dataset Intelligence Engine.
 *
 * Connects signals across Sales, Purchases, Expenses, Waste, Profitability,
 * Suppliers, and fuses them into ranked, explainable decisions.
 *
 * Pipeline:
 *   1. Build per-SKU and global temporal trends (current vs prior window).
 *   2. Run four rule families:
 *        A. Demand vs Supply Mismatch
 *        B. Cost Without Return
 *        C. SKU-level Leakage
 *        D. Margin Compression
 *   3. Fuse weak signals on the same entity → one strong decision with
 *      cross_signal_weight = number of merged signals.
 *   4. Score: impact × urgency × confidence × crossWeight.
 */

import type { DatasetRecord, DataType } from "./dataset-aggregator";
import { computeSupplierIntelligence } from "./supplier-intelligence";
import { computeSkuIntelligence } from "./sku-intelligence";
import { computeExpenseIntelligence } from "./expense-intelligence";
import { analyzeWasteLeakage } from "./waste-leakage";

const SALES_TYPES: ReadonlySet<DataType> = new Set(["sales", "menu_sales"]);
const PURCHASE_TYPES: ReadonlySet<DataType> = new Set(["procurement", "cogs"]);

export type CrossSignalKind =
  | "demand_supply_mismatch"
  | "cost_without_return"
  | "sku_leakage"
  | "margin_compression"
  | "supplier_overprice"
  | "expense_waste";

export type DecisionGroup = "revenue" | "cost" | "risk";

export interface CrossSignal {
  kind: CrossSignalKind;
  entity: string;            // SKU / supplier / category / "GLOBAL"
  entityType: "sku" | "supplier" | "category" | "global";
  /** SAR impact (positive = upside or quantified loss). */
  sarImpact: number;
  urgency: number;           // 0..1
  confidence: number;        // 0..1
  message: string;           // human readable
  datasets: DataType[];      // which datasets contributed
  details: Record<string, unknown>;
}

export interface FusedDecision {
  id: string;                // hash of group+entity+kinds
  group: DecisionGroup;
  entity: string;
  entityType: CrossSignal["entityType"];
  title: string;
  action: string;
  rationale: string;
  signals: CrossSignal[];
  sarImpact: number;
  /** impact × urgency × confidence × crossWeight, normalized 0..100. */
  priorityScore: number;
  crossSignalWeight: number;
  confidence: "low" | "medium" | "high";
  datasetsUsed: DataType[];
}

export interface CrossIntelligenceReport {
  hasData: boolean;
  signals: CrossSignal[];
  decisions: FusedDecision[];
  totalAddressableSar: number;
  byGroup: Record<DecisionGroup, FusedDecision[]>;
  topDecisions: FusedDecision[]; // capped at 7
  datasetsAvailable: DataType[];
}

/* ---------------------------- temporal helpers ---------------------------- */

interface SkuPeriodAgg {
  sku: string;
  prev: { revenue: number; qty: number; cost: number };
  curr: { revenue: number; qty: number; cost: number };
}

interface PeriodTotals {
  revenue: number;
  purchases: number;
  expenses: number;
  cogs: number;
}

function splitDate(datasets: DatasetRecord[]): Date | null {
  const dates: number[] = [];
  for (const ds of datasets) {
    const rows = Array.isArray(ds.parsed_data) ? ds.parsed_data : [];
    for (const r of rows) {
      if (!r.date) continue;
      const t = new Date(r.date).getTime();
      if (!isNaN(t)) dates.push(t);
    }
  }
  if (dates.length < 6) return null;
  dates.sort((a, b) => a - b);
  return new Date(dates[Math.floor(dates.length / 2)]);
}

function buildSkuTrends(datasets: DatasetRecord[], split: Date): Map<string, SkuPeriodAgg> {
  const map = new Map<string, SkuPeriodAgg>();
  for (const ds of datasets) {
    const dt = ds.summary?.tags?.data_type;
    if (!dt) continue;
    const rows = Array.isArray(ds.parsed_data) ? ds.parsed_data : [];
    for (const r of rows) {
      const sku = (r.item ?? "").toString().trim();
      if (!sku) continue;
      const date = r.date ? new Date(r.date) : null;
      if (!date || isNaN(date.getTime())) continue;
      const window: "prev" | "curr" = date < split ? "prev" : "curr";
      const agg = map.get(sku) ?? { sku, prev: { revenue: 0, qty: 0, cost: 0 }, curr: { revenue: 0, qty: 0, cost: 0 } };
      const qty = Number(r.quantity ?? 0) || 0;
      if (SALES_TYPES.has(dt)) {
        agg[window].revenue += Number(r.revenue ?? 0) || 0;
        agg[window].qty += qty;
      } else if (PURCHASE_TYPES.has(dt)) {
        agg[window].cost += Number((r as unknown as { procurement?: number }).procurement ?? r.cost ?? 0) || 0;
      }
      map.set(sku, agg);
    }
  }
  return map;
}

function buildPeriodTotals(datasets: DatasetRecord[], split: Date): { prev: PeriodTotals; curr: PeriodTotals } {
  const empty = (): PeriodTotals => ({ revenue: 0, purchases: 0, expenses: 0, cogs: 0 });
  const prev = empty(), curr = empty();
  for (const ds of datasets) {
    const dt = ds.summary?.tags?.data_type;
    if (!dt) continue;
    const rows = Array.isArray(ds.parsed_data) ? ds.parsed_data : [];
    for (const r of rows) {
      const date = r.date ? new Date(r.date) : null;
      if (!date || isNaN(date.getTime())) continue;
      const bucket = date < split ? prev : curr;
      const rev = Number(r.revenue ?? 0) || 0;
      const cost = Number(r.cost ?? 0) || 0;
      if (SALES_TYPES.has(dt)) bucket.revenue += rev;
      else if (dt === "procurement") bucket.purchases += Number((r as unknown as { procurement?: number }).procurement ?? cost ?? rev) || 0;
      else if (dt === "cogs") bucket.cogs += cost || rev;
      else if (dt === "expenses") bucket.expenses += cost || rev;
    }
  }
  return { prev, curr };
}

function pctChange(curr: number, prev: number): number {
  if (prev <= 0) return curr > 0 ? 1 : 0;
  return (curr - prev) / prev;
}

/* ---------------------------- rule families ---------------------------- */

function detectDemandSupplyMismatch(skuTrends: Map<string, SkuPeriodAgg>): CrossSignal[] {
  const out: CrossSignal[] = [];
  for (const t of skuTrends.values()) {
    const salesDelta = pctChange(t.curr.qty, t.prev.qty);
    const purchaseDelta = pctChange(t.curr.cost, t.prev.cost);
    // Need both signals to be meaningful (non-zero baseline on at least one side).
    if (t.prev.cost === 0 && t.curr.cost === 0) continue;

    if (purchaseDelta >= 0.15 && salesDelta <= 0.05) {
      // Overbuying / dead stock risk
      const excess = t.curr.cost - t.prev.cost;
      out.push({
        kind: "demand_supply_mismatch",
        entity: t.sku, entityType: "sku",
        sarImpact: Math.max(0, excess),
        urgency: Math.min(1, purchaseDelta),
        confidence: 0.7,
        message: `Purchases ↑${(purchaseDelta * 100).toFixed(0)}% but sales ${salesDelta >= 0 ? "flat" : "↓"} — dead-stock risk.`,
        datasets: ["procurement", "sales"],
        details: { salesDelta, purchaseDelta, mode: "overbuy" },
      });
    } else if (salesDelta >= 0.15 && purchaseDelta <= -0.05) {
      // Understock / missed revenue
      const missed = t.curr.revenue * Math.min(0.2, salesDelta - purchaseDelta);
      out.push({
        kind: "demand_supply_mismatch",
        entity: t.sku, entityType: "sku",
        sarImpact: Math.max(0, missed),
        urgency: Math.min(1, salesDelta),
        confidence: 0.7,
        message: `Sales ↑${(salesDelta * 100).toFixed(0)}% but purchases ↓ — stockout risk.`,
        datasets: ["sales", "procurement"],
        details: { salesDelta, purchaseDelta, mode: "understock" },
      });
    }
  }
  return out;
}

function detectCostWithoutReturn(periods: { prev: PeriodTotals; curr: PeriodTotals }): CrossSignal[] {
  const out: CrossSignal[] = [];
  const revDelta = pctChange(periods.curr.revenue, periods.prev.revenue);
  const expDelta = pctChange(periods.curr.expenses, periods.prev.expenses);
  if (periods.prev.expenses > 0 && expDelta >= 0.1 && Math.abs(revDelta) <= 0.03) {
    const overspend = periods.curr.expenses - periods.prev.expenses;
    out.push({
      kind: "cost_without_return",
      entity: "GLOBAL", entityType: "global",
      sarImpact: overspend,
      urgency: Math.min(1, expDelta),
      confidence: 0.75,
      message: `Expenses ↑${(expDelta * 100).toFixed(0)}% while revenue ${revDelta >= 0 ? "flat" : "↓"} — inefficient spend.`,
      datasets: ["expenses", "sales"],
      details: { revDelta, expDelta },
    });
  }
  return out;
}

function detectMarginCompression(periods: { prev: PeriodTotals; curr: PeriodTotals }): CrossSignal[] {
  const out: CrossSignal[] = [];
  const prevProfit = periods.prev.revenue - periods.prev.cogs - periods.prev.expenses;
  const currProfit = periods.curr.revenue - periods.curr.cogs - periods.curr.expenses;
  const revDelta = pctChange(periods.curr.revenue, periods.prev.revenue);
  const profitDelta = pctChange(currProfit, prevProfit);
  if (Math.abs(revDelta) <= 0.05 && profitDelta <= -0.1 && prevProfit > 0) {
    const lost = prevProfit - currProfit;
    out.push({
      kind: "margin_compression",
      entity: "GLOBAL", entityType: "global",
      sarImpact: lost,
      urgency: Math.min(1, Math.abs(profitDelta)),
      confidence: 0.8,
      message: `Revenue stable but profit ↓${(Math.abs(profitDelta) * 100).toFixed(0)}% — margin compression.`,
      datasets: ["sales", "cogs", "expenses"],
      details: { revDelta, profitDelta, lostProfit: lost },
    });
  }
  return out;
}

function detectSkuLeakage(datasets: DatasetRecord[]): CrossSignal[] {
  const report = analyzeWasteLeakage(datasets);
  if (!report.hasData) return [];
  return report.topLeakingSkus.slice(0, 10).map((s) => ({
    kind: "sku_leakage" as const,
    entity: s.sku,
    entityType: "sku" as const,
    sarImpact: s.unexplainedSar,
    urgency: s.severity === "high" ? 0.9 : s.severity === "medium" ? 0.6 : 0.4,
    confidence: s.severity === "high" ? 0.85 : 0.65,
    message: `${s.shrinkagePct.toFixed(0)}% of purchases unaccounted (${s.unexplainedQty.toFixed(0)} units).`,
    datasets: ["procurement", "sales", "waste"],
    details: { shrinkagePct: s.shrinkagePct, recommendation: s.recommendation },
  }));
}

function detectSupplierOverprice(datasets: DatasetRecord[]): CrossSignal[] {
  const supplier = computeSupplierIntelligence(datasets);
  return supplier.variances.slice(0, 10).map((v) => ({
    kind: "supplier_overprice" as const,
    entity: v.sku,
    entityType: "sku" as const,
    sarImpact: v.overpaidSar,
    urgency: Math.min(1, v.spreadPct / 100),
    confidence: 0.8,
    message: `Best supplier ${v.bestSupplier} undercuts ${v.worstSupplier} by ${v.spreadPct.toFixed(0)}%.`,
    datasets: ["procurement"],
    details: { bestSupplier: v.bestSupplier, worstSupplier: v.worstSupplier, spreadPct: v.spreadPct },
  }));
}

function detectExpenseWaste(datasets: DatasetRecord[]): CrossSignal[] {
  const expense = computeExpenseIntelligence(datasets);
  return expense.optimizations.slice(0, 10).map((o) => ({
    kind: "expense_waste" as const,
    entity: o.category,
    entityType: "category" as const,
    sarImpact: o.sarImpact,
    urgency: o.action === "eliminate" ? 0.8 : o.action === "reduce" ? 0.6 : 0.4,
    confidence: o.confidence === "high" ? 0.85 : o.confidence === "medium" ? 0.65 : 0.45,
    message: `${o.action.toUpperCase()}: ${o.rationale}`,
    datasets: ["expenses"],
    details: { action: o.action, classification: o.classification },
  }));
}

/* ---------------------------- fusion + scoring ---------------------------- */

const GROUP_FOR_KIND: Record<CrossSignalKind, DecisionGroup> = {
  demand_supply_mismatch: "revenue",
  cost_without_return: "cost",
  sku_leakage: "risk",
  margin_compression: "revenue",
  supplier_overprice: "cost",
  expense_waste: "cost",
};

function dominantGroup(signals: CrossSignal[]): DecisionGroup {
  const tally: Record<DecisionGroup, number> = { revenue: 0, cost: 0, risk: 0 };
  for (const s of signals) tally[GROUP_FOR_KIND[s.kind]] += s.sarImpact;
  return (Object.entries(tally).sort((a, b) => b[1] - a[1])[0][0] as DecisionGroup);
}

function buildAction(signals: CrossSignal[], entity: string, group: DecisionGroup): { title: string; action: string } {
  // Special-case the canonical "replace supplier for SKU X" fusion.
  const hasSupplier = signals.find((s) => s.kind === "supplier_overprice");
  const hasMargin = signals.find((s) => s.kind === "margin_compression" || s.kind === "sku_leakage");
  const hasDemand = signals.find((s) => s.kind === "demand_supply_mismatch");

  if (hasSupplier && (hasMargin || hasDemand)) {
    const best = (hasSupplier.details.bestSupplier as string) ?? "cheapest supplier";
    return {
      title: `Replace supplier for ${entity}`,
      action: `Switch ${entity} sourcing to ${best} and renegotiate pricing — multiple weak signals converge on this SKU.`,
    };
  }
  if (signals.length >= 2) {
    return {
      title: `${capGroup(group)} action — ${entity}`,
      action: `Address ${signals.length} converging signals on ${entity}: ${signals.map((s) => s.kind.replace(/_/g, " ")).join(", ")}.`,
    };
  }
  const s = signals[0];
  return {
    title: `${kindLabel(s.kind)} — ${entity}`,
    action: s.message,
  };
}

function kindLabel(k: CrossSignalKind): string {
  return ({
    demand_supply_mismatch: "Demand/Supply mismatch",
    cost_without_return: "Cost without return",
    sku_leakage: "SKU leakage",
    margin_compression: "Margin compression",
    supplier_overprice: "Supplier overprice",
    expense_waste: "Expense waste",
  } as Record<CrossSignalKind, string>)[k];
}

function capGroup(g: DecisionGroup): string {
  return g.charAt(0).toUpperCase() + g.slice(1);
}

function fuseSignals(signals: CrossSignal[]): FusedDecision[] {
  // Group by entity (global signals stay separate by kind).
  const buckets = new Map<string, CrossSignal[]>();
  for (const s of signals) {
    const key = s.entityType === "global" ? `global:${s.kind}` : `${s.entityType}:${s.entity}`;
    (buckets.get(key) ?? buckets.set(key, []).get(key)!).push(s);
  }

  const decisions: FusedDecision[] = [];
  for (const [key, group] of buckets) {
    const sarImpact = group.reduce((s, x) => s + x.sarImpact, 0);
    if (sarImpact < 50) continue;
    const crossWeight = group.length >= 3 ? 1.6 : group.length === 2 ? 1.3 : 1.0;
    const avgConfidence = group.reduce((s, x) => s + x.confidence, 0) / group.length;
    const maxUrgency = Math.max(...group.map((x) => x.urgency));
    // Normalize sarImpact to a 0..1 scale via log dampener: ln(1+sar)/ln(1+1e6)
    const impactScore = Math.log1p(sarImpact) / Math.log1p(1_000_000);
    const raw = impactScore * maxUrgency * avgConfidence * crossWeight;
    const priorityScore = Math.round(Math.min(100, raw * 100));

    const grp = dominantGroup(group);
    const entity = group[0].entity;
    const { title, action } = buildAction(group, entity, grp);
    const datasetsUsed = Array.from(new Set(group.flatMap((s) => s.datasets)));
    const rationale = group.length > 1
      ? `${group.length} converging signals: ${group.map((g) => kindLabel(g.kind)).join(" + ")}.`
      : group[0].message;
    const confidenceBand: FusedDecision["confidence"] =
      avgConfidence >= 0.75 ? "high" : avgConfidence >= 0.55 ? "medium" : "low";

    decisions.push({
      id: key,
      group: grp,
      entity,
      entityType: group[0].entityType,
      title, action, rationale,
      signals: group,
      sarImpact,
      priorityScore,
      crossSignalWeight: crossWeight,
      confidence: confidenceBand,
      datasetsUsed,
    });
  }

  decisions.sort((a, b) => b.priorityScore - a.priorityScore);
  return decisions;
}

/* ---------------------------- public entrypoint ---------------------------- */

export function computeCrossIntelligence(datasets: DatasetRecord[]): CrossIntelligenceReport {
  const datasetsAvailable = Array.from(new Set(
    datasets.map((d) => d.summary?.tags?.data_type).filter(Boolean) as DataType[],
  ));
  if (datasets.length === 0) {
    return {
      hasData: false, signals: [], decisions: [], totalAddressableSar: 0,
      byGroup: { revenue: [], cost: [], risk: [] }, topDecisions: [],
      datasetsAvailable,
    };
  }

  const split = splitDate(datasets);
  const signals: CrossSignal[] = [];

  if (split) {
    const skuTrends = buildSkuTrends(datasets, split);
    const periods = buildPeriodTotals(datasets, split);
    signals.push(...detectDemandSupplyMismatch(skuTrends));
    signals.push(...detectCostWithoutReturn(periods));
    signals.push(...detectMarginCompression(periods));
  }
  signals.push(...detectSkuLeakage(datasets));
  signals.push(...detectSupplierOverprice(datasets));
  signals.push(...detectExpenseWaste(datasets));

  // Touch SKU intelligence so its existence shapes datasetsAvailable narrative
  // (no extra signals — it's already covered via menu engineering elsewhere).
  void computeSkuIntelligence(datasets);

  const decisions = fuseSignals(signals);
  const byGroup: Record<DecisionGroup, FusedDecision[]> = {
    revenue: decisions.filter((d) => d.group === "revenue"),
    cost: decisions.filter((d) => d.group === "cost"),
    risk: decisions.filter((d) => d.group === "risk"),
  };
  const totalAddressableSar = decisions.reduce((s, d) => s + d.sarImpact, 0);

  return {
    hasData: decisions.length > 0,
    signals,
    decisions,
    totalAddressableSar,
    byGroup,
    topDecisions: decisions.slice(0, 7),
    datasetsAvailable,
  };
}
