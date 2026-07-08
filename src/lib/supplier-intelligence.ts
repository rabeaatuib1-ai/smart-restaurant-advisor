/**
 * Phase VI · Wave 2 — Supplier Intelligence (pure).
 *
 * - Price variance per SKU across suppliers (overpayment in SAR).
 * - Duplicate supplier detection via normalized + Levenshtein fuzzy match.
 * - Purchase vs demand alignment (purchased units vs sold units per SKU).
 */

import type { DatasetRecord, DataType } from "./dataset-aggregator";

const PURCHASE_TYPES: ReadonlySet<DataType> = new Set(["procurement", "cogs"]);
const SALES_TYPES: ReadonlySet<DataType> = new Set(["sales", "menu_sales"]);

export interface SupplierPriceRow {
  sku: string;
  supplier: string;
  avgUnitCost: number;
  totalSpend: number;
  qty: number;
}

export interface PriceVariance {
  sku: string;
  bestSupplier: string;
  worstSupplier: string;
  bestUnitCost: number;
  worstUnitCost: number;
  /** Spread between worst and best as % of best. */
  spreadPct: number;
  /** SAR you've overpaid by buying from non-best suppliers vs the cheapest. */
  overpaidSar: number;
  suppliers: SupplierPriceRow[];
}

export interface DuplicateSupplierPair {
  a: string;
  b: string;
  similarity: number; // 0..1
  combinedSpend: number;
}

export interface PurchaseDemandMismatch {
  sku: string;
  purchasedQty: number;
  soldQty: number;
  /** Ratio = purchased / sold. >1.5 = overbuying, <0.5 = stockout risk. */
  ratio: number;
  flag: "overbuy" | "understock" | "ok";
  /** Estimated SAR locked in excess inventory or lost revenue. */
  sarImpact: number;
}

export interface SupplierIntelligenceResult {
  variances: PriceVariance[];
  duplicates: DuplicateSupplierPair[];
  mismatches: PurchaseDemandMismatch[];
  /** Total SAR you'd save by always buying from the cheapest supplier per SKU. */
  totalOverpaidSar: number;
}

function round(n: number) { return Math.round(n * 100) / 100; }

