import { TrendingUp, TrendingDown, Minus, MinusCircle } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { buildCategoryAccuracy, CATEGORY_LABEL } from "@/lib/category-accuracy";
import type { CalibrationFactor } from "@/lib/adaptive-projections";
import type { DecisionType } from "@/lib/decision-engine";

interface Props {
  factors: Map<DecisionType, CalibrationFactor>;
}

export function CategoryAccuracyGrid({ factors }: Props) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const rows = buildCategoryAccuracy(factors);
  const hasAny = rows.some((r) => r.sampleCount > 0);
  if (!hasAny) return null;

  return (
    <div className="mt-4 pt-4 border-t border-border/60">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">
        {ar ? "دقة الذكاء حسب الفئة" : "Accuracy by category"}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {rows.map((r) => {
          const has = r.sampleCount > 0;
          const Icon =
            r.trend === "up" ? TrendingUp :
            r.trend === "down" ? TrendingDown :
            r.trend === "stable" ? Minus :
            MinusCircle;
          const tone =
            !has ? "text-muted-foreground border-dashed"
            : r.band === "high" ? "text-[oklch(0.45_0.18_155)] border-[oklch(0.6_0.18_155)]/30"
            : r.band === "medium" ? "text-[oklch(0.45_0.14_70)] border-warning/30"
            : "text-destructive border-destructive/30";
          return (
            <div key={r.type} className={`rounded-lg border bg-card/60 px-2.5 py-2 ${tone}`}>
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider">
                <span className="truncate">{ar ? CATEGORY_LABEL[r.type].ar : CATEGORY_LABEL[r.type].en}</span>
                <Icon className="h-3 w-3 shrink-0" />
              </div>
              <div className="flex items-end justify-between mt-1">
                <span className="font-display text-lg font-bold tabular-nums">
                  {has ? `${r.avgAccuracyPct}%` : "—"}
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {has ? (ar ? `${r.sampleCount} قرار` : `${r.sampleCount} apps`) : (ar ? "لا بيانات" : "n/a")}
                </span>
              </div>
              {has && r.factor !== 1 && (
                <div className="text-[10px] text-muted-foreground mt-0.5">
                  {ar ? "معامل المعايرة" : "Calibration"} ×{r.factor}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
