/**
 * Wave 10 · Phase B — Scenario Simulator.
 *
 * Side-by-side comparison of recovery strategies (Cost-down / Price-up /
 * Portion-optimize). Best scenario auto-highlighted. Each card surfaces
 * lever, 7d & 30d projected recovery, risk, confidence, and a "Stage"
 * action (does not auto-execute).
 */
import { useState } from "react";
import { CheckCircle2, Sparkles, ShieldCheck, PlayCircle } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { formatRangeSar } from "@/lib/cash-impact";
import type { Scenario, ScenarioSet } from "@/lib/scenario-simulator";

const RISK_TONE = {
  low:    "border-[oklch(0.6_0.18_155)]/30 bg-[oklch(0.6_0.18_155)]/5",
  medium: "border-amber-500/30 bg-amber-500/5",
  high:   "border-destructive/30 bg-destructive/5",
} as const;

const RISK_LABEL = {
  low:    { en: "Low risk",    ar: "مخاطرة منخفضة" },
  medium: { en: "Medium risk", ar: "مخاطرة متوسطة" },
  high:   { en: "High risk",   ar: "مخاطرة مرتفعة" },
} as const;

export function ScenarioSimulator({
  set, onStage,
}: {
  set: ScenarioSet;
  onStage?: (s: Scenario) => void;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [stagedId, setStagedId] = useState<string | null>(null);

  const stage = (s: Scenario) => {
    setStagedId(s.id);
    onStage?.(s);
    toast.success(
      ar
        ? `تم تجهيز سيناريو: ${s.label_ar}`
        : `Scenario staged: ${s.label_en}`,
      { duration: 4000 },
    );
  };

  return (
    <div className="rounded-md border-2 border-destructive/30 bg-background/60 p-2 space-y-2">
      <header className="flex items-center justify-between gap-2">
        <h4 className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-destructive">
          <Sparkles className="h-3.5 w-3.5" />
          {ar ? "محاكاة سيناريوهات الاسترداد" : "Recovery Scenario Simulator"}
        </h4>
        <span className="text-[10px] text-muted-foreground">
          {ar ? "أفضل سيناريو مُحدَّد تلقائياً" : "Best scenario auto-highlighted"}
        </span>
      </header>
      <div className="grid gap-2 md:grid-cols-3">
        {set.scenarios.map((s) => {
          const isBest = s.id === set.best.id;
          const isStaged = stagedId === s.id;
          return (
            <article
              key={s.id}
              className={[
                "rounded-md border p-2 space-y-1.5",
                RISK_TONE[s.risk],
                isBest ? "ring-2 ring-primary" : "",
              ].join(" ")}
            >
              <div className="flex items-start justify-between gap-1.5">
                <div className="text-[12px] font-semibold leading-tight">
                  {ar ? s.label_ar : s.label_en}
                </div>
                {isBest && (
                  <span className="shrink-0 inline-flex items-center rounded bg-primary/15 text-primary text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5">
                    {ar ? "الأفضل" : "Best"}
                  </span>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground">
                {ar ? s.rationale_ar : s.rationale_en}
              </p>
              <div className="text-[10px] inline-flex items-center gap-1 rounded bg-card/60 border border-border px-1.5 py-0.5">
                <b>{ar ? "الرافعة:" : "Lever:"}</b> {ar ? s.lever_ar : s.lever_en}
              </div>
              <div className="grid grid-cols-2 gap-1 text-[10px]">
                <Stat label={ar ? "7 أيام" : "7d"} value={formatRangeSar(s.projected7d, ar)} />
                <Stat label={ar ? "30 يوم" : "30d"} value={formatRangeSar(s.projected30d, ar)} />
              </div>
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                  <ShieldCheck className="h-2.5 w-2.5" />
                  {s.confidence}/100
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {ar ? RISK_LABEL[s.risk].ar : RISK_LABEL[s.risk].en}
                </span>
              </div>
              <button
                type="button"
                onClick={() => stage(s)}
                disabled={isStaged}
                className={[
                  "w-full inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold disabled:opacity-60 disabled:cursor-not-allowed",
                  isBest
                    ? "bg-primary text-primary-foreground hover:bg-primary/90"
                    : "border border-border bg-card hover:bg-muted",
                ].join(" ")}
              >
                {isStaged ? <CheckCircle2 className="h-3 w-3" /> : <PlayCircle className="h-3 w-3" />}
                {isStaged
                  ? (ar ? "تم التجهيز" : "Staged")
                  : (ar ? "جهّز السيناريو" : "Stage scenario")}
              </button>
            </article>
          );
        })}
      </div>
      <p className="text-[10px] text-muted-foreground">
        {ar
          ? "السيناريوهات تخطيط استراتيجي — لا يتم التنفيذ تلقائياً."
          : "Scenarios are strategic planning — nothing executes automatically."}
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-border bg-card/40 px-1.5 py-0.5">
      <div className="text-[8px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="text-[10px] font-semibold tabular-nums">{value}</div>
    </div>
  );
}
