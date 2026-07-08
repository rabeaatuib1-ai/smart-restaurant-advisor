/**
 * Phase VII · Phase 5 — Decision Memory System (client-side).
 *
 * Tracks which insights the user has already seen, dismissed, or completed —
 * keyed by a stable signature — so the UI can:
 *   - escalate a repeated recommendation that is being ignored
 *   - suppress fresh duplicates within a cool-down window
 *   - personalize phrasing ("again this week" / "third time")
 *
 * Storage:  localStorage  (per-browser, per-user signature)
 *           Bounded to MAX_ENTRIES (LRU); each entry < 200 bytes.
 *
 * This is intentionally NOT in Supabase: it is UX nudging state, not a
 * source of truth. Server-side dedupe still lives in `insights.dedup_hash`
 * (see `dedupe_insights_before_insert` DB trigger).
 */

const STORAGE_KEY = "lovable.decisionMemory.v1";
const MAX_ENTRIES = 200;
/** Repeats within this window count as the same active recommendation. */
const ACTIVE_WINDOW_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

export type MemoryStatus = "seen" | "dismissed" | "in_progress" | "completed";

export interface MemoryEntry {
  /** Stable signature for the recommendation (category + key phrase). */
  sig: string;
  status: MemoryStatus;
  /** How many times the same sig has been surfaced. */
  count: number;
  firstSeenAt: number;
  lastSeenAt: number;
  /** Optional shorthand of the action for debugging / UI escalation. */
  label?: string;
}

type Store = Record<string, MemoryEntry>;

function read(): Store {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Store;
  } catch {
    return {};
  }
}

function write(s: Store) {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(s);
    if (entries.length > MAX_ENTRIES) {
      entries.sort((a, b) => b[1].lastSeenAt - a[1].lastSeenAt);
      s = Object.fromEntries(entries.slice(0, MAX_ENTRIES));
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* quota or disabled — silent */
  }
}

/** Deterministic signature from category + first ~40 chars of action text. */
export function signatureOf(category: string, actionText: string): string {
  const norm = (actionText || "")
    .toLowerCase()
    .replace(/\d+(\.\d+)?\s*%?/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return `${(category || "general").toLowerCase()}::${norm}`;
}

/** Record that this insight was surfaced (idempotent within ACTIVE_WINDOW). */
export function recordSeen(sig: string, label?: string): MemoryEntry {
  const s = read();
  const now = Date.now();
  const prev = s[sig];
  if (prev && now - prev.lastSeenAt < 60_000) return prev; // throttle bursts
  const next: MemoryEntry = prev
    ? { ...prev, count: prev.count + 1, lastSeenAt: now, label: label ?? prev.label }
    : { sig, status: "seen", count: 1, firstSeenAt: now, lastSeenAt: now, label };
  s[sig] = next;
  write(s);
  return next;
}

export function setStatus(sig: string, status: MemoryStatus): void {
  const s = read();
  const now = Date.now();
  const prev = s[sig];
  s[sig] = prev
    ? { ...prev, status, lastSeenAt: now }
    : { sig, status, count: 1, firstSeenAt: now, lastSeenAt: now };
  write(s);
}

export function getEntry(sig: string): MemoryEntry | null {
  return read()[sig] ?? null;
}

/** True when sig was dismissed recently and should be soft-suppressed. */
export function isRecentlyDismissed(sig: string): boolean {
  const e = read()[sig];
  if (!e || e.status !== "dismissed") return false;
  return Date.now() - e.lastSeenAt < ACTIVE_WINDOW_MS;
}

export type RepetitionLevel = "first" | "repeat" | "escalate";

/** Classify how aggressively the UI should frame this surfacing. */
export function repetitionLevel(sig: string): RepetitionLevel {
  const e = read()[sig];
  if (!e || e.count <= 1) return "first";
  if (e.count >= 3 && e.status !== "completed") return "escalate";
  return "repeat";
}

export const REPETITION_LABELS: Record<RepetitionLevel, { en: string; ar: string }> = {
  first: { en: "", ar: "" },
  repeat: { en: "Seen before — still open", ar: "ظهرت سابقًا — ما زالت مفتوحة" },
  escalate: { en: "Repeated 3×+ — action overdue", ar: "تكررت ٣ مرات أو أكثر — متأخرة" },
};
