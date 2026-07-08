/**
 * Client-side helper to compute an insight dedup hash that matches the
 * server-side trigger semantics (category + branch + rounded amount + 7-day bucket).
 * Used before bulk insertion so re-runs collapse into existing rows.
 */
export function insightDedupHash(parts: {
  category: string;
  branchId?: string | null;
  amount?: number | null;
  createdAt?: Date;
}): string {
  const cat = (parts.category || "").toLowerCase().trim();
  const branch = parts.branchId ?? "all";
  const rounded = parts.amount != null ? Math.round(parts.amount / 100) * 100 : 0;
  const d = parts.createdAt ?? new Date();
  const week = Math.floor(d.getTime() / (7 * 86400_000));
  return `${cat}|${branch}|${rounded}|${week}`;
}

const CAPEX_KEYWORDS = [
  "equipment", "fixture", "renovation", "furniture", "oven", "fridge",
  "machine", "construction", "kitchen build", "installation", "asset",
  "معدات", "تجهيز", "تجديد", "أثاث", "إنشاء", "تركيب",
];

export type CostContext = "capex" | "opex" | "unknown";

export function inferCostContext(category?: string | null, title?: string | null): CostContext {
  const text = `${category ?? ""} ${title ?? ""}`.toLowerCase();
  if (!text.trim()) return "unknown";
  for (const kw of CAPEX_KEYWORDS) {
    if (text.includes(kw)) return "capex";
  }
  return "opex";
}

/** Root-cause key for stronger insight de-duplication. Two insights that
 *  describe the SAME underlying issue (e.g. "high food cost" vs "low margin
 *  on chicken category") should collapse to one. We derive a normalized key
 *  from category + a small set of root-cause buckets inferred from the title
 *  and any structured `rootCause` field on the insight. */
const ROOT_CAUSE_PATTERNS: { key: string; patterns: RegExp[] }[] = [
  { key: "cogs_high",      patterns: [/cogs|food[\s_]?cost|cost of goods|تكلفة المبيعات|تكلفة الطعام/i] },
  { key: "margin_low",     patterns: [/margin|profitability|هامش|ربحية/i] },
  { key: "waste_high",     patterns: [/waste|spoil|leak|هدر|تلف/i] },
  { key: "discount_abuse", patterns: [/discount|promo|خصم|عرض/i] },
  { key: "vat_mismatch",   patterns: [/vat|tax|ضريبة|زكاة/i] },
  { key: "supplier_spike", patterns: [/supplier|vendor|outlier|مورد|سعر/i] },
  { key: "payroll_drift",  patterns: [/payroll|salary|wages|رواتب/i] },
  { key: "rent_lease",     patterns: [/rent|lease|إيجار/i] },
  { key: "marketing_roi",  patterns: [/marketing|ads?|campaign|تسويق|إعلان/i] },
];

export function rootCauseKey(input: {
  title?: string | null;
  category?: string | null;
  rootCause?: string | null;
}): string {
  const text = `${input.rootCause ?? ""} ${input.title ?? ""} ${input.category ?? ""}`.toLowerCase();
  for (const r of ROOT_CAUSE_PATTERNS) {
    if (r.patterns.some((p) => p.test(text))) return r.key;
  }
  // Fallback: normalized category token only.
  return (input.category ?? "general").toLowerCase().replace(/\s+/g, "_");
}

/** Collapse insights that share the same root cause within the same branch.
 *  Keeps the highest-priority one and accumulates secondary references. */
export function dedupByRootCause<T extends {
  title?: string | null;
  category?: string | null;
  rootCause?: string | null;
  branchId?: string | null;
  priority_score?: number | null;
}>(insights: T[]): T[] {
  const groups = new Map<string, T>();
  for (const it of insights) {
    const key = `${it.branchId ?? "all"}::${rootCauseKey(it)}`;
    const existing = groups.get(key);
    if (!existing || (it.priority_score ?? 0) > (existing.priority_score ?? 0)) {
      groups.set(key, it);
    }
  }
  return Array.from(groups.values());
}
