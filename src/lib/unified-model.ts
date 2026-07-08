/**
 * Phase VI · Wave 1 — Unified Financial Model linkage map.
 *
 * Pure helpers that introspect available datasets and report which "kinds"
 * of the unified model are present, missing, or linked. Drives the
 * <UnifiedDataMap /> visual on the dashboard.
 */

import type { DatasetRecord, DataType } from "./dataset-aggregator";

export type FactKind =
  | "sales"
  | "purchases"
  | "expenses"
  | "cogs"
  | "sku_sales"
  | "waste"
  | "trial_balance"
  | "balance_sheet"
  | "invoice";

const DATA_TYPE_TO_KIND: Partial<Record<DataType, FactKind>> = {
  sales: "sales",
  menu_sales: "sku_sales",
  cogs: "cogs",
  procurement: "purchases",
  expenses: "expenses",
  waste: "waste",
};

export interface KindStatus {
  kind: FactKind;
  present: boolean;
  rowCount: number;
  datasetIds: string[];
}

export interface LinkStatus {
  from: FactKind;
  to: FactKind;
  linked: boolean;
  note: string;
}

export interface UnifiedModelMap {
  kinds: KindStatus[];
  links: LinkStatus[];
  /** 0..1 — share of unified-model surface area we have data for. */
  coverage: number;
}

const ALL_KINDS: FactKind[] = [
  "sales", "purchases", "expenses", "cogs",
  "sku_sales", "waste", "trial_balance", "balance_sheet", "invoice",
];

const CORE_LINKS: Omit<LinkStatus, "linked" | "note">[] = [
  { from: "sales", to: "cogs" },
  { from: "sales", to: "sku_sales" },
  { from: "purchases", to: "cogs" },
  { from: "purchases", to: "waste" },
  { from: "expenses", to: "trial_balance" },
];

export function buildUnifiedModelMap(datasets: DatasetRecord[]): UnifiedModelMap {
  const tally = new Map<FactKind, KindStatus>();
  for (const k of ALL_KINDS) {
    tally.set(k, { kind: k, present: false, rowCount: 0, datasetIds: [] });
  }
  for (const ds of datasets) {
    const dt = ds.summary?.tags?.data_type;
    if (!dt) continue;
    const kind = DATA_TYPE_TO_KIND[dt];
    if (!kind) continue;
    const t = tally.get(kind)!;
    t.present = true;
    t.rowCount += ds.summary?.rowCount ?? 0;
    t.datasetIds.push(ds.id);
  }

  const kinds = Array.from(tally.values());
  const present = new Set(kinds.filter((k) => k.present).map((k) => k.kind));

  const links: LinkStatus[] = CORE_LINKS.map((l) => {
    const linked = present.has(l.from) && present.has(l.to);
    let note: string;
    if (linked) {
      note = "Linked";
    } else if (!present.has(l.from) && !present.has(l.to)) {
      note = "Both missing";
    } else if (!present.has(l.from)) {
      note = `${l.from} missing`;
    } else {
      note = `${l.to} missing`;
    }
    return { ...l, linked, note };
  });

  const trackedCoverage = kinds.filter((k) => k.kind !== "trial_balance" && k.kind !== "balance_sheet" && k.kind !== "invoice");
  const coverage = trackedCoverage.length === 0
    ? 0
    : trackedCoverage.filter((k) => k.present).length / trackedCoverage.length;

  return { kinds, links, coverage: Math.round(coverage * 100) / 100 };
}

export const KIND_LABELS_EN: Record<FactKind, string> = {
  sales: "Sales",
  purchases: "Purchases",
  expenses: "Expenses",
  cogs: "COGS",
  sku_sales: "SKU Sales",
  waste: "Waste",
  trial_balance: "Trial Balance",
  balance_sheet: "Balance Sheet",
  invoice: "Invoices",
};

export const KIND_LABELS_AR: Record<FactKind, string> = {
  sales: "المبيعات",
  purchases: "المشتريات",
  expenses: "المصروفات",
  cogs: "تكلفة المبيعات",
  sku_sales: "مبيعات الأصناف",
  waste: "الهدر",
  trial_balance: "ميزان المراجعة",
  balance_sheet: "الميزانية العمومية",
  invoice: "الفواتير",
};
