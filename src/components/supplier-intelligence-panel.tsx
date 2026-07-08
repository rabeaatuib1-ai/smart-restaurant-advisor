import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Truck, Copy, AlertCircle, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { computeSupplierIntelligence } from "@/lib/supplier-intelligence";
import { promoteWave2Proposals, type Wave2Proposal } from "@/lib/wave2-decisions.functions";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

export function SupplierIntelligencePanel() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const qc = useQueryClient();
  const promote = useServerFn(promoteWave2Proposals);
  const [busy, setBusy] = useState(false);

  const { data: datasets = [] } = useQuery({
    queryKey: ["supplier-int-datasets", user?.id],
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

  const intel = useMemo(() => computeSupplierIntelligence(datasets), [datasets]);

  async function handlePromote() {
    const proposals: Wave2Proposal[] = [];
    for (const v of intel.variances.slice(0, 8)) {
      if (v.overpaidSar < 10) continue;
      proposals.push({
        type: "procurement_control",
        title: isAr
          ? `حوّل مشتريات ${v.sku} إلى ${v.bestSupplier}`
          : `Switch ${v.sku} purchases to ${v.bestSupplier}`,
        action: isAr
          ? `استبدل ${v.worstSupplier} (${v.worstUnitCost} SAR/وحدة) بـ ${v.bestSupplier} (${v.bestUnitCost} SAR/وحدة).`
          : `Replace ${v.worstSupplier} (${v.worstUnitCost} SAR/unit) with ${v.bestSupplier} (${v.bestUnitCost} SAR/unit).`,
        rationale: isAr
          ? `فجوة سعرية ${v.spreadPct}% بين الموردين على ${v.sku}.`
          : `${v.spreadPct}% price spread between suppliers for ${v.sku}.`,
        sarImpact: v.overpaidSar,
        confidence: v.spreadPct > 30 ? "high" : "medium",
        source: "supplier_intelligence",
        sourceKey: `variance::${v.sku}`,
        localeContext: locale,
      });
    }
    for (const d of intel.duplicates.slice(0, 5)) {
      proposals.push({
        type: "procurement_control",
        title: isAr ? `ادمج المورد المكرر: ${d.a} / ${d.b}` : `Merge duplicate supplier: ${d.a} / ${d.b}`,
        action: isAr
          ? `وحّد المدفوعات تحت اسم مورد واحد. الإنفاق المشترك: ${d.combinedSpend.toLocaleString()} SAR.`
          : `Consolidate payments under one canonical supplier. Combined spend: ${d.combinedSpend.toLocaleString()} SAR.`,
        rationale: isAr
          ? `تشابه ${Math.round(d.similarity * 100)}% بين الاسمين.`
          : `${Math.round(d.similarity * 100)}% name similarity.`,
        sarImpact: Math.round(d.combinedSpend * 0.03),
        confidence: d.similarity >= 0.95 ? "high" : "medium",
        source: "supplier_intelligence",
        sourceKey: `dup::${d.a}::${d.b}`,
        localeContext: locale,
      });
    }
    for (const m of intel.mismatches.slice(0, 5)) {
      if (m.sarImpact < 10) continue;
      proposals.push({
        type: "procurement_control",
        title: m.flag === "overbuy"
          ? (isAr ? `تخفيض الطلب: ${m.sku}` : `Reduce orders: ${m.sku}`)
          : (isAr ? `زيادة الطلب: ${m.sku}` : `Increase orders: ${m.sku}`),
        action: m.flag === "overbuy"
          ? (isAr
              ? `اشتريت ${m.purchasedQty} وبعت ${m.soldQty}. خفّض الطلب التالي بـ ${m.purchasedQty - m.soldQty} وحدة.`
              : `Purchased ${m.purchasedQty} but sold ${m.soldQty}. Reduce next order by ${m.purchasedQty - m.soldQty} units.`)
          : (isAr
              ? `بعت ${m.soldQty} لكن اشتريت ${m.purchasedQty}. خطر نفاد المخزون.`
              : `Sold ${m.soldQty} but purchased ${m.purchasedQty}. Stockout risk.`),
        rationale: isAr
          ? `نسبة شراء/بيع: ${m.ratio === Infinity ? "∞" : m.ratio}.`
          : `Purchase/sale ratio: ${m.ratio === Infinity ? "∞" : m.ratio}.`,
        sarImpact: m.sarImpact,
        confidence: "medium",
        source: "supplier_intelligence",
        sourceKey: `mismatch::${m.sku}`,
        localeContext: locale,
      });
    }
    if (proposals.length === 0) {
      toast.info(isAr ? "لا توجد اقتراحات." : "No proposals.");
      return;
    }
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

  if (intel.variances.length + intel.duplicates.length + intel.mismatches.length === 0) {
    return (
      <section className="rounded-xl border border-border bg-card/40 p-5">
        <h2 className="font-display text-lg font-semibold tracking-tight mb-1">
          {isAr ? "ذكاء الموردين" : "Supplier Intelligence"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {isAr ? "ارفع بيانات مشتريات مع أسماء موردين للحصول على تحليل." : "Upload purchase data with supplier names to unlock supplier intelligence."}
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-border bg-card/40 p-5">
      <div className="flex items-start justify-between mb-4 gap-3 flex-wrap">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight flex items-center gap-2">
            <Truck className="h-4 w-4 text-primary" />
            {isAr ? "ذكاء الموردين" : "Supplier Intelligence"}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isAr
              ? "تباين الأسعار · المكررين · ملاءمة الشراء مع الطلب"
              : "Price variance · Duplicates · Purchase-vs-demand"}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-end">
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {isAr ? "إفراط في الدفع" : "Overpaid"}
            </div>
            <div className="font-display text-lg font-bold tabular-nums text-rose-500">
              {intel.totalOverpaidSar.toLocaleString()} SAR
            </div>
          </div>
          <Button size="sm" onClick={handlePromote} disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {isAr ? "إرسال إلى القرارات" : "Send to Decisions"}
          </Button>
        </div>
      </div>

      <Tabs defaultValue="variance">
        <TabsList>
          <TabsTrigger value="variance">{isAr ? "تباين الأسعار" : "Price Variance"} ({intel.variances.length})</TabsTrigger>
          <TabsTrigger value="duplicates">{isAr ? "مكررون" : "Duplicates"} ({intel.duplicates.length})</TabsTrigger>
          <TabsTrigger value="mismatch">{isAr ? "شراء/بيع" : "Buy/Sell"} ({intel.mismatches.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="variance" className="mt-4">
          {intel.variances.length === 0 ? <Empty isAr={isAr} /> : (
            <ul className="text-xs space-y-1.5">
              {intel.variances.slice(0, 10).map((v) => (
                <li key={v.sku} className="rounded-md border border-border/60 bg-background/40 px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold truncate">{v.sku}</span>
                    <Badge variant="outline" className="text-[10px] border-rose-500/40 text-rose-600 dark:text-rose-400 tabular-nums">
                      −{v.overpaidSar.toLocaleString()} SAR
                    </Badge>
                  </div>
                  <div className="mt-1 text-muted-foreground">
                    {isAr ? "الأفضل" : "Best"}: <span className="font-medium text-emerald-600 dark:text-emerald-400">{v.bestSupplier}</span> @ {v.bestUnitCost} ·
                    {" "}{isAr ? "الأسوأ" : "Worst"}: <span className="font-medium text-rose-600 dark:text-rose-400">{v.worstSupplier}</span> @ {v.worstUnitCost}
                    {" "}<span className="text-foreground/80">({v.spreadPct}%)</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="duplicates" className="mt-4">
          {intel.duplicates.length === 0 ? <Empty isAr={isAr} /> : (
            <ul className="text-xs space-y-1.5">
              {intel.duplicates.map((d, i) => (
                <li key={i} className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-background/40 px-3 py-2">
                  <span className="flex items-center gap-1.5"><Copy className="h-3 w-3 text-amber-500" /><span className="font-medium">{d.a}</span> ≈ <span className="font-medium">{d.b}</span></span>
                  <span className="tabular-nums text-muted-foreground">{Math.round(d.similarity * 100)}% · {d.combinedSpend.toLocaleString()} SAR</span>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="mismatch" className="mt-4">
          {intel.mismatches.length === 0 ? <Empty isAr={isAr} /> : (
            <ul className="text-xs space-y-1.5">
              {intel.mismatches.slice(0, 10).map((m) => (
                <li key={m.sku} className="rounded-md border border-border/60 bg-background/40 px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold">
                      <AlertCircle className={`h-3 w-3 ${m.flag === "overbuy" ? "text-amber-500" : "text-rose-500"}`} />
                      {m.sku}
                    </span>
                    <Badge variant="outline" className="text-[10px] tabular-nums">{m.sarImpact.toLocaleString()} SAR</Badge>
                  </div>
                  <div className="mt-1 text-muted-foreground">
                    {isAr ? "اشتريت" : "Bought"}: {m.purchasedQty} · {isAr ? "بعت" : "Sold"}: {m.soldQty} · {m.flag === "overbuy" ? (isAr ? "إفراط" : "Overbuy") : (isAr ? "نقص" : "Understock")}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}

function Empty({ isAr }: { isAr: boolean }) {
  return <p className="text-xs text-muted-foreground py-4 text-center">{isAr ? "لا توجد بيانات." : "Nothing flagged."}</p>;
}
