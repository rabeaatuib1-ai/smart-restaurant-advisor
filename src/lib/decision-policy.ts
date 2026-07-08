/**
 * Phase VII · Phase 4 — Unified Decision Consistency Layer.
 *
 * Single enforcement point that EVERY insight / recommendation surface must
 * pass through before render. Prevents the "two-system" problem where the
 * dashboard layer is gated (safe) while the AI Insight Engine emits
 * "Raise prices 25%" / "Stop all purchases" / "Insolvency Risk" under low
 * confidence or missing COGS.
 *
 * Inputs:  raw insight text + ProfitTrust + capped confidence (0..100)
 * Output:  sanitized, tier-respecting insight (title/action/outcome rewritten,
 *          priority demoted, hard-locked CTA flag, micro-action framing).
 *
 * Rules (mirror Phase 4 spec):
 *  1. confidence < 50  OR  decisionGrade === "do-not-rely":
 *       - NO price changes / cost restructuring / procurement stops.
 *       - Outputs forced into hypothesis + micro-test framing.
 *  2. cogsCoverage < 0.6 AND insight is margin/profit-sensitive:
 *       - Hide quantified monetary outcome (loss / savings $).
 *       - Strip "Insolvency Risk" wording → "Directional anomaly detected".
 *       - Strip food-cost ratios from text.
 *  3. Clamp any "X%" delta in action text:
 *       - low/insight tier   → 5%
 *       - suggestion tier    → 10%
 *       - action tier        → 15% (or MAX_PRICE_INCREASE_PCT)
 *  4. Always run softenOverreactionLanguage (Phase VI) — already global.
 */

import {
  decisionTier,
  tierBehavior,
  softenOverreactionLanguage,
  stripQuantifiedDeltas,
  isMarginSensitiveAction,
  type DecisionTier,
  type ProfitTrust,
} from "./profit-gate";
import { sanitizeOutcomeText, type FeasibilityContext } from "./feasibility-guard";


/** COGS coverage below this masks monetary signals on margin-sensitive insights. */
export const COGS_COVERAGE_SIGNAL_MASK = 0.6;
/** Confidence below this forbids any executable decision (Phase 4 rule 1). */
export const HARD_DECISION_FLOOR = 50;

export interface PolicyInsight {
  title: string;
  situation: string | null | undefined;
  action: string | null | undefined;
  expected_outcome: string | null | undefined;
  risk: string | null | undefined;
  so_what?: string | null | undefined;
  priority: string;
  confidence: number | null | undefined; // already trust-capped
}

export interface PolicyResult {
  title: string;
  situation: string;
  action: string;
  expected_outcome: string;
  risk: string;
  so_what: string;
  priority: "high" | "medium" | "low";
  /** Render an "Apply" / CTA button? Always false when sanitized. */
  allowCTA: boolean;
  /** Should the monetary outcome line be hidden entirely? */
  hideMonetaryOutcome: boolean;
  /** Was the insight rewritten by policy? Drives the inline notice. */
  sanitized: boolean;
  /** Human-readable reason for the notice. */
  reasonEn: string | null;
  reasonAr: string | null;
  /** Resolved tier after policy. */
  tier: DecisionTier;
}

const INSOLVENCY_PATTERNS: Array<[RegExp, { en: string; ar: string }]> = [
  [/\binsolven\w*\s*(risk|alert|warning)?/gi, { en: "directional anomaly", ar: "إشارة اتجاه" }],
  [/\bbankrupt\w*/gi, { en: "directional anomaly", ar: "إشارة اتجاه" }],
  [/إفلاس/g, { en: "إشارة اتجاه", ar: "إشارة اتجاه" }],
  [/خطر\s*الإفلاس/g, { en: "إشارة اتجاه", ar: "إشارة اتجاه" }],
];

const PROCUREMENT_HALT_PATTERNS: Array<[RegExp, string]> = [
  [/\bstop\s+purchas\w*\s+for\s+\d+\s*(day|week)\w*/gi, "pause one low-turnover SKU for 3 days as a controlled test"],
  [/\bstop\s+purchas\w*/gi, "pause one low-turnover SKU as a controlled test"],
  [/\bhalt\s+procurement/gi, "pause one low-turnover SKU as a controlled test"],
  [/أوقف\s*الشراء/g, "أوقف صنفًا واحدًا منخفض الدوران ٣ أيام كاختبار محكوم"],
];

