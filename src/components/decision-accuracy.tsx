import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { TrendingUp, TrendingDown, Minus, Brain } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { useDashFilters } from "@/lib/dashboard-context";
import { supabase } from "@/integrations/supabase/client";
import { refreshDecisionAccuracy } from "@/lib/decision-feedback.functions";
import { useVendorIntelligence } from "@/lib/use-vendor-intelligence";
import { CategoryAccuracyGrid } from "@/components/category-accuracy-grid";

interface DecisionRow {
  id: string;
  title: string;
  vendor: string | null;
  projected_savings_sar: number | null;
  actual_savings_sar: number | null;
  accuracy_pct: number | null;
  applied_at: string | null;
}

export function DecisionAccuracy() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { user } = useAuth();
  const { activeSessionId, sessionEpoch } = useDashFilters();
  const qc = useQueryClient();
  const refresh = useServerFn(refreshDecisionAccuracy);
  const { calibration } = useVendorIntelligence();

  useEffect(() => {
    if (!user) return;
    refresh({ data: { sessionId: activeSessionId ?? null } })
      .then((r) => { if (r?.updated && r.updated > 0) qc.invalidateQueries({ queryKey: ["decision-accuracy"] }); })
      .catch(() => {});
  }, [user, activeSessionId, sessionEpoch, refresh, qc]);


  const { data: rows = [] } = useQuery({
    queryKey: ["decision-accuracy", user?.id, sessionEpoch],
    enabled: !!user,
    queryFn: async (): Promise<DecisionRow[]> => {
      const { data, error } = await supabase
        .from("decisions")
        .select("id,title,vendor,projected_savings_sar,actual_savings_sar,accuracy_pct,applied_at")
        .eq("user_id", user!.id)
        .eq("status", "applied")
        .order("applied_at", { ascending: false })
        .limit(10);
      if (error) throw error;
      return (data ?? []) as DecisionRow[];
    },
  });

  if (rows.length === 0) return null;

  const measured = rows.filter((r) => r.accuracy_pct != null);
  const avgAccuracy = measured.length > 0
    ? Math.round(measured.reduce((s, r) => s + (r.accuracy_pct ?? 0), 0) / measured.length)
    : null;

  return (
    <section className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
      <header className="flex items-center justify-between mb-4">
        <h3 className="font-display text-base font-semibold inline-flex items-center gap-2">
          <Brain className="h-4 w-4 text-primary" />
          {ar ? "دقة الذكاء (متوقع مقابل فعلي)" : "AI Accuracy — Projected vs Actual"}
        </h3>
        {avgAccuracy !== null && (
          <div className="text-end">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{ar ? "متوسط الدقة" : "Avg accuracy"}</div>
            <div className={`font-display text-2xl font-bold tabular-nums ${avgAccuracy >= 80 ? "text-[oklch(0.45_0.18_155)]" : avgAccuracy >= 50 ? "text-[oklch(0.45_0.14_70)]" : "text-destructive"}`}>
              {avgAccuracy}%
            </div>
          </div>
        )}
      </header>
      <ul className="space-y-2 text-xs">
        {rows.slice(0, 5).map((r) => {
          const proj = r.projected_savings_sar ?? 0;
          const act = r.actual_savings_sar;
          const delta = act != null ? act - proj : null;
          const Icon = delta == null ? Minus : delta >= 0 ? TrendingUp : TrendingDown;
          const tone = delta == null ? "text-muted-foreground" : delta >= 0 ? "text-[oklch(0.45_0.18_155)]" : "text-destructive";
          return (
            <li key={r.id} className="flex items-center justify-between gap-2 border-b border-border/40 pb-2 last:border-0">
              <div className="min-w-0">
                <div className="font-medium truncate">{r.title}</div>
                <div className="text-[10px] text-muted-foreground">
                  {ar ? "متوقع" : "Projected"}: <span className="tabular-nums">{Math.round(proj).toLocaleString()}</span>
                  {act != null && (
                    <> · {ar ? "فعلي" : "Actual"}: <span className="tabular-nums">{Math.round(act).toLocaleString()}</span></>
                  )}
                </div>
              </div>
              <div className={`inline-flex items-center gap-1 ${tone}`}>
                <Icon className="h-3.5 w-3.5" />
                <span className="tabular-nums font-semibold">
                  {r.accuracy_pct != null ? `${r.accuracy_pct}%` : ar ? "بانتظار البيانات" : "Awaiting data"}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <CategoryAccuracyGrid factors={calibration} />
    </section>
  );
}
