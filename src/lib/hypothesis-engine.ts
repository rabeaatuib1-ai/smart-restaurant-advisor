/**
 * Phase VII · Phase 2 — Hypothesis Engine.
 *
 * Turns a single detected gap signal (e.g. "purchases > sales") into a ranked
 * list of probable causes WITH weights instead of one narrative. The UI shows
 * these as a compact probability bar so the user understands "what is likely
 * happening" before being told "what to do".
 *
 * Hard contract:
 *  - At most 3 causes returned.
 *  - Weights sum to 1.0 (±0.01).
 *  - confidence < 50% → caller MUST hide the panel entirely.
 *  - Hypotheses are reasoning, NOT recommendations — never embed a CTA here.
 */

import type { WasteLeakageReport } from "./waste-leakage";

export type HypothesisCauseId = "overstock" | "waste" | "shrinkage" | "supplier_overbilling" | "stock_buildup";

export interface HypothesisValidation {
  /** Small, reversible test action — Guided Action Mode (low confidence). */
  testAction_en: string;
  testAction_ar: string;
  /** Metric that proves/disproves the hypothesis after the test. */
  metric_en: string;
  metric_ar: string;
  /** Suggested observation window. */
  windowDays: number;
}

export interface HypothesisCause {
  id: HypothesisCauseId;
  weight: number; // 0..1
  label_en: string;
  label_ar: string;
  hint_en: string;
  hint_ar: string;
  validation: HypothesisValidation;
}

export interface HypothesisSet {
  /** Signal being explained, for the panel header. */
  signal_en: string;
  signal_ar: string;
  /** 0..100 — combined explanatory confidence. Below 50, caller hides. */
  confidence: number;
  causes: HypothesisCause[];
}

const CAUSE_META: Record<HypothesisCauseId, Omit<HypothesisCause, "weight">> = {
  overstock: {
    id: "overstock", label_en: "Overstock / over-ordering", label_ar: "تخزين زائد",
    hint_en: "Purchasing exceeded what sales consumed during the period.",
    hint_ar: "تجاوزت المشتريات ما استهلكته المبيعات في الفترة.",
    validation: {
      testAction_en: "Cut next order by 10% on top 3 over-purchased SKUs",
      testAction_ar: "خفّض الطلب القادم 10% على أعلى 3 أصناف شراءً",
      metric_en: "Inventory turnover ratio (week-over-week)",
      metric_ar: "معدل دوران المخزون (أسبوعيًا)",
      windowDays: 7,
    },
  },
  waste: {
    id: "waste", label_en: "Operational waste", label_ar: "هدر تشغيلي",
    hint_en: "Spoilage, prep loss, or expired stock not yet logged.",
    hint_ar: "تلف أو تحضير أو منتهي الصلاحية لم يُسجَّل بعد.",
    validation: {
      testAction_en: "Log daily waste for 5 days on the top-3 perishables",
      testAction_ar: "سجّل الهدر اليومي 5 أيام لأعلى 3 أصناف قابلة للتلف",
      metric_en: "Declared waste vs. estimated leakage",
      metric_ar: "الهدر المُعلَن مقابل التسرب المُقدَّر",
      windowDays: 5,
    },
  },
  shrinkage: {
    id: "shrinkage", label_en: "Shrinkage / unrecorded use", label_ar: "تسرّب غير مسجّل",
    hint_en: "Inventory leaves the system without a corresponding sale or waste entry.",
    hint_ar: "مخزون يخرج بدون عملية بيع أو فاقد مسجّل.",
    validation: {
      testAction_en: "Spot-count top 5 SKUs at open & close for 3 days",
      testAction_ar: "جرد عيّني لأعلى 5 أصناف عند الفتح والإغلاق 3 أيام",
      metric_en: "Counted variance vs. system stock (units)",
      metric_ar: "فرق الجرد مقابل المخزون النظامي (وحدات)",
      windowDays: 3,
    },
  },
  supplier_overbilling: {
    id: "supplier_overbilling", label_en: "Supplier over-billing", label_ar: "فوترة موردين زائدة",
    hint_en: "Invoice quantities/prices may exceed what was actually delivered.",
    hint_ar: "كميات/أسعار الفواتير قد تتجاوز المسلَّم فعليًا.",
    validation: {
      testAction_en: "Reconcile last 2 invoices line-by-line vs. receiving notes",
      testAction_ar: "طابق آخر فاتورتين بندًا ببند مع إيصالات الاستلام",
      metric_en: "Invoice vs. receiving variance (%)",
      metric_ar: "فرق الفاتورة مقابل الاستلام (%)",
      windowDays: 2,
    },
  },
  stock_buildup: {
    id: "stock_buildup", label_en: "Intentional stock build-up", label_ar: "بناء مخزون مقصود",
    hint_en: "Period included planned inventory build-up (promotion, season, opening).",
    hint_ar: "الفترة شهدت بناء مخزون مخطط له (عرض، موسم، افتتاح).",
    validation: {
      testAction_en: "Confirm with operations: is a promo/season planned?",
      testAction_ar: "تأكد مع التشغيل: هل يوجد عرض/موسم مخطط؟",
      metric_en: "Planned-buildup confirmation (yes/no)",
      metric_ar: "تأكيد البناء المخطط (نعم/لا)",
      windowDays: 1,
    },
  },
};

