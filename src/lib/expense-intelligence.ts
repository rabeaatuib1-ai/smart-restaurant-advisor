/**
 * Phase VI · Wave 2 — Expense Intelligence (pure).
 *
 * - Fixed vs variable classification (rule-based: recurrence + name keywords).
 * - Outlier expense rows (z-score on amount within category).
 * - Optimization suggestions with quantified SAR impact.
 */

import type { DatasetRecord, DataType } from "./dataset-aggregator";

const EXPENSE_TYPES: ReadonlySet<DataType> = new Set(["expenses"]);

const FIXED_KEYWORDS = [
  "rent", "lease", "salary", "salaries", "payroll", "wage", "insurance",
  "subscription", "license", "loan", "interest", "depreciation",
  "إيجار", "راتب", "رواتب", "تأمين", "اشتراك", "قرض", "فائدة", "إهلاك",
];
const VARIABLE_KEYWORDS = [
  "utility", "utilities", "electricity", "water", "gas", "fuel",
  "marketing", "ads", "advertising", "supplies", "delivery", "shipping",
  "maintenance", "repair", "consumable",
  "كهرباء", "ماء", "وقود", "تسويق", "إعلان", "مستلزمات", "صيانة",
];

export type ExpenseClass = "fixed" | "variable" | "unknown";

export interface ExpenseRow {
  category: string;
  date: string | null;
  amount: number;
  classification: ExpenseClass;
  vendor: string | null;
}

export interface ExpenseCategoryStat {
  category: string;
  classification: ExpenseClass;
  total: number;
  count: number;
  avg: number;
  /** % share of all expense total. */
  sharePct: number;
}

export interface ExpenseOutlier {
  category: string;
  date: string | null;
  amount: number;
  vendor: string | null;
  /** How many std-devs above category mean. */
  zScore: number;
  /** Amount above the category 90th percentile threshold. */
  overrunSar: number;
}

export type ExpenseOptimizationAction = "reduce" | "eliminate" | "reallocate";

export interface ExpenseOptimization {
  category: string;
  classification: ExpenseClass;
  action: ExpenseOptimizationAction;
  rationale: string;
  /** Annualized SAR savings if applied. */
  sarImpact: number;
  confidence: "low" | "medium" | "high";
}

export interface ExpenseIntelligenceResult {
  totalExpense: number;
  fixedTotal: number;
  variableTotal: number;
  byCategory: ExpenseCategoryStat[];
  outliers: ExpenseOutlier[];
  optimizations: ExpenseOptimization[];
}

function round(n: number) { return Math.round(n * 100) / 100; }
function matchAny(text: string, list: string[]) {
  const lower = text.toLowerCase();
  return list.some((k) => lower.includes(k));
}

export function classifyExpense(category: string, dateCounts: number): ExpenseClass {
  if (matchAny(category, FIXED_KEYWORDS)) return "fixed";
  if (matchAny(category, VARIABLE_KEYWORDS)) return "variable";
  // No keyword match: fall back to recurrence ONLY when the signal is strong
  // (many regular entries → fixed). Otherwise mark as unknown so the UI can
  // surface "Unclassified — needs mapping" instead of pretending it's 100% fixed.
  if (dateCounts >= 8) return "fixed";
  return "unknown";
}

