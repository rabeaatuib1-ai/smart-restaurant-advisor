/**
 * Pure rule evaluator. No I/O — feed it normalized rows + rule definitions,
 * receive a list of hits that the server function persists into `alerts`.
 */
export type RuleType = "outlier_approval" | "vat_mismatch" | "discount_inflation";

export type RuleSeverity = "low" | "medium" | "high" | "critical";

export interface FinancialRule {
  id: string;
  rule_type: RuleType;
  name: string;
  enabled: boolean;
  severity?: RuleSeverity;
  params: Record<string, number>;
}

export interface RuleEvalRow {
  date: string | null;
  vendor: string | null;
  item: string | null;
  procurement: number | null;
  revenue: number | null;
  discount: number | null;
  // optional tax breakdown
  tax?: number | null;
  net?: number | null;
}

export interface RuleHit {
  rule_id: string;
  rule_type: RuleType;
  severity: "low" | "info" | "medium" | "warning" | "high" | "critical";
  title: string;
  message: string;
  metric_value: number;
  threshold: number;
  suggested_action: string;
  dedup_key: string;
  context: Record<string, unknown>;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function avg(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function evaluateRules(
  rows: RuleEvalRow[],
  rules: FinancialRule[],
  datasetId: string,
): RuleHit[] {
  const hits: RuleHit[] = [];

  const procRows = rows.filter((r) => (r.procurement ?? 0) > 0);
  const procVals = procRows.map((r) => r.procurement!);
  const procMedian = median(procVals);
  const procAvg = avg(procVals);

  for (const rule of rules) {
    if (!rule.enabled) continue;

    if (rule.rule_type === "outlier_approval") {
      const mult = Number(rule.params.multiplier ?? 5);
      const minSar = Number(rule.params.min_sar ?? 1500);
      const threshold = Math.max(procAvg * mult, minSar);

      procRows.forEach((r, idx) => {
        const v = r.procurement!;
        if (v < threshold) return;
        hits.push({
          rule_id: rule.id,
          rule_type: rule.rule_type,
          severity: v >= threshold * 2 ? "critical" : "warning",
          title: `Outlier purchase: ${r.vendor ?? r.item ?? "Unknown"}`,
          message: `Invoice ${v.toLocaleString()} SAR exceeds ${Math.round(threshold).toLocaleString()} SAR (rule: ${mult}× avg or ≥${minSar}).`,
          metric_value: v,
          threshold,
          suggested_action: "Route to approval queue before payment.",
          dedup_key: `outlier:${datasetId}:${idx}:${r.vendor ?? ""}:${v}`,
          context: { vendor: r.vendor, date: r.date, item: r.item, datasetId, rowIndex: idx },
        });
      });
    }

    if (rule.rule_type === "vat_mismatch") {
      const tolerance = Number(rule.params.tolerance_pct ?? 2);
      const expected = Number(rule.params.expected_vat_pct ?? 15);
      rows.forEach((r, idx) => {
        const tax = r.tax ?? null;
        const net = r.net ?? r.procurement ?? null;
        if (tax == null || !net) return;
        const actual = (tax / net) * 100;
        const drift = Math.abs(actual - expected);
        if (drift <= tolerance) return;
        hits.push({
          rule_id: rule.id,
          rule_type: rule.rule_type,
          severity: drift >= 5 ? "critical" : "warning",
          title: `VAT mismatch: ${r.vendor ?? "Invoice"}`,
          message: `Tax/net ratio ${actual.toFixed(1)}% deviates from expected ${expected}% by ${drift.toFixed(1)} pp.`,
          metric_value: actual,
          threshold: expected,
          suggested_action: "Reconcile invoice with supplier; flag for VAT recovery review.",
          dedup_key: `vat:${datasetId}:${idx}:${r.vendor ?? ""}`,
          context: { vendor: r.vendor, datasetId, tax, net, actual, expected },
        });
      });
    }

    if (rule.rule_type === "discount_inflation") {
      const ratioMax = Number(rule.params.ratio_threshold ?? 0.5);
      const totalProc = rows.reduce((s, r) => s + (r.procurement ?? 0), 0);
      const totalDisc = rows.reduce((s, r) => s + (r.discount ?? 0), 0);
      if (totalProc <= 0 || totalDisc <= 0) continue;
      const ratio = totalDisc / totalProc;
      if (ratio < ratioMax) continue;
      hits.push({
        rule_id: rule.id,
        rule_type: rule.rule_type,
        severity: ratio >= 0.8 ? "critical" : "warning",
        title: "Discount inflation anomaly",
        message: `Discounts are ${(ratio * 100).toFixed(1)}% of total purchases (threshold ${(ratioMax * 100).toFixed(0)}%). Likely misclassified returns/adjustments.`,
        metric_value: ratio,
        threshold: ratioMax,
        suggested_action: "Audit top suppliers; reclassify discount entries (trade / return / adjustment).",
        dedup_key: `discount:${datasetId}`,
        context: { totalProc, totalDisc, ratio, datasetId },
      });

      // Median is just used to silence unused warning in some scenarios
      void procMedian;
    }
  }

  return hits;
}
