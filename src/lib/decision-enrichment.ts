/**
 * Decision Engine — Phase II additions:
 *  - calibrate raw impact via historical accuracy
 *  - compute riskScore from vendor behavior + decision type
 *  - attach compliance flags
 *  - generate combo strategies for cashflow defense
 */
import type { Decision, DecisionType } from "./decision-engine";
import { calibrateImpact, type CalibrationFactor } from "./adaptive-projections";
import { checkCompliance, type ComplianceFlag } from "./compliance";
import type { VendorBehaviorTag, VendorBehavior } from "./vendor-behavior";
import type { CashFlowBucket } from "./financial-risk";

export interface EnrichedDecision extends Decision {
  riskScore: number;          // 0..100 (higher = riskier)
  reliability: number;        // 0..100 (data quality × model confidence)
  calibration: { sampleCount: number; avgAccuracyPct: number } | null;
  complianceFlags: ComplianceFlag[];
  behavior: VendorBehavior | null;
  behaviorEvidence: string[];
}

interface EnrichOpts {
  factors: Map<DecisionType, CalibrationFactor>;
  behavior: Map<string, VendorBehaviorTag>;
  dataQualityScore: number;   // 0..100
  totalSpend: number;
}

const BASE_RISK: Record<DecisionType, number> = {
  consolidation: 30,
  "payment-terms": 45,
  "discount-renegotiation": 25,
  "cashflow-defense": 55,
};

const BEHAVIOR_RISK_DELTA: Record<VendorBehavior, number> = {
  flexible: -15,
  sensitive: 10,
  "high-risk": 30,
  unknown: 0,
};

const MODEL_CONF: Record<Decision["confidence"], number> = { high: 92, medium: 72, low: 50 };

export function enrichDecisions(decisions: Decision[], opts: EnrichOpts): EnrichedDecision[] {
  const { factors, behavior, dataQualityScore, totalSpend } = opts;
  return decisions.map((d) => {
    const cf = factors.get(d.type);
    const calibratedMonthly = calibrateImpact(d.expectedImpact.monthlySavingsSAR, d.type, factors);
    const calibratedCash = calibrateImpact(d.expectedImpact.cashFreedSAR, d.type, factors);

    const bhv = d.vendor ? behavior.get(d.vendor) ?? null : null;
    const baseRisk = BASE_RISK[d.type];
    const riskScore = Math.max(0, Math.min(100, baseRisk + BEHAVIOR_RISK_DELTA[bhv?.behavior ?? "unknown"]));

    const model = MODEL_CONF[d.confidence];
    const reliability = Math.round((dataQualityScore / 100) * model);

    const complianceFlags = checkCompliance(d, { totalSpend });

    return {
      ...d,
      expectedImpact: {
        ...d.expectedImpact,
        monthlySavingsSAR: calibratedMonthly,
        cashFreedSAR: calibratedCash,
      },
      riskScore,
      reliability,
      calibration: cf && cf.sampleCount >= 2 ? { sampleCount: cf.sampleCount, avgAccuracyPct: cf.avgAccuracyPct } : null,
      complianceFlags,
      behavior: bhv?.behavior ?? null,
      behaviorEvidence: bhv?.evidence ?? [],
    };
  });
}

export interface ComboStrategy {
  id: string;
  title: string;
  weekStart: string;
  shortfall: number;
  members: EnrichedDecision[];
  totalCashFreed: number;
  totalSavings: number;
}

export function buildComboStrategies(
  enriched: EnrichedDecision[],
  cashflow: CashFlowBucket[],
  locale: "ar" | "en" = "en",
): ComboStrategy[] {
  const tr = (ar: string, en: string) => (locale === "ar" ? ar : en);
  const stressed = cashflow.filter((b) => b.stressLevel === "high");
  if (stressed.length === 0) return [];
  const candidates = enriched
    .filter((d) => d.expectedImpact.cashFreedSAR > 0 || d.expectedImpact.monthlySavingsSAR > 0)
    .sort((a, b) =>
      (b.expectedImpact.cashFreedSAR + b.expectedImpact.monthlySavingsSAR) -
      (a.expectedImpact.cashFreedSAR + a.expectedImpact.monthlySavingsSAR),
    );

  const out: ComboStrategy[] = [];
  for (const week of stressed.slice(0, 3)) {
    const shortfall = week.outflow;
    const pick: EnrichedDecision[] = [];
    let covered = 0;
    for (const c of candidates) {
      if (pick.length >= 3) break;
      const value = c.expectedImpact.cashFreedSAR + c.expectedImpact.monthlySavingsSAR;
      if (value <= 0) continue;
      if (pick.includes(c)) continue;
      pick.push(c);
      covered += value;
      if (covered >= shortfall) break;
    }
    if (pick.length === 0) continue;
    out.push({
      id: `combo:${week.weekStart}`,
      title: tr(`أفضل تركيبة لأسبوع ${week.weekStart}`, `Best combination for week ${week.weekStart}`),
      weekStart: week.weekStart,
      shortfall: Math.round(shortfall),
      members: pick,
      totalCashFreed: pick.reduce((s, d) => s + d.expectedImpact.cashFreedSAR, 0),
      totalSavings: pick.reduce((s, d) => s + d.expectedImpact.monthlySavingsSAR, 0),
    });
  }
  return out;
}

/** Score a decision for "Top Weekly Actions": impact × urgency × confidence. */
export function decisionPriorityScore(d: EnrichedDecision, urgencyWeeks: number | null): number {
  const impact = d.expectedImpact.monthlySavingsSAR + d.expectedImpact.cashFreedSAR * 0.3;
  const confidence = MODEL_CONF[d.confidence] / 100;
  // urgencyWeeks: 0..12 (smaller = more urgent), null = neutral
  const urgency = urgencyWeeks == null ? 1 : Math.max(0.5, 2 - urgencyWeeks / 6);
  return Math.round(impact * confidence * urgency);
}
