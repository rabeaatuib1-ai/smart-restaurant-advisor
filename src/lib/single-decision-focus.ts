/**
 * Phase VII · Phase 6 — Single Decision Focus model.
 *
 * Collapses an entire recommendation set into:
 *   - ONE primary decision (the system's pick for this cycle)
 *   - ONE optional secondary action (diagnostic or hedge)
 *
 * Selection driven by `priority-score.ts`. Behavioral signals (decision
 * memory) automatically demote dismissed/completed items.
 */

import { rankCandidates, type PriorityInputs } from "./priority-score";

export interface FocusCandidate {
  id: string;
  title_en: string;
  title_ar: string;
  body_en: string;
  body_ar: string;
  inputs: PriorityInputs;
  /** Tag used to detect diagnostic-only candidates (preferred as secondary). */
  kind?: "primary" | "diagnostic";
}

export interface FocusSelection {
  primary: FocusCandidate | null;
  secondary: FocusCandidate | null;
  suppressed: number;
}

export function pickFocus(candidates: FocusCandidate[]): FocusSelection {
  if (!candidates.length) return { primary: null, secondary: null, suppressed: 0 };
  const ranked = rankCandidates(candidates, (c) => c.inputs);

  // Drop completed candidates entirely.
  const live = ranked.filter((r) => r.score.status !== "completed");
  const suppressed = ranked.length - live.length;

  const primary = live[0]?.item ?? null;
  const secondary = live
    .slice(1)
    .find((r) => r.item.kind === "diagnostic")?.item
    ?? live[1]?.item
    ?? null;

  return { primary, secondary, suppressed };
}
