/**
 * Phase 8 · Wave 8.B — Data Engine.
 *
 * Aggregates dataset-level signals into a single `DataHealthScore` (0-100)
 * and surfaces typed fixes that can be actioned from the UI. The score is
 * UI-only: server-side dedup, validation, and ingest remain the SSoT.
 *
 *   0-40   → critical (red)   — decisions blocked upstream by readiness gate.
 *   40-79  → partial (yellow) — usable for hypotheses; fixes recommended.
 *   80-100 → healthy (green)  — full BI / decision mode unlocked.
 */
import type { DatasetRecord } from "./dataset-aggregator";
import type { CompletenessResult } from "./data-completeness";
import type { ProfitTrust } from "./profit-gate";

export type DataIssueKind =
  | "missing_sales"
  | "missing_cogs"
  | "missing_expenses"
  | "missing_financials"
  | "missing_vat"
  | "unmapped_skus"
  | "duplicate_rows"
  | "outlier_rows"
  | "low_cogs_coverage";

export interface DataFix {
  kind: DataIssueKind;
  severity: "critical" | "warning" | "info";
  /** Approximate count of affected rows / items (best-effort). */
  affected: number;
  title_en: string;
  title_ar: string;
  /** One-line, action-oriented label for the fix CTA. */
  action_en: string;
  action_ar: string;
  /** Where the fix is performed (route path inside the app). */
  href: string;
  /** Estimated impact on the DataHealthScore once resolved (0-100 delta). */
  scoreLift: number;
}

export interface DataHealthReport {
  score: number;          // 0..100
  band: "red" | "yellow" | "green";
  fixes: DataFix[];
  totals: { datasets: number; rows: number };
}

const BAND = (s: number): DataHealthReport["band"] =>
  s >= 80 ? "green" : s >= 40 ? "yellow" : "red";

export function computeDataHealth(
  datasets: DatasetRecord[],
  completeness: CompletenessResult,
  trust: Pick<ProfitTrust, "cogsCoverage">,
): DataHealthReport {
  let score = 100;
  const fixes: DataFix[] = [];

  // Coverage contribution (completeness already weights each requirement)
  const coverageGap = Math.max(0, 100 - completeness.coverage);
  score -= Math.round(coverageGap * 0.6);

  if (!completeness.details.sales.present) {
    fixes.push({
      kind: "missing_sales", severity: "critical", affected: 0, scoreLift: 25,
      title_en: "Sales / revenue rows missing",
      title_ar: "صفوف المبيعات / الإيرادات مفقودة",
      action_en: "Upload sales data",
      action_ar: "ارفع بيانات المبيعات",
      href: "/ingest",
    });
  }
  if (!completeness.details.cogs_linkage.present) {
    fixes.push({
      kind: "missing_cogs", severity: "critical", affected: 0, scoreLift: 25,
      title_en: "Item cost (COGS) not linked",
      title_ar: "تكلفة الصنف (COGS) غير مرتبطة",
      action_en: "Link purchases to items",
      action_ar: "اربط المشتريات بالأصناف",
      href: "/ingest",
    });
  }
  if (!completeness.details.expenses.present) {
    fixes.push({
      kind: "missing_expenses", severity: "warning", affected: 0, scoreLift: 10,
      title_en: "Operating expenses missing",
      title_ar: "المصروفات التشغيلية مفقودة",
      action_en: "Upload OPEX statement",
      action_ar: "ارفع كشف المصروفات",
      href: "/ingest",
    });
  }
  if (!completeness.details.financial_statements.present) {
    fixes.push({
      kind: "missing_financials", severity: "warning", affected: 0, scoreLift: 8,
      title_en: "Trial balance / financials missing",
      title_ar: "ميزان المراجعة مفقود",
      action_en: "Upload financials",
      action_ar: "ارفع القوائم المالية",
      href: "/ingest",
    });
  }
  if (!completeness.details.vat_fields.present) {
    fixes.push({
      kind: "missing_vat", severity: "info", affected: 0, scoreLift: 5,
      title_en: "VAT / tax breakdown not detected",
      title_ar: "حقول الضريبة غير مكتشفة",
      action_en: "Upload invoices with VAT",
      action_ar: "ارفع فواتير تتضمن الضريبة",
      href: "/ingest",
    });
  }

  // Cost coverage shortfall — gates pricing decisions even when uploaded.
  if (trust.cogsCoverage < 0.7) {
    const pct = Math.round(trust.cogsCoverage * 100);
    score -= Math.round((0.7 - trust.cogsCoverage) * 30);
    fixes.push({
      kind: "low_cogs_coverage",
      severity: pct < 30 ? "critical" : "warning",
      affected: Math.max(0, 100 - pct),
      scoreLift: 15,
      title_en: `Cost coverage ${pct}% — pricing decisions locked < 70%`,
      title_ar: `تغطية التكلفة ${pct}% — قرارات التسعير مقفلة دون ٧٠٪`,
      action_en: "Add SKU costs to unlock pricing",
      action_ar: "أضف تكاليف الأصناف لفتح قرارات التسعير",
      href: "/ingest",
    });
  }

  // Best-effort dataset-level scans for unmapped + duplicates.
  let unmapped = 0;
  let duplicates = 0;
  let rows = 0;
  for (const d of datasets) {
    const mapped = ((d.summary?.fnb as { mappedColumns?: Record<string, string | null> } | undefined)?.mappedColumns) ?? {};
    const blanks = Object.values(mapped).filter((v) => !v).length;
    unmapped += blanks;
    const rowCount = (d.summary as { rowCount?: number } | null)?.rowCount ?? 0;
    rows += rowCount;
    const dupeFlag = (d.summary as { duplicateCount?: number } | null)?.duplicateCount ?? 0;
    duplicates += dupeFlag;
  }
  if (unmapped > 0) {
    score -= Math.min(10, unmapped);
    fixes.push({
      kind: "unmapped_skus", severity: "warning", affected: unmapped, scoreLift: 6,
      title_en: `${unmapped} column(s) not mapped to fields`,
      title_ar: `${unmapped} عمود غير مرتبط بالحقول`,
      action_en: "Review mappings",
      action_ar: "راجع روابط الأعمدة",
      href: "/ingest",
    });
  }
  if (duplicates > 0) {
    score -= Math.min(8, Math.round(duplicates / 10));
    fixes.push({
      kind: "duplicate_rows", severity: "info", affected: duplicates, scoreLift: 4,
      title_en: `${duplicates} likely duplicate row(s)`,
      title_ar: `${duplicates} صف مكرر محتمل`,
      action_en: "Review duplicates",
      action_ar: "راجع التكرارات",
      href: "/ingest",
    });
  }

  score = Math.max(0, Math.min(100, score));
  // Sort fixes: critical → warning → info, then by scoreLift desc.
  const sevRank = { critical: 0, warning: 1, info: 2 } as const;
  fixes.sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || b.scoreLift - a.scoreLift);
  return { score, band: BAND(score), fixes, totals: { datasets: datasets.length, rows } };
}

