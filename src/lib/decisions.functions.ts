import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const DecisionInput = z.object({
  id: z.string(), // client-side stable key (e.g. "cons:VendorX")
  sessionId: z.string().uuid().optional().nullable(),
  type: z.enum(["consolidation", "payment-terms", "discount-renegotiation", "cashflow-defense"]),
  title: z.string().min(1),
  vendor: z.string().nullable().optional(),
  action: z.string().min(1),
  expectedImpact: z.object({
    monthlySavingsSAR: z.number(),
    marginDeltaPct: z.number(),
    cashFreedSAR: z.number(),
  }),
  tradeoffs: z.array(z.string()).default([]),
  confidence: z.enum(["high", "medium", "low"]).default("medium"),
  sourceWidgets: z.array(z.string()).default([]),
  baseline: z.record(z.string(), z.unknown()).default({}),
  localeContext: z.enum(["ar", "en", "mixed", "unknown"]).optional(),
});

export const listDecisions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { sessionId?: string | null }) => data)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let q = supabase.from("decisions").select("*").eq("user_id", userId).order("created_at", { ascending: false });
    if (data.sessionId) q = q.eq("session_id", data.sessionId);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const applyDecision = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => DecisionInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const projected = Math.max(data.expectedImpact.monthlySavingsSAR, data.expectedImpact.cashFreedSAR);
    if (data.confidence === "low" && projected >= 1000) {
      throw new Error("Low-confidence high-impact actions are suggestions until the data gaps are resolved.");
    }
    const { data: row, error } = await supabase
      .from("decisions")
      .upsert(
        {
          user_id: userId,
          session_id: data.sessionId ?? null,
          type: data.type,
          title: data.title,
          vendor: data.vendor ?? null,
          action: data.action,
          expected_impact: data.expectedImpact,
          tradeoffs: data.tradeoffs,
          confidence: data.confidence,
          status: "applied",
          applied_at: new Date().toISOString(),
          projected_savings_sar: projected,
          baseline_snapshot: JSON.parse(JSON.stringify(data.baseline)),
          source_widgets: data.sourceWidgets,
        locale_context: data.localeContext ?? "unknown",
        },
        { onConflict: "user_id,session_id,vendor,type", ignoreDuplicates: false },
      )
      .select()
      .maybeSingle();
    if (error) {
      // Fallback: no unique constraint matching → plain insert.
      const ins = await supabase.from("decisions").insert({
        user_id: userId,
        session_id: data.sessionId ?? null,
        type: data.type,
        title: data.title,
        vendor: data.vendor ?? null,
        action: data.action,
        expected_impact: data.expectedImpact,
        tradeoffs: data.tradeoffs,
        confidence: data.confidence,
        status: "applied",
        applied_at: new Date().toISOString(),
        projected_savings_sar: projected,
        baseline_snapshot: JSON.parse(JSON.stringify(data.baseline)),
        source_widgets: data.sourceWidgets,
          locale_context: data.localeContext ?? "unknown",
      }).select().maybeSingle();
      if (ins.error) throw new Error(ins.error.message);
      return ins.data;
    }
    return row;
  });

export const dismissDecision = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => d)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("decisions")
      .update({ status: "dismissed" })
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const promoteToInsight = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => DecisionInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const monthly = data.expectedImpact.monthlySavingsSAR;
    const projected = Math.max(monthly, data.expectedImpact.cashFreedSAR);
    if (data.confidence === "low" && projected >= 1000) {
      throw new Error("Low-confidence high-impact actions cannot be promoted until the data gaps are resolved.");
    }
    const impactStr = monthly > 0
      ? `~${Math.round(monthly).toLocaleString()} SAR/month`
      : data.expectedImpact.cashFreedSAR > 0
        ? `~${Math.round(data.expectedImpact.cashFreedSAR).toLocaleString()} SAR cash freed`
        : "Quantified impact pending";
    const { data: row, error } = await supabase.from("insights").insert({
      user_id: userId,
      analysis_session_id: data.sessionId ?? null,
      title: data.title,
      situation: data.vendor ? `Vendor: ${data.vendor}` : "Cross-vendor decision",
      recommendation: data.action,
      action: data.action,
      impact: impactStr,
      expected_outcome: impactStr,
      priority: data.confidence === "high" ? "high" : "medium",
      priority_score: data.confidence === "high" ? 9 : 7,
      effort: "quick_win",
      framework_category: "financial",
      confidence_score: data.confidence === "high" ? 90 : data.confidence === "medium" ? 70 : 50,
      data_sources: data.sourceWidgets,
      category: "decision",
      risk: data.tradeoffs.join(" · "),
      locale_context: data.localeContext ?? "unknown",
    } as never).select().maybeSingle();
    if (error) throw new Error(error.message);
    return row;
  });
