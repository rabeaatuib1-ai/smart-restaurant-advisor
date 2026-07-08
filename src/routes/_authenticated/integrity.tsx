import { createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, XCircle, AlertTriangle, Database, Activity, Layers, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { useDashFilters } from "@/lib/dashboard-context";
import { buildUnifiedFinancialModel } from "@/lib/unified-financial-model";
import { detectDataType } from "@/lib/data-type-detector";
import type { DatasetRecord, DataType } from "@/lib/dataset-aggregator";
import { DATA_TYPE_OPTIONS } from "@/lib/dataset-aggregator";

export const Route = createFileRoute("/_authenticated/integrity")({
  head: () => ({ meta: [{ title: "Data Integrity Center — Smart Advisor" }] }),
  component: IntegrityPage,
});

function IntegrityPage() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { user } = useAuth();
  const { fromDate, branchId, activeSessionId, sessionEpoch } = useDashFilters();

  const { data: datasets = [] } = useQuery({
    queryKey: ["datasets-full", user?.id, activeSessionId, sessionEpoch],
    enabled: !!user,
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

  const model = useMemo(
    () => buildUnifiedFinancialModel(datasets, { from: fromDate, branchId }),
    [datasets, fromDate, branchId],
  );

  const perDataset = useMemo(() => datasets.map((ds) => {
    const rows = Array.isArray(ds.parsed_data) ? ds.parsed_data : [];
    const mapped = (ds.summary as unknown as { fnb?: { mappedColumns?: Record<string, string | null> } } | null)?.fnb?.mappedColumns ?? {};
    const tagged = ds.summary?.tags?.data_type ?? "other";
    const det = detectDataType(mapped, rows as never);
    const resolved: DataType = tagged === "other" && det.confidence !== "low" ? det.suggested : tagged;
    const missingDate = rows.filter((r) => !r.date).length;
    const missingItem = rows.filter((r) => !r.item).length;
    const inModel = resolved !== "other";
    return {
      id: ds.id,
      name: ds.name,
      tagged,
      resolved,
      detection: det,
      rows: rows.length,
      missingDate,
      missingItem,
      inModel,
    };
  }), [datasets]);

  return (
    <div className="container mx-auto px-4 py-8 space-y-6 max-w-6xl">
      <header>
        <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight inline-flex items-center gap-2">
          <Database className="h-6 w-6 text-primary" />
          {ar ? "مركز نزاهة البيانات" : "Data Integrity Center"}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {ar
            ? "مصدر الحقيقة الموحد لكل الوحدات — كل ما يقرأه محرك الذكاء يقرأه المحرك المالي."
            : "The single source of truth every module reads — AI and Financial engines see the same rows."}
        </p>
      </header>

      {/* Unified Model banner */}
      <section className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <ModelStat label={ar ? "الإيرادات" : "Revenue"} ok={model.hasSales} value={fmt(model.revenue)} />
          <ModelStat label={ar ? "تكلفة المبيعات" : "COGS"} ok={model.hasCogs} value={fmt(model.cogs)} />
          <ModelStat label={ar ? "هامش الربح" : "Gross Margin"} ok={model.grossMarginPct > 0} value={`${model.grossMarginPct}%`} />
          <ModelStat label={ar ? "تغطية التكلفة" : "Cost Coverage"} ok={model.coverage.costPct >= 60} value={`${model.coverage.costPct}%`} />
        </div>
        <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div><span className="text-muted-foreground">{ar ? "نسبة ربط المنتجات" : "Product mapping"}: </span><strong>{model.coverage.mappingPct}%</strong></div>
          <div><span className="text-muted-foreground">{ar ? "صفوف مستوردة" : "Rows imported"}: </span><strong>{model.integrity.importedRows}</strong> / {model.integrity.totalRows}</div>
          <div><span className="text-muted-foreground">{ar ? "مكرر" : "Duplicates"}: </span><strong>{model.integrity.duplicateRows}</strong></div>
          <div className="inline-flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <span className="text-muted-foreground">{ar ? "جاهزية الذكاء" : "AI Readiness"}: </span>
            <strong>{model.integrity.aiReadinessScore}/100</strong>
          </div>
        </div>
        {model.integrity.datasetsExcluded > 0 && (
          <div className="mt-3 rounded-md bg-warning/10 border border-warning/40 p-3 text-sm inline-flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
            <span>
              {ar
                ? `${model.integrity.datasetsExcluded} ملف مستبعد من النموذج المالي — راجع الجدول أدناه.`
                : `${model.integrity.datasetsExcluded} dataset(s) excluded from the financial model — see table below.`}
            </span>
          </div>
        )}
      </section>

      {/* Mapping report */}
      <section className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
        <h2 className="font-display text-lg font-semibold inline-flex items-center gap-2 mb-3">
          <Layers className="h-4 w-4 text-primary" />
          {ar ? "ربط المنتجات (Sales ↔ Cost)" : "Product Mapping (Sales ↔ Cost)"}
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <Stat label={ar ? "أصناف المبيعات" : "Sales SKUs"} value={model.mapping.totalSalesSkus} />
          <Stat label={ar ? "أصناف التكلفة" : "Cost SKUs"} value={model.mapping.totalCostSkus} />
          <Stat label={ar ? "مطابق" : "Matched"} value={model.mapping.matched} />
          <Stat label={ar ? "نسبة الربط" : "Mapping %"} value={`${model.mapping.mappingPct}%`} />
        </div>
        {model.mapping.unmatchedCost.length > 0 && (
          <div className="mt-3 text-sm">
            <div className="text-muted-foreground mb-1">{ar ? "غير مربوطة من التكلفة:" : "Unmatched from Cost:"}</div>
            <div className="flex flex-wrap gap-1">
              {model.mapping.unmatchedCost.map((s) => (
                <span key={s} className="inline-flex px-2 py-0.5 rounded-md bg-muted text-xs">{s}</span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Per-dataset table */}
      <section className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
        <h2 className="font-display text-lg font-semibold inline-flex items-center gap-2 mb-3">
          <Activity className="h-4 w-4 text-primary" />
          {ar ? "حالة كل ملف" : "Per-Dataset Status"}
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground border-b border-border/60">
                <th className="py-2 pr-4">{ar ? "الملف" : "Dataset"}</th>
                <th className="py-2 pr-4">{ar ? "المُعلَّم" : "Tagged"}</th>
                <th className="py-2 pr-4">{ar ? "المُكتشَف" : "Detected"}</th>
                <th className="py-2 pr-4">{ar ? "الصفوف" : "Rows"}</th>
                <th className="py-2 pr-4">{ar ? "بدون تاريخ" : "No date"}</th>
                <th className="py-2 pr-4">{ar ? "بدون صنف" : "No item"}</th>
                <th className="py-2 pr-4">{ar ? "في النموذج" : "In model"}</th>
              </tr>
            </thead>
            <tbody>
              {perDataset.map((d) => (
                <tr key={d.id} className="border-b border-border/40">
                  <td className="py-2 pr-4 truncate max-w-[280px]">{d.name}</td>
                  <td className="py-2 pr-4"><TypeChip type={d.tagged} ar={ar} /></td>
                  <td className="py-2 pr-4">
                    <TypeChip type={d.resolved} ar={ar} />
                    {d.detection.confidence !== "high" && (
                      <span className="ml-1 text-xs text-muted-foreground">({d.detection.confidence})</span>
                    )}
                  </td>
                  <td className="py-2 pr-4 tabular-nums">{d.rows}</td>
                  <td className="py-2 pr-4 tabular-nums">{d.missingDate}</td>
                  <td className="py-2 pr-4 tabular-nums">{d.missingItem}</td>
                  <td className="py-2 pr-4">
                    {d.inModel
                      ? <CheckCircle2 className="h-4 w-4 text-success" />
                      : <XCircle className="h-4 w-4 text-destructive" />}
                  </td>
                </tr>
              ))}
              {perDataset.length === 0 && (
                <tr><td colSpan={7} className="py-6 text-center text-muted-foreground">{ar ? "لا توجد ملفات" : "No datasets uploaded"}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function fmt(n: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(n);
}

function ModelStat({ label, ok, value }: { label: string; ok: boolean; value: string }) {
  return (
    <div className="rounded-lg border border-border/60 p-3">
      <div className="text-xs text-muted-foreground inline-flex items-center gap-1">
        {ok ? <CheckCircle2 className="h-3.5 w-3.5 text-success" /> : <XCircle className="h-3.5 w-3.5 text-destructive" />}
        {label}
      </div>
      <div className="mt-1 font-semibold tabular-nums text-lg">{value}</div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function TypeChip({ type, ar }: { type: DataType; ar: boolean }) {
  const opt = DATA_TYPE_OPTIONS.find((o) => o.value === type);
  const label = opt ? (ar ? opt.ar : opt.en) : type;
  const tone = type === "other" ? "bg-muted text-muted-foreground" : "bg-primary/10 text-primary";
  return <span className={`inline-flex px-2 py-0.5 rounded-md text-xs ${tone}`}>{label}</span>;
}
