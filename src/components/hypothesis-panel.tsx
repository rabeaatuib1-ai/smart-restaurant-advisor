/**
 * Phase VII · Phase 3 — Hypothesis Panel with Action Mapping.
 *
 * Compact probability bar that explains "what is likely happening" for a
 * detected gap. Each cause now ships with a testable micro-action and a
 * validation metric (Hypothesis → Action mapping, Guided Action Mode).
 *
 * Caller must check `shouldShowHypotheses(set)` first.
 */

import { Lightbulb, FlaskConical, Target } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { HypothesisSet } from "@/lib/hypothesis-engine";

const SLICE_TONES = [
  "bg-primary",
  "bg-amber-500",
  "bg-muted-foreground/60",
];

export function HypothesisPanel({ set }: { set: HypothesisSet }) {
  const { locale } = useI18n();
  const ar = locale === "ar";

  return (
    <section className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
      <header className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 mb-0.5">
            <Lightbulb className="h-3.5 w-3.5 text-amber-500" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              {ar ? "تحليل احتمالي — لكل سبب اختبار" : "Probable causes — each has a test"}
            </span>
          </div>
          <h3 className="text-sm font-semibold leading-tight">
            {ar ? set.signal_ar : set.signal_en}
          </h3>
        </div>
        <span
          className="shrink-0 rounded-md border border-border bg-secondary text-muted-foreground px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
          title={ar ? "ثقة التفسير" : "Explanatory confidence"}
        >
          {set.confidence}%
        </span>
      </header>

      <div
        className="flex h-2 w-full overflow-hidden rounded-full bg-secondary mb-3"
        role="img"
        aria-label={ar ? "شريط احتمالات" : "Probability bar"}
      >
        {set.causes.map((c, i) => (
          <div
            key={c.id}
            className={SLICE_TONES[i] ?? "bg-secondary"}
            style={{ width: `${Math.round(c.weight * 100)}%` }}
            title={`${ar ? c.label_ar : c.label_en} · ${Math.round(c.weight * 100)}%`}
          />
        ))}
      </div>

      <ul className="space-y-2.5">
        {set.causes.map((c, i) => (
          <li key={c.id} className="rounded-lg border border-border/60 bg-background/40 p-2.5">
            <div className="flex items-start gap-2">
              <span className={`mt-1 h-2 w-2 shrink-0 rounded-sm ${SLICE_TONES[i] ?? "bg-secondary"}`} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">{ar ? c.label_ar : c.label_en}</span>
                  <span className="text-[11px] tabular-nums text-muted-foreground">{Math.round(c.weight * 100)}%</span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                  {ar ? c.hint_ar : c.hint_en}
                </p>
                <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  <div className="flex items-start gap-1.5 rounded-md border border-primary/20 bg-primary/5 px-2 py-1.5">
                    <FlaskConical className="h-3 w-3 text-primary shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[9px] font-bold uppercase tracking-wider text-primary">
                        {ar ? "اختبار صغير" : "Micro-test"}
                      </div>
                      <p className="text-[11px] leading-snug text-foreground">
                        {ar ? c.validation.testAction_ar : c.validation.testAction_en}
                        <span className="ms-1 text-muted-foreground">
                          · {c.validation.windowDays}{ar ? " يوم" : "d"}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/5 px-2 py-1.5">
                    <Target className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-[9px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                        {ar ? "مقياس التحقق" : "Validation metric"}
                      </div>
                      <p className="text-[11px] leading-snug text-foreground">
                        {ar ? c.validation.metric_ar : c.validation.metric_en}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
