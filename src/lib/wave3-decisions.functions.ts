/**
 * Phase VI · Wave 3 — Decision generators for Trial Balance anomalies,
 * Balance Sheet liability pressure, and Waste / Leakage proposals.
 *
 * Mirrors the Wave 2 shape: server fn accepts pre-computed proposals and
 * dedupes against existing open decisions before inserting.
 */

import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const proposalSchema = z.object({
  type: z.enum(["financial_anomaly", "liquidity_risk", "waste_control"]),
  title: z.string().min(1),
  action: z.string().min(1),
  rationale: z.string().min(1),
  sarImpact: z.number(),
  confidence: z.enum(["low", "medium", "high"]),
  source: z.string(),
  sourceKey: z.string().optional(),
  localeContext: z.enum(["ar", "en", "mixed", "unknown"]).optional(),
});

export type Wave3Proposal = z.infer<typeof proposalSchema>;

export const promoteWave3Proposals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { proposals: Wave3Proposal[] }) =>
    z.object({ proposals: z.array(proposalSchema).max(50) }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let created = 0;
    let skipped = 0;

    for (const p of data.proposals) {
      const { data: existing } = await supabase
        .from("decisions")
        .select("id")
        .eq("user_id", userId)
        .eq("title", p.title)
        .in("execution_status", ["todo", "in_progress"])
        .limit(1);
      if (existing && existing.length > 0) { skipped++; continue; }

      const { error } = await supabase
        .from("decisions")
        .insert({
          user_id: userId,
          type: p.type,
          title: p.title,
          action: p.action,
          confidence: p.confidence,
          status: "proposed",
          execution_status: "todo",
          expected_impact: { sar: p.sarImpact, summary: p.rationale, source: p.source },
          explanation: {
            source: "wave3_financial_control",
            engine: p.source,
            sourceKey: p.sourceKey,
            rationale: p.rationale,
            quantified_sar: p.sarImpact,
          },
          locale_context: p.localeContext ?? "unknown",
        } as never);
      if (!error) created++;
    }

    return { created, skipped, total: data.proposals.length };
  });
