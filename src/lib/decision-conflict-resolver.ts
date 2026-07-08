/**
 * Phase VI · Wave 5 — Hybrid Decision Conflict Resolver.
 *
 * Policy:
 *  1. Auto-merge compatible conflicts into a single nuanced decision.
 *  2. Preserve the originals for transparency (badge: "Resolved Conflict").
 *  3. When two decisions are mutually incompatible at the same scope and
 *     can't be reconciled, return both as a USER_OVERRIDE conflict.
 *  4. Rank by: confidence × log(impact) × scopeWeight × timeHorizonWeight.
 */

export interface ConflictDecision {
  id: string;
  type: string;            // "menu", "procurement_control", ...
  title: string;
  action: string;
  scope: "global" | "category" | "sku" | "supplier";
  scopeValue: string | null;
  direction: "increase" | "decrease" | "neutral";
  metric: "purchases" | "stock" | "price" | "expenses" | "waste" | "other";
  impactSar: number;
  confidence: number;      // 0..1
  timeHorizon: "immediate" | "short" | "long";
}

export type ResolutionStrategy = "auto_merge" | "user_override" | "suppress_lower";

export interface ResolvedDecision {
  resolved: ConflictDecision;
  originalIds: string[];
  strategy: ResolutionStrategy;
  rationale: string;
}

export interface ConflictResolution {
  resolved: ResolvedDecision[];          // merged outputs (each may wrap multiple originals)
  passThrough: ConflictDecision[];       // unconflicted originals
  conflicts: { ids: string[]; reason: string }[]; // user_override pairs surfaced
}

const SCOPE_WEIGHT: Record<ConflictDecision["scope"], number> = {
  global: 1.0, category: 0.85, supplier: 0.75, sku: 0.65,
};
const TIME_WEIGHT: Record<ConflictDecision["timeHorizon"], number> = {
  immediate: 1.0, short: 0.85, long: 0.7,
};

export function rankScore(d: ConflictDecision): number {
  const impactLog = Math.log10(Math.max(10, Math.abs(d.impactSar)));
  return d.confidence * impactLog * SCOPE_WEIGHT[d.scope] * TIME_WEIGHT[d.timeHorizon];
}

/** Two decisions "conflict" when they target the same metric and direction disagrees. */
function isConflicting(a: ConflictDecision, b: ConflictDecision): boolean {
  if (a.metric !== b.metric) return false;
  if (a.direction === "neutral" || b.direction === "neutral") return false;
  return a.direction !== b.direction;
}

/** Mergeable: a global "decrease purchases" + an SKU-level "increase purchases"
 *  → a single "Optimize purchases with SKU adjustment". */
function isMergeable(a: ConflictDecision, b: ConflictDecision): boolean {
  if (!isConflicting(a, b)) return false;
  // Compatible when scopes differ (global vs SKU/category/supplier).
  const scopes = new Set([a.scope, b.scope]);
  if (scopes.has("global") && scopes.size === 2) return true;
  // Same target, same metric, opposite action: merge into a safer staged action
  // when one signal is materially stronger and the other can become an exception.
  if (a.scope === b.scope && a.scopeValue === b.scopeValue) {
    const ratio = Math.min(rankScore(a), rankScore(b)) / Math.max(rankScore(a), rankScore(b));
    return ratio < 0.85;
  }
  return false;
}

function mergeDecisions(a: ConflictDecision, b: ConflictDecision): ResolvedDecision {
  const aScore = rankScore(a);
  const bScore = rankScore(b);
  const global = a.scope === "global" || (a.scope === b.scope && aScore >= bScore) ? a : b;
  const specific = global.id === a.id ? b : a;
  const combinedImpact = Math.abs(global.impactSar) + Math.abs(specific.impactSar) * 0.35;
  const merged: ConflictDecision = {
    id: `merged:${global.id}:${specific.id}`,
    type: global.type,
    title: `Optimize ${global.metric} with ${specific.scope}-level adjustment`,
    action: `${global.action} — keep ${specific.scopeValue ?? specific.scope} as a controlled exception only if verified by confidence/impact review: ${specific.action.toLowerCase()}.`,
    scope: "global",
    scopeValue: null,
    direction: global.direction,
    metric: global.metric,
    impactSar: combinedImpact,
    confidence: Math.min(global.confidence, specific.confidence) * 0.9,
    timeHorizon: global.timeHorizon,
  };
  return {
    resolved: merged,
    originalIds: [a.id, b.id],
    strategy: "auto_merge",
    rationale: `Merged the stronger ${global.scope} signal (impact ${Math.round(global.impactSar).toLocaleString()} SAR, confidence ${(global.confidence * 100).toFixed(0)}%) with the weaker opposite signal as an exception.`,
  };
}

export function resolveConflicts(decisions: ConflictDecision[]): ConflictResolution {
  const result: ConflictResolution = { resolved: [], passThrough: [], conflicts: [] };
  const consumed = new Set<string>();
  // Process highest-ranked first to anchor merges around the strongest signal.
  const sorted = [...decisions].sort((a, b) => rankScore(b) - rankScore(a));

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    if (consumed.has(a.id)) continue;

    let mergedThisPass = false;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (consumed.has(b.id)) continue;
      if (!isConflicting(a, b)) continue;

      if (isMergeable(a, b)) {
        result.resolved.push(mergeDecisions(a, b));
        consumed.add(a.id); consumed.add(b.id);
        mergedThisPass = true;
        break;
      }
      // Same-scope, opposite direction → either suppress lower or surface as override.
      if (a.scope === b.scope) {
        const aScore = rankScore(a);
        const bScore = rankScore(b);
        const ratio = Math.min(aScore, bScore) / Math.max(aScore, bScore);
        if (ratio < 0.85) {
          // Clear winner — suppress the weaker one but record it.
          const winner = aScore >= bScore ? a : b;
          const loser  = aScore >= bScore ? b : a;
          result.resolved.push({
            resolved: winner,
            originalIds: [a.id, b.id],
            strategy: "suppress_lower",
            rationale: `Higher-confidence "${winner.action}" (score ${aScore.toFixed(2)}) supersedes "${loser.action}" (score ${bScore.toFixed(2)}).`,
          });
          consumed.add(a.id); consumed.add(b.id);
          mergedThisPass = true;
          break;
        }
        // Close call → user must decide.
        result.conflicts.push({
          ids: [a.id, b.id],
          reason: `"${a.action}" vs "${b.action}" are too close in confidence/impact (${ratio.toFixed(2)}) to auto-resolve.`,
        });
        consumed.add(a.id); consumed.add(b.id);
        mergedThisPass = true;
        break;
      }
    }
    if (!mergedThisPass) {
      result.passThrough.push(a);
      consumed.add(a.id);
    }
  }
  return result;
}
