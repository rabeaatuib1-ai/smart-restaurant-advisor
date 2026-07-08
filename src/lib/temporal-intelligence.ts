/**
 * Phase VII · Phase 6 — Temporal Intelligence Layer.
 *
 * Snapshots key signals to localStorage so the UI can answer:
 *   - Is this metric getting worse, better, or stable?
 *   - How long has the same condition persisted?
 *   - Should urgency escalate (worsening for 3+ snapshots)?
 *
 * Lightweight — no server round-trip. One ring-buffer per metric key.
 */

const STORAGE_KEY = "lovable.temporal.v1";
const MAX_POINTS_PER_KEY = 12;       // ~12 cycles of memory
const SNAPSHOT_THROTTLE_MS = 6 * 60 * 60 * 1000; // 6h between snapshots

export type TrendDirection = "improving" | "stable" | "worsening" | "unknown";

export interface TemporalPoint { t: number; v: number }
export interface TemporalSeries { points: TemporalPoint[] }
type Store = Record<string, TemporalSeries>;

function read(): Store {
  if (typeof window === "undefined") return {};
  try { return JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "{}") as Store; }
  catch { return {}; }
}
function write(s: Store) {
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch { /* quota */ }
}

/** Append a value to the series (throttled). Returns the updated series. */
export function recordPoint(key: string, value: number): TemporalSeries {
  const s = read();
  const now = Date.now();
  const prev = s[key]?.points ?? [];
  const last = prev[prev.length - 1];
  if (last && now - last.t < SNAPSHOT_THROTTLE_MS) {
    return s[key] ?? { points: prev };
  }
  const next: TemporalPoint[] = [...prev, { t: now, v: Number.isFinite(value) ? value : 0 }];
  while (next.length > MAX_POINTS_PER_KEY) next.shift();
  s[key] = { points: next };
  write(s);
  return s[key];
}

export interface TrendReport {
  direction: TrendDirection;
  /** Number of consecutive worsening (or improving) deltas at the tail. */
  streak: number;
  /** % change from first point to latest (signed). */
  changePct: number;
  /** Days the latest run of same-direction movement has lasted. */
  durationDays: number;
  /** True when worsening streak ≥ 3 — UI may auto-escalate urgency. */
  shouldEscalate: boolean;
  points: TemporalPoint[];
}

/** higherIsWorse: when true, increases are "worsening" (e.g. waste cost). */
export function analyzeTrend(key: string, opts: { higherIsWorse?: boolean } = {}): TrendReport {
  const higherIsWorse = opts.higherIsWorse ?? true;
  const points = read()[key]?.points ?? [];
  if (points.length < 2) {
    return { direction: "unknown", streak: 0, changePct: 0, durationDays: 0, shouldEscalate: false, points };
  }
  const first = points[0].v;
  const last = points[points.length - 1].v;
  const changePct = first === 0 ? 0 : ((last - first) / Math.abs(first)) * 100;

  // Tail streak — direction of consecutive deltas at the end.
  let streak = 0;
  let dir: 1 | -1 | 0 = 0;
  for (let i = points.length - 1; i > 0; i--) {
    const d = Math.sign(points[i].v - points[i - 1].v) as 1 | -1 | 0;
    if (d === 0) break;
    if (dir === 0) dir = d;
    if (d !== dir) break;
    streak++;
  }
  const direction: TrendDirection =
    dir === 0 ? "stable"
    : (dir === 1) === higherIsWorse ? "worsening"
    : "improving";
  const tailStart = points[Math.max(0, points.length - 1 - streak)].t;
  const durationDays = Math.round((Date.now() - tailStart) / (24 * 60 * 60 * 1000));

  return {
    direction,
    streak,
    changePct,
    durationDays,
    shouldEscalate: direction === "worsening" && streak >= 3,
    points,
  };
}

export const TREND_LABELS: Record<TrendDirection, { en: string; ar: string }> = {
  improving: { en: "Improving", ar: "في تحسن" },
  stable:    { en: "Stable",    ar: "مستقر" },
  worsening: { en: "Worsening", ar: "في تدهور" },
  unknown:   { en: "Insufficient history", ar: "بيانات تاريخية غير كافية" },
};
