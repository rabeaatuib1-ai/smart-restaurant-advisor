/**
 * Wave 10 · Phase B — First 24-h Guided Activation.
 *
 * Auto-renders for new accounts (dataset count < activation threshold).
 * Predefined onboarding path with immediate-value preview after each step:
 *   1. Upload sales       → unlocks revenue & menu insights
 *   2. Upload purchases   → unlocks COGS & supplier scoring
 *   3. Link items         → unlocks margin & menu engineering
 *
 * Each step is one tap to the relevant ingest surface.
 */
import { Link } from "@tanstack/react-router";
import { CheckCircle2, Circle, ArrowRight, Sparkles } from "lucide-react";
import { useI18n } from "@/lib/i18n";

interface Step {
  id: "sales" | "purchases" | "items";
  title_en: string;
  title_ar: string;
  value_en: string;
  value_ar: string;
}

const STEPS: Step[] = [
  {
    id: "sales",
    title_en: "Upload sales (last 4 weeks)",
    title_ar: "ارفع المبيعات (آخر 4 أسابيع)",
    value_en: "Unlocks revenue trend, top items, and daily focus.",
    value_ar: "يفتح اتجاه الإيراد، أعلى الأصناف، والتركيز اليومي.",
  },
  {
    id: "purchases",
    title_en: "Upload purchase invoices",
    title_ar: "ارفع فواتير المشتريات",
    value_en: "Unlocks COGS, supplier scoring, and waste detection.",
    value_ar: "يفتح تكلفة البضاعة، تصنيف الموردين، وكشف الهدر.",
  },
  {
    id: "items",
    title_en: "Link items to recipes / SKUs",
    title_ar: "اربط الأصناف بالوصفات / SKUs",
    value_en: "Unlocks margin per item, menu engineering matrix.",
    value_ar: "يفتح هامش كل صنف، مصفوفة هندسة القائمة.",
  },
];

export function FirstTimeActivation({
  hasSales, hasPurchases, hasItems,
}: {
  hasSales: boolean;
  hasPurchases: boolean;
  hasItems: boolean;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";

  const completed = [hasSales, hasPurchases, hasItems].filter(Boolean).length;
  if (completed >= STEPS.length) return null;

  const done: Record<Step["id"], boolean> = {
    sales: hasSales, purchases: hasPurchases, items: hasItems,
  };

  return (
    <section
      data-bi="first-activation"
      className="rounded-xl border-2 border-primary/30 bg-primary/5 p-4 space-y-3"
    >
      <header className="flex items-start justify-between gap-3">
        <div>
          <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
            <Sparkles className="h-4 w-4" />
            {ar ? "تفعيل أول 24 ساعة" : "First 24h activation"}
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {ar
              ? `أكمل ${STEPS.length} خطوات لتفعيل الذكاء الكامل. كل خطوة تفتح قيمة فورية.`
              : `Complete ${STEPS.length} steps to activate full intelligence. Each step unlocks immediate value.`}
          </p>
        </div>
        <span className="shrink-0 text-[11px] font-bold tabular-nums text-primary">
          {completed}/{STEPS.length}
        </span>
      </header>

      <div className="h-1.5 rounded-full bg-muted overflow-hidden">
        <div
          className="h-full bg-primary transition-all"
          style={{ width: `${(completed / STEPS.length) * 100}%` }}
        />
      </div>

      <ol className="space-y-2">
        {STEPS.map((s, i) => {
          const isDone = done[s.id];
          return (
            <li
              key={s.id}
              className={[
                "rounded-lg border p-2.5 flex items-start gap-2",
                isDone
                  ? "border-[oklch(0.6_0.18_155)]/30 bg-[oklch(0.6_0.18_155)]/5"
                  : "border-border bg-background/60",
              ].join(" ")}
            >
              {isDone
                ? <CheckCircle2 className="h-4 w-4 text-[oklch(0.45_0.18_155)] dark:text-[oklch(0.7_0.18_155)] mt-0.5 shrink-0" />
                : <Circle className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />}
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-semibold leading-tight">
                  {i + 1}. {ar ? s.title_ar : s.title_en}
                </div>
                <p className="text-[10px] text-muted-foreground mt-0.5">
                  {ar ? s.value_ar : s.value_en}
                </p>
              </div>
              {!isDone && (
                <Link
                  to="/ingest"
                  className="shrink-0 inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-[10px] font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  {ar ? "ابدأ" : "Start"}
                  <ArrowRight className="h-3 w-3" />
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
