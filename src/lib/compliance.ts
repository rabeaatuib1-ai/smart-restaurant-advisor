/**
 * KSA compliance & regulatory rules engine for proposed decisions.
 * Lightweight heuristics — flags VAT, late-payment penalty, and Zakat impact.
 */
import type { Decision } from "./decision-engine";

export interface ComplianceFlag {
  code: "vat-recalc" | "late-payment-penalty" | "zakat-shift" | "ok";
  severity: "info" | "warn" | "block";
  ar: string;
  en: string;
}

const KSA_VAT_PCT = 15;
const LATE_PAYMENT_DAYS_LIMIT = 60; // KSA Commercial Transactions Law general threshold

export function checkCompliance(decision: Decision, ctx: { totalSpend?: number } = {}): ComplianceFlag[] {
  const flags: ComplianceFlag[] = [];

  if (decision.type === "discount-renegotiation" && decision.expectedImpact.monthlySavingsSAR > 1000) {
    flags.push({
      code: "vat-recalc",
      severity: "info",
      ar: `تحقق من احتساب ضريبة القيمة المضافة (${KSA_VAT_PCT}%) على الفاتورة الجديدة بعد الخصم`,
      en: `Verify ${KSA_VAT_PCT}% VAT recalculation on post-discount invoice basis (inclusive vs exclusive)`,
    });
  }

  if (decision.type === "payment-terms" || decision.type === "cashflow-defense") {
    const baselineGap = Number((decision.baseline as Record<string, unknown>).avgGapDays ?? 0);
    if (baselineGap > LATE_PAYMENT_DAYS_LIMIT) {
      flags.push({
        code: "late-payment-penalty",
        severity: "warn",
        ar: `تأخير الدفع يتجاوز ${LATE_PAYMENT_DAYS_LIMIT} يوماً — قد يُفعّل غرامة تأخر تجارية`,
        en: `Payment delay exceeds ${LATE_PAYMENT_DAYS_LIMIT} days — may trigger commercial late-payment penalty`,
      });
    }
  }

  if (decision.type === "consolidation" && ctx.totalSpend && decision.expectedImpact.monthlySavingsSAR > 0) {
    const monthlyShift = decision.expectedImpact.monthlySavingsSAR;
    const ratio = monthlyShift / Math.max(1, ctx.totalSpend);
    if (ratio > 0.05) {
      flags.push({
        code: "zakat-shift",
        severity: "info",
        ar: "تحوّل في الإنفاق يتجاوز ٥٪ — راجع أثر الزكاة على المخزون المتبقي",
        en: "Spend shift > 5% — review Zakat impact on remaining inventory base",
      });
    }
  }

  return flags;
}
