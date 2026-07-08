/**
 * Phase VII · Phase 2 — Decision Grade badge.
 *
 * Visible binding for ProfitTrust.decisionGrade. Renders one of three states:
 *   decision    → ✅ Decision-grade   (full system capability)
 *   directional → ⚠️ Directional only (no strategic CTAs)
 *   do-not-rely → ⛔ Do not rely      (suppress insight influence)
 *
 * Placed in KPI headers and insight cards so the user always knows whether
 * the numbers in front of them are decision-grade or merely indicative.
 */

import { ShieldCheck, AlertTriangle, ShieldOff } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { DecisionGrade } from "@/lib/profit-gate";

const META: Record<DecisionGrade, {
  en: string; ar: string; hint_en: string; hint_ar: string;
  className: string; Icon: typeof ShieldCheck;
}> = {
  decision: {
    en: "Decision-grade", ar: "جاهز للقرار",
    hint_en: "Numbers are backed by actual COGS — full advisor capabilities are unlocked.",
    hint_ar: "الأرقام مدعومة بـ COGS فعلي — قدرات المستشار مفعّلة بالكامل.",
    className: "bg-[oklch(0.6_0.18_155)]/15 text-[oklch(0.4_0.18_155)] border-[oklch(0.6_0.18_155)]/40",
    Icon: ShieldCheck,
  },
  directional: {
    en: "Directional only", ar: "إرشادي فقط",
    hint_en: "Numbers indicate direction, not precision. Strategic CTAs are withheld.",
    hint_ar: "الأرقام تشير إلى الاتجاه فقط وليست دقيقة. القرارات الاستراتيجية موقوفة.",
    className: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40",
    Icon: AlertTriangle,
  },
  "do-not-rely": {
    en: "Do not rely", ar: "لا يُعتمد عليه",
    hint_en: "Insufficient cost data — figures cannot drive decisions. Upload COGS to unlock.",
    hint_ar: "بيانات التكلفة غير كافية — لا يمكن اعتماد الأرقام لاتخاذ قرار. ارفع COGS للفتح.",
    className: "bg-destructive/15 text-destructive border-destructive/40",
    Icon: ShieldOff,
  },
};

export function DecisionGradeBadge({
  grade, size = "sm",
}: { grade: DecisionGrade; size?: "xs" | "sm" }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const m = META[grade];
  const px = size === "xs" ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]";
  const ic = size === "xs" ? "h-3 w-3" : "h-3.5 w-3.5";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border font-semibold uppercase tracking-wider ${px} ${m.className}`}
      title={ar ? m.hint_ar : m.hint_en}
    >
      <m.Icon className={ic} />
      {ar ? m.ar : m.en}
    </span>
  );
}
