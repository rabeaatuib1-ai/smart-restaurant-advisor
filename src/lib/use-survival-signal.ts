/**
 * Phase 7 · Wave B (Hardening) — Survival signal hook.
 *
 * Re-uses the dataset + cogs-estimates queries that useProfitTrust loads, then
 * computes survival inputs (revenue, expenses, food-cost ratio) from the same
 * datasets so the entire UI gates on one consistent snapshot.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useDashFilters } from "@/lib/dashboard-context";
import { aggregate, type DatasetRecord } from "@/lib/dataset-aggregator";
import { evaluateSurvivalMode, type SurvivalState } from "@/lib/survival-mode";

export interface SurvivalSignal extends SurvivalState {
  revenue: number;
  operatingExpenses: number;
  cogs: number;
  foodCostRatio: number;
}

export function useSurvivalSignal(): SurvivalSignal {
  const { user } = useAuth();
  const { fromDate, branchId, activeSessionId, sessionEpoch } = useDashFilters();

  const { data: datasets = [] } = useQuery({
    queryKey: ["survival-datasets", user?.id, activeSessionId, sessionEpoch],
    enabled: !!user,
    queryFn: async (): Promise<DatasetRecord[]> => {
      let q = supabase
        .from("datasets")
        .select("id,name,created_at,summary,parsed_data,source_priority,source_system")
        .is("deleted_at", null);
      if (activeSessionId) q = q.eq("analysis_session_id", activeSessionId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });

  return useMemo(() => {
    const kpis = aggregate(datasets, { from: fromDate, branchId });
    const foodCostRatio = kpis.revenue > 0 ? kpis.cost / kpis.revenue : 0;
    const survival = evaluateSurvivalMode({
      revenue: kpis.revenue,
      operatingExpenses: kpis.operatingExpenses,
      cogs: kpis.cost,
      foodCostRatio,
    });
    return {
      ...survival,
      revenue: kpis.revenue,
      operatingExpenses: kpis.operatingExpenses,
      cogs: kpis.cost,
      foodCostRatio,
    };
  }, [datasets, fromDate, branchId]);
}
