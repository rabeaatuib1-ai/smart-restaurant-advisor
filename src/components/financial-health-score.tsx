import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Heart, AlertTriangle, CheckCircle2, MinusCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { analyzeBalanceSheet, computeFinancialHealthScore, type BalanceSheetFact } from "@/lib/balance-sheet";
import { analyzeTrialBalance, type TrialBalanceFact } from "@/lib/trial-balance";
import { analyzeWasteLeakage } from "@/lib/waste-leakage";
import { computeProfitability } from "@/lib/profitability";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

export function FinancialHealthScoreCard() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";

  const { data: datasets = [] } = useQuery({
    queryKey: ["health-datasets", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<DatasetRecord[]> => {
      const { data, error } = await supabase
        .from("datasets")
        .select("id,name,created_at,summary,parsed_data,source_priority,source_system")
        .eq("user_id", user!.id)
        .is("deleted_at", null);
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });

  const { data: bsFacts = [] } = useQuery({
    queryKey: ["health-bs", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<BalanceSheetFact[]> => {
      const { data, error } = await supabase
        .from("financial_facts")
        .select("account_code,description,amount_sar,period,meta")
        .eq("user_id", user!.id)
        .eq("kind", "balance_sheet");
      if (error) throw error;
      return (data ?? []) as unknown as BalanceSheetFact[];
    },
  });

  const { data: tbFacts = [] } = useQuery({
    queryKey: ["health-tb", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<TrialBalanceFact[]> => {
      const { data, error } = await supabase
        .from("financial_facts")
        .select("account_code,description,amount_sar,period,meta")
        .eq("user_id", user!.id)
        .eq("kind", "trial_balance");
      if (error) throw error;
      return (data ?? []) as unknown as TrialBalanceFact[];
    },
  });

  const score = useMemo(() => {
    const profit = computeProfitability(datasets, []);
    const bs = analyzeBalanceSheet(bsFacts);
    const tb = analyzeTrialBalance(tbFacts);
    const waste = analyzeWasteLeakage(datasets);
    const revenue = profit.totals.revenue || 1;
    const isEstimated = profit.totals.mode === "estimated";
    const lowConfidence = isEstimated && profit.totals.estimatedConfidence < 0.5;
    const marginSignal = profit.totals.revenue > 0 && !lowConfidence
      ? (profit.totals.profit / profit.totals.revenue) * 100
      : null;
    // Split the score: Operational signals (margin / cogs / waste) are
    // available from sales+procurement alone, but the Financial portion
    // (liquidity / leverage / TB anomalies) needs uploaded statements.
    const hasFinancialStatements = bsFacts.length > 0 || tbFacts.length > 0;
    const raw = computeFinancialHealthScore({
      profitMarginPct: marginSignal,
      currentRatio: hasFinancialStatements ? (bs.latest?.ratios.current ?? null) : null,
      debtToEquity: hasFinancialStatements ? (bs.latest?.ratios.debtToEquity ?? null) : null,
      wasteRatio: waste.hasData ? waste.totalLossSar / revenue : null,
      anomalyCount: hasFinancialStatements ? tb.accountAnomalies.filter((a) => a.severity !== "low").length : 0,
    });
    const confidenceCap = lowConfidence ? 55 : isEstimated ? 72 : 100;
    const cappedScore = Math.min(raw.score, confidenceCap);
    const cappedBand: typeof raw.band = cappedScore >= 80 ? "strong"
      : cappedScore >= 65 ? "healthy"
      : cappedScore >= 50 ? "fair"
      : cappedScore >= 35 ? "weak" : "critical";
    return { ...raw, score: cappedScore, band: cappedBand, isEstimated, lowConfidence, hasFinancialStatements };
  }, [datasets, bsFacts, tbFacts]);

  const ringColor =
    score.band === "strong" || score.band === "healthy" ? "stroke-emerald-500" :
    score.band === "fair" ? "stroke-amber-500" :
    "stroke-destructive";

  const bandLabel = isAr
    ? { critical: "حرج", weak: "ضعيف", fair: "مقبول", healthy: "صحي", strong: "قوي" }[score.band]
    : score.band;

  const circumference = 2 * Math.PI * 42;
  const offset = circumference - (score.score / 100) * circumference;

  return (
    <section className="rounded-2xl border border-border bg-card p-6">
      <header className="flex items-center gap-2 mb-2 flex-wrap">
        <Heart className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold">
          {isAr ? "نقاط الصحة التشغيلية" : "Operational Health Score"}
        </h2>
        {score.lowConfidence && (
          <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-600 dark:text-amber-400">
            {isAr ? "محدود بالثقة — بيانات ناقصة" : "Capped by confidence — incomplete data"}
          </Badge>
        )}
        {!score.lowConfidence && score.isEstimated && (
          <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-600 dark:text-amber-400">
            {isAr ? "تقديري" : "Estimated"}
          </Badge>
        )}
      </header>
      {!score.hasFinancialStatements && (
        <div className="mb-4 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-[oklch(0.45_0.14_70)]">
          {isAr
            ? "نقاط الصحة المالية (السيولة / المديونية) مقفلة — ارفع ميزان مراجعة أو ميزانية لتفعيلها."
            : "Financial Score (liquidity / leverage) is locked — upload Trial Balance or Balance Sheet to unlock."}
        </div>
      )}



      <div className="flex items-center gap-6">
        <div className="relative">
          <svg className="h-32 w-32 -rotate-90" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="42" className="stroke-border" strokeWidth="8" fill="none" />
            <circle
              cx="50" cy="50" r="42"
              className={ringColor}
              strokeWidth="8"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-bold">{score.score}</span>
            <span className="text-xs text-muted-foreground capitalize">{bandLabel}</span>
          </div>
        </div>

        <div className="flex-1 space-y-2">
          {score.components.map((c) => (
            <TooltipProvider key={c.name} delayDuration={150}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="flex items-center justify-between text-sm cursor-help">
                    <div className="flex items-center gap-2">
                      <ComponentIcon status={c.status} />
                      <span className="font-medium">{c.name}</span>
                      <span className="text-xs text-muted-foreground">({Math.round(c.weight * 100)}%)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-24 h-1.5 bg-border rounded-full overflow-hidden">
                        <div
                          className={`h-full ${c.status === "bad" ? "bg-destructive" : c.status === "warn" ? "bg-amber-500" : c.status === "good" ? "bg-emerald-500" : "bg-muted-foreground"}`}
                          style={{ width: `${c.score}%` }}
                        />
                      </div>
                      <span className="text-xs font-mono w-8 text-right">{Math.round(c.score)}</span>
                    </div>
                  </div>
                </TooltipTrigger>
                <TooltipContent>{c.detail}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ))}
        </div>
      </div>

      {score.drivers.length > 0 && (
        <div className="mt-4 pt-4 border-t border-border">
          <div className="text-xs text-muted-foreground mb-2">{isAr ? "أهم العوامل المؤثرة" : "Top drivers to fix"}</div>
          <div className="flex flex-wrap gap-2">
            {score.drivers.map((d, i) => (
              <Badge key={i} variant="outline" className="text-xs">{d}</Badge>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function ComponentIcon({ status }: { status: "good" | "warn" | "bad" | "unknown" }) {
  if (status === "good") return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />;
  if (status === "bad") return <AlertTriangle className="h-3.5 w-3.5 text-destructive" />;
  if (status === "warn") return <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />;
  return <MinusCircle className="h-3.5 w-3.5 text-muted-foreground" />;
}
