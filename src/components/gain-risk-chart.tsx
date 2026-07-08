import { useMemo } from "react";
import { useI18n } from "@/lib/i18n";
import type { EnrichedDecision } from "@/lib/decision-enrichment";

interface Props {
  decisions: EnrichedDecision[];
  height?: number;
}

/**
 * Quadrant scatter: X = risk 0..100, Y = SAR impact (monthly + cash freed × 0.3).
 * Quadrants: Quick Wins (low risk / high gain), Strategic Bets (high risk / high gain),
 * Defensive (low risk / low gain), Avoid (high risk / low gain).
 */
export function GainRiskChart({ decisions, height = 220 }: Props) {
  const { locale } = useI18n();
  const ar = locale === "ar";

  const points = useMemo(() => {
    return decisions
      .map((d) => ({
        d,
        x: Math.max(0, Math.min(100, d.riskScore ?? 0)),
        y: d.expectedImpact.monthlySavingsSAR + d.expectedImpact.cashFreedSAR * 0.3,
      }))
      .filter((p) => p.y > 0);
  }, [decisions]);

  const maxY = Math.max(1, ...points.map((p) => p.y));
  const midX = 50;
  const midY = maxY / 2;

  if (points.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card/40 p-8 text-center text-xs text-muted-foreground">
        {ar ? "لا توجد قرارات قابلة للتمثيل بعد." : "No decisions yet to plot."}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
      <header className="flex items-center justify-between mb-3">
        <h3 className="font-display text-sm font-semibold">
          {ar ? "الربح مقابل الخطر" : "Gain vs Risk"}
        </h3>
        <span className="text-[10px] text-muted-foreground">
          {ar ? `${points.length} قرار` : `${points.length} decisions`}
        </span>
      </header>
      <div className="relative" style={{ height }}>
        <svg viewBox={`0 0 100 100`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
          {/* quadrant divider lines */}
          <line x1="50" y1="0" x2="50" y2="100" stroke="currentColor" strokeWidth="0.3" className="text-border" />
          <line x1="0" y1="50" x2="100" y2="50" stroke="currentColor" strokeWidth="0.3" className="text-border" />
          {points.map((p, i) => {
            const cx = p.x;
            const cy = 100 - (p.y / maxY) * 95 - 2.5;
            const tone =
              p.x <= midX && p.y >= midY ? "fill-[oklch(0.6_0.18_155)]"
              : p.x > midX && p.y >= midY ? "fill-primary"
              : p.x <= midX ? "fill-muted-foreground"
              : "fill-destructive";
            return (
              <g key={i}>
                <circle cx={cx} cy={cy} r="2.2" className={`${tone} opacity-80`}>
                  <title>{`${p.d.title}\n${ar ? "خطر" : "Risk"} ${p.x}% · ${Math.round(p.y).toLocaleString()} SAR`}</title>
                </circle>
              </g>
            );
          })}
        </svg>
        {/* quadrant labels */}
        <div className="absolute inset-0 pointer-events-none text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
          <div className="absolute top-1 start-1">{ar ? "مكاسب سريعة" : "Quick wins"}</div>
          <div className="absolute top-1 end-1 text-end">{ar ? "رهانات استراتيجية" : "Strategic bets"}</div>
          <div className="absolute bottom-1 start-1">{ar ? "دفاعي" : "Defensive"}</div>
          <div className="absolute bottom-1 end-1 text-end">{ar ? "تجنّب" : "Avoid"}</div>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground">
        <span>{ar ? "خطر منخفض" : "Low risk"}</span>
        <span>{ar ? "خطر عالٍ" : "High risk"}</span>
      </div>
    </div>
  );
}
