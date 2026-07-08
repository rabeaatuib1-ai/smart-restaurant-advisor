/**
 * Phase VI · Final — Shared client hook for profitability trust.
 *
 * Single source of truth for "is profit trustworthy enough to act on?".
 * Consumed by KPI tiles, action cards, top actions, decision panels and
 * insight feed so that the entire UI either trusts profit-derived numbers
 * or hides them — never mixes the two.
 *
 * Also exposes a graduated confidence cap that penalizes claims of high
 * certainty when the underlying dataset is incomplete (missing item cost,
 * expenses, or financial statements).
 */

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useDashFilters } from "@/lib/dashboard-context";
import { computeProfitability, type CogsEstimate } from "@/lib/profitability";
import type { DatasetRecord } from "@/lib/dataset-aggregator";
import { deriveProfitTrust, type ProfitTrust } from "@/lib/profit-gate";
import { evaluateCompleteness, type CompletenessResult } from "@/lib/data-completeness";

/** Hard ceiling on insight confidence when financial statements are missing. */
export const NO_FINANCIALS_CONFIDENCE_CAP = 70;
/** Hard ceiling when sales OR cogs linkage missing (profit hidden). */
export const NO_PROFIT_CONFIDENCE_CAP = 60;

export interface TrustContext extends ProfitTrust {
  completeness: CompletenessResult;
  confidenceCap: number; // 0..100 — max confidence any insight may claim
}

export function useProfitTrust(): TrustContext {
  const { user } = useAuth();
  const { fromDate, branchId, activeSessionId, sessionEpoch } = useDashFilters();

  const { data: datasets = [] } = useQuery({
    queryKey: ["profit-trust-datasets-shared", user?.id, activeSessionId, sessionEpoch],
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

  const { data: estimates = [] } = useQuery({
    queryKey: ["cogs-estimates-shared", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<CogsEstimate[]> => {
      const { data, error } = await supabase
        .from("cogs_estimates")
        .select("scope, scope_value, cogs_ratio, method, confidence")
        .eq("user_id", user!.id);
      if (error) throw error;
      return (data ?? []) as unknown as CogsEstimate[];
    },
  });

  return useMemo(() => {
    const base = deriveProfitTrust(
      computeProfitability(datasets, estimates, { from: fromDate, branchId }),
    );
    const completeness = evaluateCompleteness(datasets);
    const confidenceCap = computeConfidenceCap(base, completeness);
    return { ...base, completeness, confidenceCap };
  }, [datasets, estimates, fromDate, branchId]);
}

/**
 * Graduated confidence ceiling based on data completeness.
 *  - Missing sales OR cogs linkage  → cap at 60
 *  - Missing financial statements   → cap at 70
 *  - Missing expenses               → cap at 80
 *  - Otherwise                       → 100 (no cap)
 * The lowest applicable cap wins.
 */
export function computeConfidenceCap(
  trust: ProfitTrust,
  completeness: CompletenessResult,
): number {
  let cap = 100;
  if (!completeness.details.expenses.present) cap = Math.min(cap, 80);
  if (!completeness.details.financial_statements.present) cap = Math.min(cap, NO_FINANCIALS_CONFIDENCE_CAP);
  if (trust.isProfitHidden || completeness.blocksProfitability) cap = Math.min(cap, NO_PROFIT_CONFIDENCE_CAP);
  return cap;
}

/**
 * Cap a reported confidence score (0..100) by the trust context.
 * Returns the capped value plus a `capped` flag for ⚑ UI annotation.
 */
export function capConfidenceByTrust(
  score: number | null | undefined,
  trust: TrustContext | ProfitTrust,
): { value: number | null; capped: boolean } {
  if (score == null) return { value: null, capped: false };
  const max = "confidenceCap" in trust
    ? trust.confidenceCap
    : (trust.isProfitHidden ? NO_PROFIT_CONFIDENCE_CAP : 100);
  if (score > max) return { value: max, capped: true };
  return { value: score, capped: false };
}
