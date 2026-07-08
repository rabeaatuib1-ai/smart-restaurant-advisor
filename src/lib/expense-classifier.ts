/**
 * Phase VI · Wave 5 — Expense Auto-Classification Engine.
 *
 * Rules + heuristics + (optional) embeddings later. For now: keyword rules
 * with confidence scoring, fallback to "Other". Pure & synchronous.
 */

export type ExpenseCategory =
  | "rent" | "utilities" | "payroll" | "marketing" | "supplies"
  | "maintenance" | "delivery" | "fees_taxes" | "subscriptions"
  | "training" | "insurance" | "professional" | "other";

export interface ExpenseRule {
  category: ExpenseCategory;
  label: string;
  patterns: RegExp[];
  confidence: number; // 0..1
}

const RULES: ExpenseRule[] = [
  { category: "rent",          label: "Rent / Lease",        patterns: [/إيجار/i, /\brent\b/i, /lease/i],                              confidence: 0.95 },
  { category: "utilities",     label: "Utilities",           patterns: [/كهرباء|ماء|غاز|اتصال|انترنت|هاتف/i, /electric|water|gas|internet|telecom|stc|mobily|zain|utility|utilities/i], confidence: 0.9 },
  { category: "payroll",       label: "Payroll",             patterns: [/رواتب|أجور|موظف|عمال/i, /payroll|salary|wages|gosi|employee|staff|labor|labour/i], confidence: 0.95 },
  { category: "marketing",     label: "Marketing",           patterns: [/تسويق|إعلان|اعلان|دعاية/i, /market(ing)?|advert|ads?|campaign|promo|facebook|instagram|tiktok|google ads/i], confidence: 0.85 },
  { category: "supplies",      label: "Supplies",            patterns: [/مستلزمات|أدوات|تغليف|مناديل|ورق|تنظيف/i, /suppl(y|ies)|consumab|packag|napkin|paper|cleaning|detergent|uniform/i], confidence: 0.78 },
  { category: "maintenance",   label: "Maintenance",         patterns: [/صيانة/i, /maint|repair/i],                                     confidence: 0.85 },
  { category: "delivery",      label: "Delivery / Logistics",patterns: [/توصيل|شحن|مندوب/i, /delivery|courier|logistic|shipping|hungerstation|jahez|mrsool|toyou|talabat/i], confidence: 0.86 },
  { category: "fees_taxes",    label: "Fees / Taxes",        patterns: [/ضريبة|رسوم|زكاة|بلدية/i, /\bvat\b|tax|fee|zakat|gov|municipal|bank charge|mada|visa|mastercard/i], confidence: 0.86 },
  { category: "subscriptions", label: "Subscriptions",       patterns: [/اشتراك|رخصة/i, /subscrip|saas|license|software|pos|cloud|domain|hosting/i], confidence: 0.85 },
  { category: "training",      label: "Training",            patterns: [/تدريب|دورة/i, /train(ing)?|course/i],                          confidence: 0.85 },
  { category: "insurance",     label: "Insurance",           patterns: [/تأمين/i, /insur/i],                                            confidence: 0.9 },
  { category: "professional",  label: "Professional services", patterns: [/استشار|محاماة|مراجعة/i, /consult|legal|audit|accounting/i],   confidence: 0.85 },
];

export interface ClassifierResult {
  category: ExpenseCategory;
  label: string;
  confidence: number;
  matchedRule: string | null;
}

/** Returns the best match plus up to 2 alternative suggestions (next-best
 *  rules that also matched, or the most plausible categories by token overlap). */
export function classifyExpense(description: string | null | undefined): {
  best: ClassifierResult;
  alternatives: ClassifierResult[];
} {
  const text = String(description ?? "").trim();
  const empty: ClassifierResult = { category: "other", label: "Other", confidence: 0, matchedRule: null };
  if (!text) return { best: empty, alternatives: [] };

  const matches: ClassifierResult[] = [];
  for (const rule of RULES) {
    for (const p of rule.patterns) {
      if (p.test(text)) {
        matches.push({ category: rule.category, label: rule.label, confidence: rule.confidence, matchedRule: p.source });
        break;
      }
    }
  }

  if (matches.length === 0) {
    // Fallback: scan for soft tokens to propose alternatives.
    const soft: ClassifierResult[] = [];
    for (const rule of RULES) {
      const partial = rule.patterns.some((p) => new RegExp(p.source.split(/[|]/)[0], p.flags).test(text));
      if (partial) soft.push({ category: rule.category, label: rule.label, confidence: rule.confidence * 0.35, matchedRule: null });
    }
    soft.sort((a, b) => b.confidence - a.confidence);
    return { best: { ...empty, label: "Needs classification", confidence: 0.05 }, alternatives: soft.slice(0, 2) };
  }

  matches.sort((a, b) => b.confidence - a.confidence);
  return { best: matches[0], alternatives: matches.slice(1, 3) };
}

export interface UncategorizedExpense {
  id: string;
  description: string | null;
  amount_sar: number;
  period: string;
}

export interface ClassificationProposal {
  id: string;
  description: string;
  amount_sar: number;
  period: string;
  suggested: ClassifierResult;
  alternatives: ClassifierResult[];
}

/** Return top-N uncategorized expenses by amount, with AI suggestions. */
export function buildClassificationProposals(
  expenses: UncategorizedExpense[],
  topN = 5,
): ClassificationProposal[] {
  return [...expenses]
    .sort((a, b) => Math.abs(b.amount_sar) - Math.abs(a.amount_sar))
    .slice(0, topN)
    .map((e) => {
      const { best, alternatives } = classifyExpense(e.description);
      return {
        id: e.id,
        description: e.description ?? "(no description)",
        amount_sar: e.amount_sar,
        period: e.period,
        suggested: best,
        alternatives,
      };
    });
}
