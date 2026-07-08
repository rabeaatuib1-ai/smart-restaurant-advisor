import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useDashFilters } from "@/lib/dashboard-context";
import { scoreVendors, simulateConsolidation, type VendorRow } from "@/lib/vendor-analytics";
import { computeCreditGap, forecastCashFlow } from "@/lib/financial-risk";
import { assessDataset } from "@/lib/data-quality";
import { buildDecisions, type DecisionType } from "@/lib/decision-engine";
import {
  enrichDecisions, buildComboStrategies, decisionPriorityScore,
  type EnrichedDecision, type ComboStrategy,
} from "@/lib/decision-enrichment";
import { computeCalibrationFactors } from "@/lib/adaptive-projections";
import { classifyVendorBehavior, type BehaviorDelta } from "@/lib/vendor-behavior";
import { computeDecisionDrift } from "@/lib/decision-drift";
import { applyStrategyMode, type StrategyMode } from "@/lib/strategy-mode";
import { useI18n } from "@/lib/i18n";

interface RawDataset { id: string; parsed_data: VendorRow[] | null }
interface DecisionRow {
  id: string;
  type: string;
  vendor: string | null;
  status: string | null;
  created_at: string | null;
  projected_savings_sar: number | null;
  actual_savings_sar: number | null;
  accuracy_pct: number | null;
  behavior_delta: unknown;
}

export function useVendorIntelligence(opts: { targetPerWeek?: number; adminCostPerInvoice?: number } = {}) {
  const { user } = useAuth();
  const { activeSessionId, sessionEpoch } = useDashFilters();
  const { locale } = useI18n();
  const targetPerWeek = opts.targetPerWeek ?? 2;
  const adminCostPerInvoice = opts.adminCostPerInvoice ?? 15;

  const { data: datasets = [] } = useQuery({
    queryKey: ["datasets-full-vendor", user?.id, activeSessionId, sessionEpoch],
    enabled: !!user,
    gcTime: 0,
    staleTime: 0,
    queryFn: async (): Promise<RawDataset[]> => {
      let q = supabase.from("datasets").select("id,parsed_data").is("deleted_at", null).order("created_at", { ascending: false });
      if (activeSessionId) q = q.eq("analysis_session_id", activeSessionId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as RawDataset[];
    },
  });

  const { data: decisionRows = [] } = useQuery({
    queryKey: ["decisions-all", user?.id, sessionEpoch],
    enabled: !!user,
    queryFn: async (): Promise<DecisionRow[]> => {
      const { data, error } = await supabase
        .from("decisions")
        .select("id,type,vendor,status,created_at,projected_savings_sar,actual_savings_sar,accuracy_pct,behavior_delta")
        .eq("user_id", user!.id);
      if (error) throw error;
      return (data ?? []) as DecisionRow[];
    },
  });

  const { data: profile } = useQuery({
    queryKey: ["profile-strategy", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("strategy_mode")
        .eq("id", user!.id)
        .maybeSingle();
      if (error) return { strategy_mode: "conservative" };
      return (data ?? { strategy_mode: "conservative" }) as { strategy_mode: string };
    },
  });

  const strategyMode = ((profile?.strategy_mode as StrategyMode) ?? "conservative") as StrategyMode;

  const allRows = useMemo<VendorRow[]>(() => {
    const out: VendorRow[] = [];
    for (const d of datasets) if (Array.isArray(d.parsed_data)) out.push(...d.parsed_data);
    return out;
  }, [datasets]);

  const vendorAnalysis = useMemo(() => scoreVendors(allRows), [allRows]);
  const consolidation = useMemo(
    () => simulateConsolidation(allRows, { targetPerWeek, adminCostPerInvoice }),
    [allRows, targetPerWeek, adminCostPerInvoice],
  );
  const creditGaps = useMemo(() => computeCreditGap(allRows), [allRows]);
  const cashflow = useMemo(() => forecastCashFlow(allRows, 90), [allRows]);
  const quality = useMemo(() => assessDataset(allRows), [allRows]);

  const totalSpend = useMemo(
    () => vendorAnalysis.scores.reduce((s, v) => s + v.totalSpend, 0),
    [vendorAnalysis],
  );

  const calibration = useMemo(
    () => computeCalibrationFactors(
      decisionRows
        .filter((r) => r.status === "applied" && r.projected_savings_sar != null && r.actual_savings_sar != null)
        .map((r) => ({
          type: r.type as DecisionType,
          projected: r.projected_savings_sar ?? 0,
          actual: r.actual_savings_sar ?? 0,
        })),
    ),
    [decisionRows],
  );

  const behavior = useMemo(
    () => classifyVendorBehavior(
      decisionRows
        .filter((r) => r.behavior_delta && typeof r.behavior_delta === "object")
        .map((r) => ({ vendor: r.vendor, behavior_delta: r.behavior_delta as BehaviorDelta, type: r.type })),
      locale,
    ),
    [decisionRows, locale],
  );

  const rawDecisions = useMemo(
    () => buildDecisions(vendorAnalysis.scores, consolidation, creditGaps, cashflow, {
      weeksObserved: vendorAnalysis.weeksObserved,
      adminCostPerInvoice,
      targetPerWeek,
      quality,
      locale,
    }),
    [vendorAnalysis, consolidation, creditGaps, cashflow, adminCostPerInvoice, targetPerWeek, quality, locale],
  );

  const enriched: EnrichedDecision[] = useMemo(
    () => enrichDecisions(rawDecisions, {
      factors: calibration,
      behavior,
      dataQualityScore: quality.score,
      totalSpend,
    }),
    [rawDecisions, calibration, behavior, quality, totalSpend],
  );

  const strategy = useMemo(() => applyStrategyMode(enriched, strategyMode), [enriched, strategyMode]);

  const combos: ComboStrategy[] = useMemo(
    () => buildComboStrategies(strategy.decisions, cashflow, locale),
    [strategy, cashflow, locale],
  );

  const topActions = useMemo(() => {
    const stressedWeeks = cashflow.filter((b) => b.stressLevel === "high");
    const urgencyByDec = (d: EnrichedDecision): number | null => {
      if (d.type === "cashflow-defense" && stressedWeeks.length > 0) return 1;
      return null;
    };
    return [...strategy.decisions]
      .map((d) => ({ d, score: decisionPriorityScore(d, urgencyByDec(d)) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  }, [strategy, cashflow]);

  const drift = useMemo(
    () => computeDecisionDrift(decisionRows.map((r) => ({
      status: r.status,
      created_at: r.created_at,
      projected_savings_sar: r.projected_savings_sar,
    }))),
    [decisionRows],
  );

  const cumulative = useMemo(() => {
    const realized = decisionRows
      .filter((r) => r.status === "applied")
      .reduce((s, r) => s + Math.max(0, r.actual_savings_sar ?? 0), 0);
    const projectedAnnual = strategy.decisions
      .reduce((s, d) => s + d.expectedImpact.monthlySavingsSAR * 12, 0);
    return { realizedYTD: Math.round(realized), projectedAnnual: Math.round(projectedAnnual) };
  }, [decisionRows, strategy]);

  return {
    allRows,
    vendorAnalysis,
    consolidation,
    creditGaps,
    cashflow,
    quality,
    decisions: strategy.decisions,
    autoApply: strategy.autoApply,
    combos,
    topActions,
    drift,
    cumulative,
    calibration,
    behavior,
    strategyMode,
    totalSpend,
    sessionId: activeSessionId,
  };
}
