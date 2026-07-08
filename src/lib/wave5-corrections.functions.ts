/**
 * Phase VI · Wave 5.1 — User correction persistence.
 *
 * Two endpoints:
 *  - recordCorrection: stores a user's override on an AI suggestion
 *    (anomaly confirm/reject, expense classification override).
 *  - listCorrections: returns the user's correction history (for the
 *    learning loop / future model fine-tuning).
 */

import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type CorrectionKind = "anomaly_validation" | "expense_classification";
export type CorrectionDecision = "confirm" | "reject" | "override";

export interface CorrectionInput {
  kind: CorrectionKind;
  entity_type: string;
  entity_id: string;
  decision: CorrectionDecision;
  original: Record<string, unknown>;
  corrected: Record<string, unknown>;
  confidence?: number;
  reason?: string;
}

function validate(input: unknown): CorrectionInput {
  if (!input || typeof input !== "object") throw new Error("invalid input");
  const i = input as Record<string, unknown>;
  const kind = i.kind;
  const decision = i.decision;
  if (kind !== "anomaly_validation" && kind !== "expense_classification") throw new Error("invalid kind");
  if (decision !== "confirm" && decision !== "reject" && decision !== "override") throw new Error("invalid decision");
  if (typeof i.entity_type !== "string" || !i.entity_type) throw new Error("entity_type required");
  if (typeof i.entity_id !== "string" || !i.entity_id) throw new Error("entity_id required");
  return {
    kind, decision,
    entity_type: i.entity_type,
    entity_id: i.entity_id,
    original: (i.original ?? {}) as Record<string, unknown>,
    corrected: (i.corrected ?? {}) as Record<string, unknown>,
    confidence: typeof i.confidence === "number" ? i.confidence : undefined,
    reason: typeof i.reason === "string" ? i.reason : undefined,
  };
}

export const recordCorrection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(validate)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("user_corrections")
      .insert({
        user_id: userId,
        kind: data.kind,
        entity_type: data.entity_type,
        entity_id: data.entity_id,
        original: data.original as never,
        corrected: data.corrected as never,
        decision: data.decision,
        confidence: data.confidence ?? null,
        reason: data.reason ?? null,
      })
      .select("id, created_at")
      .single();
    if (error) throw error;
    return { ok: true, id: row.id, created_at: row.created_at };
  });

export const listCorrections = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { kind?: CorrectionKind; limit?: number } | undefined) => input ?? {})
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    let q = supabase
      .from("user_corrections")
      .select("id, kind, entity_type, entity_id, original, corrected, decision, confidence, reason, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(data.limit ?? 100);
    if (data.kind) q = q.eq("kind", data.kind);
    const { data: rows, error } = await q;
    if (error) throw error;
    return rows ?? [];
  });
