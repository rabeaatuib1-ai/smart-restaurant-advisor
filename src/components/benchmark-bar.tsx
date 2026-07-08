import { useQuery } from "@tanstack/react-query";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import { compareToBenchmark, KPI_LABEL, type BenchmarkRow } from "@/lib/benchmarks";

const TONE: Record<string, string> = {
  top:    "bg-[oklch(0.6_0.18_155)]/15 text-[oklch(0.45_0.18_155)] border-[oklch(0.6_0.18_155)]/40",
  above:  "bg-primary/10 text-primary border-primary/30",
  below:  "bg-warning/15 text-[oklch(0.45_0.14_70)] border-warning/30",
  bottom: "bg-destructive/10 text-destructive border-destructive/30",
};

export function BenchmarkBar({ kpi, value }: { kpi: string; value: number }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { data: rows = [] } = useQuery({
    queryKey: ["industry-benchmarks"],
    staleTime: 60 * 60 * 1000,
    queryFn: async (): Promise<BenchmarkRow[]> => {
      const { data, error } = await supabase
        .from("industry_benchmarks")
        .select("segment,kpi,p25,p50,p75,unit")
        .eq("segment", "restaurant");
      if (error) throw error;
      return (data ?? []) as BenchmarkRow[];
    },
  });
  const cmp = compareToBenchmark(kpi, value, rows);
  if (!cmp) return null;
  const label = ar ? KPI_LABEL[kpi]?.ar : KPI_LABEL[kpi]?.en;
  const tone = TONE[cmp.position];
  const unit = cmp.unit === "percent" ? "%" : "";
  // Map values onto a 0..max range for the inline bar.
  const max = Math.max(cmp.p75, cmp.user) * 1.2;
  const pos = (n: number) => Math.min(100, Math.max(0, (n / max) * 100));
  return (
    <div className="rounded-lg border border-border/60 bg-card p-2.5">
      <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-muted-foreground mb-1">
        <span className="font-semibold">{label ?? kpi}</span>
        <span className={`px-1.5 py-0.5 rounded-md border font-semibold ${tone}`}>
          {ar ? "أنت" : "You"} {cmp.user.toFixed(1)}{unit} · {ar ? "وسيط" : "P50"} {cmp.p50}{unit}
        </span>
      </div>
      <div className="relative h-2 rounded-full bg-secondary overflow-hidden">
        <div className="absolute inset-y-0 bg-[oklch(0.65_0.16_145)]/30" style={{ left: `${pos(cmp.p25)}%`, width: `${pos(cmp.p75) - pos(cmp.p25)}%` }} />
        <div className="absolute top-0 bottom-0 w-px bg-foreground/60" style={{ left: `${pos(cmp.p50)}%` }} />
        <div className="absolute -top-0.5 -bottom-0.5 w-1.5 rounded-full bg-primary shadow" style={{ left: `calc(${pos(cmp.user)}% - 3px)` }} />
      </div>
    </div>
  );
}
