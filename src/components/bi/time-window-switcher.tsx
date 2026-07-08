/**
 * Phase 8 · Wave 8.C — Time Window Switcher.
 *
 * Compact 7d / 30d / 90d toggle bound to the BI context. Place once near
 * the top of the dashboard; all BI-aware charts read the same window.
 */
import { useI18n } from "@/lib/i18n";
import { useBIContext, type BITimeWindow } from "@/lib/bi-context";
import { CalendarRange } from "lucide-react";

const OPTIONS: BITimeWindow[] = ["7d", "30d", "90d"];

export function TimeWindowSwitcher({ label }: { label?: string }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { window: win, setWindow } = useBIContext();

  return (
    <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5">
      <CalendarRange className="h-3.5 w-3.5 text-muted-foreground" />
      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
        {label ?? (ar ? "النافذة الزمنية" : "Time window")}
      </span>
      <div className="inline-flex rounded-md border border-border overflow-hidden text-[10px] font-semibold">
        {OPTIONS.map((w) => (
          <button
            key={w}
            onClick={() => setWindow(w)}
            className={`px-2 py-0.5 transition-colors ${win === w ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}
            aria-pressed={win === w}
          >
            {w}
          </button>
        ))}
      </div>
    </div>
  );
}
