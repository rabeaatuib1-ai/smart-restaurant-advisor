/**
 * Wave 13.2 — Unified Financial Model.
 *
 * The single read path every dashboard / KPI / command panel should call.
 * Thin wrapper over the existing `aggregate()` + `computeCostCoverage()` +
 * `buildMappingReport()` so we don't fork logic — the goal is one canonical
 * shape, not new math.
 *
 * Import surface:
 *   import { buildUnifiedFinancialModel } from "@/lib/unified-financial-model";
 */

import { aggregate, type DatasetRecord, type PersonaKpis, type DataType } from "./dataset-aggregator";
import { computeCostCoverage } from "./cost-coverage";
import { buildMappingReport, normalizeSku, type MappingReport } from "./product-mapping";
import { detectDataType } from "./data-type-detector";

export interface UnifiedFinancialModel {
  revenue: number;
  cogs: number;
  operatingExpenses: number;
  grossProfit: number;
  grossMarginPct: number;
  quantity: number;
  avgSellingPrice: number;
  hasSales: boolean;
  hasCogs: boolean;
  topProducts: { item: string; revenue: number; quantity: number }[];
  timeseries: { date: string; revenue: number; cost: number; profit: number }[];
  coverage: {
    revenuePct: number;
    costPct: number;
    mappingPct: number;
  };
  mapping: MappingReport;
  integrity: {
    totalRows: number;
    importedRows: number;
    duplicateRows: number;
    missingRequired: number;
    invalidValues: number;
    aiReadinessScore: number; // 0..100
    datasetsInModel: number;
    datasetsExcluded: number;
    byDataType: Record<DataType, number>;
  };
  raw: PersonaKpis;
}

export interface BuildOpts {
  from: Date | null;
  branchId: string;
}

const SALE_TYPES: ReadonlySet<DataType> = new Set(["sales", "menu_sales"]);
const COST_TYPES: ReadonlySet<DataType> = new Set(["cogs", "procurement"]);

function resolvedType(ds: DatasetRecord): DataType {
  const tag = ds.summary?.tags?.data_type;
  if (tag && tag !== "other") return tag;
  const rows = Array.isArray(ds.parsed_data) ? ds.parsed_data : [];
  const mapped = (ds.summary as unknown as { fnb?: { mappedColumns?: Record<string, string | null> } } | null)?.fnb?.mappedColumns ?? {};
  const det = detectDataType(mapped, rows as never);
  return det.confidence === "low" ? (tag ?? "other") : det.suggested;
}

export function buildUnifiedFinancialModel(
  datasets: DatasetRecord[],
  opts: BuildOpts,
): UnifiedFinancialModel {
  const kpis = aggregate(datasets, opts);

  // Coverage: use the SKU-based cost coverage report which now honours the
  // normalized product mapping.
  const cov = computeCostCoverage(datasets);

  // Mapping report: derive sales / cost SKU sets directly from parsed rows,
  // honouring the resolved (post-detection) data_type.
  const salesSkus = new Set<string>();
  const costSkus = new Set<string>();
  let totalRows = 0;
  let importedRows = 0;
  let dupRows = 0;
  let missingReq = 0;
  let invalidVals = 0;
  const seen = new Set<string>();
  let inModel = 0;
  let excluded = 0;

  for (const ds of datasets) {
    const dt = resolvedType(ds);
    if (dt === "other") excluded++;
    else inModel++;
    const rows = Array.isArray(ds.parsed_data) ? ds.parsed_data : [];
    totalRows += rows.length;
    for (const r of rows) {
      const item = r.item != null ? String(r.item) : "";
      const key = `${dt}::${r.date ?? ""}::${normalizeSku(item)}`;
      if (item && seen.has(key)) { dupRows++; continue; }
      if (item) seen.add(key);
      importedRows++;
      if (!r.date) missingReq++;
      const numFields = [r.revenue, r.cost, (r as { procurement?: number | null }).procurement, r.quantity];
      for (const v of numFields) if (v != null && !Number.isFinite(v)) invalidVals++;
      if (!item) continue;
      if (SALE_TYPES.has(dt)) salesSkus.add(item);
      if (COST_TYPES.has(dt)) costSkus.add(item);
    }
  }

  const mapping = buildMappingReport(salesSkus, costSkus);

  const revenue = kpis.revenue;
  const cogs = kpis.cost;
  const quantity = kpis.quantity;
  const grossProfit = revenue - cogs;
  const grossMarginPct = revenue > 0 ? Math.round((grossProfit / revenue) * 1000) / 10 : 0;
  const avgSellingPrice = quantity > 0 ? Math.round((revenue / quantity) * 100) / 100 : 0;

  const revenuePct = revenue > 0 ? 100 : 0;
  const costPct = Math.round(cov.coveragePct * 10) / 10;
  const mappingPct = mapping.mappingPct;

  // AI readiness: weighted composite. Everything users complain about should
  // move this number.
  const aiReadinessScore = Math.round(
    revenuePct * 0.35 +
    costPct * 0.30 +
    mappingPct * 0.15 +
    (100 - Math.min(100, (dupRows / Math.max(1, totalRows)) * 100)) * 0.10 +
    (100 - Math.min(100, (missingReq / Math.max(1, totalRows)) * 100)) * 0.10,
  );

  return {
    revenue,
    cogs,
    operatingExpenses: kpis.operatingExpenses,
    grossProfit,
    grossMarginPct,
    quantity,
    avgSellingPrice,
    hasSales: revenue > 0,
    hasCogs: cogs > 0,
    topProducts: kpis.topItems,
    timeseries: kpis.timeseries,
    coverage: { revenuePct, costPct, mappingPct },
    mapping,
    integrity: {
      totalRows,
      importedRows,
      duplicateRows: dupRows,
      missingRequired: missingReq,
      invalidValues: invalidVals,
      aiReadinessScore,
      datasetsInModel: inModel,
      datasetsExcluded: excluded,
      byDataType: kpis.byDataType,
    },
    raw: kpis,
  };
}
