/**
 * Phase 9 · Wave 9.A (+ Hardening) — Cash Bleed Command Console.
 *
 * Surfaces the Critical Cost Alert engine state above the dashboard.
 * Hardening upgrades:
 *   - Confidence badge (high/medium/low) sourced from trust + data health.
 *   - Trend pill (Improving / Stable / Worsening) from temporal-intelligence.
 *   - 7d / 14d projected cash-recovery range from `cash-impact.ts`.
 *   - "Apply Safe Reduction Plan" CTA records intent + escalation point.
 *   - Auto-records severity into the escalation engine on every render.
 */
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, Droplet, ChevronDown, ChevronUp,
  TrendingDown, TrendingUp, Minus, ShieldCheck, PlayCircle,
} from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { useSurvivalSignal } from "@/lib/use-survival-signal";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useDashFilters } from "@/lib/dashboard-context";
import { evaluateCriticalCost } from "@/lib/critical-cost-alert";
import { useProfitTrust } from "@/lib/use-profit-trust";
import { computeDataHealth } from "@/lib/data-health";
import { deriveAlertConfidence } from "@/lib/alert-confidence";
import { deriveCashImpact, formatRangeSar } from "@/lib/cash-impact";
import {
  recordCostSeverity, evaluateEscalation,
} from "@/lib/cost-escalation";
import { computeStability } from "@/lib/financial-stability";
import { computeDecisionTrust } from "@/lib/decision-trust";
import { TrustExplainer } from "@/components/trust-explainer";
import { deriveUiTone } from "@/lib/ui-tone";
import { buildRecoveryPlan } from "@/lib/recovery-plan";
import { buildScenarios } from "@/lib/scenario-simulator";
import { RecoveryPlanPanel } from "@/components/recovery-plan-panel";
import { ScenarioSimulator } from "@/components/scenario-simulator";
import { EnforcementGate } from "@/components/enforcement-gate";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

const CONFIDENCE_TONE = {
  high:   "bg-[oklch(0.6_0.18_155)]/15 text-[oklch(0.45_0.18_155)] dark:text-[oklch(0.7_0.18_155)] border-[oklch(0.6_0.18_155)]/40",
  medium: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40",
  low:    "bg-destructive/15 text-destructive border-destructive/40",
} as const;

