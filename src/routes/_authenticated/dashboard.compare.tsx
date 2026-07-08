import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, TrendingUp, TrendingDown, Minus, FileDown } from "lucide-react";
import { z } from "zod";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { aggregate, type DatasetRecord, type PersonaKpis } from "@/lib/dataset-aggregator";

const searchSchema = z.object({
  a: z.string().optional(),
  b: z.string().optional(),
});

export const Route = createFileRoute("/_authenticated/dashboard/compare")({
  head: () => ({ meta: [{ title: "Compare Analyses — Smart Advisor" }] }),
  validateSearch: (s: Record<string, unknown>) => searchSchema.parse(s),
  component: ComparePage,
  errorComponent: ({ error }) => (
    <div className="container mx-auto p-6 text-sm text-destructive">{error.message}</div>
  ),
  notFoundComponent: () => <div className="container mx-auto p-6">Not found.</div>,
});

interface SessionRow { id: string; name: string; created_at: string; status: string }
interface InsightLite {
  id: string; title: string; priority: string; priority_score: number | null;
  framework_category: string | null; recommendation: string | null;
}

function fmtMoney(n: number) {
  return n.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}
function fmtPct(n: number) { return `${n.toFixed(1)}%`; }
function fmtNum(n: number) { return n.toLocaleString(); }
function diffStr(a: number, b: number, fmt: (n: number) => string) {
  const d = b - a;
  const pct = a === 0 ? (b === 0 ? 0 : 100) : (d / Math.abs(a)) * 100;
  const sign = d > 0 ? "+" : "";
  return `${sign}${fmt(d)} (${sign}${pct.toFixed(1)}%)`;
}

