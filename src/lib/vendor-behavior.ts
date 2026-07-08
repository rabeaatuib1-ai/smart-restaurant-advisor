/**
 * Predictive vendor-behavior classifier.
 * Reads aggregated `behavior_delta` snapshots from applied decisions and tags
 * each vendor as Flexible / Sensitive / High-Risk based on its reaction.
 */

export type VendorBehavior = "flexible" | "sensitive" | "high-risk" | "unknown";

export interface BehaviorDelta {
  invoicesPerWeekDelta?: number;     // negative = reduced (good for consolidation)
  avgOrderSizeDelta?: number;        // positive = larger orders after consolidation
  paymentGapDelta?: number;          // positive = more lenient terms
  cadenceGapDays?: number;           // gap in invoice stream after action (proxy for friction)
}

export interface VendorBehaviorTag {
  vendor: string;
  behavior: VendorBehavior;
  evidence: string[];
  sampleCount: number;
}

export function classifyVendorBehavior(
  rows: Array<{ vendor: string | null; behavior_delta: BehaviorDelta | null; type: string }>,
  locale: "ar" | "en" = "en",
): Map<string, VendorBehaviorTag> {
  const tr = (ar: string, en: string) => (locale === "ar" ? ar : en);
  const buckets = new Map<string, BehaviorDelta[]>();
  for (const r of rows) {
    if (!r.vendor || !r.behavior_delta) continue;
    const list = buckets.get(r.vendor) ?? [];
    list.push(r.behavior_delta);
    buckets.set(r.vendor, list);
  }
  const out = new Map<string, VendorBehaviorTag>();
  for (const [vendor, deltas] of buckets) {
    const avg = (k: keyof BehaviorDelta) => {
      const vals = deltas.map((d) => d[k]).filter((v): v is number => typeof v === "number");
      return vals.length === 0 ? 0 : vals.reduce((s, x) => s + x, 0) / vals.length;
    };
    const invDelta = avg("invoicesPerWeekDelta");
    const orderDelta = avg("avgOrderSizeDelta");
    const cadenceGap = avg("cadenceGapDays");
    const payDelta = avg("paymentGapDelta");

    const evidence: string[] = [];
    let behavior: VendorBehavior = "unknown";

    if (cadenceGap > 14) {
      behavior = "high-risk";
      evidence.push(tr(`فجوة تسليم ${Math.round(cadenceGap)} يوم بعد القرار`, `${Math.round(cadenceGap)}-day delivery gap after decision`));
    } else if (invDelta <= -0.5 && orderDelta >= 0) {
      behavior = "flexible";
      evidence.push(tr(`خفّض التردد ${Math.abs(invDelta).toFixed(1)}/أسبوع`, `Reduced cadence by ${Math.abs(invDelta).toFixed(1)}/wk`));
      if (orderDelta > 0) evidence.push(tr("حجم طلب أكبر", "Larger orders"));
    } else if (invDelta > -0.2 || payDelta < -2) {
      behavior = "sensitive";
      evidence.push(tr("استجابة محدودة للتوحيد", "Limited consolidation response"));
      if (payDelta < -2) evidence.push(tr("شدّد شروط الدفع", "Tightened payment terms"));
    } else {
      behavior = "flexible";
      evidence.push(tr("استجابة إيجابية معتدلة", "Modest positive response"));
    }
    out.set(vendor, { vendor, behavior, evidence, sampleCount: deltas.length });
  }
  return out;
}

export const BEHAVIOR_META: Record<VendorBehavior, { ar: string; en: string; tone: string }> = {
  flexible:    { ar: "مرن",      en: "Flexible",   tone: "success" },
  sensitive:   { ar: "حسّاس",   en: "Sensitive",  tone: "warning" },
  "high-risk": { ar: "مخاطرة عالية", en: "High-Risk", tone: "destructive" },
  unknown:     { ar: "غير معروف", en: "Unknown",   tone: "muted" },
};
