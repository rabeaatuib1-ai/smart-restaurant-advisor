/**
 * Phase VI · Wave 4 — Cross-Dataset Decision promoter.
 *
 * Accepts fused cross-signal decisions (computed client-side) and inserts
 * them into `decisions` with full explainability metadata.
 */

import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const signalSchema = z.object({
  kind: z.string(),
  entity: z.string(),
  sarImpact: z.number(),
  message: z.string(),
  datasets: z.array(z.string()),
});

const fusedSchema = z.object({
  id: z.string(),
  group: z.enum(["revenue", "cost", "risk"]),
  entity: z.string(),
  title: z.string().min(1),
  action: z.string().min(1),
  rationale: z.string().min(1),
  sarImpact: z.number(),
  priorityScore: z.number(),
  crossSignalWeight: z.number(),
  confidence: z.enum(["low", "medium", "high"]),
  datasetsUsed: z.array(z.string()),
  signals: z.array(signalSchema),
  localeContext: z.enum(["ar", "en", "mixed", "unknown"]).optional(),
});

export type FusedPromotePayload = z.infer<typeof fusedSchema>;

export const promoteWave4Decisions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { decisions: FusedPromotePayload[] }) =>
    z.object({ decisions: z.array(fusedSchema).max(20) }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let created = 0, skipped = 0;

    for (const d of data.decisions) {
      const { data: existing } = await supabase
        .from("decisions")
        .select("id")
        .eq("user_id", userId)
        .eq("title", d.title)
        .in("execution_status", ["todo", "in_progress"])
        .limit(1);
      if (existing && existing.length > 0) { skipped++; continue; }

      const typeMap: Record<typeof d.group, string> = {
        revenue: "cross_revenue",
        cost: "cross_cost",
        risk: "cross_risk",
      };

      const { error } = await supabase
        .from("decisions")
        .insert({
          user_id: userId,
          type: typeMap[d.group],
          title: d.title,
          action: d.action,
          confidence: d.confidence,
          status: "proposed",
          execution_status: "todo",
          expected_impact: { sar: d.sarImpact, summary: d.rationale, source: "cross_intelligence" },
          explanation: {
            source: "wave4_cross_intelligence",
            group: d.group,
            entity: d.entity,
            priority_score: d.priorityScore,
            cross_signal_weight: d.crossSignalWeight,
            datasets_used: d.datasetsUsed,
            signals: d.signals.map((s) => ({
              kind: s.kind,
              message: s.message,
              sar_impact: s.sarImpact,
              datasets: s.datasets,
            })),
            rationale: d.rationale,
            quantified_sar: d.sarImpact,
          },
          locale_context: d.localeContext ?? "unknown",
        } as never);
      if (!error) created++;
    }

    return { created, skipped, total: data.decisions.length };
  });
