/**
 * Dataset quality assessment — flags missing fields, unrealistic discounts,
 * duplicates, and emits an overall confidence band.
 */

export interface QualityFlags {
  missingPaymentDates: number;
  missingDueDates: number;
  unrealisticDiscounts: number;
  missingVendor: number;
  duplicateInvoices: number;
}

export interface QualityAssessment {
  score: number; // 0..100
  confidence: "high" | "medium" | "low";
  flags: QualityFlags;
  totalRows: number;
  notes: string[];
}

interface QualityRow {
  vendor?: string | null;
  dueDate?: string | null;
  paymentDate?: string | null;
  discount?: number | null;
  procurement?: number | null;
  cost?: number | null;
  revenue?: number | null;
  date?: string | null;
}

export function assessDataset(rows: QualityRow[]): QualityAssessment {
  const total = rows.length;
  const flags: QualityFlags = {
    missingPaymentDates: 0,
    missingDueDates: 0,
    unrealisticDiscounts: 0,
    missingVendor: 0,
    duplicateInvoices: 0,
  };
  if (total === 0) {
    return {
      score: 0,
      confidence: "low",
      flags,
      totalRows: 0,
      notes: ["empty-dataset"],
    };
  }

  const seen = new Set<string>();
  for (const r of rows) {
    if (!r.vendor) flags.missingVendor++;
    if (!r.dueDate) flags.missingDueDates++;
    if (!r.paymentDate) flags.missingPaymentDates++;
    const gross = (r.procurement ?? r.cost ?? r.revenue ?? 0) + (r.discount ?? 0);
    if (r.discount && gross > 0 && r.discount / gross > 0.4) flags.unrealisticDiscounts++;
    const key = `${r.vendor ?? ""}|${r.date ?? ""}|${r.procurement ?? r.cost ?? r.revenue ?? 0}`;
    if (seen.has(key) && r.vendor) flags.duplicateInvoices++;
    seen.add(key);
  }

  // Score: each major flag deducts proportional to its share.
  const deductions = [
    (flags.missingVendor / total) * 30,
    (flags.missingDueDates / total) * 20,
    (flags.missingPaymentDates / total) * 15,
    (flags.unrealisticDiscounts / total) * 15,
    (flags.duplicateInvoices / total) * 20,
  ].reduce((s, x) => s + x, 0);
  const score = Math.max(0, Math.min(100, Math.round(100 - deductions)));
  const confidence: QualityAssessment["confidence"] =
    score >= 80 ? "high" : score >= 55 ? "medium" : "low";

  const notes: string[] = [];
  if (flags.missingVendor / total > 0.3) notes.push("vendor-coverage-low");
  if (flags.missingDueDates / total > 0.5) notes.push("credit-terms-unknown");
  if (flags.unrealisticDiscounts > 0) notes.push("discount-outliers");
  if (flags.duplicateInvoices > 0) notes.push("possible-duplicates");

  return { score, confidence, flags, totalRows: total, notes };
}
