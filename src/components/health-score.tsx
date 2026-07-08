import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { useDashFilters } from "@/lib/dashboard-context";
import { aggregate, type DatasetRecord } from "@/lib/dataset-aggregator";
import { computeHealthScore, type HealthBand } from "@/lib/intelligence";

const BAND_META: Record<HealthBand, { en: string; ar: string; color: string; ring: string }> = {
  excellent: { en: "Excellent", ar: "ممتاز",  color: "oklch(0.6 0.18 155)", ring: "ring-[oklch(0.6_0.18_155)]/40" },
  good:      { en: "Good",      ar: "جيد",    color: "oklch(0.65 0.16 145)", ring: "ring-[oklch(0.65_0.16_145)]/40" },
  fair:      { en: "Fair",      ar: "مقبول",  color: "oklch(0.7 0.15 90)",   ring: "ring-warning/40" },
  weak:      { en: "Weak",      ar: "ضعيف",   color: "oklch(0.65 0.18 50)",  ring: "ring-warning/40" },
  critical:  { en: "Critical",  ar: "حرج",    color: "oklch(0.55 0.2 25)",   ring: "ring-destructive/50" },
};

export function HealthScore() {
  const { locale } = useI18n();
  const { user } = useAuth();
  const { fromDate, branchId, activeSessionId, sessionEpoch } = useDashFilters();

  const { data: datasets = [] } = useQuery({
    queryKey: ["datasets-full", user?.id, activeSessionId, sessionEpoch],
    enabled: !!user,
    gcTime: 0,
    staleTime: 0,
    queryFn: async (): Promise<DatasetRecord[]> => {
      let q = supabase
        .from("datasets")
        .select("id,name,created_at,summary,parsed_data,source_priority,source_system")
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (activeSessionId) q = q.eq("analysis_session_id", activeSessionId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });

  const result = useMemo(() => {
    const kpis = aggregate(datasets, { from: fromDate, branchId });
    return computeHealthScore(kpis);
  }, [datasets, fromDate, branchId]);

  if (result.presentCount === 0) return null;

  const meta = BAND_META[result.band];
  const circ = 2 * Math.PI * 44;
  const offset = circ * (1 - result.score / 100);

  return (
    <section className={`rounded-xl border border-border/70 bg-card p-5 shadow-card ring-1 ${meta.ring}`}>
      <header className="flex items-center justify-between mb-3">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight inline-flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" />
            {locale === "ar" ? "مؤشر الصحة التشغيلية" : "Restaurant Health Score"}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {locale === "ar"
              ? `مؤشر موحّد ٠–١٠٠ مبني على ${result.presentCount} من ${result.totalCount} إشارات`
              : `Unified 0–100 KPI based on ${result.presentCount} of ${result.totalCount} signals`}
          </p>
        </div>
      </header>

      <div className="grid gap-5 sm:grid-cols-[auto_1fr] items-center">
        <div className="relative w-28 h-28 mx-auto">
          <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
            <circle cx="50" cy="50" r="44" fill="none" stroke="hsl(var(--secondary))" strokeWidth="9" />
            <circle
              cx="50" cy="50" r="44" fill="none"
              stroke={meta.color} strokeWidth="9" strokeLinecap="round"
              strokeDasharray={circ} strokeDashoffset={offset}
              style={{ transition: "stroke-dashoffset 600ms ease" }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-display text-3xl font-bold tabular-nums leading-none" style={{ color: meta.color }}>
              {result.score}
            </span>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground mt-1">
              {locale === "ar" ? meta.ar : meta.en}
            </span>
          </div>
        </div>

        <ul className="space-y-2">
          {result.signals.map((s) => {
            const label = locale === "ar" ? s.label.ar : s.label.en;
            const pct = s.present ? s.score : 0;
            return (
              <li key={s.key} className={`text-xs ${s.present ? "" : "opacity-50"}`}>
                <div className="flex items-center justify-between mb-1">
                  <span className="font-medium">{label}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {s.detail} · {locale === "ar" ? `وزن ${s.weight}` : `w${s.weight}`}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${pct}%`, background: s.present ? meta.color : "hsl(var(--muted-foreground))" }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
