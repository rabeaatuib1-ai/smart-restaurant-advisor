/**
 * Phase 9 · Wave 9.A (Hardening) — Temporal Cost Escalation.
 *
 * Tracks how long a "bleeding" or "critical" cost state has persisted by
 * reading the temporal-intelligence ring buffer for `cash_bleed_severity`.
 *
 * Escalation tiers (consecutive worsening days):
 *   - none         : <3
 *   - serious      : 3..6
 *   - intervention : 7..13
 *   - aggressive   : >=14
 *
 * Pure helpers — caller is responsible for calling `recordPoint` daily
 * (which throttles to 6h internally).
 */
import { recordPoint, analyzeTrend, type TrendReport } from "./temporal-intelligence";

export type EscalationTier = "none" | "serious" | "intervention" | "aggressive";

export interface EscalationReport {
  tier: EscalationTier;
  consecutiveDays: number;
  trend: TrendReport;
  label_en: string;
  label_ar: string;
  message_en: string;
  message_ar: string;
}

const KEY = "lovable.cost_bleed_severity";

/** Severity → numeric for trend tracking. 0=healthy, 1=warning, 2=critical, 3=bleeding. */
export function severityToNumber(sev: "healthy" | "warning" | "critical" | "bleeding"): number {
  return sev === "bleeding" ? 3 : sev === "critical" ? 2 : sev === "warning" ? 1 : 0;
}

export function recordCostSeverity(sev: "healthy" | "warning" | "critical" | "bleeding") {
  recordPoint(KEY, severityToNumber(sev));
}

export function evaluateEscalation(): EscalationReport {
  const trend = analyzeTrend(KEY, { higherIsWorse: true });
  const days = trend.durationDays;

  let tier: EscalationTier = "none";
  if (days >= 14) tier = "aggressive";
  else if (days >= 7) tier = "intervention";
  else if (days >= 3) tier = "serious";

  const LABELS: Record<EscalationTier, { en: string; ar: string }> = {
    none:         { en: "Monitoring",       ar: "متابعة" },
    serious:      { en: "Serious",          ar: "جاد" },
    intervention: { en: "Intervention",     ar: "تدخل" },
    aggressive:   { en: "Aggressive",       ar: "حازم" },
  };
  const MSG: Record<EscalationTier, { en: string; ar: string }> = {
    none: {
      en: "No persistent escalation detected.",
      ar: "لا يوجد تصاعد مستمر.",
    },
    serious: {
      en: `Cost stress has persisted ${days} day(s). Treat as serious.`,
      ar: `الضغط مستمر منذ ${days} يوم — تعامل معه بجدية.`,
    },
    intervention: {
      en: `${days} day(s) of sustained cost stress — intervention plan required.`,
      ar: `${days} يوم من الضغط المستمر — خطة تدخل مطلوبة.`,
    },
    aggressive: {
      en: `${days} day(s) of sustained cost stress — aggressive playbook unlocked.`,
      ar: `${days} يوم من الضغط المستمر — تم تفعيل الخطة الحازمة.`,
    },
  };

  return {
    tier,
    consecutiveDays: days,
    trend,
    label_en: LABELS[tier].en,
    label_ar: LABELS[tier].ar,
    message_en: MSG[tier].en,
    message_ar: MSG[tier].ar,
  };
}
