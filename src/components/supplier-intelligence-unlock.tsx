/**
 * Wave 10 · Phase B — Supplier Intelligence Unlock Card.
 *
 * When purchase data is missing, frames the gap as locked supplier
 * intelligence + a quantified procurement savings unlock. Surfaces
 * a "Smart templates" CTA for one-tap upload setup.
 */
import { Link } from "@tanstack/react-router";
import { Lock, ArrowRight, FileSpreadsheet, Truck } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export function SupplierIntelligenceUnlock({
  weeklyImpactSAR,
  show,
}: {
  weeklyImpactSAR?: number;
  /** When false, panel is hidden (purchases already uploaded). */
  show: boolean;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  if (!show) return null;

  const impactCopy = weeklyImpactSAR && weeklyImpactSAR > 0
    ? (ar
        ? `~${weeklyImpactSAR.toLocaleString("ar-SA")} ر.س/أسبوع توفير شراء محتمل`
        : `~SAR ${weeklyImpactSAR.toLocaleString("en-US")}/wk potential procurement savings`)
    : (ar
        ? "توفير شراء 2–3% بعد رفع الفواتير"
        : "2–3% procurement savings once invoices are uploaded");

  return (
    <section
      data-bi="supplier-unlock"
      className="rounded-xl border border-border bg-card/40 p-4 space-y-2"
    >
      <div className="flex items-start gap-3">
        <div className="shrink-0 inline-flex items-center justify-center h-9 w-9 rounded-md bg-muted">
          <Truck className="h-5 w-5 text-muted-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold">
            <Lock className="h-3.5 w-3.5 text-muted-foreground" />
            {ar ? "ذكاء الموردين مقفل" : "Supplier intelligence locked"}
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {ar
              ? "ارفع فواتير الشراء لتفعيل تصنيف الموردين وتنبيهات تباين الأسعار ورؤى التفاوض."
              : "Upload purchase invoices to enable supplier scoring, price-variance alerts, and negotiation insights."}
          </p>
          <p className="text-[11px] mt-1 font-semibold text-foreground">
            💰 {impactCopy}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Link
          to="/ingest"
          className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90"
        >
          {ar ? "ابدأ الفتح" : "Start unlock"}
          <ArrowRight className="h-3 w-3" />
        </Link>
        <Link
          to="/ingest"
          className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-3 py-1 text-[11px] font-semibold hover:bg-muted"
        >
          <FileSpreadsheet className="h-3 w-3" />
          {ar ? "قوالب جاهزة" : "Smart templates"}
        </Link>
      </div>
    </section>
  );
}
