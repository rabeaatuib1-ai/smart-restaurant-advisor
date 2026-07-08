/**
 * Wave 10 · Phase A — Decision Enforcement Layer.
 *
 * Resolves a single `EnforcementVerdict` from the unified trust score and
 * any operational guards (Cash Bleed severity, Purchase Guard verdict,
 * Data Health band). UI components wrap their execution CTAs in
 * `<EnforcementGate>` and respect the returned mode:
 *
 *   warn        → allow, surface caution copy
 *   block_soft  → disable the primary CTA, offer a "Proceed anyway" escape
 *                 hatch and a fix path
 *   block_hard  → disable execution entirely, surface Recovery CTA
 */

import type { SystemTrust, SystemTrustTier } from "./unified-trust";
import type { CriticalCostState } from "./critical-cost-alert";
import type { PurchaseVerdict } from "./purchase-guard";
import type { DataHealthReport } from "./data-health";

export type EnforcementMode = "allow" | "warn" | "block_soft" | "block_hard";

/** Kinds of decisions we enforce against; high-impact kinds are gated harder. */
export type DecisionKind =
  | "pricing"
  | "purchase_increase"
  | "purchase_decrease"
  | "menu_change"
  | "expansion"
  | "cost_cut"
  | "generic"
  | "diagnostic";

export interface UnlockInstruction {
  steps_en: string[];
  steps_ar: string[];
  etaMin: number;
  /** SAR/week unlocked when the steps are completed. */
  weeklyImpactSAR?: number;
  /** "+4–7% margin" style copy. */
  impactCopy_en: string;
  impactCopy_ar: string;
  /** System Trust points gained when complete. */
  trustGain: number;
  href: string;
}

export interface EnforcementVerdict {
  mode: EnforcementMode;
  canExecute: boolean;
  /** True only when the user may force-execute past a soft block. */
  allowOverride: boolean;
  reason_en: string;
  reason_ar: string;
  /** Optional CTA path the UI should surface for hard blocks (e.g. /ingest). */
  recoveryHref?: string;
  /** Action-coupled instruction shown on blocks — Wave 10 · Phase B. */
  unlock?: UnlockInstruction;
}

export interface EnforcementInputs {
  kind: DecisionKind;
  trust: SystemTrust;
  health?: Pick<DataHealthReport, "score" | "band">;
  costSeverity?: CriticalCostState["severity"];
  purchaseVerdict?: PurchaseVerdict;
  /** Wave 13 · Sprint 2 — Pricing items that this decision would apply. */
  pricingItems?: { sku: string; costSar: number; priceSar: number; minMarginPct?: number }[];
}


const HIGH_IMPACT: ReadonlySet<DecisionKind> = new Set([
  "pricing", "purchase_increase", "menu_change", "expansion",
]);

