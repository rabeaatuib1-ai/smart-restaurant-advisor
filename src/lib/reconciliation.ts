/**
 * Phase VI · Wave 5 — Reconciliation Engine.
 *
 * Pure functions that reconcile money across overlapping data sources.
 * Three reconciliations: Revenue (POS vs Sales reports vs Deposits),
 * COGS (Recipe vs Ingredients vs Purchase ratio vs Estimated),
 * Cashflow (Inflows vs Outflows over the same period).
 *
 * No I/O. Caller passes `financial_facts` rows.
 */

export type FactKind =
  | "sales" | "purchases" | "expenses" | "cogs"
  | "sku_sales" | "waste" | "trial_balance" | "balance_sheet" | "invoice";

export interface FFRow {
  period: string;            // YYYY-MM-DD
  kind: FactKind;
  amount_sar: number;
  source_dataset_id?: string | null;
  meta?: Record<string, unknown> | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Revenue Reconciliation
// ─────────────────────────────────────────────────────────────────────────────

export interface RevenueSource {
  label: string;             // "POS", "Sales report", "Bank deposits"
  amount: number;
  datasetCount: number;
  origin: "pos" | "sales_report" | "deposit" | "unknown";
}

export interface RevenueReconciliation {
  sources: RevenueSource[];
  primary: RevenueSource | null;     // chosen source of truth
  maxGapSar: number;                  // largest absolute gap between any two sources
  maxGapPct: number;                  // gap / primary (0..1)
  status: "matched" | "minor" | "material" | "missing";
  unreconciledSar: number;            // primary - lowest source
  message: string;
}

const MINOR_GAP_PCT = 0.02;   // <2% gap → "matched/minor"
const MATERIAL_GAP_PCT = 0.05; // >5% gap → "material"

function classifyRevenueOrigin(meta: Record<string, unknown> | null | undefined): RevenueSource["origin"] {
  if (!meta) return "unknown";
  const sys = String(meta.source_system ?? meta.system ?? "").toLowerCase();
  const tag = String(meta.tag ?? meta.channel ?? "").toLowerCase();
  if (sys.includes("pos") || tag.includes("pos")) return "pos";
  if (sys.includes("bank") || sys.includes("deposit") || tag.includes("deposit")) return "deposit";
  if (sys.includes("report") || tag.includes("report") || tag.includes("sales_report")) return "sales_report";
  return "unknown";
}

export function reconcileRevenue(rows: FFRow[]): RevenueReconciliation {
  const sales = rows.filter((r) => r.kind === "sales");
  if (sales.length === 0) {
    return {
      sources: [], primary: null, maxGapSar: 0, maxGapPct: 0,
      status: "missing", unreconciledSar: 0,
      message: "No revenue data uploaded yet.",
    };
  }

  const byOrigin = new Map<RevenueSource["origin"], RevenueSource>();
  for (const r of sales) {
    const origin = classifyRevenueOrigin(r.meta);
    const cur = byOrigin.get(origin) ?? { label: labelFor(origin), amount: 0, datasetCount: 0, origin };
    cur.amount += Number(r.amount_sar) || 0;
    if (r.source_dataset_id) cur.datasetCount += 1;
    byOrigin.set(origin, cur);
  }

  const sources = [...byOrigin.values()].sort((a, b) => b.amount - a.amount);
  // Priority: pos > sales_report > deposit > unknown
  const priority: RevenueSource["origin"][] = ["pos", "sales_report", "deposit", "unknown"];
  const primary = priority.map((p) => sources.find((s) => s.origin === p)).find(Boolean) ?? sources[0];

  let maxGap = 0;
  for (let i = 0; i < sources.length; i++) {
    for (let j = i + 1; j < sources.length; j++) {
      maxGap = Math.max(maxGap, Math.abs(sources[i].amount - sources[j].amount));
    }
  }
  const gapPct = primary && primary.amount > 0 ? maxGap / primary.amount : 0;
  const lowest = sources.length > 1 ? Math.min(...sources.map((s) => s.amount)) : (primary?.amount ?? 0);
  const unreconciled = (primary?.amount ?? 0) - lowest;

  let status: RevenueReconciliation["status"];
  if (sources.length < 2) status = "matched";
  else if (gapPct <= MINOR_GAP_PCT) status = "matched";
  else if (gapPct <= MATERIAL_GAP_PCT) status = "minor";
  else status = "material";

  const message =
    status === "matched" ? `Revenue sources align within ${(gapPct * 100).toFixed(1)}%.`
    : status === "minor" ? `Minor revenue gap of ${(gapPct * 100).toFixed(1)}% across sources.`
    : status === "material" ? `Material gap of ${(gapPct * 100).toFixed(1)}% — investigate side sales or missing sessions.`
    : "Revenue data missing.";

  return { sources, primary: primary ?? null, maxGapSar: maxGap, maxGapPct: gapPct, status, unreconciledSar: unreconciled, message };
}

function labelFor(o: RevenueSource["origin"]): string {
  return o === "pos" ? "POS"
    : o === "sales_report" ? "Sales report"
    : o === "deposit" ? "Bank deposits"
    : "Other source";
}

// ─────────────────────────────────────────────────────────────────────────────
// COGS Reconciliation (Priority Logic + Source of Truth)
// ─────────────────────────────────────────────────────────────────────────────

export type CogsMethod = "recipe" | "ingredients" | "purchase_ratio" | "estimated";

export interface CogsCandidate {
  method: CogsMethod;
  ratio: number;             // 0..1
  cogsSar: number;
  confidence: number;        // 0..1
  available: boolean;
  note: string;
}

export interface CogsReconciliation {
  revenue: number;
  candidates: CogsCandidate[];
  sourceOfTruth: CogsCandidate | null;
  conflictDetected: boolean;
  maxRatioGap: number;       // max - min available ratio
  message: string;
}

const METHOD_PRIORITY: CogsMethod[] = ["recipe", "ingredients", "purchase_ratio", "estimated"];
const METHOD_CONFIDENCE: Record<CogsMethod, number> = {
  recipe: 0.95,
  ingredients: 0.8,
  purchase_ratio: 0.65,
  estimated: 0.35,
};
const PLAUSIBLE_COGS_MIN = 0.12;
const PLAUSIBLE_COGS_MAX = 0.65;

function safeCogsRatio(value: number): number {
  const normalized = value > 1 ? value / 100 : value;
  if (!Number.isFinite(normalized) || normalized <= 0) return 0.32;
  return Math.min(PLAUSIBLE_COGS_MAX, Math.max(PLAUSIBLE_COGS_MIN, normalized));
}

export interface CogsInputs {
  revenue: number;
  recipeCogs?: number | null;          // sum of (recipe cost * qty sold)
  ingredientCost?: number | null;      // raw ingredient cost charged to period
  purchases?: number | null;           // total purchases SAR in period
  benchmarkRatio?: number;             // default 0.32 (F&B)
  manualOverrideRatio?: number | null; // user-set
}

export function reconcileCogs(input: CogsInputs): CogsReconciliation {
  const revenue = Math.max(0, input.revenue);
  const benchmarkRatio = input.benchmarkRatio ?? 0.32;
  const candidates: CogsCandidate[] = [];

  // 1. Recipe-based
  if (input.recipeCogs != null && revenue > 0) {
    candidates.push({
      method: "recipe",
      ratio: input.recipeCogs / revenue,
      cogsSar: input.recipeCogs,
      confidence: METHOD_CONFIDENCE.recipe,
      available: true,
      note: "Computed from recipes × sold quantities (highest accuracy).",
    });
  }
  // 2. Ingredients cost
  if (input.ingredientCost != null && revenue > 0) {
    candidates.push({
      method: "ingredients",
      ratio: input.ingredientCost / revenue,
      cogsSar: input.ingredientCost,
      confidence: METHOD_CONFIDENCE.ingredients,
      available: true,
      note: "Direct ingredient cost allocated to the period.",
    });
  }
  // 3. Purchase ratio (purchases used as proxy)
  if (input.purchases != null && input.purchases > 0 && revenue > 0) {
    const rawRatio = input.purchases / revenue;
    const plausible = rawRatio >= PLAUSIBLE_COGS_MIN && rawRatio <= PLAUSIBLE_COGS_MAX;
    candidates.push({
      method: "purchase_ratio",
      ratio: Math.min(1, rawRatio),
      cogsSar: input.purchases,
      confidence: plausible ? METHOD_CONFIDENCE.purchase_ratio : 0.25,
      available: plausible,
      note: plausible
        ? "Purchases ÷ revenue — proxy only when consumption ratio is plausible."
        : `Purchases imply ${(rawRatio * 100).toFixed(0)}% COGS, outside the safe F&B range (${(PLAUSIBLE_COGS_MIN * 100).toFixed(0)}–${(PLAUSIBLE_COGS_MAX * 100).toFixed(0)}%). Not selected as COGS.`,
    });
  }
  // 4. Estimated (manual override or benchmark)
  const estRatio = safeCogsRatio(input.manualOverrideRatio ?? benchmarkRatio);
  candidates.push({
    method: "estimated",
    ratio: estRatio,
    cogsSar: revenue * estRatio,
    confidence: input.manualOverrideRatio != null ? 0.55 : METHOD_CONFIDENCE.estimated,
    available: true,
    note: input.manualOverrideRatio != null
      ? `Manual COGS ratio override, bounded to a sane operating range (${(estRatio * 100).toFixed(0)}%).`
      : `Industry benchmark for F&B (${(estRatio * 100).toFixed(0)}%) used until actual COGS is uploaded.`,
  });

  // Pick source of truth by priority order
  let sourceOfTruth: CogsCandidate | null = null;
  for (const m of METHOD_PRIORITY) {
    const c = candidates.find((x) => x.method === m && x.available);
    if (c) { sourceOfTruth = c; break; }
  }

  const realCandidates = candidates.filter((c) => c.method !== "estimated");
  let maxRatioGap = 0;
  if (realCandidates.length >= 2) {
    const ratios = realCandidates.map((c) => c.ratio);
    maxRatioGap = Math.max(...ratios) - Math.min(...ratios);
  }
  const conflictDetected = maxRatioGap > 0.1; // >10pp spread between real sources

  const message = !sourceOfTruth
    ? "No COGS data available."
    : conflictDetected
      ? `COGS methods disagree by ${(maxRatioGap * 100).toFixed(1)}pp — using ${sourceOfTruth.method.replace("_", " ")} as source of truth.`
      : `COGS source: ${sourceOfTruth.method.replace("_", " ")} (${(sourceOfTruth.confidence * 100).toFixed(0)}% confidence).`;

  return { revenue, candidates, sourceOfTruth, conflictDetected, maxRatioGap, message };
}

// ─────────────────────────────────────────────────────────────────────────────
// Unified Cashflow Engine
// ─────────────────────────────────────────────────────────────────────────────

export interface CashflowBucket {
  period: string;            // YYYY-MM
  inflows: number;           // sales
  outflows: number;          // purchases + expenses
  net: number;               // inflows - outflows
}

export interface CashflowSummary {
  buckets: CashflowBucket[];
  totalInflows: number;
  totalOutflows: number;
  netCashflow: number;
  negativeMonths: number;
  status: "healthy" | "tight" | "negative" | "missing";
  message: string;
}

export function buildCashflow(rows: FFRow[]): CashflowSummary {
  if (rows.length === 0) {
    return {
      buckets: [], totalInflows: 0, totalOutflows: 0, netCashflow: 0,
      negativeMonths: 0, status: "missing", message: "No cashflow data.",
    };
  }
  const byMonth = new Map<string, CashflowBucket>();
  for (const r of rows) {
    const ym = (r.period || "").slice(0, 7);
    if (!ym) continue;
    const b = byMonth.get(ym) ?? { period: ym, inflows: 0, outflows: 0, net: 0 };
    const amt = Number(r.amount_sar) || 0;
    if (r.kind === "sales") b.inflows += amt;
    else if (r.kind === "purchases" || r.kind === "expenses") b.outflows += amt;
    byMonth.set(ym, b);
  }
  const buckets = [...byMonth.values()]
    .map((b) => ({ ...b, net: b.inflows - b.outflows }))
    .sort((a, b) => a.period.localeCompare(b.period));

  const totalInflows = buckets.reduce((s, b) => s + b.inflows, 0);
  const totalOutflows = buckets.reduce((s, b) => s + b.outflows, 0);
  const netCashflow = totalInflows - totalOutflows;
  const negativeMonths = buckets.filter((b) => b.net < 0).length;

  let status: CashflowSummary["status"];
  if (buckets.length === 0) status = "missing";
  else if (netCashflow < 0) status = "negative";
  else if (negativeMonths >= Math.ceil(buckets.length / 2)) status = "tight";
  else status = "healthy";

  const message =
    status === "healthy" ? `Net cashflow ${formatSar(netCashflow)} across ${buckets.length} months.`
    : status === "tight" ? `${negativeMonths}/${buckets.length} months were cash-negative.`
    : status === "negative" ? `Cumulative net is ${formatSar(netCashflow)} — outflows exceed inflows.`
    : "Cashflow incomplete.";

  return { buckets, totalInflows, totalOutflows, netCashflow, negativeMonths, status, message };
}

function formatSar(n: number): string {
  const sign = n < 0 ? "−" : "";
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M SAR`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}k SAR`;
  return `${sign}${abs.toFixed(0)} SAR`;
}
