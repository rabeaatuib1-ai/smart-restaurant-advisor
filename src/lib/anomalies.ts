/**
 * Anomaly Detection — Data Validation Layer
 * Flags impossible or suspicious rows in a normalized F&B dataset.
 */
import type { NormalizedRow } from "./parse-file";

export type AnomalySeverity = "error" | "warning";

export interface Anomaly {
  rowIndex: number;
  field: keyof NormalizedRow | "row";
  severity: AnomalySeverity;
  code: string;
  message_en: string;
  message_ar: string;
}

export function detectAnomalies(rows: NormalizedRow[]): Anomaly[] {
  const out: Anomaly[] = [];

  // Compute median revenue (excluding nulls/zeros) for outlier detection
  const revs = rows
    .map((r) => r.revenue)
    .filter((v): v is number => typeof v === "number" && v > 0)
    .sort((a, b) => a - b);
  const median = revs.length ? revs[Math.floor(revs.length / 2)] : 0;

  rows.forEach((r, i) => {
    if (r.revenue != null && r.revenue < 0) {
      out.push({
        rowIndex: i, field: "revenue", severity: "error", code: "negative_revenue",
        message_en: "Negative revenue is not possible.",
        message_ar: "إيرادات سالبة غير ممكنة.",
      });
    }
    if (r.cost != null && r.cost < 0) {
      out.push({
        rowIndex: i, field: "cost", severity: "error", code: "negative_cost",
        message_en: "Negative cost is not possible.",
        message_ar: "تكلفة سالبة غير ممكنة.",
      });
    }
    if (r.quantity != null && r.quantity < 0) {
      out.push({
        rowIndex: i, field: "quantity", severity: "error", code: "negative_quantity",
        message_en: "Negative quantity is not possible.",
        message_ar: "كمية سالبة غير ممكنة.",
      });
    }
    if (r.revenue != null && r.cost != null && r.cost > r.revenue * 2) {
      out.push({
        rowIndex: i, field: "cost", severity: "warning", code: "cost_exceeds_revenue",
        message_en: "Cost exceeds revenue by 2× — likely data entry error.",
        message_ar: "التكلفة تتجاوز الإيراد بأكثر من الضعف — قد يكون خطأ إدخال.",
      });
    }
    if (r.quantity != null && r.quantity > 0 && r.revenue === 0) {
      out.push({
        rowIndex: i, field: "revenue", severity: "warning", code: "zero_revenue_with_sales",
        message_en: "Items sold but revenue is zero.",
        message_ar: "تم بيع أصناف لكن الإيراد صفر.",
      });
    }
    if (median > 0 && r.revenue != null && r.revenue > median * 20) {
      out.push({
        rowIndex: i, field: "revenue", severity: "warning", code: "revenue_outlier",
        message_en: "Revenue is 20× the median — likely outlier.",
        message_ar: "الإيراد يفوق الوسيط 20 ضعفًا — قد يكون قيمة شاذة.",
      });
    }
  });

  return out;
}
