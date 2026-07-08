import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Droplets, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { analyzeWasteLeakage } from "@/lib/waste-leakage";
import { promoteWave3Proposals, type Wave3Proposal } from "@/lib/wave3-decisions.functions";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

const SAR = (n: number) => `${Math.round(n).toLocaleString()} SAR`;

export function WasteLeakagePanel() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const qc = useQueryClient();
  const promote = useServerFn(promoteWave3Proposals);
  const [busy, setBusy] = useState(false);

  const { data: datasets = [] } = useQuery({
    queryKey: ["waste-datasets", user?.id],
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

  const report = useMemo(() => analyzeWasteLeakage(datasets), [datasets]);

  async function handlePromote() {
    if (report.proposals.length === 0) return;
    setBusy(true);
    try {
      const proposals: Wave3Proposal[] = report.proposals.map((p) => ({
        type: "waste_control",
        title: p.title,
        action: p.action,
        rationale: p.rationale,
        sarImpact: p.sarImpact,
        confidence: p.confidence,
        source: "waste_leakage",
        sourceKey: `${p.sku}:${p.recommendation}`,
        localeContext: locale,
      }));
      const res = await promote({ data: { proposals } });
      toast.success(isAr ? `أضيفت ${res.created} قرار` : `Promoted ${res.created} decisions`);
      qc.invalidateQueries({ queryKey: ["decisions"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  }

  if (!report.hasData) {
    return (
      <section className="rounded-2xl border border-border bg-card p-6">
        <header className="flex items-center gap-2 mb-2">
          <Droplets className="h-5 w-5 text-muted-foreground" />
          <h2 className="text-lg font-semibold">{isAr ? "كاشف الهدر والتسريب" : "Waste & Leakage Engine"}</h2>
        </header>
        <p className="text-sm text-muted-foreground">
          {isAr ? "ارفع ملفات المشتريات والمبيعات لتفعيل كشف التسريب لكل صنف." : "Upload Purchase and Sales data to enable per-SKU leakage detection."}
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-6 space-y-4">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Droplets className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">{isAr ? "كاشف الهدر والتسريب" : "Waste & Leakage Engine"}</h2>
        </div>
        <div className="flex items-center gap-2">
          {report.isEstimated && (
            <Badge variant="outline" className="border-warning/40 text-[oklch(0.45_0.14_70)] bg-warning/10">
              {isAr ? "تقديري · ثقة منخفضة" : "Estimated · Low Confidence"}
            </Badge>
          )}
          <Badge variant={report.lossRatePct > 5 ? "destructive" : report.lossRatePct > 2 ? "secondary" : "outline"}>
            {report.lossRatePct.toFixed(1)}% {isAr ? "خسارة" : "loss rate"}
          </Badge>
        </div>

      </header>

      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4">
        <div className="text-xs text-muted-foreground">{isAr ? "إجمالي الخسارة (هدر معلن + غير معلن)" : "Total quantified loss (declared + unexplained)"}</div>
        {report.isUnknown ? (
          <>
            <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">
              {isAr ? "غير معروف" : "Unknown"}
            </div>
            <div className="text-xs text-amber-700 dark:text-amber-300 mt-1">
              {isAr
                ? "تم رصد مبيعات بدون أي بيانات مشتريات — لا يمكن حساب التسريب. ارفع فواتير الشراء."
                : (report.estimationReason ?? "Sales detected without purchases — leakage cannot be computed.")}
            </div>
          </>
        ) : report.estimatedRange ? (
          <>
            <div className="text-3xl font-bold text-destructive mt-1 tabular-nums">
              {SAR(report.estimatedRange.lowSar)} – {SAR(report.estimatedRange.highSar)}
            </div>
            <div className="text-xs text-muted-foreground mt-1">
              {isAr
                ? `نقطة التقدير ${SAR(report.estimatedRange.midpointSar)} · هدر معلن: ${SAR(report.declaredWasteSar)}`
                : `Midpoint ${SAR(report.estimatedRange.midpointSar)} · Declared: ${SAR(report.declaredWasteSar)}`}
            </div>
            {report.estimationReason && (
              <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-2">
                {isAr
                  ? "تقدير من إجمالي المشتريات مقابل المبيعات — ارفع كميات لكل صنف لتضييق النطاق."
                  : report.estimationReason}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="text-3xl font-bold text-destructive mt-1">{SAR(report.totalLossSar)}</div>
            <div className="text-xs text-muted-foreground mt-1">
              {isAr ? `هدر معلن: ${SAR(report.declaredWasteSar)} · تسريب غير معلن: ${SAR(report.totalLeakageSar)}` : `Declared: ${SAR(report.declaredWasteSar)} · Unexplained: ${SAR(report.totalLeakageSar)}`}
            </div>
          </>
        )}
      </div>

      <div>
        <h3 className="text-sm font-medium mb-2">{isAr ? "أعلى الأصناف تسريبًا" : "Top leaking SKUs"}</h3>
        {report.topLeakingSkus.length === 0 ? (
          <p className="text-sm text-muted-foreground">{isAr ? "لا تسريب جوهري" : "No material leakage detected."}</p>
        ) : (
          <div className="space-y-2">
            {report.topLeakingSkus.slice(0, 8).map((s) => (
              <div key={s.sku} className="flex items-center justify-between border-b border-border/50 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{s.sku}</div>
                  <div className="text-xs text-muted-foreground">
                    {isAr ? "شُري" : "Bought"} {s.purchasedQty.toFixed(0)} · {isAr ? "بِيع" : "Sold"} {s.soldQty.toFixed(0)} · {isAr ? "هدر" : "Waste"} {s.declaredWasteQty.toFixed(0)} → {s.unexplainedQty.toFixed(0)} {isAr ? "مفقود" : "missing"}
                  </div>
                </div>
                <div className="text-right ms-3">
                  <div className="font-semibold text-destructive">{SAR(s.unexplainedSar)}</div>
                  <Badge variant={s.severity === "high" ? "destructive" : "secondary"} className="text-xs">
                    {s.shrinkagePct.toFixed(1)}%
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {report.proposals.length > 0 && (
        <div className="flex items-center justify-between border-t border-border pt-3">
          <div className="text-sm text-muted-foreground">
            {report.proposals.length} {isAr ? "إجراء مقترح" : "actions ready"} ·{" "}
            <span className="font-semibold text-foreground">
              {SAR(report.proposals.reduce((s, p) => s + p.sarImpact, 0))}
            </span>{" "}
            {isAr ? "أثر مالي" : "impact"}
          </div>
          <Button size="sm" onClick={handlePromote} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span className="ms-2">{isAr ? "إرسال إلى لوحة القرارات" : "Send to Decision Board"}</span>
          </Button>
        </div>
      )}
    </section>
  );
}
