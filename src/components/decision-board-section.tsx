import { useState } from "react";
import { LayoutGrid, List } from "lucide-react";
import { useVendorIntelligence } from "@/lib/use-vendor-intelligence";
import { DecisionBoard } from "@/components/decision-board";
import { ComboStrategies } from "@/components/combo-strategies";
import { GainRiskChart } from "@/components/gain-risk-chart";
import { DecisionKanban } from "@/components/decision-kanban";
import { useI18n } from "@/lib/i18n";

export function DecisionBoardSection() {
  const { decisions, combos, sessionId, quality } = useVendorIntelligence();
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [view, setView] = useState<"list" | "kanban">(() => {
    if (typeof window === "undefined") return "list";
    return (localStorage.getItem("decision-view") as "list" | "kanban") ?? "list";
  });
  const setMode = (v: "list" | "kanban") => {
    setView(v);
    if (typeof window !== "undefined") localStorage.setItem("decision-view", v);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={() => setMode("list")}
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${view === "list" ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground hover:bg-secondary"}`}
        >
          <List className="h-3.5 w-3.5" />{ar ? "قائمة" : "List"}
        </button>
        <button
          type="button"
          onClick={() => setMode("kanban")}
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${view === "kanban" ? "bg-primary text-primary-foreground border-primary" : "bg-card border-border text-muted-foreground hover:bg-secondary"}`}
        >
          <LayoutGrid className="h-3.5 w-3.5" />{ar ? "كانبان" : "Kanban"}
        </button>
      </div>

      {view === "kanban" ? (
        <DecisionKanban />
      ) : (
        <>
          <DecisionBoard decisions={decisions} sessionId={sessionId} quality={quality} />
          {decisions.length > 0 && <GainRiskChart decisions={decisions} />}
          <ComboStrategies combos={combos} sessionId={sessionId} />
        </>
      )}
    </div>
  );
}
