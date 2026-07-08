import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { AlertCircle, ArrowRight, Database, Archive, Trash2, History, Check, GitCompare } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { useTr } from "@/lib/text-translator";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { useDashFilters } from "@/lib/dashboard-context";
import { DashboardFilterBar } from "@/components/dashboard-filters";
import { PersonaView } from "@/components/persona-views";
import { ComparisonBanner } from "@/components/comparison-banner";
import { HealthScore } from "@/components/health-score";
import { MenuMatrix } from "@/components/menu-matrix";
import { VendorIntelligence } from "@/components/vendor-intelligence";
import { DecisionBoardSection } from "@/components/decision-board-section";
import { DecisionAccuracy } from "@/components/decision-accuracy";
import { DashboardIntelligenceHeader } from "@/components/dashboard-intelligence-header";
import { BranchSelector } from "@/components/branch-selector";
import { RequiredDataGate } from "@/components/required-data-gate";
import { DataOnboardingWizard } from "@/components/data-onboarding-wizard";
import { PendingApprovals } from "@/components/pending-approvals";
import { ExecutionScoreCard } from "@/components/execution-score-card";
import { DailyFocus } from "@/components/daily-focus";
import { ImpactVarianceChart } from "@/components/impact-variance-chart";
import { UnifiedDataMap } from "@/components/unified-data-map";
import { ProfitabilityBreakdown } from "@/components/profitability-breakdown";
import { SkuIntelligencePanel } from "@/components/sku-intelligence-panel";
import { SupplierIntelligencePanel } from "@/components/supplier-intelligence-panel";
import { ExpenseIntelligencePanel } from "@/components/expense-intelligence-panel";
import { FinancialHealthScoreCard } from "@/components/financial-health-score";
import { TrialBalancePanel } from "@/components/trial-balance-panel";
import { BalanceSheetPanel } from "@/components/balance-sheet-panel";
import { WasteLeakagePanel } from "@/components/waste-leakage-panel";
import { CrossIntelligencePanel } from "@/components/cross-intelligence-panel";
import { Wave5TrustLayer } from "@/components/wave5-trust-layer";
import { DecisionConflictPanel } from "@/components/decision-conflict-panel";
import { ReadinessBanner } from "@/components/readiness-banner";
import { CostActivationPanel } from "@/components/cost-activation-panel";
import { SurvivalModeBanner } from "@/components/survival-mode-banner";
import { SystemModeBanner } from "@/components/system-mode-banner";
import { CashBleedBanner } from "@/components/cash-bleed-banner";
import { FinancialStabilityScore } from "@/components/financial-stability-score";
import { UnlockMissionsPanel } from "@/components/unlock-mission-card";
import { DataHealthPanel } from "@/components/data-health-panel";
import { SystemKpiStrip } from "@/components/system-kpi-strip";
import { SystemTrustGauge } from "@/components/system-trust-gauge";
import { ActionTriageHeader } from "@/components/action-triage-header";
import { SupplierIntelligenceUnlock } from "@/components/supplier-intelligence-unlock";
import { FirstTimeActivation } from "@/components/first-time-activation";
import { DecisionCompressionPanel } from "@/components/decision-compression-panel";
import { NextBestActionCard } from "@/components/next-best-action-card";
import { ExecutionContractCard } from "@/components/execution-contract-card";
import { SingleThreadFocus } from "@/components/single-thread-focus";
import { AccountabilityPanel } from "@/components/accountability-panel";
import { LearningLoopPanel } from "@/components/learning-loop-panel";
import { pickNextBestAction } from "@/lib/next-best-action";
import { planPipeline } from "@/lib/execution-pipeline";
import { deriveSystemMode } from "@/lib/system-mode";
import { evaluateCompleteness } from "@/lib/data-completeness";
import type { CompressionCandidate } from "@/lib/decision-compression";
import type { DatasetRecord } from "@/lib/dataset-aggregator";
import { BIProvider } from "@/lib/bi-context";
import { TimeWindowSwitcher } from "@/components/bi/time-window-switcher";
import { DrillBreadcrumb } from "@/components/bi/drill-breadcrumb";
import { useRealtimeAlerts } from "@/hooks/use-realtime-alerts";
import { usePersona } from "@/lib/persona";
import { rootCauseKey } from "@/lib/insight-dedup";
import { useProfitTrust, capConfidenceByTrust } from "@/lib/use-profit-trust";
import { applyDecisionPolicy } from "@/lib/decision-policy";
import { TIER_LABELS } from "@/lib/profit-gate";
import { ShieldAlert } from "lucide-react";


