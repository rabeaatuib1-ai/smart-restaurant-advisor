/**
 * Audit logger. Every "write-back" action (price update, alert action,
 * scenario save, etc.) should call recordAudit() so we capture
 * timestamp, user, action_type, old/new value, and success_status.
 *
 * Uses the SECURITY DEFINER RPC `record_audit` so the row gets stamped
 * with auth.uid() server-side and consistent shape regardless of caller.
 */
import { supabase } from "@/integrations/supabase/client";

export type AuditPayload =
  | Record<string, unknown>
  | null
  | undefined;

export interface AuditEntry {
  action_type: string;          // e.g. "price_update" | "alert_actioned" | "simulation_logged"
  entity_type: string;          // e.g. "menu_item" | "alert" | "dataset"
  entity_id?: string | null;
  old_value?: AuditPayload;
  new_value?: AuditPayload;
  success?: boolean;            // default true
  error_message?: string | null;
  metadata?: Record<string, unknown>;
}

function safeJson(v: AuditPayload): unknown {
  if (v == null) return null;
  try {
    return JSON.parse(JSON.stringify(v));
  } catch {
    return { _unserializable: String(v) };
  }
}

/**
 * Records an audit log row. Best-effort: errors are logged but never thrown,
 * because losing an audit row must never break the user-facing action.
 */
export async function recordAudit(entry: AuditEntry): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc("record_audit", {
      _action_type: entry.action_type,
      _entity_type: entry.entity_type,
      _entity_id: entry.entity_id ?? undefined,
      _old_value: safeJson(entry.old_value) as never,
      _new_value: safeJson(entry.new_value) as never,
      _success: entry.success ?? true,
      _error: entry.error_message ?? undefined,
      _metadata: (safeJson(entry.metadata ?? {}) as never) ?? ({} as never),
    } as never);
    if (error) {
      console.warn("[audit] failed:", error.message);
      return null;
    }
    return (data as unknown as string) ?? null;
  } catch (e) {
    console.warn("[audit] threw:", e);
    return null;
  }
}
