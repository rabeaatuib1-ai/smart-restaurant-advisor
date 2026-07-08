import { ShieldCheck, ShieldAlert, ShieldX } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useI18n } from "@/lib/i18n";
import type { QualityAssessment } from "@/lib/data-quality";

interface Props {
  reliability: number; // 0..100
  quality?: QualityAssessment | null;
}

export function ConfidenceBadge({ reliability, quality }: Props) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const band: "high" | "medium" | "low" =
    reliability >= 80 ? "high" : reliability >= 60 ? "medium" : "low";
  const Icon = band === "high" ? ShieldCheck : band === "medium" ? ShieldAlert : ShieldX;
  const tone =
    band === "high"
      ? "border-[oklch(0.6_0.18_155)]/30 bg-[oklch(0.6_0.18_155)]/10 text-[oklch(0.45_0.18_155)]"
      : band === "medium"
        ? "border-warning/30 bg-warning/10 text-[oklch(0.45_0.14_70)]"
        : "border-destructive/30 bg-destructive/10 text-destructive";
  const label =
    band === "high"
      ? ar ? "ثقة عالية في البيانات" : "High data trust"
      : band === "medium"
        ? ar ? "ثقة متوسطة" : "Medium trust"
        : ar ? "ثقة منخفضة" : "Low trust";

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${tone}`}
        >
          <Icon className="h-3 w-3" />
          <span>{label}</span>
          <span className="tabular-nums opacity-80">{reliability}%</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3 text-xs space-y-2">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
            {ar ? "مؤشر ثقة البيانات" : "Data Confidence"}
          </div>
          <div className="font-display text-lg font-semibold tabular-nums">{reliability}%</div>
          <p className="text-muted-foreground text-[11px] mt-1">
            {ar
              ? "جودة البيانات × ثقة النموذج — يحدد مدى موثوقية الأرقام المتوقعة."
              : "Data quality × model confidence — drives how much trust to place in projected numbers."}
          </p>
        </div>
        {quality && (
          <div className="border-t border-border/60 pt-2 space-y-1">
            <div className="flex justify-between"><span className="text-muted-foreground">{ar ? "جودة البيانات" : "Data quality"}</span><span className="tabular-nums font-semibold">{quality.score}%</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">{ar ? "صفوف مفحوصة" : "Rows analyzed"}</span><span className="tabular-nums">{quality.totalRows.toLocaleString()}</span></div>
            {quality.flags.missingVendor > 0 && (
              <div className="flex justify-between text-[10px]"><span>{ar ? "بدون مورد" : "Missing vendor"}</span><span className="tabular-nums">{quality.flags.missingVendor}</span></div>
            )}
            {quality.flags.missingDueDates > 0 && (
              <div className="flex justify-between text-[10px]"><span>{ar ? "بدون تاريخ استحقاق" : "Missing due date"}</span><span className="tabular-nums">{quality.flags.missingDueDates}</span></div>
            )}
            {quality.flags.missingPaymentDates > 0 && (
              <div className="flex justify-between text-[10px]"><span>{ar ? "بدون تاريخ دفع" : "Missing payment date"}</span><span className="tabular-nums">{quality.flags.missingPaymentDates}</span></div>
            )}
            {quality.flags.duplicateInvoices > 0 && (
              <div className="flex justify-between text-[10px]"><span>{ar ? "فواتير مكررة محتملة" : "Possible duplicates"}</span><span className="tabular-nums">{quality.flags.duplicateInvoices}</span></div>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
