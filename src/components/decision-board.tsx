import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Zap, Target, ShieldAlert, CheckCircle2, X, Sparkles, Info } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { useTr } from "@/lib/text-translator";
import { useAuth } from "@/lib/auth";
import { useDashFilters } from "@/lib/dashboard-context";
import { supabase } from "@/integrations/supabase/client";
import { applyDecision, dismissDecision, promoteToInsight } from "@/lib/decisions.functions";
import { logDecisionEvent } from "@/lib/audit.functions";
import type { EnrichedDecision } from "@/lib/decision-enrichment";
import { BEHAVIOR_META } from "@/lib/vendor-behavior";
import { fmtAnnual } from "@/lib/format";
import { explainDecision } from "@/lib/decision-explain";
import { WhyPopover } from "@/components/why-popover";
import { ConfidenceBadge } from "@/components/confidence-badge";
import { DecisionTrail } from "@/components/decision-trail";
import { buildTrustGateSnapshot, type FactRowDB } from "@/components/wave5-trust-layer";
import type { QualityAssessment } from "@/lib/data-quality";
type Decision = EnrichedDecision;

function fmt(n: number) { return Math.round(n).toLocaleString(); }

interface AppliedRow {
  id: string;
  vendor: string | null;
  type: string;
  status: string;
}

