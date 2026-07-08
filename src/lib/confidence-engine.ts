/**
 * Phase VI · Wave 5 — Profitability Confidence Engine.
 *
 * Computes a High/Medium/Low confidence rating for the platform's
 * profit numbers, based on which COGS source we're using, how much
 * source-of-truth coverage exists, and how aligned overlapping sources are.
 *
 * Critical: when confidence is Low we BLOCK auto-promotion of decisions
 * that depend on profitability — they fall to "needs review".
 */

import type { CogsReconciliation, RevenueReconciliation } from "./reconciliation";

export type ConfidenceLevel = "high" | "medium" | "low";

export interface ProfitabilityConfidence {
  level: ConfidenceLevel;
  score: number;             // 0..100
  cogsScore: number;         // 0..100
  revenueScore: number;      // 0..100
  completenessScore: number; // 0..100
  reasons: string[];
  blockDecisions: boolean;   // true when level=low
  decisionMode: "decisions" | "suggestions_only";
  recommendedAction: string;
}

export interface ConfidenceInputs {
  cogs: CogsReconciliation;
  revenue: RevenueReconciliation;
  /** 0..1 fraction of the unified-model surface the user has data for. */
  unifiedCoverage: number;
  /** Whether actual COGS data exists (recipe/ingredients). */
  hasActualCogs: boolean;
}

const WEIGHTS = { cogs: 0.45, revenue: 0.35, completeness: 0.20 };

export function computeProfitabilityConfidence(input: ConfidenceInputs): ProfitabilityConfidence {
  const reasons: string[] = [];

  // ── COGS sub-score ─────────────────────────────
  let cogsScore: number;
  if (!input.cogs.sourceOfTruth) {
    cogsScore = 0;
    reasons.push("No COGS source available.");
  } else {
    cogsScore = input.cogs.sourceOfTruth.confidence * 100;
    if (input.cogs.conflictDetected) {
      cogsScore *= 0.7;
      reasons.push(`COGS methods diverge by ${(input.cogs.maxRatioGap * 100).toFixed(1)}pp.`);
    }
    if (!input.hasActualCogs) {
      cogsScore = Math.min(cogsScore, 45);
      reasons.push("Profit is estimated — no recipe or ingredient cost data.");
    }
  }

  // ── Revenue sub-score ──────────────────────────
  let revenueScore: number;
  if (input.revenue.status === "missing") {
    revenueScore = 0;
    reasons.push("Revenue data missing.");
  } else if (input.revenue.status === "matched") {
    revenueScore = 95;
  } else if (input.revenue.status === "minor") {
    revenueScore = 75;
    reasons.push(`Minor revenue gap (${(input.revenue.maxGapPct * 100).toFixed(1)}%) between sources.`);
  } else {
    revenueScore = 40;
    reasons.push(`Material revenue gap (${(input.revenue.maxGapPct * 100).toFixed(1)}%) — unreconciled.`);
  }

  // ── Completeness sub-score ─────────────────────
  const completenessScore = Math.round(input.unifiedCoverage * 100);
  if (completenessScore < 50) {
    reasons.push(`Only ${completenessScore}% of the unified financial model is populated.`);
  }

  const score = Math.round(
    cogsScore * WEIGHTS.cogs +
    revenueScore * WEIGHTS.revenue +
    completenessScore * WEIGHTS.completeness
  );

  const level: ConfidenceLevel = score >= 75 ? "high" : score >= 60 ? "medium" : "low";
  const blockDecisions = level === "low";
  const decisionMode: ProfitabilityConfidence["decisionMode"] = blockDecisions ? "suggestions_only" : "decisions";

  const recommendedAction =
    level === "high" ? "Numbers are reliable — proceed with high-impact decisions."
    : level === "medium" ? "Numbers are usable, but verify before committing to large changes."
    : "Profit-sensitive actions are downgraded to Suggestions until actual COGS and revenue gaps are resolved.";

  if (reasons.length === 0) reasons.push("All checks passed.");

  return { level, score, cogsScore: Math.round(cogsScore), revenueScore: Math.round(revenueScore), completenessScore, reasons, blockDecisions, decisionMode, recommendedAction };
}

/** True when a candidate decision should NOT be auto-promoted given the
 *  current confidence rating. Decisions that don't depend on profit pass through. */
export function shouldBlockDecision(decisionType: string, confidence: ProfitabilityConfidence): boolean {
  if (!confidence.blockDecisions) return false;
  const profitSensitive = ["menu", "menu_engineering", "pricing", "cost_audit", "financial", "procurement_control"];
  return profitSensitive.includes(decisionType);
}
