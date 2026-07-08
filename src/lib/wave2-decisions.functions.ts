/**
 * Phase VI · Wave 2 — Decision generators.
 *
 * Promotes SKU / Supplier / Expense insights into rows in `decisions`
 * with quantified `expected_impact.sar`. Caller passes pre-computed
 * proposals (pure libs run client-side) so the server fn stays small.
 */

import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const proposalSchema = z.object({
  type: z.enum(["menu", "procurement_control", "cost_audit"]),
  title: z.string().min(1),
  action: z.string().min(1),
  rationale: z.string().min(1),
  sarImpact: z.number(),
  confidence: z.enum(["low", "medium", "high"]),
  source: z.string(),
  sourceKey: z.string().optional(),
  localeContext: z.enum(["ar", "en", "mixed", "unknown"]).optional(),
});

export type Wave2Proposal = z.infer<typeof proposalSchema>;

export const promoteWave2Proposals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { proposals: Wave2Proposal[] }) =>
    z.object({ proposals: z.array(proposalSchema).max(50) }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let created = 0;
    let skipped = 0;

    for (const p of data.proposals) {
      // Dedup: skip if a decision with the same title already exists in "proposed" or "todo" state.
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
            source: "wave2_intelligence",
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
