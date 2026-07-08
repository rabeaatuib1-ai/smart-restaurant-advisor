/**
 * Required Data Gate — evaluates dataset coverage and decides whether
 * profitability metrics can be trusted.
 */
import type { DatasetRecord } from "./dataset-aggregator";

export type DataRequirement =
  | "sales"
  | "cogs_linkage"
  | "purchases"
  | "vat_fields"
  | "expenses"
  | "financial_statements";

export interface CompletenessResult {
  coverage: number; // 0-100
  missing: DataRequirement[];
  present: DataRequirement[];
  blocksProfitability: boolean;
  details: Record<DataRequirement, { present: boolean; reason: string }>;
}

const REQ_LABELS: Record<DataRequirement, { en: string; ar: string; weight: number }> = {
  sales:                { en: "Sales / Revenue",            ar: "المبيعات / الإيرادات", weight: 25 },
  cogs_linkage:         { en: "Cost per item / COGS",       ar: "تكلفة الصنف / تكلفة المبيعات", weight: 25 },
  purchases:            { en: "Purchase invoices",          ar: "فواتير المشتريات", weight: 15 },
  expenses:             { en: "Operating expenses",         ar: "المصروفات التشغيلية", weight: 15 },
  financial_statements: { en: "Trial balance / Financials", ar: "ميزان المراجعة / القوائم المالية", weight: 10 },
  vat_fields:           { en: "VAT / tax breakdown",        ar: "حقول ضريبة القيمة المضافة", weight: 10 },
};

export function reqLabel(r: DataRequirement, locale: "en" | "ar" = "en") {
  return REQ_LABELS[r][locale];
}

interface DatasetLike {
  summary?: {
    fnb?: { totalRevenue?: number; totalCost?: number; totalProcurement?: number; mappedColumns?: Record<string, string | null> };
    tags?: { data_type?: string };
    numericTotals?: Record<string, number>;
  } | null;
}

export function evaluateCompleteness(datasets: (DatasetLike | DatasetRecord)[]): CompletenessResult {
  let hasRevenue = false;
  let hasCost = false;
  let hasProcurement = false;
  let hasVat = false;
  let hasExpenses = false;
  let hasFinancials = false;

  for (const d of datasets) {
    const fnb = d.summary?.fnb as { totalRevenue?: number; totalCost?: number; totalProcurement?: number; mappedColumns?: Record<string, string | null> } | undefined;
    if ((fnb?.totalRevenue ?? 0) > 0) hasRevenue = true;
    if ((fnb?.totalCost ?? 0) > 0) hasCost = true;
    if ((fnb?.totalProcurement ?? 0) > 0) hasProcurement = true;

    const dt = (d.summary?.tags?.data_type ?? "").toLowerCase();
    if (dt === "expenses" || dt === "expense" || dt === "opex") hasExpenses = true;
    if (dt === "trial_balance" || dt === "balance_sheet" || dt === "financials" || dt === "income_statement") hasFinancials = true;

    const totals = (d.summary as { numericTotals?: Record<string, number> } | undefined)?.numericTotals ?? {};
    for (const key of Object.keys(totals)) {
      const k = key.toLowerCase();
      if (k.includes("vat") || k.includes("tax") || k.includes("ضريب")) hasVat = true;
      if (k.includes("expense") || k.includes("opex") || k.includes("مصروف")) hasExpenses = true;
    }
  }

  const cogsLinked = hasCost && hasProcurement;

  const details: CompletenessResult["details"] = {
    sales:                { present: hasRevenue,     reason: hasRevenue     ? "Revenue totals detected"             : "No revenue/sales rows uploaded" },
    cogs_linkage:         { present: cogsLinked,     reason: cogsLinked     ? "Cost rows linked to purchases"       : "Upload item cost OR map purchases to consumed inventory" },
    purchases:            { present: hasProcurement, reason: hasProcurement ? "Purchase invoices detected"          : "No procurement / purchase invoices uploaded" },
    expenses:             { present: hasExpenses,    reason: hasExpenses    ? "Operating expenses detected"         : "No operating expenses uploaded" },
    financial_statements: { present: hasFinancials,  reason: hasFinancials  ? "Trial balance / financials detected" : "No trial balance or financial statements uploaded" },
    vat_fields:           { present: hasVat,         reason: hasVat         ? "Tax / VAT fields detected"           : "Upload invoices with VAT breakdown" },
  };

  const missing = (Object.keys(details) as DataRequirement[]).filter((k) => !details[k].present);
  const present = (Object.keys(details) as DataRequirement[]).filter((k) => details[k].present);

  const coverage = present.reduce((s, k) => s + REQ_LABELS[k].weight, 0);

  // Block profitability when either sales OR cogs linkage missing
  const blocksProfitability = !details.sales.present || !details.cogs_linkage.present;

  return { coverage, missing, present, blocksProfitability, details };
}
