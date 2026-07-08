/**
 * Wave 13.2 — Regression tests: AI ↔ Financial parity.
 *
 * Run with: `bun test src/lib/__tests__/unified-financial-model.test.ts`
 */

import { describe, expect, it } from "bun:test";
import { buildUnifiedFinancialModel } from "../unified-financial-model";
import { detectDataType } from "../data-type-detector";
import { normalizeSku } from "../product-mapping";
import type { DatasetRecord } from "../dataset-aggregator";

function ds(id: string, tag: string | undefined, rows: unknown[]): DatasetRecord {
  return {
    id,
    name: id,
    created_at: new Date().toISOString(),
    // deliberately mimic real Supabase row shape
    summary: {
      rowCount: rows.length,
      tags: tag ? { data_type: tag as never, temporal_range: "monthly" as never } : undefined,
      fnb: {
        mappedColumns: {
          date: "date", item: "item", quantity: "qty",
          revenue: "revenue", cost: "cost", procurement: null,
          vendor: null, discount: null, dueDate: null, paymentDate: null, profit: null,
        },
      } as never,
    } as never,
    parsed_data: rows as never,
    source_priority: 50,
  };
}

const salesRows = [
  { date: "2026-01-01", item: "Burger Deluxe", quantity: 10, revenue: 500, cost: null, profit: null },
  { date: "2026-01-02", item: "Fries",         quantity: 20, revenue: 200, cost: null, profit: null },
  { date: "2026-01-03", item: "Burger Deluxe", quantity: 5,  revenue: 250, cost: null, profit: null },
];

// Cost file uses different casing / whitespace on purpose — must still match.
const costRows = [
  { date: "2026-01-01", item: "burger deluxe ", quantity: null, revenue: null, cost: 20, profit: null },
  { date: "2026-01-02", item: "FRIES",          quantity: null, revenue: null, cost: 5,  profit: null },
];

describe("detectDataType", () => {
  it("classifies revenue+qty+item as sales (high confidence)", () => {
    const res = detectDataType(
      { revenue: "revenue", quantity: "qty", item: "item" },
      salesRows as never,
    );
    expect(res.suggested).toBe("sales");
    expect(res.confidence).toBe("high");
  });

  it("classifies cost-only per item as cogs", () => {
    const res = detectDataType(
      { cost: "cost", item: "item" },
      costRows as never,
    );
    expect(res.suggested).toBe("cogs");
  });
});

describe("normalizeSku", () => {
  it("case-folds, trims, and strips punctuation", () => {
    expect(normalizeSku("Burger Deluxe")).toBe(normalizeSku("burger deluxe "));
    expect(normalizeSku("BURGER-DELUXE")).toBe(normalizeSku("burger deluxe"));
  });
});

describe("buildUnifiedFinancialModel", () => {
  const opts = { from: null, branchId: "all" };

  it("sales-only file produces Revenue > 0", () => {
    const model = buildUnifiedFinancialModel([ds("s1", "sales", salesRows)], opts);
    expect(model.revenue).toBe(950);
    expect(model.hasSales).toBe(true);
    expect(model.quantity).toBe(35);
    expect(model.topProducts[0].item).toBe("Burger Deluxe");
  });

  it("re-classifies legacy 'other'-tagged datasets so Revenue is not zero", () => {
    // Simulates a dataset uploaded before Wave 13.2 detection existed.
    const model = buildUnifiedFinancialModel([ds("s1", "other", salesRows)], opts);
    expect(model.revenue).toBe(950);
    expect(model.hasSales).toBe(true);
  });

  it("cost + sales files produce non-zero COGS and margin", () => {
    const model = buildUnifiedFinancialModel(
      [ds("s1", "sales", salesRows), ds("c1", "cogs", costRows)],
      opts,
    );
    expect(model.cogs).toBeGreaterThan(0);
    expect(model.grossProfit).toBe(model.revenue - model.cogs);
    expect(model.grossMarginPct).toBeGreaterThan(0);
  });

  it("normalized product mapping matches near-duplicate SKUs", () => {
    const model = buildUnifiedFinancialModel(
      [ds("s1", "sales", salesRows), ds("c1", "cogs", costRows)],
      opts,
    );
    // 2 unique sales SKUs, both matched by normalized cost SKUs → 100%
    expect(model.mapping.totalSalesSkus).toBe(2);
    expect(model.mapping.matched).toBe(2);
    expect(model.coverage.costPct).toBe(100);
  });

  it("AI ↔ Financial parity: top product share matches raw aggregate", () => {
    const model = buildUnifiedFinancialModel([ds("s1", "sales", salesRows)], opts);
    const top = model.topProducts[0];
    const share = top.revenue / model.revenue;
    // Burger Deluxe = 750 / 950 ≈ 79% — matches what the AI panel would report.
    expect(Math.round(share * 100)).toBe(79);
  });
});
