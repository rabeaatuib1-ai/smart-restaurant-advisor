/**
 * Wave 13.2 — Robust product/SKU matching for the Unified Financial Model.
 *
 * Fixes 0% cost coverage when the Sales file names an item "Burger Deluxe"
 * and the Cost file names it "burger deluxe " or "BURGER-DELUXE".
 */

/** Case-fold, trim, collapse whitespace, strip common punctuation. */
export function normalizeSku(raw: unknown): string {
  if (raw == null) return "";
  return String(raw)
    .toLowerCase()
    .replace(/[_\-–—.,;:!?()"'`]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface MappingReport {
  totalSalesSkus: number;
  totalCostSkus: number;
  matched: number;
  unmatchedCost: string[];
  duplicateSkus: string[];
  mappingPct: number; // 0..100
}

export function buildMappingReport(salesSkus: Iterable<string>, costSkus: Iterable<string>): MappingReport {
  const salesNorm = new Map<string, string>(); // normalized -> first raw
  const costNorm = new Map<string, string>();
  const dup = new Set<string>();

  for (const s of salesSkus) {
    const n = normalizeSku(s);
    if (!n) continue;
    if (salesNorm.has(n) && salesNorm.get(n) !== s) dup.add(n);
    else salesNorm.set(n, String(s));
  }
  for (const c of costSkus) {
    const n = normalizeSku(c);
    if (!n) continue;
    costNorm.set(n, String(c));
  }

  let matched = 0;
  const unmatched: string[] = [];
  for (const [n] of salesNorm) if (costNorm.has(n)) matched++;
  for (const [n, raw] of costNorm) if (!salesNorm.has(n)) unmatched.push(raw);

  const total = salesNorm.size;
  return {
    totalSalesSkus: total,
    totalCostSkus: costNorm.size,
    matched,
    unmatchedCost: unmatched.slice(0, 20),
    duplicateSkus: Array.from(dup).slice(0, 20),
    mappingPct: total > 0 ? Math.round((matched / total) * 1000) / 10 : 0,
  };
}
