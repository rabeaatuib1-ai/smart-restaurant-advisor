import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { GitCompare, TrendingDown, TrendingUp, Minus, ArrowRight, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { aggregate, type DatasetRecord } from "@/lib/dataset-aggregator";

interface BaselineSession { id: string; name: string }

/** Inline delta banner shown on the main Dashboard whenever the active
 *  session is in comparison-mode and has a baseline_session_id.
 *
 *  Computes a small set of headline KPI deltas (Revenue, Net Profit,
 *  Gross Margin) using the same `aggregate` helper as the persona views,
 *  so values stay consistent with the rest of the dashboard. */
export function ComparisonBanner({
  targetSessionId,
  baselineSessionId,
  baselineName,
}: {
  targetSessionId: string;
  baselineSessionId: string;
  baselineName?: string;
}) {
  const { locale, dir } = useI18n();
  const { user } = useAuth();
  const ar = locale === "ar";
  const arrow = dir === "rtl" ? "rotate-180" : "";

  const datasetsQ = (id: string) => useQuery({
    queryKey: ["compare-banner-datasets", user?.id, id],
    enabled: !!user,
    gcTime: 0,
    staleTime: 0,
    queryFn: async (): Promise<DatasetRecord[]> => {
      const { data, error } = await supabase
        .from("datasets")
        .select("id,name,created_at,summary,parsed_data,source_priority,source_system")
        .is("deleted_at", null)
        .eq("analysis_session_id", id);
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });

  // Two queries — keyed independently so each session is cached fresh.
  const target = datasetsQ(targetSessionId);
  const baseline = datasetsQ(baselineSessionId);

  const baseSessionQ = useQuery<BaselineSession | null>({
    queryKey: ["compare-banner-session-name", user?.id, baselineSessionId],
    enabled: !!user && !baselineName,
    queryFn: async () => {
      const { data } = await supabase
        .from("analysis_sessions")
        .select("id,name")
        .eq("id", baselineSessionId)
        .maybeSingle();
      return (data as BaselineSession | null) ?? null;
    },
  });
  const baseName = baselineName ?? baseSessionQ.data?.name ?? "baseline";

  const tk = aggregate(target.data ?? [], { from: null, branchId: "all" });
  const bk = aggregate(baseline.data ?? [], { from: null, branchId: "all" });

  const metrics: { key: string; label: string; t: number; b: number; isPct?: boolean; isCurrency?: boolean }[] = [
    { key: "rev", label: ar ? "الإيرادات" : "Revenue", t: tk.revenue, b: bk.revenue, isCurrency: true },
    { key: "np",  label: ar ? "صافي الربح" : "Net Profit", t: tk.profit, b: bk.profit, isCurrency: true },
    { key: "gm",  label: ar ? "هامش إجمالي" : "Gross Margin", t: tk.grossMarginPct ?? 0, b: bk.grossMarginPct ?? 0, isPct: true },
  ];

  const fmt = (n: number, isPct?: boolean, isCurrency?: boolean) =>
    isPct ? `${n.toFixed(1)}%` :
    isCurrency ? n.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 }) :
    n.toLocaleString();

  return (
    <div className="rounded-xl border border-primary/40 bg-gradient-to-br from-primary/[0.06] to-primary/[0.02] p-4 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-primary/15 text-primary shrink-0">
            <GitCompare className="h-4 w-4" />
          </span>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Badge className="text-[10px] py-0 h-4 gap-1"><ShieldAlert className="h-2.5 w-2.5" />{ar ? "وضع المقارنة" : "Comparison Mode"}</Badge>
              <span className="text-sm font-medium">
                {ar ? `مقابل: ${baseName}` : `vs. ${baseName}`}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {ar
                ? "كل القيم أدناه تظهر الفرق مقارنة بالجلسة المرجعية."
                : "Every KPI below shows the delta against the baseline session."}
            </p>
          </div>
        </div>
        <Button asChild size="sm" className="gap-2">
          <Link to="/dashboard/compare" search={{ a: baselineSessionId, b: targetSessionId }}>
            {ar ? "عرض المقارنة الكاملة" : "View Full Comparison"}
            <ArrowRight className={`h-3.5 w-3.5 ${arrow}`} />
          </Link>
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {metrics.map((m) => {
          const delta = m.t - m.b;
          const pct = m.b === 0 ? (m.t === 0 ? 0 : 100) : (delta / Math.abs(m.b)) * 100;
          const Icon = delta > 0.0001 ? TrendingUp : delta < -0.0001 ? TrendingDown : Minus;
          // For cost-style metrics positive delta is bad; for revenue/profit positive is good.
          const good = delta > 0; // revenue/profit/margin: up is good
          const tone = Math.abs(delta) < 0.0001
            ? "text-muted-foreground"
            : good ? "text-success" : "text-destructive";
          return (
            <div key={m.key} className="rounded-lg border border-border/60 bg-card/60 p-3">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{m.label}</div>
              <div className="text-sm font-semibold tabular-nums mt-0.5">{fmt(m.t, m.isPct, m.isCurrency)}</div>
              <div className={`text-xs tabular-nums flex items-center gap-1 mt-0.5 ${tone}`}>
                <Icon className="h-3 w-3" />
                {delta >= 0 ? "+" : ""}{fmt(delta, m.isPct, m.isCurrency)}
                <span className="text-[10px] opacity-70">({delta >= 0 ? "+" : ""}{pct.toFixed(1)}%)</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
