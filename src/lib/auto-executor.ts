/**
 * Wave 13 · Sprint 2 — Auto Executor.
 *
 * Single dispatcher that converts an Execution Bridge tier into a concrete
 * decision lifecycle action. Idempotent: the same `decisionId` will only be
 * auto-committed once per session (`dispatched` set is process-local).
 *
 * Lanes:
 *   - "auto"        → auto-commit + auto-start (no clicks)
 *   - "one_click"   → commit only; user clicks "Start" to execute
 *   - "manual_only" → no auto write; UI shows manual review
 *   - "blocked"     → no-op; UI shows enforcement reason
 */

import type { ExecutionTier } from "./execution-bridge";
import type { SystemModeVerdict } from "./system-mode";
import { commitDecision, setCommitmentStatus } from "./decision-contract";

export type AutoExecutionAction =
  | "auto_committed_and_started"
  | "auto_committed"
  | "queued_one_click"
  | "manual_only"
  | "blocked";

export interface AutoExecutorInputs {
  decisionId: string;
  tier: ExecutionTier;
  ownerId: string;
  deadline: string;
  expectedSar: number;
  mode: SystemModeVerdict;
}

export interface AutoExecutorResult {
  action: AutoExecutionAction;
  message_en: string;
  message_ar: string;
}

const dispatched = new Set<string>();

export function resetAutoExecutorMemory(): void {
  dispatched.clear();
}

export async function dispatchAutoExecution(
  inp: AutoExecutorInputs,
): Promise<AutoExecutorResult> {
  // Mode-level caps. Survival mode never auto-executes.
  const capped: ExecutionTier =
    inp.mode.mode === "survival" && inp.tier === "auto" ? "one_click" : inp.tier;

  if (capped === "blocked") {
    return {
      action: "blocked",
      message_en: "Execution blocked by enforcement.",
      message_ar: "التنفيذ محجوب بواسطة الالتزام.",
    };
  }
  if (capped === "manual_only") {
    return {
      action: "manual_only",
      message_en: "Manual review required before committing.",
      message_ar: "مراجعة يدوية مطلوبة قبل الالتزام.",
    };
  }

  if (dispatched.has(inp.decisionId)) {
    return {
      action: capped === "auto" ? "auto_committed_and_started" : "queued_one_click",
      message_en: "Already dispatched.",
      message_ar: "تم الإرسال مسبقًا.",
    };
  }

  try {
    await commitDecision({
      decisionId: inp.decisionId,
      ownerId: inp.ownerId,
      deadline: inp.deadline,
      expectedSar: inp.expectedSar,
    });
    if (capped === "auto") {
      await setCommitmentStatus(inp.decisionId, "in_progress");
      dispatched.add(inp.decisionId);
      return {
        action: "auto_committed_and_started",
        message_en: "Auto-committed and started.",
        message_ar: "التزام وتنفيذ تلقائي.",
      };
    }
    dispatched.add(inp.decisionId);
    return {
      action: "queued_one_click",
      message_en: "Committed — one click to start.",
      message_ar: "تم الالتزام — نقرة واحدة للبدء.",
    };
  } catch (err) {
    return {
      action: "blocked",
      message_en: err instanceof Error ? err.message : "Auto-execution failed.",
      message_ar: "فشل التنفيذ التلقائي.",
    };
  }
}
