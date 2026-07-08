/**
 * Financial Risk Intelligence — credit gap & cash-flow forecast (pure).
 */

export interface RiskRow {
  date?: string | null;
  vendor?: string | null;
  procurement?: number | null;
  cost?: number | null;
  revenue?: number | null;
  dueDate?: string | null;
  paymentDate?: string | null;
}

export type GapFlag = "early-forced" | "on-time" | "late-payer" | "unknown";

export interface CreditGap {
  vendor: string;
  sampleCount: number;
  avgGapDays: number; // payment - due  (negative = forced early)
  minGapDays: number;
  maxGapDays: number;
  flag: GapFlag;
}

export type CashAction = "delay-payments" | "negotiate-terms" | "reduce-purchasing";

export interface CashFlowBucket {
  weekStart: string; // ISO date (Monday)
  outflow: number;
  cumulative: number;
  stressLevel: "low" | "medium" | "high";
  recommendedActions: CashAction[];
}

export function computeCreditGap(rows: RiskRow[]): CreditGap[] {
  const buckets = new Map<string, { gaps: number[] }>();
  for (const r of rows) {
    if (!r.vendor || !r.dueDate || !r.paymentDate) continue;
    const due = new Date(r.dueDate);
    const paid = new Date(r.paymentDate);
    if (isNaN(due.getTime()) || isNaN(paid.getTime())) continue;
    const days = Math.round((paid.getTime() - due.getTime()) / (24 * 60 * 60 * 1000));
    const v = String(r.vendor).trim();
    if (!v) continue;
    const cur = buckets.get(v) ?? { gaps: [] };
    cur.gaps.push(days);
    buckets.set(v, cur);
  }

  return Array.from(buckets.entries())
    .map(([vendor, b]) => {
      const avg = b.gaps.reduce((s, x) => s + x, 0) / b.gaps.length;
      const flag: GapFlag = avg < -3 ? "early-forced" : avg > 7 ? "late-payer" : "on-time";
      return {
        vendor,
        sampleCount: b.gaps.length,
        avgGapDays: Math.round(avg * 10) / 10,
        minGapDays: Math.min(...b.gaps),
        maxGapDays: Math.max(...b.gaps),
        flag,
      };
    })
    .sort((a, b) => a.avgGapDays - b.avgGapDays); // most-forced first
}

function mondayOf(d: Date): Date {
  const x = new Date(d);
  x.setUTCHours(0, 0, 0, 0);
  const day = x.getUTCDay(); // 0=Sun
  const diff = (day + 6) % 7; // days since Monday
  x.setUTCDate(x.getUTCDate() - diff);
  return x;
}

export function forecastCashFlow(rows: RiskRow[], horizonDays = 90): CashFlowBucket[] {
  const now = new Date();
  now.setUTCHours(0, 0, 0, 0);
  const horizon = new Date(now.getTime() + horizonDays * 24 * 60 * 60 * 1000);

  // Use dueDate as maturity. Skip already paid bills.
  const matBuckets = new Map<string, number>();
  for (const r of rows) {
    if (!r.dueDate) continue;
    if (r.paymentDate) continue; // already paid
    const due = new Date(r.dueDate);
    if (isNaN(due.getTime())) continue;
    if (due < now || due > horizon) continue;
    const wkKey = mondayOf(due).toISOString().slice(0, 10);
    const amt = r.procurement ?? r.cost ?? r.revenue ?? 0;
    matBuckets.set(wkKey, (matBuckets.get(wkKey) ?? 0) + amt);
  }

  const sorted = Array.from(matBuckets.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  if (sorted.length === 0) return [];

  const avg = sorted.reduce((s, [, v]) => s + v, 0) / sorted.length;
  let cum = 0;
  return sorted.map(([weekStart, outflow]) => {
    cum += outflow;
    const ratio = avg > 0 ? outflow / avg : 0;
    const stressLevel: CashFlowBucket["stressLevel"] =
      ratio >= 1.5 ? "high" : ratio >= 1.0 ? "medium" : "low";
    const recommendedActions: CashAction[] =
      stressLevel === "high" ? ["delay-payments", "negotiate-terms", "reduce-purchasing"]
      : stressLevel === "medium" ? ["negotiate-terms"]
      : [];
    return {
      weekStart,
      outflow: Math.round(outflow * 100) / 100,
      cumulative: Math.round(cum * 100) / 100,
      stressLevel,
      recommendedActions,
    };
  });
}
