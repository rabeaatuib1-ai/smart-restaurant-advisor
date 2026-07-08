/**
 * Wave 11 · Phase A — Cost of Inaction (live counter).
 *
 * "If you do nothing → this will happen." Converts a pending decision's
 * expected monthly impact into a real-time SAR/sec drip so the user sees
 * the price of delay tick up while they hesitate.
 *
 * Pure math; UI components subscribe via `useCostOfInaction()` and a
 * lightweight RAF/interval ticker.
 */

const SECONDS_PER_MONTH = 30 * 24 * 60 * 60;
const SECONDS_PER_DAY = 24 * 60 * 60;

export interface InactionInputs {
  /** Expected monthly cash loss (SAR) if action is NOT taken. */
  monthlyLossSar: number;
  /** Decision surfaced timestamp (ISO). Drives the elapsed counter. */
  surfacedAt: string;
  /** 0..100 — dampens display when low (avoid alarmism on weak signals). */
  confidence: number;
}

export interface InactionState {
  perSecondSar: number;
  perDaySar: number;
  perWeekSar: number;
  /** SAR already foregone since the decision was surfaced. */
  elapsedSar: number;
  /** Elapsed seconds since surface. */
  elapsedSec: number;
  /** Display-ready confidence-dampened amount (for low-trust signals). */
  dampenedElapsedSar: number;
}

export function computeInactionState(
  inp: InactionInputs,
  now: Date = new Date(),
): InactionState {
  const perSecondSar = inp.monthlyLossSar / SECONDS_PER_MONTH;
  const perDaySar = inp.monthlyLossSar / 30;
  const surfaced = new Date(inp.surfacedAt).getTime();
  const elapsedSec = Math.max(0, (now.getTime() - surfaced) / 1000);
  const elapsedSar = perSecondSar * elapsedSec;
  const conf = Math.max(0, Math.min(100, inp.confidence)) / 100;
  return {
    perSecondSar,
    perDaySar,
    perWeekSar: perDaySar * 7,
    elapsedSar,
    elapsedSec,
    dampenedElapsedSar: elapsedSar * conf,
  };
}

/** Format a SAR amount with 2 decimals when small, integer when large. */
export function formatInactionSar(value: number): string {
  if (!isFinite(value) || value <= 0) return "0";
  if (value < 100) return value.toFixed(2);
  if (value < 10_000) return Math.round(value).toLocaleString();
  return Math.round(value).toLocaleString();
}

/** Projection: "if you wait N more days, you'll lose X SAR more." */
export function projectAdditionalLoss(state: InactionState, days: number): number {
  return state.perDaySar * Math.max(0, days);
}

/** Rough urgency bucket from per-day loss. */
export function inactionUrgencyTier(
  state: InactionState,
): "low" | "medium" | "high" | "critical" {
  const d = state.perDaySar;
  if (d >= 1500) return "critical";
  if (d >= 500) return "high";
  if (d >= 100) return "medium";
  return "low";
}

export const INACTION_CONSTANTS = { SECONDS_PER_MONTH, SECONDS_PER_DAY };
