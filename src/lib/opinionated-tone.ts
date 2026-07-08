/**
 * Wave 11 · Phase A — Opinionated AI Voice.
 *
 * Wraps `deriveUiTone` with assertive imperative copy. Replaces hedged
 * phrasing like "We suggest…" with a single decisive instruction matched to
 * the active stability/escalation state.
 */

import { deriveUiTone, type UiTone, type UiToneCopy } from "./ui-tone";
import type { StabilityTier } from "./financial-stability";
import type { EscalationTier } from "./cost-escalation";

export type ActionTone = "assertive" | "directive" | "calm";

export interface OpinionatedVerdict extends UiToneCopy {
  actionTone: ActionTone;
  /** "Do this now" style imperative. */
  imperative_en: string;
  imperative_ar: string;
}

export function deriveOpinionatedTone(
  stability: StabilityTier,
  escalation: EscalationTier,
): OpinionatedVerdict {
  const base = deriveUiTone(stability, escalation);
  let actionTone: ActionTone = "directive";
  let imperative_en = "Take this action today.";
  let imperative_ar = "نفّذ هذا الإجراء اليوم.";

  if (base.tone === "urgent") {
    actionTone = "assertive";
    imperative_en = "Do this now — every hour costs cash.";
    imperative_ar = "نفّذ الآن — كل ساعة تأخير تكلّفك نقدًا.";
  } else if (base.tone === "calm") {
    actionTone = "calm";
    imperative_en = "Lock in this gain while conditions are stable.";
    imperative_ar = "ثبّت هذا المكسب طالما الأوضاع مستقرة.";
  }

  return { ...base, actionTone, imperative_en, imperative_ar };
}

/** Rewrites a hedged AI sentence into an opinionated one. */
export function makeOpinionated(text: string, tone: UiTone = "neutral"): string {
  let t = text
    .replace(/^we suggest( that)?\s+/i, "")
    .replace(/^you might want to\s+/i, "")
    .replace(/^consider\s+/i, "")
    .replace(/^it (?:may|might) be (?:wise|useful) to\s+/i, "");
  if (tone === "urgent" && !/^do this now/i.test(t)) t = "Do this now: " + t;
  return t.charAt(0).toUpperCase() + t.slice(1);
}
