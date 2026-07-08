/**
 * Phase 8 · Wave 8.B — Learning Loop.
 *
 * Closes the feedback cycle: when a decision/pilot completes, record the
 * observed outcome and adjust the reliability multiplier for that
 * `rootCauseKey` so future recommendations are calibrated.
 *
 * Client-side only. Bounded localStorage. Server-side accuracy still lives
 * in `decision_action_log` + the `decision-accuracy` panel; this is the UX
 * complement that ranks future hypotheses faster.
 */

const STORAGE_KEY = "lovable.learningLoop.v1";
const MAX_ENTRIES = 200;

export type OutcomeKind = "validated" | "partial" | "failed";

export interface LoopEntry {
  rootCauseKey: string;
  /** Cumulative multiplier in [0.5, 1.3]. */
  reliabilityMultiplier: number;
  trials: number;
  validated: number;
  failed: number;
  lastOutcomeAt: number;
}

type Store = Record<string, LoopEntry>;

function read(): Store {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Store) : {};
  } catch { return {}; }
}

function write(s: Store) {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(s);
    if (entries.length > MAX_ENTRIES) {
      entries.sort((a, b) => b[1].lastOutcomeAt - a[1].lastOutcomeAt);
      s = Object.fromEntries(entries.slice(0, MAX_ENTRIES));
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch { /* silent */ }
}

const DELTA: Record<OutcomeKind, number> = {
  validated: +0.08,
  partial: -0.02,
  failed: -0.12,
};

export function recordOutcome(rootCauseKey: string, kind: OutcomeKind): LoopEntry {
  const s = read();
  const prev = s[rootCauseKey] ?? {
    rootCauseKey,
    reliabilityMultiplier: 1.0,
    trials: 0, validated: 0, failed: 0,
    lastOutcomeAt: 0,
  };
  const nextMultiplier = clamp(prev.reliabilityMultiplier + DELTA[kind], 0.5, 1.3);
  const next: LoopEntry = {
    ...prev,
    reliabilityMultiplier: nextMultiplier,
    trials: prev.trials + 1,
    validated: prev.validated + (kind === "validated" ? 1 : 0),
    failed: prev.failed + (kind === "failed" ? 1 : 0),
    lastOutcomeAt: Date.now(),
  };
  s[rootCauseKey] = next;
  write(s);
  return next;
}

export function multiplierFor(rootCauseKey: string): number {
  return read()[rootCauseKey]?.reliabilityMultiplier ?? 1.0;
}

/** Apply the learned multiplier and re-clamp to [0, 100]. */
export function adjustReliability(score: number, rootCauseKey: string): number {
  return clamp(score * multiplierFor(rootCauseKey), 0, 100);
}

/**
 * Phase 8 · Wave 8.C — Recommendation surfacing.
 *
 * Returns prior-outcome summary for a rootCauseKey so the UI can render a
 * "What worked before" hint inside ActionPanel. Returns null if no history.
 */
export interface PriorOutcomeSummary {
  trials: number;
  validated: number;
  failed: number;
  multiplier: number;
  /** Short bilingual note describing the calibration direction. */
  note_en: string;
  note_ar: string;
}

export function whatWorkedBefore(rootCauseKey: string): PriorOutcomeSummary | null {
  const entry = read()[rootCauseKey];
  if (!entry || entry.trials === 0) return null;
  const direction = entry.reliabilityMultiplier > 1.02
    ? { en: "Past pilots were positive — recommendations are boosted.", ar: "نتائج التجارب السابقة إيجابية — رُفعت الثقة." }
    : entry.reliabilityMultiplier < 0.98
      ? { en: "Past pilots underperformed — recommendations are tempered.", ar: "أداء التجارب السابقة ضعيف — خُفضت الثقة." }
      : { en: "Mixed outcomes so far — neutral calibration.", ar: "نتائج متباينة — معايرة محايدة." };
  return {
    trials: entry.trials,
    validated: entry.validated,
    failed: entry.failed,
    multiplier: entry.reliabilityMultiplier,
    note_en: direction.en,
    note_ar: direction.ar,
  };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}
