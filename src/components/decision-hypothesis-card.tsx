/**
 * Phase 7 · Wave B (Hardening) — Decision Hypothesis Card.
 *
 * Wave B baseline (Cause · Hypothesis · Pilot · Metric · Required Data ·
 * Learning Path) PLUS hardening additions:
 *   - Priority badge (Critical / Important / Exploratory) with tone.
 *   - Progressive disclosure: details collapsed by default to cut cognitive load.
 *   - Explicit Scope chip — refuses generic "reduce 10%" framing.
 *   - "Test as decision (caution)" secondary CTA when controlled execution
 *     is allowed (reliability ≥ 60% + high impact + readiness ≥ yellow).
 */

import { useState } from "react";
import {
  FlaskConical, Search, Target, Database, ArrowUpRight, Play,
  ChevronDown, ChevronUp, MapPin, AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import type { DecisionHypothesis } from "@/lib/hypothesis-engine";
import { signatureOf, recordSeen, setStatus } from "@/lib/decision-memory";
import { PRIORITY_LABELS, type HypothesisPriority } from "@/lib/hypothesis-priority";
import { DismissFeedbackPopover } from "@/components/dismiss-feedback-popover";

export interface ControlledExecution {
  allowed: boolean;
  /** Optional callback the parent wires for "Test as decision (caution)". */
  onExecuteWithCaution?: () => void;
}

export function DecisionHypothesisCard({
  hypothesis,
  decisionId,
  title,
  index,
  priority,
  controlled,
}: {
  hypothesis: DecisionHypothesis;
  decisionId: string;
  title: string;
  index?: number;
  priority?: HypothesisPriority;
  controlled?: ControlledExecution;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [expanded, setExpanded] = useState(priority?.level === "critical");

  const isTest = hypothesis.mode === "test";
  const priorityLevel = priority?.level ?? "exploratory";
  const tone =
    priorityLevel === "critical"
      ? "border-destructive/50 bg-destructive/5"
      : isTest
        ? "border-amber-500/40 bg-amber-500/5"
        : "border-muted-foreground/30 bg-muted/30";
  const Icon = isTest ? FlaskConical : Search;
  const badgeTone = isTest
    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
    : "bg-muted text-muted-foreground border-border";

  const onStartPilot = () => {
    try {
      const sig = signatureOf("hypothesis", `${decisionId}:${title}`);
      recordSeen(sig, title);
      setStatus(sig, "in_progress");
    } catch {
      /* localStorage may be unavailable */
    }
    toast.message(
      ar ? "بدأت التجربة الموجَّهة" : "Pilot started",
      {
        description: ar
          ? `${hypothesis.pilot_ar} · المدى: ${hypothesis.scope.target_ar} · سجّل النتيجة بعد ${hypothesis.pilotWindowDays} يوم.`
          : `${hypothesis.pilot_en} · Scope: ${hypothesis.scope.target_en} · Record the result after ${hypothesis.pilotWindowDays} day(s).`,
      },
    );
  };

  const onExecuteWithCaution = () => {
    const msg = ar
      ? "ثقة متوسطة. نفّذ بحذر — راقب المؤشر اليوم وفي اليوم التالي."
      : "Medium confidence. Execute with caution — monitor the metric today and tomorrow.";
    if (!window.confirm(msg)) return;
    controlled?.onExecuteWithCaution?.();
  };

  const priorityMeta = PRIORITY_LABELS[priorityLevel];

  return (
    <li className={`flex items-start gap-3 rounded-lg border ${tone} p-3`}>
      {typeof index === "number" && (
        <div className="font-display text-xl font-bold tabular-nums text-muted-foreground shrink-0">
          {index + 1}
        </div>
      )}
      <div className="min-w-0 flex-1 space-y-2">
        {/* Header — title + Investigate/Test badge + priority chip */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-semibold text-sm leading-tight">{title}</span>
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${badgeTone}`}
            title={ar ? "ليست قرارًا — فرضية قابلة للاختبار" : "Not a decision — testable hypothesis"}
          >
            <Icon className="h-2.5 w-2.5" />
            {ar ? hypothesis.label_ar : hypothesis.label_en}
          </span>
          {priority && (
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${priorityMeta.tone}`}
              title={ar ? priority.rationale_ar : priority.rationale_en}
            >
              {priorityLevel === "critical" && <AlertTriangle className="h-2.5 w-2.5" />}
              {ar ? priorityMeta.ar : priorityMeta.en}
            </span>
          )}
        </div>

        {/* Always visible: scope + one-line hypothesis */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-1.5 py-0.5 text-primary font-medium">
            <MapPin className="h-2.5 w-2.5" />
            {ar ? hypothesis.scope.target_ar : hypothesis.scope.target_en}
            <span className="opacity-70">· {hypothesis.pilotWindowDays}{ar ? " يوم" : "d"}</span>
          </span>
          <p className="text-foreground/80 line-clamp-2 flex-1 min-w-[12rem]">
            {ar ? hypothesis.hypothesis_ar : hypothesis.hypothesis_en}
          </p>
        </div>

        {/* Action row: expand + Start pilot + (optional) Execute with caution */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button
            onClick={() => setExpanded((x) => !x)}
            className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-background/40 px-2 py-1 text-[10px] font-medium text-muted-foreground hover:text-foreground"
          >
            {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            {expanded
              ? (ar ? "إخفاء التفاصيل" : "Hide details")
              : (ar ? "عرض السبب + المقياس + البيانات" : "Show cause · metric · data")}
          </button>
          <div className="flex items-center gap-1.5">
            {controlled?.allowed && (
              <button
                onClick={onExecuteWithCaution}
                className="inline-flex items-center gap-1 rounded-md border border-amber-500/50 bg-background px-2 py-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
                title={ar ? "تنفيذ بحذر — ثقة متوسطة + أثر مرتفع" : "Controlled execution — medium confidence + high impact"}
              >
                <AlertTriangle className="h-3 w-3" />
                {ar ? "نفّذ بحذر" : "Execute with caution"}
              </button>
            )}
            <button
              onClick={onStartPilot}
              className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/15"
            >
              <Play className="h-3 w-3" />
              {ar ? "ابدأ التجربة" : "Start pilot"}
            </button>
            <DismissFeedbackPopover
              refId={signatureOf("hypothesis", `${decisionId}:${title}`)}
              onConfirm={() => {
                try {
                  const sig = signatureOf("hypothesis", `${decisionId}:${title}`);
                  setStatus(sig, "dismissed");
                } catch { /* noop */ }
                toast.message(ar ? "تم التجاهل — شكراً لملاحظتك" : "Dismissed — thanks for the feedback");
              }}
              triggerLabel={ar ? "تجاهل" : "Dismiss"}
            />
          </div>
        </div>


        {/* Progressive disclosure: full structure on demand */}
        {expanded && (
          <div className="space-y-2.5 pt-1.5 border-t border-border/40">
            <div className="grid gap-1.5 text-[11px] leading-snug">
              <p>
                <span className="font-bold text-muted-foreground uppercase tracking-wider text-[9px] me-1">
                  {ar ? "السبب" : "Cause"}
                </span>
                {ar ? hypothesis.cause_ar : hypothesis.cause_en}
              </p>
              <p>
                <span className="font-bold text-muted-foreground uppercase tracking-wider text-[9px] me-1">
                  {ar ? "الفرضية" : "Hypothesis"}
                </span>
                {ar ? hypothesis.hypothesis_ar : hypothesis.hypothesis_en}
              </p>
            </div>

            <div className="grid gap-1.5 sm:grid-cols-2">
              <div className="flex items-start gap-1.5 rounded-md border border-primary/20 bg-primary/5 px-2 py-1.5">
                <FlaskConical className="h-3 w-3 text-primary shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-[9px] font-bold uppercase tracking-wider text-primary">
                    {ar ? "تجربة صغيرة" : "Pilot"}
                  </div>
                  <p className="text-[11px] leading-snug text-foreground">
                    {ar ? hypothesis.pilot_ar : hypothesis.pilot_en}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/5 px-2 py-1.5">
                <Target className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-[9px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    {ar ? "مقياس النجاح" : "Metric"}
                  </div>
                  <p className="text-[11px] leading-snug text-foreground">
                    {ar ? hypothesis.metric_ar : hypothesis.metric_en}
                  </p>
                </div>
              </div>
            </div>

            {hypothesis.requiredData.length > 0 && (
              <div className="rounded-md border border-border/60 bg-background/60 px-2.5 py-2">
                <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  <Database className="h-2.5 w-2.5" />
                  {ar ? "بيانات مطلوبة لرفع الثقة" : "Required data to upgrade confidence"}
                </div>
                <ul className="space-y-0.5">
                  {hypothesis.requiredData.map((slot) => (
                    <li key={slot.key} className="text-[11px] flex items-start gap-1.5">
                      <ArrowUpRight className="h-3 w-3 text-primary shrink-0 mt-0.5" />
                      <span>
                        <span className="font-semibold">{ar ? slot.label_ar : slot.label_en}</span>
                        <span className="text-muted-foreground"> — {ar ? slot.unlockHint_ar : slot.unlockHint_en}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <p className="text-[10px] text-muted-foreground italic">
              {ar ? "مسار التعلّم: " : "Learning path: "}
              {(ar ? hypothesis.learningPath[0]?.step_ar : hypothesis.learningPath[0]?.step_en) ?? ""}
            </p>
          </div>
        )}
      </div>
    </li>
  );
}
