/**
 * Wave 11 · Phase B — System Mode banner.
 *
 * Surfaces the active mode (Survival / Stabilization / Growth) so the user
 * understands why the system is restricting or expanding actions.
 */
import { Flame, Activity, TrendingUp } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { deriveSystemMode, type SystemMode } from "@/lib/system-mode";
import type { CashFlowBrain } from "@/lib/financial-nervous-system";
import type { StabilityScore } from "@/lib/financial-stability";

const ICON: Record<SystemMode, typeof Flame> = {
  survival: Flame,
  stabilization: Activity,
  growth: TrendingUp,
};

const STYLE: Record<SystemMode, string> = {
  survival: "border-destructive bg-destructive/10 text-destructive",
  stabilization: "border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  growth: "border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
};

export function SystemModeBanner({
  brain,
  stability,
}: {
  brain?: Pick<CashFlowBrain, "burnRateDailySar" | "survivalHorizonDays" | "acceleration"> | null;
  stability?: Pick<StabilityScore, "score" | "tier"> | null;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const v = deriveSystemMode({ brain, stability });
  const Icon = ICON[v.mode];

  return (
    <section className={`rounded-xl border-2 p-3 flex items-start gap-3 text-sm shadow-card ${STYLE[v.mode]}`}>
      <Icon className="h-5 w-5 mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="font-display text-base font-bold leading-tight">
          {ar ? v.label_ar : v.label_en}
          <span className="ms-2 text-[10px] uppercase tracking-wider opacity-80">
            {ar ? "حالة النظام" : "System state"}
          </span>
        </div>
        <div className="text-[12px] mt-1 opacity-90">{ar ? v.reason_ar : v.reason_en}</div>
        <div className="text-[10px] opacity-75 mt-1.5">
          {ar
            ? `تجارب متزامنة ≤ ${v.maxConcurrentPilots} · ${v.allowExpansion ? "التوسع مسموح" : v.blockNonCritical ? "حجب الإجراءات غير الحرجة" : "تحسين منضبط"}`
            : `Concurrent pilots ≤ ${v.maxConcurrentPilots} · ${v.allowExpansion ? "expansion enabled" : v.blockNonCritical ? "non-critical blocked" : "controlled optimization"}`}
        </div>
      </div>
    </section>
  );
}
