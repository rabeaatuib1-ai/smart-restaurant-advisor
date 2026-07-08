import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Sparkles, TrendingUp, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { computeProfitability, type CogsEstimate, type ProfitRow } from "@/lib/profitability";
import type { DatasetRecord } from "@/lib/dataset-aggregator";
import { buildTrustGateSnapshot, type FactRowDB } from "@/components/wave5-trust-layer";

export function ProfitabilityBreakdown() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const [tab, setTab] = useState<"branch" | "category" | "sku">("branch");

  const { data: datasets = [] } = useQuery({
    queryKey: ["profitability-datasets", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<DatasetRecord[]> => {
      const { data, error } = await supabase
        .from("datasets")
        .select("id, name, created_at, summary, parsed_data, source_priority, source_system")
        .eq("user_id", user!.id);
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });

  const { data: estimates = [] } = useQuery({
    queryKey: ["cogs-estimates", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<CogsEstimate[]> => {
      const { data, error } = await supabase
        .from("cogs_estimates")
        .select("scope, scope_value, cogs_ratio, method, confidence")
        .eq("user_id", user!.id);
      if (error) throw error;
      return (data ?? []) as unknown as CogsEstimate[];
    },
  });

  const { data: facts = [] } = useQuery({
    queryKey: ["profitability-trust-facts", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<FactRowDB[]> => {
      const { data, error } = await supabase
        .from("financial_facts")
        .select("id,period,kind,amount_sar,description,account_code,source_dataset_id,meta")
        .limit(5000);
      if (error) throw error;
      return (data ?? []) as unknown as FactRowDB[];
    },
  });

  const result = useMemo(
    () => computeProfitability(datasets, estimates),
    [datasets, estimates],
  );

  const { totals } = result;
  const trustGate = useMemo(() => buildTrustGateSnapshot(facts), [facts]);
  const displayTotals = useMemo(() => {
    if (!trustGate || trustGate.chosenCogsSource === "missing") return totals;
    const cost = trustGate.chosenCogsSar;
    const profit = totals.revenue - cost;
    return { ...totals, cost, profit, marginPct: totals.revenue > 0 ? (profit / totals.revenue) * 100 : 0 };
  }, [totals, trustGate]);
  const rows = tab === "branch" ? result.byBranch : tab === "category" ? result.byCategory : result.bySku;
  const isEstimated = totals.mode === "estimated" || trustGate?.chosenCogsSource === "estimated";
  const coveragePct = trustGate ? trustGate.cogsCoveragePct : Math.round(totals.actualCoverage * 100);
  const sourceLabel = isEstimated
    ? (trustGate?.chosenCogsSource === "estimated" || totals.estimatedConfidence < 0.5 ? "industry baseline 32%" : "manual / historical estimate")
    : "actual COGS";

  if (totals.revenue === 0) {
    return (
      <section className="rounded-xl border border-border bg-card/40 p-5">
        <h2 className="font-display text-lg font-semibold tracking-tight mb-1">
          {isAr ? "تحليل الربحية" : "Profitability Breakdown"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {isAr ? "لا توجد بيانات مبيعات بعد." : "No revenue data yet. Upload sales to see profitability."}
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-border bg-card/40 p-5">
      <div className="flex items-start justify-between mb-4 gap-3 flex-wrap">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight flex items-center gap-2">
            {isAr ? "تحليل الربحية" : "Profitability Breakdown"}
            {isEstimated && (
              <Badge variant="outline" className="text-[10px] gap-1 border-amber-500/40 text-amber-600 dark:text-amber-400">
                <Sparkles className="h-3 w-3" />
                {isAr ? "تقديري" : "Estimated"}
              </Badge>
            )}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isEstimated
              ? (isAr
                  ? `${coveragePct}% من الإيراد لديه COGS حقيقي. الباقي مُقدَّر من ${sourceLabel}.`
                  : `${coveragePct}% of revenue has actual COGS. Remainder uses ${sourceLabel}.`)
              : (isAr ? "ربحية حقيقية بناءً على بيانات كاملة." : "Actual profitability — full cost data.")}
          </p>
        </div>
        <div className="flex gap-4 text-right">
          <KpiBox label={isAr ? "الإيراد" : "Revenue"} value={totals.revenue} />
          <KpiBox label={isAr ? "التكلفة المختارة" : "Chosen COGS"} value={displayTotals.cost} masked={isEstimated && totals.estimatedConfidence < 0.5} />
          <KpiBox label={isAr ? "الربح" : "Profit"} value={displayTotals.profit} accent={displayTotals.profit >= 0 ? "good" : "bad"} masked={isEstimated && totals.estimatedConfidence < 0.5} />
          <KpiBox label={isAr ? "الهامش" : "Margin"} value={displayTotals.marginPct} suffix="%" masked={isEstimated && totals.estimatedConfidence < 0.5} />
        </div>
      </div>

      {trustGate && (
        <div className="mb-3 flex items-center justify-between gap-2 text-xs px-3 py-2 rounded-md border border-primary/20 bg-primary/5">
          <span className="text-muted-foreground">{isAr ? "مصدر COGS المختار" : "Chosen COGS source"}</span>
          <Badge variant="outline" className="text-[10px] capitalize border-primary/40 text-primary">
            {trustGate.chosenCogsSource} · {Math.round(trustGate.chosenCogsSar).toLocaleString()} SAR
          </Badge>
        </div>
      )}

      {isEstimated && totals.estimatedConfidence < 0.5 && (
        <div className="mb-3 flex items-center gap-2 text-xs px-3 py-2 rounded-md border border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-300">
          <AlertTriangle className="h-3.5 w-3.5" />
          {isAr
            ? "ثقة منخفضة: لا يتم عرض قرارات استراتيجية مبنية على الربحية حتى رفع COGS الحقيقي أو اعتماد نسبة يدوية."
            : "Low confidence: strategic profitability decisions are held back until actual COGS is uploaded or a manual ratio is confirmed."}
        </div>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="branch">{isAr ? "الفرع" : "Branch"}</TabsTrigger>
          <TabsTrigger value="category">{isAr ? "الفئة" : "Category"}</TabsTrigger>
          <TabsTrigger value="sku">{isAr ? "الصنف" : "SKU"}</TabsTrigger>
        </TabsList>

        <TabsContent value={tab} className="mt-4">
          <ProfitTable rows={rows.slice(0, 12)} isAr={isAr} />
        </TabsContent>
      </Tabs>
    </section>
  );
}

function KpiBox({ label, value, suffix, accent, masked }: { label: string; value: number; suffix?: string; accent?: "good" | "bad"; masked?: boolean }) {
  const color = accent === "good" ? "text-emerald-500" : accent === "bad" ? "text-rose-500" : "";
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`font-display text-lg font-bold tabular-nums leading-tight ${color} ${masked ? "blur-[3px] select-none opacity-70" : ""}`} title={masked ? "Hidden — confidence too low" : undefined}>
        {masked ? "— —" : `${value.toLocaleString(undefined, { maximumFractionDigits: 0 })}${suffix ?? ""}`}
      </div>
    </div>
  );
}

function ProfitTable({ rows, isAr }: { rows: ProfitRow[]; isAr: boolean }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground py-6 text-center">{isAr ? "لا توجد بيانات." : "No data."}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="text-[10px] uppercase tracking-wider text-muted-foreground">
          <tr className="border-b border-border">
            <th className="text-start py-2 font-medium">{isAr ? "الاسم" : "Name"}</th>
            <th className="text-end py-2 font-medium">{isAr ? "إيراد" : "Revenue"}</th>
            <th className="text-end py-2 font-medium">{isAr ? "تكلفة" : "Cost"}</th>
            <th className="text-end py-2 font-medium">{isAr ? "ربح" : "Profit"}</th>
            <th className="text-end py-2 font-medium">{isAr ? "هامش" : "Margin"}</th>
            <th className="text-end py-2 font-medium">{isAr ? "مساهمة" : "Contribution"}</th>
            <th className="text-end py-2 font-medium">{isAr ? "المصدر" : "Source"}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-border/40 last:border-0">
              <td className="py-2 font-medium truncate max-w-[180px]">{r.key}</td>
              <td className="py-2 text-end tabular-nums">{r.revenue.toLocaleString()}</td>
              <td className="py-2 text-end tabular-nums">{r.cost.toLocaleString()}</td>
              <td className={`py-2 text-end tabular-nums font-semibold ${r.profit >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                {r.profit.toLocaleString()}
              </td>
              <td className="py-2 text-end tabular-nums">{r.marginPct.toFixed(1)}%</td>
              <td className="py-2 text-end tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <TrendingUp className="h-3 w-3 text-muted-foreground" />
                  {r.contributionPct.toFixed(1)}%
                </span>
              </td>
              <td className="py-2 text-end">
                {r.mode === "estimated" ? (
                  <Badge variant="outline" className="text-[9px] border-amber-500/40 text-amber-600 dark:text-amber-400">
                    {isAr ? "تقديري" : "Est."}
                    {r.cogsMethod ? ` · ${r.cogsMethod[0].toUpperCase()}` : ""}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[9px] border-emerald-500/40 text-emerald-600 dark:text-emerald-400">
                    {isAr ? "حقيقي" : "Actual"}
                  </Badge>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
