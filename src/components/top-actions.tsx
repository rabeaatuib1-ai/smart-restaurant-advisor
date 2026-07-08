import { useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Crown, CheckCircle2, ArrowRight, ShieldAlert, Flame } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { applyDecision } from "@/lib/decisions.functions";
import type { EnrichedDecision } from "@/lib/decision-enrichment";
import { fmtAnnual } from "@/lib/format";
import { useProfitTrust } from "@/lib/use-profit-trust";
import {
  isPricingAction, isMarginSensitiveAction, clampActionPercentages,
  softenOverreactionLanguage, stripQuantifiedDeltas, decisionTier, tierBehavior,
  TIER_LABELS, COGS_COVERAGE_HARD_GATE,
} from "@/lib/profit-gate";
import { progressiveDecompose } from "@/lib/progressive-plan";
import { DecisionGradeBadge } from "@/components/decision-grade-badge";
import { readinessLevel } from "@/lib/readiness-gate";
import { decisionToHypothesis, detectKind, validateHypothesis } from "@/lib/hypothesis-engine";
import { DecisionHypothesisCard } from "@/components/decision-hypothesis-card";
import { useSurvivalSignal } from "@/lib/use-survival-signal";
import { scoreHypothesisPriority } from "@/lib/hypothesis-priority";
import { suppressionFor, formatImpactRange } from "@/lib/decision-suppression";
import { ModelRiskBadge } from "@/components/model-risk-badge";

