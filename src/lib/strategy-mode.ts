/**
 * Strategy filter — applies the user's selected strategy mode to enriched
 * decisions: conservative hides marginal items, aggressive pushes harder,
 * autopilot marks high-confidence high-impact items for auto-application.
 */
import type { EnrichedDecision } from "./decision-enrichment";

export type StrategyMode = "autopilot" | "conservative" | "aggressive";

export interface StrategyResult {
  decisions: EnrichedDecision[];
  autoApply: EnrichedDecision[]; // only populated when mode === 'autopilot'
}

export function applyStrategyMode(
  decisions: EnrichedDecision[],
  mode: StrategyMode,
): StrategyResult {
  if (mode === "conservative") {
    const filtered = decisions.filter((d) =>
      d.confidence !== "low" &&
      (d.expectedImpact.monthlySavingsSAR >= 200 || d.expectedImpact.cashFreedSAR >= 1000) &&
      d.riskScore <= 70,
    );
    return { decisions: filtered, autoApply: [] };
  }
  if (mode === "aggressive") {
    // Surface everything, even low-confidence — let the executive see the upside.
    return { decisions, autoApply: [] };
  }
  // autopilot
  const auto: EnrichedDecision[] = [];
  const remaining: EnrichedDecision[] = [];
  for (const d of decisions) {
    if (
      d.confidence === "high" &&
      d.reliability >= 70 &&
      d.riskScore <= 50 &&
      d.expectedImpact.monthlySavingsSAR >= 2000 &&
      d.complianceFlags.every((f) => f.severity !== "block")
    ) {
      auto.push(d);
    } else {
      remaining.push(d);
    }
  }
  return { decisions: remaining, autoApply: auto };
}

export const STRATEGY_META: Record<StrategyMode, { ar: string; en: string; hint_ar: string; hint_en: string }> = {
  conservative: {
    ar: "محافظ",
    en: "Conservative",
    hint_ar: "يخفي القرارات منخفضة الأثر والثقة",
    hint_en: "Hides low-impact, low-confidence decisions",
  },
  aggressive: {
    ar: "جريء",
    en: "Aggressive",
    hint_ar: "يعرض كل الفرص — قرارات أكثر",
    hint_en: "Surfaces every opportunity — more decisions",
  },
  autopilot: {
    ar: "تلقائي",
    en: "Autopilot",
    hint_ar: "يطبّق تلقائياً القرارات عالية الثقة والأثر",
    hint_en: "Auto-applies high-confidence high-impact decisions",
  },
};
