/**
 * Phase VI · Wave 5 — Smart Upload Assistant.
 *
 * Inspects what data the user has and produces ranked "next file to upload"
 * suggestions, with the business reason and what would unlock once present.
 */

import type { FactKind } from "./reconciliation";

export interface UploadSuggestion {
  kind: FactKind;
  label: string;
  priority: "critical" | "high" | "medium" | "low";
  reason: string;
  unlocks: string[];
  /** Concrete outcomes that change after this file is uploaded. */
  outcomes: string[];
  /** Estimated additive impact on Profitability Confidence Score (0..100). */
  confidenceImpactPct: number;
}

/** Estimated additive impact on the confidence score (0..100) of adding this kind. */
const CONFIDENCE_IMPACT: Record<FactKind, number> = {
  sales: 30, cogs: 25, purchases: 12, expenses: 10,
  sku_sales: 8, waste: 6, trial_balance: 5, balance_sheet: 7, invoice: 3,
};

const CATALOG: Record<FactKind, { label: string; default_priority: UploadSuggestion["priority"]; reason: string; unlocks: string[]; outcomes: string[] }> = {
  sales:         { label: "Sales report",           default_priority: "critical", reason: "Revenue is the anchor of every margin and cashflow calculation.", unlocks: ["Profitability", "Cashflow", "Menu Engineering"], outcomes: ["Activates revenue reconciliation", "Unblocks profit & margin views", "Powers the decision board"] },
  cogs:          { label: "COGS / Recipe costs",    default_priority: "critical", reason: "Without COGS, profit is estimated — confidence stays Low.",        unlocks: ["Actual profit mode", "Reliable Menu Engineering"], outcomes: ["Switches profit from estimated → actual", "Lifts confidence Low → Medium/High", "Unblocks profit-sensitive decisions"] },
  purchases:     { label: "Purchases / Invoices",   default_priority: "high",     reason: "Drives supplier intelligence and the cashflow outflows side.",      unlocks: ["Supplier overprice detection", "Cashflow accuracy"], outcomes: ["Activates supplier intelligence", "Completes cashflow outflows", "Enables overpaid detection"] },
  expenses:      { label: "Operating expenses",     default_priority: "high",     reason: "Required to compute net profit and cost optimization signals.",     unlocks: ["Expense optimization", "Net profit"], outcomes: ["Unlocks net profit", "Activates expense anomaly detection", "Enables auto-classification"] },
  sku_sales:     { label: "SKU / Item sales",       default_priority: "high",     reason: "Powers Menu Engineering, basket analysis, and SKU-level decisions.", unlocks: ["Menu Matrix", "Top/Bottom SKU analysis"], outcomes: ["Activates Menu Engineering matrix", "Enables SKU-level decisions", "Unlocks basket analysis"] },
  waste:         { label: "Waste log",              default_priority: "medium",   reason: "Quantifies leakage and closes the purchases→sales loop.",           unlocks: ["Waste leakage detection", "Unexplained shrinkage SAR"], outcomes: ["Unlocks waste analysis", "Quantifies leakage in SAR", "Closes purchases→sales loop"] },
  trial_balance: { label: "Trial Balance",          default_priority: "medium",   reason: "Detects accounting anomalies and account spikes/sign flips.",       unlocks: ["Trial Balance anomalies", "Account drift alerts"], outcomes: ["Activates accounting anomaly detection", "Surfaces account drift alerts"] },
  balance_sheet: { label: "Balance Sheet",          default_priority: "medium",   reason: "Required for liquidity, leverage, and the full health score.",      unlocks: ["Liquidity ratios", "Financial Health pillars"], outcomes: ["Unlocks liquidity & leverage ratios", "Completes Financial Health Score"] },
  invoice:       { label: "Individual invoices",    default_priority: "low",      reason: "Enables line-item supplier reconciliation.",                        unlocks: ["Per-invoice price variance"], outcomes: ["Enables per-invoice price variance", "Strengthens supplier audit trail"] },
};

export interface AssistantInput {
  presentKinds: Set<FactKind>;
}

export function suggestUploads(input: AssistantInput): UploadSuggestion[] {
  const missing: UploadSuggestion[] = [];
  const PRIORITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };
  for (const [kind, meta] of Object.entries(CATALOG) as [FactKind, typeof CATALOG[FactKind]][]) {
    if (input.presentKinds.has(kind)) continue;
    // Up-shift purchases when sales exist but cashflow can't be built.
    let priority = meta.default_priority;
    if (kind === "purchases" && input.presentKinds.has("sales") && !input.presentKinds.has("purchases")) {
      priority = "critical";
    }
    if (kind === "cogs" && input.presentKinds.has("sales") && !input.presentKinds.has("cogs")) {
      priority = "critical";
    }
    missing.push({ kind, label: meta.label, priority, reason: meta.reason, unlocks: meta.unlocks, outcomes: meta.outcomes, confidenceImpactPct: CONFIDENCE_IMPACT[kind] });
  }
  return missing.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
}
