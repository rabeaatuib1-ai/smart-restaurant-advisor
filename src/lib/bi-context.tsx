/**
 * Phase 8 · Wave 8.C — BI Context.
 *
 * Shared interactive state for the BI layer: time window (7/30/90d),
 * cross-filter selection (chart slice that other charts should respect),
 * and a drill path stack. Pure React context; no persistence.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export type BITimeWindow = "7d" | "30d" | "90d";

export interface CrossFilter {
  /** Source chart id that emitted the filter. */
  source: string;
  /** Dimension key — e.g. "category", "sku", "supplier", "day". */
  dimension: string;
  /** Selected value. */
  value: string;
  label?: string;
}

export interface DrillCrumb {
  id: string;
  label: string;
  /** Optional cross-filter applied when entering this crumb. */
  filter?: CrossFilter;
}

interface BIContextValue {
  window: BITimeWindow;
  setWindow: (w: BITimeWindow) => void;
  filter: CrossFilter | null;
  setFilter: (f: CrossFilter | null) => void;
  clearFilter: () => void;
  drillPath: DrillCrumb[];
  pushDrill: (crumb: DrillCrumb) => void;
  popDrill: (toId?: string) => void;
  resetDrill: () => void;
}

const Ctx = createContext<BIContextValue | null>(null);

export function BIProvider({ children, initialWindow = "30d" }: { children: ReactNode; initialWindow?: BITimeWindow }) {
  const [windowState, setWindowState] = useState<BITimeWindow>(initialWindow);
  const [filter, setFilterState] = useState<CrossFilter | null>(null);
  const [drillPath, setDrillPath] = useState<DrillCrumb[]>([]);

  const setFilter = useCallback((f: CrossFilter | null) => setFilterState(f), []);
  const clearFilter = useCallback(() => setFilterState(null), []);
  const pushDrill = useCallback((crumb: DrillCrumb) => {
    setDrillPath((prev) => [...prev, crumb]);
    if (crumb.filter) setFilterState(crumb.filter);
  }, []);
  const popDrill = useCallback((toId?: string) => {
    setDrillPath((prev) => {
      if (!toId) return prev.slice(0, -1);
      const idx = prev.findIndex((c) => c.id === toId);
      return idx >= 0 ? prev.slice(0, idx + 1) : prev;
    });
  }, []);
  const resetDrill = useCallback(() => {
    setDrillPath([]);
    setFilterState(null);
  }, []);

  const value = useMemo<BIContextValue>(() => ({
    window: windowState, setWindow: setWindowState,
    filter, setFilter, clearFilter,
    drillPath, pushDrill, popDrill, resetDrill,
  }), [windowState, filter, setFilter, clearFilter, drillPath, pushDrill, popDrill, resetDrill]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useBIContext(): BIContextValue {
  const v = useContext(Ctx);
  if (!v) {
    // Safe fallback when consumed outside a provider (e.g. embedded preview).
    return {
      window: "30d", setWindow: () => {},
      filter: null, setFilter: () => {}, clearFilter: () => {},
      drillPath: [], pushDrill: () => {}, popDrill: () => {}, resetDrill: () => {},
    };
  }
  return v;
}

/** Convert a BI window to a day count. */
export function windowDays(w: BITimeWindow): number {
  return w === "7d" ? 7 : w === "30d" ? 30 : 90;
}
