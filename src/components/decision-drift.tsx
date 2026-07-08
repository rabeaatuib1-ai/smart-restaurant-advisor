import { Compass } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { DriftResult } from "@/lib/decision-drift";

export function DecisionDrift({ drift }: { drift: DriftResult }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const tone = drift.score >= 75 ? "oklch(0.6 0.18 155)" : drift.score >= 50 ? "oklch(0.7 0.15 90)" : "oklch(0.6 0.2 25)";
  const circ = 2 * Math.PI * 30;
  const offset = circ * (1 - drift.score / 100);

  return (
    <section className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
      <header className="mb-2 flex items-center gap-2">
        <Compass className="h-4 w-4 text-primary" />
        <h3 className="font-display text-sm font-semibold">
          {ar ? "انجراف القرارات" : "Decision Drift"}
        </h3>
      </header>
      <div className="flex items-center gap-3">
        <div className="relative w-20 h-20 shrink-0">
          <svg viewBox="0 0 80 80" className="-rotate-90 w-full h-full">
            <circle cx="40" cy="40" r="30" fill="none" stroke="hsl(var(--secondary))" strokeWidth="7" />
            <circle cx="40" cy="40" r="30" fill="none" stroke={tone} strokeWidth="7"
              strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={offset}
              style={{ transition: "stroke-dashoffset 600ms ease" }} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-display text-xl font-bold tabular-nums" style={{ color: tone }}>{drift.score}</span>
            <span className="text-[8px] uppercase tracking-wider text-muted-foreground">/100</span>
          </div>
        </div>
        <ul className="text-[11px] space-y-1 flex-1 min-w-0">
          <li className="flex justify-between"><span className="text-muted-foreground">{ar ? "مطبّق" : "Applied"}</span><span className="tabular-nums font-semibold">{drift.applied}</span></li>
          <li className="flex justify-between"><span className="text-muted-foreground">{ar ? "مقترح" : "Proposed"}</span><span className="tabular-nums font-semibold">{drift.proposed}</span></li>
          <li className="flex justify-between"><span className="text-muted-foreground">{ar ? "متجاهَل" : "Dismissed"}</span><span className="tabular-nums font-semibold">{drift.dismissed}</span></li>
          {drift.staleHighImpact > 0 && (
            <li className="flex justify-between border-t border-border/40 pt-1">
              <span className="text-destructive">{ar ? "أثر معلّق >١٤ يوم" : "Stale impact >14d"}</span>
              <span className="tabular-nums font-bold text-destructive">{drift.staleHighImpact.toLocaleString()} SAR</span>
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}