const FOOD_COST_RATIO_RE = /\b(food\s*cost|cogs|نسبة\s*التكلفة)\s*[:=]?\s*\d{1,3}(?:\.\d+)?\s*%/gi;

function clampPercentages(text: string, maxPct: number): { text: string; changed: boolean } {
  let changed = false;
  const out = text.replace(/(\d{1,3})(\.\d+)?\s*%/g, (m, intPart) => {
    const n = Number(intPart);
    if (!Number.isFinite(n)) return m;
    if (n > maxPct) { changed = true; return `${maxPct}%`; }
    return m;
  });
  return { text: out, changed };
}

function stripInsolvency(text: string, locale: "en" | "ar"): { text: string; changed: boolean } {
  let out = text;
  let changed = false;
  for (const [re, sub] of INSOLVENCY_PATTERNS) {
    if (re.test(out)) { changed = true; out = out.replace(re, locale === "ar" ? sub.ar : sub.en); }
  }
  return { text: out, changed };
}

function rewriteProcurementHalt(text: string): { text: string; changed: boolean } {
  let out = text;
  let changed = false;
  for (const [re, sub] of PROCUREMENT_HALT_PATTERNS) {
    if (re.test(out)) { changed = true; out = out.replace(re, sub); }
  }
  return { text: out, changed };
}

/**
 * Apply the unified decision policy to a single insight.
 * `trust` is the dashboard-wide ProfitTrust + confidence cap context.
 */
