/**
 * Wave 13 · Sprint 2 — Command Center cockpit.
 *
 * Single-pane operations bridge:
 *   - Action Triage header (global ticker + lanes)
 *   - Pinned alerts: CashBleedBanner
 *   - System Trust, Stability, System Mode
 *   - Survival Horizon (cash runway)
 *   - Active Decision Contracts table (status / SLA / inaction cost)
 *   - Accountability + Closed-Loop Learning
 */
import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Activity, Flame, ListChecks } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";

import { AccountabilityPanel } from "@/components/accountability-panel";
import { LearningLoopPanel } from "@/components/learning-loop-panel";
import { FinancialStabilityScore } from "@/components/financial-stability-score";
import { CashBleedBanner } from "@/components/cash-bleed-banner";
import { SystemModeBanner } from "@/components/system-mode-banner";
import { SystemTrustGauge } from "@/components/system-trust-gauge";
import { ActionTriageHeader } from "@/components/action-triage-header";
import { SurvivalHorizonGauge } from "@/components/survival-horizon-gauge";

import { useSurvivalSignal } from "@/lib/use-survival-signal";
import {
  computeUserExecutionScore,
  nextEscalationLevel,
  slaForContract,
  escalationCostSar,
  type ContractRow,
} from "@/lib/accountability-engine";
import { hoursUntilDeadline } from "@/lib/decision-contract";
import { inactionElapsedSar } from "@/lib/inaction-urgency";

export const Route = createFileRoute("/_authenticated/command")({
  component: CommandCenterRoute,
});

