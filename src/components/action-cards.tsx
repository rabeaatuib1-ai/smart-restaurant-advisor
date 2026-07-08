import { useMemo } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, X, Loader2, Sparkles, TrendingUp, Wallet, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { useTr } from "@/lib/text-translator";
import { usePersona, type Persona } from "@/lib/persona";
import { recordAudit } from "@/lib/audit";
import { getActiveConnector } from "@/lib/integrations/registry";
import type { PriceUpdate } from "@/lib/integrations/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useProfitTrust } from "@/lib/use-profit-trust";
import {
  isPricingAction, isMarginSensitiveAction, clampActionPercentages,
  softenOverreactionLanguage, COGS_COVERAGE_HARD_GATE,
} from "@/lib/profit-gate";
import { DecisionGradeBadge } from "@/components/decision-grade-badge";



interface AlertRow {
  id: string;
  persona: Persona;
  category: string;
  severity: "low" | "medium" | "critical";
  title: string;
  message: string;
  metric_value: number | null;
  threshold: number | null;
  suggested_action: string | null;
  suggested_delta: Record<string, unknown> | null;
  status: "open" | "dismissed" | "actioned";
  created_at: string;
}

export function ActionCardsPanel() {
  const { locale } = useI18n();
  const { user } = useAuth();
  const { effectivePersona, roles } = usePersona();
  const qc = useQueryClient();
  const ar = locale === "ar";
  const tr = useTr();
  const trust = useProfitTrust();
  const canWriteBack = roles.includes("admin") || roles.includes("finance");



  const { data: alerts = [], isLoading } = useQuery({
    queryKey: ["alerts", user?.id, effectivePersona],
    enabled: !!user,
    queryFn: async (): Promise<AlertRow[]> => {
      const { data, error } = await supabase
        .from("alerts")
        .select("id,persona,category,severity,title,message,metric_value,threshold,suggested_action,suggested_delta,status,created_at")
        .eq("persona", effectivePersona)
        .eq("status", "open")
        .order("severity", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as AlertRow[];
    },
  });


  // Profit-Gate enforcement: pricing-related alerts are withheld when
  // profitability is not trustworthy. This keeps Action Cards consistent with
  // the masked KPI tiles and the Decision Conflict panel.
  const { visibleAlerts, suppressedPricingCount } = useMemo(() => {
    const cogsLow = trust.cogsCoverage < COGS_COVERAGE_HARD_GATE;
    let suppressed = 0;
    const visible = alerts.filter((a) => {
      const meta = { type: a.category, title: a.title, action: a.suggested_action };
      if (trust.isProfitHidden && isPricingAction(meta)) { suppressed++; return false; }
      if (cogsLow && isMarginSensitiveAction(meta)) { suppressed++; return false; }
      return true;
    });
    return { visibleAlerts: visible, suppressedPricingCount: suppressed };
  }, [alerts, trust.isProfitHidden, trust.cogsCoverage]);

  const confirmAction = useMutation({

    mutationFn: async (a: AlertRow) => {
      const { error: upErr } = await supabase
        .from("alerts")
        .update({ status: "actioned" })
        .eq("id", a.id);
      if (upErr) throw upErr;

      const { error: jErr } = await supabase.from("business_journal").insert({
        user_id: user!.id,
        entry_type: "action_executed",
        title: a.title,
        description: a.suggested_action,
        related_alert_id: a.id,
        locale_context: locale,
        payload: JSON.parse(JSON.stringify({ category: a.category, severity: a.severity, suggested_delta: a.suggested_delta, metric_value: a.metric_value, threshold: a.threshold })),
      });
      if (jErr) throw jErr;

      const { error: aErr } = await supabase.from("audit_logs").insert({
        user_id: user!.id,
        action: "alert_actioned",
        entity_type: "alert",
        entity_id: a.id,
        metadata: JSON.parse(JSON.stringify({ category: a.category, severity: a.severity, persona: a.persona })),
      });
      if (aErr) throw aErr;
    },
    onSuccess: () => {
      toast.success(ar ? "تم تسجيل القرار في السجل" : "Decision logged");
      qc.invalidateQueries({ queryKey: ["alerts"] });
      qc.invalidateQueries({ queryKey: ["journal"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const dismiss = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("alerts").update({ status: "dismissed" }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["alerts"] }),
  });

  /**
   * Write-back path: pushes a price change to the active POS/ERP via IConnector.
   * Guards: (1) role check (Finance/Admin only — UI hides the button otherwise),
   * (2) user confirmation, (3) audit log entry before AND after the vendor call.
   */
  const writePrice = useMutation({
    mutationFn: async (a: AlertRow) => {
      const delta = (a.suggested_delta ?? {}) as Record<string, unknown>;
      const itemId = String(delta.item_id ?? "");
      const newPrice = Number(delta.new_price);
      if (!itemId || !Number.isFinite(newPrice)) {
        throw new Error(ar ? "بيانات السعر غير مكتملة" : "Price payload incomplete");
      }
      const update: PriceUpdate = {
        itemId,
        itemName: typeof delta.item_name === "string" ? delta.item_name : undefined,
        oldPrice: typeof delta.old_price === "number" ? delta.old_price : undefined,
        newPrice,
        currency: typeof delta.currency === "string" ? delta.currency : "SAR",
        reason: a.suggested_action ?? a.title,
      };

      // 1) Audit BEFORE — captures intent even if the vendor call fails.
      await recordAudit({
        action_type: "price_update_attempt",
        entity_type: "menu_item",
        entity_id: itemId,
        old_value: { price: update.oldPrice ?? null },
        new_value: { price: update.newPrice },
        metadata: { alert_id: a.id, persona: a.persona, connector: getActiveConnector().meta.id },
      });

      // 2) Vendor write
      const connector = getActiveConnector();
      const result = await connector.writePriceUpdate(update);

      // 3) Audit AFTER — success_status + vendor reference
      await recordAudit({
        action_type: "price_update_result",
        entity_type: "menu_item",
        entity_id: itemId,
        new_value: { price: update.newPrice, vendor_ref: result.vendorRef ?? null },
        success: result.ok,
        error_message: result.ok ? null : (result.message ?? "vendor error"),
        metadata: { alert_id: a.id, connector: connector.meta.id, source_priority: connector.meta.sourcePriority },
      });

      if (!result.ok) throw new Error(result.message ?? "Vendor rejected the update");

      // 4) Journal entry + close the alert
      await supabase.from("business_journal").insert({
        user_id: user!.id,
        entry_type: "price_writeback",
        title: ar ? `تحديث سعر: ${update.itemName ?? itemId}` : `Price update: ${update.itemName ?? itemId}`,
        description: update.reason ?? null,
        related_alert_id: a.id,
        locale_context: locale,
        payload: JSON.parse(JSON.stringify({ update, vendor_ref: result.vendorRef, connector: connector.meta })),
      });
      await supabase.from("alerts").update({ status: "actioned" }).eq("id", a.id);
      return result;
    },
    onSuccess: (r) => {
      toast.success(ar ? "تم تنفيذ التحديث وتسجيله" : `Price update applied · ${r.vendorRef ?? "ok"}`);
      qc.invalidateQueries({ queryKey: ["alerts"] });
      qc.invalidateQueries({ queryKey: ["journal"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const hasPriceWriteback = (a: AlertRow): boolean => {
    const d = (a.suggested_delta ?? {}) as Record<string, unknown>;
    return typeof d.item_id === "string" && typeof d.new_price === "number";
  };

  const confirmAndWrite = (a: AlertRow) => {
    const d = (a.suggested_delta ?? {}) as Record<string, unknown>;
    const msg = ar
      ? `تأكيد تحديث السعر إلى ${d.new_price} ${d.currency ?? "SAR"}؟ سيتم تسجيل القرار وإرساله إلى نظام نقاط البيع.`
      : `Apply price update to ${d.new_price} ${d.currency ?? "SAR"}? This is audited and pushed to the POS.`;
    if (typeof window !== "undefined" && !window.confirm(msg)) return;
    writePrice.mutate(a);
  };


  const sevTone = (s: AlertRow["severity"]) =>
    s === "critical" ? "border-destructive/40 bg-destructive/5"
    : s === "medium" ? "border-warning/40 bg-warning/5"
    : "border-border bg-card";
  const sevBadge = (s: AlertRow["severity"]) =>
    s === "critical" ? "bg-destructive text-destructive-foreground"
    : s === "medium" ? "bg-warning text-warning-foreground"
    : "bg-secondary text-secondary-foreground";
  const sevLabel = (s: AlertRow["severity"]) =>
    s === "critical" ? tr("Critical")
    : s === "medium" ? tr("Medium")
    : tr("Low");
  const catLabel = (c: string) => tr(c);

  return (
    <section className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-display text-base font-semibold flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-warning" />
          {ar ? "بطاقات الإجراء — تنبيهات استباقية" : "Action Cards — Proactive Alerts"}
        </h3>
        <div className="flex items-center gap-2">
          <DecisionGradeBadge grade={trust.decisionGrade} size="xs" />
          <Badge variant="secondary" className="text-xs">{visibleAlerts.length}</Badge>
        </div>
      </div>

      {suppressedPricingCount > 0 && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
          <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-amber-700 dark:text-amber-300">
              {ar ? "إجراءات تسعير / هامش مقفلة" : "Pricing / margin actions locked"}
            </p>
            <p className="text-muted-foreground mt-0.5">
              {ar
                ? `${suppressedPricingCount} إجراء(ات) محجوبة — الربحية نموذجية وليست فعلية. ارفع COGS الفعلي لتفعيلها.`
                : `${suppressedPricingCount} action(s) withheld — profitability is model-based, not actual. Upload actual COGS to unlock.`}
            </p>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="text-center py-6 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2" />
          {ar ? "جارٍ الفحص..." : "Scanning..."}
        </div>
      ) : visibleAlerts.length === 0 ? (
        <div className="text-center py-8 text-sm text-muted-foreground">
          <CheckCircle2 className="h-6 w-6 text-[oklch(0.55_0.14_155)] mx-auto mb-2" />
          {ar ? "كل المؤشرات ضمن النطاق الصحي ✓" : "All metrics healthy ✓"}
        </div>
      ) : (
        <ul className="space-y-3">
          {visibleAlerts.map((a) => (

            <li key={a.id} className={`rounded-lg border p-4 ${sevTone(a.severity)}`}>
              <div className="flex items-start justify-between gap-3 mb-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${sevBadge(a.severity)}`}>
                      {sevLabel(a.severity)}
                    </span>
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">{catLabel(a.category)}</span>
                  </div>
                  <h4 className="font-semibold leading-tight">{tr(a.title)}</h4>
                </div>
                <button
                  onClick={() => dismiss.mutate(a.id)}
                  className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label={tr("Dismiss")}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-sm text-foreground/80 mb-3">{tr(a.message)}</p>
              {a.suggested_action && (
                <div className="rounded-md border border-primary/20 bg-primary/5 p-3 mb-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-primary mb-1 flex items-center gap-1">
                    <Sparkles className="h-3 w-3" /> {ar ? "الإجراء المقترح" : "Suggested Action"}
                  </div>
                  <p className="text-sm font-medium">{tr(clampActionPercentages(softenOverreactionLanguage(a.suggested_action), isPricingAction({ type: a.category, title: a.title, action: a.suggested_action }) ? "price" : "generic"))}</p>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                {a.metric_value != null && a.threshold != null && (
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {tr("Value")}: <b className="text-foreground">{a.metric_value.toFixed(1)}</b> · {tr("Threshold")}: {a.threshold}
                  </span>
                )}
                <div className="flex items-center gap-2 ms-auto">
                  {canWriteBack && hasPriceWriteback(a) && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => confirmAndWrite(a)}
                      disabled={writePrice.isPending}
                      title={ar ? "إرسال إلى نظام نقاط البيع" : "Push to POS via connector"}
                    >
                      {writePrice.isPending && writePrice.variables?.id === a.id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : <Wallet className="h-3.5 w-3.5" />}
                      {ar ? "تطبيق تحديث السعر" : "Apply Price Update"}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    onClick={() => confirmAction.mutate(a)}
                    disabled={confirmAction.isPending}
                  >
                    {confirmAction.isPending && confirmAction.variables?.id === a.id
                      ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      : <TrendingUp className="h-3.5 w-3.5" />}
                    {ar ? "تأكيد وتسجيل" : "Confirm & Log"}
                  </Button>
                </div>

              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
