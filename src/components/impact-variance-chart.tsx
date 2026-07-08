import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BarChart3 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { listExecutionDecisions } from "@/lib/decision-execution.functions";

export function ImpactVarianceChart() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const list = useServerFn(listExecutionDecisions);
  const { data = [] } = useQuery({ queryKey: ["execution-decisions"], queryFn: () => list() });

  const rows = data
    .filter((d) => d.actual_savings_sar != null && d.projected_savings_sar != null && d.projected_savings_sar > 0)
    .slice(0, 8);

  if (rows.length === 0) return null;

  const max = Math.max(
    ...rows.map((r) => Math.max(Number(r.projected_savings_sar ?? 0), Number(r.actual_savings_sar ?? 0))),
    1,
  );

  return (
    <section className="rounded-xl border border-border bg-card p-4 shadow-card">
      <header className="flex items-center gap-2 mb-3">
        <BarChart3 className="h-4 w-4 text-primary" />
        <h3 className="font-display text-sm font-semibold">{ar ? "متوقع مقابل فعلي" : "Projected vs Actual"}</h3>
      </header>
      <ul className="space-y-2.5">
        {rows.map((r) => {
          const proj = Number(r.projected_savings_sar ?? 0);
          const act = Number(r.actual_savings_sar ?? 0);
          const acc = Math.round(Number(r.accuracy_pct ?? (proj > 0 ? (act / proj) * 100 : 0)));
          return (
            <li key={r.id} className="text-[11px]">
              <div className="flex justify-between mb-1 gap-2">
                <span className="font-medium truncate">{r.title}</span>
                <span className="tabular-nums shrink-0">
                  <span className="text-primary">{Math.round(proj).toLocaleString()}</span>
                  <span className="text-muted-foreground"> → </span>
                  <span className="text-[oklch(0.45_0.18_155)]">{Math.round(act).toLocaleString()}</span>
                  <span className="text-muted-foreground"> ({acc}%)</span>
                </span>
              </div>
              <div className="space-y-0.5">
                <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                  <div className="h-full bg-primary/70" style={{ width: `${(proj / max) * 100}%` }} />
                </div>
                <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                  <div className="h-full bg-[oklch(0.55_0.18_155)]" style={{ width: `${(act / max) * 100}%` }} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
