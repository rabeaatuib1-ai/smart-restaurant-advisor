import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Sparkles, TrendingUp, TrendingDown, ShoppingBag, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { computeSkuIntelligence, proposeMenuDecisions, type MenuDecisionProposal } from "@/lib/sku-intelligence";
import { classifyMenuItems } from "@/lib/intelligence";
import { promoteWave2Proposals, type Wave2Proposal } from "@/lib/wave2-decisions.functions";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

export function SkuIntelligencePanel() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const qc = useQueryClient();
  const promote = useServerFn(promoteWave2Proposals);
  const [busy, setBusy] = useState(false);

  const { data: datasets = [] } = useQuery({
    queryKey: ["sku-int-datasets", user?.id],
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

  const intel = useMemo(() => computeSkuIntelligence(datasets), [datasets]);
  const matrix = useMemo(() => classifyMenuItems(datasets), [datasets]);

  const menuProposals: MenuDecisionProposal[] = useMemo(() => {
    if (!matrix.items.length) return [];
    const classification = new Map<string, "star" | "plow_horse" | "puzzle" | "dog">();
    for (const it of matrix.items) classification.set(it.item, it.quadrant);
    return proposeMenuDecisions(intel.top10.concat(intel.bottom10), classification);
  }, [matrix, intel]);

  const totalMenuImpact = menuProposals.reduce((s, p) => s + p.sarImpact, 0);

  async function handlePromote() {
    if (menuProposals.length === 0) return;
    setBusy(true);
    try {
      const proposals: Wave2Proposal[] = menuProposals.slice(0, 10).map((p) => ({
        type: "menu",
        title: p.title,
        action: p.action,
        rationale: p.rationale,
        sarImpact: p.sarImpact,
        confidence: p.confidence,
        source: "sku_intelligence",
        sourceKey: `${p.sku}::${p.quadrant}`,
        localeContext: locale,
      }));
      const r = await promote({ data: { proposals } });
      toast.success(isAr
        ? `أُنشئت ${r.created} قرارات (تجاهل ${r.skipped} مكررة)`
        : `Created ${r.created} decisions (skipped ${r.skipped} duplicates)`);
      qc.invalidateQueries({ queryKey: ["decisions"] });
    } catch (e) {
      toast.error(String(e));
    } finally { setBusy(false); }
  }

  if (intel.uniqueSkus === 0) {
    return (
      <section className="rounded-xl border border-border bg-card/40 p-5">
        <h2 className="font-display text-lg font-semibold tracking-tight mb-1">
          {isAr ? "ذكاء الأصناف" : "SKU Intelligence"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {isAr ? "لا توجد بيانات مبيعات أصناف." : "Upload sales/menu data to unlock SKU intelligence."}
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-border bg-card/40 p-5">
      <div className="flex items-start justify-between mb-4 gap-3 flex-wrap">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-primary" />
            {isAr ? "ذكاء الأصناف" : "SKU Intelligence"}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isAr
              ? "تحليل باريتو · الأعلى/الأدنى · سلة المشتريات · هندسة القائمة"
              : "Pareto · Top/Bottom · Basket · Menu Engineering"}
          </p>
        </div>
        <div className="flex gap-4 text-end">
          <Kpi label={isAr ? "أصناف" : "SKUs"} v={intel.uniqueSkus} />
          <Kpi label="80/20" v={intel.pareto80.count} suffix={` / ${intel.uniqueSkus}`} />
          {intel.aov != null && <Kpi label={isAr ? "متوسط الطلب" : "AOV"} v={intel.aov} suffix=" SAR" />}
          <Kpi label={isAr ? "أثر متوقع" : "Projected"} v={Math.round(totalMenuImpact)} suffix=" SAR" accent />
        </div>
      </div>

      <Tabs defaultValue="pareto">
        <TabsList>
          <TabsTrigger value="pareto">{isAr ? "باريتو 80/20" : "Pareto 80/20"}</TabsTrigger>
          <TabsTrigger value="menu">{isAr ? "هندسة القائمة" : "Menu Engineering"}</TabsTrigger>
          <TabsTrigger value="bottom">{isAr ? "الأدنى" : "Bottom"}</TabsTrigger>
          {intel.basket.length > 0 && <TabsTrigger value="basket">{isAr ? "السلة" : "Basket"}</TabsTrigger>}
        </TabsList>

        <TabsContent value="pareto" className="mt-4 space-y-2">
          <p className="text-xs text-muted-foreground">
            {isAr
              ? `${intel.pareto80.count} صنف يصنعون ${intel.pareto80.cumulativePct}% من الإيراد. حافظ عليهم.`
              : `${intel.pareto80.count} SKUs generate ${intel.pareto80.cumulativePct}% of revenue. Protect them.`}
          </p>
          <SkuRows rows={intel.pareto80.skus.slice(0, 10)} accent="good" isAr={isAr} />
        </TabsContent>

        <TabsContent value="menu" className="mt-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <p className="text-xs text-muted-foreground">
              {isAr
                ? `${menuProposals.length} قرار مقترح · أثر متوقع: ${Math.round(totalMenuImpact).toLocaleString()} SAR`
                : `${menuProposals.length} proposed decisions · projected impact: ${Math.round(totalMenuImpact).toLocaleString()} SAR`}
            </p>
            <Button size="sm" onClick={handlePromote} disabled={busy || menuProposals.length === 0}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {isAr ? "إرسال إلى لوحة القرارات" : "Send to Decision Board"}
            </Button>
          </div>
          <MenuProposalList rows={menuProposals.slice(0, 12)} isAr={isAr} />
        </TabsContent>

        <TabsContent value="bottom" className="mt-4 space-y-2">
          <p className="text-xs text-muted-foreground">
            {isAr
              ? `${intel.bottomTail.count} صنف يصنعون فقط ${intel.bottomTail.cumulativePct}% من الإيراد. مرشحون للحذف.`
              : `${intel.bottomTail.count} SKUs make only ${intel.bottomTail.cumulativePct}% of revenue. Candidates for pruning.`}
          </p>
          <SkuRows rows={intel.bottom10} accent="bad" isAr={isAr} />
        </TabsContent>

        {intel.basket.length > 0 && (
          <TabsContent value="basket" className="mt-4 space-y-2">
            <p className="text-xs text-muted-foreground">
              {isAr ? "أصناف تُشترى معاً (lift > 1 = ارتباط إيجابي)" : "Items purchased together (lift > 1 = positive association)"}
            </p>
            <ul className="text-xs divide-y divide-border/60 rounded-md border border-border/50 bg-secondary/20">
              {intel.basket.map((p, i) => (
                <li key={i} className="flex items-center justify-between gap-2 px-3 py-2">
                  <span className="truncate font-medium">{p.a} + {p.b}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {p.coOccurrences}× · lift {p.lift}
                  </span>
                </li>
              ))}
            </ul>
          </TabsContent>
        )}
      </Tabs>
    </section>
  );
}

function Kpi({ label, v, suffix, accent }: { label: string; v: number; suffix?: string; accent?: boolean }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`font-display text-lg font-bold tabular-nums leading-tight ${accent ? "text-primary" : ""}`}>
        {v.toLocaleString(undefined, { maximumFractionDigits: 0 })}{suffix ?? ""}
      </div>
    </div>
  );
}

