/**
 * Decision Engine — converts vendor scores, consolidation simulation,
 * credit gaps and cash-flow forecast into structured, quantified decisions.
 */
import type { VendorScore, ConsolidationResult } from "./vendor-analytics";
import type { CreditGap, CashFlowBucket } from "./financial-risk";
import type { QualityAssessment } from "./data-quality";

export type DecisionType =
  | "consolidation"
  | "payment-terms"
  | "discount-renegotiation"
  | "cashflow-defense";

export interface DecisionImpact {
  monthlySavingsSAR: number;
  marginDeltaPct: number;
  cashFreedSAR: number;
}

export interface Decision {
  id: string; // stable client-side key (vendor+type)
  type: DecisionType;
  title: string;
  vendor: string | null;
  action: string;
  expectedImpact: DecisionImpact;
  tradeoffs: string[];
  confidence: "high" | "medium" | "low";
  quickWin: boolean;
  rootSignals: string[];
  sourceWidgets: string[];
  baseline: Record<string, unknown>;
}

interface BuildOpts {
  weeksObserved: number;
  adminCostPerInvoice: number;
  targetPerWeek: number;
  quality?: QualityAssessment | null;
  locale?: "ar" | "en";
}

const tr = (ar: string, en: string, locale?: "ar" | "en") => (locale === "ar" ? ar : en);

