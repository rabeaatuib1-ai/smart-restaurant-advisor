import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Receipt, AlertTriangle, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { computeExpenseIntelligence, type ExpenseOptimizationAction } from "@/lib/expense-intelligence";
import { promoteWave2Proposals, type Wave2Proposal } from "@/lib/wave2-decisions.functions";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

const ACTION_TONE: Record<ExpenseOptimizationAction, string> = {
  reduce: "border-amber-500/40 text-amber-600 dark:text-amber-400",
  eliminate: "border-rose-500/40 text-rose-600 dark:text-rose-400",
  reallocate: "border-sky-500/40 text-sky-600 dark:text-sky-400",
};

export function ExpenseIntelligencePanel() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const qc = useQueryClient();
  const promote = useServerFn(promoteWave2Proposals);
  const [busy, setBusy] = useState(false);

  const { data: datasets = [] } = useQuery({
    queryKey: ["expense-int-datasets", user?.id],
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

  const intel = useMemo(() => computeExpenseIntelligence(datasets), [datasets]);
  const totalOptImpact = intel.optimizations.reduce((s, o) => s + o.sarImpact, 0);

  async function handlePromote() {
    const proposals: Wave2Proposal[] = [];
    for (const o of intel.optimizations.slice(0, 8)) {
      if (o.sarImpact < 10) continue;
      proposals.push({
        type: "cost_audit",
        title: o.action === "eliminate"
          ? (isAr ? `أوقف مصروف: ${o.category}` : `Eliminate expense: ${o.category}`)
          : o.action === "reduce"
            ? (isAr ? `قلّل مصروف: ${o.category}` : `Reduce expense: ${o.category}`)
            : (isAr ? `أعد توزيع: ${o.category}` : `Reallocate: ${o.category}`),
        action: o.rationale,
        rationale: o.rationale,
        sarImpact: o.sarImpact,
        confidence: o.confidence,
        source: "expense_intelligence",
        sourceKey: `opt::${o.category}::${o.action}`,
        localeContext: locale,
      });
    }
    for (const ol of intel.outliers.slice(0, 5)) {
      if (ol.overrunSar < 50) continue;
      proposals.push({
        type: "cost_audit",
        title: isAr ? `راجع مصروف شاذ: ${ol.category}` : `Investigate outlier: ${ol.category}`,
        action: isAr
          ? `مصروف ${ol.amount.toLocaleString()} SAR في ${ol.date ?? "—"} يتجاوز المتوسط بـ ${ol.zScore}σ. تحقق من السبب.`
          : `Expense of ${ol.amount.toLocaleString()} SAR on ${ol.date ?? "—"} is ${ol.zScore}σ above category mean. Investigate.`,
        rationale: `${ol.vendor ?? "—"} · overrun ${ol.overrunSar} SAR vs p90`,
        sarImpact: ol.overrunSar,
        confidence: "medium",
        source: "expense_intelligence",
        sourceKey: `outlier::${ol.category}::${ol.date}::${ol.amount}`,
        localeContext: locale,
      });
    }
    if (proposals.length === 0) { toast.info(isAr ? "لا توجد اقتراحات." : "No proposals."); return; }
    setBusy(true);
    try {
      const r = await promote({ data: { proposals } });
      toast.success(isAr
        ? `أُنشئت ${r.created} قرارات (تجاهل ${r.skipped} مكررة)`
        : `Created ${r.created} decisions (skipped ${r.skipped} duplicates)`);
      qc.invalidateQueries({ queryKey: ["decisions"] });
    } catch (e) { toast.error(String(e)); }
    finally { setBusy(false); }
  }

  if (intel.totalExpense === 0) {
    return (
      <section className="rounded-xl border border-border bg-card/40 p-5">
        <h2 className="font-display text-lg font-semibold tracking-tight mb-1">
          {isAr ? "ذكاء المصروفات" : "Expense Intelligence"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {isAr ? "ارفع بيانات مصروفات للحصول على تحليل." : "Upload expense data to unlock expense intelligence."}
        </p>
      </section>
    );
  }

  const fixedPct = intel.totalExpense > 0 ? Math.round((intel.fixedTotal / intel.totalExpense) * 100) : 0;
  const variablePct = intel.totalExpense > 0 ? Math.round((intel.variableTotal / intel.totalExpense) * 100) : 0;
  const unclassifiedTotal = Math.max(0, intel.totalExpense - intel.fixedTotal - intel.variableTotal);
  const unclassifiedPct = intel.totalExpense > 0 ? Math.round((unclassifiedTotal / intel.totalExpense) * 100) : 0;

  return (
    <section className="rounded-xl border border-border bg-card/40 p-5">
      <div className="flex items-start justify-between mb-4 gap-3 flex-wrap">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight flex items-center gap-2">
            <Receipt className="h-4 w-4 text-primary" />
            {isAr ? "ذكاء المصروفات" : "Expense Intelligence"}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isAr ? "ثابت/متغير · شذوذ · فرص تحسين" : "Fixed/Variable · Outliers · Optimization"}
          </p>
          {unclassifiedPct >= 20 && (
            <p className="text-[11px] mt-1 inline-flex items-center gap-1 rounded border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-[oklch(0.45_0.14_70)]">
              <AlertTriangle className="h-3 w-3" />
              {isAr
                ? `${unclassifiedPct}% من المصروفات غير مصنّفة — تحتاج تخطيط فئات.`
                : `${unclassifiedPct}% of expenses unclassified — needs category mapping.`}
            </p>
          )}
        </div>
        <div className="flex items-center gap-4">
          <Kpi label={isAr ? "إجمالي" : "Total"} v={intel.totalExpense} suffix=" SAR" />
          <Kpi label={isAr ? "ثابت" : "Fixed"} v={fixedPct} suffix="%" />
          <Kpi label={isAr ? "متغير" : "Variable"} v={variablePct} suffix="%" />
          {unclassifiedPct > 0 && <Kpi label={isAr ? "غير مصنّف" : "Unclassified"} v={unclassifiedPct} suffix="%" />}
          <Kpi label={isAr ? "توفير محتمل" : "Savings"} v={Math.round(totalOptImpact)} suffix=" SAR" accent />
          <Button size="sm" onClick={handlePromote} disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {isAr ? "إرسال" : "Send"}
          </Button>
        </div>
      </div>


      <Tabs defaultValue="optimizations">
        <TabsList>
          <TabsTrigger value="optimizations">{isAr ? "تحسينات" : "Optimizations"} ({intel.optimizations.length})</TabsTrigger>
          <TabsTrigger value="categories">{isAr ? "الفئات" : "Categories"} ({intel.byCategory.length})</TabsTrigger>
          <TabsTrigger value="outliers">{isAr ? "شذوذ" : "Outliers"} ({intel.outliers.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="optimizations" className="mt-4">
          {intel.optimizations.length === 0 ? <Empty isAr={isAr} /> : (
            <ul className="space-y-2">
              {intel.optimizations.map((o, i) => (
                <li key={i} className="rounded-md border border-border/60 bg-background/40 px-3 py-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <Badge variant="outline" className={`text-[9px] ${ACTION_TONE[o.action]}`}>{o.action.toUpperCase()}</Badge>
                        <span className="font-medium text-sm truncate">{o.category}</span>
                        <Badge variant="secondary" className="text-[9px]">{o.classification}</Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground">{o.rationale}</p>
                    </div>
                    <div className="text-end shrink-0">
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{isAr ? "توفير" : "Save"}</div>
                      <div className="font-display text-sm font-bold tabular-nums text-emerald-500">{o.sarImpact.toLocaleString()} SAR</div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="categories" className="mt-4">
          <ul className="text-xs space-y-1">
            {intel.byCategory.slice(0, 15).map((c) => (
              <li key={c.category} className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-background/40 px-3 py-2">
                <span className="flex items-center gap-2 truncate">
                  <Badge variant={c.classification === "fixed" ? "default" : c.classification === "variable" ? "secondary" : "outline"} className="text-[9px]">
                    {c.classification === "unknown" ? (isAr ? "غير مصنّف" : "Unclassified") : c.classification[0].toUpperCase()}
                  </Badge>
                  <span className="font-medium truncate">{c.category}</span>
                </span>
                <span className="tabular-nums text-muted-foreground shrink-0">{c.total.toLocaleString()} SAR · {c.sharePct}% · {c.count}×</span>
              </li>
            ))}
          </ul>
        </TabsContent>


        <TabsContent value="outliers" className="mt-4">
          {intel.outliers.length === 0 ? <Empty isAr={isAr} /> : (
            <ul className="text-xs space-y-1.5">
              {intel.outliers.map((o, i) => (
                <li key={i} className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-background/40 px-3 py-2">
                  <span className="flex items-center gap-1.5 truncate">
                    <AlertTriangle className="h-3 w-3 text-amber-500" />
                    <span className="font-medium">{o.category}</span>
                    {o.date && <span className="text-muted-foreground">· {o.date}</span>}
                  </span>
                  <span className="tabular-nums text-muted-foreground shrink-0">{o.amount.toLocaleString()} SAR · {o.zScore}σ · +{o.overrunSar} vs p90</span>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}

function Kpi({ label, v, suffix, accent }: { label: string; v: number; suffix?: string; accent?: boolean }) {
  return (
    <div className="text-end">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`font-display text-base font-bold tabular-nums leading-tight ${accent ? "text-emerald-500" : ""}`}>
        {v.toLocaleString(undefined, { maximumFractionDigits: 0 })}{suffix ?? ""}
      </div>
    </div>
  );
}

function Empty({ isAr }: { isAr: boolean }) {
  return <p className="text-xs text-muted-foreground py-4 text-center">{isAr ? "لا توجد بيانات." : "Nothing flagged."}</p>;
}
