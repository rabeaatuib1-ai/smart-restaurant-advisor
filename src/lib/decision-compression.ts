/**
 * Wave 10 · Phase B — Decision Compression Layer.
 *
 * Collapses N raw decision candidates into a Top-3 list + deferred /
 * ignored buckets, with semantic clustering (Jaccard) and triage tags.
 *
 *   do_now         — top-ranked, high confidence + high impact
 *   schedule       — meaningful but lower urgency / lower confidence
 *   ignore_safely  — recently dismissed or behaviorally suppressed
 */

import { similarity, type Dedupable } from "./decision-dedup";
import { priorityScore, type PriorityInputs, type PriorityScore } from "./priority-score";
import { signatureOf, isRecentlyDismissed } from "./decision-memory";

export type TriageTag = "do_now" | "schedule" | "ignore_safely";

export interface CompressionCandidate extends Dedupable {
  id: string;
  title_en: string;
  title_ar: string;
  body_en: string;
  body_ar: string;
  /** Optional cluster key — if absent, derived from kind + title similarity. */
  rootCauseKey?: string;
  inputs: PriorityInputs;
}

export interface CompressionCluster {
  id: string;
  representative: CompressionCandidate;
  /** Sibling candidates merged into this cluster (excluding rep). */
  merged: CompressionCandidate[];
  /** Total count, including the representative. */
  count: number;
  score: PriorityScore;
  tag: TriageTag;
}

export interface CompressionResult {
  topThree: CompressionCluster[];
  deferred: CompressionCluster[];
  ignored: CompressionCluster[];
  /** Total decisions evaluated before compression. */
  total: number;
}

const SIM_THRESHOLD = 0.55;

function classify(score: PriorityScore, candidate: CompressionCandidate): TriageTag {
  if (
    score.status === "completed" ||
    (candidate.inputs.signature && isRecentlyDismissed(candidate.inputs.signature))
  ) {
    return "ignore_safely";
  }
  if (score.score >= 0.18 && score.confidenceN >= 0.55) return "do_now";
  return "schedule";
}

export function compressDecisions(
  candidates: CompressionCandidate[],
  opts: { topN?: number } = {},
): CompressionResult {
  const topN = opts.topN ?? 3;
  const clusters: CompressionCluster[] = [];

  for (const c of candidates) {
    const sig =
      c.inputs.signature ?? signatureOf(c.rootCauseKey ?? c.kind ?? "decision", c.title_en);
    const score = priorityScore({ ...c.inputs, signature: sig });

    // Try to match an existing cluster.
    const sigText = `${c.title_en} ${c.body_en}`;
    const match = clusters.find((cl) => {
      if (c.rootCauseKey && cl.representative.rootCauseKey === c.rootCauseKey) return true;
      if ((cl.representative.kind ?? null) !== (c.kind ?? null)) return false;
      return similarity(sigText, `${cl.representative.title_en} ${cl.representative.body_en}`) >= SIM_THRESHOLD;
    });

    if (match) {
      match.count += 1;
      // Promote the higher-scored candidate to representative.
      if (score.score > match.score.score) {
        match.merged.push(match.representative);
        match.representative = c;
        match.score = score;
        match.tag = classify(score, c);
      } else {
        match.merged.push(c);
      }
    } else {
      clusters.push({
        id: sig,
        representative: c,
        merged: [],
        count: 1,
        score,
        tag: classify(score, c),
      });
    }
  }

  clusters.sort((a, b) => b.score.score - a.score.score);

  const ignored = clusters.filter((c) => c.tag === "ignore_safely");
  const actionable = clusters.filter((c) => c.tag !== "ignore_safely");
  const topThree = actionable.slice(0, topN);
  const deferred = actionable.slice(topN);

  return { topThree, deferred, ignored, total: candidates.length };
}

export const TRIAGE_LABEL: Record<TriageTag, { en: string; ar: string }> = {
  do_now:        { en: "Do now",         ar: "افعل الآن" },
  schedule:      { en: "Schedule",       ar: "جدوِل" },
  ignore_safely: { en: "Ignore safely",  ar: "تجاهل بأمان" },
};
