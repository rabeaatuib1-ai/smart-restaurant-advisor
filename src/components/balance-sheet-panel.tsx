import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Wallet, Loader2, Send, TrendingDown, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { analyzeBalanceSheet, type BalanceSheetFact } from "@/lib/balance-sheet";
import { promoteWave3Proposals, type Wave3Proposal } from "@/lib/wave3-decisions.functions";
import { useTr } from "@/lib/text-translator";

const SAR = (n: number) =>
  `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 0 })} SAR`;

export function BalanceSheetPanel() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const tr = useTr();
  const isAr = locale === "ar";
  const qc = useQueryClient();
  const promote = useServerFn(promoteWave3Proposals);
  const [busy, setBusy] = useState(false);

  const { data: facts = [] } = useQuery({
    queryKey: ["balance-sheet-facts", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<BalanceSheetFact[]> => {
      const { data, error } = await supabase
        .from("financial_facts")
        .select("account_code,description,amount_sar,period,meta")
        .eq("user_id", user!.id)
        .eq("kind", "balance_sheet");
      if (error) throw error;
      return (data ?? []) as unknown as BalanceSheetFact[];
    },
  });

  const report = useMemo(() => analyzeBalanceSheet(facts), [facts]);

  async function handlePromote() {
    if (!report.latest || !report.liabilityPressureFlag) return;
    setBusy(true);
    try {
      const r = report.latest.ratios;
      const proposals: Wave3Proposal[] = [];
      if (r.current !== null && r.current < 1) {
        proposals.push({
          type: "liquidity_risk",
          title: isAr ? "ضغط سيولة — النسبة الجارية أقل من 1" : "Liquidity pressure — current ratio < 1",
          action: isAr
            ? "أعد جدولة الالتزامات قصيرة الأجل أو حرّر سيولة من الذمم."
            : "Reschedule short-term liabilities or accelerate receivable collection.",
          rationale: `Current ratio ${r.current.toFixed(2)} → working capital ${SAR(r.workingCapital)}.`,
          sarImpact: Math.abs(r.workingCapital),
          confidence: "high",
          source: "balance_sheet",
          sourceKey: `${report.latest.period}:current_ratio`,
          localeContext: locale,
        });
      }
      if (r.debtToEquity !== null && r.debtToEquity > 2) {
        proposals.push({
          type: "liquidity_risk",
          title: isAr ? "رفع مالي مرتفع" : "High leverage — debt/equity > 2",
          action: isAr ? "خفّض الالتزامات أو أعد هيكلة رأس المال." : "Reduce liabilities or recapitalize.",
          rationale: `D/E ${r.debtToEquity.toFixed(2)}.`,
          sarImpact: report.latest.buckets.totalLiabilities - report.latest.buckets.equity * 2,
          confidence: "medium",
          source: "balance_sheet",
          sourceKey: `${report.latest.period}:debt_to_equity`,
          localeContext: locale,
        });
      }
      const res = await promote({ data: { proposals } });
      toast.success(isAr ? `أضيفت ${res.created} قرار` : `Promoted ${res.created} decisions`);
      qc.invalidateQueries({ queryKey: ["decisions"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  }

  if (!report.hasData || !report.latest) {
    return (
      <section className="rounded-2xl border border-border bg-card p-6">
        <header className="flex items-center gap-2 mb-2">
          <Wallet className="h-5 w-5 text-muted-foreground" />
          <h2 className="text-lg font-semibold">{tr("Balance Sheet Intelligence")}</h2>
        </header>
        <p className="text-sm text-muted-foreground">
          {tr("Upload a Balance Sheet to activate liquidity and leverage analysis.")}
        </p>
      </section>
    );
  }

  const { ratios: r, buckets: b } = report.latest;
  const wcTrend = report.workingCapitalTrend;
  const wcDir = wcTrend.length >= 2 ? wcTrend[wcTrend.length - 1].value - wcTrend[wcTrend.length - 2].value : 0;

  return (
    <section className="rounded-2xl border border-border bg-card p-6 space-y-4">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Wallet className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">{tr("Balance Sheet Intelligence")}</h2>
          <Badge variant="outline" className="ms-2">{report.latest.period}</Badge>
        </div>
        {report.liabilityPressureFlag && (
          <Badge variant="destructive">{tr("Liability pressure")}</Badge>
        )}
      </header>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Ratio label={tr("Current ratio")} value={r.current} good={(v) => v >= 1.5} warn={(v) => v >= 1} />
        <Ratio label={tr("Quick ratio")} value={r.quick} good={(v) => v >= 1} warn={(v) => v >= 0.7} />
        <Ratio label={tr("Cash ratio")} value={r.cash} good={(v) => v >= 0.5} warn={(v) => v >= 0.2} />
        <Ratio label={tr("Debt/Equity")} value={r.debtToEquity} good={(v) => v < 1} warn={(v) => v < 2} invert />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-border">
        <Stat label={tr("Working capital")} value={SAR(r.workingCapital)} icon={wcDir >= 0 ? TrendingUp : TrendingDown} />
        <Stat label={tr("Total assets")} value={SAR(b.totalAssets)} />
        <Stat label={tr("Total liabilities")} value={SAR(b.totalLiabilities)} />
      </div>

      {report.liabilityPressureFlag && (
        <div className="flex items-center justify-end border-t border-border pt-3">
          <Button size="sm" onClick={handlePromote} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span className="ms-2">{tr("Send to Decision Board")}</span>
          </Button>
        </div>
      )}
    </section>
  );
}

function Ratio({ label, value, good, warn, invert }: { label: string; value: number | null; good: (v: number) => boolean; warn: (v: number) => boolean; invert?: boolean }) {
  const display = value === null ? "—" : value.toFixed(2);
  let tone: "good" | "warn" | "bad" = "warn";
  if (value !== null) {
    if (good(value)) tone = invert ? "good" : "good";
    else if (warn(value)) tone = "warn";
    else tone = "bad";
  }
  const cls = tone === "bad" ? "text-destructive" : tone === "warn" ? "text-amber-500" : "text-emerald-500";
  return (
    <div className="rounded-xl border border-border bg-background/40 p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-xl font-semibold mt-1 ${cls}`}>{display}</div>
    </div>
  );
}

function Stat({ label, value, icon: Icon }: { label: string; value: string; icon?: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="rounded-xl border border-border bg-background/40 p-3 flex items-center justify-between">
      <div>
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="text-lg font-semibold mt-1">{value}</div>
      </div>
      {Icon && <Icon className="h-5 w-5 text-muted-foreground" />}
    </div>
  );
}
