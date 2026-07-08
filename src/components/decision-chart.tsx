/**
 * Phase 8 · Wave 8.B — Decision Chart wrapper.
 *
 * Wraps an existing chart and appends a "what / why / risk" strip plus
 * an optional comparative-window selector. Turns a plot into a decision
 * surface without rewriting the underlying chart components.
 */
import { useState, type ReactNode } from "react";
import { TrendingUp, HelpCircle, ShieldAlert } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { ModelRiskBadge } from "@/components/model-risk-badge";
import type { EvidenceSource } from "@/lib/decision-suppression";

export type ComparativeWindow = "7d" | "30d" | "90d";

export interface DecisionChartNarrative {
  whatHappening_en: string;
  whatHappening_ar: string;
  why_en: string;
  why_ar: string;
  risk_en?: string;
  risk_ar?: string;
}

export function DecisionChart({
  title,
  narrative,
  source = "actuals",
  chart,
  window: initialWindow,
  onWindowChange,
  cta,
}: {
  title: string;
  narrative: DecisionChartNarrative;
  source?: EvidenceSource;
  chart: ReactNode;
  window?: ComparativeWindow;
  onWindowChange?: (w: ComparativeWindow) => void;
  cta?: ReactNode;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [win, setWin] = useState<ComparativeWindow>(initialWindow ?? "30d");

  const setWindow = (w: ComparativeWindow) => {
    setWin(w);
    onWindowChange?.(w);
  };

  return (
    <section className="rounded-xl border border-border bg-card p-4 space-y-3">
      <header className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="font-semibold text-sm leading-tight truncate">{title}</h3>
          <ModelRiskBadge source={source} size="xs" />
        </div>
        {onWindowChange && (
          <div className="inline-flex rounded-md border border-border overflow-hidden text-[10px] font-semibold">
            {(["7d", "30d", "90d"] as const).map((w) => (
              <button
                key={w}
                onClick={() => setWindow(w)}
                className={`px-2 py-1 ${win === w ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}
              >
                {w}
              </button>
            ))}
          </div>
        )}
      </header>

      <div>{chart}</div>

      <div className="rounded-lg border border-border/60 bg-muted/30 p-2.5 space-y-1.5">
        <NarrativeLine
          Icon={TrendingUp} tone="text-foreground"
          label={ar ? "ما يحدث" : "What's happening"}
          text={ar ? narrative.whatHappening_ar : narrative.whatHappening_en}
        />
        <NarrativeLine
          Icon={HelpCircle} tone="text-primary"
          label={ar ? "لماذا" : "Why"}
          text={ar ? narrative.why_ar : narrative.why_en}
        />
        {(narrative.risk_en || narrative.risk_ar) && (
          <NarrativeLine
            Icon={ShieldAlert} tone="text-amber-700 dark:text-amber-300"
            label={ar ? "خطر" : "Risk"}
            text={ar ? (narrative.risk_ar ?? "") : (narrative.risk_en ?? "")}
          />
        )}
      </div>

      {cta && <div className="flex justify-end">{cta}</div>}
    </section>
  );
}

function NarrativeLine({
  Icon, tone, label, text,
}: {
  Icon: typeof TrendingUp; tone: string; label: string; text: string;
}) {
  return (
    <div className="flex items-start gap-2 text-[12px] leading-snug">
      <Icon className={`h-3.5 w-3.5 mt-0.5 shrink-0 ${tone}`} />
      <div className="min-w-0">
        <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground me-1">
          {label}
        </span>
        <span>{text}</span>
      </div>
    </div>
  );
}