export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Executive Dashboard — Smart Advisor" }] }),
  component: DashboardPage,
});

interface Insight {
  id: string;
  title: string;
  situation: string;
  recommendation: string;
  impact: string;
  priority: string;
  category: string | null;
  created_at: string;
  priority_score: number | null;
  effort: "quick_win" | "medium" | "heavy_lift" | null;
  so_what: string | null;
  action: string | null;
  expected_outcome: string | null;
  risk: string | null;
  framework_category: "operational" | "financial" | "menu_engineering" | null;
  confidence_score: number | null;
  data_sources: string[] | null;
}

function DashboardPage() {
  return (
    <BIProvider>
      <Dashboard />
    </BIProvider>
  );
}

function Dashboard() {
  const { t, locale, dir } = useI18n();
  const { user } = useAuth();
  const { effectivePersona } = usePersona();
  const { activeSessionId, setActiveSessionId, sessionEpoch } = useDashFilters();
  const qc = useQueryClient();
  const arrow = dir === "rtl" ? "rotate-180" : "";
  useRealtimeAlerts();

  const { data: sessions = [] } = useQuery({
    queryKey: ["analysis-sessions", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Array<{
      id: string; name: string; status: string; created_at: string;
      mode: "standard" | "comparison"; baseline_session_id: string | null;
    }>> => {
      const { data, error } = await supabase
        .from("analysis_sessions")
        .select("id,name,status,created_at,mode,baseline_session_id")
        .neq("status", "deleted")
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as unknown as Array<{
        id: string; name: string; status: string; created_at: string;
        mode: "standard" | "comparison"; baseline_session_id: string | null;
      }>;
    },
  });

  const activeSessions = sessions.filter((s) => s.status === "active");
  const archivedSessions = sessions.filter((s) => s.status === "archived");
  const currentSession = sessions.find((s) => s.id === activeSessionId) ?? null;

  // Wave 10 · Phase B — dataset presence for First-Activation + Supplier unlock.
  const { data: dashDatasets = [] } = useQuery({
    queryKey: ["dashboard-datasets-presence", user?.id, activeSessionId, sessionEpoch],
    enabled: !!user,
    queryFn: async (): Promise<DatasetRecord[]> => {
      let q = supabase.from("datasets").select("id,name,summary").is("deleted_at", null);
      if (activeSessionId) q = q.eq("analysis_session_id", activeSessionId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });
  const presence = useMemo(() => evaluateCompleteness(dashDatasets), [dashDatasets]);
  const hasSales = presence.present.includes("sales");
  const hasPurchases = presence.present.includes("purchases");
  const hasItems = presence.present.includes("cogs_linkage");


  const { data: insights = [] } = useQuery({
    queryKey: ["insights", user?.id, effectivePersona, activeSessionId, sessionEpoch],
    enabled: !!user,
    gcTime: 0,
    staleTime: 0,
    queryFn: async (): Promise<Insight[]> => {
      const fwCat =
        effectivePersona === "ceo" ? null :
        effectivePersona === "finance" ? "financial" :
        "operational";
      let q = supabase
        .from("insights")
        .select("id,title,situation,recommendation,impact,priority,category,created_at,priority_score,effort,so_what,action,expected_outcome,risk,framework_category,confidence_score,data_sources")
        .is("deleted_at", null)
        .order("priority_score", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .limit(20);
      if (activeSessionId) q = q.eq("analysis_session_id", activeSessionId);
      if (fwCat) q = q.or(`framework_category.eq.${fwCat},framework_category.is.null`);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as Insight[];
    },
  });

  async function updateSession(id: string, status: "active" | "archived" | "deleted") {
    const { error } = await supabase.from("analysis_sessions").update({ status }).eq("id", id);
    if (error) { toast.error(error.message); return; }
    if (status === "deleted" && activeSessionId === id) setActiveSessionId(null);
    if (status === "archived" && activeSessionId === id) setActiveSessionId(null);
    qc.invalidateQueries({ queryKey: ["analysis-sessions", user?.id] });
    qc.invalidateQueries({ queryKey: ["insights", user?.id] });
    qc.invalidateQueries({ queryKey: ["datasets-full", user?.id] });
    toast.success(
      status === "archived" ? (locale === "ar" ? "تمت الأرشفة" : "Archived")
      : status === "deleted" ? (locale === "ar" ? "تم الحذف" : "Deleted")
      : (locale === "ar" ? "تم الاسترجاع" : "Restored"),
    );
  }

  async function deleteAllSessions() {
    if (!user?.id) return;
    const confirmMsg = locale === "ar"
      ? "هل أنت متأكد من حذف جميع المحادثات والبيانات والرؤى؟ لا يمكن التراجع."
      : "Delete ALL conversations, datasets and insights? This cannot be undone.";
    if (!window.confirm(confirmMsg)) return;
    const [s, i, d] = await Promise.all([
      supabase.from("analysis_sessions").update({ status: "deleted" }).eq("user_id", user.id).in("status", ["active", "archived"]),
      supabase.from("insights").delete().eq("user_id", user.id),
      supabase.from("datasets").delete().eq("user_id", user.id),
    ]);
    const err = s.error || i.error || d.error;
    if (err) { toast.error(err.message); return; }
    setActiveSessionId(null);
    qc.invalidateQueries({ queryKey: ["analysis-sessions", user.id] });
    qc.invalidateQueries({ queryKey: ["insights", user.id] });
    qc.invalidateQueries({ queryKey: ["datasets-full", user.id] });
    toast.success(locale === "ar" ? "تم حذف كل شيء" : "Everything deleted");
  }

  const personaTitle =
    effectivePersona === "ceo" ? (locale === "ar" ? "اللوحة الاستراتيجية" : "Strategic View")
    : effectivePersona === "finance" ? (locale === "ar" ? "اللوحة المالية" : "Finance View")
    : effectivePersona === "branch_manager" ? (locale === "ar" ? "لوحة مدير الفرع" : "Branch Manager View")
    : (locale === "ar" ? "لوحة العمليات" : "Operations View");
  const [showAllInsights, setShowAllInsights] = useState(false);
  const dedupedInsights = useMemo(() => {
    // Semantic root-cause grouping — collapses "COGS > 100%",
    // "Food cost too high", "Cost exceeds revenue" into a single FOOD_COST entry.
    const m = new Map<string, { insight: Insight; count: number; survivalRisk: boolean }>();
    for (const i of insights) {
      const key = rootCauseKey({ title: i.title, category: i.category, rootCause: i.so_what });
      const text = `${i.title} ${i.so_what ?? ""} ${i.situation ?? ""}`.toLowerCase();
      // Survival risk = financial-existential issues (cost > revenue, cash burn,
      // negative margin, insolvency signals). These are bumped to the top.
      const survivalRisk =
        /cogs.*(>|exceed|over).*100|cost.*exceed.*revenue|negative.*margin|cash.*burn|insolven|إفلاس|تكلفة.*تتجاوز|هامش.*سالب/.test(text)
        || (i.priority ?? "").toLowerCase() === "critical";
      const existing = m.get(key);
      if (existing) {
        existing.count += 1;
        existing.survivalRisk ||= survivalRisk;
        // keep the highest-priority insight as representative
        if ((i.priority_score ?? 0) > (existing.insight.priority_score ?? 0)) {
          existing.insight = i;
        }
      } else {
        m.set(key, { insight: i, count: 1, survivalRisk });
      }
    }
    // Sort: survival risk first, then by priority_score desc.
    return Array.from(m.values()).sort((a, b) => {
      if (a.survivalRisk !== b.survivalRisk) return a.survivalRisk ? -1 : 1;
      return (b.insight.priority_score ?? 0) - (a.insight.priority_score ?? 0);
    });
  }, [insights]);
  const visibleInsightGroups = showAllInsights ? dedupedInsights : dedupedInsights.slice(0, 3);

  // Wave 10 · Phase B — Decision Compression candidates from insights.
  const compressionCandidates = useMemo<CompressionCandidate[]>(() => {
    return dedupedInsights.map((g) => {
      const ins = g.insight;
      const conf = ins.confidence_score ?? 50;
      const urgency = ins.priority === "high" || g.survivalRisk ? 0.9
        : ins.priority === "medium" ? 0.6 : 0.35;
      return {
        id: ins.id,
        title_en: ins.title,
        title_ar: ins.title,
        body_en: ins.action ?? ins.recommendation ?? ins.situation ?? "",
        body_ar: ins.action ?? ins.recommendation ?? ins.situation ?? "",
        rootCauseKey: rootCauseKey({ title: ins.title, category: ins.category, rootCause: ins.so_what }),
        kind: ins.framework_category ?? null,
        inputs: {
          impactSar: (ins.priority_score ?? 0) * 1000,
          referenceSar: 100_000,
          confidence: conf,
          urgency,
        },
      };
    });
  }, [dedupedInsights]);


  return (
    <div className="container mx-auto px-4 py-6 space-y-6">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">{personaTitle}</div>
          <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight">
            {locale === "ar" ? "اللوحة التنفيذية" : "Executive Dashboard"}
          </h1>
          <div className="text-xs text-muted-foreground mt-1">
            {t("active_session")}: <span className="font-medium text-foreground">{currentSession?.name ?? t("no_active_session")}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <BranchSelector />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <History className="h-4 w-4" />
                {t("recent_analyses")}
                <Badge variant="secondary" className="ms-1 text-[10px]">{sessions.length}</Badge>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-80">
              {sessions.length >= 2 && (
                <>
                  <DropdownMenuItem asChild>
                    <Link
                      to="/dashboard/compare"
                      search={{ a: activeSessions[0]?.id ?? sessions[0]?.id, b: activeSessions[1]?.id ?? sessions[1]?.id }}
                      className="flex items-center gap-2"
                    >
                      <GitCompare className="h-4 w-4 text-primary" />
                      <span className="font-medium">{t("compare_sessions")}</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem onClick={() => setActiveSessionId(null)}>
                {activeSessionId === null && <Check className="h-4 w-4" />}
                <span className={activeSessionId === null ? "" : "ms-6"}>{t("no_active_session")}</span>
              </DropdownMenuItem>
              {activeSessions.length > 0 && <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">{locale === "ar" ? "نشطة" : "Active"}</DropdownMenuLabel>}
              {activeSessions.map((s) => (
                <SessionRow
                  key={s.id}
                  session={s}
                  active={s.id === activeSessionId}
                  onSelect={() => setActiveSessionId(s.id)}
                  onArchive={() => updateSession(s.id, "archived")}
                  onDelete={() => updateSession(s.id, "deleted")}
                  archiveLabel={t("archive")}
                  deleteLabel={locale === "ar" ? "حذف" : "Delete"}
                />
              ))}
              {archivedSessions.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">{locale === "ar" ? "مؤرشفة" : "Archived"}</DropdownMenuLabel>
                  {archivedSessions.map((s) => (
                    <SessionRow
                      key={s.id}
                      session={s}
                      active={false}
                      onSelect={() => { updateSession(s.id, "active"); setActiveSessionId(s.id); }}
                      onArchive={() => updateSession(s.id, "active")}
                      onDelete={() => updateSession(s.id, "deleted")}
                      archiveLabel={t("unarchive")}
                      deleteLabel={locale === "ar" ? "حذف" : "Delete"}
                    />
                  ))}
                </>
              )}
              {sessions.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={(e) => { e.preventDefault(); deleteAllSessions(); }}
                    className="text-destructive focus:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>{locale === "ar" ? "حذف جميع المحادثات" : "Delete all conversations"}</span>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" size="sm" onClick={deleteAllSessions} className="text-destructive hover:text-destructive border-destructive/40 hover:bg-destructive/10">
            <Trash2 className="h-4 w-4" />
            {locale === "ar" ? "حذف الكل" : "Delete all"}
          </Button>
          <Button asChild>
            <Link to="/ingest">
              <Database className="h-4 w-4" />
              {locale === "ar" ? "استيرد بيانات" : "Import data"}
              <ArrowRight className={`h-4 w-4 ${arrow}`} />
            </Link>
          </Button>
        </div>
      </div>

      <DashboardFilterBar />

      {/* Phase 8 · Wave 8.C — Interactive BI controls */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <DrillBreadcrumb />
        <TimeWindowSwitcher />
      </div>

      {currentSession && currentSession.mode === "comparison" && currentSession.baseline_session_id && (
        <ComparisonBanner
          targetSessionId={currentSession.id}
          baselineSessionId={currentSession.baseline_session_id}
          baselineName={sessions.find((s) => s.id === currentSession.baseline_session_id)?.name}
        />
      )}

      <PersonaView />

      {/* Wave 10 · Phase B — First-24h Guided Activation (auto-hides when 3/3 done) */}
      <FirstTimeActivation
        hasSales={hasSales}
        hasPurchases={hasPurchases}
        hasItems={hasItems}
      />

      {/* Wave 10 · Phase B — Command Center (was: Action-First triage) */}
      <ActionTriageHeader />
      {/* Wave 10 · Phase A — Unified System Trust gauge */}
      <div id="system-trust">
        <SystemTrustGauge />
      </div>

      {/* Phase 7 · Wave B (Hardening) — Survival Mode (above readiness when active) */}
      {/* Phase 9 · Wave 9.A — Cash bleed alert (top priority, above survival) */}
      <div id="cash-bleed">
        <CashBleedBanner />
      </div>
      <SurvivalModeBanner />
      {/* Phase 9 · Wave 9.A (Hardening) — Financial Stability composite */}
      <FinancialStabilityScore />
      {/* Phase 9 · Wave 9.C — System-level KPI strip + adoption funnel */}
      <SystemKpiStrip />
      {/* Phase 8 · Wave 8.B — Data Health Score + one-click fixes */}
      <div id="data-health">
        <DataHealthPanel />
      </div>
      {/* Phase 9 · Wave 9.B — Locked analytics as unlock missions */}
      <UnlockMissionsPanel />
      {/* Wave 10 · Phase B — Supplier Intelligence unlock (shown when purchases missing) */}
      <SupplierIntelligenceUnlock show={!hasPurchases} />
      {/* Wave 10 · Phase B — Decision Compression (Top 3 from N) */}
      <DecisionCompressionPanel candidates={compressionCandidates} />
      {/* Wave 11 · Phase A — Next Best Action (single primary + cost-of-inaction) */}
      {/* Wave 12 · Phase A — Execution Contract + Single-Thread Focus (Survival) */}
      {(() => {
        const next = pickNextBestAction(compressionCandidates);
        const mode = deriveSystemMode({}).mode;
        const plan = planPipeline({
          next,
          trustScore: 60,
          autonomousEnabled: false,
          currentUserId: user?.id ?? null,
        });
        const contract = plan ? <ExecutionContractCard plan={plan} /> : null;
        const nba = <NextBestActionCard candidates={compressionCandidates} />;
        return (
          <SingleThreadFocus systemMode={mode} primary={<>{contract}{nba}</>}>
            {contract}
            {nba}
          </SingleThreadFocus>
        );
      })()}
      {/* Wave 11 · Phase B — System Mode (Survival / Stabilization / Growth) */}
      <SystemModeBanner />
      {/* Wave 13 — Accountability + Closed-loop Learning */}
      <AccountabilityPanel />
      <LearningLoopPanel />
      {/* Phase VII · Wave A — Readiness gate + Cost activation (always above the fold) */}
      <ReadinessBanner />
      <CostActivationPanel />


      {/* Phase V — Guided onboarding (replaces simple gate) */}
      <DataOnboardingWizard />
      <RequiredDataGate />

      {/* Phase VI · Wave 1 — Unified Financial Model + Smart Profitability */}
      <UnifiedDataMap />
      <ProfitabilityBreakdown />

      {/* Phase VI · Wave 2 — SKU / Supplier / Expense Intelligence */}
      <SkuIntelligencePanel />
      <SupplierIntelligencePanel />
      <ExpenseIntelligencePanel />

      {/* Phase VI · Wave 4 — Cross-Dataset Intelligence (AI CFO brain) */}
      <CrossIntelligencePanel />

      {/* Phase VI · Wave 5 — Trust & Reconciliation Layer (top priority) */}
      <Wave5TrustLayer />
      <DecisionConflictPanel />

      {/* Phase VI · Wave 3 — Financial Control + Risk Layer */}
      <FinancialHealthScoreCard />
      <TrialBalancePanel />
      <BalanceSheetPanel />
      <WasteLeakagePanel />

      {/* Phase V — Daily Focus + Execution Score */}
      <DailyFocus />
      <ExecutionScoreCard />

      {/* Phase II — Enterprise intelligence header */}
      <DashboardIntelligenceHeader />

      {/* Phase IV — Pending approvals from Rule Engine */}
      <PendingApprovals />


      {/* Intelligence Layer — Phase 1 */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <HealthScore />
        <MenuMatrix />
      </div>

      {/* Decision Engine + Combo strategies */}
      <div id="decision-board">
        <DecisionBoardSection />
      </div>

      {/* Phase V — Projected vs Actual impact */}
      <ImpactVarianceChart />

      {/* AI Accuracy — projected vs actual */}
      <DecisionAccuracy />

      {/* Strategic Analytics & Decision Support Engine */}
      <VendorIntelligence />

      {/* AI Feed */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-xl font-semibold tracking-tight">{t("ai_feed")}</h2>
          <div className="flex items-center gap-2">
            {dedupedInsights.length > 3 && !showAllInsights && (
              <Button variant="ghost" size="sm" onClick={() => setShowAllInsights(true)} className="h-7 text-xs">
                {locale === "ar" ? "عرض الكل" : "View all"}
              </Button>
            )}
            <Badge variant="secondary" className="text-xs">Top {Math.min(3, dedupedInsights.length)} / {dedupedInsights.length}</Badge>
          </div>
        </div>
        {insights.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card/40 p-12 text-center">
            <AlertCircle className="h-8 w-8 mx-auto text-muted-foreground mb-3" />
            <p className="text-sm text-muted-foreground mb-4">{t("no_insights")}</p>
            <Button asChild>
              <Link to="/ingest">{locale === "ar" ? "ارفع بياناتك الآن" : "Upload your data"}</Link>
            </Button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {visibleInsightGroups.map((g) => <InsightCard key={g.insight.id} insight={g.insight} duplicateCount={g.count} />)}
          </div>
        )}
      </section>
    </div>
  );
}

function InsightCard({ insight, duplicateCount = 1 }: { insight: Insight; duplicateCount?: number }) {
  const { t, locale } = useI18n();
  const tr = useTr();
  const trust = useProfitTrust();
  const cappedConfidence = capConfidenceByTrust(insight.confidence_score, trust);

  // Phase VII · Phase 4 — Unified Decision Consistency Layer.
  // Every insight passes through the policy gate BEFORE render so that the
  // AI feed cannot produce "Raise prices 25%" / "Stop purchasing" / "Insolvency
  // Risk" when the dashboard layer would otherwise hard-lock those decisions.
  const policy = applyDecisionPolicy(
    {
      title: insight.title,
      situation: insight.situation,
      action: insight.action || insight.recommendation,
      expected_outcome: insight.expected_outcome || insight.impact,
      risk: insight.risk,
      so_what: insight.so_what,
      priority: insight.priority,
      confidence: cappedConfidence.value,
    },
    trust,
    locale === "ar" ? "ar" : "en",
  );

  const priorityStyles: Record<string, string> = {
    high: "bg-destructive/10 text-destructive border-destructive/20",
    medium: "bg-warning/15 text-[oklch(0.45_0.14_70)] border-warning/30",
    low: "bg-secondary text-secondary-foreground border-border",
  };
  const priorityLabel =
    policy.priority === "high" ? t("priority_high") :
    policy.priority === "medium" ? t("priority_medium") : t("priority_low");
  const effortLabel = insight.effort === "quick_win" ? t("effort_quick_win")
    : insight.effort === "heavy_lift" ? t("effort_heavy_lift")
    : t("effort_medium");
  const catLabel = insight.framework_category === "menu_engineering" ? t("cat_menu_engineering")
    : insight.framework_category === "financial" ? t("cat_financial")
    : insight.framework_category === "operational" ? t("cat_operational")
    : null;
  const score = insight.priority_score ?? null;
  const tierMeta = TIER_LABELS[policy.tier];
  const tierTone =
    policy.tier === "action" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
    : policy.tier === "suggestion" ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
    : "bg-secondary text-muted-foreground border-border";

  return (
    <article className="rounded-xl border border-border/70 bg-card p-5 shadow-card hover:shadow-elegant transition-shadow">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
            {catLabel && <span className="inline-flex items-center rounded-md border border-primary/20 bg-primary/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">{catLabel}</span>}
            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${priorityStyles[policy.priority] ?? priorityStyles.low}`}>{priorityLabel}</span>
            <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${tierTone}`} title={locale === "ar" ? tierMeta.hint_ar : tierMeta.hint_en}>
              {locale === "ar" ? tierMeta.ar : tierMeta.en}
            </span>
            <span className="inline-flex items-center rounded-md border border-border bg-secondary/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{t("fw_effort")}: {effortLabel}</span>
            {duplicateCount > 1 && (
              <span className="inline-flex items-center rounded-md border border-primary/20 bg-primary/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                {locale === "ar" ? `${duplicateCount} سيناريوهات` : `${duplicateCount} scenarios`}
              </span>
            )}
          </div>
          <h3 className="font-display font-semibold leading-tight">{tr(policy.title)}</h3>
        </div>
        {score !== null && (
          <div className="shrink-0 text-center rounded-lg border border-border bg-secondary/30 px-2.5 py-1.5">
            <div className="font-display text-lg font-bold leading-none tabular-nums">{score}</div>
            <div className="text-[9px] uppercase tracking-wider text-muted-foreground mt-0.5">{locale === "ar" ? "/10" : "/10"}</div>
          </div>
        )}
      </div>

      {policy.sanitized && (
        <div className="mb-3 flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-2.5 py-2 text-[11px] text-amber-700 dark:text-amber-300">
          <ShieldAlert className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>{locale === "ar" ? (policy.reasonAr ?? "تم تعديل التوصية لتلتزم بمستوى الثقة وجودة البيانات.") : (policy.reasonEn ?? "Recommendation adjusted to match data-confidence tier.")}</span>
        </div>
      )}

      <dl className="space-y-2.5 text-sm">
        {policy.situation && <Block label={t("situation")}>{tr(policy.situation)}</Block>}
        {policy.so_what && <Block label={t("fw_so_what")} accent>{tr(policy.so_what)}</Block>}
        {policy.action && <Block label={t("fw_action")} accent>{tr(policy.action)}</Block>}
        {policy.expected_outcome && <Block label={t("fw_outcome")} highlight={!policy.hideMonetaryOutcome}>{tr(policy.expected_outcome)}</Block>}
        {policy.risk && <Block label={t("fw_risk")}>{tr(policy.risk)}</Block>}
      </dl>
      {(insight.confidence_score != null || (insight.data_sources && insight.data_sources.length > 0)) && (
        <div className="mt-3 pt-3 border-t border-border/60 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]">
          {cappedConfidence.value != null && (
            <span className="inline-flex items-center gap-1.5" title={cappedConfidence.capped ? (locale === "ar" ? "تم تقييد الثقة بسبب نقص البيانات" : "Capped by data completeness") : undefined}>
              <span className="text-muted-foreground uppercase tracking-wider text-[9px] font-semibold">{t("fw_confidence")}</span>
              <span className="inline-flex h-1.5 w-16 overflow-hidden rounded-full bg-secondary">
                <span className={`h-full ${cappedConfidence.capped ? "bg-amber-500" : "bg-primary"}`} style={{ width: `${Math.max(0, Math.min(100, cappedConfidence.value))}%` }} />
              </span>
              <span className="font-semibold tabular-nums">{cappedConfidence.value}%{cappedConfidence.capped && <span className="ms-1 text-amber-600 dark:text-amber-400" aria-label="capped">⚑</span>}</span>
            </span>
          )}

          {insight.data_sources && insight.data_sources.length > 0 && (
            <span className="inline-flex items-center gap-1 text-muted-foreground min-w-0">
              <span className="uppercase tracking-wider text-[9px] font-semibold shrink-0">{t("fw_sources")}:</span>
              <span className="truncate font-mono text-[10px]">{insight.data_sources.slice(0, 4).join(", ")}</span>
            </span>
          )}
        </div>
      )}
    </article>
  );
}

function Block({ label, children, accent, highlight }: { label: string; children: React.ReactNode; accent?: boolean; highlight?: boolean }) {
  return (
    <div>
      <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-0.5">{label}</dt>
      <dd className={`text-sm leading-relaxed ${accent ? "text-foreground font-medium" : "text-muted-foreground"} ${highlight ? "text-[oklch(0.4_0.14_155)] font-semibold" : ""}`}>{children}</dd>
    </div>
  );
}

function SessionRow({
  session, active, onSelect, onArchive, onDelete, archiveLabel, deleteLabel,
}: {
  session: { id: string; name: string; created_at: string };
  active: boolean;
  onSelect: () => void;
  onArchive: () => void;
  onDelete: () => void;
  archiveLabel: string;
  deleteLabel: string;
}) {
  return (
    <div className="flex items-center gap-1 px-2 py-1.5 rounded-sm hover:bg-accent group">
      <button onClick={onSelect} className="flex-1 min-w-0 text-start flex items-center gap-2">
        {active ? <Check className="h-3.5 w-3.5 shrink-0 text-primary" /> : <span className="w-3.5 shrink-0" />}
        <span className="flex-1 min-w-0">
          <span className="block text-xs font-medium truncate">{session.name}</span>
          <span className="block text-[10px] text-muted-foreground">{new Date(session.created_at).toLocaleDateString()}</span>
        </span>
      </button>
      <button onClick={onArchive} className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-secondary" title={archiveLabel}>
        <Archive className="h-3.5 w-3.5 text-muted-foreground" />
      </button>
      <button onClick={onDelete} className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-destructive/10" title={deleteLabel}>
        <Trash2 className="h-3.5 w-3.5 text-destructive" />
      </button>
    </div>
  );
}
