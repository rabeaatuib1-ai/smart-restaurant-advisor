/**
 * Phase 9 · Wave 9.A (+ Hardening) — Multi-Dimensional Purchase Guard.
 *
 * Compares trailing purchases vs sales to detect over-/under-purchasing.
 * Hardening: optional per-SKU signals (shelf-life, waste rate, margin tier)
 * produce a per-SKU verdict map so the system never blocks high-margin,
 * fast-moving SKUs alongside slow, low-margin ones.
 */

export type PurchaseVerdict = "balanced" | "over_purchasing" | "under_purchasing" | "unknown";

export interface PurchaseGuardInput {
  purchases: number;
  sales: number;
  windowDays: number;
}

export interface PurchaseGuardResult {
  verdict: PurchaseVerdict;
  ratio: number;
  suppressStockIncrease: boolean;
  message_en: string;
  message_ar: string;
}

const OVER_PURCHASE_RATIO = 0.6;
const UNDER_PURCHASE_RATIO = 0.15;

export function evaluatePurchaseGuard({
  purchases, sales, windowDays,
}: PurchaseGuardInput): PurchaseGuardResult {
  if (!Number.isFinite(purchases) || !Number.isFinite(sales) || sales <= 0 || purchases < 0) {
    return {
      verdict: "unknown",
      ratio: 0,
      suppressStockIncrease: false,
      message_en: "Insufficient sales/purchase history to evaluate.",
      message_ar: "بيانات المبيعات والمشتريات غير كافية للتقييم.",
    };
  }

  const ratio = purchases / sales;
  const pct = Math.round(ratio * 100);

  if (ratio >= OVER_PURCHASE_RATIO) {
    return {
      verdict: "over_purchasing",
      ratio,
      suppressStockIncrease: true,
      message_en: `Purchases are ${pct}% of sales over ${windowDays}d — over-buying detected.`,
      message_ar: `المشتريات ${pct}% من المبيعات خلال ${windowDays} يوم — تم رصد شراء زائد.`,
    };
  }

  if (ratio <= UNDER_PURCHASE_RATIO) {
    return {
      verdict: "under_purchasing",
      ratio,
      suppressStockIncrease: false,
      message_en: `Purchases only ${pct}% of sales — stock-out risk.`,
      message_ar: `المشتريات ${pct}% فقط من المبيعات — خطر نفاد المخزون.`,
    };
  }

  return {
    verdict: "balanced",
    ratio,
    suppressStockIncrease: false,
    message_en: `Purchases at ${pct}% of sales — within balanced range.`,
    message_ar: `المشتريات ${pct}% من المبيعات — ضمن النطاق المتوازن.`,
  };
}

/* ─────────── Multi-dimensional per-SKU guard ─────────── */

export type MarginTier = "high" | "mid" | "low";

export interface SkuSignal {
  sku: string;
  purchases: number;
  sales: number;
  /** Days of shelf life remaining (lower = more perishable). */
  shelfLifeDays?: number;
  /** Waste rate 0..1 (waste cost / cogs for this SKU). */
  wasteRate?: number;
  marginTier?: MarginTier;
}

export interface SkuVerdict {
  sku: string;
  verdict: PurchaseVerdict;
  suppressStockIncrease: boolean;
  reason_en: string;
  reason_ar: string;
}

export function evaluatePurchaseGuardBySku(signals: SkuSignal[]): SkuVerdict[] {
  return signals.map((s) => {
    const base = evaluatePurchaseGuard({
      purchases: s.purchases, sales: s.sales, windowDays: 30,
    });

    // Multi-dimensional adjustments.
    let suppress = base.suppressStockIncrease;
    let reason_en = base.message_en;
    let reason_ar = base.message_ar;

    const fastMover = s.sales > 0 && s.purchases / Math.max(1, s.sales) < 0.8;
    const highWaste = (s.wasteRate ?? 0) > 0.1;
    const perishable = (s.shelfLifeDays ?? Infinity) <= 7;
    const lowMargin = s.marginTier === "low";
    const highMargin = s.marginTier === "high";

    if (base.verdict === "over_purchasing" && highMargin && fastMover) {
      suppress = false;
      reason_en = `${s.sku}: high-margin & fast-moving — not suppressed despite high ratio.`;
      reason_ar = `${s.sku}: هامش عالٍ ومبيعات سريعة — لا يتم الإيقاف رغم النسبة.`;
    }
    if (lowMargin && (perishable || highWaste)) {
      suppress = true;
      reason_en = `${s.sku}: low-margin + ${perishable ? "perishable" : "high waste"} — hard suppress.`;
      reason_ar = `${s.sku}: هامش منخفض + ${perishable ? "قابل للتلف" : "هدر عالٍ"} — إيقاف فوري.`;
    }

    return {
      sku: s.sku,
      verdict: base.verdict,
      suppressStockIncrease: suppress,
      reason_en, reason_ar,
    };
  });
}
