/**
 * Wave 10 · Phase B — Revenue Unlock System.
 *
 * Reframes "missing data" as "revenue activation". Each missing dataset is
 * converted into a quantified unlock entry: SAR/month at risk, margin-points
 * recoverable, and effort to close.
 *
 * Outputs feed the cost-activation panel, unlock-mission cards, and the
 * action-coupled Enforcement Gate.
 */

import type { CostCoverageReport } from "./cost-coverage";
import type { LockedAnalyticStatus } from "./locked-analytics";
import type { PurchaseVerdict } from "./purchase-guard";

export type RevenueUnlockKey =
  | "cogs"
  | "purchases"
  | "financial_statements"
  | "menu_items"
  | "vat_fields";

export interface RevenueUnlock {
  key: RevenueUnlockKey;
  label_en: string;
  label_ar: string;
  /** Estimated weekly SAR impact unlocked when this is supplied. */
  weeklyImpactSAR: number;
  /** Margin points recoverable (e.g. 2.5 = +2.5pp). */
  marginPts: number;
  /** Effort in minutes for an avg-prepared operator. */
  effortMin: number;
  /** Deep-link to the unlock surface. */
  href: string;
  /** Trust-score points the user gets back after this unlock. */
  trustGain: number;
}

export interface RevenueUnlockInputs {
  weeklyRevenueSAR: number;
  coverage?: Pick<CostCoverageReport, "coveragePct">;
  locked?: LockedAnalyticStatus[];
  purchaseVerdict?: PurchaseVerdict;
}

/** Round to nearest 100 SAR — projections, not booked numbers. */
const r100 = (n: number) => Math.max(0, Math.round(n / 100) * 100);

export function deriveRevenueUnlocks(inp: RevenueUnlockInputs): RevenueUnlock[] {
  const wk = Math.max(inp.weeklyRevenueSAR, 0);
  const out: RevenueUnlock[] = [];

  // COGS — pricing/margin gate.
  const coveragePct = inp.coverage?.coveragePct ?? 0;
  if (coveragePct < 70) {
    const gap = (70 - coveragePct) / 70; // 0..1
    out.push({
      key: "cogs",
      label_en: "Item-level COGS",
      label_ar: "تكلفة الأصناف",
      weeklyImpactSAR: r100(wk * 0.05 * gap),  // ~5% of weekly revenue at full gap
      marginPts: +(4 * gap).toFixed(1),
      effortMin: 15,
      href: "/ingest",
      trustGain: Math.round(12 * gap),
    });
  }

  // Purchases — supplier intelligence + waste detection.
  const lockedSupplier = inp.locked?.find((s) => s.analytic.id === "supplier_benchmarking" && !s.unlocked);
  if (lockedSupplier || inp.purchaseVerdict === "over_purchasing") {
    out.push({
      key: "purchases",
      label_en: "Supplier purchase invoices",
      label_ar: "فواتير المشتريات",
      weeklyImpactSAR: r100(wk * 0.025),
      marginPts: 2,
      effortMin: 10,
      href: "/ingest",
      trustGain: 10,
    });
  }

  // Financial statements — solvency/cashflow.
  const lockedFin = inp.locked?.find((s) => s.analytic.id === "liquidity_debt" && !s.unlocked);
  if (lockedFin) {
    out.push({
      key: "financial_statements",
      label_en: "Closing financial statements",
      label_ar: "القوائم المالية الختامية",
      weeklyImpactSAR: r100(wk * 0.03),
      marginPts: 1.5,
      effortMin: 20,
      href: "/ingest",
      trustGain: 8,
    });
  }

  // Menu / recipes — engineering matrix.
  const lockedMenu = inp.locked?.find((s) => s.analytic.id === "menu_profitability" && !s.unlocked);
  if (lockedMenu) {
    out.push({
      key: "menu_items",
      label_en: "Recipes & item links",
      label_ar: "وصفات وربط الأصناف",
      weeklyImpactSAR: r100(wk * 0.03),
      marginPts: 2.5,
      effortMin: 25,
      href: "/ingest",
      trustGain: 8,
    });
  }

  // VAT/anomaly — compliance & leakage.
  const lockedVat = inp.locked?.find((s) => s.analytic.id === "anomaly_detection" && !s.unlocked);
  if (lockedVat) {
    out.push({
      key: "vat_fields",
      label_en: "VAT / tax fields",
      label_ar: "حقول ضريبة القيمة المضافة",
      weeklyImpactSAR: r100(wk * 0.015),
      marginPts: 1,
      effortMin: 10,
      href: "/ingest",
      trustGain: 5,
    });
  }

  return out.sort((a, b) => b.weeklyImpactSAR - a.weeklyImpactSAR);
}

/** Convenience formatter — "SAR ~3,200/wk · +2.5pp margin · ~15m". */
export function formatUnlockImpact(u: RevenueUnlock, ar: boolean): string {
  const sar = ar
    ? `~${u.weeklyImpactSAR.toLocaleString("ar-SA")} ر.س/أسبوع`
    : `~SAR ${u.weeklyImpactSAR.toLocaleString("en-US")}/wk`;
  const margin = ar ? `+${u.marginPts} نقطة هامش` : `+${u.marginPts}pp margin`;
  const effort = ar ? `~${u.effortMin} د` : `~${u.effortMin}m`;
  return `${sar} · ${margin} · ${effort}`;
}

/** Total unlockable picture for headline copy. */
export function summarizeUnlocks(unlocks: RevenueUnlock[]): {
  totalWeeklySAR: number;
  totalMarginPts: number;
  totalEffortMin: number;
  totalTrustGain: number;
} {
  return unlocks.reduce(
    (acc, u) => ({
      totalWeeklySAR: acc.totalWeeklySAR + u.weeklyImpactSAR,
      totalMarginPts: +(acc.totalMarginPts + u.marginPts).toFixed(1),
      totalEffortMin: acc.totalEffortMin + u.effortMin,
      totalTrustGain: acc.totalTrustGain + u.trustGain,
    }),
    { totalWeeklySAR: 0, totalMarginPts: 0, totalEffortMin: 0, totalTrustGain: 0 },
  );
}

/* ------------------------------------------------------------------ */
/* Wave 13 · Sprint 2 — Data Activation as Decision Contracts          */
/* ------------------------------------------------------------------ */

export interface UnlockContractDraft {
  decisionType: "data_activation";
  unlockKey: RevenueUnlockKey;
  title_en: string;
  title_ar: string;
  expectedWeeklySar: number;
  expectedMonthlySar: number;
  deadline: string;             // ISO — derived from effort + 24h SLA
  trustGain: number;
  href: string;
}

/** Convert a RevenueUnlock into a draft contract the UI can present. */
export function unlockToContractDraft(u: RevenueUnlock): UnlockContractDraft {
  const now = new Date();
  // Deadline = max(effort × 4, 24h) → urgency-shaped SLA.
  const slaMs = Math.max(u.effortMin * 4 * 60_000, 24 * 60 * 60_000);
  const deadline = new Date(now.getTime() + slaMs).toISOString();
  return {
    decisionType: "data_activation",
    unlockKey: u.key,
    title_en: `Activate: ${u.label_en}`,
    title_ar: `فعّل: ${u.label_ar}`,
    expectedWeeklySar: u.weeklyImpactSAR,
    expectedMonthlySar: Math.round(u.weeklyImpactSAR * 4.3),
    deadline,
    trustGain: u.trustGain,
    href: u.href,
  };
}