function normalizeSupplier(s: string): string {
  return s.toLowerCase()
    .normalize("NFKD")
    .replace(/[\u064B-\u065F\u0610-\u061A]/g, "") // arabic diacritics
    .replace(/\b(co|company|ltd|llc|inc|corp|est|trading|trd|group|grp|est)\b\.?/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function similarity(a: string, b: string): number {
  const max = Math.max(a.length, b.length);
  if (!max) return 1;
  return 1 - levenshtein(a, b) / max;
}

export function computeSupplierIntelligence(datasets: DatasetRecord[]): SupplierIntelligenceResult {
  // Collect purchase rows: (sku, supplier, qty, totalSpend)
  type PRow = { sku: string; supplier: string; qty: number; spend: number };
  const purchases: PRow[] = [];
  const sales = new Map<string, number>(); // sku → soldQty

  for (const ds of datasets) {
    const dt = ds.summary?.tags?.data_type;
    if (!dt) continue;
    const rows = Array.isArray(ds.parsed_data) ? ds.parsed_data : [];
    if (PURCHASE_TYPES.has(dt)) {
      for (const r of rows) {
        const sku = (r.item ?? "").toString().trim();
        const supplier = ((r as unknown as { vendor?: unknown }).vendor ?? "").toString().trim();
        if (!sku || !supplier) continue;
        const qty = r.quantity ?? 0;
        const spend = r.revenue ?? r.cost ?? 0;
        if (qty <= 0 || spend <= 0) continue;
        purchases.push({ sku, supplier, qty, spend });
      }
    } else if (SALES_TYPES.has(dt)) {
      for (const r of rows) {
        const sku = (r.item ?? "").toString().trim();
        const qty = r.quantity ?? 0;
        if (!sku || qty <= 0) continue;
        sales.set(sku, (sales.get(sku) ?? 0) + qty);
      }
    }
  }

  // Aggregate per (sku, supplier).
  const agg = new Map<string, Map<string, { qty: number; spend: number }>>();
  for (const p of purchases) {
    if (!agg.has(p.sku)) agg.set(p.sku, new Map());
    const m = agg.get(p.sku)!;
    const cur = m.get(p.supplier) ?? { qty: 0, spend: 0 };
    cur.qty += p.qty; cur.spend += p.spend;
    m.set(p.supplier, cur);
  }

  const variances: PriceVariance[] = [];
  let totalOverpaid = 0;
  for (const [sku, suppMap] of agg.entries()) {
    if (suppMap.size < 2) continue;
    const rows: SupplierPriceRow[] = Array.from(suppMap.entries()).map(([supplier, v]) => ({
      sku, supplier,
      avgUnitCost: round(v.spend / v.qty),
      totalSpend: round(v.spend),
      qty: v.qty,
    })).sort((a, b) => a.avgUnitCost - b.avgUnitCost);

    const best = rows[0];
    const worst = rows[rows.length - 1];
    const spreadPct = round(((worst.avgUnitCost - best.avgUnitCost) / best.avgUnitCost) * 100);
    if (spreadPct < 5) continue;

    let overpaid = 0;
    for (const r of rows) overpaid += (r.avgUnitCost - best.avgUnitCost) * r.qty;
    overpaid = round(overpaid);
    totalOverpaid += overpaid;

    variances.push({
      sku,
      bestSupplier: best.supplier,
      worstSupplier: worst.supplier,
      bestUnitCost: best.avgUnitCost,
      worstUnitCost: worst.avgUnitCost,
      spreadPct,
      overpaidSar: overpaid,
      suppliers: rows,
    });
  }
  variances.sort((a, b) => b.overpaidSar - a.overpaidSar);

  // Fuzzy supplier dedup.
  const supplierTotals = new Map<string, number>();
  for (const p of purchases) supplierTotals.set(p.supplier, (supplierTotals.get(p.supplier) ?? 0) + p.spend);
  const names = Array.from(supplierTotals.keys());
  const normalized = names.map((n) => ({ raw: n, norm: normalizeSupplier(n) }));
  const duplicates: DuplicateSupplierPair[] = [];
  for (let i = 0; i < normalized.length; i++) {
    for (let j = i + 1; j < normalized.length; j++) {
      const a = normalized[i], b = normalized[j];
      if (a.raw === b.raw) continue;
      if (a.norm === b.norm && a.norm.length > 0) {
        duplicates.push({
          a: a.raw, b: b.raw, similarity: 1,
          combinedSpend: round((supplierTotals.get(a.raw) ?? 0) + (supplierTotals.get(b.raw) ?? 0)),
        });
        continue;
      }
      const sim = similarity(a.norm, b.norm);
      if (sim >= 0.85 && Math.min(a.norm.length, b.norm.length) >= 4) {
        duplicates.push({
          a: a.raw, b: b.raw, similarity: round(sim),
          combinedSpend: round((supplierTotals.get(a.raw) ?? 0) + (supplierTotals.get(b.raw) ?? 0)),
        });
      }
    }
  }
  duplicates.sort((x, y) => y.combinedSpend - x.combinedSpend);

  // Purchase vs demand
  const mismatches: PurchaseDemandMismatch[] = [];
  for (const [sku, suppMap] of agg.entries()) {
    const purchased = Array.from(suppMap.values()).reduce((s, v) => s + v.qty, 0);
    const sold = sales.get(sku) ?? 0;
    if (purchased <= 0) continue;
    if (sold === 0 && purchased > 0) {
      const totalSpend = Array.from(suppMap.values()).reduce((s, v) => s + v.spend, 0);
      mismatches.push({ sku, purchasedQty: purchased, soldQty: 0, ratio: Infinity, flag: "overbuy", sarImpact: round(totalSpend) });
      continue;
    }
    const ratio = purchased / sold;
    if (ratio > 1.5) {
      const avgCost = Array.from(suppMap.values()).reduce((s, v) => s + v.spend, 0) / purchased;
      const excess = purchased - sold;
      mismatches.push({ sku, purchasedQty: purchased, soldQty: sold, ratio: round(ratio), flag: "overbuy", sarImpact: round(excess * avgCost) });
    } else if (ratio < 0.5) {
      // Stockout: SAR = lost revenue est. Use avg sell price if we knew it; fall back to avg cost × 1.4.
      const avgCost = Array.from(suppMap.values()).reduce((s, v) => s + v.spend, 0) / purchased;
      const shortfall = sold - purchased;
      mismatches.push({ sku, purchasedQty: purchased, soldQty: sold, ratio: round(ratio), flag: "understock", sarImpact: round(shortfall * avgCost * 1.4) });
    }
  }
  mismatches.sort((a, b) => b.sarImpact - a.sarImpact);

  return {
    variances: variances.slice(0, 25),
    duplicates: duplicates.slice(0, 15),
    mismatches: mismatches.slice(0, 25),
    totalOverpaidSar: round(totalOverpaid),
  };
}