/**
 * Phase 8 · Wave 8.C — Decision-scoped health impact.
 *
 * Given a Data Health report and the kind of decision being considered,
 * return the subset of fixes that would directly unblock or strengthen it,
 * along with a cap to apply to the decision's reliability score.
 */
export type DecisionKind = "pricing" | "cost" | "waste" | "menu" | "generic";

export interface DecisionHealthImpact {
  /** Fixes that materially affect this decision kind. Sorted by scoreLift. */
  blockingFixes: DataFix[];
  /** Suggested cap on reliability 0..100. 100 = no cap. */
  reliabilityCap: number;
  /** Bilingual one-liner explaining the cap. */
  reason_en: string;
  reason_ar: string;
}

const KIND_TO_KINDS: Record<DecisionKind, DataIssueKind[]> = {
  pricing: ["missing_sales", "missing_cogs", "low_cogs_coverage", "unmapped_skus"],
  cost: ["missing_cogs", "missing_expenses", "low_cogs_coverage", "missing_financials"],
  waste: ["missing_cogs", "low_cogs_coverage", "unmapped_skus"],
  menu: ["missing_sales", "unmapped_skus", "missing_cogs"],
  generic: ["missing_sales", "missing_cogs", "missing_expenses", "low_cogs_coverage"],
};

export function healthImpactOnDecision(
  report: DataHealthReport,
  kind: DecisionKind,
): DecisionHealthImpact {
  const wanted = new Set(KIND_TO_KINDS[kind]);
  const blocking = report.fixes.filter((f) => wanted.has(f.kind));

  let cap = 100;
  if (report.band === "red") cap = 45;
  else if (report.band === "yellow") cap = 70;
  if (blocking.some((b) => b.severity === "critical")) cap = Math.min(cap, 55);

  return {
    blockingFixes: blocking,
    reliabilityCap: cap,
    reason_en: cap === 100
      ? "Data health is sufficient for this decision."
      : `Reliability capped at ${cap}% — resolve ${blocking.length} data fix(es) to unlock.`,
    reason_ar: cap === 100
      ? "صحة البيانات كافية لهذا القرار."
      : `الموثوقية مقيّدة بـ ${cap}% — أكمل ${blocking.length} إصلاح(ات) للبيانات لرفع الحد.`,
  };
}

/* ─────────────────────────────────────────────────────────────────────
 * Phase 9 · Wave 9.B — Hard Data Gate.
 *
 * Blocks high-impact decisions when the Data Health score is below the
 * gate threshold (70). Returns the original decision when it passes,
 * otherwise an auto-downgraded variant tagged for the Hypothesis lane.
 * ─────────────────────────────────────────────────────────────────── */

export const DATA_GATE_MIN_SCORE = 70;

export type DecisionImpact = "high" | "medium" | "low";

export interface GatedDecision<T extends { impact?: DecisionImpact } = { impact?: DecisionImpact }> {
  decision: T;
  blocked: boolean;
  /** When blocked, the lane the UI must route the decision through. */
  routeTo: "execute" | "hypothesis";
  gateReason_en: string | null;
  gateReason_ar: string | null;
}

export function enforceDataGate<T extends { impact?: DecisionImpact }>(
  decision: T,
  health: Pick<DataHealthReport, "score" | "band">,
): GatedDecision<T> {
  const isHigh = decision.impact === "high";
  if (!isHigh || health.score >= DATA_GATE_MIN_SCORE) {
    return { decision, blocked: false, routeTo: "execute", gateReason_en: null, gateReason_ar: null };
  }
  return {
    decision,
    blocked: true,
    routeTo: "hypothesis",
    gateReason_en: `Data health ${health.score}/100 below gate (${DATA_GATE_MIN_SCORE}) — routed to Hypothesis lane.`,
    gateReason_ar: `صحة البيانات ${health.score}/100 أقل من الحد (${DATA_GATE_MIN_SCORE}) — تم تحويل القرار إلى مسار الفرضيات.`,
  };
}
