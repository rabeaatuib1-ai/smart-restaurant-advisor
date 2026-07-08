/**
 * Phase 8 · Wave 8.C — Action Panel.
 *
 * Unified surface that fuses Insight → Cause → Risk → Action into a single
 * card. Replaces standalone "insight tiles" in dashboards. Composes the
 * Wave 8.A suppression layer (ModelRiskBadge + range), the 8.B provenance
 * layer (MetricCell), the readiness/router for the lane (Execute/Test/
 * Investigate), and the learning loop for "What worked before".
 */
import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, PlayCircle, Beaker, Search, ShieldAlert, Sparkles } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { MetricCell } from "@/components/metric-cell";
import { ModelRiskBadge } from "@/components/model-risk-badge";
import { DataHealthChip } from "@/components/data-health-chip";
import { formatImpactRange, type SuppressionResult } from "@/lib/decision-suppression";
import type { MetricValue } from "@/lib/metric-provenance";
import type { DecisionLane } from "@/lib/decision-router";
import { whatWorkedBefore } from "@/lib/learning-loop";

export interface ActionPanelProps {
  title: string;
  /** One-line headline / impact phrase. */
  headline?: string;
  /** Primary metric — uses MetricCell for value + provenance + confidence dot. */
  metric?: MetricValue<number | string>;
  metricLabel?: string;
  /** Cause (from hypothesis-engine or root-cause analyzer). */
  cause?: string;
  /** Risk narrative — short. */
  risk?: string;
  /** Decision routing — Execute / Test / Investigate. */
  lane: DecisionLane;
  suppression?: SuppressionResult;
  /** rootCauseKey for learning-loop history. */
  rootCauseKey?: string;
  /** Decision kind for DataHealthChip impact mapping. */
  decisionKind?: "pricing" | "cost" | "waste" | "menu" | "generic";
  /** Slot for the CTA group (owner, deadline, action button). */
  cta?: ReactNode;
  /** Optional chart slot. */
  chart?: ReactNode;
}

const LANE_META = {
  execute: { Icon: PlayCircle, en: "Execute", ar: "نفّذ", tone: "border-[oklch(0.6_0.18_155)]/40 text-[oklch(0.45_0.18_155)] bg-[oklch(0.6_0.18_155)]/10" },
  test:    { Icon: Beaker,     en: "Test",    ar: "اختبر",  tone: "border-primary/40 text-primary bg-primary/10" },
  investigate: { Icon: Search, en: "Investigate", ar: "حقّق", tone: "border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10" },
} as const;

export function ActionPanel(props: ActionPanelProps) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [expanded, setExpanded] = useState(false);

  const lane = LANE_META[props.lane];
  const LaneIcon = lane.Icon;

  const prior = props.rootCauseKey ? whatWorkedBefore(props.rootCauseKey) : null;
  const rangeText = props.suppression?.showRange
    ? formatImpactRange(props.suppression.lowSar, props.suppression.highSar, ar ? "ar" : "en")
    : null;

  return (
    <section className="rounded-xl border border-border bg-card p-4 space-y-3">
      <header className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${lane.tone}`}>
              <LaneIcon className="h-3 w-3" />
              {ar ? lane.ar : lane.en}
            </span>
            {props.suppression && (
              <ModelRiskBadge source={props.suppression.evidenceSource} size="xs" />
            )}
            <DataHealthChip decisionKind={props.decisionKind} />
          </div>
          <h3 className="font-semibold text-sm leading-tight mt-1.5">{props.title}</h3>
          {props.headline && (
            <p className="text-[12px] text-muted-foreground mt-0.5">{props.headline}</p>
          )}
        </div>
        {props.metric && (
          <div className="shrink-0">
            <MetricCell
              label={props.metricLabel ?? (ar ? "الأثر" : "Impact")}
              metric={props.metric}
              size="md"
            />
            {rangeText && (
              <div className="text-[10px] text-muted-foreground italic mt-0.5 text-end">
                ~{rangeText}
              </div>
            )}
          </div>
        )}
      </header>

      {props.chart && <div className="mt-1">{props.chart}</div>}

      {(props.cause || props.risk) && (
        <div className="rounded-lg border border-border/60 bg-muted/30 p-2.5 space-y-1.5">
          {props.cause && (
            <Line Icon={Sparkles} tone="text-primary" label={ar ? "السبب" : "Cause"} text={props.cause} />
          )}
          {props.risk && (
            <Line Icon={ShieldAlert} tone="text-amber-700 dark:text-amber-300" label={ar ? "المخاطرة" : "Risk"} text={props.risk} />
          )}
        </div>
      )}

      {prior && prior.trials > 0 && (
        <div className="rounded-lg border border-[oklch(0.6_0.18_155)]/30 bg-[oklch(0.6_0.18_155)]/5 p-2.5">
          <button
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center justify-between w-full text-[11px] font-semibold text-[oklch(0.42_0.18_155)]"
          >
            <span>
              {ar
                ? `سبق نجاح ${prior.validated}/${prior.trials} في حالات مشابهة`
                : `Worked before: ${prior.validated}/${prior.trials} similar cases`}
            </span>
            {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </button>
          {expanded && (
            <div className="mt-1.5 text-[11px] text-muted-foreground leading-snug">
              {ar
                ? `معامل الثقة بعد التعلّم: ×${prior.multiplier.toFixed(2)}. ${prior.note_ar}`
                : `Learned reliability multiplier: ×${prior.multiplier.toFixed(2)}. ${prior.note_en}`}
            </div>
          )}
        </div>
      )}

      {props.cta && <div className="flex justify-end flex-wrap gap-2">{props.cta}</div>}
    </section>
  );
}

function Line({ Icon, tone, label, text }: { Icon: typeof Sparkles; tone: string; label: string; text: string }) {
  return (
    <div className="flex items-start gap-2 text-[12px] leading-snug">
      <Icon className={`h-3.5 w-3.5 mt-0.5 shrink-0 ${tone}`} />
      <div className="min-w-0">
        <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground me-1">{label}</span>
        <span>{text}</span>
      </div>
    </div>
  );
}
