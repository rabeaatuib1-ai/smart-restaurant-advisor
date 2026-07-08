/**
 * Phase VI · Wave 2 — SKU Intelligence (pure).
 *
 * Pareto 80/20, top/bottom SKUs, AOV, and basket co-purchase analysis.
 * Each output row carries a `sarImpact` so the decision generator can
 * quantify the actual or potential financial impact in SAR.
 */

import type { DatasetRecord, DataType } from "./dataset-aggregator";

const SALES_TYPES: ReadonlySet<DataType> = new Set(["sales", "menu_sales"]);

export interface SkuStat {
  sku: string;
  category: string | null;
  revenue: number;
  quantity: number;
  marginPct: number | null;
  marginAbs: number | null;
  /** % share of total revenue. */
  revenueSharePct: number;
}

export interface ParetoBucket {
  /** SKUs whose cumulative revenue reaches the threshold. */
  skus: SkuStat[];
  /** Cumulative % of revenue covered. */
  cumulativePct: number;
  /** Count of SKUs in this bucket. */
  count: number;
}

export interface SkuIntelligenceResult {
  totalRevenue: number;
  uniqueSkus: number;
  /** 80% cumulative revenue bucket — your vital few. */
  pareto80: ParetoBucket;
  /** Bottom 20% of revenue — long-tail candidates for pruning. */
  bottomTail: ParetoBucket;
  top10: SkuStat[];
  bottom10: SkuStat[];
  /** Average order value if order grouping data exists. */
  aov: number | null;
  orderCount: number | null;
  /** Co-purchase pairs ranked by support × lift. */
  basket: BasketPair[];
}

export interface BasketPair {
  a: string;
  b: string;
  /** Number of orders that contain both. */
  coOccurrences: number;
  /** P(b | a). */
  confidence: number;
  /** Lift = P(b|a) / P(b). >1 indicates positive association. */
  lift: number;
}

interface RawRow {
  sku: string;
  category: string | null;
  revenue: number;
  cost: number;
  quantity: number;
  orderId: string | null;
}

function extractRows(datasets: DatasetRecord[]): RawRow[] {
  const out: RawRow[] = [];
  for (const ds of datasets) {
    const dt = ds.summary?.tags?.data_type;
    if (!dt || !SALES_TYPES.has(dt)) continue;
    const rows = Array.isArray(ds.parsed_data) ? ds.parsed_data : [];
    for (const r of rows) {
      const sku = (r.item ?? "").toString().trim();
      if (!sku) continue;
      const rev = r.revenue ?? 0;
      if (rev <= 0 && (r.quantity ?? 0) <= 0) continue;
      const raw = r as unknown as { category?: unknown; order_id?: unknown; orderId?: unknown };
      const orderId = (raw.order_id ?? raw.orderId ?? null) as string | null;
      out.push({
        sku,
        category: ((raw.category as string | null | undefined) ?? null)?.toString().trim() || null,
        revenue: rev,
        cost: r.cost ?? 0,
        quantity: r.quantity ?? 0,
        orderId: orderId ? orderId.toString() : null,
      });
    }
  }
  return out;
}

function round(n: number) { return Math.round(n * 100) / 100; }

