/**
 * Wave 10 · Phase B — Estimated vs Actual Badge.
 *
 * Tiny inline marker users can drop next to any KPI/metric where the
 * value isn't derived from raw user data (i.e. it's a model baseline or
 * an inferred estimate). Solves the "32% estimated baseline → user
 * mistakes it for real" transparency gap.
 */
import { Info, CheckCheck } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export type ValueOrigin = "actual" | "estimated" | "modeled";

const TONE: Record<ValueOrigin, string> = {
  actual:    "border-[oklch(0.6_0.18_155)]/30 bg-[oklch(0.6_0.18_155)]/10 text-[oklch(0.45_0.18_155)] dark:text-[oklch(0.7_0.18_155)]",
  estimated: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  modeled:   "border-border bg-muted text-muted-foreground",
};

const LABEL: Record<ValueOrigin, { en: string; ar: string }> = {
  actual:    { en: "Actual",    ar: "فعلي" },
  estimated: { en: "Estimated", ar: "تقديري" },
  modeled:   { en: "Modeled",   ar: "نموذجي" },
};

export function EstimatedActualBadge({
  origin, title, className = "",
}: {
  origin: ValueOrigin;
  /** Optional tooltip with formula or source. */
  title?: string;
  className?: string;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const Icon = origin === "actual" ? CheckCheck : Info;
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded border px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider ${TONE[origin]} ${className}`}
    >
      <Icon className="h-2.5 w-2.5" />
      {ar ? LABEL[origin].ar : LABEL[origin].en}
    </span>
  );
}
