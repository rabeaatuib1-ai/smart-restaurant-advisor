/**
 * generateAlerts — evaluate current aggregated KPIs (optionally scoped to one
 * dataset) and upsert candidate alerts. Idempotent via dedup_key.
 */
import { supabase } from "@/integrations/supabase/client";
import { aggregate, type DatasetRecord } from "./dataset-aggregator";
import { evaluateAlerts } from "./alerts";

export async function generateAlerts(opts: {
  userId: string;
  datasetId?: string | null;
  locale: "ar" | "en";
}): Promise<{ inserted: number; total: number }> {
  const { userId, datasetId = null, locale } = opts;

  const { data: rows, error } = await supabase
    .from("datasets")
    .select("id,name,created_at,summary,parsed_data,source_priority,source_system")
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const datasets = (rows ?? []) as unknown as DatasetRecord[];

  const scope = datasetId ? datasets.filter((d) => d.id === datasetId) : datasets;
  if (scope.length === 0) return { inserted: 0, total: 0 };

  const kpis = aggregate(scope, { from: null, branchId: "all" });
  const candidates = evaluateAlerts({ kpis, datasetId, locale });
  if (candidates.length === 0) return { inserted: 0, total: 0 };

  const payload = candidates.map((c) => ({
    user_id: userId,
    dataset_id: datasetId,
    persona: c.persona,
    category: c.category,
    severity: c.severity,
    title: c.title,
    message: c.message,
    metric_value: c.metric_value,
    threshold: c.threshold,
    suggested_action: c.suggested_action,
    suggested_delta: c.suggested_delta as never,
    dedup_key: c.dedup_key,
    status: "open" as const,
    locale_context: locale,
  }));

  // Upsert by (user_id, dedup_key) → re-opens existing alerts with fresh values
  const { data: upserted, error: upErr } = await supabase
    .from("alerts")
    .upsert(payload, { onConflict: "user_id,dedup_key" })
    .select("id");
  if (upErr) throw upErr;

  return { inserted: upserted?.length ?? 0, total: candidates.length };
}
