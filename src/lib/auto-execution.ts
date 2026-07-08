/**
 * Wave 11 · Phase B — Semi-Autonomous Execution Policy.
 *
 * Decides whether a candidate decision is eligible for auto-staging
 * (NOT auto-execution against external systems). Combines:
 *   - System Trust (unified score)
 *   - Adaptive Trust verdict (decision-kind aware)
 *   - System Mode (survival blocks anything non-critical)
 *   - Decision kind risk tier
 *
 * Output is consumed by the Execution Engine and UI to surface
 * "Auto-stage" buttons or fully background tasks.
 */

import type { SystemTrust } from "./unified-trust";
import type { AdaptiveTrustVerdict } from "./adaptive-trust";
import type { SystemModeVerdict } from "./system-mode";
import type { DecisionKind } from "./decision-enforcement";

export type AutoVerdict = "auto_stage" | "assisted" | "manual_only";

const RISK_TIER: Record<DecisionKind, "low" | "medium" | "high"> = {
  diagnostic: "low",
  cost_cut: "medium",
  pricing: "high",
} as unknown as Record<DecisionKind, "low" | "medium" | "high">;

export interface AutoExecInput {
  trust: SystemTrust;
  adaptive: AdaptiveTrustVerdict;
  mode: SystemModeVerdict;
  kind: DecisionKind;
  /** Estimated SAR impact, used for safety cap. */
  impactSar: number;
  /** 0..1 — risk of harm if the action is wrong. */
  riskScore: number;
}

export interface AutoExecVerdict {
  verdict: AutoVerdict;
  /** True when the system may stage the action without explicit confirmation. */
  canAutoStage: boolean;
  reason_en: string;
  reason_ar: string;
}

const TRUST_FLOOR_FOR_AUTO = 80;
const MAX_AUTO_IMPACT_SAR = 5000;

export function evaluateAutoExecution(inp: AutoExecInput): AutoExecVerdict {
  const risk = RISK_TIER[inp.kind] ?? "medium";

  if (inp.mode.blockNonCritical && inp.kind !== "cost_cut" && inp.kind !== "diagnostic") {
    return {
      verdict: "manual_only",
      canAutoStage: false,
      reason_en: "Survival Mode — non-critical actions blocked from auto-staging.",
      reason_ar: "وضع الإنقاذ — الإجراءات غير الحرجة محجوبة عن التنفيذ التلقائي.",
    };
  }
  if (risk === "high") {
    return {
      verdict: "assisted",
      canAutoStage: false,
      reason_en: "High-risk decision kind — requires explicit confirmation.",
      reason_ar: "قرار عالي المخاطر — يتطلب تأكيدًا صريحًا.",
    };
  }
  if (!inp.adaptive.meetsThreshold || inp.trust.score < TRUST_FLOOR_FOR_AUTO) {
    return {
      verdict: "assisted",
      canAutoStage: false,
      reason_en: `Trust ${inp.trust.score}/100 below ${TRUST_FLOOR_FOR_AUTO} — assisted only.`,
      reason_ar: `الثقة ${inp.trust.score}/100 أقل من ${TRUST_FLOOR_FOR_AUTO} — مساعد فقط.`,
    };
  }
  if (inp.impactSar > MAX_AUTO_IMPACT_SAR) {
    return {
      verdict: "assisted",
      canAutoStage: false,
      reason_en: `Impact > ${MAX_AUTO_IMPACT_SAR} SAR cap — confirm manually.`,
      reason_ar: `الأثر يتجاوز سقف ${MAX_AUTO_IMPACT_SAR} ر.س — يتطلب تأكيدًا يدويًا.`,
    };
  }
  if (inp.riskScore > 0.4) {
    return {
      verdict: "assisted",
      canAutoStage: false,
      reason_en: "Risk score too high — assisted only.",
      reason_ar: "درجة المخاطر مرتفعة — مساعد فقط.",
    };
  }
  return {
    verdict: "auto_stage",
    canAutoStage: true,
    reason_en: "Trust + risk gates passed — eligible for auto-staging.",
    reason_ar: "تجاوز اختبارات الثقة والمخاطر — مؤهل للتنفيذ التلقائي.",
  };
}