function useSessionData(sessionId: string | undefined) {
  const { user } = useAuth();
  const datasetsQ = useQuery({
    queryKey: ["compare-datasets", user?.id, sessionId],
    enabled: !!user && !!sessionId,
    queryFn: async (): Promise<DatasetRecord[]> => {
      const { data, error } = await supabase
        .from("datasets")
        .select("id,name,created_at,summary,parsed_data,source_priority,source_system")
        .is("deleted_at", null)
        .eq("analysis_session_id", sessionId!);
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });
  const insightsQ = useQuery({
    queryKey: ["compare-insights", user?.id, sessionId],
    enabled: !!user && !!sessionId,
    queryFn: async (): Promise<InsightLite[]> => {
      const { data, error } = await supabase
        .from("insights")
        .select("id,title,priority,priority_score,framework_category,recommendation")
        .is("deleted_at", null)
        .eq("analysis_session_id", sessionId!)
        .order("priority_score", { ascending: false, nullsFirst: false })
        .limit(20);
      if (error) throw error;
      return (data ?? []) as unknown as InsightLite[];
    },
  });
  const kpis: PersonaKpis = aggregate(datasetsQ.data ?? [], { from: null, branchId: "all" });
  return { kpis, insights: insightsQ.data ?? [], loading: datasetsQ.isLoading || insightsQ.isLoading };
}

function ComparePage() {
  const { locale, t, dir } = useI18n();
  const { user } = useAuth();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const ar = locale === "ar";
  const arrow = dir === "rtl" ? "rotate-180" : "";

  const { data: sessions = [] } = useQuery({
    queryKey: ["compare-sessions", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<SessionRow[]> => {
      const { data, error } = await supabase
        .from("analysis_sessions")
        .select("id,name,created_at,status")
        .neq("status", "deleted")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
  });

  const aId = search.a;
  const bId = search.b;
  const sessionA = sessions.find((s) => s.id === aId) ?? null;
  const sessionB = sessions.find((s) => s.id === bId) ?? null;

  const a = useSessionData(aId);
  const b = useSessionData(bId);

  const setSel = (key: "a" | "b", val: string) => {
    navigate({ to: "/dashboard/compare", search: (prev: { a?: string; b?: string }) => ({ ...prev, [key]: val || undefined }) });
  };

  const ready = !!aId && !!bId;

  async function exportPdf() {
    if (!ready) return;
    const [{ default: jsPDF }, autoTableMod] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
    ]);
    const autoTable = (autoTableMod as { default: (doc: unknown, opts: unknown) => void }).default;
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const nameA = sessionA?.name ?? "Analysis A";
    const nameB = sessionB?.name ?? "Analysis B";

    doc.setFontSize(16);
    doc.text("Analysis Comparison Report", 40, 50);
    doc.setFontSize(10);
    doc.setTextColor(120);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 40, 68);
    doc.text(`A: ${nameA}`, 40, 84);
    doc.text(`B: ${nameB}`, 40, 98);
    doc.setTextColor(0);

    const rows: [string, string, string, string][] = [
      ["Revenue", fmtMoney(a.kpis.revenue), fmtMoney(b.kpis.revenue), diffStr(a.kpis.revenue, b.kpis.revenue, fmtMoney)],
      ["Net Profit", fmtMoney(a.kpis.profit), fmtMoney(b.kpis.profit), diffStr(a.kpis.profit, b.kpis.profit, fmtMoney)],
      ["Gross Margin", fmtPct(a.kpis.grossMarginPct), fmtPct(b.kpis.grossMarginPct), diffStr(a.kpis.grossMarginPct, b.kpis.grossMarginPct, fmtPct)],
      ["COGS Ratio", fmtPct(a.kpis.foodCostRatioPct), fmtPct(b.kpis.foodCostRatioPct), diffStr(a.kpis.foodCostRatioPct, b.kpis.foodCostRatioPct, fmtPct)],
      ["Waste Cost", fmtMoney(a.kpis.wasteCost), fmtMoney(b.kpis.wasteCost), diffStr(a.kpis.wasteCost, b.kpis.wasteCost, fmtMoney)],
      ["Waste Rate", fmtPct(a.kpis.wasteRatePct), fmtPct(b.kpis.wasteRatePct), diffStr(a.kpis.wasteRatePct, b.kpis.wasteRatePct, fmtPct)],
      ["Units Sold", fmtNum(a.kpis.quantity), fmtNum(b.kpis.quantity), diffStr(a.kpis.quantity, b.kpis.quantity, fmtNum)],
      ["Active SKUs", fmtNum(a.kpis.uniqueItems), fmtNum(b.kpis.uniqueItems), diffStr(a.kpis.uniqueItems, b.kpis.uniqueItems, fmtNum)],
    ];

    autoTable(doc, {
      startY: 120,
      head: [["Metric", `A: ${nameA}`, `B: ${nameB}`, "Difference (B−A)"]],
      body: rows,
      styles: { fontSize: 9, cellPadding: 6 },
      headStyles: { fillColor: [30, 30, 40], textColor: 255 },
      columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" } },
    });

    const otherTitlesB = new Set(b.insights.map((i) => i.title));
    const otherTitlesA = new Set(a.insights.map((i) => i.title));
    const insightRowsA = a.insights.map((i) => [
      i.priority.toUpperCase(),
      i.priority_score != null ? `${i.priority_score}/10` : "—",
      otherTitlesB.has(i.title) ? "" : "UNIQUE",
      `${i.title}${i.recommendation ? `\n${i.recommendation}` : ""}`,
    ]);
    const insightRowsB = b.insights.map((i) => [
      i.priority.toUpperCase(),
      i.priority_score != null ? `${i.priority_score}/10` : "—",
      otherTitlesA.has(i.title) ? "" : "UNIQUE",
      `${i.title}${i.recommendation ? `\n${i.recommendation}` : ""}`,
    ]);

    const insightTable = (title: string, rows: string[][]) => {
      const docAny = doc as unknown as { lastAutoTable?: { finalY: number } };
      let y = (docAny.lastAutoTable?.finalY ?? 120) + 28;
      if (y > 720) { doc.addPage(); y = 50; }
      doc.setFontSize(12);
      doc.text(title, 40, y);
      autoTable(doc, {
        startY: y + 8,
        head: [["Priority", "Score", "Tag", "Insight"]],
        body: rows.length ? rows : [["—", "—", "—", "No insights"]],
        styles: { fontSize: 8, cellPadding: 5, valign: "top" },
        headStyles: { fillColor: [60, 60, 80], textColor: 255 },
        columnStyles: { 0: { cellWidth: 55 }, 1: { cellWidth: 45 }, 2: { cellWidth: 55 }, 3: { cellWidth: "auto" } },
      });
    };

    insightTable(`Insights — ${nameA}`, insightRowsA);
    insightTable(`Insights — ${nameB}`, insightRowsB);

    const safe = (s: string) => s.replace(/[^a-z0-9-_]+/gi, "_").slice(0, 30);
    doc.save(`comparison_${safe(nameA)}_vs_${safe(nameB)}.pdf`);
  }

  return (
    <div className="container mx-auto px-4 py-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">{t("compare_sessions")}</div>
          <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight">
            {ar ? "مقارنة جنباً إلى جنب" : "Side-by-side comparison"}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={exportPdf} size="sm" disabled={!ready}>
            <FileDown className="h-4 w-4" />
            {ar ? "تصدير PDF" : "Export PDF"}
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/dashboard">
              <ArrowLeft className={`h-4 w-4 ${arrow}`} />
              {t("back_to_dashboard")}
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <SessionPicker label={t("session_a")} value={aId ?? ""} onChange={(v) => setSel("a", v)} sessions={sessions} otherId={bId} />
        <SessionPicker label={t("session_b")} value={bId ?? ""} onChange={(v) => setSel("b", v)} sessions={sessions} otherId={aId} />
      </div>

      {!ready ? (
        <div className="rounded-xl border border-dashed border-border bg-card/40 p-12 text-center text-sm text-muted-foreground">
          {t("compare_pick")}
        </div>
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="font-display text-lg font-semibold">{t("kpi_comparison")}</h2>
            <div className="rounded-xl border border-border/70 bg-card overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-secondary/30 text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="text-start px-4 py-3">{ar ? "المؤشر" : "Metric"}</th>
                    <th className="text-end px-4 py-3 truncate max-w-[200px]">{sessionA?.name ?? t("session_a")}</th>
                    <th className="text-end px-4 py-3 truncate max-w-[200px]">{sessionB?.name ?? t("session_b")}</th>
                    <th className="text-end px-4 py-3">{t("difference")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  <KpiRow label={ar ? "الإيراد" : "Revenue"} a={a.kpis.revenue} b={b.kpis.revenue} fmt={fmtMoney} goodUp />
                  <KpiRow label={ar ? "صافي الربح" : "Net Profit"} a={a.kpis.profit} b={b.kpis.profit} fmt={fmtMoney} goodUp />
                  <KpiRow label={ar ? "هامش الربح" : "Gross Margin"} a={a.kpis.grossMarginPct} b={b.kpis.grossMarginPct} fmt={fmtPct} goodUp />
                  <KpiRow label={ar ? "نسبة COGS" : "COGS Ratio"} a={a.kpis.foodCostRatioPct} b={b.kpis.foodCostRatioPct} fmt={fmtPct} goodUp={false} />
                  <KpiRow label={ar ? "تكلفة الهدر" : "Waste Cost"} a={a.kpis.wasteCost} b={b.kpis.wasteCost} fmt={fmtMoney} goodUp={false} />
                  <KpiRow label={ar ? "نسبة الهدر" : "Waste Rate"} a={a.kpis.wasteRatePct} b={b.kpis.wasteRatePct} fmt={fmtPct} goodUp={false} />
                  <KpiRow label={ar ? "الوحدات المباعة" : "Units Sold"} a={a.kpis.quantity} b={b.kpis.quantity} fmt={fmtNum} goodUp />
                  <KpiRow label={ar ? "أصناف نشطة" : "Active SKUs"} a={a.kpis.uniqueItems} b={b.kpis.uniqueItems} fmt={fmtNum} goodUp />
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="font-display text-lg font-semibold">{t("insights_comparison")}</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <InsightColumn title={sessionA?.name ?? t("session_a")} insights={a.insights} otherTitles={new Set(b.insights.map((i) => i.title))} />
              <InsightColumn title={sessionB?.name ?? t("session_b")} insights={b.insights} otherTitles={new Set(a.insights.map((i) => i.title))} />
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function SessionPicker({
  label, value, onChange, sessions, otherId,
}: {
  label: string; value: string; onChange: (v: string) => void;
  sessions: SessionRow[]; otherId?: string;
}) {
  return (
    <label className="block rounded-xl border border-border/70 bg-card p-4">
      <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-transparent border border-border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
      >
        <option value="">—</option>
        {sessions.map((s) => (
          <option key={s.id} value={s.id} disabled={s.id === otherId}>
            {s.name} · {new Date(s.created_at).toLocaleDateString()}
            {s.status === "archived" ? " (archived)" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}

function KpiRow({
  label, a, b, fmt, goodUp,
}: { label: string; a: number; b: number; fmt: (n: number) => string; goodUp: boolean }) {
  const diff = b - a;
  const pct = a === 0 ? (b === 0 ? 0 : 100) : (diff / Math.abs(a)) * 100;
  const isZero = Math.abs(diff) < 1e-9;
  const positive = diff > 0;
  const isGood = isZero ? null : (positive === goodUp);
  const tone = isGood === null ? "text-muted-foreground" : isGood ? "text-[oklch(0.45_0.14_155)]" : "text-destructive";
  const Icon = isZero ? Minus : positive ? TrendingUp : TrendingDown;
  return (
    <tr>
      <td className="px-4 py-3 font-medium">{label}</td>
      <td className="px-4 py-3 text-end tabular-nums">{fmt(a)}</td>
      <td className="px-4 py-3 text-end tabular-nums">{fmt(b)}</td>
      <td className={`px-4 py-3 text-end tabular-nums ${tone}`}>
        <span className="inline-flex items-center gap-1.5 justify-end">
          <Icon className="h-3.5 w-3.5" />
          <span className="font-semibold">{positive ? "+" : ""}{fmt(diff)}</span>
          {!isZero && <span className="text-[11px] opacity-80">({positive ? "+" : ""}{pct.toFixed(1)}%)</span>}
        </span>
      </td>
    </tr>
  );
}

function InsightColumn({
  title, insights, otherTitles,
}: { title: string; insights: InsightLite[]; otherTitles: Set<string> }) {
  return (
    <div className="rounded-xl border border-border/70 bg-card p-5">
      <h3 className="font-display font-semibold mb-3 truncate">{title}</h3>
      {insights.length === 0 ? (
        <p className="text-sm text-muted-foreground">—</p>
      ) : (
        <ul className="space-y-3">
          {insights.map((i) => {
            const unique = !otherTitles.has(i.title);
            return (
              <li key={i.id} className={`rounded-lg border p-3 ${unique ? "border-primary/40 bg-primary/5" : "border-border/60"}`}>
                <div className="flex items-start gap-2 mb-1.5">
                  <Badge variant={i.priority === "high" ? "destructive" : "secondary"} className="text-[10px] shrink-0">
                    {i.priority}
                  </Badge>
                  {unique && <Badge variant="outline" className="text-[10px] shrink-0 border-primary/40 text-primary">UNIQUE</Badge>}
                  {i.priority_score != null && <span className="ms-auto text-[11px] font-semibold tabular-nums text-muted-foreground">{i.priority_score}/10</span>}
                </div>
                <p className="text-sm font-medium leading-snug">{i.title}</p>
                {i.recommendation && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{i.recommendation}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// Hint to satisfy unused import warning for ArrowRight in some bundlers
void ArrowRight;
