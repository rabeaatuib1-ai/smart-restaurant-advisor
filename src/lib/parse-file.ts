import * as XLSX from "xlsx";
import { detectAnomalies, type Anomaly } from "./anomalies";
import { computeFnbKpis } from "./metrics";
import { detectDataType, type DetectionResult } from "./data-type-detector";

export interface NormalizedRow {
  date: string | null;
  item: string | null;
  quantity: number | null;
  revenue: number | null;
  cost: number | null;
  profit: number | null;
  procurement: number | null;
  vendor: string | null;
  discount: number | null;
  dueDate: string | null;
  paymentDate: string | null;
}

export interface ParsedFile {
  rows: Record<string, unknown>[];
  normalized: NormalizedRow[];
  summary: {
    columns: string[];
    rowCount: number;
    numericTotals: Record<string, number>;
    anomalies: Anomaly[];
    kpis: ReturnType<typeof computeFnbKpis>;
    detection: DetectionResult;
    fnb: {
      totalRevenue: number;
      totalCost: number;
      totalProfit: number;
      totalQuantity: number;
      totalProcurement: number;
      uniqueItems: number;
      dateRange: { from: string | null; to: string | null };
      topItems: { item: string; revenue: number; quantity: number }[];
      mappedColumns: Record<keyof NormalizedRow, string | null>;
    };
  };
}

// Bilingual AR/EN aliases for the canonical F&B schema.
// Extended with vendor / credit-terms / discount fields so the Strategic
// Analytics engine can score vendors and forecast cash flow.
const ALIASES: Record<keyof NormalizedRow, string[]> = {
  date: ["date", "day", "datetime", "order_date", "invoice_date", "bill_date", "التاريخ", "تاريخ", "اليوم", "تاريخ الفاتورة"],
  item: ["item", "product", "menu_item", "name", "dish", "sku", "description", "الصنف", "المنتج", "اسم", "الطبق", "البيان", "الوصف"],
  quantity: ["quantity", "qty", "count", "units", "sold", "الكمية", "العدد"],
  revenue: ["revenue", "sales", "total", "amount", "price", "gross", "grand_total", "المجموع", "الإجمالي", "الاجمالي", "الإيرادات", "المبيعات", "الإيراد", "السعر", "إجمالي"],
  cost: ["cost", "cogs", "expense", "cost_of_goods", "cost_of_goods_sold", "التكلفة", "التكاليف"],
  profit: ["profit", "margin", "net", "net_amount", "الربح", "صافي", "الصافي"],
  procurement: ["procurement", "purchases", "purchase", "purchase_cost", "supplier_cost", "supplier_spend", "inventory_cost", "raw_materials", "procurement_cost", "bill_total", "المشتريات", "مشتريات", "تكلفة الشراء", "موردين", "قيمة الفاتورة"],
  vendor: ["vendor", "supplier", "partner", "vendor_name", "supplier_name", "المورد", "الموردين", "اسم المورد", "الشريك", "المورّد"],
  discount: ["discount", "discount_amount", "discount_pct", "discount_percent", "rebate", "الخصم", "نسبة الخصم", "قيمة الخصم"],
  dueDate: ["due_date", "duedate", "maturity", "maturity_date", "payment_due", "تاريخ الاستحقاق", "الاستحقاق"],
  paymentDate: ["payment_date", "paid_date", "settlement_date", "paid_on", "تاريخ الدفع", "تاريخ السداد"],
};

function normKey(s: string): string {
  return s.toString().toLowerCase().replace(/[\s_\-]+/g, "").trim();
}

function buildColumnMap(columns: string[]): Record<keyof NormalizedRow, string | null> {
  const map: Record<keyof NormalizedRow, string | null> = {
    date: null, item: null, quantity: null, revenue: null, cost: null, profit: null, procurement: null,
    vendor: null, discount: null, dueDate: null, paymentDate: null,
  };
  for (const field of Object.keys(ALIASES) as (keyof NormalizedRow)[]) {
    const aliases = ALIASES[field].map(normKey);
    const match = columns.find((c) => aliases.includes(normKey(c)));
    if (match) map[field] = match;
  }
  return map;
}

