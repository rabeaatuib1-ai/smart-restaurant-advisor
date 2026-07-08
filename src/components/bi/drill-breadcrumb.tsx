/**
 * Phase 8 · Wave 8.C — Drill Breadcrumb.
 *
 * Renders the current drill path from BIContext. Click a crumb to pop back
 * to that level. Auto-hides when the drill path is empty.
 */
import { ChevronRight, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useBIContext } from "@/lib/bi-context";

export function DrillBreadcrumb() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { drillPath, popDrill, resetDrill, filter, clearFilter } = useBIContext();

  if (drillPath.length === 0 && !filter) return null;

  return (
    <div className="flex items-center gap-2 flex-wrap rounded-lg border border-dashed border-primary/40 bg-primary/5 px-3 py-1.5 text-[11px]">
      <span className="text-[10px] uppercase tracking-wider text-primary font-semibold">
        {ar ? "تصفية حالية" : "Drill"}
      </span>
      <button onClick={() => resetDrill()} className="hover:underline">
        {ar ? "الكل" : "All"}
      </button>
      {drillPath.map((c, i) => (
        <span key={c.id} className="flex items-center gap-1">
          <ChevronRight className="h-3 w-3 text-muted-foreground" />
          <button
            onClick={() => popDrill(c.id)}
            className={i === drillPath.length - 1 ? "font-semibold" : "hover:underline"}
          >
            {c.label}
          </button>
        </span>
      ))}
      {filter && drillPath.length === 0 && (
        <span className="flex items-center gap-1">
          <ChevronRight className="h-3 w-3 text-muted-foreground" />
          <span className="font-semibold">{filter.label ?? filter.value}</span>
        </span>
      )}
      <button
        onClick={() => { resetDrill(); clearFilter(); }}
        className="ms-auto inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
      >
        <X className="h-3 w-3" /> {ar ? "مسح" : "Clear"}
      </button>
    </div>
  );
}
