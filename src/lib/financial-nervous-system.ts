/**
 * Wave 10 · Phase B (scaffolding) + Wave 11 · Phase A — Financial Nervous System.
 *
 * Two responsibilities:
 *  1. NerveEvent ledger — action → realized SAR delta (in-memory buffer).
 *  2. Cash-flow brain — burn rate + survival horizon ("days left of cash")
 *     derived from rolling revenue/expense aggregates.
 *
 * No I/O here; the dashboard feeds aggregates from reconciled facts.
 */

// ─── Event ledger ──────────────────────────────────────────────────────────

export interface NerveEvent {
  decisionId: string;
  appliedAt: string;        // ISO
  expectedDeltaSAR: number;
  realizedDeltaSAR?: number;
  source: "user" | "auto";
}

const buffer: NerveEvent[] = [];

export function recordNerveEvent(ev: NerveEvent): void {
  buffer.push(ev);
  if (buffer.length > 200) buffer.splice(0, buffer.length - 200);
}

export function recentNerveEvents(): NerveEvent[] {
  return buffer.slice();
}

/** Prediction vs Actual drift across recorded events. */
export interface DriftSummary {
  events: number;
  meanAbsoluteErrorSar: number;
  meanBiasSar: number;    // positive → over-predicted
  hitRatePct: number;     // % within ±20%
}

export function computeDriftSummary(): DriftSummary {
  const resolved = buffer.filter((e) => typeof e.realizedDeltaSAR === "number");
  const n = resolved.length;
  if (n === 0) {
    return { events: 0, meanAbsoluteErrorSar: 0, meanBiasSar: 0, hitRatePct: 0 } as DriftSummary;
  }
  let absErr = 0;
  let bias = 0;
  let hits = 0;
  for (const e of resolved) {
    const realized = e.realizedDeltaSAR ?? 0;
    const err = e.expectedDeltaSAR - realized;
    absErr += Math.abs(err);
    bias += err;
    const denom = Math.max(1, Math.abs(e.expectedDeltaSAR));
    if (Math.abs(err) / denom <= 0.2) hits += 1;
  }
  return {
    events: n,
    meanAbsoluteErrorSar: absErr / n,
    meanBiasSar: bias / n,
    hitRatePct: Math.round((hits / n) * 100),
  } as DriftSummary;
}

// ─── Cash-flow brain ───────────────────────────────────────────────────────

export interface CashAggregates {
  /** Cash on hand or operating reserve (SAR). */
  cashOnHandSar: number;
  /** Trailing 30-day revenue (SAR). */
  revenue30dSar: number;
  /** Trailing 30-day operating expenses + COGS (SAR). */
  expense30dSar: number;
  /** Optional 7d window for sensitivity to recent shocks. */
  revenue7dSar?: number;
  expense7dSar?: number;
}

export type CashHealth = "healthy" | "watch" | "stressed" | "critical";

export interface CashFlowBrain {
  netDailySar: number;        // negative ⇒ burn
  burnRateDailySar: number;   // absolute daily burn (0 if positive)
  isBurning: boolean;
  /** Days of cash left at current burn; Infinity if not burning. */
  survivalHorizonDays: number;
  /** Short-window signal for "is it getting worse?" */
  shortWindowBurnDailySar: number;
  acceleration: "improving" | "stable" | "worsening";
  health: CashHealth;
  /** One-line bilingual narrative for banners. */
  narrative_en: string;
  narrative_ar: string;
}

export function computeCashFlowBrain(agg: CashAggregates): CashFlowBrain {
  const netDailySar = (agg.revenue30dSar - agg.expense30dSar) / 30;
  const burnRateDailySar = netDailySar < 0 ? Math.abs(netDailySar) : 0;
  const isBurning = burnRateDailySar > 0;
  const survivalHorizonDays = isBurning && agg.cashOnHandSar > 0
    ? agg.cashOnHandSar / burnRateDailySar
    : Infinity;

  const r7 = agg.revenue7dSar;
  const e7 = agg.expense7dSar;
  const shortDaily = r7 !== undefined && e7 !== undefined ? (r7 - e7) / 7 : netDailySar;
  const shortBurn = shortDaily < 0 ? Math.abs(shortDaily) : 0;

  let acceleration: CashFlowBrain["acceleration"] = "stable";
  if (shortBurn > burnRateDailySar * 1.15) acceleration = "worsening";
  else if (shortBurn < burnRateDailySar * 0.85) acceleration = "improving";

  let health: CashHealth;
  if (!isBurning) health = "healthy";
  else if (survivalHorizonDays > 90) health = "watch";
  else if (survivalHorizonDays > 30) health = "stressed";
  else health = "critical";

  const days = isFinite(survivalHorizonDays) ? Math.floor(survivalHorizonDays) : null;
  const narrative_en = !isBurning
    ? "Cash flow positive — reinvest selectively."
    : days !== null && days <= 30
      ? `Burning ${Math.round(burnRateDailySar).toLocaleString()} SAR/day — ~${days} days of runway.`
      : `Burning ${Math.round(burnRateDailySar).toLocaleString()} SAR/day — monitor weekly.`;
  const narrative_ar = !isBurning
    ? "التدفق النقدي إيجابي — أعد الاستثمار بانتقائية."
    : days !== null && days <= 30
      ? `حرق ${Math.round(burnRateDailySar).toLocaleString()} ر.س/يوم — ${days} يومًا متبقية تقريبًا.`
      : `حرق ${Math.round(burnRateDailySar).toLocaleString()} ر.س/يوم — تابع أسبوعيًا.`;

  return {
    netDailySar,
    burnRateDailySar,
    isBurning,
    survivalHorizonDays,
    shortWindowBurnDailySar: shortBurn,
    acceleration,
    health,
    narrative_en,
    narrative_ar,
  };
}
