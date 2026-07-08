/**
 * Vendor Analytics Engine — pure, client-side.
 * Consumes parsed dataset rows (NormalizedRow shape from parse-file.ts) and
 * produces vendor performance scores + consolidation simulation.
 */

export interface VendorRow {
  date?: string | null;
  vendor?: string | null;
  revenue?: number | null;
  cost?: number | null;
  procurement?: number | null;
  discount?: number | null;
  dueDate?: string | null;
  paymentDate?: string | null;
}

export type VendorSegment = "top-offender" | "strategic-partner" | "routine" | "low-impact";

export interface RiskBreakdown {
  paymentDelay: number;        // 0..100 contribution
  discountInefficiency: number;
  invoiceFrequency: number;
  spendConcentration: number;
}

export interface VendorScore {
  vendor: string;
  invoiceCount: number;
  invoicesPerWeek: number;
  totalSpend: number;
  avgInvoiceValue: number;
  avgDiscountPct: number; // 0..100
  avgPaymentGapDays: number | null; // paid − due, negative = forced early
  riskScore: number; // 0..100 (higher = worse)
  riskBreakdown: RiskBreakdown;
  suggestedPerWeek: number; // per-vendor optimal frequency
  segment: VendorSegment;
}

export interface ConsolidationRow {
  vendor: string;
  currentPerWeek: number;
  suggestedPerWeek: number;
  currentAdminCost: number;
  projectedAdminCost: number;
  savings: number;
  savingsPct: number;
}

export interface ConsolidationResult {
  rows: ConsolidationRow[];
  totals: {
    invoiceCount: number;
    projectedInvoiceCount: number;
    currentAdminCost: number;
    projectedAdminCost: number;
    savings: number;
    savingsPct: number;
    cogsImpactPct: number;
  };
  weeksObserved: number;
  adminCostPerInvoice: number;
  targetPerWeek: number;
}

function isProcurementRow(r: VendorRow): boolean {
  return Boolean(r.vendor && String(r.vendor).trim().length > 0);
}

function weeksBetween(from: Date, to: Date): number {
  const ms = to.getTime() - from.getTime();
  return Math.max(1, ms / (7 * 24 * 60 * 60 * 1000));
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * sorted.length)));
  return sorted[idx];
}

