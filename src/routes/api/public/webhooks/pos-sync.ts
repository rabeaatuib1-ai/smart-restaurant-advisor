/**
 * Secure POS webhook listener — /api/public/webhooks/pos-sync
 *
 * External POS systems (Foodics, Odoo, etc.) POST sync events here. Every
 * accepted payload is:
 *   1. HMAC-verified against POS_WEBHOOK_SECRET (timing-safe).
 *   2. Tagged with source_priority=90 (POS) and source_system from the body.
 *   3. Persisted as a `datasets` row + an `audit_logs` entry.
 *
 * NOTE: lives under /api/public/* so the published-site auth gate doesn't
 * block external callers. Security is enforced inside the handler.
 */
import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";
import { z } from "zod";

const BodySchema = z.object({
  source_system: z.string().min(1).max(64),
  event_type: z.enum(["sales_sync", "inventory_sync", "price_change"]),
  branch: z.string().max(120).optional().nullable(),
  occurred_at: z.string().datetime().optional(),
  rows: z.array(z.record(z.string(), z.unknown())).max(5000),
  workspace_id: z.string().uuid(), // owning user/profile id — REQUIRED for RLS
});

function verifySignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const sig = Buffer.from(signature);
  const exp = Buffer.from(expected);
  if (sig.length !== exp.length) return false;
  return timingSafeEqual(sig, exp);
}

export const Route = createFileRoute("/api/public/webhooks/pos-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.POS_WEBHOOK_SECRET;
        if (!secret) {
          return new Response("Webhook not configured", { status: 503 });
        }

        const raw = await request.text();
        const signature = request.headers.get("x-pos-signature");
        if (!verifySignature(raw, signature, secret)) {
          return new Response("Invalid signature", { status: 401 });
        }

        let json: unknown;
        try { json = JSON.parse(raw); } catch {
          return new Response("Invalid JSON", { status: 400 });
        }

        const parsed = BodySchema.safeParse(json);
        if (!parsed.success) {
          return Response.json({ error: "Validation failed", issues: parsed.error.flatten() }, { status: 400 });
        }
        const body = parsed.data;

        // Lazy-load admin client — server-only, never in the client graph.
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        // 1) Persist as a dataset row tagged POS-priority.
        const occurredAt = body.occurred_at ?? new Date().toISOString();
        const datasetInsert = await supabaseAdmin
          .from("datasets")
          .insert({
            user_id: body.workspace_id,
            name: `webhook:${body.source_system}:${occurredAt}`,
            source_type: body.event_type,
            source_system: body.source_system,
            source_priority: 90,
            row_count: body.rows.length,
            parsed_data: { branch: body.branch, occurred_at: occurredAt, rows: body.rows } as never,
            summary: { source: "webhook", event_type: body.event_type, branch: body.branch } as never,
          })
          .select("id")
          .single();

        if (datasetInsert.error) {
          return Response.json({ error: datasetInsert.error.message }, { status: 500 });
        }
        const datasetId = (datasetInsert.data as { id: string }).id;

        // 2) Audit log entry — system-attributed (user_id null is fine for webhooks).
        await supabaseAdmin.from("audit_logs").insert({
          user_id: body.workspace_id,
          action: "pos_webhook_received",
          action_type: "pos_webhook_received",
          entity_type: "dataset",
          entity_id: datasetId,
          success: true,
          new_value: { source_system: body.source_system, event_type: body.event_type, rows: body.rows.length } as never,
          metadata: { branch: body.branch, occurred_at: occurredAt, source_priority: 90 } as never,
        });

        return Response.json({ ok: true, dataset_id: datasetId, accepted_rows: body.rows.length });
      },

      // Light health probe for the POS vendor's "test webhook" buttons.
      GET: async () => Response.json({ ok: true, service: "pos-sync", expects: "POST with x-pos-signature" }),
    },
  },
});
