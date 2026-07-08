import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Gauge, TrendingUp } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { listExecutionDecisions } from "@/lib/decision-execution.functions";
import { computeExecutionScore, computeImpactSummary } from "@/lib/execution-score";

export function ExecutionScoreCard() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const list = useServerFn(listExecutionDecisions);
  const { data = [] } = useQuery({ queryKey: ["execution-decisions"], queryFn: () => list() });
  const score = computeExecutionScore(data);
  const impact = computeImpactSummary(data);

  const toneClass =
    score.tone === "green" ? "text-[oklch(0.45_0.18_155)] border-[oklch(0.6_0.18_155)]/40 bg-[oklch(0.6_0.18_155)]/5" :
    score.tone === "amber" ? "text-[oklch(0.45_0.14_70)] border-warning/40 bg-warning/5" :
    score.tone === "red"   ? "text-destructive border-destructive/40 bg-destructive/5" :
    "text-muted-foreground border-border bg-card";

  return (
    <div className={`rounded-xl border ${toneClass} p-4 flex flex-wrap items-center justify-between gap-4`} aria-label="Execution score">
      <div className="flex items-center gap-3 min-w-0">
        <Gauge className="h-6 w-6 shrink-0" />
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-wider font-semibold opacity-80">
            {ar ? "نسبة التنفيذ" : "Execution Score"}
          </div>
          <div className="font-display text-3xl font-bold tabular-nums leading-none">
            {score.scorePct}<span className="text-lg opacity-70">%</span>
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {ar
              ? `${score.executed} مُنفّذ من ${score.total - score.cancelled}`
              : `${score.executed} executed of ${score.total - score.cancelled}`}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3 text-center">
        <Pill label={ar ? "للتنفيذ" : "To Do"} value={score.todo} />
        <Pill label={ar ? "جارٍ" : "Doing"} value={score.inProgress} />
        <Pill label={ar ? "مكتمل" : "Done"} value={score.executed} accent />
      </div>

      {impact.realizedSar > 0 && (
        <div className="ms-auto text-end">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
            {ar ? "أثر محقق" : "Realized Impact"}
          </div>
          <div className="font-display text-xl font-bold tabular-nums inline-flex items-center gap-1">
            <TrendingUp className="h-4 w-4 text-[oklch(0.45_0.18_155)]" />
            {impact.realizedSar.toLocaleString()} SAR
          </div>
          {impact.avgAccuracyPct != null && (
            <div className="text-[11px] text-muted-foreground">
              {ar ? "دقة التوقع:" : "Forecast accuracy:"} {impact.avgAccuracyPct}%
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Pill({ label, value, accent }: { label: string; value: number; accent?: boolean }) {
  return (
    <div className={`rounded-lg px-3 py-1.5 border ${accent ? "border-primary/40 bg-primary/5" : "border-border/60 bg-background/40"}`}>
      <div className="font-display text-base font-semibold tabular-nums leading-none">{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">{label}</div>
    </div>
  );
}
