/**
 * Phase 8 · Wave 8.B — Data Health Panel.
 *
 * Top-of-dashboard panel showing a single Data Health Score, a band, and a
 * ranked list of one-click fixes. Mounted above ReadinessBanner whenever
 * score < 80 so users always see the path back to "green".
 */
import { Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowRight, AlertTriangle, AlertCircle, Info } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { useDashFilters } from "@/lib/dashboard-context";
import { supabase } from "@/integrations/supabase/client";
import { useProfitTrust } from "@/lib/use-profit-trust";
import { computeDataHealth, type DataFix } from "@/lib/data-health";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

const SEV_ICON = {
  critical: AlertCircle,
  warning: AlertTriangle,
  info: Info,
} as const;

const SEV_TONE = {
  critical: "text-destructive border-destructive/40 bg-destructive/5",
  warning: "text-amber-700 dark:text-amber-300 border-amber-500/40 bg-amber-500/5",
  info: "text-muted-foreground border-border bg-muted/30",
} as const;

export function DataHealthPanel() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { user } = useAuth();
  const { activeSessionId, sessionEpoch } = useDashFilters();
  const trust = useProfitTrust();

  const { data: datasets = [] } = useQuery({
    queryKey: ["data-health-datasets", user?.id, activeSessionId, sessionEpoch],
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

  const report = useMemo(
    () => computeDataHealth(datasets, trust.completeness, trust),
    [datasets, trust],
  );

  if (report.score >= 80 && report.fixes.length === 0) return null;

  const bandTone =
    report.band === "green"
      ? "border-[oklch(0.6_0.18_155)]/40 bg-[oklch(0.6_0.18_155)]/5"
      : report.band === "yellow"
        ? "border-amber-500/40 bg-amber-500/5"
        : "border-destructive/40 bg-destructive/5";

  const bandLabel =
    report.band === "green" ? (ar ? "صحي" : "Healthy")
      : report.band === "yellow" ? (ar ? "جزئي" : "Partial")
        : (ar ? "حرج" : "Critical");

  return (
    <section data-bi="data-health-panel" className={`rounded-xl border ${bandTone} p-4 space-y-3`}>
      <header className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="h-4 w-4" />
          <div>
            <h3 className="font-semibold text-sm leading-tight">
              {ar ? "صحة البيانات" : "Data Health"}
            </h3>
            <p className="text-[11px] text-muted-foreground">
              {ar ? "كل خطوة ترفع جودة القرار" : "Each fix raises decision quality"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-right">
            <div className="font-display text-2xl font-bold tabular-nums leading-none">
              {report.score}
              <span className="text-xs font-medium text-muted-foreground ms-1">/100</span>
            </div>
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">
              {bandLabel}
            </div>
          </div>
        </div>
      </header>

      {report.fixes.length > 0 && (
        <ul className="space-y-1.5">
          {report.fixes.slice(0, 5).map((fix) => (
            <FixRow key={fix.kind} fix={fix} ar={ar} />
          ))}
        </ul>
      )}
    </section>
  );
}

function FixRow({ fix, ar }: { fix: DataFix; ar: boolean }) {
  const Icon = SEV_ICON[fix.severity];
  return (
    <li className={`flex items-center gap-2 rounded-lg border ${SEV_TONE[fix.severity]} px-2.5 py-1.5`}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="text-[12px] font-semibold leading-tight truncate">
          {ar ? fix.title_ar : fix.title_en}
        </div>
        <div className="text-[10px] opacity-80">
          {ar ? `+${fix.scoreLift} نقاط جودة` : `+${fix.scoreLift} health pts`}
        </div>
      </div>
      <Link
        to={fix.href}
        className="shrink-0 inline-flex items-center gap-1 rounded-md border border-current/30 px-2 py-0.5 text-[11px] font-semibold hover:bg-background/40"
      >
        {ar ? fix.action_ar : fix.action_en}
        <ArrowRight className="h-3 w-3" />
      </Link>
    </li>
  );
}
