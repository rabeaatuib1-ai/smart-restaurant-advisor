import type { ExecutionDecisionRow, ExecutionStatus } from "./decision-execution.functions";

export interface ExecutionScore {
  total: number;
  executed: number;
  inProgress: number;
  todo: number;
  blocked: number;
  cancelled: number;
  scorePct: number;
  tone: "green" | "amber" | "red" | "neutral";
}

export function computeExecutionScore(rows: ExecutionDecisionRow[]): ExecutionScore {
  const counts: Record<ExecutionStatus, number> = {
    todo: 0, in_progress: 0, done: 0, blocked: 0, cancelled: 0,
  };
  for (const r of rows) {
    counts[(r.execution_status ?? "todo") as ExecutionStatus] += 1;
  }
  const total = rows.length;
  const denom = Math.max(0, total - counts.cancelled);
  const scorePct = denom > 0 ? Math.round((counts.done / denom) * 100) : 0;
  const tone: ExecutionScore["tone"] =
    total === 0 ? "neutral" :
    scorePct >= 70 ? "green" :
    scorePct >= 40 ? "amber" : "red";
  return {
    total,
    executed: counts.done,
    inProgress: counts.in_progress,
    todo: counts.todo,
    blocked: counts.blocked,
    cancelled: counts.cancelled,
    scorePct,
    tone,
  };
}

export interface ImpactSummary {
  realizedSar: number;
  projectedSar: number;
  measuredCount: number;
  avgAccuracyPct: number | null;
}

export function computeImpactSummary(rows: ExecutionDecisionRow[]): ImpactSummary {
  let realized = 0;
  let projected = 0;
  const accuracies: number[] = [];
  for (const r of rows) {
    const exp = Number(
      r.projected_savings_sar ?? (r.expected_impact as { amount?: number } | null)?.amount ?? 0,
    );
    projected += exp;
    if (r.actual_savings_sar != null) {
      realized += Number(r.actual_savings_sar);
      if (r.accuracy_pct != null) accuracies.push(Number(r.accuracy_pct));
    }
  }
  return {
    realizedSar: Math.round(realized),
    projectedSar: Math.round(projected),
    measuredCount: accuracies.length,
    avgAccuracyPct: accuracies.length
      ? Math.round(accuracies.reduce((a, b) => a + b, 0) / accuracies.length)
      : null,
  };
}

function projectedImpactSar(r: ExecutionDecisionRow): number {
  const impact = r.expected_impact as ({ amount?: number; monthlySavingsSAR?: number; cashFreedSAR?: number } | null);
  return Math.abs(Number(r.projected_savings_sar ?? impact?.amount ?? impact?.monthlySavingsSAR ?? impact?.cashFreedSAR ?? 0));
}

const SEVERITY_WEIGHT: Record<string, number> = {
  critical: 100, high: 75, warning: 60, medium: 45, info: 25, low: 20,
};
const CONFIDENCE_WEIGHT: Record<string, number> = {
  high: 1, medium: 0.75, low: 0.35,
};

export function rankForToday(rows: ExecutionDecisionRow[]): ExecutionDecisionRow[] {
  const now = Date.now();
  const scored = rows
    .filter((r) => r.execution_status !== "done" && r.execution_status !== "cancelled")
    .filter((r) => !r.snoozed_until || new Date(r.snoozed_until).getTime() < now)
    .filter((r) => {
      const expSar = projectedImpactSar(r);
      return !(r.confidence === "low" && expSar >= 1000);
    })
    .map((r) => {
      const sev = (r as unknown as { severity?: string }).severity ?? "medium";
      const sevW = SEVERITY_WEIGHT[sev] ?? 45;
      const expSar = projectedImpactSar(r);
      const confidence = CONFIDENCE_WEIGHT[r.confidence] ?? 0.6;
      const ageDays = Math.max(0, (now - new Date(r.created_at).getTime()) / 86400_000);
      const overdue = r.due_date && new Date(r.due_date).getTime() < now ? 1 : 0;
      const score = (
        sevW * 0.4 +
        Math.min(100, expSar / 1000) * 0.3 +
        Math.min(30, ageDays) * 0.2 +
        overdue * 10
      ) * confidence;
      return { row: r, score };
    })
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, 3).map((s) => s.row);
}
