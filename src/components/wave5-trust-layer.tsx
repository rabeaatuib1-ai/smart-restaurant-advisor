/**
 * Phase VI · Wave 5 — Trust Layer.
 *
 * Single dashboard section that consolidates the Wave 5 trust panels:
 *  - Profitability Confidence
 *  - Revenue / COGS / Cashflow reconciliation
 *  - Smart Upload Assistant
 *  - Expense auto-classifier (top 5 uncategorized)
 *
 * Reads `financial_facts` and a few aggregates directly. Pure presentation:
 * the heavy lifting lives in the pure libs under `src/lib/`.
 */

import { useMemo, useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck, AlertTriangle, AlertCircle, Upload, ScanLine, GitMerge, Check, X, Pencil, History } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { reconcileRevenue, reconcileCogs, buildCashflow, type FFRow, type FactKind } from "@/lib/reconciliation";
import { computeProfitabilityConfidence, type ConfidenceLevel } from "@/lib/confidence-engine";
import { suggestUploads } from "@/lib/smart-upload-assistant";
import { buildClassificationProposals, type UncategorizedExpense, type ExpenseCategory } from "@/lib/expense-classifier";
import { recordCorrection, listCorrections } from "@/lib/wave5-corrections.functions";
import { useTr } from "@/lib/text-translator";

export interface FactRowDB {
  id: string;
  period: string;
  kind: FactKind;
  amount_sar: number;
  description: string | null;
  account_code: string | null;
  source_dataset_id: string | null;
  meta: Record<string, unknown> | null;
}