function CommandCenterRoute() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { user } = useAuth();
  const signal = useSurvivalSignal();

  const { data: rows = [] } = useQuery({
    queryKey: ["command-contracts", user?.id ?? null],
    enabled: !!user?.id,
    queryFn: async (): Promise<ContractRow[]> => {
      const { data, error } = await supabase
        .from("decisions")
        .select("id,title,owner_id,deadline,commitment_status,created_at,started_at,completed_at,expected_sar")
        .eq("user_id", user!.id)
        .not("commitment_status", "is", null)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []).map((d) => ({
        id: d.id as string,
        ownerId: (d as { owner_id?: string | null }).owner_id ?? null,
        deadline: (d as { deadline?: string | null }).deadline ?? null,
        committedAt: (d as { created_at?: string | null }).created_at ?? null,
        startedAt: (d as { started_at?: string | null }).started_at ?? null,
        completedAt: (d as { completed_at?: string | null }).completed_at ?? null,
        status: ((d as { commitment_status?: string | null }).commitment_status ?? "uncommitted") as ContractRow["status"],
        expectedSar: (d as { expected_sar?: number | null }).expected_sar ?? null,
      })).map((r, i) => ({ ...r, _title: ((data ?? [])[i] as { title?: string }).title ?? "" } as ContractRow & { _title: string }));
    },
  });

  const score = useMemo(() => computeUserExecutionScore(rows, user?.id ?? null), [rows, user?.id]);

  // Global cost-of-inaction = sum of per-month exposure across active contracts.
  const globalInactionPerDay = useMemo(() => {
    return rows
      .filter((r) => r.status !== "completed" && r.status !== "failed")
      .reduce((acc, r) => acc + Math.max(0, (r.expectedSar ?? 0)) * 0.6 / 30, 0);
  }, [rows]);

  const globalInactionLost = useMemo(() => {
    return rows
      .filter((r) => r.status !== "completed" && r.status !== "failed" && r.deadline)
      .reduce((acc, r) => acc + inactionElapsedSar((r.expectedSar ?? 0) * 0.6, r.committedAt ?? new Date().toISOString()), 0);
  }, [rows]);

  // Aggregates for SurvivalHorizonGauge (best effort from survival signal).
  const cashAggregates = useMemo(() => ({
    cashOnHandSar: Math.max(0, signal.revenue - signal.cogs) * 2,
    revenue30dSar: signal.revenue,
    expense30dSar: signal.cogs,
  }), [signal]);

  const activeRows = rows.filter((r) => r.status !== "completed" && r.status !== "failed").slice(0, 12);

  return (
    <div className="container mx-auto max-w-6xl space-y-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{ar ? "مركز القيادة" : "Command Center"}</h1>
          <p className="text-xs text-muted-foreground">
            {ar ? "جسر العمليات — قرار، تنفيذ، قياس، تعلم." : "Operations bridge — decide, execute, measure, learn."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="gap-1 text-xs">
            <Activity className="h-3 w-3" />
            {ar ? "الدرجة" : "Score"}: {score.score}/100
          </Badge>
          {globalInactionPerDay > 0 && (
            <Badge variant="destructive" className="gap-1 text-xs tabular-nums">
              <Flame className="h-3 w-3" />
              −{Math.round(globalInactionLost).toLocaleString()} {ar ? "ر.س" : "SAR"}
              <span className="opacity-80">· ~{Math.round(globalInactionPerDay).toLocaleString()}/d</span>
            </Badge>
          )}
        </div>
      </header>

      <ActionTriageHeader />
      <CashBleedBanner />

      <div className="grid gap-4 md:grid-cols-2">
        <SystemTrustGauge />
        <SurvivalHorizonGauge aggregates={cashAggregates} />
      </div>

      <SystemModeBanner />
      <FinancialStabilityScore />

      <Card className="border-2">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ListChecks className="h-5 w-5" />
            {ar ? "العقود التنفيذية النشطة" : "Active Execution Contracts"}
            <Badge variant="outline" className="ml-auto text-[10px]">{activeRows.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {activeRows.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {ar
                ? "لا توجد عقود نشطة. ابدأ من بطاقة الإجراء التالي في لوحة التحكم."
                : "No active contracts. Start one from the Next Best Action card on the dashboard."}
            </p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {activeRows.map((r) => {
                const esc = nextEscalationLevel(r);
                const sla = slaForContract(r);
                const hrs = hoursUntilDeadline(r.deadline);
                const lost = escalationCostSar(r);
                const overdue = hrs < 0;
                return (
                  <li key={r.id} className={`rounded border p-2 ${overdue ? "border-destructive/40 bg-destructive/5" : "border-border bg-muted/20"}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[10px]">{r.id.slice(0, 8)}</span>
                      <Badge variant={overdue ? "destructive" : "secondary"} className="text-[10px] uppercase">
                        {r.status}
                      </Badge>
                      <span className="tabular-nums text-[10px] text-muted-foreground">
                        {overdue
                          ? (ar ? `متأخر ${Math.abs(Math.round(hrs))} س` : `Overdue ${Math.abs(Math.round(hrs))}h`)
                          : (ar ? `${Math.max(0, Math.round(hrs))} س متبقية` : `${Math.max(0, Math.round(hrs))}h left`)}
                      </span>
                      {(r.expectedSar ?? 0) > 0 && (
                        <span className="tabular-nums text-[10px] font-semibold">
                          {Math.round(r.expectedSar ?? 0).toLocaleString()} {ar ? "ر.س" : "SAR"}
                        </span>
                      )}
                      {esc.level >= 1 && (
                        <Badge variant={esc.level === 3 ? "destructive" : "default"} className="text-[9px] uppercase">
                          L{esc.level}
                        </Badge>
                      )}
                    </div>
                    {sla.hours > 0 && (
                      <div className="mt-1 h-1 w-full overflow-hidden rounded bg-muted">
                        <div
                          className={`h-full ${overdue ? "bg-destructive" : sla.elapsedPct > 50 ? "bg-amber-500" : "bg-primary"}`}
                          style={{ width: `${Math.min(100, sla.elapsedPct)}%` }}
                        />
                      </div>
                    )}
                    {lost > 0 && (
                      <div className="mt-0.5 text-[10px] tabular-nums text-destructive">
                        −{Math.round(lost).toLocaleString()} {ar ? "ر.س مفقودة منذ تجاوز الموعد" : "SAR lost since deadline"}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <AccountabilityPanel />
      <LearningLoopPanel />
    </div>
  );
}
