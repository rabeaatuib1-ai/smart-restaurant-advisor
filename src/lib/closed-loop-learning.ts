/**
 * Wave 11 · Phase B — Closed-Loop Learning Engine.
 *
 * For each shipped decision: compare expected vs actual outcome and produce
 * an Accuracy Score + a Self-Correction Hint other engines (pricing,
 * hypothesis, cost-cut) can read to dampen or amplify future weights.
 *
 * Pure, deterministic — persistence handled elsewhere.
 */

export type AccuracyTier = "off" | "directional" | "on" | "exceeded";

export interface OutcomeRecord {
  decisionId: string;
  kind: "pricing" | "cost_cut" | "diagnostic" | "other";
  expectedSar: number;
  actualSar: number;
  /** Optional context: e.g. "demand_dropped", "supplier_complied". */
  signal?: string;
}

export interface AccuracyVerdict {
  decisionId: string;
  accuracyScore: number;        // 0..100
  tier: AccuracyTier;
  /** Multiplicative weight to apply to similar future recommendations. */
  futureWeight: number;         // 0.4..1.2
  hint_en: string;
  hint_ar: string;
}

export function scoreOutcome(r: OutcomeRecord): AccuracyVerdict {
  const exp = Math.max(1, Math.abs(r.expectedSar));
  const act = r.actualSar;
  const ratio = act / exp;

  let tier: AccuracyTier = "off";
  let futureWeight = 0.7;
  if (ratio >= 1.1) { tier = "exceeded"; futureWeight = 1.15; }
  else if (ratio >= 0.7) { tier = "on"; futureWeight = 1.0; }
  else if (ratio >= 0.3) { tier = "directional"; futureWeight = 0.85; }
  else if (ratio >= 0) { tier = "off"; futureWeight = 0.55; }
  else { tier = "off"; futureWeight = 0.4; }

  const accuracyScore = Math.round(Math.max(0, Math.min(100, ratio * 100)));

  const hint_en = tier === "exceeded"
    ? "Outperformed — increase weight for similar moves."
    : tier === "on"
      ? "On target — keep current weighting."
      : tier === "directional"
        ? "Direction right, magnitude off — dampen projections."
        : "Outcome missed — recalibrate before repeating.";
  const hint_ar = tier === "exceeded"
    ? "تجاوز المتوقع — ارفع وزن القرارات المماثلة."
    : tier === "on"
      ? "في الهدف — احتفظ بالأوزان الحالية."
      : tier === "directional"
        ? "الاتجاه صحيح والحجم بعيد — خفّض التوقعات."
        : "النتيجة بعيدة — أعد المعايرة قبل التكرار.";

  return { decisionId: r.decisionId, accuracyScore, tier, futureWeight, hint_en, hint_ar };
}

/** Aggregate accuracy across a batch (model self-assessment). */
export function aggregateAccuracy(records: AccuracyVerdict[]): {
  meanAccuracy: number;
  reliability: "low" | "medium" | "high";
} {
  if (records.length === 0) return { meanAccuracy: 0, reliability: "low" };
  const mean = Math.round(
    records.reduce((s, r) => s + r.accuracyScore, 0) / records.length,
  );
  const reliability = mean >= 75 ? "high" : mean >= 50 ? "medium" : "low";
  return { meanAccuracy: mean, reliability };
}

/* ------------------------------------------------------------------ */
/* Wave 13 · Sprint 2 — Learning Weight                                */
/* ------------------------------------------------------------------ */

const accuracyByKind = new Map<string, number[]>();

/** Record an outcome so future weight queries see the latest history. */
export function recordOutcomeForKind(kind: string, accuracyPct: number): void {
  const arr = accuracyByKind.get(kind) ?? [];
  arr.push(Math.max(0, Math.min(150, accuracyPct)));
  if (arr.length > 20) arr.shift();
  accuracyByKind.set(kind, arr);
}

export function seedKindAccuracy(kind: string, samples: number[]): void {
  accuracyByKind.set(kind, samples.slice(-20));
}

/**
 * Returns a 0.5..1.3 multiplier for similar future recommendations.
 * No history → 1.0 (neutral). Recent accuracy <50% → 0.6; >100% → up to 1.3.
 */
export function learningWeightFor(kind: string): number {
  const arr = accuracyByKind.get(kind);
  if (!arr || arr.length === 0) return 1.0;
  const mean = arr.reduce((s, v) => s + v, 0) / arr.length;
  // 0..150 mapped to 0.5..1.3.
  const w = 0.5 + (Math.max(0, Math.min(150, mean)) / 150) * 0.8;
  return +w.toFixed(3);
}

