import { useState } from "react";
import {
  Users, TrendingDown, Wallet, Activity, AlertTriangle, Calculator, HelpCircle, Sparkles,
} from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { SEGMENT_META, type VendorScore } from "@/lib/vendor-analytics";
import { useVendorIntelligence } from "@/lib/use-vendor-intelligence";
import { applyDecision } from "@/lib/decisions.functions";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { DataQualityBadge } from "@/components/data-quality-badge";
import {
  BarChart, Bar, Line, ComposedChart, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, ReferenceLine,
} from "recharts";

function fmt(n: number, dp = 0): string {
  return n.toLocaleString(undefined, { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

function segmentBadge(seg: VendorScore["segment"], locale: "ar" | "en") {
  const meta = SEGMENT_META[seg];
  const tone: Record<string, string> = {
    destructive: "bg-destructive/10 text-destructive border-destructive/30",
    success: "bg-[oklch(0.6_0.18_155)]/10 text-[oklch(0.45_0.18_155)] border-[oklch(0.6_0.18_155)]/30",
    muted: "bg-secondary text-muted-foreground border-border",
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${tone[meta.tone] ?? tone.muted}`}>
      {locale === "ar" ? meta.ar : meta.en}
    </span>
  );
}

function RiskCell({ score, breakdown, ar }: { score: number; breakdown: VendorScore["riskBreakdown"]; ar: boolean }) {
  const tone = score >= 70 ? "bg-destructive/15 text-destructive" : score >= 40 ? "bg-warning/20 text-[oklch(0.45_0.14_70)]" : "bg-secondary text-muted-foreground";
  const parts: Array<[string, number, number]> = [
    [ar ? "تأخر الدفع" : "Payment delay", breakdown.paymentDelay, 25],
    [ar ? "كفاءة الخصم" : "Discount inefficiency", breakdown.discountInefficiency, 25],
    [ar ? "تكرار الفواتير" : "Invoice frequency", breakdown.invoiceFrequency, 40],
    [ar ? "تركّز الإنفاق" : "Spend concentration", breakdown.spendConcentration, 10],
  ];
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${tone}`}>
          {score}
          <HelpCircle className="h-3 w-3 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <div className="text-xs font-semibold mb-2">{ar ? "لماذا هذه النتيجة؟" : "Why this score?"}</div>
        <ul className="space-y-2 text-[11px]">
          {parts.map(([label, val, w]) => (
            <li key={label}>
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-muted-foreground">{label} <span className="text-[9px]">({w}%)</span></span>
                <span className="tabular-nums font-semibold">{val}</span>
              </div>
              <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
                <div className="h-full bg-primary" style={{ width: `${val}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

export function VendorIntelligence() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const qc = useQueryClient();
  const apply = useServerFn(applyDecision);

  const [targetPerWeek, setTargetPerWeek] = useState(2);
  const [adminCostPerInvoice, setAdminCostPerInvoice] = useState(15);

  const { vendorAnalysis, consolidation, creditGaps, cashflow, quality, sessionId } = useVendorIntelligence({
    targetPerWeek, adminCostPerInvoice,
  });

  const auditRows = vendorAnalysis.scores.map((s) => ({
    ...s,
    gap: creditGaps.find((g) => g.vendor === s.vendor) ?? null,
  }));

  const promoteSimMut = useMutation({
    mutationFn: async () => apply({
      data: {
        id: "sim:global-consolidation",
        sessionId,
        type: "consolidation",
        title: ar ? `محاكاة: ${targetPerWeek} فاتورة/أسبوع` : `Simulation: ${targetPerWeek} invoices/week`,
        vendor: null,
        action: ar
          ? `طبّق توحيد عام بمعدّل ${targetPerWeek}/أسبوع — وفر ~${fmt(consolidation.totals.savings)} SAR/${consolidation.weeksObserved.toFixed(1)} أسبوع`
          : `Apply global consolidation at ${targetPerWeek}/week — saves ~${fmt(consolidation.totals.savings)} SAR over ${consolidation.weeksObserved.toFixed(1)} weeks`,
        expectedImpact: {
          monthlySavingsSAR: Math.round((consolidation.totals.savings / Math.max(1, consolidation.weeksObserved)) * 4.345),
          marginDeltaPct: consolidation.totals.cogsImpactPct,
          cashFreedSAR: 0,
        },
        tradeoffs: [ar ? "يتطلب تنسيق جدول التسليم مع جميع الموردين" : "Requires coordinating delivery schedules"],
        confidence: quality.confidence,
        sourceWidgets: ["what-if-simulator"],
        baseline: { targetPerWeek, adminCostPerInvoice, weeksObserved: consolidation.weeksObserved },
      },
    }),
    onSuccess: () => {
      toast.success(ar ? "تم رفع المحاكاة كقرار" : "Simulation promoted to decision");
      qc.invalidateQueries({ queryKey: ["decisions-status"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (vendorAnalysis.scores.length === 0 && cashflow.length === 0 && creditGaps.length === 0) return null;

  const forcedVendors = creditGaps.filter((g) => g.flag === "early-forced");
  const stressedWeeks = cashflow.filter((b) => b.stressLevel === "high");
  const monthlySavings = Math.round((consolidation.totals.savings / Math.max(1, consolidation.weeksObserved)) * 4.345);

  return (
    <section className="space-y-5">
      <header className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight inline-flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            {ar ? "ذكاء الموردين والمخاطر المالية" : "Vendor & Financial Risk Intelligence"}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {ar
              ? `مبني على ${vendorAnalysis.scores.length} مورد · ${vendorAnalysis.weeksObserved} أسبوع مرصود`
              : `Built from ${vendorAnalysis.scores.length} vendors · ${vendorAnalysis.weeksObserved} weeks observed`}
          </p>
        </div>
        <DataQualityBadge q={quality} />
      </header>

      {stressedWeeks.length > 0 && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-sm text-destructive">
                {ar
                  ? `ضغط نقدي متوقع: ${stressedWeeks.length} أسبوع (إجمالي ${fmt(stressedWeeks.reduce((s, b) => s + b.outflow, 0))} SAR)`
                  : `Cash stress expected: ${stressedWeeks.length} week(s) totaling ${fmt(stressedWeeks.reduce((s, b) => s + b.outflow, 0))} SAR`}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                {ar ? "أسابيع الضغط:" : "Stress weeks:"} {stressedWeeks.map((w) => w.weekStart).join(" · ")}
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {(["delay-payments", "negotiate-terms", "reduce-purchasing"] as const).map((a) => {
                  const label = ar
                    ? a === "delay-payments" ? "أجّل المدفوعات" : a === "negotiate-terms" ? "تفاوض الشروط" : "خفّض المشتريات"
                    : a === "delay-payments" ? "Delay payments" : a === "negotiate-terms" ? "Negotiate terms" : "Reduce purchasing";
                  return (
                    <button
                      key={a}
                      onClick={() => apply({
                        data: {
                          id: `cash:${a}`,
                          sessionId,
                          type: "cashflow-defense",
                          title: ar ? `دفاع نقدي: ${label}` : `Cashflow defense: ${label}`,
                          vendor: null,
                          action: label,
                          expectedImpact: {
                            monthlySavingsSAR: 0,
                            marginDeltaPct: 0,
                            cashFreedSAR: Math.round(stressedWeeks.reduce((s, b) => s + b.outflow, 0) * 0.15),
                          },
                          tradeoffs: [ar ? "قد يؤثر على العلاقة مع الموردين" : "May strain vendor relationships"],
                          confidence: "medium",
                          sourceWidgets: ["cashflow-forecast", "alert-chip"],
                          baseline: { action: a, stressWeeks: stressedWeeks.map((s) => s.weekStart) },
                        },
                      }).then(() => {
                        toast.success(ar ? "تم التطبيق" : "Applied");
                        qc.invalidateQueries({ queryKey: ["decisions-status"] });
                        qc.invalidateQueries({ queryKey: ["decisions-all"] });
                      }).catch((e: Error) => toast.error(e.message))}
                      className="inline-flex items-center rounded-md border border-destructive/30 bg-card px-2 py-0.5 text-[10px] font-semibold text-destructive hover:bg-destructive/10 transition-colors"
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {vendorAnalysis.scores.length > 0 && (
        <div className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
          <div className="flex items-start justify-between gap-4 flex-wrap mb-4">
            <div>
              <h3 className="font-display text-base font-semibold inline-flex items-center gap-2">
                <Calculator className="h-4 w-4 text-primary" />
                {ar ? "محاكي القرارات (ماذا لو)" : "What-If Simulator"}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {ar ? "اضبط التردد وتكلفة الفاتورة لرؤية الأثر الفوري" : "Tune frequency & per-invoice admin cost to see live impact"}
              </p>
            </div>
            <div className="text-end">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {ar ? "وفر شهري متوقع" : "Projected monthly savings"}
              </div>
              <div className="font-display text-2xl font-bold tabular-nums text-[oklch(0.55_0.18_155)]">
                {fmt(monthlySavings)} SAR
              </div>
              <div className="text-[11px] text-muted-foreground">
                {ar ? "أثر على COGS" : "COGS impact"}: <span className="font-semibold tabular-nums">{consolidation.totals.cogsImpactPct}%</span>
              </div>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium">{ar ? "تردد التوحيد (فواتير/أسبوع)" : "Consolidation frequency (invoices/week)"}</span>
                <span className="font-bold tabular-nums">{targetPerWeek}</span>
              </div>
              <input type="range" min={1} max={7} step={1} value={targetPerWeek} onChange={(e) => setTargetPerWeek(Number(e.target.value))} className="w-full accent-primary" />
            </label>
            <label className="block">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium">{ar ? "تكلفة إدارية لكل فاتورة (SAR)" : "Admin cost per invoice (SAR)"}</span>
                <span className="font-bold tabular-nums">{adminCostPerInvoice}</span>
              </div>
              <input type="range" min={5} max={100} step={5} value={adminCostPerInvoice} onChange={(e) => setAdminCostPerInvoice(Number(e.target.value))} className="w-full accent-primary" />
            </label>
          </div>
          <div className="mt-3 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs">
            {ar
              ? <>تقليل الفواتير إلى <b>{targetPerWeek}/أسبوع</b> يوفّر <b className="tabular-nums">{fmt(monthlySavings)} SAR/شهر</b> (≈ <b className="tabular-nums">{consolidation.totals.savingsPct}%</b> من تكلفة الإدارة)</>
              : <>Reducing invoices to <b>{targetPerWeek}/week</b> saves <b className="tabular-nums">{fmt(monthlySavings)} SAR/month</b> (≈ <b className="tabular-nums">{consolidation.totals.savingsPct}%</b> of admin cost)</>}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-4 text-xs">
            <Stat label={ar ? "فواتير حالياً" : "Current invoices"} value={fmt(consolidation.totals.invoiceCount)} />
            <Stat label={ar ? "بعد التوحيد" : "After consolidation"} value={fmt(consolidation.totals.projectedInvoiceCount)} />
            <Stat label={ar ? "تكلفة إدارية حالية" : "Current admin cost"} value={fmt(consolidation.totals.currentAdminCost)} />
            <Stat label={ar ? "نسبة التوفير" : "Savings %"} value={`${consolidation.totals.savingsPct}%`} tone="success" />
          </div>
          <div className="mt-3 flex justify-end">
            <button
              onClick={() => promoteSimMut.mutate()}
              disabled={promoteSimMut.isPending || consolidation.totals.savings <= 0}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {ar ? "رفع المحاكاة كقرار" : "Promote Simulation to Decision"}
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {auditRows.length > 0 && (
          <div className="rounded-xl border border-border/70 bg-card shadow-card overflow-hidden">
            <div className="px-5 py-3 border-b border-border/60 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold inline-flex items-center gap-2">
                <Activity className="h-4 w-4 text-primary" />
                {ar ? "تدقيق الموردين" : "Vendor Audit"}
              </h3>
              <span className="text-[11px] text-muted-foreground">{auditRows.length}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-secondary/40 text-muted-foreground">
                  <tr>
                    <Th>{ar ? "المورد" : "Vendor"}</Th>
                    <Th align="end">{ar ? "فواتير/أسبوع" : "Inv/wk"}</Th>
                    <Th align="end">{ar ? "خصم %" : "Disc %"}</Th>
                    <Th align="end">{ar ? "فجوة الدفع" : "Gap (d)"}</Th>
                    <Th align="end">{ar ? "خطر" : "Risk"}</Th>
                    <Th>{ar ? "التصنيف" : "Segment"}</Th>
                  </tr>
                </thead>
                <tbody>
                  {auditRows.slice(0, 12).map((r) => (
                    <tr key={r.vendor} className="border-t border-border/40 hover:bg-secondary/20">
                      <Td><span className="font-medium truncate block max-w-[180px]" title={r.vendor}>{r.vendor}</span></Td>
                      <Td align="end" mono>{r.invoicesPerWeek}</Td>
                      <Td align="end" mono>{r.avgDiscountPct}%</Td>
                      <Td align="end" mono>
                        {r.gap ? (
                          <span className={r.gap.flag === "early-forced" ? "text-destructive font-semibold" : ""}>
                            {r.gap.avgGapDays > 0 ? "+" : ""}{r.gap.avgGapDays}
                          </span>
                        ) : "—"}
                      </Td>
                      <Td align="end"><RiskCell score={r.riskScore} breakdown={r.riskBreakdown} ar={ar} /></Td>
                      <Td>{segmentBadge(r.segment, locale)}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {consolidation.rows.length > 0 && (
          <div className="rounded-xl border border-border/70 bg-card shadow-card overflow-hidden">
            <div className="px-5 py-3 border-b border-border/60 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold inline-flex items-center gap-2">
                <TrendingDown className="h-4 w-4 text-primary" />
                {ar ? "فرص التوحيد" : "Consolidation Opportunities"}
              </h3>
              <span className="text-[11px] text-muted-foreground">{consolidation.rows.length}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-secondary/40 text-muted-foreground">
                  <tr>
                    <Th>{ar ? "المورد" : "Vendor"}</Th>
                    <Th align="end">{ar ? "حالي/أسبوع" : "Cur/wk"}</Th>
                    <Th align="end">{ar ? "مقترح/أسبوع" : "Sug/wk"}</Th>
                    <Th align="end">{ar ? "الذكي/أسبوع" : "Smart/wk"}</Th>
                    <Th align="end">{ar ? "وفر إداري" : "Savings"}</Th>
                    <Th align="end">%</Th>
                  </tr>
                </thead>
                <tbody>
                  {consolidation.rows.slice(0, 12).map((r) => {
                    const smart = vendorAnalysis.scores.find((s) => s.vendor === r.vendor)?.suggestedPerWeek ?? r.suggestedPerWeek;
                    return (
                      <tr key={r.vendor} className="border-t border-border/40 hover:bg-secondary/20">
                        <Td><span className="font-medium truncate block max-w-[180px]" title={r.vendor}>{r.vendor}</span></Td>
                        <Td align="end" mono>{r.currentPerWeek}</Td>
                        <Td align="end" mono>{r.suggestedPerWeek}</Td>
                        <Td align="end" mono><span className="text-primary font-semibold">{smart}</span></Td>
                        <Td align="end" mono><span className="text-[oklch(0.5_0.18_155)] font-semibold">{fmt(r.savings)}</span></Td>
                        <Td align="end" mono>{r.savingsPct}%</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        {forcedVendors.length > 0 && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 shadow-card">
            <h3 className="font-display text-sm font-semibold inline-flex items-center gap-2 text-destructive mb-2">
              <AlertTriangle className="h-4 w-4" />
              {ar ? "موردون يفرضون دفعاً مبكراً" : "Vendors forcing early payment"}
            </h3>
            <p className="text-[11px] text-muted-foreground mb-3">
              {ar ? "متوسط فجوة (الدفع − الاستحقاق) أقل من −3 أيام" : "Avg (paid − due) gap < −3 days"}
            </p>
            <ul className="space-y-1.5 text-xs">
              {forcedVendors.slice(0, 6).map((g) => (
                <li key={g.vendor} className="flex items-center justify-between gap-2 border-b border-destructive/15 pb-1.5 last:border-0">
                  <span className="font-medium truncate">{g.vendor}</span>
                  <span className="tabular-nums font-bold text-destructive">{g.avgGapDays} {ar ? "يوم" : "d"}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {cashflow.length > 0 && (
          <div className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
            <h3 className="font-display text-sm font-semibold inline-flex items-center gap-2 mb-3">
              <Wallet className="h-4 w-4 text-primary" />
              {ar ? "توقع التدفق النقدي (٩٠ يوم)" : "Cash Flow Forecast (90 days)"}
            </h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={cashflow}>
                  <XAxis dataKey="weekStart" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} width={50} />
                  <Tooltip contentStyle={{ fontSize: 11, borderRadius: 8 }} />
                  <Bar dataKey="outflow" name={ar ? "تدفق أسبوعي" : "Weekly outflow"}>
                    {cashflow.map((b, i) => (
                      <Cell key={i} fill={b.stressLevel === "high" ? "oklch(0.6 0.2 25)" : b.stressLevel === "medium" ? "oklch(0.7 0.15 70)" : "oklch(0.65 0.15 200)"} />
                    ))}
                  </Bar>
                  <Line type="monotone" dataKey="cumulative" stroke="oklch(0.55 0.18 280)" strokeWidth={2} dot={false} name={ar ? "تراكمي" : "Cumulative"} />
                  <ReferenceLine y={0} stroke="hsl(var(--border))" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "success" }) {
  return (
    <div className="rounded-lg border border-border/60 bg-secondary/30 px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`font-display text-lg font-bold tabular-nums ${tone === "success" ? "text-[oklch(0.55_0.18_155)]" : ""}`}>{value}</div>
    </div>
  );
}
function Th({ children, align }: { children: React.ReactNode; align?: "end" }) {
  return <th className={`px-3 py-2 text-${align ?? "start"} font-semibold text-[10px] uppercase tracking-wider`}>{children}</th>;
}
function Td({ children, align, mono }: { children: React.ReactNode; align?: "end"; mono?: boolean }) {
  return <td className={`px-3 py-2 text-${align ?? "start"} ${mono ? "tabular-nums" : ""}`}>{children}</td>;
}
