/**
 * Phase 9 · Wave 9.B — Unlock Mission Cards.
 *
 * Renders locked analytics as mission-framed progress cards (satisfied /
 * required) with an unlock CTA. Replaces dead "غير مفعّل" text.
 */
import { Lock, Unlock, ArrowRight, CheckCircle2 } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { useDashFilters } from "@/lib/dashboard-context";
import { supabase } from "@/integrations/supabase/client";
import { evaluateCompleteness, reqLabel } from "@/lib/data-completeness";
import {
  evaluateLockedAnalytics,
  type LockedAnalyticStatus,
} from "@/lib/locked-analytics";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

export function UnlockMissionsPanel() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { user } = useAuth();
  const { activeSessionId, sessionEpoch } = useDashFilters();

  const { data: datasets = [] } = useQuery({
    queryKey: ["unlock-missions-datasets", user?.id, activeSessionId, sessionEpoch],
    enabled: !!user,
    queryFn: async (): Promise<DatasetRecord[]> => {
      let q = supabase
        .from("datasets")
        .select("id,name,summary")
        .is("deleted_at", null);
      if (activeSessionId) q = q.eq("analysis_session_id", activeSessionId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });

  const statuses = useMemo(() => {
    const completeness = evaluateCompleteness(datasets);
    return evaluateLockedAnalytics(completeness.present);
  }, [datasets]);

  const locked = statuses.filter((s) => !s.unlocked);
  if (locked.length === 0) return null;

  return (
    <section
      data-bi="unlock-missions"
      className="rounded-xl border border-border bg-card/40 p-4 space-y-3"
    >
      <header className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-sm leading-tight flex items-center gap-1.5">
            <Lock className="h-4 w-4" />
            {ar ? "تحليلات مقفلة — افتح بمهمة بيانات" : "Locked analytics — unlock with a data mission"}
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {ar
              ? "ارفع الملفات المطلوبة لتفعيل تحليلات أعمق"
              : "Upload the required files to activate deeper analytics"}
          </p>
        </div>
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
          {locked.length}/{statuses.length}
        </span>
      </header>
      <ul className="space-y-2">
        {locked.map((s) => (
          <UnlockMissionCard key={s.analytic.id} status={s} ar={ar} />
        ))}
      </ul>
    </section>
  );
}

function UnlockMissionCard({
  status, ar,
}: { status: LockedAnalyticStatus; ar: boolean }) {
  const pct = Math.round(status.progress * 100);
  return (
    <li className="rounded-lg border border-border bg-background/60 p-3 space-y-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold leading-tight">
            {ar ? status.analytic.name_ar : status.analytic.name_en}
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {ar ? status.analytic.description_ar : status.analytic.description_en}
          </p>
        </div>
        <Link
          to={status.analytic.unlockHref}
          className="shrink-0 inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/20"
        >
          {ar ? "افتح" : "Unlock"}
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
          <div
            className="h-full bg-primary transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-[10px] font-semibold tabular-nums text-muted-foreground">
          {pct}%
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {status.satisfied.map((r) => (
          <span
            key={r}
            className="inline-flex items-center gap-1 rounded-md bg-[oklch(0.6_0.18_155)]/15 text-[oklch(0.45_0.18_155)] dark:text-[oklch(0.7_0.18_155)] border border-[oklch(0.6_0.18_155)]/30 px-1.5 py-0.5 text-[10px]"
          >
            <CheckCircle2 className="h-2.5 w-2.5" />
            {reqLabel(r, ar ? "ar" : "en")}
          </span>
        ))}
        {status.missing.map((r) => (
          <span
            key={r}
            className="inline-flex items-center gap-1 rounded-md bg-muted text-muted-foreground border border-border px-1.5 py-0.5 text-[10px]"
          >
            <Lock className="h-2.5 w-2.5" />
            {reqLabel(r, ar ? "ar" : "en")}
          </span>
        ))}
      </div>
      <p className="text-[10px] text-muted-foreground flex items-center gap-1">
        <Unlock className="h-2.5 w-2.5" />
        {ar ? status.analytic.impactWhenUnlocked_ar : status.analytic.impactWhenUnlocked_en}
      </p>
      <div className="flex items-start gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/5 p-1.5">
        <span
          className={`shrink-0 inline-flex items-center rounded px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
            status.analytic.urgencyTier === "high"
              ? "bg-destructive/15 text-destructive"
              : status.analytic.urgencyTier === "medium"
                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                : "bg-muted text-muted-foreground"
          }`}
        >
          {status.analytic.urgencyTier === "high"
            ? (ar ? "عاجل" : "Urgent")
            : status.analytic.urgencyTier === "medium"
              ? (ar ? "مهم" : "Important")
              : (ar ? "خفيف" : "Minor")}
        </span>
        <p className="text-[10px] text-amber-700 dark:text-amber-300 leading-snug">
          {ar ? status.analytic.estimatedWeeklyLoss_ar : status.analytic.estimatedWeeklyLoss_en}
        </p>
      </div>
    </li>
  );
}
