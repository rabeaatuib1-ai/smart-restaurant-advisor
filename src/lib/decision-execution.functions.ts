import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type ExecutionStatus = "todo" | "in_progress" | "done" | "blocked" | "cancelled";

const StatusEnum = z.enum(["todo", "in_progress", "done", "blocked", "cancelled"]);

const UpdateStatusInput = z.object({
  id: z.string().uuid(),
  status: StatusEnum,
  note: z.string().max(500).optional().nullable(),
});

export const updateDecisionStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => UpdateStatusInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: prev, error: prevErr } = await supabase
      .from("decisions")
      .select("execution_status,owner_label,due_date,confidence")
      .eq("id", data.id)
      .eq("user_id", userId)
      .single();
    if (prevErr) throw new Error(prevErr.message);

    // Phase 7 · Wave B · R2 — Server-side execution gate.
    // Block "in_progress" if assignment is incomplete or confidence is low.
    if (data.status === "in_progress") {
      const row = prev as { owner_label?: string | null; due_date?: string | null; confidence?: string | null } | null;
      if (!row?.owner_label || !row.due_date) {
        throw new Error("Owner and due date are required before starting a task.");
      }
      if (row.confidence === "low") {
        throw new Error("Low-confidence decisions cannot be executed — pilot it as a hypothesis first.");
      }
    }

    const { error } = await supabase
      .from("decisions")
      .update({ execution_status: data.status } as never)
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);

    await supabase.from("decision_action_log").insert({
      decision_id: data.id,
      user_id: userId,
      from_status: prev?.execution_status ?? null,
      to_status: data.status,
      note: data.note ?? null,
    } as never);

    return { ok: true };
  });

const AssignInput = z.object({
  id: z.string().uuid(),
  ownerId: z.string().uuid().nullable().optional(),
  ownerLabel: z.string().max(120).nullable().optional(),
  dueDate: z.string().nullable().optional(),
});

export const assignDecision = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => AssignInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const patch: Record<string, unknown> = {};
    if (data.ownerId !== undefined) patch.owner_id = data.ownerId;
    if (data.ownerLabel !== undefined) patch.owner_label = data.ownerLabel;
    if (data.dueDate !== undefined) patch.due_date = data.dueDate;
    const { error } = await supabase
      .from("decisions")
      .update(patch as never)
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const RecordImpactInput = z.object({
  id: z.string().uuid(),
  actualSar: z.number().finite(),
  notes: z.string().max(500).optional().nullable(),
});

export const recordActualImpact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => RecordImpactInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: dec, error: dErr } = await supabase
      .from("decisions")
      .select("projected_savings_sar,expected_impact")
      .eq("id", data.id)
      .eq("user_id", userId)
      .single();
    if (dErr) throw new Error(dErr.message);

    const expected = Number(
      dec?.projected_savings_sar ??
        (dec?.expected_impact as { amount?: number } | null)?.amount ??
        0,
    );
    const accuracy = expected > 0 ? Math.min(200, (Math.abs(data.actualSar) / expected) * 100) : null;

    const { error } = await supabase
      .from("decisions")
      .update({
        actual_savings_sar: data.actualSar,
        accuracy_pct: accuracy,
        impact_notes: data.notes ?? null,
        impact_measured_at: new Date().toISOString(),
      } as never)
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);

    return { ok: true, accuracy };
  });

const SnoozeInput = z.object({
  id: z.string().uuid(),
  days: z.number().int().min(1).max(30),
});

export const snoozeDecision = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => SnoozeInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const until = new Date(Date.now() + data.days * 86400_000).toISOString();
    const { error } = await supabase
      .from("decisions")
      .update({ snoozed_until: until } as never)
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true, snoozedUntil: until };
  });

export type ExecutionDecisionRow = {
  id: string;
  title: string;
  action: string;
  type: string;
  status: string;
  execution_status: ExecutionStatus;
  owner_label: string | null;
  due_date: string | null;
  started_at: string | null;
  completed_at: string | null;
  snoozed_until: string | null;
  projected_savings_sar: number | null;
  actual_savings_sar: number | null;
  accuracy_pct: number | null;
  expected_impact: { amount?: number; summary?: string } | null;
  confidence: string;
  created_at: string;
  impact_notes: string | null;
};

export const listExecutionDecisions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data, error } = await supabase
      .from("decisions")
      .select(
        "id,title,action,type,status,execution_status,owner_label,due_date,started_at,completed_at,snoozed_until,projected_savings_sar,actual_savings_sar,accuracy_pct,expected_impact,confidence,created_at,impact_notes",
      )
      .eq("user_id", userId)
      .in("status", ["proposed", "applied"])
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return (data ?? []) as ExecutionDecisionRow[];
  });
