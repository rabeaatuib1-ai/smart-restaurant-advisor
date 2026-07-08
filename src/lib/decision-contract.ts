/**
 * Wave 12 · Phase A — Decision Contract.
 *
 * Wraps each surfaced decision into an accountable contract:
 * { owner, deadline, expectedSar, commitmentStatus }.
 *
 * Pure logic + thin Supabase write helpers. UI consumes via hooks/components.
 */

import { supabase } from "@/integrations/supabase/client";

export type CommitmentStatus =
  | "uncommitted"
  | "committed"
  | "in_progress"
  | "completed"
  | "failed";

export interface DecisionContract {
  decisionId: string;
  ownerId: string | null;
  deadline: string | null;       // ISO
  expectedSar: number | null;
  commitmentStatus: CommitmentStatus;
}

export interface ContractDraft {
  decisionId: string;
  ownerId: string;
  deadline: string;              // ISO
  expectedSar: number;
}

/** Persist a new contract on an existing decisions row. */
export async function commitDecision(d: ContractDraft): Promise<void> {
  const { error } = await supabase
    .from("decisions")
    .update({
      owner_id: d.ownerId,
      deadline: d.deadline,
      expected_sar: d.expectedSar,
      commitment_status: "committed",
    })
    .eq("id", d.decisionId);
  if (error) throw error;
}

export async function setCommitmentStatus(
  decisionId: string,
  status: CommitmentStatus,
): Promise<void> {
  const { error } = await supabase
    .from("decisions")
    .update({ commitment_status: status })
    .eq("id", decisionId);
  if (error) throw error;
}

/** Derive a default deadline from a verdict. */
export function defaultDeadline(verdict: "do_now" | "schedule_today" | "investigate_first" | "stand_down"): string {
  const now = new Date();
  if (verdict === "do_now") now.setHours(now.getHours() + 4);
  else if (verdict === "schedule_today") now.setHours(23, 59, 0, 0);
  else if (verdict === "investigate_first") now.setDate(now.getDate() + 2);
  else now.setDate(now.getDate() + 7);
  return now.toISOString();
}

/** Hours remaining until the deadline (negative when overdue). */
export function hoursUntilDeadline(deadline: string | null, now: Date = new Date()): number {
  if (!deadline) return Number.POSITIVE_INFINITY;
  return (new Date(deadline).getTime() - now.getTime()) / 3_600_000;
}

export function isOverdue(c: Pick<DecisionContract, "deadline" | "commitmentStatus">): boolean {
  if (c.commitmentStatus === "completed" || c.commitmentStatus === "failed") return false;
  return hoursUntilDeadline(c.deadline) < 0;
}
