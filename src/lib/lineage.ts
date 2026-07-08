/**
 * Data lineage recorder. Every ingested file/api pull writes a row to
 * `data_lineage` linking source → dataset → derived metrics, so a chart can
 * be traced back to the exact source file or API.
 */
import { supabase } from "@/integrations/supabase/client";
import type { DataType } from "@/lib/dataset-aggregator";

export type SourceSystem =
  | "upload"
  | "pos"
  | "accounting"
  | "odoo"
  | "sql"
  | "manual"
  | "api";

export interface LineageEntry {
  user_id: string;
  dataset_id?: string | null;
  source_file: string | null;
  source_system: SourceSystem;
  data_type: DataType;
  metric_keys: string[];
  row_count: number;
  column_mapping?: Record<string, string | null> | null;
  notes?: string | null;
}

/** Best-effort write. Failures are logged, never thrown. */
export async function recordLineage(entry: LineageEntry): Promise<void> {
  try {
    const { error } = await supabase.from("data_lineage").insert({
      user_id: entry.user_id,
      dataset_id: entry.dataset_id ?? null,
      source_file: entry.source_file,
      source_system: entry.source_system,
      data_type: entry.data_type,
      metric_keys: entry.metric_keys,
      row_count: entry.row_count,
      column_mapping: (entry.column_mapping ?? {}) as never,
      notes: entry.notes ?? null,
    });
    if (error) console.warn("[lineage] write failed:", error.message);
  } catch (e) {
    console.warn("[lineage] threw:", e);
  }
}

/** Derive which canonical metrics a dataset feeds, based on its data_type. */
export function metricKeysForDataType(dt: DataType): string[] {
  switch (dt) {
    case "sales":      return ["revenue", "quantity", "gross_profit", "gross_margin_pct"];
    case "menu_sales": return ["revenue", "quantity", "top_items", "menu_mix"];
    case "expenses":   return ["cost", "food_cost_ratio_pct"];
    case "waste":      return ["waste_cost", "waste_rate_pct"];
    case "inventory":  return ["inventory_on_hand", "turnover"];
    case "cogs":       return ["cost", "food_cost_ratio_pct", "gross_margin_pct"];
    case "procurement": return ["cost", "procurement_spend", "supplier_drift"];
    case "other":      return [];
  }
}

/** Default source priority for the conflict-resolution engine. */
export function defaultPriority(src: SourceSystem): number {
  switch (src) {
    case "pos":        return 90;
    case "accounting": return 85;
    case "odoo":       return 80;
    case "api":        return 70;
    case "sql":        return 60;
    case "upload":     return 50;
    case "manual":     return 30;
  }
}
