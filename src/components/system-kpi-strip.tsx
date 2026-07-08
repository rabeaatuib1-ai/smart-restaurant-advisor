/**
 * Phase 9 · Wave 9.C — System-Level KPI Strip.
 *
 * Compact, stakeholder-ready row of the four headline platform metrics:
 *   - Decision Trust Index (avg of last 30d)
 *   - Data Health distribution (mini stacked bar)
 *   - % Blocked by Data Gate
 *   - % Escalated to Aggressive Tier
 *
 * Plus the Adoption Funnel below for context. Pulls from existing tables
 * (`decisions`) and the local temporal store — no schema change.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Gauge, AlertOctagon, Shield, HeartPulse } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { useSurvivalSignal } from "@/lib/use-survival-signal";
import { useProfitTrust } from "@/lib/use-profit-trust";
import { computeDataHealth } from "@/lib/data-health";
import { deriveAlertConfidence } from "@/lib/alert-confidence";
import { computeStability } from "@/lib/financial-stability";
import { computeDecisionTrust } from "@/lib/decision-trust";
import { evaluateEscalation } from "@/lib/cost-escalation";
import { useDashFilters } from "@/lib/dashboard-context";
import type { DatasetRecord } from "@/lib/dataset-aggregator";
import { AdoptionRateCard } from "./adoption-rate-card";

export function SystemKpiStrip() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { user } = useAuth();
  const { activeSessionId, sessionEpoch } = useDashFilters();
  const signal = useSurvivalSignal();
  const trust = useProfitTrust();

  const { data: datasets = [] } = useQuery({
    queryKey: ["kpi-strip-datasets", user?.id, activeSessionId, sessionEpoch],
    enabled: !!user,
    queryFn: async (): Promise<DatasetRecord[]> => {
      let q = supabase.from("datasets").select("id,name,summary").is("deleted_at", null);
      if (activeSessionId) q = q.eq("analysis_session_id", activeSessionId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });

  const { data: decisionRows = [] } = useQuery({
    queryKey: ["kpi-strip-decisions", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const { data, error } = await supabase
        .from("decisions")
        .select("status,confidence,explanation,created_at")
        .gte("created_at", cutoff)
        .limit(500);
      if (error) throw error;
      return (data ?? []) as Array<{
        status: string | null; confidence: string | null;
        explanation: Record<string, unknown> | null; created_at: string;
      }>;
    },
  });

  const health = useMemo(
    () => computeDataHealth(datasets, trust.completeness, trust),
    [datasets, trust],
  );
  const confidence = useMemo(() => deriveAlertConfidence(trust, health), [trust, health]);
  const stability = useMemo(
    () => computeStability({
      foodCostRatio: signal.foodCostRatio,
      purchaseEfficiencyRatio: signal.revenue > 0 ? signal.cogs / signal.revenue : undefined,
    }),
    [signal.foodCostRatio, signal.revenue, signal.cogs],
  );
  const decisionTrust = useMemo(
    () => computeDecisionTrust(health, confidence, stability),
    [health, confidence, stability],
  );
  const escalation = evaluateEscalation();

  // % blocked by data gate (proxy: confidence=low or status=blocked).
  const blockedPct = useMemo(() => {
    if (decisionRows.length === 0) return 0;
    const blocked = decisionRows.filter((d) =>
      (d.confidence ?? "").toLowerCase() === "low"
      || (d.status ?? "").toLowerCase() === "blocked",
    ).length;
    return Math.round((blocked / decisionRows.length) * 100);
  }, [decisionRows]);

  const escalatedPct = escalation.tier === "aggressive" ? 100
    : escalation.tier === "intervention" ? 60
    : escalation.tier === "serious" ? 30 : 0;

  // Data Health distribution — for visual we approximate using current
  // datasets ratio of green / yellow / red signals.
  const dist = useMemo(() => {
    const total = Math.max(1, datasets.length);
    const green  = datasets.filter((d) => {
      const r = (d.summary as { rowCount?: number } | null)?.rowCount ?? 0;
      return r > 100;
    }).length;
    const yellow = datasets.filter((d) => {
      const r = (d.summary as { rowCount?: number } | null)?.rowCount ?? 0;
      return r > 10 && r <= 100;
    }).length;
    const red    = total - green - yellow;
    return {
      green:  Math.round((green  / total) * 100),
      yellow: Math.round((yellow / total) * 100),
      red:    Math.round((red    / total) * 100),
    };
  }, [datasets]);

  return (
    <section data-bi="system-kpi-strip" className="space-y-2">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <Kpi
          icon={Gauge}
          label_en="Decision Trust" label_ar="ثقة القرار"
          value={`${decisionTrust.score}/100`}
          sub={decisionTrust.verdict}
          tone={decisionTrust.verdict === "trusted" ? "good" : decisionTrust.verdict === "directional" ? "warn" : "bad"}
        />
        <Kpi
          icon={HeartPulse}
          label_en="Data Health" label_ar="صحة البيانات"
          value={`${health.score}/100`}
          sub={health.band}
          tone={health.band === "green" ? "good" : health.band === "yellow" ? "warn" : "bad"}
        >
          <div className="mt-1 flex h-1 rounded-full overflow-hidden bg-muted">
            <div className="bg-[oklch(0.6_0.18_155)]/70" style={{ width: `${dist.green}%` }} />
            <div className="bg-amber-500/70" style={{ width: `${dist.yellow}%` }} />
            <div className="bg-destructive/70" style={{ width: `${dist.red}%` }} />
          </div>
        </Kpi>
        <Kpi
          icon={Shield}
          label_en="Gate-blocked" label_ar="محجوب بالبوابة"
          value={`${blockedPct}%`}
          sub={ar ? "آخر 30 يوم" : "last 30d"}
          tone={blockedPct > 30 ? "bad" : blockedPct > 10 ? "warn" : "good"}
        />
        <Kpi
          icon={AlertOctagon}
          label_en="Escalated" label_ar="مُصعَّد"
          value={`${escalatedPct}%`}
          sub={ar ? `${escalation.consecutiveDays} يوم` : `${escalation.consecutiveDays}d streak`}
          tone={escalation.tier === "aggressive" ? "bad" : escalation.tier === "intervention" ? "warn" : "good"}
        />
      </div>
      <AdoptionRateCard />
    </section>
  );
}

function Kpi({
  icon: Icon, label_en, label_ar, value, sub, tone, children,
}: {
  icon: typeof Gauge;
  label_en: string; label_ar: string;
  value: string; sub?: string;
  tone: "good" | "warn" | "bad";
  children?: React.ReactNode;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const toneCls = tone === "good"
    ? "border-[oklch(0.6_0.18_155)]/40"
    : tone === "warn" ? "border-amber-500/40" : "border-destructive/40";
  return (
    <div className={`rounded-md border ${toneCls} bg-background/50 p-2`}>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1">
        <Icon className="h-3 w-3" />
        {ar ? label_ar : label_en}
      </div>
      <div className="font-display text-lg font-bold tabular-nums leading-none mt-1">
        {value}
      </div>
      {sub && <div className="text-[10px] text-muted-foreground mt-0.5">{sub}</div>}
      {children}
    </div>
  );
}