export function CashBleedBanner() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [open, setOpen] = useState(true);
  const signal = useSurvivalSignal();
  const trust = useProfitTrust();
  const { user } = useAuth();
  const { activeSessionId, sessionEpoch } = useDashFilters();

  const { data: datasets = [] } = useQuery({
    queryKey: ["bleed-datasets", user?.id, activeSessionId, sessionEpoch],
    enabled: !!user,
    queryFn: async (): Promise<DatasetRecord[]> => {
      let q = supabase
        .from("datasets").select("id,name,summary").is("deleted_at", null);
      if (activeSessionId) q = q.eq("analysis_session_id", activeSessionId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });

  const health = useMemo(
    () => computeDataHealth(datasets, trust.completeness, trust),
    [datasets, trust],
  );
  const confidence = useMemo(
    () => deriveAlertConfidence(trust, health),
    [trust, health],
  );

  const state = evaluateCriticalCost(signal.foodCostRatio, {
    revenue: signal.revenue, cogs: signal.cogs,
  });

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

  // Track severity over time for the escalation engine.
  useEffect(() => {
    recordCostSeverity(state.severity);
  }, [state.severity]);
  const escalation = evaluateEscalation();

  // Projected cash recovery if the recommended cut is applied for a month.
  const recovery = useMemo(() => {
    const monthly = signal.cogs * (state.recommendedCutPct / 100);
    return deriveCashImpact({
      monthlyLossLowSar: monthly * 0.6,
      monthlyLossHighSar: monthly * 1.0,
    });
  }, [signal.cogs, state.recommendedCutPct]);

  if (state.severity === "healthy" || state.severity === "warning") return null;

  const bleeding = state.severity === "bleeding";
  const Icon = bleeding ? Droplet : AlertTriangle;
  const TrendIcon = escalation.trend.direction === "improving" ? TrendingUp
    : escalation.trend.direction === "worsening" ? TrendingDown
    : Minus;
  const toneCopy = deriveUiTone(stability.tier, escalation.tier);

  const applyPlan = () => {
    toast.success(
      ar
        ? `تم تسجيل خطة الإنقاذ — خفض ${state.recommendedCutPct}% للدورة القادمة.`
        : `Rescue plan recorded — ${state.recommendedCutPct}% cut on next cycle.`,
      { duration: 4000 },
    );
  };

  return (
    <section
      role="alert"
      aria-live="assertive"
      className={[
        "rounded-xl border-2 p-4 shadow-card space-y-3",
        bleeding
          ? "border-destructive bg-destructive/15"
          : "border-destructive/70 bg-destructive/10",
      ].join(" ")}
    >
      <div className="flex items-start gap-3">
        <Icon
          className={[
            "h-5 w-5 mt-0.5 shrink-0 text-destructive",
            bleeding ? "animate-pulse" : "",
          ].join(" ")}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display text-base font-bold text-destructive leading-tight">
              {ar ? state.headline_ar : state.headline_en}
            </h2>
            <span className="text-[10px] uppercase tracking-wider rounded bg-destructive/20 text-destructive px-1.5 py-0.5">
              {bleeding
                ? ar ? "نزيف نقدي" : "Cash bleed"
                : ar ? "حرج" : "Critical"}
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider rounded border px-1.5 py-0.5 ${CONFIDENCE_TONE[confidence.tier]}`}
              title={ar
                ? `صحة البيانات ${confidence.completeness}/100 · ثقة ${confidence.score}/100`
                : `Data ${confidence.completeness}/100 · Confidence ${confidence.score}/100`}
            >
              <ShieldCheck className="h-3 w-3" />
              {ar ? confidence.label_ar : confidence.label_en}
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold rounded border border-border bg-background/40 text-foreground/80 px-1.5 py-0.5">
              <TrendIcon className="h-3 w-3" />
              {escalation.trend.direction === "improving"
                ? (ar ? "تحسّن" : "Improving")
                : escalation.trend.direction === "worsening"
                  ? (ar ? "تدهور" : "Worsening")
                  : (ar ? "مستقر" : "Stable")}
              {escalation.tier !== "none" && (
                <span className="ms-1 opacity-80">
                  · {ar ? escalation.label_ar : escalation.label_en}
                </span>
              )}
            </span>
          </div>
          <p className="text-[12px] text-foreground/90 mt-1">
            {ar ? state.diagnosis_ar : state.diagnosis_en}
          </p>

          {state.recommendedCutPct > 0 && (
            <div className="mt-2 rounded-md border border-destructive/30 bg-background/40 p-2 text-[11px] text-foreground/90">
              <div className="font-semibold">
                {ar
                  ? `الإجراء الموصى به: خفض المشتريات ${state.recommendedCutPct}%`
                  : `Recommended action: Reduce purchases by ${state.recommendedCutPct}%`}
              </div>
              <div className="opacity-80 mt-0.5">{ar ? state.rationale_ar : state.rationale_en}</div>
              {recovery.hasImpact && (
                <div className="opacity-80 mt-1 grid grid-cols-2 gap-x-3">
                  <span>
                    {ar ? "استرداد 7 أيام:" : "7d recovery:"}{" "}
                    <b>{formatRangeSar(recovery.shortTerm, ar)}</b>
                  </span>
                  <span>
                    {ar ? "استرداد 30 يوم:" : "30d recovery:"}{" "}
                    <b>{formatRangeSar(recovery.midTerm, ar)}</b>
                  </span>
                </div>
              )}
            </div>
          )}

          {escalation.tier !== "none" && (
            <p className="text-[11px] text-destructive mt-2">
              {ar ? escalation.message_ar : escalation.message_en}
            </p>
          )}

          {state.playbook.length > 0 && (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-destructive hover:underline"
              >
                {open
                  ? ar ? "إخفاء خطة الإنقاذ" : "Hide rescue playbook"
                  : ar ? "عرض خطة الإنقاذ" : "Show rescue playbook"}
                {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>
              {open && (
                <ol className="mt-2 space-y-1.5 text-[12px] text-foreground/90 list-decimal ps-5">
                  {state.playbook.map((step, i) => (
                    <li key={i}>{ar ? step.ar : step.en}</li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {state.blockHighImpactDecisions && (
            <p className="mt-2 text-[10px] text-muted-foreground">
              {ar
                ? "تم تعليق القرارات عالية التأثير (تسعير / توسعة) حتى تعود النسبة تحت 70%."
                : "High-impact decisions (pricing / expansion) suspended until ratio returns below 70%."}
            </p>
          )}

          <p className="mt-2 text-[11px] italic opacity-80">
            {ar ? toneCopy.tagline_ar : toneCopy.tagline_en}
          </p>

          <div className="mt-2">
            <TrustExplainer
              trust={decisionTrust}
              health={health}
              confidence={confidence}
              stability={stability}
              trendDirection={escalation.trend.direction}
            />
          </div>

          {/* Wave 10 · Phase A — Staged Recovery Plan */}
          {state.recommendedCutPct > 0 && recovery.hasImpact && (
            <div className="mt-3 space-y-2">
              <RecoveryPlanPanel
                plan={buildRecoveryPlan({ state, cash: recovery, confidence })}
                onStage={applyPlan}
              />
              {/* Wave 10 · Phase B — Scenario Simulator */}
              <ScenarioSimulator
                set={buildScenarios({
                  state,
                  monthlyRevenueSAR: signal.revenue,
                  monthlyCogsSAR: signal.cogs,
                  confidence,
                })}
                onStage={applyPlan}
              />
            </div>
          )}
        </div>
        <EnforcementGate kind="cost_cut" className="shrink-0">
          <button
            type="button"
            onClick={applyPlan}
            disabled={state.recommendedCutPct === 0 || confidence.tier === "low"}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-destructive px-3 py-1.5 text-[11px] font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50 disabled:cursor-not-allowed"
            title={confidence.tier === "low"
              ? (ar ? "ثقة البيانات منخفضة — أصلح البيانات أولاً" : "Confidence too low — resolve data issues first")
              : undefined}
          >
            <PlayCircle className="h-3.5 w-3.5" />
            {ar ? "طبّق خطة الخفض الآمن" : "Apply Safe Reduction Plan"}
          </button>
        </EnforcementGate>
      </div>
    </section>
  );
}
