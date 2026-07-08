/**
 * Intelligence Layer — pure, client-side logic.
 *
 *  1) classifyMenuItems  → Menu Profitability Matrix
 *     (Stars / Plow-horses / Puzzles / Dogs based on volume × margin)
 *  2) computeHealthScore → Restaurant Health Score (0–100)
 *     weighted composite over Gross Margin, COGS efficiency, Sales trend,
 *     and Waste/Burn rate. Gracefully degrades when signals are missing.
 *
 * Inputs come straight from DatasetRecord[] (already loaded by the
 * dashboard) and from the aggregated PersonaKpis the dashboard already
 * computes — no extra network calls, no server fn, no migration.
 */
import type { DatasetRecord } from "./dataset-aggregator";
import type { PersonaKpis } from "./dataset-aggregator";

// ───────────────────────────── Menu Matrix ──────────────────────────────

export type MenuQuadrant = "star" | "plow_horse" | "puzzle" | "dog";

export interface MenuItemStat {
  item: string;
  revenue: number;
  quantity: number;
  cost: number;
  /** Contribution margin in $; falls back to revenue when no cost is known. */
  margin: number;
  /** Margin as % of revenue. null when revenue is 0. */
  marginPct: number | null;
  quadrant: MenuQuadrant;
}

export interface MenuMatrixResult {
  items: MenuItemStat[];
  medianQty: number;
  medianMargin: number;
  /** True when at least one item had a real (non-zero) cost signal. */
  hasMarginSignal: boolean;
  counts: Record<MenuQuadrant, number>;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function classifyMenuItems(datasets: DatasetRecord[]): MenuMatrixResult {
  const agg = new Map<string, { revenue: number; quantity: number; cost: number }>();

  for (const ds of datasets) {
    const rows = Array.isArray(ds.parsed_data) ? ds.parsed_data : [];
    for (const r of rows) {
      if (!r?.item) continue;
      const item = String(r.item).trim();
      if (!item) continue;
      const cur = agg.get(item) ?? { revenue: 0, quantity: 0, cost: 0 };
      cur.revenue += r.revenue ?? 0;
      cur.quantity += r.quantity ?? 0;
      cur.cost += r.cost ?? 0;
      agg.set(item, cur);
    }
    // Fallback: when row-level data is absent use summary.topItems (no cost).
    if (rows.length === 0 && ds.summary?.fnb?.topItems) {
      for (const it of ds.summary.fnb.topItems) {
        const cur = agg.get(it.item) ?? { revenue: 0, quantity: 0, cost: 0 };
        cur.revenue += it.revenue;
        cur.quantity += it.quantity;
        agg.set(it.item, cur);
      }
    }
  }

  const raw = Array.from(agg.entries()).map(([item, v]) => {
    const margin = v.cost > 0 ? v.revenue - v.cost : v.revenue;
    const marginPct = v.revenue > 0 ? (margin / v.revenue) * 100 : null;
    return { item, ...v, margin, marginPct };
  });

  const hasMarginSignal = raw.some((r) => r.cost > 0);
  const medianQty = median(raw.map((r) => r.quantity).filter((q) => q > 0));
  const medianMargin = median(raw.map((r) => r.margin).filter((m) => m > 0));

  const items: MenuItemStat[] = raw
    .map((r) => {
      const highVol = r.quantity >= medianQty;
      const highMargin = r.margin >= medianMargin;
      const quadrant: MenuQuadrant =
        highVol && highMargin ? "star"
        : highVol && !highMargin ? "plow_horse"
        : !highVol && highMargin ? "puzzle"
        : "dog";
      return { ...r, quadrant };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const counts: Record<MenuQuadrant, number> = { star: 0, plow_horse: 0, puzzle: 0, dog: 0 };
  for (const it of items) counts[it.quadrant] += 1;

  return { items, medianQty, medianMargin, hasMarginSignal, counts };
}

// ─────────────────────── Restaurant Health Score ────────────────────────

export type HealthBand = "critical" | "weak" | "fair" | "good" | "excellent";

export interface HealthSignal {
  key: "gross_margin" | "cogs_efficiency" | "sales_trend" | "waste";
  label: { en: string; ar: string };
  score: number;      // 0–100 contribution before weighting
  weight: number;     // out of 100 (renormalized when missing signals)
  present: boolean;
  detail: string;     // human-readable value, e.g. "Margin 28.4%"
}

export interface HealthScoreResult {
  score: number;          // 0–100 final
  band: HealthBand;
  signals: HealthSignal[];
  presentCount: number;
  totalCount: number;
}

function clamp(n: number, lo = 0, hi = 100) {
  return Math.max(lo, Math.min(hi, n));
}

function bandFor(score: number): HealthBand {
  if (score >= 85) return "excellent";
  if (score >= 70) return "good";
  if (score >= 55) return "fair";
  if (score >= 35) return "weak";
  return "critical";
}

/**
 * Trend slope over the timeseries: % change between the first and second
 * half average revenue. Positive = growing.
 */
function trendPct(ts: { revenue: number }[]): number | null {
  if (!ts || ts.length < 4) return null;
  const half = Math.floor(ts.length / 2);
  const avg = (arr: { revenue: number }[]) =>
    arr.reduce((s, x) => s + (x.revenue || 0), 0) / Math.max(1, arr.length);
  const a = avg(ts.slice(0, half));
  const b = avg(ts.slice(half));
  if (a <= 0) return null;
  return ((b - a) / a) * 100;
}

export function computeHealthScore(kpis: PersonaKpis): HealthScoreResult {
  const signals: HealthSignal[] = [];

  // 1) Gross margin (weight 40). Target band: ≥65% great, ≤20% critical.
  const margin = kpis.grossMarginPct;
  const marginPresent = kpis.cost > 0 && kpis.revenue > 0;
  signals.push({
    key: "gross_margin",
    label: { en: "Gross Margin", ar: "هامش الربح" },
    weight: 40,
    present: marginPresent,
    score: marginPresent ? clamp(((margin - 20) / 45) * 100) : 0,
    detail: marginPresent ? `${margin.toFixed(1)}%` : "—",
  });

  // 2) COGS efficiency vs 30% benchmark (weight 30). 30% = 100, 60% = 0.
  const cogsPct = kpis.foodCostRatioPct;
  const cogsPresent = marginPresent;
  signals.push({
    key: "cogs_efficiency",
    label: { en: "COGS Efficiency", ar: "كفاءة التكلفة" },
    weight: 30,
    present: cogsPresent,
    score: cogsPresent ? clamp(100 - ((cogsPct - 30) / 30) * 100) : 0,
    detail: cogsPresent ? `${cogsPct.toFixed(1)}%` : "—",
  });

  // 3) Sales trend (weight 20). +20% → 100, -20% → 0, 0 → 50.
  const t = trendPct(kpis.timeseries);
  const trendPresent = t !== null;
  signals.push({
    key: "sales_trend",
    label: { en: "Sales Trend", ar: "اتجاه المبيعات" },
    weight: 20,
    present: trendPresent,
    score: trendPresent ? clamp(50 + (t as number) * 2.5) : 0,
    detail: trendPresent ? `${(t as number) >= 0 ? "+" : ""}${(t as number).toFixed(1)}%` : "—",
  });

  // 4) Waste / burn rate (weight 10). 0% → 100, ≥10% → 0.
  const waste = kpis.wasteRatePct;
  const wastePresent = kpis.wasteCost > 0;
  signals.push({
    key: "waste",
    label: { en: "Waste Rate", ar: "نسبة الهدر" },
    weight: 10,
    present: wastePresent,
    score: wastePresent ? clamp(100 - waste * 10) : 0,
    detail: wastePresent ? `${waste.toFixed(1)}%` : "—",
  });

  const presentSignals = signals.filter((s) => s.present);
  const totalWeight = presentSignals.reduce((s, x) => s + x.weight, 0) || 1;
  const score = Math.round(
    presentSignals.reduce((s, x) => s + (x.score * x.weight) / totalWeight, 0),
  );

  return {
    score,
    band: bandFor(score),
    signals,
    presentCount: presentSignals.length,
    totalCount: signals.length,
  };
}
