import { ShieldCheck, ShieldAlert, ShieldX } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { useI18n } from "@/lib/i18n";
import type { QualityAssessment } from "@/lib/data-quality";

export function DataQualityBadge({ q }: { q: QualityAssessment }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const tone =
    q.confidence === "high" ? "bg-[oklch(0.6_0.18_155)]/10 text-[oklch(0.45_0.18_155)] border-[oklch(0.6_0.18_155)]/30"
    : q.confidence === "medium" ? "bg-warning/15 text-[oklch(0.45_0.14_70)] border-warning/30"
    : "bg-destructive/10 text-destructive border-destructive/30";
  const Icon = q.confidence === "high" ? ShieldCheck : q.confidence === "medium" ? ShieldAlert : ShieldX;
  const label = ar ? "جودة البيانات" : "Data Quality";

  const items: Array<[string, number]> = [
    [ar ? "بدون اسم مورد" : "Missing vendor", q.flags.missingVendor],
    [ar ? "بدون تاريخ استحقاق" : "Missing due date", q.flags.missingDueDates],
    [ar ? "بدون تاريخ دفع" : "Missing payment date", q.flags.missingPaymentDates],
    [ar ? "خصومات شاذة" : "Outlier discounts", q.flags.unrealisticDiscounts],
    [ar ? "فواتير مكررة محتملة" : "Possible duplicates", q.flags.duplicateInvoices],
  ];

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${tone}`}>
          <Icon className="h-3.5 w-3.5" />
          {label}: {q.score}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <div className="text-xs font-semibold mb-2">
          {ar ? "ثقة البيانات" : "Data confidence"}: <span className="uppercase">{q.confidence}</span>
        </div>
        <ul className="space-y-1.5 text-xs">
          {items.map(([k, v]) => (
            <li key={k} className="flex items-center justify-between">
              <span className="text-muted-foreground">{k}</span>
              <span className={`tabular-nums font-semibold ${v > 0 ? "text-destructive" : "text-muted-foreground"}`}>
                {v} / {q.totalRows}
              </span>
            </li>
          ))}
        </ul>
        {q.notes.length > 0 && (
          <div className="mt-2 pt-2 border-t border-border/60 text-[10px] uppercase tracking-wider text-muted-foreground">
            {q.notes.join(" · ")}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
