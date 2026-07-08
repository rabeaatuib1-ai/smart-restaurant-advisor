import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useI18n } from "@/lib/i18n";
import type { DecisionExplanation } from "@/lib/decision-explain";

interface Props {
  explanation: DecisionExplanation;
  label?: string;
  className?: string;
}

export function WhyPopover({ explanation, label, className }: Props) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`inline-flex items-center gap-1 rounded-md border border-border bg-secondary/40 px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors ${className ?? ""}`}
          aria-label={ar ? "لماذا هذا القرار" : "Why this recommendation"}
        >
          <Info className="h-3 w-3" />
          {label ?? (ar ? "لماذا؟" : "Why?")}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-4 text-xs space-y-3">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">
            {ar ? "السبب" : "Summary"}
          </div>
          <p className="text-foreground leading-relaxed">{explanation.summary}</p>
        </div>
        {explanation.triggers.length > 0 && (
          <div>
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5">
              {ar ? "نقاط البيانات المُحفّزة" : "Triggering data points"}
            </div>
            <ul className="space-y-1">
              {explanation.triggers.map((t, i) => (
                <li key={i} className="flex items-start justify-between gap-2 border-b border-border/40 pb-1 last:border-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="font-medium">{t.label}</div>
                    <div className="text-[10px] text-muted-foreground">{ar ? "المصدر:" : "source:"} {t.source}</div>
                  </div>
                  <span className="tabular-nums font-semibold shrink-0">{t.value}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {explanation.logic && (
          <div className="rounded-md bg-secondary/40 px-2 py-1.5 font-mono text-[10px] leading-relaxed">
            {explanation.logic}
          </div>
        )}
        {explanation.drivers.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {explanation.drivers.map((d, i) => (
              <span key={i} className="inline-flex items-center rounded-md border border-border bg-card px-1.5 py-0.5 text-[10px]">
                {d}
              </span>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
