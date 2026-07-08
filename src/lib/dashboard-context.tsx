import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";

export type DateRangePreset = "7d" | "30d" | "90d" | "all";

const SESSION_KEY = "smart-advisor:active-session";

/** Query keys that are scoped to a specific analysis_session_id.
 *  When the active session changes we MUST purge these to prevent any
 *  cross-session data caching from bleeding into the new dashboard view. */
const SESSION_SCOPED_QUERY_KEYS = [
  "insights",
  "datasets-full",
  "datasets-options",
  "alerts",
  "business-journal",
  "kpis",
  "charts",
] as const;

interface DashFiltersCtx {
  range: DateRangePreset;
  setRange: (r: DateRangePreset) => void;
  /** Selected dataset/branch id, or "all" */
  branchId: string;
  setBranchId: (id: string) => void;
  /** ISO date the range starts (or null for "all") */
  fromDate: Date | null;
  /** Active analysis session id, or null for "all data" */
  activeSessionId: string | null;
  setActiveSessionId: (id: string | null) => void;
  /** Monotonically increasing token that changes on every session switch.
   *  Components can include it in queryKey / useEffect deps to force a
   *  hard reset of any local state derived from the previous session. */
  sessionEpoch: number;
}

const Ctx = createContext<DashFiltersCtx | null>(null);

export function DashboardFiltersProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [range, setRange] = useState<DateRangePreset>("30d");
  const [branchId, setBranchId] = useState<string>("all");
  const [activeSessionId, setActiveSessionIdState] = useState<string | null>(null);
  const [sessionEpoch, setSessionEpoch] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = localStorage.getItem(SESSION_KEY);
    if (stored) setActiveSessionIdState(stored);
  }, []);

  const setActiveSessionId = useCallback((id: string | null) => {
    setActiveSessionIdState((prev) => {
      if (prev === id) return prev;

      // Hard state switch: drop every cached query scoped to the previous
      // session so the dashboard cannot render stale KPIs / charts / insights
      // from another analysis project.
      for (const key of SESSION_SCOPED_QUERY_KEYS) {
        qc.removeQueries({ queryKey: [key], exact: false });
      }
      // Reset selected branch — branch ids belong to the old session's datasets.
      setBranchId("all");
      setSessionEpoch((n) => n + 1);

      if (typeof window !== "undefined") {
        if (id) localStorage.setItem(SESSION_KEY, id);
        else localStorage.removeItem(SESSION_KEY);
      }
      return id;
    });
  }, [qc]);

  const fromDate = useMemo(() => {
    if (range === "all") return null;
    const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d;
  }, [range]);

  return (
    <Ctx.Provider value={{ range, setRange, branchId, setBranchId, fromDate, activeSessionId, setActiveSessionId, sessionEpoch }}>
      {children}
    </Ctx.Provider>
  );
}

export function useDashFilters() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useDashFilters must be used inside DashboardFiltersProvider");
  return ctx;
}
