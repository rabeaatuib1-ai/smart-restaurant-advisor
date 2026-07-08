import { useVendorIntelligence } from "@/lib/use-vendor-intelligence";
import { ImpactTracker } from "@/components/impact-tracker";
import { StrategyToggle } from "@/components/strategy-toggle";
import { TopActions } from "@/components/top-actions";
import { DecisionDrift } from "@/components/decision-drift";
import { ScenarioLab } from "@/components/scenario-lab";
import { BenchmarkBar } from "@/components/benchmark-bar";
import { useI18n } from "@/lib/i18n";

export function DashboardIntelligenceHeader() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const intel = useVendorIntelligence();
  const monthlySavings = Math.round((intel.consolidation.totals.savings / Math.max(1, intel.consolidation.weeksObserved)) * 4.345);
  const cogsPct = intel.totalSpend > 0 && intel.allRows.length > 0
    ? (intel.allRows.reduce((s, r) => s + (r.procurement ?? r.cost ?? 0), 0) /
       Math.max(1, intel.allRows.reduce((s, r) => s + (r.revenue ?? 0), 0))) * 100
    : 0;
  const invoicesPerWeek = intel.vendorAnalysis.scores.reduce((s, v) => s + v.invoicesPerWeek, 0);
  const avgDiscount = intel.vendorAnalysis.scores.length > 0
    ? intel.vendorAnalysis.scores.reduce((s, v) => s + v.avgDiscountPct, 0) / intel.vendorAnalysis.scores.length
    : 0;
  const vendorCount = intel.vendorAnalysis.scores.length;

  return (
    <div className="space-y-4">
      <ImpactTracker realizedYTD={intel.cumulative.realizedYTD} projectedAnnual={intel.cumulative.projectedAnnual} />

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="text-xs text-muted-foreground">
          {ar ? "وضع الاستراتيجية:" : "Strategy mode:"}
        </div>
        <StrategyToggle value={intel.strategyMode} />
      </div>

      {intel.autoApply.length > 0 && (
        <div className="rounded-xl border border-primary/40 bg-primary/5 p-3 text-xs">
          <div className="font-semibold mb-1">
            {ar ? "وضع التلقائي — قرارات جاهزة للتطبيق التلقائي" : "Autopilot — decisions ready for auto-apply"}
          </div>
          <ul className="space-y-0.5 ps-3 list-disc text-muted-foreground">
            {intel.autoApply.slice(0, 5).map((d) => (
              <li key={d.id}><span className="font-medium text-foreground">{d.title}</span> — +{d.expectedImpact.monthlySavingsSAR.toLocaleString()} SAR/mo</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <TopActions actions={intel.topActions} sessionId={intel.sessionId} />
        <DecisionDrift drift={intel.drift} />
      </div>

      {vendorCount > 0 && (
        <section className="rounded-xl border border-border/70 bg-card p-4 shadow-card">
          <h3 className="font-display text-sm font-semibold mb-3">
            {ar ? "مقارنة بمعايير القطاع" : "Industry Benchmarks"}
          </h3>
          <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
            {cogsPct > 0 && <BenchmarkBar kpi="cogs_pct" value={cogsPct} />}
            {avgDiscount > 0 && <BenchmarkBar kpi="avg_discount_pct" value={avgDiscount} />}
            <BenchmarkBar kpi="vendor_count" value={vendorCount} />
            {invoicesPerWeek > 0 && <BenchmarkBar kpi="invoices_per_week" value={invoicesPerWeek} />}
          </div>
        </section>
      )}

      {intel.vendorAnalysis.scores.length > 0 && (
        <ScenarioLab
          sessionId={intel.sessionId}
          current={{
            targetPerWeek: 2,
            adminCostPerInvoice: 15,
            monthlySavingsSAR: monthlySavings,
            cogsImpactPct: intel.consolidation.totals.cogsImpactPct,
          }}
        />
      )}
    </div>
  );
}
