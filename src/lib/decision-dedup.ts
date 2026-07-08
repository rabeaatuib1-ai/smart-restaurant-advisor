/**
 * Phase 9 · Wave 9.C — Semantic-ish Decision Deduplication.
 *
 * Collapses near-duplicate draft decisions using token-set Jaccard over
 * (title + action + kind). When two candidates exceed the similarity
 * threshold, the one with the higher priority score wins.
 */

const STOP = new Set([
  "the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "with", "by",
  "is", "are", "be", "this", "that", "your", "you", "we", "our", "from", "at",
  "من", "في", "على", "إلى", "عن", "هذا", "ذلك", "أن", "أو", "و", "ال",
]);

function tokens(s: string): Set<string> {
  return new Set(
    s.toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

export function similarity(a: string, b: string): number {
  const A = tokens(a);
  const B = tokens(b);
  if (A.size === 0 && B.size === 0) return 1;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  const union = A.size + B.size - inter;
  return union === 0 ? 0 : inter / union;
}

export interface Dedupable {
  title?: string | null;
  action?: string | null;
  kind?: string | null;
  priorityScore?: number | null;
}

export interface DedupResult<T extends Dedupable> {
  kept: T[];
  collapsed: Array<{ kept: T; merged: T; similarity: number }>;
}

/**
 * Dedupe a list of candidate decisions. Items with the same `kind` and a
 * Jaccard ≥ threshold are collapsed onto the higher-priority entry.
 */
export function dedupeDecisions<T extends Dedupable>(
  items: T[],
  opts: { threshold?: number } = {},
): DedupResult<T> {
  const threshold = opts.threshold ?? 0.55;
  const kept: T[] = [];
  const collapsed: DedupResult<T>["collapsed"] = [];

  const signature = (x: T) =>
    `${x.title ?? ""} ${x.action ?? ""}`.trim();

  for (const item of items) {
    const sig = signature(item);
    let matched: { idx: number; sim: number } | null = null;
    for (let i = 0; i < kept.length; i++) {
      const existing = kept[i];
      if ((existing.kind ?? null) !== (item.kind ?? null)) continue;
      const sim = similarity(sig, signature(existing));
      if (sim >= threshold && (!matched || sim > matched.sim)) {
        matched = { idx: i, sim };
      }
    }
    if (matched) {
      const existing = kept[matched.idx];
      const existingScore = existing.priorityScore ?? 0;
      const incomingScore = item.priorityScore ?? 0;
      if (incomingScore > existingScore) {
        collapsed.push({ kept: item, merged: existing, similarity: matched.sim });
        kept[matched.idx] = item;
      } else {
        collapsed.push({ kept: existing, merged: item, similarity: matched.sim });
      }
    } else {
      kept.push(item);
    }
  }

  return { kept, collapsed };
}
