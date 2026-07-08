/**
 * Phase VII · Wave A — Cost Intelligence Activation Panel.
 *
 * Guides the user through closing the COGS coverage gap so the readiness gate
 * can flip from yellow → green. Surfaces only when coverage is incomplete.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { PackageOpen, ArrowRight, CheckCircle2, Circle } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { useDashFilters } from "@/lib/dashboard-context";
import { supabase } from "@/integrations/supabase/client";
import { useProfitTrust } from "@/lib/use-profit-trust";
import { computeCostCoverage } from "@/lib/cost-coverage";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

const SAR = (n: number) => `${Math.round(n).toLocaleString()} SAR`;

export function CostActivationPanel() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { user } = useAuth();
  const { activeSessionId, sessionEpoch } = useDashFilters();
  const trust = useProfitTrust();

  const { data: datasets = [] } = useQuery({
    queryKey: ["cost-activation-datasets", user?.id, activeSessionId, sessionEpoch],
    enabled: !!user,
    queryFn: async (): Promise<DatasetRecord[]> => {
      let q = supabase
        .from("datasets")
        .select("id,name,created_at,summary,parsed_data,source_priority,source_system")
        .is("deleted_at", null);
      if (activeSessionId) q = q.eq("analysis_session_id", activeSessionId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });

  const coverage = useMemo(() => computeCostCoverage(datasets), [datasets]);

  // Hide once everything is in place.
  if (coverage.coveragePct >= 70 && trust.cogsCoverage >= 0.7) return null;

  const checklist = [
    {
      done: trust.completeness.details.sales.present,
      en: "Sales / revenue per item",
      ar: "المبيعات / الإيراد لكل صنف",
    },
    {
      done: trust.completeness.details.purchases.present,
      en: "Supplier purchase invoices",
      ar: "فواتير المشتريات من الموردين",
    },
    {
      done: trust.completeness.details.cogs_linkage.present,
      en: "Recipes / item-level costs",
      ar: "وصفات / تكلفة على مستوى الصنف",
    },
    {
      done: trust.completeness.details.expenses.present,
      en: "Operating expenses (OPEX)",
      ar: "المصروفات التشغيلية",
    },
  ];

  const pct = Math.round(coverage.coveragePct);
  const barTone =
    pct >= 70 ? "bg-[oklch(0.6_0.18_155)]" : pct >= 40 ? "bg-amber-500" : "bg-destructive";

  const doneCount = checklist.filter((c) => c.done).length;
  const missionPct = Math.round((doneCount / checklist.length) * 100);

  return (
    <section className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-5 space-y-4">
      <header className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <PackageOpen className="h-5 w-5 text-amber-600 dark:text-amber-400" />
          <div>
            <h3 className="font-display text-base font-semibold">
              {ar ? "مهمة: تفعيل ذكاء التكاليف" : "Mission: Activate Cost Intelligence"}
            </h3>
            <div className="text-[10px] uppercase tracking-wider text-amber-700 dark:text-amber-300 mt-0.5">
              {ar
                ? `الخطوة ${doneCount} من ${checklist.length} · ${missionPct}٪ · المكافأة: +40٪ قرارات تسعير`
                : `Step ${doneCount} of ${checklist.length} · ${missionPct}% · Reward: +40% pricing decisions unlocked`}
            </div>
          </div>
        </div>
        <Link
          to="/ingest"
          className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90"
        >
          {ar ? "أكمل الخطوة التالية" : "Complete next step"}
          <ArrowRight className="h-3 w-3" />
        </Link>
      </header>

      <p className="text-xs text-muted-foreground">
        {ar
          ? "قرارات التسعير والهامش مقفلة حتى تصل تغطية التكلفة إلى 70% على الأصناف المُباعة."
          : "Pricing & margin decisions stay locked until cost coverage on sold SKUs reaches 70%."}
      </p>

      {/* Coverage bar */}
      <div>
        <div className="flex items-center justify-between text-[11px] mb-1">
          <span className="font-semibold">{ar ? "تغطية تكلفة الأصناف" : "SKU cost coverage"}</span>
          <span className="tabular-nums font-semibold">
            {coverage.skusWithCost} / {coverage.totalSkus} · {pct}%
          </span>
        </div>
        <div className="h-2 rounded-full bg-background overflow-hidden">
          <div className={`h-full ${barTone} transition-all`} style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
      </div>

      {/* Guided checklist */}
      <ul className="grid gap-1.5 md:grid-cols-2">
        {checklist.map((row, i) => (
          <li key={i} className="flex items-center gap-2 text-[12px]">
            {row.done ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-[oklch(0.5_0.18_155)] shrink-0" />
            ) : (
              <Circle className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            )}
            <span className={row.done ? "text-muted-foreground line-through" : ""}>
              {ar ? row.ar : row.en}
            </span>
          </li>
        ))}
      </ul>

      {/* Top revenue SKUs missing cost */}
      {coverage.missingTopSkus.length > 0 && (
        <div className="rounded-lg border border-amber-500/30 bg-background/40 p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300 mb-2">
            {ar ? "أصناف تحتاج تكلفة (الأعلى مبيعات)" : "Top sellers missing a cost"}
          </div>
          <ul className="space-y-1 text-[12px]">
            {coverage.missingTopSkus.slice(0, 5).map((s) => (
              <li key={s.sku} className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">{s.sku}</span>
                <span className="tabular-nums text-muted-foreground shrink-0">{SAR(s.soldRevenue)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
