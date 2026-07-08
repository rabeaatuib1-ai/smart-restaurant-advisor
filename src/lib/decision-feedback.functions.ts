import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { scoreVendors, type VendorRow } from "@/lib/vendor-analytics";

const Input = z.object({ sessionId: z.string().uuid().nullable().optional() });

/**
 * Feedback loop: compares the latest dataset's vendor metrics against the
 * baseline snapshot captured when each consolidation decision was applied,
 * then writes actual_savings_sar + accuracy_pct back to each decision row.
 * Lightweight — only recomputes consolidation-type decisions for now.
 */
export const refreshDecisionAccuracy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Input.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: decisions, error: dErr } = await supabase
      .from("decisions")
      .select("id,type,vendor,projected_savings_sar,baseline_snapshot,session_id,applied_at")
      .eq("user_id", userId)
      .eq("status", "applied");
    if (dErr) throw new Error(dErr.message);
    if (!decisions || decisions.length === 0) return { updated: 0 };

    // Pull latest session's datasets (or specified sessionId).
    let q = supabase.from("datasets").select("parsed_data,created_at,analysis_session_id").eq("user_id", userId).is("deleted_at", null).order("created_at", { ascending: false }).limit(20);
    if (data.sessionId) q = q.eq("analysis_session_id", data.sessionId);
    const { data: dsRows } = await q;
    const allRows: VendorRow[] = [];
    for (const d of dsRows ?? []) {
      if (Array.isArray(d.parsed_data)) allRows.push(...(d.parsed_data as unknown as VendorRow[]));
    }
    if (allRows.length === 0) return { updated: 0 };

    const { scores, weeksObserved } = scoreVendors(allRows);
    const byVendor = new Map(scores.map((s) => [s.vendor, s]));

    let updated = 0;
    for (const dec of decisions) {
      if (dec.type !== "consolidation" || !dec.vendor) continue;
      const baseline = (dec.baseline_snapshot ?? {}) as Record<string, number>;
      const currentScore = byVendor.get(dec.vendor);
      if (!currentScore) continue;
      const baseAdminCost = Number(baseline.adminCostPerInvoice ?? 15);
      const baselineInvoices = Number(baseline.currentPerWeek ?? 0) * Number(baseline.weeksObserved ?? 1);
      const currentInvoices = currentScore.invoicesPerWeek * Math.max(1, weeksObserved);
      const realizedInvoiceDelta = Math.max(0, baselineInvoices - currentInvoices);
      const periodWeeks = Math.max(1, weeksObserved);
      const actualMonthly = Math.round(((realizedInvoiceDelta * baseAdminCost) / periodWeeks) * 4.345);
      const projected = Number(dec.projected_savings_sar ?? 0);
      const accuracy = projected > 0 ? Math.max(0, Math.min(200, Math.round((actualMonthly / projected) * 100))) : null;

      // Behavior delta: how the vendor reacted to the consolidation.
      const baseInvPerWeek = Number(baseline.currentPerWeek ?? currentScore.invoicesPerWeek);
      const baseAvgInvoiceValue = baseline.avgInvoiceValue == null
        ? currentScore.avgInvoiceValue
        : Number(baseline.avgInvoiceValue);
      const cadenceGapDays = currentScore.invoicesPerWeek < 0.05 && baseInvPerWeek > 0.5
        ? 28 // long silence after action → friction signal
        : 0;
      const behaviorDelta = {
        invoicesPerWeekDelta: Math.round((currentScore.invoicesPerWeek - baseInvPerWeek) * 100) / 100,
        avgOrderSizeDelta: Math.round((currentScore.avgInvoiceValue - baseAvgInvoiceValue) * 100) / 100,
        cadenceGapDays,
      };

      const { error: uErr } = await supabase
        .from("decisions")
        .update({
          actual_savings_sar: actualMonthly,
          accuracy_pct: accuracy,
          behavior_delta: behaviorDelta,
        })
        .eq("id", dec.id)
        .eq("user_id", userId);
      if (!uErr) updated++;
    }
    return { updated };
  });
