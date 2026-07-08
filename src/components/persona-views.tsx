import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell, Legend,
} from "recharts";
import { DollarSign, TrendingUp, TrendingDown, Percent, Trash2, ShoppingBag, Activity, Wallet, Receipt, Boxes, Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { useDashFilters } from "@/lib/dashboard-context";
import { usePersona, type Persona } from "@/lib/persona";
import { aggregate, type DatasetRecord, type PersonaKpis } from "@/lib/dataset-aggregator";
import { computeProfitability, type CogsEstimate } from "@/lib/profitability";
import { deriveProfitTrust, inferCostBasis, COST_BASIS_LABELS } from "@/lib/profit-gate";
import { analyzeWasteLeakage } from "@/lib/waste-leakage";
import { hypothesizePurchaseSalesGap, shouldShowHypotheses } from "@/lib/hypothesis-engine";
import { ActionCardsPanel } from "@/components/action-cards";
import { DecisionGradeBadge } from "@/components/decision-grade-badge";
import { HypothesisPanel } from "@/components/hypothesis-panel";
import { ExecutiveBrief } from "@/components/executive-brief";

interface WasteSignal {
  cost: number;
  ratePct: number;
  estimated: boolean;
  report: ReturnType<typeof analyzeWasteLeakage> | null;
}

function useWasteSignal(): WasteSignal {
  const { user } = useAuth();
  const { activeSessionId, sessionEpoch } = useDashFilters();
  const { data: datasets = [] } = useQuery({
    queryKey: ["waste-signal-datasets", user?.id, activeSessionId, sessionEpoch],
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
  return useMemo(() => {
    const report = analyzeWasteLeakage(datasets);
    return {
      cost: report.totalLossSar,
      ratePct: report.lossRatePct,
      estimated: !!report.isEstimated,
      report,
    };
  }, [datasets]);
}

function fmtMoney(n: number) {
  return n.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}
function fmtPct(n: number) { return `${n.toFixed(1)}%`; }
function fmtNum(n: number) { return n.toLocaleString(); }

function usePersonaData(): PersonaKpis {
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
  return useMemo(() => aggregate(datasets, { from: fromDate, branchId }), [datasets, fromDate, branchId]);
}

function useProfitTrust() {
  const { user } = useAuth();
  const { fromDate, branchId, activeSessionId, sessionEpoch } = useDashFilters();
  const { data: datasets = [] } = useQuery({
    queryKey: ["profit-trust-datasets", user?.id, activeSessionId, sessionEpoch],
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
  return useMemo(() => {
    const result = computeProfitability(datasets, estimates, { from: fromDate, branchId });
    return deriveProfitTrust(result);
  }, [datasets, estimates, fromDate, branchId]);
}

function Kpi({ icon, label, value, sub, tone = "default", masked = false, maskedHint, estimated = false, estimatedHint }: {
  icon: React.ReactNode; label: string; value: string; sub?: string;
  tone?: "default" | "good" | "warn" | "bad";
  masked?: boolean; maskedHint?: string;
  estimated?: boolean; estimatedHint?: string;
}) {
  const ring = tone === "good" ? "ring-1 ring-[oklch(0.55_0.14_155)]/30"
    : tone === "warn" ? "ring-1 ring-warning/30"
    : tone === "bad" ? "ring-1 ring-destructive/30" : "";
  return (
    <div className={`rounded-xl border border-border/70 bg-card p-5 shadow-card ${ring}`}>
      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary/10 text-primary">{icon}</span>
        <span className="flex-1">{label}</span>
        {estimated && !masked && (
          <span className="rounded border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-[9px] font-semibold text-[oklch(0.45_0.14_70)]" title={estimatedHint}>
            ⚑ EST
          </span>
        )}
      </div>
      <div
        className={`mt-3 font-display text-2xl font-bold tracking-tight tabular-nums ${masked ? "blur-[4px] select-none opacity-60" : ""}`}
        title={masked ? maskedHint : estimatedHint}
      >
        {masked ? "— —" : value}
      </div>
      {masked && maskedHint && <div className="mt-1 text-[10px] text-amber-600 dark:text-amber-400">{maskedHint}</div>}
      {!masked && estimated && estimatedHint && <div className="mt-1 text-[10px] text-amber-600 dark:text-amber-400">{estimatedHint}</div>}
      {!masked && !estimated && sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function EmptyState({ label }: { label: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-card/40 p-8 text-center text-sm text-muted-foreground">
      {label}
    </div>
  );
}

function ChartCard({ title, children, h = 260 }: { title: string; children: React.ReactNode; h?: number }) {
  return (
    <div className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
      <h3 className="font-display text-base font-semibold mb-3">{title}</h3>
      <div style={{ height: h }}>
        <ResponsiveContainer width="100%" height="100%">{children as any}</ResponsiveContainer>
      </div>
    </div>
  );
}

const tooltipStyle = { background: "var(--color-card)", border: "1px solid var(--color-border)", borderRadius: 8, fontSize: 12 };

/* ─────────── CEO VIEW — Strategic KPIs, Net Profit trend, Proactive alerts ─────────── */
export function CeoView() {
  const { locale } = useI18n();
  const k = usePersonaData();
  const trust = useProfitTrust();
  const waste = useWasteSignal();
  const ar = locale === "ar";
  const profitHint = ar ? "غير متاح — بيانات COGS ناقصة" : "Not available — incomplete COGS data";
  const wasteHint = ar ? "تقديري — ارفع كميات لكل صنف" : "Estimated — upload per-item quantities";
  // Unified waste display: prefer the leakage estimator (covers aggregate
  // purchases-minus-sales) so the KPI never silently shows 0 when purchases
  // clearly exceed sales.
  const wasteCost = waste.cost > 0 ? waste.cost : k.wasteCost;
  const wasteRate = waste.ratePct > 0 ? waste.ratePct : k.wasteRatePct;
  const basis = inferCostBasis({ hasActualCogs: k.hasActualCogs, byDataType: k.byDataType });
  const basisMeta = COST_BASIS_LABELS[basis];
  const basisSub = ar ? basisMeta.ar : basisMeta.en;
  const basisHint = ar ? basisMeta.hint_ar : basisMeta.hint_en;

  const hypotheses = hypothesizePurchaseSalesGap(waste.report);
  const showHypotheses = shouldShowHypotheses(hypotheses);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="font-display text-sm font-semibold text-muted-foreground uppercase tracking-wider">
          {ar ? "نظرة الرئيس التنفيذي" : "Executive Snapshot"}
        </h2>
        <DecisionGradeBadge grade={trust.decisionGrade} />
      </div>

      <ExecutiveBrief trust={trust} waste={waste} hypotheses={hypotheses} />

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Kpi icon={<DollarSign className="h-4 w-4" />} label={ar ? "إجمالي الإيراد" : "Total Revenue"} value={fmtMoney(k.revenue)} sub={`${k.datasetCount} ${ar ? "مجموعة بيانات" : "datasets"}`} />
        <Kpi icon={<TrendingUp className="h-4 w-4" />} label={ar ? "صافي الربح" : "Net Profit"} value={fmtMoney(k.profit)} sub={fmtPct(k.grossMarginPct) + (ar ? " هامش" : " margin")} tone={k.profit >= 0 ? "good" : "bad"} masked={trust.isProfitHidden} maskedHint={profitHint} />
        <Kpi icon={<Percent className="h-4 w-4" />} label={ar ? "نسبة COGS" : "COGS Ratio"} value={fmtPct(k.foodCostRatioPct)} sub={basisSub} tone={k.foodCostRatioPct > 35 ? "bad" : k.foodCostRatioPct > 30 ? "warn" : "good"} masked={trust.isProfitHidden} maskedHint={profitHint} estimated={basis !== "accrual"} estimatedHint={basisHint} />
        <Kpi
          icon={<Trash2 className="h-4 w-4" />}
          label={ar ? "تكلفة الهدر" : "Waste Cost"}
          value={fmtMoney(wasteCost)}
          sub={
            waste.report?.estimatedRange
              ? `~${Math.round(waste.report.estimatedRange.lowSar / 1000)}K–${Math.round(waste.report.estimatedRange.highSar / 1000)}K SAR/mo`
              : fmtPct(wasteRate)
          }
          tone={wasteRate > 5 ? "bad" : "good"}
          estimated={waste.estimated}
          estimatedHint={wasteHint}
        />
      </div>

      {showHypotheses && hypotheses && <HypothesisPanel set={hypotheses} />}



      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {k.timeseries.length > 0 ? (
            <ChartCard title={ar ? "اتجاه صافي الربح" : "Net Profit Trend"}>
              <AreaChart data={k.timeseries} margin={{ left: -20, right: 8, top: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="profitFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.4} />
                    <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
                <YAxis tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
                <Tooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="profit" stroke="var(--color-primary)" strokeWidth={2} fill="url(#profitFill)" />
              </AreaChart>
            </ChartCard>
          ) : <EmptyState label={ar ? "لا توجد بيانات زمنية بعد" : "No time-series data yet"} />}
        </div>
        <ActionCardsPanel />
      </div>
    </div>
  );
}

/* ─────────── FINANCE VIEW — Balance, Trial, COGS breakdown ─────────── */
export function FinanceView() {
  const { locale } = useI18n();
  const k = usePersonaData();
  const trust = useProfitTrust();
  const ar = locale === "ar";
  const profitHint = ar ? "غير متاح — بيانات COGS ناقصة" : "Not available — incomplete COGS data";
  const basis = inferCostBasis({ hasActualCogs: k.hasActualCogs, byDataType: k.byDataType });
  const basisMeta = COST_BASIS_LABELS[basis];
  const basisHint = ar ? basisMeta.hint_ar : basisMeta.hint_en;
  const waste = useWasteSignal();
  const unifiedWaste = waste.cost > 0 ? waste.cost : k.wasteCost;
  const trial = [
    { label: ar ? "الإيراد (دائن)" : "Revenue (Credit)", value: k.revenue, kind: "credit" as const },
    { label: ar ? "تكلفة المبيعات (مدين)" : "COGS (Debit)", value: k.cost, kind: "debit" as const },
    { label: ar ? "هدر / فاقد (مدين)" : "Waste (Debit)", value: unifiedWaste, kind: "debit" as const },
    { label: ar ? "إجمالي الربح" : "Gross Profit", value: k.profit, kind: "balance" as const },
  ];
  const cogsBreakdown = [
    { name: ar ? "تكلفة المبيعات المباشرة" : "Direct COGS", value: k.cost || 1 },
    { name: ar ? "هدر تشغيلي" : "Operational Waste", value: unifiedWaste || 0 },
  ].filter((x) => x.value > 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Kpi icon={<Wallet className="h-4 w-4" />} label={ar ? "الإيراد المعترف به" : "Recognized Revenue"} value={fmtMoney(k.revenue)} />
        <Kpi icon={<Receipt className="h-4 w-4" />} label={ar ? "إجمالي COGS" : "Total COGS"} value={fmtMoney(k.cost)} sub={`${fmtPct(k.foodCostRatioPct)} · ${ar ? basisMeta.ar : basisMeta.en}`} masked={trust.isProfitHidden} maskedHint={profitHint} estimated={basis !== "accrual"} estimatedHint={basisHint} />
        <Kpi icon={<TrendingUp className="h-4 w-4" />} label={ar ? "هامش إجمالي" : "Gross Margin"} value={fmtPct(k.grossMarginPct)} tone={k.grossMarginPct >= 60 ? "good" : k.grossMarginPct >= 50 ? "warn" : "bad"} masked={trust.isProfitHidden} maskedHint={profitHint} />
        <Kpi icon={<TrendingDown className="h-4 w-4" />} label={ar ? "صافي الربح" : "Net Profit"} value={fmtMoney(k.profit)} tone={k.profit >= 0 ? "good" : "bad"} masked={trust.isProfitHidden} maskedHint={profitHint} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
          <h3 className="font-display text-base font-semibold mb-3">{ar ? "ميزان المراجعة" : "Trial Balance"}</h3>
          <table className="w-full text-sm">
            <thead className="text-xs uppercase tracking-wider text-muted-foreground border-b border-border">
              <tr><th className="text-start py-2">{ar ? "الحساب" : "Account"}</th><th className="text-end py-2">{ar ? "القيمة" : "Amount"}</th></tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {trial.map((row) => (
                <tr key={row.label}>
                  <td className="py-2.5">
                    <span className="block">{row.label}</span>
                    <span className={`text-[10px] uppercase tracking-wider ${row.kind === "credit" ? "text-[oklch(0.55_0.14_155)]" : row.kind === "debit" ? "text-destructive" : "text-primary"}`}>{row.kind}</span>
                  </td>
                  <td className="py-2.5 text-end font-semibold tabular-nums">{fmtMoney(row.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {cogsBreakdown.length > 0 ? (
          <ChartCard title={ar ? "تفصيل تكلفة المبيعات" : "COGS Breakdown"}>
            <PieChart>
              <Pie data={cogsBreakdown} dataKey="value" innerRadius={50} outerRadius={90} paddingAngle={2}>
                {cogsBreakdown.map((_, i) => <Cell key={i} fill={`var(--color-chart-${(i % 5) + 1})`} />)}
              </Pie>
              <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              <Tooltip contentStyle={tooltipStyle} />
            </PieChart>
          </ChartCard>
        ) : <EmptyState label={ar ? "لا توجد بيانات تكلفة بعد" : "No cost data yet"} />}
      </div>

      {k.timeseries.length > 0 && (
        <ChartCard title={ar ? "الإيراد مقابل التكلفة" : "Revenue vs Cost"}>
          <LineChart data={k.timeseries} margin={{ left: -20, right: 8, top: 8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
            <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
            <YAxis tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line type="monotone" dataKey="revenue" stroke="var(--color-chart-1)" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="cost" stroke="var(--color-chart-2)" strokeWidth={2} dot={false} />
          </LineChart>
        </ChartCard>
      )}

      <ActionCardsPanel />
    </div>
  );
}

/* ─────────── OPERATIONS / BRANCH VIEW — Daily perf, menu, waste ─────────── */
export function OperationsView({ persona }: { persona: Persona }) {
  const { locale } = useI18n();
  const k = usePersonaData();
  const waste = useWasteSignal();
  const ar = locale === "ar";
  const title = persona === "branch_manager"
    ? (ar ? "أداء الفرع" : "Branch Performance")
    : (ar ? "العمليات اليومية" : "Daily Operations");
  const wasteHint = ar ? "تقديري — ارفع كميات لكل صنف" : "Estimated — upload per-item quantities";
  const wasteCost = waste.cost > 0 ? waste.cost : k.wasteCost;
  const wasteRate = waste.ratePct > 0 ? waste.ratePct : k.wasteRatePct;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Store className="h-4 w-4" />
        <span className="font-medium text-foreground">{title}</span>
      </div>

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Kpi icon={<ShoppingBag className="h-4 w-4" />} label={ar ? "الوحدات المباعة" : "Units Sold"} value={fmtNum(k.quantity)} />
        <Kpi icon={<Boxes className="h-4 w-4" />} label={ar ? "أصناف نشطة" : "Active SKUs"} value={fmtNum(k.uniqueItems)} />
        <Kpi icon={<Activity className="h-4 w-4" />} label={ar ? "إيراد الفترة" : "Period Revenue"} value={fmtMoney(k.revenue)} />
        <Kpi
          icon={<Trash2 className="h-4 w-4" />}
          label={ar ? "الهدر" : "Waste"}
          value={fmtMoney(wasteCost)}
          sub={fmtPct(wasteRate)}
          tone={wasteRate > 5 ? "bad" : "good"}
          estimated={waste.estimated}
          estimatedHint={wasteHint}
        />
      </div>


      <div className="grid gap-4 lg:grid-cols-2">
        {k.timeseries.length > 0 ? (
          <ChartCard title={ar ? "المبيعات اليومية" : "Daily Sales"}>
            <BarChart data={k.timeseries} margin={{ left: -20, right: 8, top: 8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
              <YAxis tick={{ fontSize: 11 }} stroke="var(--color-muted-foreground)" />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="revenue" fill="var(--color-primary)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ChartCard>
        ) : <EmptyState label={ar ? "لا توجد مبيعات يومية بعد" : "No daily sales yet"} />}

        <div className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
          <h3 className="font-display text-base font-semibold mb-3">{ar ? "أعلى الأصناف مبيعاً" : "Top-Selling Items"}</h3>
          {k.topItems.length === 0 ? (
            <p className="text-sm text-muted-foreground">—</p>
          ) : (
            <ul className="divide-y divide-border/60 -my-1">
              {k.topItems.map((it, i) => (
                <li key={it.item} className="flex items-center justify-between py-2.5 gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-secondary text-secondary-foreground text-xs font-semibold">{i + 1}</span>
                    <span className="text-sm truncate">{it.item}</span>
                  </div>
                  <div className="flex flex-col items-end shrink-0">
                    <span className="text-sm font-semibold tabular-nums">{fmtMoney(it.revenue)}</span>
                    <span className="text-[10px] text-muted-foreground">{fmtNum(it.quantity)} {ar ? "وحدة" : "units"}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <ActionCardsPanel />
    </div>
  );
}

export function PersonaView() {
  const { effectivePersona } = usePersona();
  if (effectivePersona === "ceo") return <CeoView />;
  if (effectivePersona === "finance") return <FinanceView />;
  return <OperationsView persona={effectivePersona} />;
}
