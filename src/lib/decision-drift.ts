/**
 * Decision Drift — how closely the business follows the AI roadmap.
 * 100 = every proposed decision has been applied or dismissed within 14 days.
 * 0   = high-impact proposals sit untouched for weeks.
 */

export interface DriftInput {
  status: "proposed" | "applied" | "dismissed" | string | null;
  created_at: string | null;
  projected_savings_sar: number | null;
}

export interface DriftResult {
  score: number;        // 0..100
  proposed: number;
  applied: number;
  dismissed: number;
  staleHighImpact: number;
}

const STALE_DAYS = 14;

export function computeDecisionDrift(rows: DriftInput[]): DriftResult {
  const now = Date.now();
  let proposed = 0, applied = 0, dismissed = 0;
  let staleImpact = 0;
  let totalImpact = 0;

  for (const r of rows) {
    const impact = Math.max(0, r.projected_savings_sar ?? 0);
    totalImpact += impact;
    if (r.status === "applied") applied++;
    else if (r.status === "dismissed") dismissed++;
    else {
      proposed++;
      if (r.created_at) {
        const ageDays = (now - new Date(r.created_at).getTime()) / (24 * 3600 * 1000);
        if (ageDays > STALE_DAYS) staleImpact += impact;
      }
    }
  }

  const drift = totalImpact > 0 ? Math.round((1 - staleImpact / totalImpact) * 100) : 100;
  return {
    score: Math.max(0, Math.min(100, drift)),
    proposed,
    applied,
    dismissed,
    staleHighImpact: Math.round(staleImpact),
  };
}