export function DecisionBoard({ decisions, sessionId, quality }: { decisions: Decision[]; sessionId: string | null; quality?: QualityAssessment | null }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const tr = useTr();
  const { user } = useAuth();
  const { sessionEpoch } = useDashFilters();
  const qc = useQueryClient();
  const apply = useServerFn(applyDecision);
  const dismiss = useServerFn(dismissDecision);
  const promote = useServerFn(promoteToInsight);
  const auditFn = useServerFn(logDecisionEvent);
  const [showAll, setShowAll] = useState(false);

  const { data: applied = [] } = useQuery({
    queryKey: ["decisions-status", user?.id, sessionId, sessionEpoch],
    enabled: !!user,
    queryFn: async (): Promise<AppliedRow[]> => {
      let q = supabase.from("decisions").select("id,vendor,type,status").eq("user_id", user!.id);
      if (sessionId) q = q.eq("session_id", sessionId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as AppliedRow[];
    },
  });

  const statusMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of applied) m.set(`${r.type}:${r.vendor ?? ""}`, r.status);
    return m;
  }, [applied]);

  const { data: trustGate = null } = useQuery({
    queryKey: ["decision-trust-gate", user?.id],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("financial_facts")
        .select("id,period,kind,amount_sar,description,account_code,source_dataset_id,meta")
        .limit(5000);
      if (error) throw error;
      return buildTrustGateSnapshot((data ?? []) as unknown as FactRowDB[]);
    },
  });

  const applyMut = useMutation({
    mutationFn: async (d: Decision) => {
      const row = await apply({ data: { ...d, sessionId, localeContext: locale } });
      if (row?.id) {
        const exp = explainDecision(d, locale === "ar" ? "ar" : "en");
        auditFn({ data: {
          decisionId: row.id,
          phase: "applied",
          inputSnapshot: { baseline: d.baseline as Record<string, unknown>, expectedImpact: d.expectedImpact as unknown as Record<string, unknown> },
          logic: exp.logic,
          output: { action: d.action, title: d.title, riskScore: d.riskScore, reliability: d.reliability },
        }}).catch(() => {});
      }
      return row;
    },
    onSuccess: () => {
      toast.success(ar ? "تم تطبيق القرار" : "Decision applied");
      qc.invalidateQueries({ queryKey: ["decisions-status"] });
      qc.invalidateQueries({ queryKey: ["decision-accuracy"] });
      qc.invalidateQueries({ queryKey: ["decision-trail"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const promoteMut = useMutation({
    mutationFn: async (d: Decision) => promote({ data: { ...d, sessionId, localeContext: locale } }),
    onSuccess: () => {
      toast.success(ar ? "تم النشر كرؤية" : "Promoted to insight");
      qc.invalidateQueries({ queryKey: ["insights"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const dismissMut = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision?: Decision }) => {
      await dismiss({ data: { id } });
      if (decision) {
        const exp = explainDecision(decision, locale === "ar" ? "ar" : "en");
        auditFn({ data: {
          decisionId: id,
          phase: "dismissed",
          logic: exp.summary,
          output: { dismissedAt: new Date().toISOString() },
        }}).catch(() => {});
      }
    },
    onSuccess: () => {
      toast.success(ar ? "تم التجاهل" : "Dismissed");
      qc.invalidateQueries({ queryKey: ["decisions-status"] });
      qc.invalidateQueries({ queryKey: ["decision-trail"] });
    },
  });

  const visibleDecisions = useMemo(() => {
    const seen = new Set<string>();
    return decisions.filter((d) => {
      const key = `${d.type}:${d.vendor ?? "global"}:${d.title.toLowerCase().replace(/\d+[\d,.]*/g, "#")}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [decisions]);
  const quickWins = visibleDecisions.filter((d) => d.quickWin);
  const strategic = visibleDecisions.filter((d) => !d.quickWin && d.type !== "cashflow-defense");
  const defense = visibleDecisions.filter((d) => d.type === "cashflow-defense");

  if (decisions.length === 0) return null;

  const shouldDowngrade = (d: Decision) => {
    if (!trustGate || trustGate.decisionMode !== "suggestions_only") return false;
    const profitSensitive = d.type === "consolidation" || d.type === "discount-renegotiation" || d.expectedImpact.marginDeltaPct > 0;
    const highImpact = d.expectedImpact.monthlySavingsSAR >= 1000 || d.expectedImpact.cashFreedSAR >= 3000;
    return profitSensitive && highImpact;
  };

  const Section = ({ title, icon: Icon, list, tone }: {
    title: string; icon: typeof Zap; list: Decision[]; tone: string;
  }) => {
    const shown = showAll ? list : list.slice(0, 3);
    return list.length === 0 ? null : (
    <div>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h3 className={`font-display text-sm font-semibold inline-flex items-center gap-1.5 ${tone}`}>
          <Icon className="h-4 w-4" />{title} <span className="text-[10px] text-muted-foreground">({list.length})</span>
        </h3>
        {list.length > 3 && !showAll && (
          <button type="button" onClick={() => setShowAll(true)} className="text-[11px] font-semibold text-primary hover:underline">
            {ar ? "عرض الكل" : "View all"}
          </button>
        )}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {shown.map((d) => {
          const key = `${d.type}:${d.vendor ?? ""}`;
          const status = statusMap.get(key);
          const isApplied = status === "applied";
          const isDismissed = status === "dismissed";
          const appliedRow = applied.find((r) => `${r.type}:${r.vendor ?? ""}` === key);
          const explanation = explainDecision(d, ar ? "ar" : "en");
          const downgraded = shouldDowngrade(d);
          return (
            <article key={d.id} className={`rounded-xl border bg-card p-4 shadow-card ${isDismissed ? "opacity-50" : ""} ${isApplied ? "border-[oklch(0.6_0.18_155)]/40" : "border-border/70"}`}>
              <div className="flex items-start justify-between gap-2 mb-2">
                <h4 className="font-display text-sm font-semibold leading-tight">{tr(d.title)}</h4>
                <ConfidencePill c={d.confidence} ar={ar} />
              </div>
              <p className="text-xs text-muted-foreground mb-3">{tr(d.action)}</p>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {d.expectedImpact.monthlySavingsSAR > 0 && (
                  <ImpactChip label={ar ? "وفر/شهر" : "Savings/mo"} value={`${fmt(d.expectedImpact.monthlySavingsSAR)} SAR`} tone="success" />
                )}
                {d.expectedImpact.cashFreedSAR > 0 && (
                  <ImpactChip label={ar ? "تحرير نقد" : "Cash freed"} value={`${fmt(d.expectedImpact.cashFreedSAR)} SAR`} tone="info" />
                )}
                {d.expectedImpact.marginDeltaPct > 0 && (
                  <ImpactChip label={ar ? "هامش +" : "Margin +"} value={`${d.expectedImpact.marginDeltaPct}%`} tone="success" />
                )}
                <span className="inline-flex items-center gap-1 rounded-md border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[10px] font-semibold text-[oklch(0.45_0.14_70)]">
                  ⚠ {ar ? "خطر" : "Risk"} {d.riskScore}%
                </span>
                <ConfidenceBadge reliability={d.reliability} quality={quality} />
                {downgraded && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[10px] font-semibold text-[oklch(0.45_0.14_70)]">
                    {ar ? "اقتراح فقط" : "Suggestion only"}
                  </span>
                )}
                <WhyPopover explanation={explanation} />
                {d.behavior && d.behavior !== "unknown" && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-1.5 py-0.5 text-[10px] font-semibold">
                    {tr("Behavior:")} {tr(BEHAVIOR_META[d.behavior].en)}
                  </span>
                )}
              </div>
              {d.expectedImpact.monthlySavingsSAR > 0 && (
                <div className="text-[11px] text-muted-foreground mb-2 tabular-nums">
                  {fmtAnnual(d.expectedImpact.monthlySavingsSAR, locale)}
                </div>
              )}
              {d.calibration && (
                <div className="text-[10px] text-muted-foreground mb-2 inline-flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-primary" />
                  {tr(`Calibrated from ${d.calibration.sampleCount} past decisions (avg accuracy ${d.calibration.avgAccuracyPct}%)`)}
                </div>
              )}
              {d.complianceFlags.length > 0 && (
                <div className="rounded-md border border-warning/30 bg-warning/5 px-2 py-1.5 mb-2 text-[10px] space-y-1">
                  {d.complianceFlags.map((f, i) => (
                    <div key={i} className="flex items-start gap-1.5">
                      <Info className="h-3 w-3 mt-0.5 text-[oklch(0.45_0.14_70)] shrink-0" />
                      <span>{tr(f.en)}</span>
                    </div>
                  ))}
                </div>
              )}
              {d.tradeoffs.length > 0 && (
                <details className="text-[11px] text-muted-foreground mb-3 cursor-pointer">
                  <summary className="inline-flex items-center gap-1"><Info className="h-3 w-3" />{ar ? "المقايضات" : "Trade-offs"}</summary>
                  <ul className="mt-1.5 ps-3 list-disc space-y-0.5">
                    {d.tradeoffs.map((t, i) => <li key={i}>{tr(t)}</li>)}
                  </ul>
                </details>
              )}
              <div className="flex items-center gap-1.5 flex-wrap">
                {isApplied ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[oklch(0.45_0.18_155)]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {ar ? "مطبّق" : "Applied"}
                  </span>
                ) : (
                  <button
                    onClick={() => applyMut.mutate(d)}
                    disabled={applyMut.isPending || downgraded}
                    className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {downgraded ? (ar ? "محجوب حتى اكتمال البيانات" : "Blocked until data improves") : (ar ? "تطبيق القرار" : "Apply Decision")}
                  </button>
                )}
                <button
                  onClick={() => promoteMut.mutate(d)}
                  disabled={promoteMut.isPending || downgraded}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary/40 px-2.5 py-1 text-[11px] font-semibold hover:bg-secondary disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {ar ? "نشر كرؤية" : "Promote"}
                </button>
                {appliedRow && <DecisionTrail decisionId={appliedRow.id} title={d.title} />}
                {!isDismissed && isApplied && appliedRow && (
                  <button
                    onClick={() => dismissMut.mutate({ id: appliedRow.id, decision: d })}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:text-destructive"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  ); };

  return (
    <section className="space-y-5">
      <header>
        <h2 className="font-display text-xl font-semibold tracking-tight inline-flex items-center gap-2">
          <Target className="h-5 w-5 text-primary" />
          {ar ? "محرّك القرارات" : "Decision Engine"}
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          {trustGate?.decisionMode === "suggestions_only"
            ? (ar ? "ثقة منخفضة: القرارات عالية الأثر تظهر كاقتراحات حتى اكتمال البيانات" : "Low confidence: high-impact actions are suggestions until the data is complete")
            : (ar ? "قرارات منظمة بأثر مالي قابل للقياس" : "Structured decisions with measurable financial impact")}
        </p>
      </header>
      <Section title={ar ? "مكاسب سريعة" : "Quick Wins"} icon={Zap} list={quickWins} tone="text-[oklch(0.45_0.18_155)]" />
      <Section title={ar ? "قرارات استراتيجية" : "Strategic"} icon={Target} list={strategic} tone="text-primary" />
      <Section title={ar ? "دفاع نقدي" : "Cashflow Defense"} icon={ShieldAlert} list={defense} tone="text-destructive" />
    </section>
  );
}

function ConfidencePill({ c, ar }: { c: "high" | "medium" | "low"; ar: boolean }) {
  const map = {
    high: { tone: "bg-[oklch(0.6_0.18_155)]/15 text-[oklch(0.45_0.18_155)]", label: ar ? "ثقة عالية" : "High" },
    medium: { tone: "bg-warning/20 text-[oklch(0.45_0.14_70)]", label: ar ? "متوسطة" : "Medium" },
    low: { tone: "bg-secondary text-muted-foreground", label: ar ? "منخفضة" : "Low" },
  }[c];
  return <span className={`shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${map.tone}`}>{map.label}</span>;
}

function ImpactChip({ label, value, tone }: { label: string; value: string; tone: "success" | "info" }) {
  const cls = tone === "success"
    ? "bg-[oklch(0.6_0.18_155)]/10 text-[oklch(0.45_0.18_155)] border-[oklch(0.6_0.18_155)]/30"
    : "bg-primary/10 text-primary border-primary/30";
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${cls}`}>
      <span className="opacity-70">{label}</span>
      <span className="tabular-nums">{value}</span>
    </span>
  );
}
