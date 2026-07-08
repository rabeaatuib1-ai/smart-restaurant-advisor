/**
 * Phase VII · Phase 6 — Executive Command Brief.
 *
 * Evolves the Phase 5 narrative into a directive command layer:
 *   1. Situation     — what we observe + temporal trend (improving/worsening)
 *   2. Root Cause    — top hypothesis (only when meaningful)
 *   3. Decision      — ONE primary action with execution-status controls
 *                      + optional secondary (diagnostic) action
 *                      + adaptive stepwise path when realistic ceiling applies
 *                      + smart fallback when decision is restricted
 *   4. Unlock Map    — quantified data-to-decision unlock (% capability)
 *
 * Behavior is driven by Phase 6 primitives:
 *   - priority-score.ts          → ranks candidates (Impact × Conf × Urgency × Behavior)
 *   - single-decision-focus.ts   → collapses N candidates → primary + secondary
 *   - decision-memory.ts         → tracks Seen / In-Progress / Done / Dismissed
 *   - temporal-intelligence.ts   → trend & auto-escalation
 *   - adaptive-feasibility.ts    → stepwise path under realistic ceiling
 *   - fallback-actions.ts        → safe alternative when blocked
 */

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Activity, Lightbulb, Lock, Newspaper, Play, CheckCircle2, XCircle, TrendingUp, TrendingDown, Minus, ShieldAlert, ListChecks } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { ProfitTrust } from "@/lib/profit-gate";
import type { HypothesisSet } from "@/lib/hypothesis-engine";
import type { WasteLeakageReport } from "@/lib/waste-leakage";
import { deriveCashImpact, formatRangeSar } from "@/lib/cash-impact";
import { pickFocus, type FocusCandidate } from "@/lib/single-decision-focus";
import { recordPoint, analyzeTrend, TREND_LABELS } from "@/lib/temporal-intelligence";
import { recordSeen, setStatus, getEntry, signatureOf, repetitionLevel, REPETITION_LABELS, type MemoryStatus } from "@/lib/decision-memory";
import { buildAdaptivePath } from "@/lib/adaptive-feasibility";
import { deriveFallback } from "@/lib/fallback-actions";
import { DismissFeedbackPopover } from "@/components/dismiss-feedback-popover";

export interface ExecutiveBriefProps {
  trust: ProfitTrust;
  waste: { cost: number; ratePct: number; estimated: boolean; report: WasteLeakageReport | null };
  hypotheses: HypothesisSet | null;
}

interface BlockingFactor {
  missing_en: string;
  missing_ar: string;
  unlocks_en: string;
  unlocks_ar: string;
  /** % of decision-capability unlocked when this is supplied. */
  unlockPct: number;
}

function deriveBlockingFactors(trust: ProfitTrust): BlockingFactor[] {
  const out: BlockingFactor[] = [];
  if (trust.cogsCoverage < 0.7) {
    out.push({
      missing_en: "Actual COGS",
      missing_ar: "تكلفة المبيعات الفعلية",
      unlocks_en: "Pricing & margin decisions",
      unlocks_ar: "قرارات التسعير والهامش",
      unlockPct: 40,
    });
  }
  if (trust.decisionGrade === "do-not-rely") {
    out.push({
      missing_en: "Purchase invoices",
      missing_ar: "فواتير المشتريات",
      unlocks_en: "Waste detection & supplier analysis",
      unlocks_ar: "كشف الهدر وتحليل الموردين",
      unlockPct: 30,
    });
  }
  if (trust.confidence < 0.6) {
    out.push({
      missing_en: "Closing financial statements",
      missing_ar: "القوائم المالية الختامية",
      unlocks_en: "Cash-flow & solvency view",
      unlocks_ar: "رؤية التدفق النقدي والملاءة",
      unlockPct: 20,
    });
  }
  return out.slice(0, 3);
}

