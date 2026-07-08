/**
 * Wave 13 — Accountability Engine.
 *
 * Converts a list of Decision Contracts into:
 *   - per-user Execution Score (0..100)
 *   - escalation level per contract (0 = none, 1 = nudge, 2 = warn, 3 = reassign)
 *   - median time-to-action across resolved contracts
 *
 * Pure functions. UI components query Supabase and pipe rows in.
 */

export type AccountabilityStatus =
  | "uncommitted"
  | "committed"
  | "in_progress"
  | "completed"
  | "failed";

export interface ContractRow {
  id: string;
  ownerId: string | null;
  deadline: string | null;          // ISO
  committedAt: string | null;       // ISO; falls back to created_at
  startedAt: string | null;
  completedAt: string | null;
  status: AccountabilityStatus;
  expectedSar: number | null;
}

export interface UserExecutionScore {
  ownerId: string | null;
  score: number;                    // 0..100
  totalContracts: number;
  onTimeCount: number;
  overdueCount: number;
  honorRatePct: number;             // committed → completed (not failed)
  medianTimeToActionMin: number | null;
}

export type EscalationLevel = 0 | 1 | 2 | 3;

export interface EscalationVerdict {
  level: EscalationLevel;
  reason_en: string;
  reason_ar: string;
}

function median(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const s = nums.slice().sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function nextEscalationLevel(
  c: Pick<ContractRow, "deadline" | "status" | "committedAt">,
  now: Date = new Date(),
): EscalationVerdict {
  if (c.status === "completed" || c.status === "failed") {
    return { level: 0, reason_en: "Resolved.", reason_ar: "محلول." };
  }
  if (!c.deadline) {
    return { level: 0, reason_en: "No deadline set.", reason_ar: "لا يوجد موعد نهائي." };
  }
  const due = new Date(c.deadline).getTime();
  const t = now.getTime();
  const committed = c.committedAt ? new Date(c.committedAt).getTime() : t;
  const total = Math.max(1, due - committed);
  const elapsedPct = (t - committed) / total;
  const hoursOverdue = (t - due) / 3_600_000;

  if (hoursOverdue >= 24) {
    return {
      level: 3,
      reason_en: `Overdue by ${Math.round(hoursOverdue)}h — suggest reassignment.`,
      reason_ar: `متأخر ${Math.round(hoursOverdue)} ساعة — اقترح إعادة الإسناد.`,
    };
  }
  if (hoursOverdue > 0) {
    return {
      level: 2,
      reason_en: `Overdue by ${Math.round(hoursOverdue)}h — warning issued.`,
      reason_ar: `متأخر ${Math.round(hoursOverdue)} ساعة — صدر تحذير.`,
    };
  }
  if (elapsedPct >= 0.5 && c.status !== "in_progress") {
    return {
      level: 1,
      reason_en: "Half the deadline elapsed — nudge owner.",
      reason_ar: "انقضى نصف المهلة — نبّه المسؤول.",
    };
  }
  return { level: 0, reason_en: "On track.", reason_ar: "على المسار." };
}

export function computeUserExecutionScore(
  rows: ContractRow[],
  ownerId: string | null,
): UserExecutionScore {
  const scoped = rows.filter((r) => (ownerId === null ? true : r.ownerId === ownerId));
  const resolved = scoped.filter((r) => r.status === "completed" || r.status === "failed");
  const completed = resolved.filter((r) => r.status === "completed");

  let onTime = 0;
  let overdue = 0;
  const ttaMin: number[] = [];

  for (const r of scoped) {
    const committedAt = r.committedAt ? new Date(r.committedAt).getTime() : null;
    const completedAt = r.completedAt ? new Date(r.completedAt).getTime() : null;
    const deadline = r.deadline ? new Date(r.deadline).getTime() : null;
    if (committedAt && completedAt) {
      ttaMin.push(Math.max(0, (completedAt - committedAt) / 60_000));
    }
    if (r.status === "completed" && deadline && completedAt && completedAt <= deadline) onTime++;
    if (r.status !== "completed" && r.status !== "failed" && deadline && Date.now() > deadline) overdue++;
  }

  const honorRate = resolved.length === 0 ? 100 : Math.round((completed.length / resolved.length) * 100);
  const onTimeRate = completed.length === 0 ? 100 : Math.round((onTime / completed.length) * 100);
  const overduePenalty = scoped.length === 0 ? 0 : Math.min(40, Math.round((overdue / scoped.length) * 100));

  // Score: 50% honor rate + 40% on-time rate − overdue penalty + bonus for any activity.
  const base = Math.round(honorRate * 0.5 + onTimeRate * 0.4);
  const score = Math.max(0, Math.min(100, base + (scoped.length > 0 ? 10 : 0) - overduePenalty));

  return {
    ownerId,
    score,
    totalContracts: scoped.length,
    onTimeCount: onTime,
    overdueCount: overdue,
    honorRatePct: honorRate,
    medianTimeToActionMin: median(ttaMin),
  };
}

/* ------------------------------------------------------------------ */
/* Wave 13 · Sprint 2 — SLA + Escalation cost                          */
/* ------------------------------------------------------------------ */

export interface ContractSla {
  /** Hours allotted between committedAt and deadline. */
  hours: number;
  /** Percentage elapsed (0..100+, can exceed 100 when overdue). */
  elapsedPct: number;
  /** Hours remaining (negative when overdue). */
  remainingHours: number;
}

export function slaForContract(
  c: Pick<ContractRow, "deadline" | "committedAt">,
  now: Date = new Date(),
): ContractSla {
  if (!c.deadline) {
    return { hours: 0, elapsedPct: 0, remainingHours: Number.POSITIVE_INFINITY };
  }
  const due = new Date(c.deadline).getTime();
  const committed = c.committedAt ? new Date(c.committedAt).getTime() : now.getTime();
  const hours = Math.max(0.25, (due - committed) / 3_600_000);
  const remainingHours = (due - now.getTime()) / 3_600_000;
  const elapsedPct = Math.max(0, Math.min(200, ((now.getTime() - committed) / (due - committed)) * 100));
  return { hours, elapsedPct, remainingHours };
}

/** Cumulative SAR foregone since the deadline lapsed (0 if not overdue). */
export function escalationCostSar(
  c: Pick<ContractRow, "deadline" | "expectedSar" | "status">,
  now: Date = new Date(),
): number {
  if (c.status === "completed" || c.status === "failed") return 0;
  if (!c.deadline || !c.expectedSar) return 0;
  const due = new Date(c.deadline).getTime();
  const overdueSec = Math.max(0, (now.getTime() - due) / 1000);
  if (overdueSec <= 0) return 0;
  const perSec = Math.max(0, c.expectedSar) / (30 * 24 * 60 * 60);
  return perSec * overdueSec;
}