export function buildDecisions(
  scores: VendorScore[],
  consolidation: ConsolidationResult,
  gaps: CreditGap[],
  cashflow: CashFlowBucket[],
  opts: BuildOpts,
): Decision[] {
  const out: Decision[] = [];
  const locale = opts.locale;
  const weeksPerMonth = 4.345;
  const lowQuality = opts.quality?.confidence === "low";

  // 1. Consolidation decisions — one per vendor with material savings.
  for (const r of consolidation.rows.slice(0, 8)) {
    if (r.savings <= 0) continue;
    const monthly = (r.savings / Math.max(1, consolidation.weeksObserved)) * weeksPerMonth;
    if (monthly < 50) continue;
    const score = scores.find((s) => s.vendor === r.vendor);
    const confidence: Decision["confidence"] = lowQuality
      ? "low"
      : score && score.invoiceCount >= 20 ? "high" : "medium";
    out.push({
      id: `cons:${r.vendor}`,
      type: "consolidation",
      title: tr(`توحيد الطلبات: ${r.vendor}`, `Consolidate orders: ${r.vendor}`, locale),
      vendor: r.vendor,
      action: tr(
        `قلّص من ${r.currentPerWeek} إلى ${r.suggestedPerWeek} فاتورة/أسبوع`,
        `Reduce from ${r.currentPerWeek} to ${r.suggestedPerWeek} invoices/week`,
        locale,
      ),
      expectedImpact: {
        monthlySavingsSAR: Math.round(monthly),
        marginDeltaPct: Math.round((monthly / Math.max(1, score?.totalSpend ?? 1)) * 1000) / 10,
        cashFreedSAR: 0,
      },
      tradeoffs: [
        tr("قد يقلل مرونة المخزون اليومي", "May reduce daily stock flexibility", locale),
        tr("يتطلب تنسيق جدول التسليم", "Requires delivery-schedule coordination", locale),
      ],
      confidence,
      quickWin: false,
      rootSignals: ["invoice-frequency", "admin-overhead"],
      sourceWidgets: ["vendor-audit", "consolidation-table", "what-if-simulator"],
      baseline: {
        currentPerWeek: r.currentPerWeek,
        suggestedPerWeek: r.suggestedPerWeek,
        currentAdminCost: r.currentAdminCost,
        adminCostPerInvoice: opts.adminCostPerInvoice,
        weeksObserved: consolidation.weeksObserved,
      },
    });
  }

  // 2. Payment-terms decisions — vendors forcing early payment.
  for (const g of gaps.filter((g) => g.flag === "early-forced").slice(0, 5)) {
    const score = scores.find((s) => s.vendor === g.vendor);
    const monthlySpend = score ? (score.totalSpend / Math.max(1, opts.weeksObserved)) * weeksPerMonth : 0;
    const cashFreed = Math.round((monthlySpend * Math.abs(g.avgGapDays)) / 30);
    out.push({
      id: `pay:${g.vendor}`,
      type: "payment-terms",
      title: tr(`تفاوض شروط الدفع: ${g.vendor}`, `Renegotiate payment terms: ${g.vendor}`, locale),
      vendor: g.vendor,
      action: tr(
        `اطلب صافي 30 يوم (الفجوة الحالية ${g.avgGapDays} يوم)`,
        `Request Net-30 terms (current gap ${g.avgGapDays} days)`,
        locale,
      ),
      expectedImpact: {
        monthlySavingsSAR: 0,
        marginDeltaPct: 0,
        cashFreedSAR: cashFreed,
      },
      tradeoffs: [
        tr("قد يطلب المورد ضماناً أو سعراً أعلى", "Vendor may demand guarantee or higher price", locale),
      ],
      confidence: lowQuality ? "low" : g.sampleCount >= 5 ? "high" : "medium",
      quickWin: cashFreed >= 1000,
      rootSignals: ["payment-delay"],
      sourceWidgets: ["credit-gap", "vendor-audit"],
      baseline: { avgGapDays: g.avgGapDays, sampleCount: g.sampleCount },
    });
  }

  // 3. Discount renegotiation — high spend, low discount.
  const lowDiscount = scores
    .filter((s) => s.totalSpend > 0 && s.avgDiscountPct < 2 && s.invoiceCount >= 5)
    .sort((a, b) => b.totalSpend - a.totalSpend)
    .slice(0, 3);
  for (const s of lowDiscount) {
    const monthlySpend = (s.totalSpend / Math.max(1, opts.weeksObserved)) * weeksPerMonth;
    const target = 3; // 3% discount goal
    const monthly = Math.round((monthlySpend * target) / 100);
    if (monthly < 100) continue;
    out.push({
      id: `disc:${s.vendor}`,
      type: "discount-renegotiation",
      title: tr(`تفاوض خصم: ${s.vendor}`, `Negotiate discount: ${s.vendor}`, locale),
      vendor: s.vendor,
      action: tr(
        `استهدف خصم ${target}% (الخصم الحالي ${s.avgDiscountPct}%)`,
        `Target ${target}% volume discount (current ${s.avgDiscountPct}%)`,
        locale,
      ),
      expectedImpact: {
        monthlySavingsSAR: monthly,
        marginDeltaPct: Math.round(target * 10) / 10,
        cashFreedSAR: 0,
      },
      tradeoffs: [
        tr("قد يستدعي التزاماً بحجم شراء أعلى", "May require committing to higher volume", locale),
      ],
      confidence: lowQuality ? "low" : "medium",
      quickWin: false,
      rootSignals: ["discount-inefficiency"],
      sourceWidgets: ["vendor-audit"],
      baseline: { avgDiscountPct: s.avgDiscountPct, totalSpend: s.totalSpend },
    });
  }

  // 4. Cashflow defense — flag weeks of high stress.
  const stressed = cashflow.filter((b) => b.stressLevel === "high");
  if (stressed.length > 0) {
    const totalAtRisk = stressed.reduce((s, b) => s + b.outflow, 0);
    out.push({
      id: `cash:defense`,
      type: "cashflow-defense",
      title: tr("دفاع التدفق النقدي", "Cash-flow defense plan", locale),
      vendor: null,
      action: tr(
        `أجّل المدفوعات غير الحرجة أو تفاوض على ${stressed.length} أسبوع/أسابيع ضغط`,
        `Delay non-critical payments or renegotiate across ${stressed.length} stress week(s)`,
        locale,
      ),
      expectedImpact: {
        monthlySavingsSAR: 0,
        marginDeltaPct: 0,
        cashFreedSAR: Math.round(totalAtRisk * 0.25), // assume 25% deferrable
      },
      tradeoffs: [
        tr("تأخير الدفع قد يضر العلاقة مع المورد", "Delaying payment may hurt vendor relationship", locale),
      ],
      confidence: "medium",
      quickWin: true,
      rootSignals: ["maturity-cluster"],
      sourceWidgets: ["cashflow-forecast"],
      baseline: { stressWeeks: stressed.map((s) => s.weekStart), totalAtRisk },
    });
  }

  // Mark quick-wins: top 3 by monthly savings with non-low confidence.
  const ranked = [...out]
    .filter((d) => d.confidence !== "low" && d.expectedImpact.monthlySavingsSAR > 0)
    .sort((a, b) => b.expectedImpact.monthlySavingsSAR - a.expectedImpact.monthlySavingsSAR)
    .slice(0, 3);
  for (const d of ranked) d.quickWin = true;

  return out;
}

export const TYPE_META: Record<DecisionType, { ar: string; en: string }> = {
  consolidation: { ar: "توحيد الموردين", en: "Consolidation" },
  "payment-terms": { ar: "شروط الدفع", en: "Payment Terms" },
  "discount-renegotiation": { ar: "تفاوض الخصم", en: "Discount" },
  "cashflow-defense": { ar: "دفاع نقدي", en: "Cashflow Defense" },
};
