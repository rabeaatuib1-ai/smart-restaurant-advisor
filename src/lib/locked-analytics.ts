/**
 * Phase 9 · Wave 9.B — Locked Analytics Registry.
 *
 * Single source of truth for analytics that require specific data files to
 * unlock. Each entry exposes what's needed, where to perform the unlock,
 * and the impact when unlocked. UI (`UnlockMissionCard`) consumes this
 * registry to render mission-framed progress instead of dead "غير مفعّل"
 * text.
 */

import type { DataRequirement } from "./data-completeness";

export type LockedAnalyticId =
  | "liquidity_debt"
  | "menu_profitability"
  | "anomaly_detection"
  | "supplier_benchmarking";

export type UrgencyTier = "high" | "medium" | "low";

export interface LockedAnalytic {
  id: LockedAnalyticId;
  name_en: string;
  name_ar: string;
  description_en: string;
  description_ar: string;
  requiredFiles: DataRequirement[];
  unlockHref: string;
  impactWhenUnlocked_en: string;
  impactWhenUnlocked_ar: string;
  /** Bilingual revenue-framed line: "You may be losing ~X/week without this". */
  estimatedWeeklyLoss_en: string;
  estimatedWeeklyLoss_ar: string;
  urgencyTier: UrgencyTier;
}

export const LOCKED_ANALYTICS: LockedAnalytic[] = [
  {
    id: "liquidity_debt",
    name_en: "Liquidity & Debt Analysis",
    name_ar: "تحليل السيولة والمديونية",
    description_en: "Current ratio, quick ratio, debt-to-equity, working capital trends.",
    description_ar: "نسبة التداول، النسبة السريعة، الدين إلى حقوق الملكية، رأس المال العامل.",
    requiredFiles: ["financial_statements"],
    unlockHref: "/ingest",
    impactWhenUnlocked_en: "Unlocks survival horizon and cash-burn projections.",
    impactWhenUnlocked_ar: "يفتح أفق البقاء وتوقعات استنزاف النقد.",
    estimatedWeeklyLoss_en: "Without this, cash-burn risk goes unmonitored — potential ~3–5% of weekly revenue at risk.",
    estimatedWeeklyLoss_ar: "بدون هذه البيانات، يبقى استنزاف النقد بلا مراقبة — يُقدَّر بـ ~3–5٪ من الإيرادات الأسبوعية.",
    urgencyTier: "high",
  },
  {
    id: "menu_profitability",
    name_en: "Menu Profitability Matrix",
    name_ar: "مصفوفة ربحية القائمة",
    description_en: "Star / plow-horse / puzzle / dog classification per item.",
    description_ar: "تصنيف نجوم / أحصنة عمل / ألغاز / كلاب لكل صنف.",
    requiredFiles: ["sales", "cogs_linkage"],
    unlockHref: "/ingest",
    impactWhenUnlocked_en: "Enables high-confidence pricing & menu-engineering decisions.",
    impactWhenUnlocked_ar: "يفعّل قرارات تسعير وهندسة قائمة عالية الثقة.",
    estimatedWeeklyLoss_en: "Hidden margin leakage on low-performers may cost ~2–4% of weekly margin.",
    estimatedWeeklyLoss_ar: "تسرّب هامش خفي على الأصناف الضعيفة قد يكلّف ~2–4٪ من الهامش الأسبوعي.",
    urgencyTier: "high",
  },
  {
    id: "anomaly_detection",
    name_en: "Accounting Anomaly Detection",
    name_ar: "اكتشاف الشذوذ المحاسبي",
    description_en: "Outlier transactions, VAT mismatches, fragmented invoices.",
    description_ar: "معاملات شاذة، عدم تطابق ضريبي، فواتير مجزأة.",
    requiredFiles: ["financial_statements", "vat_fields"],
    unlockHref: "/ingest",
    impactWhenUnlocked_en: "Surfaces leakage and compliance risk before they compound.",
    impactWhenUnlocked_ar: "يكشف التسرّب ومخاطر الامتثال قبل تفاقمها.",
    estimatedWeeklyLoss_en: "VAT/outlier exposure may quietly drain ~1–2% weekly until detected.",
    estimatedWeeklyLoss_ar: "قد تستنزف مخاطر الضريبة والاستثناءات ~1–2٪ أسبوعياً حتى يتم اكتشافها.",
    urgencyTier: "medium",
  },
  {
    id: "supplier_benchmarking",
    name_en: "Supplier Benchmarking",
    name_ar: "مقارنة معيارية للموردين",
    description_en: "Price-per-unit drift, lead-time variance, concentration risk.",
    description_ar: "انحراف السعر لكل وحدة، تباين زمن التسليم، تركّز المخاطر.",
    requiredFiles: ["purchases"],
    unlockHref: "/ingest",
    impactWhenUnlocked_en: "Enables data-driven supplier negotiation playbooks.",
    impactWhenUnlocked_ar: "يفعّل دلائل التفاوض مع الموردين المبنية على البيانات.",
    estimatedWeeklyLoss_en: "Price drift across vendors typically costs ~2–3% of weekly purchases.",
    estimatedWeeklyLoss_ar: "انحراف الأسعار بين الموردين يكلّف عادة ~2–3٪ من المشتريات الأسبوعية.",
    urgencyTier: "medium",
  },
];

export interface LockedAnalyticStatus {
  analytic: LockedAnalytic;
  /** Requirements that are already satisfied. */
  satisfied: DataRequirement[];
  /** Requirements still missing. */
  missing: DataRequirement[];
  /** 0..1 progress fraction (satisfied / total). */
  progress: number;
  unlocked: boolean;
}

export function evaluateLockedAnalytics(
  present: DataRequirement[],
): LockedAnalyticStatus[] {
  const set = new Set(present);
  return LOCKED_ANALYTICS.map((a) => {
    const satisfied = a.requiredFiles.filter((r) => set.has(r));
    const missing = a.requiredFiles.filter((r) => !set.has(r));
    const progress = a.requiredFiles.length === 0 ? 1 : satisfied.length / a.requiredFiles.length;
    return { analytic: a, satisfied, missing, progress, unlocked: missing.length === 0 };
  });
}
