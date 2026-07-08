/**
 * Phase VII · Phase 6 — Smart Fallback Logic.
 *
 * When the primary decision is restricted (low confidence, missing COGS, hard
 * profit gate), the UI must still offer forward progress. This module returns
 * a safe alternative action + a diagnostic step the user can take immediately.
 */

import type { ProfitTrust } from "./profit-gate";

export interface FallbackAction {
  reason_en: string;
  reason_ar: string;
  alternative_en: string;
  alternative_ar: string;
  diagnostic_en: string;
  diagnostic_ar: string;
}

export function deriveFallback(trust: ProfitTrust): FallbackAction | null {
  if (trust.decisionGrade === "decision") return null;

  if (trust.cogsCoverage < 0.3) {
    return {
      reason_en: "Cost data is too sparse for pricing or margin decisions.",
      reason_ar: "بيانات التكلفة غير كافية لقرارات التسعير أو الهامش.",
      alternative_en: "Run a 5-day declared-waste log on top perishables.",
      alternative_ar: "سجّل الهدر اليومي لمدة 5 أيام لأعلى الأصناف القابلة للتلف.",
      diagnostic_en: "Upload one purchase invoice batch to unlock margin view.",
      diagnostic_ar: "ارفع دفعة فواتير شراء واحدة لفتح عرض الهامش.",
    };
  }
  if (trust.decisionGrade === "do-not-rely") {
    return {
      reason_en: "Decision-grade gating active — direction may be reversed.",
      reason_ar: "تفعيل بوابة جودة القرار — قد يتغير الاتجاه.",
      alternative_en: "Apply a 5% reversible test on 1–2 SKUs only.",
      alternative_ar: "طبّق اختبارًا قابلًا للتراجع 5% على 1–2 صنف فقط.",
      diagnostic_en: "Reconcile last 2 supplier invoices line-by-line.",
      diagnostic_ar: "طابق آخر فاتورتي مورّد بندًا ببند.",
    };
  }
  if (trust.confidence < 0.6) {
    return {
      reason_en: "Confidence below action threshold (60%).",
      reason_ar: "الثقة أقل من حد الإجراء (60%).",
      alternative_en: "Pilot the smallest reversible step on 1 branch / 3 days.",
      alternative_ar: "نفّذ أصغر خطوة قابلة للتراجع على فرع واحد لمدة 3 أيام.",
      diagnostic_en: "Add closing financial statements to lift confidence.",
      diagnostic_ar: "أضف القوائم المالية الختامية لرفع الثقة.",
    };
  }
  return null;
}