export function computeSkuIntelligence(datasets: DatasetRecord[]): SkuIntelligenceResult {
  const raws = extractRows(datasets);
  const agg = new Map<string, { revenue: number; cost: number; quantity: number; category: string | null }>();

  for (const r of raws) {
    const a = agg.get(r.sku) ?? { revenue: 0, cost: 0, quantity: 0, category: r.category };
    a.revenue += r.revenue;
    a.cost += r.cost;
    a.quantity += r.quantity;
    if (!a.category && r.category) a.category = r.category;
    agg.set(r.sku, a);
  }

  const totalRevenue = Array.from(agg.values()).reduce((s, v) => s + v.revenue, 0);

  const skus: SkuStat[] = Array.from(agg.entries())
    .map(([sku, v]) => {
      const marginAbs = v.cost > 0 ? v.revenue - v.cost : null;
      const marginPct = v.cost > 0 && v.revenue > 0 ? round(((v.revenue - v.cost) / v.revenue) * 100) : null;
      return {
        sku,
        category: v.category,
        revenue: round(v.revenue),
        quantity: v.quantity,
        marginAbs: marginAbs != null ? round(marginAbs) : null,
        marginPct,
        revenueSharePct: totalRevenue > 0 ? round((v.revenue / totalRevenue) * 100) : 0,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  // 80/20 — collect SKUs until cumulative revenue ≥ 80%.
  const pareto80Items: SkuStat[] = [];
  let cum = 0;
  for (const s of skus) {
    pareto80Items.push(s);
    cum += s.revenue;
    if (totalRevenue > 0 && cum / totalRevenue >= 0.8) break;
  }
  const pareto80: ParetoBucket = {
    skus: pareto80Items,
    cumulativePct: totalRevenue > 0 ? round((cum / totalRevenue) * 100) : 0,
    count: pareto80Items.length,
  };

  // Bottom tail = SKUs making the LAST 5% of revenue.
  const bottomItems: SkuStat[] = [];
  let bottomCum = 0;
  for (let i = skus.length - 1; i >= 0; i--) {
    bottomItems.unshift(skus[i]);
    bottomCum += skus[i].revenue;
    if (totalRevenue > 0 && bottomCum / totalRevenue >= 0.05) break;
  }
  const bottomTail: ParetoBucket = {
    skus: bottomItems,
    cumulativePct: totalRevenue > 0 ? round((bottomCum / totalRevenue) * 100) : 0,
    count: bottomItems.length,
  };

  // AOV
  const ordersWithIds = raws.filter((r) => r.orderId);
  let aov: number | null = null;
  let orderCount: number | null = null;
  if (ordersWithIds.length > 0) {
    const orderRev = new Map<string, number>();
    for (const r of ordersWithIds) orderRev.set(r.orderId!, (orderRev.get(r.orderId!) ?? 0) + r.revenue);
    orderCount = orderRev.size;
    const sumRev = Array.from(orderRev.values()).reduce((s, v) => s + v, 0);
    aov = orderCount > 0 ? round(sumRev / orderCount) : 0;
  }

  // Basket: co-occurrences within same orderId.
  const basket: BasketPair[] = [];
  if (ordersWithIds.length > 0) {
    const ordersToSkus = new Map<string, Set<string>>();
    for (const r of ordersWithIds) {
      const set = ordersToSkus.get(r.orderId!) ?? new Set<string>();
      set.add(r.sku);
      ordersToSkus.set(r.orderId!, set);
    }
    const totalOrders = ordersToSkus.size;
    const skuOrderCount = new Map<string, number>();
    for (const set of ordersToSkus.values()) for (const sku of set) skuOrderCount.set(sku, (skuOrderCount.get(sku) ?? 0) + 1);

    const pairCounts = new Map<string, number>();
    for (const set of ordersToSkus.values()) {
      const arr = Array.from(set).sort();
      for (let i = 0; i < arr.length; i++) {
        for (let j = i + 1; j < arr.length; j++) {
          const key = `${arr[i]}\x1f${arr[j]}`;
          pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
        }
      }
    }
    for (const [key, co] of pairCounts.entries()) {
      if (co < 3) continue;
      const [a, b] = key.split("\x1f");
      const pa = (skuOrderCount.get(a) ?? 0) / totalOrders;
      const pb = (skuOrderCount.get(b) ?? 0) / totalOrders;
      const pab = co / totalOrders;
      const confidence = pa > 0 ? pab / pa : 0;
      const lift = pb > 0 ? confidence / pb : 0;
      basket.push({ a, b, coOccurrences: co, confidence: round(confidence), lift: round(lift) });
    }
    basket.sort((x, y) => y.lift - x.lift || y.coOccurrences - x.coOccurrences);
  }

  return {
    totalRevenue: round(totalRevenue),
    uniqueSkus: skus.length,
    pareto80,
    bottomTail,
    top10: skus.slice(0, 10),
    bottom10: skus.slice(-10).reverse(),
    aov,
    orderCount,
    basket: basket.slice(0, 10),
  };
}

// ---------- Menu Engineering decisions ----------

export type MenuAction = "promote" | "reprice" | "remove" | "push_visibility";

export interface MenuDecisionProposal {
  sku: string;
  quadrant: "star" | "plow_horse" | "puzzle" | "dog";
  action: MenuAction;
  title: string;
  rationale: string;
  /** Projected monthly SAR impact (savings if dog removed; lift if promoted). */
  sarImpact: number;
  confidence: "low" | "medium" | "high";
}

/** Build decision proposals from sku stats and a menu-matrix classification.
 *  Each proposal quantifies expected SAR impact. */
export function proposeMenuDecisions(
  skus: SkuStat[],
  classification: Map<string, "star" | "plow_horse" | "puzzle" | "dog">,
): MenuDecisionProposal[] {
  const out: MenuDecisionProposal[] = [];
  for (const s of skus) {
    const q = classification.get(s.sku);
    if (!q) continue;
    if (q === "dog") {
      // Remove dog → assume saved cost = its cost (if any) over a typical month.
      const monthlyCost = s.marginAbs != null
        ? Math.max(0, s.revenue - s.marginAbs)
        : s.revenue * 0.3; // benchmark
      out.push({
        sku: s.sku,
        quadrant: q,
        action: "remove",
        title: `Remove low performer: ${s.sku}`,
        rationale: `${s.sku} has low volume and low margin. Pruning frees prep capacity and reduces ingredient cost.`,
        sarImpact: round(monthlyCost),
        confidence: "medium",
      });
    } else if (q === "plow_horse") {
      // Reprice: assume +5% price lift captures ~3% revenue (modest elasticity).
      const lift = s.revenue * 0.03;
      out.push({
        sku: s.sku,
        quadrant: q,
        action: "reprice",
        title: `Reprice plow-horse: ${s.sku}`,
        rationale: `High volume but thin margin. A small price increase or recipe re-cost should lift contribution.`,
        sarImpact: round(lift),
        confidence: "medium",
      });
    } else if (q === "puzzle") {
      // Push visibility: assume +20% volume lift on existing margin/share.
      const lift = (s.marginAbs ?? s.revenue * 0.3) * 0.2;
      out.push({
        sku: s.sku,
        quadrant: q,
        action: "push_visibility",
        title: `Promote puzzle item: ${s.sku}`,
        rationale: `High margin but low volume. Move on menu / staff push / bundle to lift sales.`,
        sarImpact: round(lift),
        confidence: "low",
      });
    } else if (q === "star") {
      // Protect star: bundle / upsell → assume +10% revenue.
      const lift = s.revenue * 0.1;
      out.push({
        sku: s.sku,
        quadrant: q,
        action: "promote",
        title: `Protect & bundle star: ${s.sku}`,
        rationale: `Top performer. Build combos and protect supply chain to defend revenue.`,
        sarImpact: round(lift),
        confidence: "high",
      });
    }
  }
  return out.sort((a, b) => b.sarImpact - a.sarImpact);
}
