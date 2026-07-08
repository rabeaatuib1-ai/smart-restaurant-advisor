import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState, useEffect } from "react";
import { toast } from "sonner";
import { Send, Sparkles, FlaskConical, TrendingUp, TrendingDown, BookOpenCheck, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { useTr } from "@/lib/text-translator";
import { aggregate, type DatasetRecord } from "@/lib/dataset-aggregator";
import {
  parseSimCommand, applySimulation, originalSnapshot, describeCommand,
  type SimulatedKpis, type SimCommand,
} from "@/lib/simulation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/simulate")({
  head: () => ({ meta: [{ title: "What-If Simulator — Smart Advisor" }] }),
  component: SimulatePage,
});

interface ChatTurn {
  id: string;
  kind: "user" | "system" | "result" | "error";
  text?: string;
  cmd?: SimCommand;
  before?: SimulatedKpis;
  after?: SimulatedKpis;
}

function fmtMoney(n: number) { return n.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 }); }
function fmtPct(n: number) { return `${n.toFixed(1)}%`; }

function SimulatePage() {
  const { locale, t } = useI18n();
  const tr = useTr();
  const { user } = useAuth();
  const qc = useQueryClient();
  const ar = locale === "ar";
  const [input, setInput] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [logging, setLogging] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { data: datasets = [] } = useQuery({
    queryKey: ["datasets-full", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<DatasetRecord[]> => {
      const { data, error } = await supabase
        .from("datasets")
        .select("id,name,created_at,summary,parsed_data,source_priority,source_system")
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });

  const baseKpis = useMemo(() => aggregate(datasets, { from: null, branchId: "all" }), [datasets]);

  const introText = ar
    ? `أنا التوأم الرقمي لأعمالك. لديك ${baseKpis.datasetCount} مجموعة بيانات وإيراد إجمالي ${fmtMoney(baseKpis.revenue)}. جرّب: /simulate: increase price by 5%`
    : `I'm your business digital twin. You have ${baseKpis.datasetCount} datasets with ${fmtMoney(baseKpis.revenue)} total revenue. Try: /simulate: increase price by 5%`;

  useEffect(() => {
    if (turns.length === 0 && baseKpis.datasetCount > 0) {
      setTurns([{
        id: "intro",
        kind: "system",
        text: introText,
      }]);
    } else if (turns.some((turn) => turn.id === "intro")) {
      setTurns((current) => current.map((turn) => turn.id === "intro" ? { ...turn, text: introText } : turn));
    }
  }, [baseKpis.datasetCount, introText, turns.length]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [turns]);

  function runCommand(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const tid = crypto.randomUUID();
    setTurns((t) => [...t, { id: `${tid}-u`, kind: "user", text: trimmed }]);

    if (baseKpis.datasetCount === 0) {
      setTurns((t) => [...t, { id: `${tid}-e`, kind: "error", text: ar ? "لا توجد بيانات. ارفع ملفًا أولاً." : "No data. Upload a file first." }]);
      return;
    }

    if (!trimmed.toLowerCase().startsWith("/simulate")) {
      setTurns((t) => [...t, {
        id: `${tid}-e`, kind: "error",
        text: ar
          ? "استخدم الأمر: /simulate: increase price by 5%  ·  /simulate: reduce cost by 10%  ·  /simulate: reduce waste by 20%"
          : "Use: /simulate: increase price by 5%  ·  /simulate: reduce cost by 10%  ·  /simulate: reduce waste by 20%",
      }]);
      return;
    }

    const cmd = parseSimCommand(trimmed);
    if (!cmd) {
      setTurns((t) => [...t, { id: `${tid}-e`, kind: "error", text: ar ? "تعذّر فهم الأمر. مثال: /simulate: increase price by 5%" : "Couldn't parse command. Example: /simulate: increase price by 5%" }]);
      return;
    }

    const before = originalSnapshot(baseKpis);
    const after = applySimulation(baseKpis, cmd);
    setTurns((t) => [...t, { id: `${tid}-r`, kind: "result", cmd, before, after }]);
  }

  async function logScenario(turn: ChatTurn) {
    if (!turn.cmd || !turn.before || !turn.after || !user) return;
    setLogging(turn.id);
    try {
      const labels = ar
        ? { revenue: "الإيراد", cost: "التكلفة", profit: "الربح", grossMarginPct: "الهامش", foodCostRatioPct: "نسبة التكلفة" }
        : { revenue: "Revenue", cost: "Cost", profit: "Profit", grossMarginPct: "Margin", foodCostRatioPct: "COGS %" };
      const payload = {
        locale,
        labels,
        command: turn.cmd.raw,
        variable: turn.cmd.variable,
        op: turn.cmd.op,
        pct: turn.cmd.pct,
        before: turn.before,
        after: turn.after,
        before_labeled: Object.fromEntries(Object.entries(labels).map(([k, lbl]) => [lbl, (turn.before as unknown as Record<string, number>)[k]])),
        after_labeled: Object.fromEntries(Object.entries(labels).map(([k, lbl]) => [lbl, (turn.after as unknown as Record<string, number>)[k]])),
        delta_profit: turn.after.profit - turn.before.profit,
        delta_margin_pts: turn.after.grossMarginPct - turn.before.grossMarginPct,
      };
      const { error } = await supabase.from("business_journal").insert({
        user_id: user.id,
        entry_type: "simulation",
        title: describeCommand(turn.cmd, locale),
        description: ar ? "سيناريو محاكاة محفوظ في دفتر القرارات" : "Saved what-if scenario to business journal",
        locale_context: locale,
        payload: JSON.parse(JSON.stringify(payload)),
      });
      if (error) throw error;
      await supabase.from("audit_logs").insert({
        user_id: user.id, action: "simulation_logged", entity_type: "simulation",
        metadata: JSON.parse(JSON.stringify({ command: turn.cmd.raw, delta_profit: payload.delta_profit })),
      });
      toast.success(ar ? "تم حفظ السيناريو في دفتر الأعمال" : "Scenario saved to Business Journal");
      qc.invalidateQueries({ queryKey: ["journal"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setLogging(null);
    }
  }

  const examples = ar
    ? ["/simulate: increase price by 5%", "/simulate: reduce cost by 10%", "/simulate: reduce waste by 20%"]
    : ["/simulate: increase price by 5%", "/simulate: reduce cost by 10%", "/simulate: reduce waste by 20%"];

  return (
    <div className="container mx-auto px-4 py-8 max-w-3xl">
      <div className="mb-6">
        <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1 flex items-center gap-1.5">
          <FlaskConical className="h-3.5 w-3.5" /> {ar ? "محرك التوأم الرقمي" : "Digital Twin Engine"}
        </div>
        <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight">
          {ar ? "محاكاة 'ماذا لو'" : "What-If Simulation"}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {ar
            ? "أدخل أمر /simulate لاستكشاف أثر القرارات قبل تنفيذها."
            : "Enter a /simulate command to explore decision impact before execution."}
        </p>
        {baseKpis.datasetCount > 0 && baseKpis.cost === 0 && (
          <div className="mt-3 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-[oklch(0.45_0.14_70)]">
            {ar
              ? "تنبيه: التكلفة الفعلية غير محمّلة — النتائج تُعرض كـ \"إسقاطات\" بناءً على بيانات جزئية ولا يُعتمد عليها لاتخاذ قرار."
              : "Heads-up: no actual cost data — results are shown as “projections” based on partial data and are not decision-grade."}
          </div>
        )}
      </div>


      <div className="rounded-xl border border-border/70 bg-card shadow-card overflow-hidden">
        <div ref={scrollRef} className="h-[480px] overflow-y-auto p-5 space-y-4">
          {turns.length === 0 && (
            <div className="text-center py-12 text-sm text-muted-foreground">
              {ar ? "ارفع بيانات لبدء المحاكاة" : "Upload data to start simulating"}
            </div>
          )}
          {turns.map((tn) => <Turn key={tn.id} turn={tn} onLog={logScenario} logging={logging === tn.id} ar={ar} t={t} tr={tr} />)}
        </div>

        <form
          className="border-t border-border bg-secondary/20 p-3 flex gap-2"
          onSubmit={(e) => { e.preventDefault(); runCommand(input); setInput(""); }}
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={ar ? "/simulate: increase price by 5%" : "/simulate: increase price by 5%"}
            className="flex-1"
            dir="ltr"
          />
          <Button type="submit" size="icon"><Send className="h-4 w-4" /></Button>
        </form>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <span className="text-xs text-muted-foreground self-center me-1">{ar ? "جرّب:" : "Try:"}</span>
        {examples.map((ex) => (
          <button
            key={ex}
            onClick={() => runCommand(ex)}
            className="text-[11px] font-mono rounded-md border border-border bg-card px-2 py-1 hover:bg-secondary transition-colors"
          >
            {ex}
          </button>
        ))}
      </div>
    </div>
  );
}

function Turn({
  turn, onLog, logging, ar, t, tr,
}: {
  turn: ChatTurn;
  onLog: (t: ChatTurn) => void;
  logging: boolean;
  ar: boolean;
  t: (k: Parameters<ReturnType<typeof useI18n>["t"]>[0]) => string;
  tr: (text: unknown) => string;
}) {
  if (turn.kind === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-lg bg-primary text-primary-foreground px-3 py-2 font-mono text-xs">{turn.text}</div>
      </div>
    );
  }
  if (turn.kind === "system") {
    return (
      <div className="flex items-start gap-2">
        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><Sparkles className="h-4 w-4" /></span>
        <div className="text-sm text-muted-foreground leading-relaxed">{tr(turn.text)}</div>
      </div>
    );
  }
  if (turn.kind === "error") {
    return (
      <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{tr(turn.text)}</div>
    );
  }
  const { before, after, cmd } = turn;
  if (!before || !after || !cmd) return null;
  const dProfit = after.profit - before.profit;
  const dMargin = after.grossMarginPct - before.grossMarginPct;
  const positive = dProfit >= 0;

  return (
    <div className="rounded-lg border border-border bg-background overflow-hidden">
      <div className="bg-secondary/40 border-b border-border px-4 py-2 flex items-center gap-2">
        <FlaskConical className="h-4 w-4 text-primary" />
        <span className="font-semibold text-sm">{describeCommand(cmd, ar ? "ar" : "en")}</span>
        <Badge variant={positive ? "default" : "destructive"} className="ms-auto text-[10px]">
          {positive ? "+" : ""}{fmtMoney(dProfit)} {t("sim_profit_badge")}
        </Badge>
      </div>
      <div className="grid grid-cols-2 divide-x divide-border">
        <SnapshotCol title={t("sim_original_state")} snap={before} tone="muted" t={t} />
        <SnapshotCol title={t("sim_simulated_state")} snap={after} tone="primary" t={t} />
      </div>
      <div className="border-t border-border bg-card px-4 py-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5 text-sm flex-wrap">
          {positive ? <TrendingUp className="h-4 w-4 text-[oklch(0.55_0.14_155)]" /> : <TrendingDown className="h-4 w-4 text-destructive" />}
          <span className="font-medium">
            <span dir="ltr" className="inline-block">Δ</span> {t("sim_delta_profit").replace(/^Δ\s*/, "")}: <b className={positive ? "text-[oklch(0.55_0.14_155)]" : "text-destructive"}>{positive ? "+" : ""}{fmtMoney(dProfit)}</b>
          </span>
          <span className="text-muted-foreground">·</span>
          <span className="font-medium">
            <span dir="ltr" className="inline-block">Δ</span> {t("sim_delta_margin").replace(/^Δ\s*/, "")}: <b className={dMargin >= 0 ? "text-[oklch(0.55_0.14_155)]" : "text-destructive"}>{dMargin >= 0 ? "+" : ""}{dMargin.toFixed(1)}pt</b>
          </span>
        </div>
        <Button size="sm" variant="outline" onClick={() => onLog(turn)} disabled={logging} className="ms-auto gap-1.5">
          {logging ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BookOpenCheck className="h-3.5 w-3.5" />}
          {t("sim_save_journal")}
        </Button>
      </div>
    </div>
  );
}

function SnapshotCol({
  title, snap, tone, t,
}: {
  title: string;
  snap: SimulatedKpis;
  tone: "muted" | "primary";
  t: (k: Parameters<ReturnType<typeof useI18n>["t"]>[0]) => string;
}) {
  return (
    <div className={`p-4 ${tone === "primary" ? "bg-primary/[0.03]" : ""}`}>
      <div className={`text-[10px] uppercase tracking-wider font-bold mb-2 ${tone === "primary" ? "text-primary" : "text-muted-foreground"}`}>{title}</div>
      <dl className="space-y-1.5 text-xs">
        <Row k={t("sim_revenue")} v={fmtMoney(snap.revenue)} />
        <Row k={t("sim_cost")} v={fmtMoney(snap.cost)} />
        <Row k={t("sim_profit")} v={fmtMoney(snap.profit)} bold />
        <Row k={t("sim_margin")} v={fmtPct(snap.grossMarginPct)} />
        <Row k={t("sim_cogs")} v={fmtPct(snap.foodCostRatioPct)} />
      </dl>
    </div>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-muted-foreground">{k}</dt>
      <dd dir="ltr" className={`tabular-nums ${bold ? "font-bold" : "font-medium"}`}>{v}</dd>
    </div>
  );
}