function pack(weights: Partial<Record<HypothesisCauseId, number>>): HypothesisCause[] {
  const entries = Object.entries(weights) as Array<[HypothesisCauseId, number]>;
  const sum = entries.reduce((a, [, w]) => a + (w || 0), 0) || 1;
  return entries
    .filter(([, w]) => (w || 0) > 0)
    .map(([id, w]) => ({ ...CAUSE_META[id], weight: (w || 0) / sum }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3);
}

/**
 * Build hypotheses for a purchases-vs-sales gap. Weights shift based on
 * evidence in the waste-leakage report (declared waste present? shrinkage
 * pattern? aggregate-only estimation?).
 */
export function hypothesizePurchaseSalesGap(report: WasteLeakageReport | null): HypothesisSet | null {
  if (!report || report.totalLossSar <= 0) return null;

  // Base weights (matches the spec): overstock dominant, then waste, then shrinkage.
  let weights: Record<HypothesisCauseId, number> = {
    overstock: 0.6, waste: 0.25, shrinkage: 0.15,
    supplier_overbilling: 0, stock_buildup: 0,
  };

  const declared = report.declaredWasteSar;
  const unexplained = report.totalLeakageSar;
  const isAggregate = !!report.isEstimated;

  if (isAggregate) {
    // No per-SKU evidence → overstock/buildup more plausible than fine-grained shrinkage.
    weights.overstock += 0.05;
    weights.stock_buildup = 0.1;
    weights.shrinkage -= 0.05;
  }
  if (declared > 0 && declared > unexplained * 0.3) {
    // Material declared waste → shift mass to waste.
    weights.waste += 0.15;
    weights.overstock -= 0.1;
  }
  if (unexplained > 0 && declared === 0) {
    // Unexplained leakage with zero declared waste → shrinkage signal.
    weights.shrinkage += 0.15;
    weights.waste -= 0.1;
  }

  // Confidence: stronger when we have per-SKU evidence, weaker when aggregate.
  const confidence = isAggregate ? 55 : (unexplained > 0 ? 72 : 60);

  return {
    signal_en: "Purchases exceed sales for the selected period",
    signal_ar: "المشتريات تتجاوز المبيعات للفترة المختارة",
    confidence,
    causes: pack(weights),
  };
}

/** Whether a hypothesis set should be rendered (hard 50% gate per spec). */
export function shouldShowHypotheses(h: HypothesisSet | null | undefined): boolean {
  return !!h && h.confidence >= 50 && h.causes.length > 0;
}

/* ────────────────────────────────────────────────────────────────────────────
 * Phase 7 · Wave B · Release 1 — Decision → Hypothesis transformer.
 *
 * When readiness ≠ green OR a decision's reliability is below the action
 * threshold, the UI MUST NOT frame it as a decision. Instead, present it as
 * a Hypothesis with: Cause · Hypothesis · Pilot · Metric · Required Data ·
 * Learning Path. This module produces that structure from any decision-like
 * object so the surface (top-actions, decision board, executive brief) can
 * render a uniform card.
 * ──────────────────────────────────────────────────────────────────────────── */

export type HypothesisMode = "investigate" | "test";

export interface RequiredDatumSlot {
  key: string;
  label_en: string;
  label_ar: string;
  /** "+X% Pricing decisions unlocked", etc. */
  unlockHint_en: string;
  unlockHint_ar: string;
}

export interface LearningStep {
  step_en: string;
  step_ar: string;
}

export interface HypothesisScope {
  /** What the pilot operates on — required so hypotheses can't be generic. */
  level: "sku" | "branch" | "cost_line" | "shift" | "global";
  target_en: string;
  target_ar: string;
}

export interface DecisionHypothesis {
  /** "investigate" < 60% conf  ·  "test" 60–74%  ·  null = ready as Decision. */
  mode: HypothesisMode;
  /** Label seen by the user (NOT "Decision"). */
  label_en: string;
  label_ar: string;
  /** What we observed. */
  cause_en: string;
  cause_ar: string;
  /** Falsifiable claim. */
  hypothesis_en: string;
  hypothesis_ar: string;
  /** Small reversible test (Guided Action Mode). */
  pilot_en: string;
  pilot_ar: string;
  pilotWindowDays: number;
  /** Scope of the pilot — SKU / branch / cost line / shift / global. */
  scope: HypothesisScope;
  /** How success is measured. */
  metric_en: string;
  metric_ar: string;
  /** What is missing today to upgrade this to a Decision. */
  requiredData: RequiredDatumSlot[];
  /** Concrete steps the user can take to raise confidence. */
  learningPath: LearningStep[];
}

interface DecisionLike {
  type?: string | null;
  title?: string | null;
  action?: string | null;
  reliability?: number; // 0..100
}

interface TrustLike {
  cogsCoverage: number;
  isProfitHidden: boolean;
  completeness: {
    details: Record<
      "sales" | "cogs_linkage" | "expenses" | "financial_statements" | string,
      { present: boolean; reason: string }
    >;
  };
}

const DATA_SLOTS: Record<string, RequiredDatumSlot> = {
  cogs_linkage: {
    key: "cogs_linkage",
    label_en: "Item cost / COGS linkage",
    label_ar: "تكلفة الصنف / ربط COGS",
    unlockHint_en: "+40% pricing & margin decisions unlocked",
    unlockHint_ar: "+40٪ من قرارات التسعير والهامش",
  },
  expenses: {
    key: "expenses",
    label_en: "Operating expenses",
    label_ar: "المصروفات التشغيلية",
    unlockHint_en: "Enables true net-margin actions",
    unlockHint_ar: "يفعّل قرارات صافي الهامش الفعلي",
  },
  financial_statements: {
    key: "financial_statements",
    label_en: "Trial balance / financials",
    label_ar: "ميزان المراجعة / القوائم المالية",
    unlockHint_en: "Lifts confidence cap from 70% to 90%",
    unlockHint_ar: "يرفع سقف الثقة من ٧٠٪ إلى ٩٠٪",
  },
  sales: {
    key: "sales",
    label_en: "Sales / revenue",
    label_ar: "المبيعات / الإيرادات",
    unlockHint_en: "Required to enable any decision",
    unlockHint_ar: "مطلوبة لتفعيل أي قرار",
  },
};

export function detectKind(d: DecisionLike): "pricing" | "cost" | "waste" | "menu" | "generic" {
  const t = `${d.type ?? ""} ${d.title ?? ""} ${d.action ?? ""}`.toLowerCase();
  if (/price|سعر|تسعير/.test(t)) return "pricing";
  if (/cost|cogs|تكلفة/.test(t)) return "cost";
  if (/waste|leak|هدر|فاقد/.test(t)) return "waste";
  if (/menu|matrix|قائمة/.test(t)) return "menu";
  return "generic";
}

/**
 * Convert a decision into a Hypothesis when readiness/confidence do not
 * justify treating it as an actionable Decision.
 *
 * Returns null when the decision IS ready (caller renders it as a Decision).
 */
export interface SurvivalLike {
  active: boolean;
  maxPilotDays: number;
}

export function decisionToHypothesis(
  decision: DecisionLike,
  trust: TrustLike,
  readinessLevel: "red" | "yellow" | "green",
  survival?: SurvivalLike,
): DecisionHypothesis | null {
  const reliability = decision.reliability ?? 0;
  const kind = detectKind(decision);
  const cogsLow = trust.cogsCoverage < 0.7;
  const isMarginSensitive = kind === "pricing" || kind === "menu" || kind === "cost";

  // Decision-grade: green readiness, reliability ≥ 75, and cost gate satisfied
  // for margin-sensitive families.
  const isReady =
    readinessLevel === "green" &&
    reliability >= 75 &&
    !(isMarginSensitive && cogsLow) &&
    !trust.isProfitHidden;
  if (isReady) return null;

  const mode: HypothesisMode = reliability >= 60 ? "test" : "investigate";

  const requiredData: RequiredDatumSlot[] = [];
  const d = trust.completeness.details;
  if (!d?.sales?.present) requiredData.push(DATA_SLOTS.sales);
  if (!d?.cogs_linkage?.present || cogsLow) requiredData.push(DATA_SLOTS.cogs_linkage);
  if (!d?.expenses?.present) requiredData.push(DATA_SLOTS.expenses);
  if (!d?.financial_statements?.present) requiredData.push(DATA_SLOTS.financial_statements);

  const KIND_TEXT: Record<
    ReturnType<typeof detectKind>,
    Pick<
      DecisionHypothesis,
      | "cause_en" | "cause_ar"
      | "hypothesis_en" | "hypothesis_ar"
      | "pilot_en" | "pilot_ar"
      | "metric_en" | "metric_ar"
      | "scope"
    > & { pilotWindowDays: number }
  > = {
    pricing: {
      cause_en: "Sell-price may be below the market-supported level for this item.",
      cause_ar: "السعر قد يكون أقل من المستوى الذي يتحمله السوق لهذا الصنف.",
      hypothesis_en: "A small price increase will hold demand and lift margin.",
      hypothesis_ar: "زيادة سعرية صغيرة ستحافظ على الطلب وترفع الهامش.",
      pilot_en: "Raise price 5% on ONE top-selling item for 3 days.",
      pilot_ar: "ارفع السعر ٥٪ على صنف واحد الأكثر مبيعًا لمدة ٣ أيام.",
      metric_en: "Units sold vs. 7-day baseline + gross margin per unit.",
      metric_ar: "الوحدات المباعة مقابل خط أساس ٧ أيام + هامش الوحدة.",
      pilotWindowDays: 3,
      scope: { level: "sku", target_en: "Top-selling SKU (single item)", target_ar: "أعلى صنف مبيعًا (صنف واحد)" },
    },
    cost: {
      cause_en: "Unit cost looks high relative to category benchmark — root cause not yet isolated.",
      cause_ar: "تكلفة الوحدة تبدو مرتفعة مقارنة بالمعيار — السبب الجذري لم يُعزَل بعد.",
      hypothesis_en: "Cost is driven by ONE supplier line, not a structural issue.",
      hypothesis_ar: "التكلفة مدفوعة من بند مورد واحد، وليست مشكلة هيكلية.",
      pilot_en: "Audit the top supplier invoice line-by-line vs. receiving note.",
      pilot_ar: "راجع فاتورة المورد الأعلى بندًا ببند مع إيصال الاستلام.",
      metric_en: "Invoice vs. receiving variance (%).",
      metric_ar: "فرق الفاتورة مقابل الاستلام (٪).",
      pilotWindowDays: 2,
      scope: { level: "cost_line", target_en: "Top supplier — last invoice", target_ar: "أعلى مورد — آخر فاتورة" },
    },
    waste: {
      cause_en: "Estimated leakage between purchases and sales is non-zero.",
      cause_ar: "التسرّب المُقدَّر بين المشتريات والمبيعات أكبر من صفر.",
      hypothesis_en: "Most of the leakage is concentrated in 2–3 perishable SKUs.",
      hypothesis_ar: "معظم الفاقد يتركّز في ٢–٣ أصناف قابلة للتلف.",
      pilot_en: "Log daily waste for 5 days on the top-3 perishables.",
      pilot_ar: "سجّل الهدر اليومي ٥ أيام لأعلى ٣ أصناف قابلة للتلف.",
      metric_en: "Declared waste vs. estimated leakage (SAR).",
      metric_ar: "الهدر المُعلَن مقابل التسرّب المُقدَّر (ر.س).",
      pilotWindowDays: 5,
      scope: { level: "sku", target_en: "Top 3 perishable SKUs", target_ar: "أعلى ٣ أصناف قابلة للتلف" },
    },
    menu: {
      cause_en: "Menu mix may be skewed toward low-margin items.",
      cause_ar: "مزيج القائمة قد يكون منحازًا للأصناف منخفضة الهامش.",
      hypothesis_en: "Promoting 1 high-margin item will shift mix without hurting volume.",
      hypothesis_ar: "الترويج لصنف عالي الهامش سيغيّر المزيج دون التأثير على الكميات.",
      pilot_en: "Feature ONE high-margin item for 5 days (POS prompt or table card).",
      pilot_ar: "ميّز صنفًا عالي الهامش لمدة ٥ أيام (POS أو بطاقة طاولة).",
      metric_en: "Mix share of the featured item vs. baseline.",
      metric_ar: "حصة الصنف المميّز مقابل خط الأساس.",
      pilotWindowDays: 5,
      scope: { level: "sku", target_en: "One high-margin SKU", target_ar: "صنف واحد عالي الهامش" },
    },
    generic: {
      cause_en: "Pattern detected but underlying driver not yet confirmed.",
      cause_ar: "نمط مرصود لكن السبب المحرّك لم يُؤكَّد بعد.",
      hypothesis_en: "A small targeted change will move the metric in the expected direction.",
      hypothesis_ar: "تغيير صغير ومحدّد سيحرّك المؤشر في الاتجاه المتوقع.",
      pilot_en: "Apply a 5% change on ONE item / branch / shift for 5 days.",
      pilot_ar: "طبّق تغييرًا ٥٪ على صنف / فرع / وردية واحدة لمدة ٥ أيام.",
      metric_en: "Target KPI vs. matching baseline window.",
      metric_ar: "المؤشر المستهدف مقابل نافذة الأساس المقابلة.",
      pilotWindowDays: 5,
      scope: { level: "sku", target_en: "One SKU or one shift", target_ar: "صنف واحد أو وردية واحدة" },
    },
  };

  const t = KIND_TEXT[kind];

  const learningPath: LearningStep[] = requiredData.map((slot) => ({
    step_en: `Upload ${slot.label_en.toLowerCase()} — ${slot.unlockHint_en.toLowerCase()}.`,
    step_ar: `ارفع ${slot.label_ar} — ${slot.unlockHint_ar}.`,
  }));
  learningPath.push({
    step_en: `Run the pilot above and record the result (Wave B Learning Loop).`,
    step_ar: `نفّذ التجربة أعلاه وسجّل النتيجة (حلقة التعلّم — الموجة ب).`,
  });

  // Survival Mode compresses every pilot to ≤ maxPilotDays.
  const pilotWindowDays = survival?.active
    ? Math.min(t.pilotWindowDays, survival.maxPilotDays)
    : t.pilotWindowDays;

  return {
    mode,
    label_en: mode === "test" ? "Test" : "Investigate",
    label_ar: mode === "test" ? "اختبر" : "استقصِ",
    cause_en: t.cause_en, cause_ar: t.cause_ar,
    hypothesis_en: t.hypothesis_en, hypothesis_ar: t.hypothesis_ar,
    pilot_en: t.pilot_en, pilot_ar: t.pilot_ar,
    metric_en: t.metric_en, metric_ar: t.metric_ar,
    scope: t.scope,
    pilotWindowDays,
    requiredData,
    learningPath,
  };
}

/**
 * Phase 7 · Wave B (Hardening) — Hypothesis validation.
 *
 * Rejects any hypothesis missing scope / metric / duration. The UI uses this
 * to refuse to render generic, decision-disguised "hypotheses".
 */
export function validateHypothesis(h: DecisionHypothesis | null): boolean {
  if (!h) return false;
  if (!h.scope?.target_en || !h.scope?.target_ar) return false;
  if (!h.metric_en?.trim() || !h.metric_ar?.trim()) return false;
  if (!h.pilot_en?.trim() || !h.pilot_ar?.trim()) return false;
  if (!h.pilotWindowDays || h.pilotWindowDays < 1) return false;
  return true;
}

