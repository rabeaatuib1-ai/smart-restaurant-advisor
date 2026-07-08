/**
 * Wave 11 · Phase B — System Mode Engine.
 *
 * Aligns platform behavior with business reality. Derives one of three modes
 * from the Financial Nervous System + Stability signals:
 *   - survival      → block non-critical actions, force triage
 *   - stabilization → controlled optimization, selective experiments
 *   - growth        → expansion / experimentation allowed
 *
 * Pure derivation — UI banners + Enforcement consume the verdict.
 */

import type { CashFlowBrain } from "./financial-nervous-system";
import type { StabilityScore } from "./financial-stability";

export type SystemMode = "survival" | "stabilization" | "growth";

export type UiComplexity = "minimal" | "standard" | "full";
export type MessageTone = "directive" | "advisory" | "calm";

export interface SystemModeVerdict {
  mode: SystemMode;
  /** 0..1 confidence in this mode classification. */
  confidence: number;
  label_en: string;
  label_ar: string;
  reason_en: string;
  reason_ar: string;
  /** Behavior gates other engines should read. */
  allowExperiments: boolean;
  allowExpansion: boolean;
  blockNonCritical: boolean;
  /** Max experiments/pilots the system may surface concurrently. */
  maxConcurrentPilots: number;
  /** Wave 13 — UI density driver. */
  uiComplexity: UiComplexity;
  /** Wave 13 — Max number of decisions visible at once. */
  maxVisibleDecisions: number;
  /** Wave 13 · Sprint 2 — Voice of the system. */
  messageTone: MessageTone;
  /** Wave 13 · Sprint 2 — Max SAR exposure auto-executor may risk per action. */
  riskCeilingSar: number;
  /** Wave 13 · Sprint 2 — 0 = manual, 1 = one-click, 2 = supervised auto, 3 = full auto. */
  automationLevel: 0 | 1 | 2 | 3;
}


export interface SystemModeInputs {
  brain?: Pick<CashFlowBrain, "burnRateDailySar" | "survivalHorizonDays" | "acceleration"> | null;
  stability?: Pick<StabilityScore, "score" | "tier"> | null;
}

const LABELS: Record<SystemMode, { en: string; ar: string }> = {
  survival: { en: "Survival Mode", ar: "وضع الإنقاذ" },
  stabilization: { en: "Stabilization Mode", ar: "وضع التثبيت" },
  growth: { en: "Growth Mode", ar: "وضع النمو" },
};

export function deriveSystemMode(inp: SystemModeInputs): SystemModeVerdict {
  const burn: number = inp.brain?.burnRateDailySar ?? 0;
  const runway: number = inp.brain?.survivalHorizonDays ?? Number.POSITIVE_INFINITY;
  const accel: "improving" | "stable" | "worsening" = inp.brain?.acceleration ?? "stable";
  const stab: number = inp.stability?.score ?? 60;

  let mode: SystemMode = "stabilization";
  let confidence = 0.6;
  let reason_en = "Mixed signals — operate with controlled optimization.";
  let reason_ar = "إشارات مختلطة — التشغيل بضبط محسوب.";

  if ((burn > 0 && runway < 30) || stab < 40 || accel === "worsening") {
    mode = "survival";
    confidence = 0.85;
    reason_en = runway < 30
      ? `Runway ~${Math.max(0, Math.round(runway))} days — emergency triage.`
      : "Stability collapsing — emergency triage.";
    reason_ar = runway < 30
      ? `الرصيد يكفي ~${Math.max(0, Math.round(runway))} يوم — تشغيل طارئ.`
      : "الاستقرار في انهيار — تشغيل طارئ.";
  } else if (stab >= 75 && runway > 90 && accel === "improving") {
    mode = "growth";
    confidence = 0.8;
    reason_en = "Cash healthy and improving — safe to expand.";
    reason_ar = "النقد صحي ومتحسن — التوسع آمن.";
  }

  return {
    mode,
    confidence,
    label_en: LABELS[mode].en,
    label_ar: LABELS[mode].ar,
    reason_en,
    reason_ar,
    allowExperiments: mode !== "survival",
    allowExpansion: mode === "growth",
    blockNonCritical: mode === "survival",
    maxConcurrentPilots: mode === "survival" ? 1 : mode === "stabilization" ? 3 : 6,
    uiComplexity: mode === "survival" ? "minimal" : mode === "stabilization" ? "standard" : "full",
    maxVisibleDecisions: mode === "survival" ? 1 : mode === "stabilization" ? 3 : 6,
    messageTone: mode === "survival" ? "directive" : mode === "stabilization" ? "advisory" : "calm",
    riskCeilingSar: mode === "survival" ? 500 : mode === "stabilization" ? 5_000 : 25_000,
    automationLevel: mode === "survival" ? 0 : mode === "stabilization" ? 1 : 2,
  };
}

