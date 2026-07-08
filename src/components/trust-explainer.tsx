/**
 * Phase 9 · Wave 9.C — "Why this decision?" Trust Explainer.
 *
 * Breaks `DecisionTrust.score` into its three weighted contributors
 * (Data Health 30 / Confidence 40 / Stability 30) so the user can see
 * what drives the verdict and what would change it.
 */
import { useState } from "react";
import { ChevronDown, ChevronUp, Info, ShieldCheck, Activity, Database } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { AlertConfidence } from "@/lib/alert-confidence";
import type { DataHealthReport } from "@/lib/data-health";
import type { StabilityScore } from "@/lib/financial-stability";
import type { DecisionTrust } from "@/lib/decision-trust";

interface Props {
  trust: DecisionTrust;
  health: Pick<DataHealthReport, "score" | "band">;
  confidence: AlertConfidence;
  stability: Pick<StabilityScore, "score" | "tier" | "reason_en" | "reason_ar">;
  trendDirection?: "improving" | "stable" | "worsening" | "unknown";
  modelTier?: "high" | "medium" | "low";
}

const VERDICT_TONE = {
  trusted: "text-[oklch(0.45_0.18_155)] dark:text-[oklch(0.7_0.18_155)]",
  directional: "text-amber-700 dark:text-amber-300",
  blocked: "text-destructive",
} as const;

export function TrustExplainer({
  trust, health, confidence, stability, trendDirection, modelTier,
}: Props) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [open, setOpen] = useState(false);

  const rows: Array<{ icon: typeof Database; label_en: string; label_ar: string; value: number; weight: number; driver_en: string; driver_ar: string }> = [
    {
      icon: Database,
      label_en: "Data Health", label_ar: "صحة البيانات",
      value: health.score, weight: 30,
      driver_en: `Band: ${health.band}`,
      driver_ar: `الفئة: ${health.band}`,
    },
    {
      icon: ShieldCheck,
      label_en: "Confidence", label_ar: "الثقة",
      value: confidence.score, weight: 40,
      driver_en: `Completeness ${confidence.completeness}/100 · model ${modelTier ?? confidence.tier}`,
      driver_ar: `اكتمال ${confidence.completeness}/100 · نموذج ${modelTier ?? confidence.tier}`,
    },
    {
      icon: Activity,
      label_en: "Stability", label_ar: "الاستقرار",
      value: stability.score, weight: 30,
      driver_en: `${stability.tier}${trendDirection && trendDirection !== "unknown" ? ` · trend: ${trendDirection}` : ""}`,
      driver_ar: `${stability.tier}${trendDirection && trendDirection !== "unknown" ? ` · الاتجاه: ${trendDirection}` : ""}`,
    },
  ];

  return (
    <div className="rounded-md border border-border bg-background/60 p-2 text-[11px]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 text-start"
      >
        <span className="inline-flex items-center gap-1.5 font-semibold">
          <Info className="h-3 w-3" />
          {ar ? "لماذا هذا القرار؟" : "Why this decision?"}
          <span className={`ms-1 tabular-nums ${VERDICT_TONE[trust.verdict]}`}>
            {trust.score}/100 · {trust.verdict}
          </span>
        </span>
        {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          {rows.map((r) => {
            const pct = Math.max(0, Math.min(100, r.value));
            return (
              <div key={r.label_en} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <r.icon className="h-3 w-3 opacity-70" />
                    <span className="font-medium">{ar ? r.label_ar : r.label_en}</span>
                    <span className="text-[9px] uppercase tracking-wider text-muted-foreground">
                      ×{r.weight}%
                    </span>
                  </span>
                  <span className="tabular-nums font-semibold">{pct}/100</span>
                </div>
                <div className="h-1 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-primary/70 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {ar ? r.driver_ar : r.driver_en}
                </div>
              </div>
            );
          })}
          <div className="pt-1 text-[10px] text-muted-foreground border-t border-border">
            {ar ? trust.reason_ar : trust.reason_en}
            {" · "}
            {ar ? stability.reason_ar : stability.reason_en}
          </div>
        </div>
      )}
    </div>
  );
}
