/**
 * Phase 8 · Wave 8.B — MetricCell.
 *
 * Standard value + confidence dot + source badge cell. Use anywhere a raw
 * KPI was previously shown without provenance.
 */
import { useI18n } from "@/lib/i18n";
import { ModelRiskBadge } from "@/components/model-risk-badge";
import { confidenceBand, type MetricValue } from "@/lib/metric-provenance";

export function MetricCell({
  label, metric, size = "md",
}: {
  label: string;
  metric: MetricValue<number | string>;
  size?: "sm" | "md" | "lg";
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const band = confidenceBand(metric.confidence);
  const dot = band === "high"
    ? "bg-[oklch(0.6_0.18_155)]"
    : band === "medium"
      ? "bg-amber-500"
      : "bg-destructive";

  const valueClass = size === "lg" ? "text-2xl" : size === "sm" ? "text-base" : "text-xl";
  const display = metric.value == null
    ? (ar ? "—" : "—")
    : typeof metric.value === "number"
      ? metric.value.toLocaleString(ar ? "ar-SA" : "en-US")
      : metric.value;

  const formula = ar ? metric.formula_ar : metric.formula_en;

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
        <span className={`inline-block h-1.5 w-1.5 rounded-full ${dot}`}
              title={`${ar ? "ثقة" : "Confidence"}: ${Math.round(metric.confidence)}%`} />
        <span>{label}</span>
      </div>
      <div className={`font-display font-bold tabular-nums leading-tight ${valueClass}`}>
        {display}{metric.unit ? <span className="text-sm font-medium text-muted-foreground ms-1">{metric.unit}</span> : null}
      </div>
      <div className="flex items-center gap-1.5 flex-wrap">
        <ModelRiskBadge source={metric.source} size="xs" />
        {formula && (
          <span className="text-[10px] text-muted-foreground italic" title={formula}>
            {formula}
          </span>
        )}
      </div>
    </div>
  );
}
