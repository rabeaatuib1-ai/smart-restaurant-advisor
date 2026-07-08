/**
 * Phase VI · Wave 5 — Decision Conflict Resolver Panel.
 *
 * Loads recent proposed decisions, projects each into the
 * ConflictDecision shape, runs the resolver, and surfaces:
 *  - Auto-merged decisions (with "Resolved Conflict" badge + explainability)
 *  - Suppressed lower-confidence decisions (rationale shown)
 *  - User-override conflicts (side-by-side, the user picks)
 *
 * Read-only for now — does not mutate the decisions table; original
 * decisions remain in the Decision Board for transparency.
 */

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { GitMerge, GitPullRequestClosed, AlertTriangle, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { resolveConflicts, type ConflictDecision } from "@/lib/decision-conflict-resolver";
import { useTr } from "@/lib/text-translator";
import { computeProfitability, type CogsEstimate } from "@/lib/profitability";
import { deriveProfitTrust, isPricingAction, clampActionPercentages } from "@/lib/profit-gate";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

interface DecisionRow {
  id: string;
  type: string;
  title: string;
  action: string;
  confidence: string;
  status: string;
  expected_impact: Record<string, unknown> | null;
  source_widgets: unknown;
  explanation: Record<string, unknown> | null;
}

function deriveScope(d: DecisionRow): ConflictDecision["scope"] {
  const t = `${d.type} ${d.title} ${d.action}`.toLowerCase();
  if (/\bsku\b|menu item/i.test(t)) return "sku";
  if (/supplier|vendor/i.test(t)) return "supplier";
  if (/category|department/i.test(t)) return "category";
  return "global";
}

function deriveMetric(d: DecisionRow): ConflictDecision["metric"] {
  const t = `${d.type} ${d.title} ${d.action}`.toLowerCase();
  if (/purchas/.test(t)) return "purchases";
  if (/stock|inventory|reorder/.test(t)) return "stock";
  if (/price|reprice|pricing/.test(t)) return "price";
  if (/expense|cost/.test(t)) return "expenses";
  if (/waste|leak/.test(t)) return "waste";
  return "other";
}

function deriveDirection(d: DecisionRow): ConflictDecision["direction"] {
  const t = `${d.title} ${d.action}`.toLowerCase();
  if (/(reduce|lower|cut|decrease|trim|eliminate|remove)/.test(t)) return "decrease";
  if (/(increase|raise|expand|boost|add|grow|promote)/.test(t)) return "increase";
  return "neutral";
}

function deriveImpact(d: DecisionRow): number {
  const ei = d.expected_impact ?? {};
  const candidates = [ei.projected_savings_sar, ei.monthlySavingsSAR, ei.cashFreedSAR, ei.impact_sar, ei.amount_sar, ei.priority_score];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 1000;
}

function deriveConfidence(c: string): number {
  return c === "high" ? 0.85 : c === "medium" ? 0.65 : 0.4;
}

export function DecisionConflictPanel() {
  const { user } = useAuth();
  const tr = useTr();
  const { data: decisions = [] } = useQuery({
    queryKey: ["wave5-decisions", user?.id],
    enabled: !!user,
    staleTime: 30_000,
    queryFn: async (): Promise<DecisionRow[]> => {
      const { data, error } = await supabase
        .from("decisions")
        .select("id,type,title,action,confidence,status,expected_impact,source_widgets,explanation")
        .in("status", ["proposed", "approved"])
        .order("created_at", { ascending: false })
        .limit(60);
      if (error) throw error;
      return (data ?? []) as unknown as DecisionRow[];
    },
  });

  // Profit trust gate — drives "pricing actions suppressed" behavior.
  const { data: trustDatasets = [] } = useQuery({
    queryKey: ["profit-trust-datasets-conflict", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<DatasetRecord[]> => {
      const { data, error } = await supabase
        .from("datasets")
        .select("id,name,created_at,summary,parsed_data,source_priority,source_system")
        .is("deleted_at", null);
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });
  const { data: trustEstimates = [] } = useQuery({
    queryKey: ["cogs-estimates", user?.id],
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
  const trust = useMemo(
    () => deriveProfitTrust(computeProfitability(trustDatasets, trustEstimates)),
    [trustDatasets, trustEstimates],
  );

  // When profit is hidden, pricing decisions are dropped from the resolver
  // entirely — they cannot be safely acted on without trusted margin data.
  const eligibleDecisions = useMemo(() => {
    if (!trust.isProfitHidden) return decisions;
    return decisions.filter((d) => !isPricingAction({ type: d.type, title: d.title, action: d.action }));
  }, [decisions, trust.isProfitHidden]);
  const suppressedPricingCount = decisions.length - eligibleDecisions.length;

  const resolution = useMemo(() => {
    const projected: ConflictDecision[] = eligibleDecisions.map((d) => ({
      id: d.id,
      type: d.type,
      title: d.title,
      action: clampActionPercentages(d.action, isPricingAction(d) ? "price" : "generic"),
      scope: deriveScope(d),
      scopeValue: null,
      direction: deriveDirection(d),
      metric: deriveMetric(d),
      impactSar: deriveImpact(d),
      confidence: deriveConfidence(d.confidence),
      timeHorizon: "short",
    }));
    return resolveConflicts(projected);
  }, [eligibleDecisions]);

  const merged = resolution.resolved.filter((r) => r.strategy === "auto_merge");
  const suppressed = resolution.resolved.filter((r) => r.strategy === "suppress_lower");
  const overrides = resolution.conflicts;

  if (decisions.length === 0) return null;
  if (merged.length === 0 && suppressed.length === 0 && overrides.length === 0) {
    return (
      <section className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
        <div className="flex items-center gap-2 mb-1">
          <GitMerge className="h-4 w-4 text-primary" />
          <h3 className="font-display font-semibold text-sm">{tr("Decision Conflict Resolver")}</h3>
          <Badge variant="secondary" className="text-[10px]">{tr("No conflicts")}</Badge>
        </div>
        <p className="text-xs text-muted-foreground">{tr("All pending decisions are internally consistent.")}</p>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      {trust.isProfitHidden && suppressedPricingCount > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
          <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-amber-700 dark:text-amber-300">
              {tr("Pricing actions suppressed")}
            </p>
            <p className="text-muted-foreground mt-0.5">
              {tr(`${suppressedPricingCount} pricing decision(s) were withheld because profitability data is incomplete. Upload actual COGS to unlock pricing recommendations.`)}
            </p>
          </div>
        </div>
      )}
      <div className="flex items-center gap-2 flex-wrap">
        <GitMerge className="h-4 w-4 text-primary" />
        <h3 className="font-display font-semibold text-sm">{tr("Decision Conflict Resolver")}</h3>
        <Badge className="text-[10px] bg-[oklch(0.55_0.15_155)] text-white hover:bg-[oklch(0.55_0.15_155)]">
          {tr(`${merged.length} Auto-resolved`)}
        </Badge>
        <Badge variant="outline" className="text-[10px] border-warning text-[oklch(0.45_0.14_70)]">
          {tr(`${overrides.length} Needs review`)}
        </Badge>
        <Badge variant="secondary" className="text-[10px]">
          {tr(`${suppressed.length} Suppressed`)}
        </Badge>
      </div>
      <p className="text-[11px] text-muted-foreground -mt-1">
        <span className="font-semibold text-foreground">{tr("Auto-resolved")}</span> = {tr("merged to avoid conflicting actions")} ·{" "}
        <span className="font-semibold text-foreground">{tr("Suppressed")}</span> = {tr("lower confidence / lower impact")} ·{" "}
        <span className="font-semibold text-foreground">{tr("Needs review")}</span> = {tr("similar impact, user decision required")}
      </p>

      {merged.length > 0 && (
        <div className="space-y-2">
          {merged.map((r) => (
            <article key={r.resolved.id} className="rounded-xl border border-[oklch(0.55_0.15_155)]/30 bg-[oklch(0.97_0.03_155)] p-4">
              <div className="flex items-start gap-2 mb-1.5 flex-wrap">
                <Badge className="text-[10px] uppercase bg-[oklch(0.55_0.15_155)] text-white hover:bg-[oklch(0.55_0.15_155)]">{tr("Auto-resolved")}</Badge>
                <span className="text-[10px] text-muted-foreground">{tr("merged to avoid conflicting actions")}</span>
              </div>
              <h4 className="font-semibold text-sm">{tr(r.resolved.title)}</h4>
              <p className="text-sm text-muted-foreground mt-0.5">{tr(r.resolved.action)}</p>
              <p className="text-[11px] mt-2 italic text-muted-foreground">↳ {tr(r.rationale)}</p>
            </article>
          ))}
        </div>
      )}

      {suppressed.length > 0 && (
        <div className="space-y-2">
          {suppressed.map((r) => (
            <article key={r.resolved.id} className="rounded-xl border border-border bg-secondary/30 p-3">
              <div className="flex items-start gap-2 mb-1 flex-wrap">
                <Badge variant="secondary" className="text-[10px] uppercase"><GitPullRequestClosed className="h-3 w-3 mr-1" />{tr("Suppressed")}</Badge>
                <span className="text-[10px] text-muted-foreground">{tr("lower confidence / lower impact")}</span>
              </div>
              <p className="text-xs text-muted-foreground">{tr(r.rationale)}</p>
            </article>
          ))}
        </div>
      )}




      {overrides.length > 0 && (
        <div className="space-y-2">
          {overrides.map((c, i) => {
            const pair = c.ids.map((id) => decisions.find((d) => d.id === id)).filter(Boolean) as DecisionRow[];
            return (
              <article key={i} className="rounded-xl border border-warning/40 bg-warning/5 p-4">
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <AlertTriangle className="h-4 w-4 text-[oklch(0.55_0.16_70)]" />
                  <Badge variant="outline" className="text-[10px] uppercase border-warning text-[oklch(0.45_0.14_70)]">{tr("Needs your decision")}</Badge>
                  <span className="text-[10px] text-muted-foreground">{tr("similar impact — user decision required")}</span>
                </div>
                <p className="text-[11px] text-muted-foreground mb-2">{tr(c.reason)}</p>
                <div className="grid md:grid-cols-2 gap-2">
                  {pair.map((d) => (
                    <div key={d.id} className="rounded-lg border border-border bg-background/60 p-2.5">
                      <p className="text-xs font-semibold">{tr(d.title)}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">{tr(d.action)}</p>
                      <Badge variant="outline" className="text-[9px] mt-1.5">{tr(`${d.confidence} confidence`)}</Badge>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
