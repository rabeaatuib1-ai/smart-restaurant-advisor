import { Coins } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export function ImpactTracker({ realizedYTD, projectedAnnual }: { realizedYTD: number; projectedAnnual: number }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  if (realizedYTD === 0 && projectedAnnual === 0) return null;
  return (
    <div className="rounded-xl border border-primary/30 bg-gradient-to-r from-primary/10 via-card to-[oklch(0.55_0.18_155)]/10 px-4 py-3 flex items-center justify-between gap-4 flex-wrap">
      <div className="flex items-center gap-2 min-w-0">
        <Coins className="h-5 w-5 text-primary shrink-0" />
        <div className="min-w-0">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
            {ar ? "أثر القرارات التراكمي" : "Cumulative decision impact"}
          </div>
          <div className="font-display text-sm font-semibold">
            {ar ? "محقق هذا العام:" : "Realized YTD:"} <span className="tabular-nums text-[oklch(0.45_0.18_155)]">{realizedYTD.toLocaleString()} SAR</span>
          </div>
        </div>
      </div>
      <div className="text-end">
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
          {ar ? "أثر سنوي متوقع" : "Projected annual"}
        </div>
        <div className="font-display text-2xl font-bold tabular-nums text-primary">
          {projectedAnnual.toLocaleString()} SAR
        </div>
      </div>
    </div>
  );
}
