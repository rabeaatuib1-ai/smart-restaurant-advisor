/**
 * Wave 11 · Phase A — Adaptive Trust Intelligence.
 *
 * Wraps the Unified System Trust score with three context-aware modifiers:
 *  1. Decision-kind weighting (pricing decisions demand higher trust than
 *     diagnostic ones).
 *  2. Source-weighted dampening (POS > Manual > Estimated > Inferred).
 *  3. A "why did trust drop?" timeline so the user can see the trigger.
 *
 * No I/O — feeds off SystemTrustScore + a small event ring.
 */

import type { SystemTrust } from "./unified-trust";
import type { DecisionKind } from "./decision-enforcement";

export type TrustSource = "pos" | "bank" | "manual" | "estimated" | "inferred";

export const SOURCE_WEIGHT: Record<TrustSource, number> = {
  pos: 1.0,
  bank: 0.95,
  manual: 0.8,
  estimated: 0.55,
  inferred: 0.4,
};

const KIND_REQUIREMENT: Record<DecisionKind, number> = {
  // Higher = stricter trust required before "allow".
  pricing: 80,
  cost_cut: 65,
  diagnostic: 40,
  // Other kinds default to 60 if extended later.
} as unknown as Record<DecisionKind, number>;

export interface AdaptiveTrustInput {
  base: SystemTrust;
  decisionKind: DecisionKind;
  /** Mix of data sources backing the decision (must sum to ~1). */
  sourceMix: Partial<Record<TrustSource, number>>;
}

export interface AdaptiveTrustVerdict {
  effectiveScore: number;       // 0..100 after source dampening
  requiredScore: number;        // threshold for this decision kind
  meetsThreshold: boolean;
  sourceMultiplier: number;     // 0..1
  /** Concise bilingual explanation. */
  reason_en: string;
  reason_ar: string;
}

export function evaluateAdaptiveTrust(inp: AdaptiveTrustInput): AdaptiveTrustVerdict {
  const sources = Object.entries(inp.sourceMix) as [TrustSource, number][];
  let totalWeight = 0;
  let weighted = 0;
  for (const [src, share] of sources) {
    const w = SOURCE_WEIGHT[src] ?? 0.5;
    weighted += w * (share ?? 0);
    totalWeight += share ?? 0;
  }
  const sourceMultiplier = totalWeight > 0 ? weighted / totalWeight : 0.7;
  const effectiveScore = Math.round(inp.base.score * sourceMultiplier);
  const requiredScore = KIND_REQUIREMENT[inp.decisionKind] ?? 60;
  const meetsThreshold = effectiveScore >= requiredScore;

  const reason_en = meetsThreshold
    ? `Trust ${effectiveScore}/100 clears the ${requiredScore} bar for ${inp.decisionKind}.`
    : `Trust ${effectiveScore}/100 below ${requiredScore} needed for ${inp.decisionKind}.`;
  const reason_ar = meetsThreshold
    ? `الثقة ${effectiveScore}/100 تتجاوز حد ${requiredScore} لـ ${inp.decisionKind}.`
    : `الثقة ${effectiveScore}/100 أقل من ${requiredScore} المطلوبة لـ ${inp.decisionKind}.`;

  return {
    effectiveScore,
    requiredScore,
    meetsThreshold,
    sourceMultiplier: +sourceMultiplier.toFixed(3),
    reason_en,
    reason_ar,
  };
}

// ─── Drop-reason timeline ──────────────────────────────────────────────────

export interface TrustDropEvent {
  at: string;                // ISO
  fromScore: number;
  toScore: number;
  reason_en: string;
  reason_ar: string;
}

const dropRing: TrustDropEvent[] = [];

export function recordTrustDrop(ev: TrustDropEvent): void {
  if (ev.toScore >= ev.fromScore) return;
  dropRing.push(ev);
  if (dropRing.length > 50) dropRing.splice(0, dropRing.length - 50);
}

export function getTrustDropTimeline(): TrustDropEvent[] {
  return dropRing.slice().reverse();
}
