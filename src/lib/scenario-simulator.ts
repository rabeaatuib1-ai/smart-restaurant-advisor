/**
 * Wave 10 · Phase B — Scenario Simulator.
 *
 * Evolves the Phase A Recovery Plan from a single staged remediation into a
 * comparative strategy planner. Given the active survival/cost state, builds
 * 3 candidate strategies (price up, cost down, portion optimize) and ranks
 * by 30-day projected cash recovery × confidence.
 */

import type { CriticalCostState } from "./critical-cost-alert";
import type { AlertConfidence } from "./alert-confidence";
import type { CashImpactResult, CashImpactRange } from "./cash-impact";
import { deriveCashImpact } from "./cash-impact";

export type ScenarioId = "price_up" | "cost_down" | "portion_optimize";
export type ScenarioRisk = "low" | "medium" | "high";

export interface Scenario {
  id: ScenarioId;
  label_en: string;
  label_ar: string;
  rationale_en: string;
  rationale_ar: string;
  /** Strategy lever, e.g. "+3%", "-8%". */
  lever_en: string;
  lever_ar: string;
  projected7d: CashImpactRange;
  projected30d: CashImpactRange;
  risk: ScenarioRisk;
  /** 0..100. */
  confidence: number;
  /** Composite ranking score (0..1). */
  score: number;
}

export interface ScenarioSet {
  scenarios: Scenario[];
  best: Scenario;
  baselineMonthlyCogs: number;
}

export interface BuildScenarioInputs {
  state: CriticalCostState;
  /** Monthly revenue SAR. */
  monthlyRevenueSAR: number;
  /** Monthly COGS SAR. */
  monthlyCogsSAR: number;
  confidence: AlertConfidence;
}

function rangeFromMonthly(low: number, high: number): CashImpactResult {
  return deriveCashImpact({ monthlyLossLowSar: low, monthlyLossHighSar: high });
}

function scoreScenario(s: Pick<Scenario, "projected30d" | "confidence" | "risk">): number {
  const mid = (s.projected30d.lowSar + s.projected30d.highSar) / 2;
  const riskMult = s.risk === "low" ? 1 : s.risk === "medium" ? 0.85 : 0.7;
  return mid * (s.confidence / 100) * riskMult;
}

export function buildScenarios(inp: BuildScenarioInputs): ScenarioSet {
  const { state, monthlyRevenueSAR, monthlyCogsSAR, confidence } = inp;
  const cut = Math.max(state.recommendedCutPct, 5);

  // Price up — modest 3% list adjustment.
  const priceLow = monthlyRevenueSAR * 0.018;
  const priceHigh = monthlyRevenueSAR * 0.034;
  const price = rangeFromMonthly(priceLow, priceHigh);

  // Cost down — recommended purchase cut applied to monthly COGS.
  const costLow = monthlyCogsSAR * (cut / 100) * 0.6;
  const costHigh = monthlyCogsSAR * (cut / 100) * 1.0;
  const cost = rangeFromMonthly(costLow, costHigh);

  // Portion optimize — recipe/yield tightening (smaller, lower variance).
  const portionLow = monthlyCogsSAR * 0.015;
  const portionHigh = monthlyCogsSAR * 0.03;
  const portion = rangeFromMonthly(portionLow, portionHigh);

  const baseConf = confidence.score;

  const scenarios: Scenario[] = [
    {
      id: "cost_down",
      label_en: `Cost reduction (-${cut}%)`,
      label_ar: `خفض التكاليف (-${cut}%)`,
      rationale_en: "Freeze non-urgent restocks and renegotiate top-cost SKUs.",
      rationale_ar: "تجميد إعادة التخزين غير العاجل والتفاوض على أعلى الأصناف تكلفة.",
      lever_en: `-${cut}% purchases`,
      lever_ar: `خفض المشتريات ${cut}%`,
      projected7d: cost.shortTerm,
      projected30d: cost.midTerm,
      risk: "low",
      confidence: Math.min(95, baseConf + 5),
      score: 0,
    },
    {
      id: "price_up",
      label_en: "Price increase (+3%)",
      label_ar: "رفع الأسعار (+3%)",
      rationale_en: "Apply targeted +3% on low-elasticity items to absorb the cost gap.",
      rationale_ar: "رفع 3% مستهدف على الأصناف ذات الحساسية المنخفضة للسعر.",
      lever_en: "+3% on selected items",
      lever_ar: "+3% على أصناف محددة",
      projected7d: price.shortTerm,
      projected30d: price.midTerm,
      risk: "medium",
      confidence: Math.max(40, baseConf - 5),
      score: 0,
    },
    {
      id: "portion_optimize",
      label_en: "Portion / recipe tightening",
      label_ar: "ضبط الحصص / الوصفات",
      rationale_en: "Tighten portion yields on top-3 cost-heavy recipes.",
      rationale_ar: "ضبط حصص الإنتاج لأعلى 3 وصفات ثقيلة التكلفة.",
      lever_en: "−2pp yield variance",
      lever_ar: "−2 نقطة تباين الإنتاج",
      projected7d: portion.shortTerm,
      projected30d: portion.midTerm,
      risk: "low",
      confidence: Math.max(35, baseConf - 10),
      score: 0,
    },
  ];

  for (const s of scenarios) s.score = scoreScenario(s);
  scenarios.sort((a, b) => b.score - a.score);
  const max = scenarios[0].score || 1;
  for (const s of scenarios) s.score = +(s.score / max).toFixed(3);

  return {
    scenarios,
    best: scenarios[0],
    baselineMonthlyCogs: monthlyCogsSAR,
  };
}
