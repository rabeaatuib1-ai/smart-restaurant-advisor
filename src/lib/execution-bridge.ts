/**
 * Wave 13 — Execution Bridge.
 *
 * Single decision point that fuses:
 *   - Pipeline plan (from execution-pipeline.ts)
 *   - Enforcement verdict (from decision-enforcement.ts)
 *   - System Mode (from system-mode.ts)
 *   - Unified Trust score (from unified-trust.ts)
 *   - Estimated SAR impact + decision kind
 *
 * Returns a single execution tier:
 *   - "auto"        → low-risk, system applies without a click
 *   - "one_click"   → medium-risk, single approval button
 *   - "manual_only" → high-risk, manual commit + review required
 *   - "blocked"     → enforcement / mode forbids execution
 *
 * Pure logic; UI consumes the tier and the listed blockingFactors.
 */

import type { DecisionKind, EnforcementVerdict } from "./decision-enforcement";
import type { SystemMode } from "./system-mode";

export type ExecutionTier = "auto" | "one_click" | "manual_only" | "blocked";

export interface ExecutionBridgeInputs {
  kind: DecisionKind;
  impactSar: number;
  trustScore: number;        // 0..100
  systemMode: SystemMode;
  enforcement: Pick<EnforcementVerdict, "mode" | "reason_en" | "reason_ar" | "canExecute">;
  autonomousEnabled: boolean;
}

export interface ExecutionBridgeVerdict {
  tier: ExecutionTier;
  reason_en: string;
  reason_ar: string;
  blockingFactors: { code: string; label_en: string; label_ar: string }[];
}

const HIGH_RISK_KINDS = new Set<DecisionKind>(["pricing", "menu_change", "expansion", "purchase_increase"]);
const LOW_AUTO_KINDS = new Set<DecisionKind>(["diagnostic", "cost_cut"]);

const AUTONOMOUS_TRUST_THRESHOLD = 75;
const LOW_RISK_MAX_SAR = 500;
const MEDIUM_RISK_MAX_SAR = 5_000;

export function evaluateExecution(inp: ExecutionBridgeInputs): ExecutionBridgeVerdict {
  const blocking: ExecutionBridgeVerdict["blockingFactors"] = [];

  // 1) Enforcement layer trumps everything.
  if (inp.enforcement.mode === "block_hard") {
    blocking.push({
      code: "enforcement_hard",
      label_en: inp.enforcement.reason_en,
      label_ar: inp.enforcement.reason_ar,
    });
    return {
      tier: "blocked",
      reason_en: inp.enforcement.reason_en,
      reason_ar: inp.enforcement.reason_ar,
      blockingFactors: blocking,
    };
  }

  // 2) Survival mode forces manual-only for anything non-trivial.
  if (inp.systemMode === "survival" && !LOW_AUTO_KINDS.has(inp.kind)) {
    blocking.push({
      code: "survival_mode",
      label_en: "Survival mode: manual review required.",
      label_ar: "وضع الإنقاذ: مراجعة يدوية مطلوبة.",
    });
    return {
      tier: "manual_only",
      reason_en: "Survival mode forces manual review for non-trivial actions.",
      reason_ar: "وضع الإنقاذ يفرض المراجعة اليدوية للإجراءات غير البسيطة.",
      blockingFactors: blocking,
    };
  }

  // 3) High-impact / high-risk kinds are always manual unless allowed.
  if (HIGH_RISK_KINDS.has(inp.kind) || inp.impactSar > MEDIUM_RISK_MAX_SAR) {
    if (inp.enforcement.mode === "block_soft") {
      blocking.push({
        code: "enforcement_soft",
        label_en: inp.enforcement.reason_en,
        label_ar: inp.enforcement.reason_ar,
      });
    }
    return {
      tier: "manual_only",
      reason_en: `High-impact (${HIGH_RISK_KINDS.has(inp.kind) ? "sensitive kind" : `${Math.round(inp.impactSar).toLocaleString()} SAR`}) — manual commit required.`,
      reason_ar: `تأثير عالٍ — يلزم التزام يدوي.`,
      blockingFactors: blocking,
    };
  }

  // 4) Medium-risk → one-click approval.
  if (inp.impactSar > LOW_RISK_MAX_SAR || !LOW_AUTO_KINDS.has(inp.kind)) {
    if (inp.enforcement.mode === "warn") {
      blocking.push({
        code: "enforcement_warn",
        label_en: inp.enforcement.reason_en,
        label_ar: inp.enforcement.reason_ar,
      });
    }
    return {
      tier: "one_click",
      reason_en: "Medium-risk action — one approval click required.",
      reason_ar: "إجراء متوسط المخاطر — يلزم نقرة موافقة واحدة.",
      blockingFactors: blocking,
    };
  }

  // 5) Low-risk + sufficient trust + autonomous enabled → auto.
  if (
    inp.autonomousEnabled
    && inp.trustScore >= AUTONOMOUS_TRUST_THRESHOLD
    && inp.enforcement.canExecute
  ) {
    return {
      tier: "auto",
      reason_en: `Auto-applied (trust ${Math.round(inp.trustScore)} ≥ ${AUTONOMOUS_TRUST_THRESHOLD}, impact ≤ ${LOW_RISK_MAX_SAR} SAR).`,
      reason_ar: `تنفيذ تلقائي (الثقة ${Math.round(inp.trustScore)} ≥ ${AUTONOMOUS_TRUST_THRESHOLD}).`,
      blockingFactors: blocking,
    };
  }

  // Trust-driven fallback for low risk that doesn't meet auto bar.
  if (inp.trustScore < AUTONOMOUS_TRUST_THRESHOLD) {
    blocking.push({
      code: "trust_below_threshold",
      label_en: `Trust ${Math.round(inp.trustScore)} below auto-execute threshold (${AUTONOMOUS_TRUST_THRESHOLD}).`,
      label_ar: `الثقة ${Math.round(inp.trustScore)} دون عتبة التنفيذ التلقائي (${AUTONOMOUS_TRUST_THRESHOLD}).`,
    });
  }
  if (!inp.autonomousEnabled) {
    blocking.push({
      code: "autonomous_disabled",
      label_en: "Autonomous mode is off.",
      label_ar: "الوضع الذاتي مغلق.",
    });
  }

  return {
    tier: "one_click",
    reason_en: "Low-risk action available with one-click approval.",
    reason_ar: "إجراء منخفض المخاطر متاح بنقرة موافقة واحدة.",
    blockingFactors: blocking,
  };
}

export const EXECUTION_BRIDGE_CONSTANTS = {
  AUTONOMOUS_TRUST_THRESHOLD,
  LOW_RISK_MAX_SAR,
  MEDIUM_RISK_MAX_SAR,
};