export function resolveEnforcement(inp: EnforcementInputs): EnforcementVerdict {
  const { kind, trust, health, costSeverity, purchaseVerdict, pricingItems } = inp;
  const isHighImpact = HIGH_IMPACT.has(kind);

  // Pricing guardrail trumps everything for pricing-touching decisions.
  if (kind === "pricing" && pricingItems && pricingItems.length > 0) {
    const blocked = pricingItems.filter((it) => it.costSar >= it.priceSar);
    if (blocked.length > 0) {
      const first = blocked[0];
      const min = +(first.costSar / (1 - (first.minMarginPct ?? 0.2))).toFixed(2);
      return {
        mode: "block_hard", canExecute: false, allowOverride: false,
        reason_en: `Pricing blocked — ${blocked.length} SKU(s) sell at a loss. Suggested floor: ${min} SAR.`,
        reason_ar: `حجب التسعير — ${blocked.length} صنف يُباع بخسارة. الحد الأدنى المقترح: ${min} ر.س.`,
        recoveryHref: "/dashboard",
      };
    }
  }


  // Hard blocks first — operational red flags trump trust score.
  if (kind === "purchase_increase" && purchaseVerdict === "over_purchasing") {
    return hard(
      "Over-purchasing detected — increasing stock is blocked until demand recovers.",
      "تم رصد شراء زائد — زيادة المخزون معلّقة حتى تتعافى المبيعات.",
      "/dashboard",
      unlockForPurchases(),
    );
  }
  if (isHighImpact && costSeverity === "bleeding") {
    return hard(
      "Cash bleed in progress — high-impact decisions are suspended.",
      "نزيف نقدي مستمر — القرارات عالية التأثير معلّقة.",
      "/dashboard",
      unlockForCashBleed(),
    );
  }
  if (isHighImpact && health?.band === "red") {
    return hard(
      "Data health is red — high-impact execution is unsafe until resolved.",
      "صحة البيانات حمراء — التنفيذ عالي التأثير غير آمن قبل المعالجة.",
      "/ingest",
      unlockForWeakest(trust),
    );
  }
  if (trust.tier === "suspended") {
    return hard(
      `System trust ${trust.score}/100 — execution is suspended.`,
      `ثقة النظام ${trust.score}/100 — التنفيذ معلّق.`,
      "/ingest",
      unlockForWeakest(trust),
    );
  }

  // Soft blocks — disable but allow override (with a confirm flow).
  if (trust.tier === "restricted" && isHighImpact) {
    return {
      mode: "block_soft", canExecute: false, allowOverride: true,
      reason_en: `System trust ${trust.score}/100 — high-impact actions held. Improve ${weakestLabel(trust, "en")} or pilot first.`,
      reason_ar: `ثقة النظام ${trust.score}/100 — القرارات عالية التأثير معلّقة. حسّن ${weakestLabel(trust, "ar")} أو ابدأ باختبار.`,
      unlock: unlockForWeakest(trust),
    };
  }
  if (costSeverity === "critical" && isHighImpact) {
    return {
      mode: "block_soft", canExecute: false, allowOverride: true,
      reason_en: "Cost ratio is critical — high-impact execution requires explicit override.",
      reason_ar: "نسبة التكلفة حرجة — التنفيذ عالي التأثير يحتاج تأكيداً صريحاً.",
      unlock: unlockForCashBleed(),
    };
  }

  // Warn — allow execution but signal caution.
  if (trust.tier === "advisory" || costSeverity === "warning") {
    return {
      mode: "warn", canExecute: true, allowOverride: false,
      reason_en: `Proceed with review — ${trust.reason_en.toLowerCase()}`,
      reason_ar: `تابع مع المراجعة — ${trust.reason_ar}`,
    };
  }

  return {
    mode: "allow", canExecute: true, allowOverride: false,
    reason_en: "All checks green — safe to execute.",
    reason_ar: "كل المؤشرات خضراء — التنفيذ آمن.",
  };
}

function hard(en: string, ar: string, href?: string, unlock?: UnlockInstruction): EnforcementVerdict {
  return {
    mode: "block_hard", canExecute: false, allowOverride: false,
    reason_en: en, reason_ar: ar, recoveryHref: href, unlock,
  };
}

function weakestLabel(trust: SystemTrust, locale: "en" | "ar"): string {
  const en = { dataHealth: "data health", alertConfidence: "alert confidence", decisionTrust: "decision trust", stability: "stability", overrideDamper: "override rate" };
  const ar = { dataHealth: "صحة البيانات", alertConfidence: "ثقة التنبيهات", decisionTrust: "ثقة القرار", stability: "الاستقرار", overrideDamper: "معدل التجاهل" };
  return (locale === "ar" ? ar : en)[trust.weakest];
}

/* ------------------------------------------------------------------ */
/* Wave 10 · Phase B — Action-coupled unlock instructions             */
/* ------------------------------------------------------------------ */