export function applyDecisionPolicy(
  insight: PolicyInsight,
  trust: Pick<ProfitTrust, "cogsCoverage" | "decisionGrade" | "isProfitHidden"> | null | undefined,
  locale: "en" | "ar" = "en",
  feasibility?: FeasibilityContext | null,
): PolicyResult {

  const confidence = insight.confidence ?? 0;
  const tier = decisionTier(confidence);
  const behavior = tierBehavior(tier, trust ?? undefined);

  const marginSensitive = isMarginSensitiveAction({
    title: insight.title, action: insight.action ?? "",
  });

  const hardBlocked =
    confidence < HARD_DECISION_FLOOR ||
    (trust?.decisionGrade === "do-not-rely") ||
    (trust?.isProfitHidden ?? false);

  const cogsCoverage = trust?.cogsCoverage ?? 0;
  const profitSignalMasked = marginSensitive && cogsCoverage < COGS_COVERAGE_SIGNAL_MASK;

  let title = insight.title ?? "";
  let situation = insight.situation ?? "";
  let action = insight.action ?? "";
  let expectedOutcome = insight.expected_outcome ?? "";
  let risk = insight.risk ?? "";
  let soWhat = insight.so_what ?? "";

  let sanitized = false;
  const reasons: string[] = [];

  // Rule 2a — strip Insolvency Risk wording when trust says do-not-rely OR profit signal masked.
  if (hardBlocked || profitSignalMasked) {
    for (const field of ["title", "situation", "soWhat", "risk"] as const) {
      const src = field === "title" ? title : field === "situation" ? situation : field === "soWhat" ? soWhat : risk;
      const r = stripInsolvency(src, locale);
      if (r.changed) {
        sanitized = true;
        if (field === "title") title = r.text;
        else if (field === "situation") situation = r.text;
        else if (field === "soWhat") soWhat = r.text;
        else risk = r.text;
      }
    }
    if (sanitized) reasons.push(locale === "ar" ? "تم تخفيف لغة الإفلاس" : "Insolvency language removed");
  }

  // Rule 2b — strip food-cost / COGS ratio claims when signal is masked.
  if (profitSignalMasked) {
    if (FOOD_COST_RATIO_RE.test(situation)) { situation = situation.replace(FOOD_COST_RATIO_RE, "[ratio hidden]"); sanitized = true; }
    if (FOOD_COST_RATIO_RE.test(soWhat)) { soWhat = soWhat.replace(FOOD_COST_RATIO_RE, "[ratio hidden]"); sanitized = true; }
    reasons.push(locale === "ar"
      ? `تغطية COGS ${(cogsCoverage * 100).toFixed(0)}% — المؤشرات المالية مُخفاة`
      : `COGS coverage ${(cogsCoverage * 100).toFixed(0)}% — financial ratios hidden`);
  }

  // Rule 1 — when CTA disallowed, strip quantified deltas + procurement halt commands.
  if (!behavior.allowQuantifiedDelta || hardBlocked) {
    const r1 = rewriteProcurementHalt(action);
    if (r1.changed) { action = r1.text; sanitized = true; }
    const stripped = stripQuantifiedDeltas(action);
    if (stripped !== action.trim()) {
      action = stripped;
      sanitized = true;
    }
  }

  // Rule 3 — clamp residual percentages to tier's micro-action ceiling.
  const maxPct = behavior.microActionMaxPct;
  const cp = clampPercentages(action, maxPct);
  if (cp.changed) {
    action = cp.text;
    sanitized = true;
    reasons.push(locale === "ar" ? `قُيِّد التغيير عند ${maxPct}%` : `Capped at ${maxPct}% per tier`);
  }
  const co = clampPercentages(expectedOutcome, maxPct);
  if (co.changed) { expectedOutcome = co.text; sanitized = true; }

  // Phase 5 — Feasibility guard: hide unrealistic SAR/USD claims in outcomes.
  if (feasibility && feasibility.revenueSar > 0) {
    const sa = sanitizeOutcomeText(expectedOutcome, feasibility, locale);
    if (sa.capped) {
      expectedOutcome = sa.text;
      sanitized = true;
      reasons.push(locale === "ar" ? "أرقام غير واقعية مُخفاة" : "Unrealistic figures hidden");
    }
  }


  // Always soften over-reaction language (idempotent).
  action = softenOverreactionLanguage(action);
  situation = softenOverreactionLanguage(situation);

  // Hide monetary outcome entirely when profit signal masked.
  const hideMonetaryOutcome = profitSignalMasked && /\b(SAR|ر\.س|\$|USD|loss|savings|profit|ربح|خسارة|توفير)/i.test(expectedOutcome);
  if (hideMonetaryOutcome) {
    expectedOutcome = locale === "ar"
      ? "أثر مالي غير قابل للتقدير بدون تكاليف فعلية كافية."
      : "Monetary impact not estimable without sufficient actual cost data.";
    sanitized = true;
  }

  // Force micro-test framing on the action when hard-blocked.
  if (hardBlocked && action.trim().length > 0 && !/test|trial|pilot|اختبر|جرّب|تجربة/i.test(action)) {
    action = locale === "ar"
      ? `اختبر إجراءً صغيرًا قابلًا للعكس أولًا: ${action}`
      : `Run a small reversible test first: ${action}`;
    sanitized = true;
    reasons.push(locale === "ar" ? "تم تحويلها إلى اختبار صغير" : "Reframed as a micro-test");
  }

  // Demote priority when hard-blocked or signal-masked, even if AI labelled it "high".
  let priority: "high" | "medium" | "low" = (insight.priority ?? "medium").toLowerCase() as "high" | "medium" | "low";
  if (!["high", "medium", "low"].includes(priority)) priority = "medium";
  if (hardBlocked && priority === "high") { priority = "medium"; sanitized = true; }
  if (profitSignalMasked && priority === "high") { priority = "medium"; sanitized = true; }

  const reasonEn = sanitized ? (reasons.length > 0 ? reasons.join(" · ") : "Adjusted to data-confidence tier") : null;
  const reasonAr = sanitized ? (reasons.length > 0 ? reasons.join(" · ") : "تم التعديل وفق مستوى الثقة") : null;

  return {
    title,
    situation,
    action,
    expected_outcome: expectedOutcome,
    risk,
    so_what: soWhat,
    priority,
    allowCTA: behavior.allowCTA && !hardBlocked,
    hideMonetaryOutcome,
    sanitized,
    reasonEn: locale === "en" ? reasonEn : null,
    reasonAr: locale === "ar" ? reasonAr : null,
    tier,
  };
}