export function ExecutiveBrief({ trust, waste, hypotheses }: ExecutiveBriefProps) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [tick, setTick] = useState(0); // re-render on memory updates
  const bump = () => setTick((t) => t + 1);

  // Monthly leakage range — fall back to ±20% of point estimate.
  const range = waste.report?.estimatedRange;
  const monthlyLow = range ? range.lowSar : Math.max(0, waste.cost * 0.8);
  const monthlyHigh = range ? range.highSar : Math.max(0, waste.cost * 1.2);
  const monthlyMid = (monthlyLow + monthlyHigh) / 2;
  const cash = deriveCashImpact({ monthlyLossLowSar: monthlyLow, monthlyLossHighSar: monthlyHigh });

  // Temporal: snapshot mid-range monthly leakage and report trend direction.
  useEffect(() => {
    if (cash.hasImpact) recordPoint("waste.monthly_sar", monthlyMid);
  }, [monthlyMid, cash.hasImpact]);
  const trend = useMemo(() => analyzeTrend("waste.monthly_sar", { higherIsWorse: true }), [tick, monthlyMid]);

  // Build candidate decisions from hypotheses (primary + diagnostic secondary).
  const candidates: FocusCandidate[] = useMemo(() => {
    const list: FocusCandidate[] = [];
    const referenceSar = Math.max(monthlyHigh * 4, 50_000);
    const urgency = trend.shouldEscalate ? 0.95 : cash.hasImpact ? 0.7 : 0.3;

    hypotheses?.causes.forEach((c, idx) => {
      const action_en = c.validation.testAction_en;
      const action_ar = c.validation.testAction_ar;
      const sig = signatureOf(c.id, action_en);
      list.push({
        id: sig,
        title_en: c.label_en,
        title_ar: c.label_ar,
        body_en: action_en,
        body_ar: action_ar,
        kind: idx === 0 ? "primary" : "diagnostic",
        inputs: {
          impactSar: monthlyMid * c.weight,
          referenceSar,
          confidence: (hypotheses?.confidence ?? 0) * (0.5 + c.weight / 2),
          urgency,
          signature: sig,
        },
      });
    });

    // Always include a baseline diagnostic candidate so secondary is non-null.
    if (trust.cogsCoverage < 0.7) {
      const sig = signatureOf("data-unlock", "upload actual cogs");
      list.push({
        id: sig,
        title_en: "Upload actual COGS",
        title_ar: "ارفع COGS الفعلية",
        body_en: "Provide one period of actual cost-of-goods-sold to unlock pricing decisions.",
        body_ar: "زوّد فترة واحدة من تكلفة المبيعات الفعلية لفتح قرارات التسعير.",
        kind: "diagnostic",
        inputs: {
          impactSar: monthlyMid * 0.3,
          referenceSar,
          confidence: 80,
          urgency: 0.6,
          signature: sig,
        },
      });
    }
    return list;
  }, [hypotheses, monthlyMid, monthlyHigh, cash.hasImpact, trend.shouldEscalate, trust.cogsCoverage, tick]);

  const focus = useMemo(() => pickFocus(candidates), [candidates]);

  // Record "seen" for whatever is rendered.
  useEffect(() => {
    if (focus.primary) recordSeen(focus.primary.id, focus.primary.title_en);
    if (focus.secondary) recordSeen(focus.secondary.id, focus.secondary.title_en);
  }, [focus.primary?.id, focus.secondary?.id]);

  // Adaptive feasibility path on the primary decision's impact estimate.
  const adaptive = useMemo(() => {
    if (!focus.primary) return null;
    return buildAdaptivePath(focus.primary.inputs.impactSar, {
      revenueSar: focus.primary.inputs.referenceSar,
      wasteCostSar: monthlyMid,
    });
  }, [focus.primary?.id, monthlyMid]);

  const fallback = deriveFallback(trust);

  // ── Renderable strings ─────────────────────────────────────────────────────
  const top = hypotheses?.causes[0] ?? null;
  const topLabel = top ? (ar ? top.label_ar : top.label_en) : null;
  const topWeight = top ? Math.round(top.weight * 100) : 0;

  const trendIcon =
    trend.direction === "worsening" ? <TrendingUp className="h-3 w-3 text-rose-500" />
    : trend.direction === "improving" ? <TrendingDown className="h-3 w-3 text-emerald-500" />
    : <Minus className="h-3 w-3 text-muted-foreground" />;
  const trendLabel = TREND_LABELS[trend.direction];

  const situation = cash.hasImpact
    ? (ar
        ? `تسرب شهري محتمل ${formatRangeSar(cash.midTerm, true)} — أي ${formatRangeSar(cash.shortTerm, true)} خلال الأسبوع القادم.`
        : `Potential monthly leakage of ${formatRangeSar(cash.midTerm, false)} — about ${formatRangeSar(cash.shortTerm, false)} in the next 7 days.`)
    : (ar ? "لا يوجد تسرب جوهري في هذه الفترة." : "No material leakage detected this period.");

  const blockers = deriveBlockingFactors(trust);

  return (
    <section className="rounded-xl border border-primary/30 bg-gradient-to-br from-primary/[0.03] to-transparent p-4 shadow-card">
      <header className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Newspaper className="h-3.5 w-3.5 text-primary" />
          <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
            {ar ? "موجز القيادة التنفيذية" : "Executive Command Brief"}
          </span>
        </div>
        {trend.direction !== "unknown" && (
          <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
            {trendIcon}
            <span>{ar ? trendLabel.ar : trendLabel.en}</span>
            {trend.durationDays > 0 && (
              <span className="text-muted-foreground/70">
                · {trend.durationDays}{ar ? "ي" : "d"}
              </span>
            )}
            {trend.shouldEscalate && (
              <span className="ml-1 rounded bg-rose-500/15 px-1 py-0.5 font-semibold text-rose-500">
                {ar ? "تصعيد" : "ESCALATE"}
              </span>
            )}
          </div>
        )}
      </header>

      <div className="grid gap-3 md:grid-cols-2">
        {/* 1 — Situation */}
        <Section
          icon={<Activity className="h-3.5 w-3.5" />}
          label={ar ? "الوضع الحالي" : "Current Situation"}
          tone="warn"
        >
          <p className="text-sm font-semibold text-foreground leading-snug">{situation}</p>
          {cash.hasImpact && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              {ar
                ? `أثر نقدي ٣٠ يومًا: ${formatRangeSar(cash.midTerm, true)} · ٧ أيام: ${formatRangeSar(cash.shortTerm, true)}`
                : `Cash impact — 30d: ${formatRangeSar(cash.midTerm, false)} · 7d: ${formatRangeSar(cash.shortTerm, false)}`}
              {trend.direction === "worsening" && trend.changePct !== 0 && (
                <span className="ml-1 text-rose-500">
                  · {ar ? "ارتفع" : "up"} {Math.abs(Math.round(trend.changePct))}%
                </span>
              )}
            </p>
          )}
        </Section>

        {/* 2 — Root Cause */}
        <Section
          icon={<AlertTriangle className="h-3.5 w-3.5" />}
          label={ar ? "السبب الأرجح" : "Root Cause"}
          tone="info"
        >
          {top ? (
            <>
              <p className="text-sm text-foreground leading-snug">
                <span className="font-semibold">{topLabel}</span>
                <span className="text-muted-foreground"> (~{topWeight}%)</span>
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {ar ? top.hint_ar : top.hint_en}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground italic">
              {ar ? "تحديد السبب يحتاج بيانات أكثر." : "Cause attribution requires more data."}
            </p>
          )}
        </Section>

        {/* 3 — Decision (Command Mode: single focus + secondary + adaptive + fallback) */}
        <Section
          icon={<Lightbulb className="h-3.5 w-3.5" />}
          label={ar ? "القرار التنفيذي" : "Executive Decision"}
          tone="go"
          fullWidth
        >
          {focus.primary ? (
            <DecisionCommand
              candidate={focus.primary}
              ar={ar}
              onChange={bump}
              variant="primary"
            />
          ) : (
            <p className="text-sm text-muted-foreground italic">
              {ar ? "لا يوجد قرار جاهز للتنفيذ — أكمل البيانات لفتح خيارات." : "No actionable decision yet — complete data to unlock options."}
            </p>
          )}
          {focus.secondary && focus.secondary.id !== focus.primary?.id && (
            <div className="mt-2 pt-2 border-t border-emerald-500/20">
              <DecisionCommand candidate={focus.secondary} ar={ar} onChange={bump} variant="secondary" />
            </div>
          )}

          {adaptive && adaptive.staged && adaptive.steps.length > 0 && (
            <div className="mt-2 pt-2 border-t border-emerald-500/20">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-600 mb-1.5">
                <ListChecks className="h-3 w-3" />
                {ar ? "مسار تنفيذي تدريجي" : "Stepwise Execution Path"}
              </div>
              <ol className="space-y-1">
                {adaptive.steps.map((s, i) => (
                  <li key={i} className="text-[11px] text-foreground leading-snug">
                    <span className="font-semibold">{i + 1}. {ar ? s.label_ar : s.label_en}</span>
                    <span className="text-muted-foreground">
                      {" "}— ~{Math.round(s.targetSar / 1000)}K {ar ? "ر.س" : "SAR"} · {s.windowDays}{ar ? "ي" : "d"}
                    </span>
                  </li>
                ))}
              </ol>
              {adaptive.rationale_en && (
                <p className="mt-1 text-[10px] text-muted-foreground italic">
                  {ar ? adaptive.rationale_ar : adaptive.rationale_en}
                </p>
              )}
            </div>
          )}

          {fallback && (
            <div className="mt-2 pt-2 border-t border-amber-500/20">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-600 mb-1">
                <ShieldAlert className="h-3 w-3" />
                {ar ? "بديل آمن (عند التقييد)" : "Smart Fallback (when restricted)"}
              </div>
              <p className="text-[11px] text-foreground leading-snug">
                {ar ? fallback.alternative_ar : fallback.alternative_en}
              </p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                {ar ? "تشخيص: " : "Diagnostic: "}{ar ? fallback.diagnostic_ar : fallback.diagnostic_en}
              </p>
            </div>
          )}
        </Section>

        {/* 4 — Unlock Map */}
        <Section
          icon={<Lock className="h-3.5 w-3.5" />}
          label={ar ? "خريطة فتح القرارات (نسبة القدرة المُكتسبة)" : "Decision Unlock Map (capability gained)"}
          tone="neutral"
          fullWidth
        >
          {blockers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {ar ? "لا توجد عوائق بيانات حرجة." : "No critical data gaps."}
            </p>
          ) : (
            <ul className="space-y-1.5">
              {blockers.map((b, i) => (
                <li key={i} className="text-[12px] leading-snug flex items-center gap-2">
                  <span className="inline-flex min-w-[44px] justify-center rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                    +{b.unlockPct}%
                  </span>
                  <span>
                    <span className="font-semibold text-foreground">{ar ? b.missing_ar : b.missing_en}</span>
                    <span className="text-muted-foreground"> → {ar ? b.unlocks_ar : b.unlocks_en}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </section>
  );
}

// ── Decision command row with execution status controls ──────────────────────

function DecisionCommand({
  candidate, ar, onChange, variant,
}: {
  candidate: FocusCandidate;
  ar: boolean;
  onChange: () => void;
  variant: "primary" | "secondary";
}) {
  const entry = getEntry(candidate.id);
  const status: MemoryStatus = entry?.status ?? "seen";
  const lvl = repetitionLevel(candidate.id);
  const lvlLabel = REPETITION_LABELS[lvl];

  const title = ar ? candidate.title_ar : candidate.title_en;
  const body = ar ? candidate.body_ar : candidate.body_en;

  return (
    <div>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`text-[10px] font-bold uppercase tracking-wider ${variant === "primary" ? "text-emerald-600" : "text-muted-foreground"}`}>
              {variant === "primary"
                ? (ar ? "القرار الأساسي" : "Primary")
                : (ar ? "إجراء ثانوي" : "Secondary")}
            </span>
            <span className="text-[10px] text-muted-foreground">· {title}</span>
            <StatusBadge status={status} ar={ar} />
            {lvl !== "first" && (
              <span className="text-[10px] text-amber-600">· {ar ? lvlLabel.ar : lvlLabel.en}</span>
            )}
          </div>
          <p className={`mt-0.5 text-sm leading-snug ${variant === "primary" ? "font-medium text-primary" : "text-foreground"}`}>
            {body}
          </p>
        </div>
      </div>

      <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
        <ActionBtn
          icon={<Play className="h-3 w-3" />}
          label={ar ? "ابدأ" : "Start"}
          active={status === "in_progress"}
          onClick={() => { setStatus(candidate.id, "in_progress"); onChange(); }}
        />
        <ActionBtn
          icon={<CheckCircle2 className="h-3 w-3" />}
          label={ar ? "تم" : "Done"}
          active={status === "completed"}
          onClick={() => { setStatus(candidate.id, "completed"); onChange(); }}
          tone="go"
        />
        <DismissFeedbackPopover
          refId={candidate.id}
          onConfirm={() => { setStatus(candidate.id, "dismissed"); onChange(); }}
          triggerLabel={ar ? "تجاهل" : "Dismiss"}
        />

      </div>
    </div>
  );
}

function StatusBadge({ status, ar }: { status: MemoryStatus; ar: boolean }) {
  const map: Record<MemoryStatus, { en: string; ar: string; cls: string }> = {
    seen:        { en: "Open", ar: "مفتوح", cls: "bg-muted text-muted-foreground" },
    in_progress: { en: "In progress", ar: "قيد التنفيذ", cls: "bg-sky-500/15 text-sky-600" },
    completed:   { en: "Done", ar: "تم", cls: "bg-emerald-500/15 text-emerald-600" },
    dismissed:   { en: "Dismissed", ar: "متجاهل", cls: "bg-rose-500/15 text-rose-500" },
  };
  const m = map[status];
  return (
    <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${m.cls}`}>
      {ar ? m.ar : m.en}
    </span>
  );
}

function ActionBtn({
  icon, label, onClick, active, tone = "neutral",
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
  tone?: "neutral" | "go" | "mute";
}) {
  const base = "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors";
  const activeCls =
    tone === "go" ? "border-emerald-500 bg-emerald-500/10 text-emerald-600"
    : tone === "mute" ? "border-rose-500/60 bg-rose-500/10 text-rose-500"
    : "border-primary bg-primary/10 text-primary";
  const idleCls = "border-border text-muted-foreground hover:text-foreground hover:border-foreground/40";
  return (
    <button type="button" onClick={onClick} className={`${base} ${active ? activeCls : idleCls}`}>
      {icon}
      <span>{label}</span>
    </button>
  );
}

function Section({
  icon, label, tone, children, fullWidth,
}: {
  icon: React.ReactNode;
  label: string;
  tone: "warn" | "info" | "go" | "neutral";
  children: React.ReactNode;
  fullWidth?: boolean;
}) {
  const toneCls =
    tone === "warn" ? "border-amber-500/30 bg-amber-500/[0.04]"
    : tone === "go" ? "border-emerald-500/30 bg-emerald-500/[0.04]"
    : tone === "info" ? "border-sky-500/30 bg-sky-500/[0.04]"
    : "border-border bg-muted/30";
  const iconCls =
    tone === "warn" ? "text-amber-500"
    : tone === "go" ? "text-emerald-500"
    : tone === "info" ? "text-sky-500"
    : "text-muted-foreground";
  return (
    <div className={`rounded-lg border ${toneCls} p-3 ${fullWidth ? "md:col-span-2" : ""}`}>
      <div className={`flex items-center gap-1.5 mb-1.5 ${iconCls}`}>
        {icon}
        <span className="text-[10px] font-bold uppercase tracking-wider">{label}</span>
      </div>
      {children}
    </div>
  );
}
