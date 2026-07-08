/**
 * Wave 10 · Phase A — System Trust Gauge.
 *
 * Single dashboard-header indicator that replaces the fragmented trust
 * badges. Reads upstream signals via the existing hooks/services and
 * renders the `SystemTrustScore` as a tier-tinted gauge with an
 * expandable contributor breakdown.
 */
import { useMemo, useState } from "react";
import { ShieldCheck, ChevronDown, ChevronUp } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useDashFilters } from "@/lib/dashboard-context";
import { useProfitTrust } from "@/lib/use-profit-trust";
import { useSurvivalSignal } from "@/lib/use-survival-signal";
import { computeDataHealth } from "@/lib/data-health";
import { deriveAlertConfidence } from "@/lib/alert-confidence";
import { computeStability } from "@/lib/financial-stability";
import { computeDecisionTrust } from "@/lib/decision-trust";
import { computeSystemTrust, type SystemTrust, type SystemTrustTier } from "@/lib/unified-trust";
import { TrustLadder } from "@/components/trust-ladder";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

const TIER_STYLES: Record<SystemTrustTier, { bar: string; text: string; chip: string }> = {
  authoritative: {
    bar: "bg-[oklch(0.6_0.18_155)]",
    text: "text-[oklch(0.45_0.18_155)] dark:text-[oklch(0.7_0.18_155)]",
    chip: "border-[oklch(0.6_0.18_155)]/40 bg-[oklch(0.6_0.18_155)]/10",
  },
  advisory: {
    bar: "bg-primary",
    text: "text-primary",
    chip: "border-primary/40 bg-primary/10",
  },
  restricted: {
    bar: "bg-amber-500",
    text: "text-amber-700 dark:text-amber-300",
    chip: "border-amber-500/40 bg-amber-500/10",
  },
  suspended: {
    bar: "bg-destructive",
    text: "text-destructive",
    chip: "border-destructive/40 bg-destructive/10",
  },
};

const TIER_LABEL: Record<SystemTrustTier, { en: string; ar: string }> = {
  authoritative: { en: "Authoritative", ar: "موثوق" },
  advisory:      { en: "Advisory",      ar: "إرشادي" },
  restricted:    { en: "Restricted",    ar: "مقيّد" },
  suspended:     { en: "Suspended",     ar: "معلّق" },
};

export function useSystemTrust(): SystemTrust {
  const { user } = useAuth();
  const { activeSessionId, sessionEpoch } = useDashFilters();
  const trust = useProfitTrust();
  const signal = useSurvivalSignal();

  const { data: datasets = [] } = useQuery({
    queryKey: ["system-trust-datasets", user?.id, activeSessionId, sessionEpoch],
    enabled: !!user,
    queryFn: async (): Promise<DatasetRecord[]> => {
      let q = supabase.from("datasets").select("id,name,summary").is("deleted_at", null);
      if (activeSessionId) q = q.eq("analysis_session_id", activeSessionId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });

  return useMemo(() => {
    const health = computeDataHealth(datasets, trust.completeness, trust);
    const confidence = deriveAlertConfidence(trust, health);
    const stability = computeStability({
      foodCostRatio: signal.foodCostRatio,
      purchaseEfficiencyRatio: signal.revenue > 0 ? signal.cogs / signal.revenue : undefined,
    });
    const decisionTrust = computeDecisionTrust(health, confidence, stability);
    return computeSystemTrust({ health, confidence, decisionTrust, stability });
  }, [datasets, trust, signal.foodCostRatio, signal.revenue, signal.cogs]);
}

export function SystemTrustGauge() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [open, setOpen] = useState(false);
  const t = useSystemTrust();
  const style = TIER_STYLES[t.tier];

  return (
    <section
      data-bi="system-trust"
      className={`rounded-xl border-2 p-3 space-y-2 ${style.chip}`}
      role="status"
    >
      <header className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className={`h-4 w-4 ${style.text}`} />
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {ar ? "ثقة النظام" : "System Trust"}
            </div>
            <div className={`text-sm font-semibold leading-tight ${style.text}`}>
              {t.score}/100 · {ar ? TIER_LABEL[t.tier].ar : TIER_LABEL[t.tier].en}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
        >
          {ar ? "تفاصيل" : "Breakdown"}
          {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
        </button>
      </header>

      <div className="h-1.5 rounded-full bg-muted overflow-hidden" aria-hidden>
        <div className={`h-full ${style.bar} transition-all`} style={{ width: `${t.score}%` }} />
      </div>

      <p className="text-[11px] text-foreground/85">
        {ar ? t.reason_ar : t.reason_en}
      </p>

      <TrustLadder trust={t} />

      {open && (
        <ul className="grid grid-cols-2 gap-1 text-[10px] text-muted-foreground pt-1 border-t border-border">
          <Row label_en="Data Health" label_ar="صحة البيانات" weight={30} value={t.contributors.dataHealth} />
          <Row label_en="Confidence"  label_ar="الثقة"        weight={25} value={t.contributors.alertConfidence} />
          <Row label_en="Decision Trust" label_ar="ثقة القرار" weight={20} value={t.contributors.decisionTrust} />
          <Row label_en="Stability"   label_ar="الاستقرار"     weight={15} value={t.contributors.stability} />
          <Row label_en="Override Damper" label_ar="مُخفّف التجاهل" weight={10} value={t.contributors.overrideDamper} />
        </ul>
      )}
    </section>
  );
}

function Row({ label_en, label_ar, weight, value }: { label_en: string; label_ar: string; weight: number; value: number }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  return (
    <li className="flex items-center justify-between gap-2">
      <span>
        {ar ? label_ar : label_en}
        <span className="ms-1 opacity-60">×{weight}%</span>
      </span>
      <span className="tabular-nums font-semibold text-foreground/80">
        +{value.toFixed(1)}
      </span>
    </li>
  );
}
