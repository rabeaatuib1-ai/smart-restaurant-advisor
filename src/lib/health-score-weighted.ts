/**
 * Phase VI · Wave 5 — Data-completeness-weighted Financial Health Score.
 *
 * The Wave 3 health score assumed full data. Here we down-weight each
 * pillar based on whether its underlying data is present and reliable,
 * and we surface the adjustment to the user so the score is explainable.
 */

import type { FactKind } from "./reconciliation";

export interface HealthPillar {
  key: "profitability" | "liquidity" | "leverage" | "operations";
  label: string;
  rawScore: number;           // 0..100 from upstream engines
  dataAvailable: boolean;     // is the required data uploaded?
  dataReliable: boolean;      // does it pass reconciliation?
  contribution: number;       // 0..1 — final weight after adjustment
}

export interface WeightedHealthResult {
  score: number;              // 0..100 after weighting
  pillars: HealthPillar[];
  appliedWeights: Record<HealthPillar["key"], number>;
  baseWeights: Record<HealthPillar["key"], number>;
  dataCoverage: number;       // 0..1 — % pillars with both available + reliable
  warning: string | null;
}

const BASE_WEIGHTS: Record<HealthPillar["key"], number> = {
  profitability: 0.35,
  liquidity: 0.30,
  leverage: 0.15,
  operations: 0.20,
};

const PILLAR_KINDS: Record<HealthPillar["key"], FactKind[]> = {
  profitability: ["sales", "cogs"],
  liquidity: ["balance_sheet"],
  leverage: ["balance_sheet", "trial_balance"],
  operations: ["purchases", "expenses", "waste"],
};

export interface WeightedHealthInputs {
  presentKinds: Set<FactKind>;
  reliabilityByPillar?: Partial<Record<HealthPillar["key"], boolean>>;
  rawScores: Partial<Record<HealthPillar["key"], number>>;
}

export function computeWeightedHealth(input: WeightedHealthInputs): WeightedHealthResult {
  const pillars: HealthPillar[] = (Object.keys(BASE_WEIGHTS) as HealthPillar["key"][]).map((key) => {
    const needed = PILLAR_KINDS[key];
    const dataAvailable = needed.every((k) => input.presentKinds.has(k));
    const dataReliable = input.reliabilityByPillar?.[key] ?? dataAvailable;
    return {
      key,
      label: key[0].toUpperCase() + key.slice(1),
      rawScore: input.rawScores[key] ?? 0,
      dataAvailable,
      dataReliable,
      contribution: 0,
    };
  });

  // Adjust weights: pillars with missing data drop to 25% of their base weight,
  // pillars with unreliable data drop to 60%. Then renormalize.
  let adjusted: Record<HealthPillar["key"], number> = { ...BASE_WEIGHTS };
  for (const p of pillars) {
    const factor = !p.dataAvailable ? 0.25 : !p.dataReliable ? 0.6 : 1;
    adjusted[p.key] = BASE_WEIGHTS[p.key] * factor;
  }
  const total = Object.values(adjusted).reduce((s, v) => s + v, 0) || 1;
  for (const k of Object.keys(adjusted) as HealthPillar["key"][]) {
    adjusted[k] = adjusted[k] / total;
  }
  for (const p of pillars) p.contribution = adjusted[p.key];

  const score = Math.round(pillars.reduce((s, p) => s + p.rawScore * p.contribution, 0));

  const okPillars = pillars.filter((p) => p.dataAvailable && p.dataReliable).length;
  const dataCoverage = okPillars / pillars.length;

  let warning: string | null = null;
  if (dataCoverage < 0.5) {
    warning = `Health score weighted across only ${okPillars}/${pillars.length} verified pillars — interpret with care.`;
  } else if (dataCoverage < 1) {
    warning = `${pillars.length - okPillars} pillar(s) missing or unreliable; weights re-balanced.`;
  }

  return { score, pillars, appliedWeights: adjusted, baseWeights: BASE_WEIGHTS, dataCoverage, warning };
}
