import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Brain, Send, Loader2, ChevronDown, ChevronRight, TrendingUp, TrendingDown, ShieldAlert, Network } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { useTr } from "@/lib/text-translator";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { computeCrossIntelligence, type FusedDecision, type DecisionGroup } from "@/lib/cross-intelligence";
import { promoteWave4Decisions, type FusedPromotePayload } from "@/lib/wave4-decisions.functions";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

const SAR = (n: number) => `${Math.round(n).toLocaleString()} SAR`;

const GROUP_ICON: Record<DecisionGroup, React.ComponentType<{ className?: string }>> = {
  revenue: TrendingUp,
  cost: TrendingDown,
  risk: ShieldAlert,
};

export function CrossIntelligencePanel() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";
  const tr = useTr();
  const qc = useQueryClient();
  const promote = useServerFn(promoteWave4Decisions);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const { data: datasets = [] } = useQuery({
    queryKey: ["cross-int-datasets", user?.id],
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

  const { data: capturedSar = 0 } = useQuery({
    queryKey: ["cross-int-captured", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<number> => {
      const { data, error } = await supabase
        .from("decisions")
        .select("expected_impact,execution_status")
        .eq("user_id", user!.id)
        .eq("execution_status", "done");
      if (error) throw error;
      let sum = 0;
      for (const row of data ?? []) {
        const sar = ((row.expected_impact as { sar?: number } | null)?.sar) ?? 0;
        sum += Number(sar) || 0;
      }
      return sum;
    },
  });

  const report = useMemo(() => computeCrossIntelligence(datasets), [datasets]);

  async function handlePromoteAll() {
    if (report.topDecisions.length === 0) return;
    setBusy(true);
    try {
      const payload: FusedPromotePayload[] = report.topDecisions.map((d) => ({
        id: d.id,
        group: d.group,
        entity: d.entity,
        title: d.title,
        action: d.action,
        rationale: d.rationale,
        sarImpact: d.sarImpact,
        priorityScore: d.priorityScore,
        crossSignalWeight: d.crossSignalWeight,
        confidence: d.confidence,
        datasetsUsed: d.datasetsUsed as string[],
        signals: d.signals.map((s) => ({
          kind: s.kind,
          entity: s.entity,
          sarImpact: s.sarImpact,
          message: s.message,
          datasets: s.datasets as string[],
        })),
        localeContext: locale,
      }));
      const res = await promote({ data: { decisions: payload } });
      toast.success(isAr ? `أضيفت ${res.created} قرار ذكي` : `Promoted ${res.created} cross-signal decisions`);
      qc.invalidateQueries({ queryKey: ["decisions"] });
      qc.invalidateQueries({ queryKey: ["cross-int-captured"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  }

  if (!report.hasData) {
    return (
      <section className="rounded-2xl border border-border bg-card p-6">
        <header className="flex items-center gap-2 mb-2">
          <Brain className="h-5 w-5 text-muted-foreground" />
          <h2 className="text-lg font-semibold">{isAr ? "الذكاء المتقاطع" : "Cross-Dataset Intelligence"}</h2>
        </header>
        <p className="text-sm text-muted-foreground">
          {isAr
            ? "ارفع بيانات المبيعات + المشتريات + المصروفات لتفعيل التحليل المتقاطع."
            : "Upload Sales + Purchases + Expenses to activate cross-dataset reasoning."}
        </p>
      </section>
    );
  }

  const totalCapPct = report.totalAddressableSar > 0
    ? (capturedSar / (capturedSar + report.totalAddressableSar)) * 100
    : 0;

  return (
    <section className="rounded-2xl border border-primary/30 bg-card p-6 space-y-4">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Brain className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">{isAr ? "الذكاء المتقاطع — AI CFO" : "Cross-Dataset Intelligence — AI CFO"}</h2>
        </div>
        <Badge variant="outline" className="gap-1">
          <Network className="h-3 w-3" />
          {report.datasetsAvailable.length} {isAr ? "مصدر" : "datasets"}
        </Badge>
      </header>

      {/* Impact summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <ImpactStat
          label={isAr ? "إجمالي الأثر القابل للمعالجة" : "Total Addressable Impact"}
          value={SAR(report.totalAddressableSar)}
          tone="primary"
        />
        <ImpactStat
          label={isAr ? "الأثر المحقق" : "Captured Impact"}
          value={SAR(capturedSar)}
          tone="good"
          sub={`${totalCapPct.toFixed(0)}% ${isAr ? "محقق" : "captured"}`}
        />
        <ImpactStat
          label={isAr ? "قرارات ذكية متاحة" : "Smart decisions ready"}
          value={String(report.topDecisions.length)}
          tone="warn"
          sub={`${report.signals.length} ${isAr ? "إشارة" : "raw signals"}`}
        />
      </div>

      {/* Top decisions grouped */}
      <Tabs defaultValue="all">
        <TabsList>
          <TabsTrigger value="all">{isAr ? "الكل" : "All"} ({report.topDecisions.length})</TabsTrigger>
          <TabsTrigger value="revenue">{isAr ? "الإيراد" : "Revenue"} ({report.byGroup.revenue.length})</TabsTrigger>
          <TabsTrigger value="cost">{isAr ? "التكلفة" : "Cost"} ({report.byGroup.cost.length})</TabsTrigger>
          <TabsTrigger value="risk">{isAr ? "المخاطر" : "Risk"} ({report.byGroup.risk.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="pt-3 space-y-2">
          {report.topDecisions.map((d) => (
            <DecisionRow key={d.id} d={d} open={openId === d.id} onToggle={() => setOpenId(openId === d.id ? null : d.id)} isAr={isAr} />
          ))}
        </TabsContent>
        {(["revenue", "cost", "risk"] as DecisionGroup[]).map((g) => (
          <TabsContent key={g} value={g} className="pt-3 space-y-2">
            {report.byGroup[g].slice(0, 7).map((d) => (
              <DecisionRow key={d.id} d={d} open={openId === d.id} onToggle={() => setOpenId(openId === d.id ? null : d.id)} isAr={isAr} />
            ))}
            {report.byGroup[g].length === 0 && (
              <p className="text-sm text-muted-foreground">{isAr ? "لا قرارات في هذه المجموعة" : "No decisions in this group."}</p>
            )}
          </TabsContent>
        ))}
      </Tabs>

      <div className="flex items-center justify-end border-t border-border pt-3">
        <Button size="sm" onClick={handlePromoteAll} disabled={busy || report.topDecisions.length === 0}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          <span className="ms-2">{isAr ? "إرسال أعلى القرارات إلى اللوحة" : "Push Top Decisions to Board"}</span>
        </Button>
      </div>
    </section>
  );
}

function DecisionRow({ d, open, onToggle, isAr }: { d: FusedDecision; open: boolean; onToggle: () => void; isAr: boolean }) {
  const Icon = GROUP_ICON[d.group];
  const Chevron = open ? ChevronDown : ChevronRight;
  const tr = useTr();
  return (
    <div className="rounded-xl border border-border bg-background/30">
      <button onClick={onToggle} className="w-full flex items-center justify-between p-3 text-left hover:bg-secondary/30 rounded-xl">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <Icon className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
          <div className="min-w-0">
            <div className="font-medium text-sm truncate">{tr(d.title)}</div>
            <div className="text-xs text-muted-foreground truncate">{tr(d.rationale)}</div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 ms-3">
          {d.crossSignalWeight > 1 && (
            <Badge variant="secondary" className="text-xs gap-1">
              <Network className="h-3 w-3" />
              {d.signals.length}×
            </Badge>
          )}
          <div className="text-right">
            <div className="font-semibold text-sm">{SAR(d.sarImpact)}</div>
            <div className="text-xs text-muted-foreground">P{d.priorityScore} · {d.confidence}</div>
          </div>
          <Chevron className="h-4 w-4 text-muted-foreground" />
        </div>
      </button>
      {open && (
        <div className="border-t border-border px-3 py-3 space-y-2 text-sm">
          <div>
            <div className="text-xs font-medium text-muted-foreground mb-1">{isAr ? "الإجراء" : "Action"}</div>
            <div>{tr(d.action)}</div>
          </div>
          <div>
            <div className="text-xs font-medium text-muted-foreground mb-1">{isAr ? "البيانات المستخدمة" : "Datasets used"}</div>
            <div className="flex flex-wrap gap-1">
              {d.datasetsUsed.map((ds) => (
                <Badge key={ds} variant="outline" className="text-xs">{ds}</Badge>
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-muted-foreground mb-1">{isAr ? "الإشارات المكتشفة" : "Signals detected"}</div>
            <ul className="space-y-1">
              {d.signals.map((s, i) => (
                <li key={i} className="text-xs flex items-start gap-2">
                  <span className="text-muted-foreground shrink-0">•</span>
                  <span><span className="font-medium">{s.kind.replace(/_/g, " ")}:</span> {tr(s.message)} <span className="text-muted-foreground">({SAR(s.sarImpact)})</span></span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function ImpactStat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone: "primary" | "good" | "warn" }) {
  const cls = tone === "primary" ? "text-primary" : tone === "good" ? "text-emerald-500" : "text-amber-500";
  return (
    <div className="rounded-xl border border-border bg-background/40 p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-xl font-bold mt-1 ${cls}`}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground mt-1">{sub}</div>}
    </div>
  );
}