export function computeExpenseIntelligence(datasets: DatasetRecord[]): ExpenseIntelligenceResult {
  const raw: ExpenseRow[] = [];
  for (const ds of datasets) {
    const dt = ds.summary?.tags?.data_type;
    if (!dt || !EXPENSE_TYPES.has(dt)) continue;
    const rows = Array.isArray(ds.parsed_data) ? ds.parsed_data : [];
    for (const r of rows) {
      const category = ((r.item as string | null | undefined) ?? "Uncategorized").toString().trim() || "Uncategorized";
      const amount = r.revenue ?? r.cost ?? 0;
      if (amount <= 0) continue;
      raw.push({
        category,
        date: r.date ?? null,
        amount,
        classification: "unknown",
        vendor: ((r as unknown as { vendor?: unknown }).vendor ?? null) as string | null,
      });
    }
  }

  // Group + count occurrences per category.
  const catGroups = new Map<string, ExpenseRow[]>();
  for (const r of raw) {
    const arr = catGroups.get(r.category) ?? [];
    arr.push(r);
    catGroups.set(r.category, arr);
  }

  // Classify
  for (const [cat, rows] of catGroups.entries()) {
    const cls = classifyExpense(cat, rows.length);
    for (const r of rows) r.classification = cls;
  }

  const totalExpense = round(raw.reduce((s, r) => s + r.amount, 0));
  let fixedTotal = 0, variableTotal = 0;

  const byCategory: ExpenseCategoryStat[] = [];
  for (const [cat, rows] of catGroups.entries()) {
    const total = rows.reduce((s, r) => s + r.amount, 0);
    const cls = rows[0]?.classification ?? "unknown";
    if (cls === "fixed") fixedTotal += total;
    else if (cls === "variable") variableTotal += total;
    byCategory.push({
      category: cat,
      classification: cls,
      total: round(total),
      count: rows.length,
      avg: round(total / rows.length),
      sharePct: totalExpense > 0 ? round((total / totalExpense) * 100) : 0,
    });
  }
  byCategory.sort((a, b) => b.total - a.total);

  // Outliers: z-score within each category.
  const outliers: ExpenseOutlier[] = [];
  for (const [cat, rows] of catGroups.entries()) {
    if (rows.length < 4) continue;
    const amounts = rows.map((r) => r.amount);
    const mean = amounts.reduce((s, v) => s + v, 0) / amounts.length;
    const variance = amounts.reduce((s, v) => s + (v - mean) ** 2, 0) / amounts.length;
    const std = Math.sqrt(variance);
    if (std < 1) continue;
    const sorted = [...amounts].sort((a, b) => a - b);
    const p90 = sorted[Math.floor(sorted.length * 0.9)];
    for (const r of rows) {
      const z = (r.amount - mean) / std;
      if (z >= 2.5) {
        outliers.push({
          category: cat,
          date: r.date,
          amount: round(r.amount),
          vendor: r.vendor,
          zScore: round(z),
          overrunSar: round(Math.max(0, r.amount - p90)),
        });
      }
    }
  }
  outliers.sort((a, b) => b.overrunSar - a.overrunSar);

  // Optimizations
  const optimizations: ExpenseOptimization[] = [];
  for (const c of byCategory) {
    if (c.classification === "variable" && c.sharePct >= 5) {
      // Variable & material → 10% reduction is a reasonable target.
      optimizations.push({
        category: c.category,
        classification: c.classification,
        action: "reduce",
        rationale: `${c.category} is ${c.sharePct}% of total expense and is variable. A 10% reduction is achievable via supplier negotiation or volume control.`,
        sarImpact: round(c.total * 0.1),
        confidence: c.count >= 6 ? "medium" : "low",
      });
    } else if (c.classification === "fixed" && c.sharePct >= 10) {
      optimizations.push({
        category: c.category,
        classification: c.classification,
        action: "reallocate",
        rationale: `${c.category} is a fixed cost taking ${c.sharePct}% of total expense. Audit contract terms, scope, or vendor; redirect savings to growth.`,
        sarImpact: round(c.total * 0.05),
        confidence: "low",
      });
    } else if (c.sharePct < 1 && c.count <= 2) {
      // Tiny, irregular → eliminate noise / consolidate.
      optimizations.push({
        category: c.category,
        classification: c.classification,
        action: "eliminate",
        rationale: `${c.category} is a small one-off cost (${c.sharePct}% share). Consider eliminating or consolidating into a broader budget.`,
        sarImpact: round(c.total),
        confidence: "low",
      });
    }
  }
  optimizations.sort((a, b) => b.sarImpact - a.sarImpact);

  return {
    totalExpense,
    fixedTotal: round(fixedTotal),
    variableTotal: round(variableTotal),
    byCategory,
    outliers: outliers.slice(0, 20),
    optimizations: optimizations.slice(0, 15),
  };
}
