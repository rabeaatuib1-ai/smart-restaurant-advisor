/**
 * Wave 11 · Phase B — Execution Engine.
 *
 * Closes the "thinking → doing" gap. Tracks each surfaced decision through
 * a tiny state machine and computes:
 *   - Execution Score (0..100) — % of surfaced decisions that reach `done`.
 *   - Time-to-Action (median seconds from surfaced → started).
 *   - Auto follow-up reminders tied to cost-of-inaction (per-day loss).
 *
 * Pure logic — UI components subscribe; persistence is the caller's job.
 */

export type ExecState =
  | "surfaced"
  | "queued"
  | "in_progress"
  | "blocked"
  | "done"
  | "abandoned";

export interface ExecRecord {
  decisionId: string;
  surfacedAt: string;     // ISO
  startedAt?: string;
  completedAt?: string;
  state: ExecState;
  /** SAR/day lost while still open — drives reminder urgency. */
  perDayLossSar: number;
}

export interface ExecutionScore {
  score: number;          // 0..100
  surfaced: number;
  started: number;
  done: number;
  abandoned: number;
  medianTimeToActionSec: number;
}

export function computeExecutionScore(records: ExecRecord[]): ExecutionScore {
  const total = records.length || 1;
  const done = records.filter((r) => r.state === "done").length;
  const started = records.filter((r) => r.startedAt).length;
  const abandoned = records.filter((r) => r.state === "abandoned").length;

  const times = records
    .filter((r) => r.startedAt)
    .map((r) => (new Date(r.startedAt!).getTime() - new Date(r.surfacedAt).getTime()) / 1000)
    .filter((n) => n >= 0)
    .sort((a, b) => a - b);
  const median = times.length ? times[Math.floor(times.length / 2)] : 0;

  // Weight: done counts full, started counts half.
  const score = Math.round(((done + started * 0.5) / total) * 100);

  return {
    score: Math.min(100, score),
    surfaced: records.length,
    started,
    done,
    abandoned,
    medianTimeToActionSec: Math.round(median),
  };
}

export interface FollowUp {
  decisionId: string;
  /** "now" | "today" | "tomorrow" | "this_week" */
  urgency: "now" | "today" | "tomorrow" | "this_week";
  message_en: string;
  message_ar: string;
}

export function generateFollowUps(records: ExecRecord[], now: Date = new Date()): FollowUp[] {
  const out: FollowUp[] = [];
  for (const r of records) {
    if (r.state === "done" || r.state === "abandoned") continue;
    const ageHrs = (now.getTime() - new Date(r.surfacedAt).getTime()) / 3_600_000;
    const lostSar = (r.perDayLossSar / 24) * ageHrs;
    let urgency: FollowUp["urgency"] = "this_week";
    if (r.perDayLossSar >= 1000 || ageHrs >= 48) urgency = "now";
    else if (r.perDayLossSar >= 200 || ageHrs >= 24) urgency = "today";
    else if (ageHrs >= 8) urgency = "tomorrow";
    out.push({
      decisionId: r.decisionId,
      urgency,
      message_en: lostSar > 0
        ? `Open ${Math.round(ageHrs)}h — ~${Math.round(lostSar).toLocaleString()} SAR slipped.`
        : `Open ${Math.round(ageHrs)}h — take action.`,
      message_ar: lostSar > 0
        ? `مفتوح ${Math.round(ageHrs)} ساعة — انزلق ~${Math.round(lostSar).toLocaleString()} ر.س.`
        : `مفتوح ${Math.round(ageHrs)} ساعة — اتخذ الإجراء.`,
    });
  }
  return out.sort((a, b) => {
    const order = { now: 0, today: 1, tomorrow: 2, this_week: 3 };
    return order[a.urgency] - order[b.urgency];
  });
}
