/**
 * Wave 11 · Phase A — Next Best Action (Hyper Decision Compression).
 *
 * Collapses the deduped + compressed decision list into ONE primary action
 * with an explicit "Do this now" verdict, plus a 1-line "if you do nothing"
 * projection. Everything else falls into `deferred` (hidden by default in UI).
 *
 * Pure selection logic — UI renders the verdict; no I/O.
 */

import type { CompressionCandidate } from "./decision-compression";
import { learningWeightFor } from "./closed-loop-learning";
import { urgencyFromPerDaySar } from "./inaction-urgency";

export type NextActionVerdict =
  | "do_now"
  | "schedule_today"
  | "investigate_first"
  | "stand_down";

export interface NextBestAction {
  primary: CompressionCandidate | null;
  verdict: NextActionVerdict;
  /** SAR/day the user keeps losing while ignoring the primary. */
  inactionPerDaySar: number;
  /** Optional headline projection: "Lose ~X SAR if you wait until tomorrow." */
  headline_en: string;
  headline_ar: string;
  /** Up to 4 additional candidates, kept for "show more". */
  deferred: CompressionCandidate[];
}

function verdictFor(c: CompressionCandidate): NextActionVerdict {
  const conf = c.inputs.confidence ?? 0;
  const urg = c.inputs.urgency ?? 0;
  const impact = c.inputs.impactSar ?? 0;
  if (conf >= 70 && urg >= 0.8 && impact >= 1000) return "do_now";
  if (conf >= 60 && impact >= 500) return "schedule_today";
  if (conf < 40) return "investigate_first";
  return "schedule_today";
}

export function pickNextBestAction(
  candidates: CompressionCandidate[],
): NextBestAction {
  if (candidates.length === 0) {
    return {
      primary: null,
      verdict: "stand_down",
      inactionPerDaySar: 0,
      headline_en: "No urgent actions — keep monitoring.",
      headline_ar: "لا توجد إجراءات عاجلة — استمر بالمتابعة.",
      deferred: [],
    };
  }
  // Rank: (impact × confidence × urgency).
  const ranked = candidates
    .slice()
    .sort((a, b) => {
      const scoreOf = (c: CompressionCandidate) => {
        const impact = c.inputs.impactSar ?? 0;
        const conf = (c.inputs.confidence ?? 0) / 100;
        const urg = c.inputs.urgency ?? 0.3;
        const learn = learningWeightFor(c.kind ?? "generic");
        const perDay = (impact * 0.6) / 30;
        const urgMul = urgencyFromPerDaySar(perDay).multiplier;
        return impact * conf * urg * learn * urgMul;
      };
      return scoreOf(b) - scoreOf(a);
    });

  const primary = ranked[0];
  const verdict = verdictFor(primary);
  // Inaction cost: 60% of impact realized over 30d (heuristic).
  const monthlyLoss = (primary.inputs.impactSar ?? 0) * 0.6;
  const perDay = monthlyLoss / 30;

  return {
    primary,
    verdict,
    inactionPerDaySar: perDay,
    headline_en: perDay > 0
      ? `If you wait until tomorrow, ~${Math.round(perDay).toLocaleString()} SAR slips.`
      : "Take this action to lock in upside.",
    headline_ar: perDay > 0
      ? `كل يوم تأخير يكلفك ~${Math.round(perDay).toLocaleString()} ر.س.`
      : "نفّذ هذا الإجراء لتثبيت المكسب.",
    deferred: ranked.slice(1, 5),
  };
}