export function scoreVendors(rawRows: VendorRow[]): {
  scores: VendorScore[];
  weeksObserved: number;
  dateRange: { from: string | null; to: string | null };
} {
  const rows = rawRows.filter(isProcurementRow);
  if (rows.length === 0) {
    return { scores: [], weeksObserved: 0, dateRange: { from: null, to: null } };
  }

  const dates = rows
    .map((r) => (r.date ? new Date(r.date) : null))
    .filter((d): d is Date => d !== null && !isNaN(d.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());
  const from = dates[0] ?? new Date();
  const to = dates[dates.length - 1] ?? from;
  const weeks = weeksBetween(from, to);

  const buckets = new Map<string, {
    invoices: number;
    spend: number;
    grossForDiscount: number;
    discount: number;
    gaps: number[];
  }>();

  for (const r of rows) {
    const v = String(r.vendor).trim();
    if (!v) continue;
    const cur = buckets.get(v) ?? { invoices: 0, spend: 0, grossForDiscount: 0, discount: 0, gaps: [] };
    cur.invoices += 1;
    const spend = r.procurement ?? r.cost ?? r.revenue ?? 0;
    cur.spend += spend;
    const disc = r.discount ?? 0;
    cur.discount += disc;
    cur.grossForDiscount += spend + disc;
    if (r.dueDate && r.paymentDate) {
      const due = new Date(r.dueDate);
      const paid = new Date(r.paymentDate);
      if (!isNaN(due.getTime()) && !isNaN(paid.getTime())) {
        cur.gaps.push(Math.round((paid.getTime() - due.getTime()) / (24 * 60 * 60 * 1000)));
      }
    }
    buckets.set(v, cur);
  }

  const totalSpendAll = Array.from(buckets.values()).reduce((s, b) => s + b.spend, 0);

  const intermediate = Array.from(buckets.entries()).map(([vendor, b]) => {
    const invoicesPerWeek = b.invoices / weeks;
    const avgDiscountPct = b.grossForDiscount > 0 ? (b.discount / b.grossForDiscount) * 100 : 0;
    const avgInvoiceValue = b.invoices > 0 ? b.spend / b.invoices : 0;
    const avgPaymentGapDays = b.gaps.length > 0 ? b.gaps.reduce((s, x) => s + x, 0) / b.gaps.length : null;
    return {
      vendor,
      invoiceCount: b.invoices,
      invoicesPerWeek: round(invoicesPerWeek, 2),
      totalSpend: round(b.spend, 2),
      avgInvoiceValue: round(avgInvoiceValue, 2),
      avgDiscountPct: round(avgDiscountPct, 2),
      avgPaymentGapDays: avgPaymentGapDays === null ? null : Math.round(avgPaymentGapDays * 10) / 10,
      spendShare: totalSpendAll > 0 ? b.spend / totalSpendAll : 0,
    };
  });

  const freqSorted = intermediate.map((x) => x.invoicesPerWeek).sort((a, b) => a - b);
  const discSorted = intermediate.map((x) => x.avgDiscountPct).sort((a, b) => a - b);
  const p25Freq = percentile(freqSorted, 25);
  const p75Freq = percentile(freqSorted, 75);
  const p25Disc = percentile(discSorted, 25);
  const p75Disc = percentile(discSorted, 75);
  const maxFreq = freqSorted[freqSorted.length - 1] || 1;
  const maxDisc = Math.max(1, discSorted[discSorted.length - 1] || 1);

  const scores: VendorScore[] = intermediate.map((x) => {
    // Explainable risk breakdown (each 0..100; weights sum to 1).
    const invoiceFrequency = clamp01(x.invoicesPerWeek / maxFreq) * 100;
    const discountInefficiency = (1 - clamp01(x.avgDiscountPct / maxDisc)) * 100;
    const paymentDelay = x.avgPaymentGapDays === null
      ? 30 // unknown → mid penalty
      : x.avgPaymentGapDays < -3
        ? Math.min(100, Math.abs(x.avgPaymentGapDays) * 8)
        : x.avgPaymentGapDays > 7
          ? Math.min(100, x.avgPaymentGapDays * 3)
          : 0;
    const spendConcentration = clamp01(x.spendShare * 3) * 100; // >33% share → 100
    const riskScore = Math.round(
      invoiceFrequency * 0.4 +
      discountInefficiency * 0.25 +
      paymentDelay * 0.25 +
      spendConcentration * 0.1,
    );
    let segment: VendorSegment = "routine";
    if (x.invoicesPerWeek >= p75Freq && x.avgDiscountPct <= p25Disc) segment = "top-offender";
    else if (x.invoicesPerWeek <= p25Freq && x.avgDiscountPct >= p75Disc) segment = "strategic-partner";
    else if (x.invoicesPerWeek <= p25Freq && x.avgDiscountPct <= p25Disc) segment = "low-impact";

    const suggestedPerWeek = suggestOptimalFrequency({
      invoicesPerWeek: x.invoicesPerWeek,
      avgDiscountPct: x.avgDiscountPct,
      spendShare: x.spendShare,
    });

    return {
      vendor: x.vendor,
      invoiceCount: x.invoiceCount,
      invoicesPerWeek: x.invoicesPerWeek,
      totalSpend: x.totalSpend,
      avgInvoiceValue: x.avgInvoiceValue,
      avgDiscountPct: x.avgDiscountPct,
      avgPaymentGapDays: x.avgPaymentGapDays,
      riskScore: Math.max(0, Math.min(100, riskScore)),
      riskBreakdown: {
        paymentDelay: Math.round(paymentDelay),
        discountInefficiency: Math.round(discountInefficiency),
        invoiceFrequency: Math.round(invoiceFrequency),
        spendConcentration: Math.round(spendConcentration),
      },
      suggestedPerWeek,
      segment,
    };
  });

  scores.sort((a, b) => b.riskScore - a.riskScore);

  return {
    scores,
    weeksObserved: round(weeks, 1),
    dateRange: {
      from: dates[0]?.toISOString().slice(0, 10) ?? null,
      to: dates[dates.length - 1]?.toISOString().slice(0, 10) ?? null,
    },
  };
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

/**
 * Per-vendor optimal consolidation frequency.
 * High-discount or high-share vendors keep more frequent orders (relationship value);
 * low-discount + low-share vendors get aggressively consolidated.
 */
export function suggestOptimalFrequency(opts: {
  invoicesPerWeek: number;
  avgDiscountPct: number;
  spendShare: number;
}): number {
  const { invoicesPerWeek, avgDiscountPct, spendShare } = opts;
  if (invoicesPerWeek <= 1) return round(invoicesPerWeek, 2);
  let target = 2;
  if (avgDiscountPct >= 5 || spendShare >= 0.2) target = 3;
  if (avgDiscountPct >= 10 || spendShare >= 0.35) target = 4;
  return Math.min(round(invoicesPerWeek, 2), target);
}

export function simulateConsolidation(
  rawRows: VendorRow[],
  opts: { targetPerWeek?: number; adminCostPerInvoice?: number } = {},
): ConsolidationResult {
  const targetPerWeek = opts.targetPerWeek ?? 2;
  const adminCostPerInvoice = opts.adminCostPerInvoice ?? 15;
  const { scores, weeksObserved } = scoreVendors(rawRows);

  const rows: ConsolidationRow[] = scores.map((s) => {
    const suggestedInvoices = Math.ceil(weeksObserved * targetPerWeek);
    const currentAdmin = s.invoiceCount * adminCostPerInvoice;
    const projectedInvoices = Math.min(s.invoiceCount, suggestedInvoices);
    const projectedAdmin = projectedInvoices * adminCostPerInvoice;
    const savings = Math.max(0, currentAdmin - projectedAdmin);
    return {
      vendor: s.vendor,
      currentPerWeek: s.invoicesPerWeek,
      suggestedPerWeek: round(projectedInvoices / Math.max(1, weeksObserved), 2),
      currentAdminCost: round(currentAdmin, 2),
      projectedAdminCost: round(projectedAdmin, 2),
      savings: round(savings, 2),
      savingsPct: currentAdmin > 0 ? round((savings / currentAdmin) * 100, 1) : 0,
    };
  });

  const invoiceCount = scores.reduce((s, x) => s + x.invoiceCount, 0);
  const projectedInvoiceCount = rows.reduce((s, r) => s + Math.round(r.projectedAdminCost / adminCostPerInvoice), 0);
  const currentAdminCost = rows.reduce((s, r) => s + r.currentAdminCost, 0);
  const projectedAdminCost = rows.reduce((s, r) => s + r.projectedAdminCost, 0);
  const savings = currentAdminCost - projectedAdminCost;
  const totalSpend = scores.reduce((s, x) => s + x.totalSpend, 0);
  const cogsImpactPct = totalSpend > 0 ? (savings / totalSpend) * 100 : 0;

  rows.sort((a, b) => b.savings - a.savings);

  return {
    rows,
    totals: {
      invoiceCount,
      projectedInvoiceCount,
      currentAdminCost: round(currentAdminCost, 2),
      projectedAdminCost: round(projectedAdminCost, 2),
      savings: round(savings, 2),
      savingsPct: currentAdminCost > 0 ? round((savings / currentAdminCost) * 100, 1) : 0,
      cogsImpactPct: round(cogsImpactPct, 2),
    },
    weeksObserved,
    adminCostPerInvoice,
    targetPerWeek,
  };
}

function round(n: number, dp = 2): number {
  const f = Math.pow(10, dp);
  return Math.round(n * f) / f;
}

export const SEGMENT_META: Record<VendorSegment, { ar: string; en: string; tone: string }> = {
  "top-offender": { ar: "متضخّم: تكرار عالٍ وخصم منخفض", en: "Top Offender", tone: "destructive" },
  "strategic-partner": { ar: "شريك استراتيجي", en: "Strategic Partner", tone: "success" },
  "routine": { ar: "روتيني", en: "Routine", tone: "muted" },
  "low-impact": { ar: "أثر محدود", en: "Low Impact", tone: "muted" },
};
