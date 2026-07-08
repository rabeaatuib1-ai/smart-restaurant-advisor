/**
 * Phase 8 · Wave 8.C — DataHealth Chip.
 *
 * Inline pill rendered inside decision/action surfaces. Shows the current
 * Data Health band and (when health < 80) the count of blocking fixes for
 * this decision family. Clicking scrolls to the DataHealthPanel.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { useDashFilters } from "@/lib/dashboard-context";
import { supabase } from "@/integrations/supabase/client";
import { useProfitTrust } from "@/lib/use-profit-trust";
import { computeDataHealth, healthImpactOnDecision } from "@/lib/data-health";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

export function DataHealthChip({
  decisionKind,
  className = "",
}: {
  decisionKind?: "pricing" | "cost" | "waste" | "menu" | "generic";
  className?: string;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { user } = useAuth();
  const { activeSessionId, sessionEpoch } = useDashFilters();
  const trust = useProfitTrust();

  const { data: datasets = [] } = useQuery({
    queryKey: ["data-health-chip-ds", user?.id, activeSessionId, sessionEpoch],
    enabled: !!user,
    queryFn: async (): Promise<DatasetRecord[]> => {
      let q = supabase.from("datasets").select("id,name,summary").is("deleted_at", null);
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
  const impact = useMemo(
    () => healthImpactOnDecision(report, decisionKind ?? "generic"),
    [report, decisionKind],
  );

  const tone =
    report.band === "green"
      ? "border-[oklch(0.6_0.18_155)]/40 text-[oklch(0.45_0.18_155)] bg-[oklch(0.6_0.18_155)]/10"
      : report.band === "yellow"
        ? "border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10"
        : "border-destructive/40 text-destructive bg-destructive/10";

  return (
    <button
      type="button"
      onClick={() => {
        const el = document.querySelector("[data-bi=\"data-health-panel\"]");
        el?.scrollIntoView({ behavior: "smooth", block: "start" });
      }}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${tone} ${className}`}
      title={ar ? `صحة البيانات ${report.score}/100` : `Data Health ${report.score}/100`}
    >
      <Activity className="h-3 w-3" />
      <span>{ar ? "صحة البيانات" : "Data Health"} {report.score}</span>
      {impact.blockingFixes.length > 0 && (
        <span className="inline-flex items-center gap-0.5 rounded bg-background/40 px-1 py-px">
          <AlertTriangle className="h-2.5 w-2.5" />
          {impact.blockingFixes.length} {ar ? "إصلاح" : "fix"}
        </span>
      )}
    </button>
  );
}
