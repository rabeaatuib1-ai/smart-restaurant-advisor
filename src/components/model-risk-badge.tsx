/**
 * Phase 8 · Wave 8.A + Phase 9 · Wave 9.B — Model-based Risk badge.
 *
 * Color-coded tier (red/amber) with a tooltip that explains why this risk
 * tier was assigned. Mounted anywhere `decisionGrade < B`.
 */

import { FlaskConical } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { EvidenceSource } from "@/lib/decision-suppression";

const META: Record<Exclude<EvidenceSource, "actuals">, {
  en: string; ar: string; hint_en: string; hint_ar: string; tier: "high" | "medium"; className: string;
}> = {
  baseline: {
    en: "Model-based risk · Not actuals",
    ar: "تقدير نموذجي · ليست بيانات فعلية",
    hint_en:
      "Why this tier: figure is derived from an industry baseline (no actuals). Treat as directional and validate with a pilot before acting.",
    hint_ar:
      "سبب هذا التصنيف: الرقم مشتق من معيار صناعي (لا توجد بيانات فعلية). اعتبره إرشاديًا وتحقق منه باختبار قبل التنفيذ.",
    tier: "high",
    className:
      "bg-destructive/15 text-destructive border-destructive/40 hover:bg-destructive/20",
  },
  inferred: {
    en: "Inferred · Partial actuals",
    ar: "مستنتج · بيانات فعلية جزئية",
    hint_en:
      "Why this tier: mixed signal — part actuals, part inferred from patterns. Resolve missing data to upgrade trust.",
    hint_ar:
      "سبب هذا التصنيف: إشارة مختلطة — جزء فعلي وجزء مستنتج من الأنماط. أكمل البيانات الناقصة لرفع الثقة.",
    tier: "medium",
    className:
      "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40 hover:bg-amber-500/25",
  },
};

export function ModelRiskBadge({
  source, size = "xs",
}: { source: EvidenceSource; size?: "xs" | "sm" }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  if (source === "actuals") return null;
  const m = META[source];
  const px = size === "xs" ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]";
  const ic = size === "xs" ? "h-3 w-3" : "h-3.5 w-3.5";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border font-semibold uppercase tracking-wider transition-colors ${px} ${m.className}`}
      title={ar ? m.hint_ar : m.hint_en}
      aria-label={ar ? m.ar : m.en}
      data-risk-tier={m.tier}
    >
      <FlaskConical className={ic} />
      <span>{ar ? m.ar : m.en}</span>
    </span>
  );
}
