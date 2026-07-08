import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { evaluateRules, type FinancialRule, type RuleEvalRow, type RuleType } from "./rule-engine";

const RunInput = z.object({
  datasetId: z.string().uuid().optional().nullable(),
  locale: z.enum(["ar", "en"]).optional(),
});

export const runRulesForUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => RunInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: rules, error: rulesErr } = await supabase
      .from("financial_rules")
      .select("id,rule_type,name,enabled,params,severity")
      .eq("user_id", userId);
    if (rulesErr) throw new Error(rulesErr.message);
    const activeRules = (rules ?? []).filter((r) => r.enabled) as unknown as FinancialRule[];
    if (!activeRules.length) return { hits: 0, datasets: 0, autoDecisions: 0 };

    const ruleSeverityById = new Map<string, string>();
    for (const r of rules ?? []) ruleSeverityById.set(r.id, (r as { severity?: string }).severity ?? "medium");

    let q = supabase
      .from("datasets")
      .select("id,parsed_data")
      .eq("user_id", userId)
      .is("deleted_at", null);
    if (data.datasetId) q = q.eq("id", data.datasetId);

    const { data: datasets, error: dsErr } = await q;
    if (dsErr) throw new Error(dsErr.message);

    let totalHits = 0;
    let datasetCount = 0;
    let autoDecisions = 0;

    for (const ds of datasets ?? []) {
      const rows = Array.isArray(ds.parsed_data) ? (ds.parsed_data as unknown as RuleEvalRow[]) : [];
      if (!rows.length) continue;
      datasetCount++;
      const hits = evaluateRules(rows, activeRules, ds.id);
      if (!hits.length) continue;

      const payload = hits.map((h) => {
        const ruleSev = ruleSeverityById.get(h.rule_id) ?? "medium";
        // Rule-level severity overrides hit-level when stronger
        const sevRank: Record<string, number> = { low: 1, info: 1, medium: 2, warning: 2, high: 3, critical: 4 };
        const effectiveSev = (sevRank[ruleSev] ?? 2) >= (sevRank[h.severity] ?? 2) ? ruleSev : h.severity;
        return {
          user_id: userId,
          dataset_id: ds.id,
          rule_id: h.rule_id,
          persona: "finance",
          category: h.rule_type,
          severity: effectiveSev,
          title: h.title,
          message: h.message,
          metric_value: h.metric_value,
          threshold: h.threshold,
          suggested_action: h.suggested_action,
          suggested_delta: JSON.parse(JSON.stringify(h.context)),
          status: h.rule_type === "outlier_approval" ? "approval_required" : "open",
          dedup_key: h.dedup_key,
          locale_context: data.locale ?? "unknown",
        };
      });

      const { error: insErr, count } = await supabase
        .from("alerts")
        .upsert(payload as never, { onConflict: "dedup_key", count: "exact", ignoreDuplicates: true });
      if (insErr) throw new Error(insErr.message);
      totalHits += count ?? hits.length;

      // Auto-create decisions for high/critical severity alerts that don't yet have one
      const { data: highAlerts } = await supabase
        .from("alerts")
        .select("id,title,message,severity,category,suggested_action,auto_created_decision_id")
        .eq("user_id", userId)
        .eq("dataset_id", ds.id)
        .in("severity", ["high", "critical"])
        .is("auto_created_decision_id", null);

      for (const alert of highAlerts ?? []) {
        const { data: newDecision, error: decErr } = await supabase
          .from("decisions")
          .insert({
            user_id: userId,
            type: alert.category === "vat_mismatch" ? "compliance" : "procurement_control",
            title: alert.title,
            action: alert.suggested_action ?? "Review and resolve",
            confidence: alert.severity === "critical" ? "high" : "medium",
            status: "proposed",
            execution_status: "todo",
            expected_impact: { summary: alert.message, source: "rule_auto" },
            explanation: { source: "rule_engine_auto", rule_alert_id: alert.id, severity: alert.severity },
            locale_context: data.locale ?? "unknown",
          } as never)
          .select("id")
          .single();
        if (decErr || !newDecision) continue;
        await supabase
          .from("alerts")
          .update({ auto_created_decision_id: newDecision.id } as never)
          .eq("id", alert.id);
        autoDecisions++;
      }
    }

    return { hits: totalHits, datasets: datasetCount, rules: activeRules.length, autoDecisions };
  });

export const updateRule = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; enabled?: boolean; params?: Record<string, number>; severity?: "low" | "medium" | "high" | "critical" }) => d)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const patch: { enabled?: boolean; params?: Record<string, number>; severity?: string } = {};
    if (typeof data.enabled === "boolean") patch.enabled = data.enabled;
    if (data.params) patch.params = data.params;
    if (data.severity) patch.severity = data.severity;
    const { error } = await supabase
      .from("financial_rules")
      .update(patch as never)
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export type AlertRow = {
  id: string;
  title: string;
  message: string;
  severity: string;
  category: string;
  status: string;
  metric_value: number | null;
  threshold: number | null;
  suggested_action: string | null;
  rule_id: string | null;
  created_at: string;
};

export const listPendingApprovals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data, error } = await supabase
      .from("alerts")
      .select("id,title,message,severity,category,status,metric_value,threshold,suggested_action,rule_id,created_at")
      .eq("user_id", userId)
      .eq("status", "approval_required")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    const sevRank: Record<string, number> = { critical: 4, high: 3, warning: 2, medium: 2, info: 1, low: 1 };
    return ((data ?? []) as AlertRow[]).sort((a, b) => (sevRank[b.severity] ?? 0) - (sevRank[a.severity] ?? 0));
  });

export const decideAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string; decision: "approve" | "reject" }) => d)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const status = data.decision === "approve" ? "approved" : "rejected";
    const { error } = await supabase
      .from("alerts")
      .update({ status })
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true, status };
  });

export const listRules = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data, error } = await supabase
      .from("financial_rules")
      .select("id,name,rule_type,enabled,params,severity")
      .eq("user_id", userId)
      .order("rule_type");
    if (error) throw new Error(error.message);
    return (data ?? []) as Array<{
      id: string;
      name: string;
      rule_type: RuleType;
      enabled: boolean;
      severity: "low" | "medium" | "high" | "critical";
      params: Record<string, number>;
    }>;
  });