function fmtSar(n: number): string {
  const sign = n < 0 ? "−" : "";
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}k`;
  return `${sign}${abs.toFixed(0)}`;
}

export interface TrustGateSnapshot {
  confidenceScore: number;
  confidenceLevel: ConfidenceLevel;
  decisionMode: "decisions" | "suggestions_only";
  chosenCogsSource: string;
  chosenCogsSar: number;
  cogsCoveragePct: number;
  dataCompletionPct: number;
}

export function buildTrustGateSnapshot(facts: FactRowDB[]): TrustGateSnapshot | null {
  if (facts.length === 0) return null;
  const ffRows: FFRow[] = facts.map((f) => ({
    period: f.period,
    kind: f.kind,
    amount_sar: Number(f.amount_sar) || 0,
    source_dataset_id: f.source_dataset_id,
    meta: f.meta,
  }));
  const presentKinds = new Set<FactKind>(ffRows.map((r) => r.kind));
  const revenue = reconcileRevenue(ffRows);
  const totalSales = ffRows.filter((r) => r.kind === "sales").reduce((s, r) => s + r.amount_sar, 0);
  const totalPurchases = ffRows.filter((r) => r.kind === "purchases").reduce((s, r) => s + r.amount_sar, 0);
  const totalCogs = ffRows.filter((r) => r.kind === "cogs").reduce((s, r) => s + r.amount_sar, 0);
  const cogs = reconcileCogs({
    revenue: revenue.primary?.amount ?? totalSales,
    recipeCogs: totalCogs > 0 ? totalCogs : null,
    purchases: totalPurchases > 0 ? totalPurchases : null,
  });
  const confidence = computeProfitabilityConfidence({ cogs, revenue, unifiedCoverage: presentKinds.size / 9, hasActualCogs: totalCogs > 0 });
  const source = cogs.sourceOfTruth;
  return {
    confidenceScore: confidence.score,
    confidenceLevel: confidence.level,
    decisionMode: confidence.decisionMode,
    chosenCogsSource: source?.method.replace("_", " ") ?? "missing",
    chosenCogsSar: source?.cogsSar ?? 0,
    cogsCoveragePct: totalSales > 0 && totalCogs > 0 ? 100 : 0,
    dataCompletionPct: Math.round((presentKinds.size / 9) * 100),
  };
}

export function Wave5TrustLayer() {
  const { user } = useAuth();
  const tr = useTr();
  const qc = useQueryClient();
  const record = useServerFn(recordCorrection);
  const list = useServerFn(listCorrections);

  const { data: facts = [], isLoading } = useQuery({
    queryKey: ["wave5-facts", user?.id],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async (): Promise<FactRowDB[]> => {
      const { data, error } = await supabase
        .from("financial_facts")
        .select("id,period,kind,amount_sar,description,account_code,source_dataset_id,meta")
        .order("period", { ascending: false })
        .limit(5000);
      if (error) throw error;
      return (data ?? []) as unknown as FactRowDB[];
    },
  });

  const { data: corrections = [] } = useQuery({
    queryKey: ["wave5-corrections", user?.id],
    enabled: !!user,
    staleTime: 30_000,
    queryFn: async () => list({ data: { limit: 200 } }),
  });

  const correctionMap = useMemo(() => {
    const m = new Map<string, { decision: string; corrected: Record<string, unknown> }>();
    for (const c of corrections) m.set(`${c.kind}:${c.entity_id}`, { decision: c.decision, corrected: (c.corrected ?? {}) as Record<string, unknown> });
    return m;
  }, [corrections]);

  const mutation = useMutation({
    mutationFn: (input: import("@/lib/wave5-corrections.functions").CorrectionInput) => record({ data: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["wave5-corrections", user?.id] });
      toast.success(tr("Saved — the system will learn from this."));
    },
    onError: (e: Error) => toast.error(tr(e.message || "Could not save correction")),
  });

  const analytics = useMemo(() => {
    const ffRows: FFRow[] = facts.map((f) => ({
      period: f.period,
      kind: f.kind,
      amount_sar: Number(f.amount_sar) || 0,
      source_dataset_id: f.source_dataset_id,
      meta: f.meta,
    }));
    const presentKinds = new Set<FactKind>(ffRows.map((r) => r.kind));
    const revenue = reconcileRevenue(ffRows);
    const totalSales = ffRows.filter((r) => r.kind === "sales").reduce((s, r) => s + r.amount_sar, 0);
    const totalPurchases = ffRows.filter((r) => r.kind === "purchases").reduce((s, r) => s + r.amount_sar, 0);
    const totalCogs = ffRows.filter((r) => r.kind === "cogs").reduce((s, r) => s + r.amount_sar, 0);
    const cogs = reconcileCogs({
      revenue: revenue.primary?.amount ?? totalSales,
      recipeCogs: totalCogs > 0 ? totalCogs : null,
      purchases: totalPurchases > 0 ? totalPurchases : null,
    });
    const cashflow = buildCashflow(ffRows);
    const TOTAL_KINDS = 9;
    const unifiedCoverage = presentKinds.size / TOTAL_KINDS;
    const confidence = computeProfitabilityConfidence({
      cogs, revenue, unifiedCoverage,
      hasActualCogs: totalCogs > 0,
    });
    const uploads = suggestUploads({ presentKinds }).slice(0, 4);

    // Top 5 uncategorized expenses (no account_code).
    const uncategorized: UncategorizedExpense[] = facts
      .filter((f) => f.kind === "expenses" && !f.account_code)
      .map((f) => ({ id: f.id, description: f.description, amount_sar: Number(f.amount_sar) || 0, period: f.period }));
    const classifyProposals = buildClassificationProposals(uncategorized, 5);
    const uncategorizedPct = uncategorized.length > 0 && facts.filter((f) => f.kind === "expenses").length > 0
      ? uncategorized.length / facts.filter((f) => f.kind === "expenses").length : 0;

    // Anomalies: z-score outliers across expenses (|z| > 2.5).
    const expenseAmts = facts.filter((f) => f.kind === "expenses").map((f) => Math.abs(Number(f.amount_sar) || 0));
    const mean = expenseAmts.length ? expenseAmts.reduce((a, b) => a + b, 0) / expenseAmts.length : 0;
    const variance = expenseAmts.length ? expenseAmts.reduce((s, v) => s + (v - mean) ** 2, 0) / expenseAmts.length : 0;
    const sd = Math.sqrt(variance);
    const anomalies = sd > 0
      ? facts
          .filter((f) => f.kind === "expenses")
          .map((f) => {
            const amt = Math.abs(Number(f.amount_sar) || 0);
            const z = (amt - mean) / sd;
            return { fact: f, z, amount: Number(f.amount_sar) || 0 };
          })
          .filter((x) => Math.abs(x.z) > 2.5)
          .sort((a, b) => Math.abs(b.z) - Math.abs(a.z))
          .slice(0, 5)
      : [];

    const trustGate = buildTrustGateSnapshot(facts)!;
    return { revenue, cogs, cashflow, confidence, uploads, classifyProposals, uncategorizedPct, anomalies, expenseMean: mean, trustGate };
  }, [facts]);

  const c = analytics.confidence;

  // ── Confidence delta (persisted locally so we can show "+X improvement") ──
  const LS_KEY = `wave5_conf_${user?.id ?? "anon"}`;
  const [delta, setDelta] = useState<{ pts: number; fromLevel: ConfidenceLevel | null }>({ pts: 0, fromLevel: null });
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(LS_KEY);
      if (raw) {
        const prev = JSON.parse(raw) as { score: number; level: ConfidenceLevel };
        const diff = c.score - prev.score;
        setDelta({ pts: diff, fromLevel: prev.level !== c.level ? prev.level : null });
      }
      window.localStorage.setItem(LS_KEY, JSON.stringify({ score: c.score, level: c.level, at: Date.now() }));
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.score, c.level]);

  // ── Feedback loop summary ──
  const feedbackStats = useMemo(() => {
    let anomConfirmed = 0, anomRejected = 0, classConfirmed = 0, classOverridden = 0;
    for (const cr of corrections) {
      if (cr.kind === "anomaly_validation") {
        if (cr.decision === "confirm") anomConfirmed++;
        else if (cr.decision === "reject") anomRejected++;
      } else if (cr.kind === "expense_classification") {
        if (cr.decision === "confirm") classConfirmed++;
        else if (cr.decision === "override") classOverridden++;
      }
    }
    return { anomConfirmed, anomRejected, classConfirmed, classOverridden, total: corrections.length };
  }, [corrections]);

  if (isLoading) return null;
  if (facts.length === 0) return null;

  const levelStyle: Record<ConfidenceLevel, { bg: string; text: string; ring: string; icon: typeof ShieldCheck }> = {
    high:   { bg: "bg-[oklch(0.95_0.05_155)]", text: "text-[oklch(0.35_0.15_155)]", ring: "ring-[oklch(0.65_0.15_155)]/40", icon: ShieldCheck },
    medium: { bg: "bg-warning/15",              text: "text-[oklch(0.45_0.14_70)]",  ring: "ring-warning/40",               icon: AlertTriangle },
    low:    { bg: "bg-destructive/10",          text: "text-destructive",            ring: "ring-destructive/40",           icon: AlertCircle },
  };
  const lv = levelStyle[c.level];
  const LvIcon = lv.icon;

  return (
    <section className="space-y-4">
      <header className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight">{tr("Trust & Reconciliation Layer")}</h2>
          <p className="text-xs text-muted-foreground mt-0.5">{tr("Wave 5 · Verifies the numbers behind every decision before you commit.")}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {feedbackStats.total > 0 && (
            <div className="flex items-center gap-1.5 rounded-full border border-border/70 bg-background/60 px-2.5 py-1 text-[10px] text-muted-foreground">
              <History className="h-3 w-3 text-primary" />
              <span className="font-semibold text-foreground">{tr("Your feedback:")}</span>
              <span>{tr(`${feedbackStats.anomConfirmed} anomalies confirmed`)}</span>
              <span>·</span>
              <span>{tr(`${feedbackStats.classConfirmed + feedbackStats.classOverridden} classifications${feedbackStats.classOverridden > 0 ? ` (${feedbackStats.classOverridden} corrected)` : " confirmed"}`)}</span>
            </div>
          )}
          <Badge variant="outline" className="text-[10px] uppercase tracking-wider">{tr("Phase VI · Wave 5")}</Badge>
        </div>
      </header>

      {/* ── Confidence headline ───────────────────────── */}
      <div className={`rounded-2xl border border-border/70 ${lv.bg} p-5 ring-1 ${lv.ring}`}>
        <div className="flex items-start gap-4 flex-wrap">
          <div className={`shrink-0 rounded-xl p-3 ${lv.text} bg-background/70`}>
            <LvIcon className="h-7 w-7" />
          </div>
          <div className="flex-1 min-w-[260px]">
            <div className="flex items-baseline gap-3 flex-wrap">
              <span className={`text-2xl font-display font-bold tabular-nums ${lv.text}`}>{c.score}/100</span>
              <Badge className={`uppercase ${lv.text} bg-background/60 border-current`}>{tr(`${c.level} confidence`)}</Badge>
              {delta.pts !== 0 && (
                <Badge variant="outline" className={`text-[10px] border-current ${delta.pts > 0 ? "text-[oklch(0.45_0.15_155)]" : "text-destructive"}`}>
                  {tr(`${delta.pts > 0 ? "+" : ""}${delta.pts} pts after recent uploads`)}
                </Badge>
              )}
              {delta.fromLevel && (
                <Badge variant="outline" className="text-[10px] border-current">
                  {tr(`Improved from ${delta.fromLevel} → ${c.level}`)}
                </Badge>
              )}
              {c.blockDecisions && (
                <Badge variant="outline" className="text-[10px] border-current">
                  {tr("Low-confidence decisions downgraded to Suggestions")}
                </Badge>
              )}
            </div>
            <p className="text-sm mt-1.5 font-medium">{tr(c.recommendedAction)}</p>
            <div className="mt-2">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">{tr("Why this score")}</p>
              <ul className="text-xs text-muted-foreground space-y-0.5 list-disc list-inside">
                {c.reasons.slice(0, 3).map((r, i) => <li key={i}>{tr(r)}</li>)}
              </ul>
              {analytics.uploads.length > 0 && (
                <a href="#smart-upload" className="inline-flex items-center gap-1 mt-1.5 text-[11px] font-semibold text-primary hover:underline">
                  {tr("Fix in Smart Upload Assistant ↓")}
                </a>
              )}
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 max-w-md">
              <SubScore label="COGS"        v={c.cogsScore} />
              <SubScore label={tr("Revenue")}     v={c.revenueScore} />
              <SubScore label={tr("Completeness")} v={c.completenessScore} />
            </div>
          </div>
        </div>
      </div>

      {/* ── Three reconciliation cards ───────────────── */}
      <div className="grid gap-3 md:grid-cols-3">
        {/* Revenue */}
        <ReconciliationCard
          title={tr("Revenue reconciliation")}
          icon={<GitMerge className="h-4 w-4" />}
          status={analytics.revenue.status}
          message={tr(analytics.revenue.message)}
        >
          {analytics.revenue.sources.length === 0 ? (
            <p className="text-xs text-muted-foreground">{tr("No sales data yet.")}</p>
          ) : (
            <div className="space-y-1.5 text-xs">
              {/* Gap badge */}
              <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-border/60">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">{tr("Gap")}</span>
                <Badge
                  variant="outline"
                  className={
                    analytics.revenue.status === "matched" ? "text-[10px] border-[oklch(0.55_0.15_155)]/60 text-[oklch(0.35_0.15_155)] bg-[oklch(0.95_0.05_155)]"
                    : analytics.revenue.status === "minor" ? "text-[10px] border-warning text-[oklch(0.45_0.14_70)] bg-warning/15"
                    : "text-[10px] border-destructive text-destructive bg-destructive/10"
                  }
                >
                  {(analytics.revenue.maxGapPct * 100).toFixed(1)}%
                </Badge>
              </div>
              {analytics.revenue.sources.map((s) => {
                const isWinner = s.origin === analytics.revenue.primary?.origin;
                return (
                  <div key={s.origin} className="flex justify-between gap-2 items-center">
                    <span className={`truncate flex items-center gap-1.5 ${isWinner ? "text-foreground font-semibold" : "text-muted-foreground"}`}>
                      {isWinner && <Badge variant="secondary" className="text-[9px] px-1 py-0">{tr("winning")}</Badge>}
                      {tr(s.label)}
                    </span>
                    <span className="font-mono tabular-nums font-medium">{fmtSar(s.amount)}</span>
                  </div>
                );
              })}
              {analytics.revenue.unreconciledSar > 0 && (
                <div className="pt-1.5 mt-1.5 border-t border-border/60 flex justify-between text-destructive">
                  <span>{tr("Unreconciled")}</span>
                  <span className="font-mono tabular-nums font-semibold">{fmtSar(analytics.revenue.unreconciledSar)} SAR</span>
                </div>
              )}
            </div>
          )}
        </ReconciliationCard>

        {/* COGS */}
        <ReconciliationCard
          title={tr("COGS — source of truth")}
          icon={<ScanLine className="h-4 w-4" />}
          status={analytics.cogs.conflictDetected ? "material" : analytics.cogs.sourceOfTruth ? "matched" : "missing"}
          message={tr(analytics.cogs.message)}
        >
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-border/60">
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">{tr("Chosen source")}</span>
              <Badge variant="outline" className="text-[9px] capitalize border-primary/40 text-primary">
                {tr(analytics.trustGate.chosenCogsSource)} · {fmtSar(analytics.trustGate.chosenCogsSar)} SAR
              </Badge>
            </div>
            {analytics.cogs.candidates.map((c) => {
              const isTruth = analytics.cogs.sourceOfTruth?.method === c.method;
              return (
                <div key={c.method} className={`flex justify-between items-center gap-2 ${isTruth ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
                  <span className="truncate flex items-center gap-1.5">
                    {isTruth && <Badge variant="secondary" className="text-[9px] px-1 py-0">{tr("truth")}</Badge>}
                    {tr(c.method.replace("_", " "))}
                  </span>
                  <span className="font-mono tabular-nums">{(c.ratio * 100).toFixed(1)}%</span>
                </div>
              );
            })}
            <div className="pt-1.5 mt-1.5 border-t border-border/60 flex justify-between text-muted-foreground">
              <span>{tr("Actual COGS coverage")}</span>
              <span className="font-mono tabular-nums font-semibold">{analytics.trustGate.cogsCoveragePct}%</span>
            </div>
          </div>
        </ReconciliationCard>

        {/* Cashflow */}
        <ReconciliationCard
          title={tr("Unified cashflow")}
          icon={<GitMerge className="h-4 w-4" />}
          status={analytics.cashflow.status === "healthy" ? "matched" : analytics.cashflow.status === "tight" ? "minor" : analytics.cashflow.status === "negative" ? "material" : "missing"}
          message={tr(analytics.cashflow.message)}
        >
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between"><span className="text-muted-foreground">{tr("Inflows")}</span><span className="font-mono tabular-nums">{fmtSar(analytics.cashflow.totalInflows)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">{tr("Outflows")}</span><span className="font-mono tabular-nums">{fmtSar(analytics.cashflow.totalOutflows)}</span></div>
            <div className={`flex justify-between pt-1.5 mt-1.5 border-t border-border/60 font-semibold ${analytics.cashflow.netCashflow < 0 ? "text-destructive" : "text-foreground"}`}>
              <span>{tr("Net")}</span>
              <span className="font-mono tabular-nums">{fmtSar(analytics.cashflow.netCashflow)} SAR</span>
            </div>
          </div>
        </ReconciliationCard>
      </div>

      {/* ── Smart Upload Assistant ───────────────────── */}
      {analytics.uploads.length > 0 && (
        <div id="smart-upload" className="rounded-xl border border-border/70 bg-card p-4 shadow-card scroll-mt-20">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-primary" />
              <h3 className="font-display font-semibold text-sm">{tr("Smart Upload Assistant")}</h3>
              <Badge variant="secondary" className="text-[10px]">{tr(`${analytics.uploads.length} missing`)}</Badge>
              <Badge variant={analytics.trustGate.dataCompletionPct >= 70 ? "default" : "outline"} className="text-[10px] tabular-nums">
                {tr(`Data completion ${analytics.trustGate.dataCompletionPct}%`)}
              </Badge>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link to="/ingest">{tr("Upload data")}</Link>
            </Button>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {analytics.uploads.map((u) => {
              const tone = u.priority === "critical" ? "border-destructive/40 bg-destructive/5"
                : u.priority === "high" ? "border-warning/40 bg-warning/5"
                : "border-border";
              return (
                <div key={u.kind} className={`rounded-lg border ${tone} p-3`}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-semibold text-sm">{tr(u.label)}</span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className="text-[9px] uppercase">{tr(u.priority)}</Badge>
                      <Badge className="text-[9px] bg-primary/10 text-primary border-primary/30 hover:bg-primary/10">
                        {tr(`+${u.confidenceImpactPct}% confidence`)}
                      </Badge>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground mb-1.5">{tr(u.reason)}</p>
                  <p className="text-[10px] text-primary mb-1"><span className="text-muted-foreground">{tr("Unlocks:")}</span> {u.unlocks.map(tr).join(" · ")}</p>
                  <div className="text-[10px] text-foreground/80">
                    <span className="text-muted-foreground font-semibold uppercase tracking-wider text-[9px]">{tr("After upload:")}</span>
                    <ul className="mt-0.5 space-y-0.5 list-disc list-inside marker:text-primary/60">
                      {u.outcomes.map((o, i) => <li key={i}>{tr(o)}</li>)}
                    </ul>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Anomaly Validation (Wave 5.1 persistence) ─ */}
      {analytics.anomalies.length > 0 && (
        <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[oklch(0.55_0.16_70)]" />
              <h3 className="font-display font-semibold text-sm">{tr("Anomaly Validation")}</h3>
              <Badge variant="secondary" className="text-[10px]">{tr(`${analytics.anomalies.length} outliers`)}</Badge>
              <Badge variant="outline" className="text-[9px] uppercase"><History className="h-3 w-3 mr-1" />{tr("Feedback loop active")}</Badge>
            </div>
            <span className="text-[10px] text-muted-foreground">|z| &gt; 2.5 {tr("vs expense mean")}</span>
          </div>
          <div className="space-y-1.5">
            {analytics.anomalies.map((a) => {
              const key = `anomaly_validation:${a.fact.id}`;
              const prior = correctionMap.get(key);
              const handle = (decision: "confirm" | "reject") => {
                mutation.mutate({
                  kind: "anomaly_validation",
                  entity_type: "financial_fact",
                  entity_id: a.fact.id,
                  decision,
                  original: { amount_sar: a.amount, z_score: Number(a.z.toFixed(2)), period: a.fact.period, description: a.fact.description },
                  corrected: { status: decision === "confirm" ? "approved_anomaly" : "data_error" },
                  confidence: Math.min(0.99, Math.abs(a.z) / 5),
                });
              };
              const excess = Math.max(0, Math.abs(a.amount) - analytics.expenseMean);
              const excessPct = analytics.expenseMean > 0 ? (excess / analytics.expenseMean) * 100 : 0;
              return (
                <div key={a.fact.id} className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/40 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{a.fact.description ?? "(no description)"}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {a.fact.period} · {fmtSar(a.amount)} SAR · z = {a.z.toFixed(1)} ({(a.amount / Math.max(1, analytics.expenseMean)).toFixed(1)}× {tr("mean")})
                    </p>
                    {excess > 0 && (
                      <p className="text-[10px] mt-0.5 text-[oklch(0.45_0.14_70)] font-medium">
                        {tr("Est. financial impact:")} ~{fmtSar(excess)} SAR {tr("above expected")} ({excessPct.toFixed(0)}%)
                      </p>
                    )}
                  </div>
                  {prior ? (
                    <Badge variant={prior.decision === "confirm" ? "default" : "secondary"} className="text-[10px] uppercase shrink-0">
                      {prior.decision === "confirm" ? tr("Approved") : tr("Marked as error")}
                    </Badge>
                  ) : (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={mutation.isPending} onClick={() => handle("confirm")}>
                        <Check className="h-3 w-3 mr-1" />{tr("Confirm")}
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 text-[11px] text-destructive hover:text-destructive" disabled={mutation.isPending} onClick={() => handle("reject")}>
                        <X className="h-3 w-3 mr-1" />{tr("Data error")}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Expense Auto-Classifier ──────────────────── */}
      {analytics.classifyProposals.length > 0 && (
        <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <ScanLine className="h-4 w-4 text-primary" />
              <h3 className="font-display font-semibold text-sm">{tr("Expense Auto-Classification")}</h3>
              {analytics.uncategorizedPct > 0 && (
                <Badge variant={analytics.uncategorizedPct > 0.5 ? "destructive" : "secondary"} className="text-[10px]">
                  {tr(`${(analytics.uncategorizedPct * 100).toFixed(0)}% uncategorized`)}
                </Badge>
              )}
              <Badge variant="outline" className="text-[9px] uppercase"><History className="h-3 w-3 mr-1" />{tr("Learning loop")}</Badge>
            </div>
            <span className="text-[10px] text-muted-foreground">{tr("Top 5 by amount · confirmation required before using classifications")}</span>
          </div>
          <div className="space-y-1.5">
            {analytics.classifyProposals.map((p) => (
              <ClassifierRow
                key={p.id}
                proposal={p}
                prior={correctionMap.get(`expense_classification:${p.id}`)}
                pending={mutation.isPending}
                onDecision={(decision, category, label, confidence) => {
                  mutation.mutate({
                    kind: "expense_classification",
                    entity_type: "financial_fact",
                    entity_id: p.id,
                    decision,
                    original: { suggested_category: p.suggested.category, suggested_label: p.suggested.label, confidence: p.suggested.confidence },
                    corrected: { category, label },
                    confidence,
                    reason: decision === "override" ? "User picked a different category" : undefined,
                  });
                }}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function SubScore({ label, v }: { label: string; v: number }) {
  return (
    <div className="rounded-md bg-background/60 px-2 py-1.5">
      <div className="text-[9px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="text-sm font-semibold tabular-nums">{v}</div>
    </div>
  );
}

type ProposalShape = ReturnType<typeof buildClassificationProposals>[number];

function ClassifierRow({
  proposal,
  prior,
  pending,
  onDecision,
}: {
  proposal: ProposalShape;
  prior: { decision: string; corrected: Record<string, unknown> } | undefined;
  pending: boolean;
  onDecision: (decision: "confirm" | "override", category: ExpenseCategory, label: string, confidence: number) => void;
}) {
  const tr = useTr();
  const [override, setOverride] = useState(false);
  const p = proposal;
  const formatSar = (n: number) => {
    const abs = Math.abs(n);
    if (abs >= 1_000_000) return `${(abs / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000) return `${(abs / 1_000).toFixed(1)}k`;
    return abs.toFixed(0);
  };

  if (prior) {
    const corrected = prior.corrected as { label?: string };
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-[oklch(0.55_0.15_155)]/30 bg-[oklch(0.97_0.03_155)] px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium truncate">{p.description}</p>
          <p className="text-[10px] text-muted-foreground">{p.period} · {formatSar(p.amount_sar)} SAR</p>
        </div>
        <Badge className="text-[10px] bg-[oklch(0.55_0.15_155)] text-white hover:bg-[oklch(0.55_0.15_155)] shrink-0">
          <Check className="h-3 w-3 mr-1" />
          {prior.decision === "confirm" ? tr("Confirmed") : tr("Override")} · {tr(corrected.label ?? p.suggested.label)}
        </Badge>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border/60 bg-background/40 px-3 py-2">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium truncate">{p.description}</p>
          <p className="text-[10px] text-muted-foreground">{p.period} · {formatSar(p.amount_sar)} SAR</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Badge className="text-[10px] bg-primary/10 text-primary border-primary/30 hover:bg-primary/10">{tr(p.suggested.label)}</Badge>
          <span className="text-[10px] text-muted-foreground tabular-nums">{(p.suggested.confidence * 100).toFixed(0)}%</span>
          <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={pending} onClick={() => onDecision("confirm", p.suggested.category, p.suggested.label, p.suggested.confidence)}>
            <Check className="h-3 w-3 mr-1" />{tr("Confirm")}
          </Button>
          {p.alternatives.length > 0 && (
            <Button size="sm" variant="ghost" className="h-7 text-[11px]" disabled={pending} onClick={() => setOverride((v) => !v)}>
              <Pencil className="h-3 w-3 mr-1" />{tr("Override")}
            </Button>
          )}
        </div>
      </div>
      {(p.alternatives.length > 0 || override) && (
        <div className="mt-1.5 pt-1.5 border-t border-border/40 flex flex-wrap items-center gap-1.5">
          <span className="text-[9px] uppercase tracking-wider text-muted-foreground font-semibold">{tr("Alt:")}</span>
          {p.alternatives.map((a) => (
            <button
              key={a.category}
              type="button"
              disabled={pending || !override}
              onClick={() => { onDecision("override", a.category, a.label, a.confidence); setOverride(false); }}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] transition ${
                override ? "border-primary text-primary hover:bg-primary/10 cursor-pointer" : "border-border text-muted-foreground cursor-default"
              }`}
            >
              {tr(a.label)}
              <span className="text-muted-foreground tabular-nums">{(a.confidence * 100).toFixed(0)}%</span>
            </button>
          ))}
          {override && <span className="text-[10px] text-muted-foreground italic">{tr("Tap an alternative to apply")}</span>}
        </div>
      )}
    </div>
  );
}

function ReconciliationCard({
  title, icon, status, message, children,
}: {
  title: string;
  icon: React.ReactNode;
  status: "matched" | "minor" | "material" | "missing";
  message: string;
  children: React.ReactNode;
}) {
  const tone =
    status === "matched" ? "border-[oklch(0.65_0.15_155)]/40 bg-[oklch(0.97_0.03_155)]"
    : status === "minor" ? "border-warning/40 bg-warning/5"
    : status === "material" ? "border-destructive/40 bg-destructive/5"
    : "border-border bg-card";
  const dot =
    status === "matched" ? "bg-[oklch(0.55_0.15_155)]"
    : status === "minor" ? "bg-warning"
    : status === "material" ? "bg-destructive"
    : "bg-muted-foreground";
  return (
    <div className={`rounded-xl border p-4 shadow-card ${tone}`}>
      <div className="flex items-center gap-2 mb-2">
        <span className={`h-2 w-2 rounded-full ${dot}`} />
        <span className="text-muted-foreground">{icon}</span>
        <h3 className="font-display font-semibold text-sm flex-1">{title}</h3>
      </div>
      <p className="text-[11px] text-muted-foreground mb-2.5 leading-snug">{message}</p>
      {children}
    </div>
  );
}
