/**
 * Phase 9 · Wave 9.C — Decision Adoption Rate card.
 *
 * Visualizes the Proposed → Accepted → Executed → Impact funnel using the
 * user's existing `decisions` rows. Adds a dismissal-reason breakdown so
 * adoption friction surfaces without a schema change.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Target } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import {
  computeAdoptionFunnel, getDismissBreakdown,
  DISMISS_REASON_LABELS, type DismissReason,
} from "@/lib/adoption-metrics";

export function AdoptionRateCard() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { user } = useAuth();

  const { data: rows = [] } = useQuery({
    queryKey: ["adoption-decisions", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("decisions")
        .select("status,execution_status,actual_savings_sar,applied_at")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as Array<{
        status: string | null; execution_status: string | null;
        actual_savings_sar: number | null; applied_at: string | null;
      }>;
    },
  });

  const funnel = useMemo(() => computeAdoptionFunnel(rows), [rows]);
  const dismiss = useMemo(() => getDismissBreakdown(30), [rows.length]);

  const steps: Array<{ label_en: string; label_ar: string; count: number; pct: number }> = [
    { label_en: "Proposed",  label_ar: "مقترح",      count: funnel.proposed, pct: 100 },
    { label_en: "Accepted",  label_ar: "مقبول",     count: funnel.accepted, pct: funnel.acceptedPct },
    { label_en: "Executed",  label_ar: "منفّذ",     count: funnel.executed, pct: funnel.executedPct },
    { label_en: "Impact",    label_ar: "أثر مُحقَّق", count: funnel.realized, pct: funnel.realizedPct },
  ];

  return (
    <section
      data-bi="adoption-rate"
      className="rounded-xl border border-border bg-card/40 p-3 space-y-2"
    >
      <header className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
          <Target className="h-3 w-3" />
          {ar ? "قمع التبني" : "Adoption Funnel"}
        </h3>
        {dismiss.total > 0 && (
          <span className="text-[10px] text-muted-foreground">
            {ar ? `${dismiss.total} تجاهل (30 يوم)` : `${dismiss.total} dismissals (30d)`}
          </span>
        )}
      </header>
      <div className="grid grid-cols-4 gap-2">
        {steps.map((s) => (
          <div key={s.label_en} className="rounded-md border border-border bg-background/50 p-2">
            <div className="text-[9px] uppercase tracking-wider text-muted-foreground">
              {ar ? s.label_ar : s.label_en}
            </div>
            <div className="font-display text-lg font-bold tabular-nums leading-none mt-0.5">
              {s.count}
            </div>
            <div className="mt-1 h-1 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-primary/70 transition-all"
                style={{ width: `${s.pct}%` }}
              />
            </div>
            <div className="text-[9px] text-muted-foreground tabular-nums mt-0.5">
              {s.pct}%
            </div>
          </div>
        ))}
      </div>
      {dismiss.total > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-border">
          {(Object.keys(dismiss.byReason) as DismissReason[])
            .filter((k) => dismiss.byReason[k] > 0)
            .map((k) => (
              <span
                key={k}
                className="inline-flex items-center gap-1 rounded border border-border bg-muted/40 px-1.5 py-0.5 text-[10px]"
              >
                {ar ? DISMISS_REASON_LABELS[k].ar : DISMISS_REASON_LABELS[k].en}
                <b className="tabular-nums">{dismiss.byReason[k]}</b>
              </span>
            ))}
        </div>
      )}
    </section>
  );
}
