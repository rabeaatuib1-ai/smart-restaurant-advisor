/**
 * Phase 7 · Wave B (Hardening) — Hypothesis Priority Scoring.
 *
 *   priority = impact × urgency × confidence-gap
 *
 * Buckets:
 *   - critical    → survival-linked OR impact > 25% revenue OR margin-blocking
 *   - important   → impact > 10% revenue OR urgency high
 *   - exploratory → everything else
 *
 * Used by top-actions to order hypotheses + show "critical first" badge,
 * and by the survival gate to cut to 1–2 critical items.
 */

import type { SurvivalState } from "./survival-mode";

export type HypothesisPriorityLevel = "critical" | "important" | "exploratory";

export interface HypothesisPriorityInputs {
  /** SAR impact (monthly). */
  impactSar: number;
  /** Total monthly revenue, used to normalize impact. */
  revenue: number;
  /** 0..100 confidence (reliability). */
  confidence: number;
  /** Decision kind — pricing/cost/waste/menu/generic. */
  kind: "pricing" | "cost" | "waste" | "menu" | "generic";
  /** Survival state — escalates anything cost/waste-related to critical. */
  survival: SurvivalState;
}

export interface HypothesisPriority {
  level: HypothesisPriorityLevel;
  score: number; // 0..1
  rationale_en: string;
  rationale_ar: string;
}

const clamp01 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);

export function scoreHypothesisPriority(inp: HypothesisPriorityInputs): HypothesisPriority {
  const impactN = inp.revenue > 0
    ? clamp01(inp.impactSar / (inp.revenue * 0.25))
    : clamp01(inp.impactSar / 50_000);
  const confidenceN = clamp01(inp.confidence / 100);
  // Inverse confidence gap drives urgency under uncertainty when impact is large.
  const gap = 1 - confidenceN;
  // Survival pressure injects urgency for any cost/waste/cash hypothesis.
  const survivalBoost = inp.survival.active && (inp.kind === "cost" || inp.kind === "waste")
    ? 1
    : inp.survival.active ? 0.6 : 0.3;

  const score = clamp01(impactN * survivalBoost + gap * 0.2);

  let level: HypothesisPriorityLevel = "exploratory";
  const isSurvivalLinked = inp.survival.active && (inp.kind === "cost" || inp.kind === "waste" || inp.kind === "pricing");
  if (isSurvivalLinked || impactN > 0.6) level = "critical";
  else if (impactN > 0.2 || (inp.survival.active && inp.kind !== "generic")) level = "important";

  const parts: string[] = [];
  const partsAr: string[] = [];
  if (inp.survival.active) { parts.push("survival pressure"); partsAr.push("ضغط بقاء"); }
  if (impactN > 0.6) { parts.push("high $ impact"); partsAr.push("أثر مالي مرتفع"); }
  else if (impactN > 0.2) { parts.push("material impact"); partsAr.push("أثر ملموس"); }
  if (confidenceN < 0.5) { parts.push("high uncertainty"); partsAr.push("ثقة منخفضة"); }

  return {
    level,
    score,
    rationale_en: parts.join(" · ") || "exploratory signal",
    rationale_ar: partsAr.join(" · ") || "إشارة استكشافية",
  };
}

export const PRIORITY_LABELS: Record<HypothesisPriorityLevel, { en: string; ar: string; tone: string }> = {
  critical: {
    en: "Critical",
    ar: "حرج",
    tone: "bg-destructive/15 text-destructive border-destructive/40",
  },
  important: {
    en: "Important",
    ar: "مهم",
    tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40",
  },
  exploratory: {
    en: "Exploratory",
    ar: "استكشافي",
    tone: "bg-muted text-muted-foreground border-border",
  },
};

/**
 * Phase 8 · Wave 8.C — Hypothesis score (Impact × Confidence × 1/Effort).
 *
 *   score = (impactSar normalized) × confidence × (1 / effortWeight)
 *
 * Effort weights: quick=1, medium=2, heavy=3. Returns 0..1.
 */
export type EffortLevel = "quick" | "medium" | "heavy";

const EFFORT_WEIGHT: Record<EffortLevel, number> = { quick: 1, medium: 2, heavy: 3 };

export function hypothesisScore(
  impactSar: number,
  confidence: number,
  effort: EffortLevel = "medium",
  revenue = 0,
): number {
  const impactN = revenue > 0
    ? clamp01(impactSar / (revenue * 0.25))
    : clamp01(impactSar / 50_000);
  const confN = clamp01(confidence / 100);
  const eff = EFFORT_WEIGHT[effort];
  return clamp01(impactN * confN * (1 / eff) * 3); // ×3 keeps quick wins near 1.0 ceiling
}

