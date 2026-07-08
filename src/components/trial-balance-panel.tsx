import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ScaleIcon, AlertTriangle, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { analyzeTrialBalance, type TrialBalanceFact } from "@/lib/trial-balance";
import { promoteWave3Proposals, type Wave3Proposal } from "@/lib/wave3-decisions.functions";
import { useTr } from "@/lib/text-translator";

const SAR = (n: number) =>
  `${n >= 0 ? "" : "−"}${Math.abs(n).toLocaleString(undefined, { maximumFractionDigits: 0 })} SAR`;

export function TrialBalancePanel() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const tr = useTr();
  const isAr = locale === "ar";
  const qc = useQueryClient();
  const promote = useServerFn(promoteWave3Proposals);
  const [busy, setBusy] = useState(false);

  const { data: facts = [], isLoading } = useQuery({
    queryKey: ["trial-balance-facts", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<TrialBalanceFact[]> => {
      const { data, error } = await supabase
        .from("financial_facts")
        .select("account_code,description,amount_sar,period,meta")
        .eq("user_id", user!.id)
        .eq("kind", "trial_balance");
      if (error) throw error;
      return (data ?? []) as unknown as TrialBalanceFact[];
    },
  });

  const report = useMemo(() => analyzeTrialBalance(facts), [facts]);

  async function handlePromote() {
    if (report.topRisks.length === 0) return;
    setBusy(true);
    try {
      const proposals: Wave3Proposal[] = report.topRisks.map((r) => ({
        type: "financial_anomaly",
        title: `${isAr ? "شذوذ محاسبي" : "Accounting anomaly"} — ${r.account}`,
        action: isAr
          ? `راجع حساب ${r.description ?? r.account} في ${r.period} (z=${r.zScore.toFixed(1)}).`
          : `Review ${r.description ?? r.account} for ${r.period} (z=${r.zScore.toFixed(1)}).`,
        rationale: `Period ${r.period} amount ${SAR(r.amount)} vs historical mean ${SAR(r.mean)}.`,
        sarImpact: r.sarImpact,
        confidence: r.severity === "high" ? "high" : r.severity === "medium" ? "medium" : "low",
        source: "trial_balance",
        sourceKey: `${r.account}:${r.period}`,
        localeContext: locale,
      }));
      const res = await promote({ data: { proposals } });
      toast.success(isAr ? `أضيفت ${res.created} قرار` : `Promoted ${res.created} decisions`);
      qc.invalidateQueries({ queryKey: ["decisions"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setBusy(false); }
  }

  if (isLoading) return null;

  if (!report.hasData) {
    return (
      <section className="rounded-2xl border border-border bg-card p-6">
        <header className="flex items-center gap-2 mb-2">
          <ScaleIcon className="h-5 w-5 text-muted-foreground" />
          <h2 className="text-lg font-semibold">{tr("Trial Balance Intelligence")}</h2>
        </header>
        <p className="text-sm text-muted-foreground">
          {tr("Upload a Trial Balance to enable accounting anomaly detection.")}
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-6 space-y-4">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ScaleIcon className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold">{tr("Trial Balance Intelligence")}</h2>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{tr(`${report.accountCount} accounts`)}</span>
          <span>·</span>
          <span>{tr(`${report.periods.length} periods`)}</span>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Kpi label={tr("Unbalanced periods")} value={String(report.unbalancedPeriods.length)} tone={report.unbalancedPeriods.length > 0 ? "bad" : "good"} />
        <Kpi label={tr("Anomalous accounts")} value={String(report.accountAnomalies.length)} tone={report.accountAnomalies.length > 0 ? "warn" : "good"} />
        <Kpi label={tr("Unstable accounts")} value={String(report.unbalancedAccounts.length)} tone={report.unbalancedAccounts.length > 0 ? "warn" : "good"} />
      </div>

      <Tabs defaultValue="anomalies">
        <TabsList>
          <TabsTrigger value="anomalies">{tr("Anomalies")}</TabsTrigger>
          <TabsTrigger value="balance">{tr("Balance")}</TabsTrigger>
          <TabsTrigger value="unstable">{tr("Unstable")}</TabsTrigger>
        </TabsList>
        <TabsContent value="anomalies" className="space-y-2 pt-3">
          {report.accountAnomalies.length === 0 && (
            <p className="text-sm text-muted-foreground">{tr("No anomalies detected.")}</p>
          )}
          {report.accountAnomalies.slice(0, 10).map((a, i) => (
            <div key={i} className="flex items-center justify-between border-b border-border/50 py-2 text-sm">
              <div>
                <div className="font-medium">{a.description ?? a.account} <span className="text-xs text-muted-foreground">· {a.period}</span></div>
                <div className="text-xs text-muted-foreground">z={a.zScore.toFixed(2)} · {tr("mean")} {SAR(a.mean)}</div>
              </div>
              <div className="text-right">
                <div className="font-semibold">{SAR(a.amount)}</div>
                <Badge variant={a.severity === "high" ? "destructive" : "secondary"}>{tr(a.severity)}</Badge>
              </div>
            </div>
          ))}
        </TabsContent>
        <TabsContent value="balance" className="space-y-2 pt-3">
          {report.balanceChecks.map((b) => (
            <div key={b.period} className="flex items-center justify-between border-b border-border/50 py-2 text-sm">
              <span className="font-medium">{b.period}</span>
              <span className="text-xs text-muted-foreground">{tr("Debit")} {SAR(b.debits)} · {tr("Credit")} {SAR(b.credits)}</span>
              <Badge variant={b.balanced ? "secondary" : "destructive"}>
                {b.balanced ? tr("balanced") : SAR(b.diff)}
              </Badge>
            </div>
          ))}
        </TabsContent>
        <TabsContent value="unstable" className="space-y-2 pt-3">
          {report.unbalancedAccounts.length === 0 && (
            <p className="text-sm text-muted-foreground">{tr("All accounts stable.")}</p>
          )}
          {report.unbalancedAccounts.slice(0, 10).map((u) => (
            <div key={u.account} className="flex items-center justify-between border-b border-border/50 py-2 text-sm">
              <div>
                <div className="font-medium">{u.description ?? u.account}</div>
                <div className="text-xs text-muted-foreground">{u.flips} {tr("sign flips")}</div>
              </div>
              <div className="font-semibold">{SAR(u.sarImpact)}</div>
            </div>
          ))}
        </TabsContent>
      </Tabs>

      {report.topRisks.length > 0 && (
        <div className="flex items-center justify-between border-t border-border pt-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <AlertTriangle className="h-4 w-4" />
            {tr("Total impact:")} {SAR(report.topRisks.reduce((s, r) => s + r.sarImpact, 0))}
          </div>
          <Button size="sm" onClick={handlePromote} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span className="ms-2">{tr("Send to Decision Board")}</span>
          </Button>
        </div>
      )}
    </section>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone: "good" | "warn" | "bad" }) {
  const ring = tone === "bad" ? "ring-destructive/40" : tone === "warn" ? "ring-amber-500/40" : "ring-emerald-500/30";
  return (
    <div className={`rounded-xl border border-border bg-background/40 p-3 ring-1 ${ring}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold mt-1">{value}</div>
    </div>
  );
}
