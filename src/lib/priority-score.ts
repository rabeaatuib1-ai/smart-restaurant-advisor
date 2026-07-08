/**
 * Phase VII · Phase 6 — Decision Priority Scoring.
 *
 * Standardized ranking so the UI can present ONE primary decision per cycle
 * instead of N parallel recommendations.
 *
 *   Priority = Impact × Confidence × Urgency × BehavioralSignal
 *
 * All inputs are normalized to 0..1; output is 0..1 (multiply by 100 for UI).
 * Tie-breakers documented inline.
 */

import { repetitionLevel, isRecentlyDismissed, getEntry, type MemoryStatus } from "./decision-memory";

export interface PriorityInputs {
  /** Estimated SAR impact (monthly). Higher = more impact. */
  impactSar: number;
  /** Reference SAR scale (e.g. monthly revenue) — to normalize impact. */
  referenceSar: number;
  /** 0..100 confidence the recommendation is correct. */
  confidence: number;
  /** 0..1 urgency (1 = needs action this week). */
  urgency: number;
  /** Stable signature used for behavioral lookup. */
  signature?: string;
}

export interface PriorityScore {
  score: number;        // 0..1
  impactN: number;
  confidenceN: number;
  urgencyN: number;
  behavioralN: number;
  /** Why this was ranked where it was (one line, EN). */
  rationale_en: string;
  rationale_ar: string;
  status: MemoryStatus | null;
}

const clamp01 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);

export function priorityScore(inp: PriorityInputs): PriorityScore {
  const impactN = inp.referenceSar > 0
    ? clamp01(inp.impactSar / (inp.referenceSar * 0.25)) // 25% of revenue = max
    : clamp01(inp.impactSar / 50_000);
  const confidenceN = clamp01(inp.confidence / 100);
  const urgencyN = clamp01(inp.urgency);

  // Behavioral signal: repeated unaddressed → boost; recently dismissed → damp.
  let behavioralN = 0.7; // neutral baseline
  let status: MemoryStatus | null = null;
  if (inp.signature) {
    const e = getEntry(inp.signature);
    status = e?.status ?? null;
    if (status === "completed") behavioralN = 0.05;       // strongly suppress
    else if (isRecentlyDismissed(inp.signature)) behavioralN = 0.25;
    else {
      const lvl = repetitionLevel(inp.signature);
      if (lvl === "escalate") behavioralN = 1.0;
      else if (lvl === "repeat") behavioralN = 0.85;
    }
  }

  const score = impactN * confidenceN * urgencyN * behavioralN;

  const parts: string[] = [];
  if (impactN > 0.6) parts.push("high $ impact");
  if (confidenceN > 0.75) parts.push("high confidence");
  if (urgencyN > 0.7) parts.push("urgent");
  if (behavioralN >= 1) parts.push("repeatedly ignored");
  if (behavioralN <= 0.25 && status !== "completed") parts.push("recently dismissed");
  if (status === "completed") parts.push("already executed");

  const partsAr: string[] = [];
  if (impactN > 0.6) partsAr.push("أثر مالي مرتفع");
  if (confidenceN > 0.75) partsAr.push("ثقة مرتفعة");
  if (urgencyN > 0.7) partsAr.push("عاجل");
  if (behavioralN >= 1) partsAr.push("متكرر بدون تنفيذ");
  if (behavioralN <= 0.25 && status !== "completed") partsAr.push("تم تجاهله مؤخرًا");
  if (status === "completed") partsAr.push("تم تنفيذه");

  return {
    score, impactN, confidenceN, urgencyN, behavioralN,
    rationale_en: parts.length ? parts.join(" · ") : "balanced score",
    rationale_ar: partsAr.length ? partsAr.join(" · ") : "نتيجة متوازنة",
    status,
  };
}

export interface RankedCandidate<T> {
  item: T;
  score: PriorityScore;
}

export function rankCandidates<T>(
  items: T[],
  toInputs: (t: T) => PriorityInputs,
): RankedCandidate<T>[] {
  return items
    .map((item) => ({ item, score: priorityScore(toInputs(item)) }))
    .sort((a, b) => b.score.score - a.score.score);
}