export function TopActions({
  actions,
  sessionId,
}: {
  actions: Array<{ d: EnrichedDecision; score: number }>;
  sessionId: string | null;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const qc = useQueryClient();
  const apply = useServerFn(applyDecision);
  const trust = useProfitTrust();
  const readiness = readinessLevel(trust, trust.completeness);
  const survival = useSurvivalSignal();

  const { visibleActions, suppressedPricingCount, suppressedMarginCount } = useMemo(() => {
    const cogsLow = trust.cogsCoverage < COGS_COVERAGE_HARD_GATE;
    let suppressedPricing = 0;
    let suppressedMargin = 0;
    const visible = actions.filter(({ d }) => {
      const meta = { type: d.type, title: d.title, action: d.action };
      if (trust.isProfitHidden && isPricingAction(meta)) { suppressedPricing++; return false; }
      // Hard profit gate: pricing / margin / menu-engineering require ≥70% COGS coverage.
      if (cogsLow && isMarginSensitiveAction(meta)) { suppressedMargin++; return false; }
      return true;
    });
    return { visibleActions: visible, suppressedPricingCount: suppressedPricing, suppressedMarginCount: suppressedMargin };
  }, [actions, trust.isProfitHidden, trust.cogsCoverage]);

  const mut = useMutation({
    mutationFn: async (d: EnrichedDecision) => apply({ data: { ...d, sessionId } }),
    onSuccess: () => {
      toast.success(ar ? "تم تطبيق القرار" : "Applied");
      qc.invalidateQueries({ queryKey: ["decisions-status"] });
      qc.invalidateQueries({ queryKey: ["decisions-all"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (visibleActions.length === 0 && suppressedPricingCount === 0 && suppressedMarginCount === 0) return null;

  // Readiness gate: red = insights-only mode, no Top Actions at all.
  if (readiness.showInsightsOnly) {
    return (
      <section className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
        <div className="font-semibold text-destructive flex items-center gap-2">
          <ShieldAlert className="h-4 w-4" />
          {ar ? "وضع الرؤى فقط — القرارات معطلة" : "Insights-only mode — actions disabled"}
        </div>
        <div className="text-[12px] text-muted-foreground mt-1">
          {ar ? readiness.reason_ar : readiness.reason_en}
        </div>
      </section>
    );
  }

  // Survival Mode: build hypothesis + priority for every visible action, then
  // cap to maxHypotheses (default 2). Critical priority first.
  const ranked = visibleActions.map(({ d, score }, i) => {
    const meta = { type: d.type, title: d.title, action: d.action, reliability: d.reliability };
    const suppression = suppressionFor(
      {
        reliability: d.reliability,
        decisionGrade: trust.decisionGrade,
        monthlySavingsSAR: d.expectedImpact.monthlySavingsSAR ?? 0,
      },
      trust,
    );
    // Wave 8.A · Force-hypothesis: re-frame high-impact / weak-data items as
    // High-Risk Hypotheses so users never see a confident-looking CTA on
    // shaky numbers.
    let hypo = decisionToHypothesis(meta, trust, readiness.level, survival);
    if (!hypo && suppression.forceHypothesis) {
      hypo = decisionToHypothesis({ ...meta, reliability: Math.min(meta.reliability, 59) }, trust, readiness.level, survival);
    }
    const validHypo = validateHypothesis(hypo) ? hypo : null;
    const priority = scoreHypothesisPriority({
      impactSar: d.expectedImpact.monthlySavingsSAR ?? 0,
      revenue: survival.revenue,
      confidence: d.reliability,
      kind: detectKind(meta),
      survival,
    });
    return { d, score, i, hypo: validHypo, priority, suppression };
  });

  const priorityRank: Record<string, number> = { critical: 0, important: 1, exploratory: 2 };
  ranked.sort((a, b) => {
    const dp = priorityRank[a.priority.level] - priorityRank[b.priority.level];
    if (dp !== 0) return dp;
    return b.priority.score - a.priority.score;
  });

  // Under survival pressure, keep only critical (or top N hypotheses).
  const displayed = survival.active
    ? ranked.filter((r) => r.priority.level === "critical").slice(0, survival.maxHypotheses)
    : ranked;
  // Always show at least one item if any exist so the panel never blanks.
  const final = displayed.length === 0 ? ranked.slice(0, 1) : displayed;


  return (
    <section className="rounded-xl border border-primary/40 bg-card p-5 shadow-card">
      <header className="flex items-center justify-between mb-3">
        <h3 className="font-display text-base font-semibold inline-flex items-center gap-2">
          <Crown className="h-4 w-4 text-primary" />
          {ar ? "أهم ٣ إجراءات هذا الأسبوع" : "Top 3 Weekly Actions"}
        </h3>
        <span className="inline-flex items-center gap-2">
          <DecisionGradeBadge grade={trust.decisionGrade} size="xs" />
          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">
            {ar ? "الأثر × الإلحاح × الثقة" : "Impact × Urgency × Confidence"}
          </span>
        </span>
      </header>
      {survival.active && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-2.5 text-[11px]">
          <Flame className="h-3.5 w-3.5 text-destructive shrink-0 mt-0.5" />
          <span className="text-destructive">
            {ar
              ? `وضع البقاء مفعّل — عرض ${final.length} فرضية حرجة فقط · تجارب ≤ ${survival.maxPilotDays} أيام.`
              : `Survival mode active — showing ${final.length} critical hypothesis only · pilots ≤ ${survival.maxPilotDays} days.`}
          </span>
        </div>
      )}
      {(suppressedPricingCount > 0 || suppressedMarginCount > 0) && (
        <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-2.5 text-[11px]">
          <ShieldAlert className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span className="text-amber-700 dark:text-amber-300">
            {ar
              ? `${suppressedPricingCount + suppressedMarginCount} توصية مؤجلة — الربحية نموذجية وليست فعلية. ارفع COGS لفتح قرارات التسعير والهامش.`
              : `${suppressedPricingCount + suppressedMarginCount} recommendation(s) locked — profitability is model-based, not actual. Upload COGS to unlock pricing & margin decisions.`}
          </span>
        </div>
      )}
      <ol className="space-y-2">
        {final.map(({ d, score, i, hypo, priority, suppression }) => {
          if (hypo) {
            // Controlled execution: medium confidence (≥60%) + material impact + readiness allows.
            const highImpact = (d.expectedImpact.monthlySavingsSAR ?? 0) >= Math.max(2500, survival.revenue * 0.05);
            const canExecuteCautiously =
              !survival.active &&
              readiness.level !== "red" &&
              d.reliability >= 60 && d.reliability < 75 &&
              highImpact &&
              !(isMarginSensitiveAction({ type: d.type, title: d.title, action: d.action }) && trust.cogsCoverage < COGS_COVERAGE_HARD_GATE);
            return (
              <DecisionHypothesisCard
                key={d.id}
                hypothesis={hypo}
                decisionId={d.id}
                title={d.title}
                index={i}
                priority={priority}
                controlled={{
                  allowed: canExecuteCautiously,
                  onExecuteWithCaution: () => mut.mutate(d),
                }}
              />
            );
          }

          const tier = decisionTier(d.reliability);
          const tierMeta = TIER_LABELS[tier];
          const behavior = tierBehavior(tier, trust);

          const tierTone = tier === "action"
            ? "bg-[oklch(0.6_0.18_155)]/15 text-[oklch(0.4_0.18_155)] border-[oklch(0.6_0.18_155)]/40"
            : tier === "suggestion"
              ? "bg-warning/15 text-[oklch(0.45_0.14_70)] border-warning/40"
              : "bg-muted text-muted-foreground border-border";
          const rawText = softenOverreactionLanguage(d.action);
          const cleaned = behavior.allowQuantifiedDelta ? rawText : stripQuantifiedDeltas(rawText);
          const actionText = clampActionPercentages(
            cleaned,
            isPricingAction({ type: d.type, title: d.title, action: d.action }) ? "price" : "generic",
          );
          const kind = isPricingAction({ type: d.type, title: d.title, action: d.action }) ? "price" : "generic";
          const plan = behavior.requirePilot ? progressiveDecompose(rawText, kind) : null;
          return (
          <li key={d.id} className="flex items-start gap-3 rounded-lg border border-border/60 bg-secondary/30 p-3">
            <div className="font-display text-xl font-bold tabular-nums text-primary shrink-0">{i + 1}</div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold text-sm leading-tight">{d.title}</span>
                <span
                  className={`rounded-md border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${tierTone}`}
                  title={ar ? tierMeta.hint_ar : tierMeta.hint_en}
                >
                  {ar ? tierMeta.ar : tierMeta.en}
                </span>
                <ModelRiskBadge source={suppression.evidenceSource} size="xs" />
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">{actionText}</div>
              {plan && (
                <ol className="mt-2 space-y-1 rounded-md border border-border/60 bg-background/40 p-2 text-[11px]">
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-muted-foreground">1·</span>
                    <span><b className="text-foreground">{ar ? "تشخيص: " : "Diagnose: "}</b>{ar ? plan.diagnose.ar : plan.diagnose.en}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-amber-600 dark:text-amber-400">2·</span>
                    <span><b className="text-foreground">{ar ? "تجربة: " : "Pilot: "}</b>{ar ? plan.pilot.ar : plan.pilot.en}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-[oklch(0.45_0.18_155)]">3·</span>
                    <span><b className="text-foreground">{ar ? "توسعة: " : "Scale: "}</b>{ar ? plan.scale.ar : plan.scale.en}</span>
                  </li>
                </ol>
              )}

              <div className="flex flex-wrap gap-1.5 mt-1.5 text-[10px]">
                {d.expectedImpact.monthlySavingsSAR > 0 && (
                  suppression.showRange ? (
                    <span
                      className="rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 font-semibold tabular-nums"
                      title={ar ? "نطاق تقديري — البيانات لا تدعم رقمًا حاسمًا" : "Estimated range — data doesn't support a single number"}
                    >
                      ~{formatImpactRange(suppression.lowSar, suppression.highSar, locale)}
                    </span>
                  ) : (
                    <span className="rounded-md bg-[oklch(0.6_0.18_155)]/10 text-[oklch(0.45_0.18_155)] px-1.5 py-0.5 font-semibold tabular-nums">
                      +{d.expectedImpact.monthlySavingsSAR.toLocaleString()} SAR/mo · {fmtAnnual(d.expectedImpact.monthlySavingsSAR, locale)}
                    </span>
                  )
                )}
                {d.expectedImpact.cashFreedSAR > 0 && (
                  <span className="rounded-md bg-primary/10 text-primary px-1.5 py-0.5 font-semibold tabular-nums">
                    {ar ? "نقد" : "Cash"} +{d.expectedImpact.cashFreedSAR.toLocaleString()}
                  </span>
                )}
                <span className="rounded-md bg-secondary text-muted-foreground px-1.5 py-0.5 font-semibold">
                  {ar ? "موثوقية" : "Reliability"} {d.reliability}%
                </span>
                <span className="rounded-md bg-warning/15 text-[oklch(0.45_0.14_70)] px-1.5 py-0.5 font-semibold">
                  ⚠ {d.riskScore}%
                </span>
                <span className="rounded-md bg-secondary text-muted-foreground px-1.5 py-0.5 font-semibold tabular-nums">
                  {ar ? "نقاط" : "Score"} {score.toLocaleString()}
                </span>
              </div>
            </div>
            {behavior.allowCTA ? (
              <button
                onClick={() => mut.mutate(d)}
                disabled={mut.isPending}
                className="shrink-0 inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {ar ? "تطبيق" : "Apply"}
                <ArrowRight className="h-3 w-3" />
              </button>
            ) : (
              <button
                disabled
                title={ar ? "ارفع البيانات لفتح وضع القرار" : "Upload data to unlock decision mode"}
                className="shrink-0 inline-flex items-center gap-1 rounded-md bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground cursor-not-allowed opacity-60"
              >
                {ar ? "للاستقصاء" : "Investigate"}
                <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </li>
          );
        })}
      </ol>
    </section>
  );
}
