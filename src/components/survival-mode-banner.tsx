/**
 * Phase 7 · Wave B (Hardening) — Survival Mode banner.
 *
 * Renders only when survival is active. Sits above all other panels so the
 * user sees the existential signal before any tactical recommendation.
 */
import { Flame, ArrowRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { useSurvivalSignal } from "@/lib/use-survival-signal";

export function SurvivalModeBanner() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const s = useSurvivalSignal();
  if (!s.active) return null;

  return (
    <section className="rounded-xl border-2 border-destructive bg-destructive/10 p-4 flex items-start gap-3 text-sm shadow-card">
      <Flame className="h-5 w-5 mt-0.5 shrink-0 text-destructive animate-pulse" />
      <div className="min-w-0 flex-1">
        <div className="font-display text-base font-bold text-destructive leading-tight">
          {ar ? s.label_ar : s.label_en}
          <span className="ms-2 text-[10px] uppercase tracking-wider opacity-80">
            {ar ? "حالة طارئة" : "Critical state"}
          </span>
        </div>
        <div className="text-[12px] text-foreground/90 mt-1">{ar ? s.detail_ar : s.detail_en}</div>
        <div className="text-[10px] text-muted-foreground mt-1.5">
          {ar
            ? `النظام يعرض فقط ${s.maxHypotheses} فرضية حرجة وتجارب ≤ ${s.maxPilotDays} أيام.`
            : `System restricted to ${s.maxHypotheses} critical hypotheses · pilots ≤ ${s.maxPilotDays} days.`}
        </div>
      </div>
      <Link
        to="/ingest"
        className="shrink-0 inline-flex items-center gap-1 rounded-md bg-destructive px-2.5 py-1 text-[11px] font-semibold text-destructive-foreground hover:bg-destructive/90"
      >
        {ar ? "ابدأ الإنقاذ" : "Start triage"}
        <ArrowRight className="h-3 w-3" />
      </Link>
    </section>
  );
}
