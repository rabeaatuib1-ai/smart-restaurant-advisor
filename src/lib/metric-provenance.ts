/**
 * Phase 8 · Wave 8.B — Metric Provenance.
 *
 * Wraps every KPI value with `{ value, confidence, source, formula }` so the
 * UI can render a uniform "value · confidence dot · source badge" cell.
 * Keeps Wave 8.A's `EvidenceSource` taxonomy as the single source of truth.
 */
import type { EvidenceSource } from "./decision-suppression";

export interface MetricValue<T = number> {
  value: T | null;
  /** 0..100 — capped by `useProfitTrust`. */
  confidence: number;
  source: EvidenceSource;
  /** Human-readable formula or derivation, bilingual. */
  formula_en?: string;
  formula_ar?: string;
  /** Optional unit suffix (e.g. "SAR", "%"). */
  unit?: string;
}

export function metric<T = number>(
  value: T | null,
  confidence: number,
  source: EvidenceSource,
  extra: Pick<MetricValue<T>, "formula_en" | "formula_ar" | "unit"> = {},
): MetricValue<T> {
  return { value, confidence, source, ...extra };
}

export function confidenceBand(c: number): "high" | "medium" | "low" {
  if (c >= 75) return "high";
  if (c >= 50) return "medium";
  return "low";
}
