/**
 * Server-side audit logger for decision lifecycle events.
 * Writes immutable trail rows linked to decisions.id.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Input = z.object({
  decisionId: z.string().uuid(),
  phase: z.enum(["proposed", "applied", "dismissed", "measured", "promoted"]),
  inputSnapshot: z.record(z.string(), z.unknown()).optional(),
  logic: z.string().optional(),
  output: z.record(z.string(), z.unknown()).optional(),
});

export const logDecisionEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => Input.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase.from("audit_logs").insert({
      user_id: userId,
      action: `decision.${data.phase}`,
      action_type: `decision.${data.phase}`,
      entity_type: "decision",
      entity_id: data.decisionId,
      decision_id: data.decisionId,
      phase: data.phase,
      input_snapshot: (data.inputSnapshot ?? null) as never,
      logic_applied: data.logic ?? null,
      output_recommendation: (data.output ?? null) as never,
      success: true,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