function SkuRows({ rows, accent, isAr }: { rows: { sku: string; revenue: number; quantity: number; marginPct: number | null; revenueSharePct: number }[]; accent: "good" | "bad"; isAr: boolean }) {
  const icon = accent === "good" ? <TrendingUp className="h-3 w-3 text-emerald-500" /> : <TrendingDown className="h-3 w-3 text-rose-500" />;
  return (
    <ul className="text-xs divide-y divide-border/60 rounded-md border border-border/50 bg-secondary/20">
      {rows.map((s) => (
        <li key={s.sku} className="flex items-center justify-between gap-2 px-3 py-2">
          <span className="flex items-center gap-1.5 truncate font-medium">{icon}{s.sku}</span>
          <span className="shrink-0 tabular-nums text-muted-foreground">
            {s.revenue.toLocaleString()} SAR · {s.revenueSharePct}%{s.marginPct != null ? ` · ${s.marginPct}%` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

const ACTION_BADGE: Record<MenuDecisionProposal["action"], string> = {
  remove: "border-rose-500/40 text-rose-600 dark:text-rose-400",
  reprice: "border-amber-500/40 text-amber-600 dark:text-amber-400",
  push_visibility: "border-sky-500/40 text-sky-600 dark:text-sky-400",
  promote: "border-emerald-500/40 text-emerald-600 dark:text-emerald-400",
};

function MenuProposalList({ rows, isAr }: { rows: MenuDecisionProposal[]; isAr: boolean }) {
  if (rows.length === 0) return <p className="text-xs text-muted-foreground py-4 text-center">{isAr ? "لا توجد اقتراحات." : "No proposals yet."}</p>;
  return (
    <ul className="space-y-2">
      {rows.map((p, i) => (
        <li key={i} className="rounded-md border border-border/60 bg-background/40 px-3 py-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <Badge variant="outline" className={`text-[9px] ${ACTION_BADGE[p.action]}`}>
                  <Sparkles className="h-2.5 w-2.5 mr-0.5" />{p.action.toUpperCase()}
                </Badge>
                <span className="font-medium text-sm truncate">{p.title}</span>
              </div>
              <p className="text-[11px] text-muted-foreground">{p.rationale}</p>
            </div>
            <div className="text-end shrink-0">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{isAr ? "أثر" : "Impact"}</div>
              <div className="font-display text-sm font-bold tabular-nums text-primary">{p.sarImpact.toLocaleString()} SAR</div>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