function toNumber(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d.\-]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function toDateString(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (typeof v === "number") {
    // Excel serial date
    const d = XLSX.SSF.parse_date_code(v);
    if (d) return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? String(v) : d.toISOString().slice(0, 10);
}

export async function parseFile(file: File): Promise<ParsedFile> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error("No sheet found");
  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });

  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  const numericTotals: Record<string, number> = {};
  for (const col of columns) {
    let sum = 0;
    let isNumeric = true;
    for (const r of rows.slice(0, 500)) {
      const v = r[col];
      if (v == null || v === "") continue;
      const n = typeof v === "number" ? v : Number(v);
      if (Number.isNaN(n)) { isNumeric = false; break; }
      sum += n;
    }
    if (isNumeric && sum !== 0) numericTotals[col] = Math.round(sum * 100) / 100;
  }

  // Normalize to canonical F&B schema
  const mappedColumns = buildColumnMap(columns);
  const normalized: NormalizedRow[] = rows.map((r) => {
    const revenue = mappedColumns.revenue ? toNumber(r[mappedColumns.revenue]) : null;
    const cost = mappedColumns.cost ? toNumber(r[mappedColumns.cost]) : null;
    const profit = mappedColumns.profit
      ? toNumber(r[mappedColumns.profit])
      : revenue != null && cost != null ? Math.round((revenue - cost) * 100) / 100 : null;
    const procurement = mappedColumns.procurement ? toNumber(r[mappedColumns.procurement]) : null;
    return {
      date: mappedColumns.date ? toDateString(r[mappedColumns.date]) : null,
      item: mappedColumns.item ? (r[mappedColumns.item] == null ? null : String(r[mappedColumns.item])) : null,
      quantity: mappedColumns.quantity ? toNumber(r[mappedColumns.quantity]) : null,
      revenue,
      cost,
      profit,
      procurement,
      vendor: mappedColumns.vendor ? (r[mappedColumns.vendor] == null ? null : String(r[mappedColumns.vendor])) : null,
      discount: mappedColumns.discount ? toNumber(r[mappedColumns.discount]) : null,
      dueDate: mappedColumns.dueDate ? toDateString(r[mappedColumns.dueDate]) : null,
      paymentDate: mappedColumns.paymentDate ? toDateString(r[mappedColumns.paymentDate]) : null,
    };
  });

  // F&B aggregates
  let totalRevenue = 0, totalCost = 0, totalProfit = 0, totalQuantity = 0, totalProcurement = 0;
  const itemAgg = new Map<string, { revenue: number; quantity: number }>();
  const dates: string[] = [];
  for (const n of normalized) {
    if (n.revenue) totalRevenue += n.revenue;
    if (n.cost) totalCost += n.cost;
    if (n.profit) totalProfit += n.profit;
    if (n.quantity) totalQuantity += n.quantity;
    if (n.procurement) totalProcurement += n.procurement;
    if (n.date) dates.push(n.date);
    if (n.item) {
      const cur = itemAgg.get(n.item) ?? { revenue: 0, quantity: 0 };
      cur.revenue += n.revenue ?? 0;
      cur.quantity += n.quantity ?? 0;
      itemAgg.set(n.item, cur);
    }
  }
  const topItems = Array.from(itemAgg.entries())
    .map(([item, v]) => ({ item, revenue: Math.round(v.revenue * 100) / 100, quantity: v.quantity }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 10);
  dates.sort();

  const anomalies = detectAnomalies(normalized);
  const totals = {
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    totalCost: Math.round(totalCost * 100) / 100,
    totalProfit: Math.round(totalProfit * 100) / 100,
    totalQuantity,
    totalProcurement: Math.round(totalProcurement * 100) / 100,
  };

  return {
    rows: rows.slice(0, 2000),
    normalized: normalized.slice(0, 2000),
    summary: {
      columns,
      rowCount: rows.length,
      numericTotals,
      anomalies,
      kpis: computeFnbKpis(totals),
      detection: detectDataType(mappedColumns, normalized),
      fnb: {
        ...totals,
        uniqueItems: itemAgg.size,
        dateRange: { from: dates[0] ?? null, to: dates[dates.length - 1] ?? null },
        topItems,
        mappedColumns,
      },
    },
  };
}
