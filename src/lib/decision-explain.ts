/**
 * Explainability layer — converts a decision's baseline + rootSignals into a
 * human-readable "why this recommendation exists" object.
 * Every trigger references the exact metric so the user can trace
 * recommendation → data point.
 */
import type { Decision } from "./decision-engine";
import type { EnrichedDecision } from "./decision-enrichment";

export interface ExplanationTrigger {
  label: string;
  value: string;
  source: string;
}

export interface DecisionExplanation {
  summary: string;
  triggers: ExplanationTrigger[];
  logic: string;
  drivers: string[];
}

const tr = (ar: string, en: string, locale?: "ar" | "en") => (locale === "ar" ? ar : en);

export function explainDecision(
  d: Decision | EnrichedDecision,
  locale: "ar" | "en" = "en",
): DecisionExplanation {
  const b = d.baseline as Record<string, unknown>;
  const triggers: ExplanationTrigger[] = [];
  const drivers: string[] = [];
  let summary = "";
  let logic = "";

  if (d.type === "consolidation") {
    const cur = Number(b.currentPerWeek ?? 0);
    const sug = Number(b.suggestedPerWeek ?? 0);
    const admin = Number(b.adminCostPerInvoice ?? 0);
    const weeks = Number(b.weeksObserved ?? 1);
    triggers.push({
      label: tr("معدّل الفواتير", "Invoice frequency", locale),
      value: `${cur} → ${sug} /${tr("أسبوع", "week", locale)}`,
      source: tr("جدول التوحيد", "vendor consolidation table", locale),
    });
    triggers.push({
      label: tr("تكلفة إدارية لكل فاتورة", "Admin cost per invoice", locale),
      value: `${admin} SAR`,
      source: tr("افتراضات النظام", "system assumption", locale),
    });
    summary = tr(
      `هذا المورد يصدر ${cur} فاتورة/أسبوع — أعلى بـ ${Math.max(0, cur - sug)} من الهدف.`,
      `Vendor invoices ${cur}/week — ${Math.max(0, cur - sug)} above target of ${sug}.`,
      locale,
    );
    logic = tr(
      `(${cur} − ${sug}) × ${admin} SAR × ${weeks} أسبوع → وفر إداري شهري متوقع.`,
      `(${cur} − ${sug}) × ${admin} SAR × ${weeks} weeks → projected monthly admin savings.`,
      locale,
    );
    drivers.push(tr("تكرار الفواتير", "invoice frequency", locale));
    drivers.push(tr("التكلفة الإدارية", "admin overhead", locale));
  } else if (d.type === "payment-terms") {
    const gap = Number(b.avgGapDays ?? 0);
    const n = Number(b.sampleCount ?? 0);
    triggers.push({
      label: tr("متوسط فجوة الدفع", "Avg payment gap", locale),
      value: `${gap} ${tr("يوم", "days", locale)}`,
      source: tr("سجل الدفع للمورد", "vendor payment history", locale),
    });
    triggers.push({
      label: tr("حجم العينة", "Sample size", locale),
      value: `${n} ${tr("فاتورة", "invoices", locale)}`,
      source: tr("سجل الفواتير", "invoice ledger", locale),
    });
    summary = tr(
      `الدفع يتم قبل الاستحقاق بمتوسط ${Math.abs(gap)} يوم.`,
      `Payments run ${Math.abs(gap)} days before due date on average.`,
      locale,
    );
    logic = tr(
      `الإنفاق الشهري × ${Math.abs(gap)} / 30 → نقد مُحرَّر متوقع بانتقال صافي-30.`,
      `Monthly spend × ${Math.abs(gap)} / 30 → cash freed by moving to Net-30.`,
      locale,
    );
    drivers.push(tr("تأخير الدفع", "payment timing", locale));
  } else if (d.type === "discount-renegotiation") {
    const disc = Number(b.avgDiscountPct ?? 0);
    const spend = Number(b.totalSpend ?? 0);
    triggers.push({
      label: tr("الخصم الحالي", "Current discount", locale),
      value: `${disc}%`,
      source: tr("ملف المورد", "vendor profile", locale),
    });
    triggers.push({
      label: tr("إجمالي الإنفاق", "Total spend", locale),
      value: `${Math.round(spend).toLocaleString()} SAR`,
      source: tr("سجل المشتريات", "procurement ledger", locale),
    });
    summary = tr(
      `إنفاق مرتفع (${Math.round(spend).toLocaleString()} SAR) مقابل خصم منخفض (${disc}%).`,
      `High spend (${Math.round(spend).toLocaleString()} SAR) vs low discount (${disc}%).`,
      locale,
    );
    logic = tr(
      `الإنفاق الشهري × (3% − ${disc}%) → وفر شهري متوقع.`,
      `Monthly spend × (3% − ${disc}%) → projected monthly savings.`,
      locale,
    );
    drivers.push(tr("كفاءة الخصم", "discount efficiency", locale));
    drivers.push(tr("قوة التفاوض", "spend leverage", locale));
  } else if (d.type === "cashflow-defense") {
    const weeks = (b.stressWeeks as string[]) ?? [];
    const risk = Number(b.totalAtRisk ?? 0);
    triggers.push({
      label: tr("أسابيع تحت ضغط", "Stress weeks", locale),
      value: `${weeks.length}`,
      source: tr("توقع التدفق النقدي", "cashflow forecast", locale),
    });
    triggers.push({
      label: tr("التدفق الخارج في الخطر", "Outflow at risk", locale),
      value: `${Math.round(risk).toLocaleString()} SAR`,
      source: tr("توقع التدفق النقدي 90 يوم", "90-day cashflow forecast", locale),
    });
    summary = tr(
      `${weeks.length} أسبوع/أسابيع ضغط نقدي قادمة بقيمة ${Math.round(risk).toLocaleString()} SAR.`,
      `${weeks.length} upcoming stress week(s) totaling ${Math.round(risk).toLocaleString()} SAR.`,
      locale,
    );
    logic = tr(
      `إجمالي التدفق الخارج × 25% (نسبة قابلة للتأجيل) → نقد محرَّر متوقع.`,
      `Total outflow × 25% (deferrable share) → projected cash freed.`,
      locale,
    );
    drivers.push(tr("تجمّع الاستحقاق", "maturity clustering", locale));
  }

  if (d.rootSignals.length > 0) drivers.push(...d.rootSignals);

  return {
    summary,
    triggers,
    logic,
    drivers: Array.from(new Set(drivers)),
  };
}
