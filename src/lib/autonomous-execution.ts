/**
 * Wave 10 · Phase B (scaffolding) — Autonomous Execution Registry.
 *
 * Forward-compatible placeholder. Future Phase B iteration will let the
 * system auto-stage actions for kinds listed here when System Trust is
 * `authoritative` and the user has enabled a "Co-pilot" flag.
 *
 * Default: registry is closed (no auto-execution).
 */

import type { DecisionKind } from "./decision-enforcement";

/** Action kinds eligible for autonomous staging (NOT execution). */
export const AUTONOMOUS_ELIGIBLE: ReadonlySet<DecisionKind> = new Set<DecisionKind>([
  "diagnostic",
  "cost_cut",
]);

export interface AutonomousPolicy {
  enabled: boolean;
  /** Caps maximum SAR impact the system may auto-stage per cycle. */
  maxStagedImpactSAR: number;
}

export const DEFAULT_AUTONOMOUS_POLICY: AutonomousPolicy = {
  enabled: false,
  maxStagedImpactSAR: 0,
};

export function isAutonomousEligible(kind: DecisionKind, policy = DEFAULT_AUTONOMOUS_POLICY): boolean {
  return policy.enabled && AUTONOMOUS_ELIGIBLE.has(kind);
}
