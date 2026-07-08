/**
 * Wave 13.2 — Auto-detect a dataset's canonical `data_type` from column
 * signals + row aggregates. Runs at parse time and also serves as a
 * backward-compat fallback in the aggregator so legacy datasets tagged
 * "other" still contribute to Revenue / COGS / Coverage.
 */

import type { DataType } from "./dataset-aggregator";
import type { NormalizedRow } from "./parse-file";

export interface DetectionResult {
  suggested: DataType;
  confidence: "high" | "medium" | "low";
  reason: string;
}

export type MappedColumns = Partial<Record<keyof NormalizedRow, string | null>>;

interface Totals {
  revenue: number;
  cost: number;
  procurement: number;
  quantity: number;
  hasVendor: boolean;
  hasDueDate: boolean;
  rowCount: number;
}

function tallyRows(rows: NormalizedRow[]): Totals {
  const t: Totals = { revenue: 0, cost: 0, procurement: 0, quantity: 0, hasVendor: false, hasDueDate: false, rowCount: rows.length };
  for (const r of rows) {
    if (r.revenue) t.revenue += r.revenue;
    if (r.cost) t.cost += r.cost;
    if (r.procurement) t.procurement += r.procurement;
    if (r.quantity) t.quantity += r.quantity;
    if (r.vendor) t.hasVendor = true;
    if (r.dueDate) t.hasDueDate = true;
  }
  return t;
}

export function detectDataType(mapped: MappedColumns, rows: NormalizedRow[]): DetectionResult {
  const t = tallyRows(rows);
  const hasRevenue = !!mapped.revenue && t.revenue > 0;
  const hasQty = !!mapped.quantity && t.quantity > 0;
  const hasCost = !!mapped.cost && t.cost > 0;
  const hasProcurement = !!mapped.procurement && t.procurement > 0;
  const hasItem = !!mapped.item;

  // Procurement: vendor + (procurement column or due date)
  if (t.hasVendor && (hasProcurement || t.hasDueDate)) {
    return { suggested: "procurement", confidence: "high", reason: "vendor + purchases/due-date columns" };
  }

  // Explicit COGS-only file: cost column present, no revenue
  if (hasCost && !hasRevenue && hasItem) {
    return { suggested: "cogs", confidence: "high", reason: "cost per item, no revenue" };
  }

  // Sales: revenue + quantity + item
  if (hasRevenue && hasQty && hasItem) {
    return { suggested: "sales", confidence: "high", reason: "revenue + quantity + item" };
  }

  // Menu sales: revenue + item, low unique quantity
  if (hasRevenue && hasItem) {
    return { suggested: "sales", confidence: "medium", reason: "revenue + item (no quantity)" };
  }

  // Procurement fallback: only procurement column
  if (hasProcurement) {
    return { suggested: "procurement", confidence: "medium", reason: "purchases column detected" };
  }

  // COGS fallback: only cost column
  if (hasCost) {
    return { suggested: "cogs", confidence: "medium", reason: "cost column detected" };
  }

  // Revenue-only stream (payments, transactions)
  if (hasRevenue) {
    return { suggested: "sales", confidence: "low", reason: "revenue-like column" };
  }

  return { suggested: "other", confidence: "low", reason: "no strong signals" };
}
