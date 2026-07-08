/**
 * Wave 10 · Phase A — Recovery Plan Builder.
 *
 * Converts a Critical Cost Alert + Cash Impact projection into an atomic,
 * reviewable plan: 3-5 concrete actions, each with an owner placeholder,
 * a 7d/14d projected improvement range, and a confidence interval pulled
 * from `AlertConfidence`.
 *
 * The plan is *staged* (one-click acceptance), not auto-executed.
 */

import type { CriticalCostState } from "./critical-cost-alert";
import type { AlertConfidence } from "./alert-confidence";
import type { CashImpactResult } from "./cash-impact";

export interface RecoveryAction {
  id: string;
  title_en: string;
  title_ar: string;
  detail_en: string;
  detail_ar: string;
  /** Suggested owner role; the user can re-assign on accept. */
  suggestedOwner_en: string;
  suggestedOwner_ar: string;
  /** Days until first measurable effect. */
  etaDays: number;
}

export interface RecoveryPlan {
  id: string;
  headline_en: string;
  headline_ar: string;
  actions: RecoveryAction[];
  projected7d: CashImpactResult["shortTerm"];
  projected30d: CashImpactResult["midTerm"];
  confidenceScore: number;
  confidenceLabel_en: string;
  confidenceLabel_ar: string;
}

export interface BuildRecoveryPlanInput {
  state: CriticalCostState;
  cash: CashImpactResult;
  confidence: AlertConfidence;
}

export function buildRecoveryPlan({
  state, cash, confidence,
}: BuildRecoveryPlanInput): RecoveryPlan {
  const cut = state.recommendedCutPct;
  const id = `rp_${Date.now()}`;

  const actions: RecoveryAction[] = [
    {
      id: `${id}_a1`,
      title_en: `Freeze new purchase orders above ${cut}% of last week.`,
      title_ar: `تجميد أوامر الشراء الجديدة فوق ${cut}% من الأسبوع الماضي.`,
      detail_en: "Hold non-urgent restocks for 7 days. Re-evaluate against sales velocity.",
      detail_ar: "تعليق إعادة التخزين غير العاجل لمدة 7 أيام، ثم إعادة التقييم وفق سرعة المبيعات.",
      suggestedOwner_en: "Purchasing lead",
      suggestedOwner_ar: "مسؤول المشتريات",
      etaDays: 3,
    },
    {
      id: `${id}_a2`,
      title_en: "Audit top-5 cost SKUs against current sell-through.",
      title_ar: "مراجعة أعلى 5 أصناف تكلفة مقابل معدل البيع الحالي.",
      detail_en: "Flag SKUs where purchases > 60% of sales over 14 days.",
      detail_ar: "تحديد الأصناف التي تتجاوز مشترياتها 60% من مبيعاتها خلال 14 يوماً.",
      suggestedOwner_en: "Finance analyst",
      suggestedOwner_ar: "محلل مالي",
      etaDays: 5,
    },
    {
      id: `${id}_a3`,
      title_en: "Renegotiate one supplier contract this week.",
      title_ar: "إعادة التفاوض مع مورد واحد هذا الأسبوع.",
      detail_en: "Target the SKU with the highest price-per-unit drift.",
      detail_ar: "استهدف الصنف الأعلى انحرافاً في سعر الوحدة.",
      suggestedOwner_en: "Operations manager",
      suggestedOwner_ar: "مدير العمليات",
      etaDays: 7,
    },
    {
      id: `${id}_a4`,
      title_en: "Set a 14-day check-in to verify ratio drop.",
      title_ar: "تحديد مراجعة بعد 14 يوماً للتحقق من انخفاض النسبة.",
      detail_en: "Compare COGS ratio vs current baseline; escalate if unchanged.",
      detail_ar: "قارن نسبة تكلفة البضاعة بالأساس الحالي؛ تصعيد إذا لم تتغيّر.",
      suggestedOwner_en: "Owner / GM",
      suggestedOwner_ar: "المالك / المدير العام",
      etaDays: 14,
    },
  ];

  return {
    id,
    headline_en: `Safe ${cut}% reduction plan — staged for review.`,
    headline_ar: `خطة خفض آمن بنسبة ${cut}% — جاهزة للمراجعة.`,
    actions,
    projected7d: cash.shortTerm,
    projected30d: cash.midTerm,
    confidenceScore: confidence.score,
    confidenceLabel_en: confidence.label_en,
    confidenceLabel_ar: confidence.label_ar,
  };
}
