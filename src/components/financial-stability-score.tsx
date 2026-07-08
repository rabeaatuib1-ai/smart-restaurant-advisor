/**
 * Phase 9 · Wave 9.A (Hardening) — Financial Stability Score card.
 *
 * Single composite indicator (0–100) mounted at the top of the dashboard.
 * Pulls from the same survival signal so the entire UI gates on one
 * snapshot.
 */
import { Activity, TrendingDown, TrendingUp, Minus } from "lucide-react";
import { useMemo } from "react";
import { useI18n } from "@/lib/i18n";
import { useSurvivalSignal } from "@/lib/use-survival-signal";
import { computeStability } from "@/lib/financial-stability";
import { analyzeTrend, recordPoint } from "@/lib/temporal-intelligence";

const TIER_TONE = {
  stable:   "border-[oklch(0.6_0.18_155)]/40 bg-[oklch(0.6_0.18_155)]/5 text-[oklch(0.45_0.18_155)] dark:text-[oklch(0.7_0.18_155)]",
  at_risk:  "border-amber-500/40 bg-amber-500/5 text-amber-700 dark:text-amber-300",
  critical: "border-destructive/40 bg-destructive/10 text-destructive",
} as const;

const KEY = "lovable.stability_score";

export function FinancialStabilityScore() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const signal = useSurvivalSignal();

  const { score, tier, parts, label_en, label_ar, reason_en, reason_ar } = useMemo(() => {
    const res = computeStability({
      foodCostRatio: signal.foodCostRatio,
      purchaseEfficiencyRatio: signal.revenue > 0 ? signal.cogs / signal.revenue : undefined,
    });
    recordPoint(KEY, res.score);
    return res;
  }, [signal.foodCostRatio, signal.revenue, signal.cogs]);

  const trend = analyzeTrend(KEY, { higherIsWorse: false });
  // Weekly Δ — compare latest score with the snapshot closest to 7 days ago.
  const weeklyDelta = useMemo(() => {
    const points = trend.points;
    if (points.length < 2) return 0;
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const past = [...points].reverse().find((p) => p.t <= cutoff) ?? points[0];
    return points[points.length - 1].v - past.v;
  }, [trend.points]);
  const TrendIcon = trend.direction === "improving" ? TrendingUp
    : trend.direction === "worsening" ? TrendingDown
    : Minus;

  if (signal.revenue <= 0) return null;

  return (
    <section
      data-bi="stability-score"
      className={`rounded-xl border ${TIER_TONE[tier]} p-4 flex items-center justify-between gap-4 flex-wrap`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <Activity className="h-5 w-5 shrink-0" />
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-wider opacity-80">
            {ar ? "مؤشر الاستقرار المالي" : "Financial Stability Score"}
          </div>
          <div className="font-display text-2xl font-bold tabular-nums leading-none mt-0.5">
            {score}
            <span className="text-xs font-medium opacity-70 ms-1">/100</span>
            <span className="ms-2 text-[11px] font-semibold uppercase tracking-wider">
              {ar ? label_ar : label_en}
            </span>
          </div>
          <p className="text-[11px] opacity-90 mt-1">{ar ? reason_ar : reason_en}</p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <div className="text-right">
          <div className="text-[10px] uppercase tracking-wider opacity-70">
            {ar ? "الاتجاه" : "Trend"}
          </div>
          <div className="text-[12px] font-semibold inline-flex items-center gap-1">
            <TrendIcon className="h-3.5 w-3.5" />
            {weeklyDelta !== 0 && (
              <span className={`text-[10px] tabular-nums ${weeklyDelta > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>
                {weeklyDelta > 0 ? "+" : ""}{Math.round(weeklyDelta)}
                <span className="opacity-70 ms-0.5">{ar ? "/أسبوع" : "/wk"}</span>
              </span>
            )}
            {trend.direction === "unknown"
              ? (ar ? "—" : "—")
              : trend.direction === "improving"
                ? (ar ? "تحسّن" : "Improving")
                : trend.direction === "worsening"
                  ? (ar ? "تدهور" : "Worsening")
                  : (ar ? "مستقر" : "Stable")}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px] opacity-80">
          <span>{ar ? "تكلفة" : "Cost"}: <b className="tabular-nums">{parts.foodCost}</b></span>
          <span>{ar ? "شراء" : "Purchase"}: <b className="tabular-nums">{parts.purchaseEfficiency}</b></span>
          <span>{ar ? "مخزون" : "Inv."}: <b className="tabular-nums">{parts.inventory}</b></span>
          <span>{ar ? "مبيعات" : "Sales"}: <b className="tabular-nums">{parts.salesStability}</b></span>
        </div>
      </div>
    </section>
  );
}