function unlockForWeakest(trust: SystemTrust): UnlockInstruction {
  switch (trust.weakest) {
    case "dataHealth":
      return {
        steps_en: ["Upload item-level COGS / cost sheet", "Link items to current menu"],
        steps_ar: ["ارفع تكلفة الأصناف", "اربط الأصناف بالقائمة الحالية"],
        etaMin: 15,
        weeklyImpactSAR: undefined,
        impactCopy_en: "unlock pricing decisions worth +4–7% margin",
        impactCopy_ar: "افتح قرارات التسعير بقيمة +4–7% هامش",
        trustGain: 12, href: "/ingest",
      };
    case "alertConfidence":
      return {
        steps_en: ["Upload last 4 weeks of sales", "Resolve flagged duplicates"],
        steps_ar: ["ارفع مبيعات آخر 4 أسابيع", "حل التكرارات المُعلّمة"],
        etaMin: 10, impactCopy_en: "raise alert confidence to actionable tier",
        impactCopy_ar: "ارفع ثقة التنبيهات إلى المستوى القابل للتنفيذ",
        trustGain: 10, href: "/ingest",
      };
    case "decisionTrust":
      return {
        steps_en: ["Complete one open decision", "Provide outcome feedback"],
        steps_ar: ["أكمل قراراً مفتوحاً واحداً", "زوّد ملاحظات النتيجة"],
        etaMin: 5, impactCopy_en: "calibrate decision trust upward",
        impactCopy_ar: "اضبط ثقة القرار للأعلى",
        trustGain: 8, href: "/dashboard",
      };
    case "stability":
      return {
        steps_en: ["Apply the staged cost-down scenario", "Recheck ratio after 7 days"],
        steps_ar: ["طبّق سيناريو خفض التكلفة المُجهّز", "أعد فحص النسبة بعد 7 أيام"],
        etaMin: 8, impactCopy_en: "restore stability tier to workable",
        impactCopy_ar: "أعد الاستقرار إلى مستوى قابل للعمل",
        trustGain: 8, href: "/dashboard",
      };
    case "overrideDamper":
      return {
        steps_en: ["Review the 3 most-dismissed insights", "Mark them Resolved or Schedule"],
        steps_ar: ["راجع أكثر 3 رؤى تجاهلاً", "علّمها مُعالَجة أو مُجدوَلة"],
        etaMin: 6, impactCopy_en: "stop trust decay from repeat dismissals",
        impactCopy_ar: "أوقف تآكل الثقة من التجاهل المتكرر",
        trustGain: 6, href: "/dashboard",
      };
  }
}

function unlockForPurchases(): UnlockInstruction {
  return {
    steps_en: ["Upload purchase invoices (last 30 days)", "Match SKUs to current menu"],
    steps_ar: ["ارفع فواتير المشتريات (آخر 30 يوم)", "طابق الأصناف مع القائمة"],
    etaMin: 12,
    impactCopy_en: "unlock supplier scoring worth 2–3% procurement savings",
    impactCopy_ar: "افتح تصنيف الموردين بتوفير شراء 2–3%",
    trustGain: 10, href: "/ingest",
  };
}

function unlockForCashBleed(): UnlockInstruction {
  return {
    steps_en: ["Apply the safe-reduction plan from Cash Bleed banner", "Recheck cost ratio after 7 days"],
    steps_ar: ["طبّق خطة الخفض الآمن من تنبيه النزيف النقدي", "أعد فحص نسبة التكلفة بعد 7 أيام"],
    etaMin: 5,
    impactCopy_en: "stop active cash leakage before resuming high-impact decisions",
    impactCopy_ar: "أوقف نزيف النقد قبل استئناف القرارات عالية التأثير",
    trustGain: 6, href: "/dashboard",
  };
}

/** Convenience: derive verdict color for badges/buttons. */
export function modeTone(mode: EnforcementMode): "ok" | "warn" | "block" {
  if (mode === "allow") return "ok";
  if (mode === "warn") return "warn";
  return "block";
}

/** Maps a system trust tier to a default decision kind verdict (no guards). */
export function tierToBaseMode(tier: SystemTrustTier): EnforcementMode {
  if (tier === "authoritative") return "allow";
  if (tier === "advisory") return "warn";
  if (tier === "restricted") return "block_soft";
  return "block_hard";
}
