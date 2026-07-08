/**
 * Wave 10 · Phase A — Unified Trust Engine.
 *
 * Single composite that replaces the fragmented trust signals (Decision
 * Trust, Model Risk, Data Gate, Alert Confidence) as the canonical input
 * to the Decision Enforcement Layer and UI tone.
 *
 *   SystemTrustScore =
 *     0.30 · DataHealth          (completeness + integrity)
 *     0.25 · AlertConfidence     (model + completeness composite)
 *     0.20 · DecisionTrust       (per-decision trust composite)
 *     0.15 · Stability           (financial stability)
 *     0.10 · OverrideDamper      (1 - recent override rate)
 *
 * Tier mapping:
 *   ≥ 80  → authoritative   (system may auto-stage low-risk actions)
 *   ≥ 60  → advisory        (recommends; one-click execute allowed)
 *   ≥ 40  → restricted      (warn-only; high-impact actions soft-blocked)
 *   <  40 → suspended       (hard-block all execution paths)
 */

import type { DataHealthReport } from "./data-health";
import type { AlertConfidence } from "./alert-confidence";
import type { DecisionTrust } from "./decision-trust";
import type { StabilityScore } from "./financial-stability";

export type SystemTrustTier =
  | "authoritative"
  | "advisory"
  | "restricted"
  | "suspended";

/** Wave 10 · Phase B — Trust Progression ladder rungs. */
export type TrustRung = "locked" | "assisted" | "autonomous";

export interface TrustLadderStep {
  rung: TrustRung;
  threshold: number;
  achieved: boolean;
  label_en: string;
  label_ar: string;
}

export interface SystemTrust {
  score: number;            // 0..100
  tier: SystemTrustTier;
  /** Per-input contribution, already weighted (0..100 contribution-of-score). */
  contributors: {
    dataHealth: number;
    alertConfidence: number;
    decisionTrust: number;
    stability: number;
    overrideDamper: number;
  };
  /** Lowest-scoring signal (for "what to fix first" UX). */
  weakest: keyof SystemTrust["contributors"];
  reason_en: string;
  reason_ar: string;
  /** Ladder (Locked → Assisted → Autonomous). */
  ladder: TrustLadderStep[];
  /** Trust decay applied because some signals are stale (0..15). */
  stalePenalty: number;
}

const WEIGHTS = {
  dataHealth: 0.30,
  alertConfidence: 0.25,
  decisionTrust: 0.20,
  stability: 0.15,
  overrideDamper: 0.10,
} as const;

export interface UnifiedTrustInputs {
  health: Pick<DataHealthReport, "score" | "band">;
  confidence: AlertConfidence;
  decisionTrust: DecisionTrust;
  stability: Pick<StabilityScore, "score" | "tier">;
  /** 0..1 — fraction of recent recommendations the user dismissed. */
  overrideRate?: number;
  /** Days since the most recent dataset refresh — drives stale-data decay. */
  daysSinceFreshData?: number;
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));

export function computeSystemTrust(inp: UnifiedTrustInputs): SystemTrust {
  const overrideDamper = clamp((1 - Math.max(0, Math.min(1, inp.overrideRate ?? 0))) * 100);
  // Stale-data decay: 0 days = 0pt; >=14 days = 15pt penalty.
  const days = Math.max(0, inp.daysSinceFreshData ?? 0);
  const stalePenalty = Math.min(15, Math.round((days / 14) * 15));

  const raw = {
    dataHealth: clamp(inp.health.score),
    alertConfidence: clamp(inp.confidence.score),
    decisionTrust: clamp(inp.decisionTrust.score),
    stability: clamp(inp.stability.score),
    overrideDamper,
  };

  const contributors = {
    dataHealth: raw.dataHealth * WEIGHTS.dataHealth,
    alertConfidence: raw.alertConfidence * WEIGHTS.alertConfidence,
    decisionTrust: raw.decisionTrust * WEIGHTS.decisionTrust,
    stability: raw.stability * WEIGHTS.stability,
    overrideDamper: raw.overrideDamper * WEIGHTS.overrideDamper,
  };

  const rawScore = Math.round(
    contributors.dataHealth
    + contributors.alertConfidence
    + contributors.decisionTrust
    + contributors.stability
    + contributors.overrideDamper,
  );
  const score = clamp(rawScore - stalePenalty);

  let tier: SystemTrustTier = "suspended";
  if (score >= 80) tier = "authoritative";
  else if (score >= 60) tier = "advisory";
  else if (score >= 40) tier = "restricted";

  const weakest = (Object.keys(raw) as Array<keyof typeof raw>).reduce(
    (acc, k) => (raw[k] < raw[acc] ? k : acc),
    "dataHealth" as keyof typeof raw,
  );

  const labelEn: Record<SystemTrustTier, string> = {
    authoritative: "System trust is high — execution is unlocked.",
    advisory: "System trust is workable — execute with review.",
    restricted: "System trust is limited — high-impact actions are held.",
    suspended: "System trust is too low — execution is suspended.",
  };
  const labelAr: Record<SystemTrustTier, string> = {
    authoritative: "ثقة النظام مرتفعة — التنفيذ مفتوح.",
    advisory: "ثقة النظام مقبولة — نفّذ مع المراجعة.",
    restricted: "ثقة النظام محدودة — القرارات عالية التأثير معلّقة.",
    suspended: "ثقة النظام منخفضة جداً — التنفيذ معلّق.",
  };

  const weakestEn: Record<keyof typeof raw, string> = {
    dataHealth: "data health",
    alertConfidence: "alert confidence",
    decisionTrust: "decision trust",
    stability: "financial stability",
    overrideDamper: "user override rate",
  };
  const weakestAr: Record<keyof typeof raw, string> = {
    dataHealth: "صحة البيانات",
    alertConfidence: "ثقة التنبيهات",
    decisionTrust: "ثقة القرار",
    stability: "الاستقرار المالي",
    overrideDamper: "معدل تجاهل المستخدم",
  };

  const ladder: TrustLadderStep[] = [
    { rung: "locked",     threshold: 0,  achieved: true,
      label_en: "Locked", label_ar: "مغلق" },
    { rung: "assisted",   threshold: 60, achieved: score >= 60,
      label_en: "Assisted", label_ar: "مساعد" },
    { rung: "autonomous", threshold: 80, achieved: score >= 80,
      label_en: "Autonomous", label_ar: "ذاتي" },
  ];

  const staleNote = stalePenalty > 0
    ? ` Stale-data penalty: −${stalePenalty}.`
    : "";
  const staleNoteAr = stalePenalty > 0
    ? ` خصم بيانات قديمة: −${stalePenalty}.`
    : "";

  return {
    score,
    tier,
    contributors,
    weakest,
    reason_en: `${labelEn[tier]} Weakest signal: ${weakestEn[weakest]}.${staleNote}`,
    reason_ar: `${labelAr[tier]} أضعف إشارة: ${weakestAr[weakest]}.${staleNoteAr}`,
    ladder,
    stalePenalty,
  };
}
