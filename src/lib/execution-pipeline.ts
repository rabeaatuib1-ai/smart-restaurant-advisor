/**
 * Wave 12 · Phase A — Unified Execution Pipeline.
 *
 * Single router that takes a NextBestAction verdict + trust signals and
 * dispatches to the correct lane:
 *   - do_now            → immediate execution (if trust meets threshold)
 *   - schedule_today    → contract with today's deadline
 *   - investigate_first → diagnostic task
 *   - stand_down        → no-op
 *
 * Pure logic — does NOT call Supabase. UI/services persist via
 * `decision-contract.ts` after consulting the plan returned here.
 */

import type { CompressionCandidate } from "@/lib/decision-compression";
import type { NextBestAction } from "@/lib/next-best-action";
import { defaultDeadline } from "@/lib/decision-contract";

export type PipelineLane =
  | "auto_execute"
  | "commit_immediate"
  | "schedule_today"
  | "investigate"
  | "stand_down";

export interface PipelinePlan {
  lane: PipelineLane;
  candidate: CompressionCandidate;
  ownerSuggested: string | null;
  deadline: string;
  expectedSar: number;
  /** Why this lane was picked — surfaced in UI for transparency. */
  rationale_en: string;
  rationale_ar: string;
  /** True if no user click is required; pipeline will auto-apply. */
  autoApply: boolean;
}

export interface PipelineInputs {
  next: NextBestAction;
  /** 0..100 unified trust (see unified-trust.ts). */
  trustScore: number;
  /** True when Autonomous Mode beta is enabled and gates pass. */
  autonomousEnabled: boolean;
  /** Optional current user id for default ownership. */
  currentUserId?: string | null;
}

const AUTONOMOUS_TRUST_THRESHOLD = 75;

export function planPipeline(inp: PipelineInputs): PipelinePlan | null {
  const c = inp.next.primary;
  if (!c) return null;

  const verdict = inp.next.verdict;
  const deadline = defaultDeadline(verdict);
  const expectedSar = c.inputs.impactSar ?? 0;
  const ownerSuggested = inp.currentUserId ?? null;

  let lane: PipelineLane;
  let autoApply = false;
  let rationale_en: string;
  let rationale_ar: string;

  if (verdict === "stand_down") {
    lane = "stand_down";
    rationale_en = "No active intervention required.";
    rationale_ar = "لا يلزم تدخل حالياً.";
  } else if (verdict === "investigate_first") {
    lane = "investigate";
    rationale_en = "Signal weak — gather evidence before acting.";
    rationale_ar = "الإشارة ضعيفة — اجمع الأدلة قبل التنفيذ.";
  } else if (verdict === "do_now" && inp.autonomousEnabled && inp.trustScore >= AUTONOMOUS_TRUST_THRESHOLD) {
    lane = "auto_execute";
    autoApply = true;
    rationale_en = `Trust ${Math.round(inp.trustScore)} ≥ ${AUTONOMOUS_TRUST_THRESHOLD}. Auto-applied.`;
    rationale_ar = `الثقة ${Math.round(inp.trustScore)} ≥ ${AUTONOMOUS_TRUST_THRESHOLD}. تنفيذ تلقائي.`;
  } else if (verdict === "do_now") {
    lane = "commit_immediate";
    rationale_en = "High urgency — commit and start now.";
    rationale_ar = "أولوية عالية — التزم وابدأ الآن.";
  } else {
    lane = "schedule_today";
    rationale_en = "Schedule before end of day.";
    rationale_ar = "جدول قبل نهاية اليوم.";
  }

  return {
    lane,
    candidate: c,
    ownerSuggested,
    deadline,
    expectedSar,
    rationale_en,
    rationale_ar,
    autoApply,
  };
}

export const PIPELINE_CONSTANTS = { AUTONOMOUS_TRUST_THRESHOLD };
