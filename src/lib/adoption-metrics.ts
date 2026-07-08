/**
 * Phase 9 · Wave 9.C — Decision Adoption Metrics.
 *
 * Two layers:
 *   1. Funnel rates computed from `decisions` rows (Proposed → Accepted →
 *      Executed → Impact).
 *   2. Local dismissal-reason tracker (no schema change). Captures the
 *      "Why not applied?" responses so the UI can surface adoption health
 *      and so a later wave can sync them server-side.
 */

export type DismissReason = "too_risky" | "not_clear" | "not_relevant" | "other";

export const DISMISS_REASON_LABELS: Record<DismissReason, { en: string; ar: string }> = {
  too_risky:    { en: "Too risky",     ar: "خطر مرتفع" },
  not_clear:    { en: "Not clear",     ar: "غير واضح" },
  not_relevant: { en: "Not relevant",  ar: "غير مناسب" },
  other:        { en: "Other",         ar: "آخر" },
};

interface DecisionRow {
  status: string | null;
  execution_status?: string | null;
  actual_savings_sar?: number | null;
  applied_at?: string | null;
}

export interface AdoptionFunnel {
  proposed: number;
  accepted: number;
  executed: number;
  realized: number;
  acceptedPct: number;
  executedPct: number;
  realizedPct: number;
}

const APPLIED = new Set(["applied", "accepted", "approved"]);
const EXECUTED_STATUS = new Set(["in_progress", "done"]);

export function computeAdoptionFunnel(rows: DecisionRow[]): AdoptionFunnel {
  const proposed = rows.length;
  let accepted = 0;
  let executed = 0;
  let realized = 0;
  for (const r of rows) {
    const status = (r.status ?? "").toLowerCase();
    if (APPLIED.has(status) || r.applied_at) accepted++;
    if (EXECUTED_STATUS.has((r.execution_status ?? "").toLowerCase())) executed++;
    if (typeof r.actual_savings_sar === "number" && r.actual_savings_sar > 0) realized++;
  }
  const pct = (n: number, d: number) => d > 0 ? Math.round((n / d) * 100) : 0;
  return {
    proposed, accepted, executed, realized,
    acceptedPct: pct(accepted, proposed),
    executedPct: pct(executed, accepted),
    realizedPct: pct(realized, executed),
  };
}

/* ─── Local dismissal-reason tracker ───────────────────────────────── */

const KEY = "lovable.adoption.dismiss_reasons.v1";

interface DismissEntry { t: number; reason: DismissReason; ref: string }

function readEntries(): DismissEntry[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(window.localStorage.getItem(KEY) || "[]") as DismissEntry[]; }
  catch { return []; }
}
function writeEntries(rows: DismissEntry[]) {
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(KEY, JSON.stringify(rows.slice(-200))); } catch { /* quota */ }
}

export function recordDismissReason(ref: string, reason: DismissReason) {
  const rows = readEntries();
  rows.push({ t: Date.now(), ref, reason });
  writeEntries(rows);
}

export interface DismissBreakdown {
  total: number;
  byReason: Record<DismissReason, number>;
}

export function getDismissBreakdown(windowDays = 30): DismissBreakdown {
  const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000;
  const rows = readEntries().filter((r) => r.t >= cutoff);
  const byReason: Record<DismissReason, number> = {
    too_risky: 0, not_clear: 0, not_relevant: 0, other: 0,
  };
  for (const r of rows) byReason[r.reason] = (byReason[r.reason] ?? 0) + 1;
  return { total: rows.length, byReason };
}
