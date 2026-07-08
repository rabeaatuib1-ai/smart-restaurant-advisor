/**
 * Wave 10 · Phase B — Command Center (upgrade of ActionTriageHeader).
 *
 * Same Red / Amber / Green lanes, now with:
 *   - Financial impact label (SAR/wk or impact-tier)
 *   - Time-sensitivity indicator (Today / This week / This month)
 *   - Direct CTA buttons (Apply / Open / Review) instead of pure scroll
 *
 * The original `ActionTriageHeader` re-exports `CommandCenter` for
 * backward compatibility.
 */
import { useMemo } from "react";
import { AlertTriangle, AlertCircle, CheckCircle2, ArrowRight, Clock, Wallet } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useSystemTrust } from "@/components/system-trust-gauge";
import { useSurvivalSignal } from "@/lib/use-survival-signal";
import { evaluateCriticalCost } from "@/lib/critical-cost-alert";

type Lane = "red" | "amber" | "green";
type TimeSensitivity = "today" | "this_week" | "this_month";

interface TriageItem {
  lane: Lane;
  title_en: string;
  title_ar: string;
  detail_en: string;
  detail_ar: string;
  cta_en: string;
  cta_ar: string;
  anchor: string;
  impact_en: string;
  impact_ar: string;
  sensitivity: TimeSensitivity;
}

const LANE_STYLES: Record<Lane, { border: string; text: string; Icon: typeof AlertTriangle; label_en: string; label_ar: string; cta: string }> = {
  red:   { border: "border-destructive/50 bg-destructive/10", text: "text-destructive",
           Icon: AlertTriangle, label_en: "Critical now", label_ar: "حرج الآن",
           cta: "bg-destructive text-destructive-foreground hover:bg-destructive/90" },
  amber: { border: "border-amber-500/40 bg-amber-500/10",   text: "text-amber-700 dark:text-amber-300",
           Icon: AlertCircle,   label_en: "Needs attention", label_ar: "يحتاج انتباه",
           cta: "bg-amber-500/90 text-white hover:bg-amber-500" },
  green: { border: "border-[oklch(0.6_0.18_155)]/30 bg-[oklch(0.6_0.18_155)]/5",
           text: "text-[oklch(0.45_0.18_155)] dark:text-[oklch(0.7_0.18_155)]",
           Icon: CheckCircle2, label_en: "Take action", label_ar: "اتخذ إجراء",
           cta: "bg-primary text-primary-foreground hover:bg-primary/90" },
};

const SENS_LABEL: Record<TimeSensitivity, { en: string; ar: string }> = {
  today:      { en: "Today",     ar: "اليوم" },
  this_week:  { en: "This week", ar: "هذا الأسبوع" },
  this_month: { en: "This month", ar: "هذا الشهر" },
};

export function CommandCenter() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const trust = useSystemTrust();
  const signal = useSurvivalSignal();
  const cost = evaluateCriticalCost(signal.foodCostRatio, {
    revenue: signal.revenue, cogs: signal.cogs,
  });

  const items = useMemo<TriageItem[]>(() => {
    const out: TriageItem[] = [];
    const weeklyCogsLoss = Math.round(signal.cogs * (cost.recommendedCutPct / 100) / 4.3);

    if (cost.severity === "bleeding" || trust.tier === "suspended") {
      out.push({
        lane: "red",
        title_en: cost.severity === "bleeding" ? "Cash bleed in progress" : "System trust suspended",
        title_ar: cost.severity === "bleeding" ? "نزيف نقدي مستمر" : "ثقة النظام معلّقة",
        detail_en: cost.severity === "bleeding"
          ? `Food cost at ${Math.round(signal.foodCostRatio * 100)}% — losing cash on every sale.`
          : `Trust ${trust.score}/100. Resolve the weakest signal to unlock execution.`,
        detail_ar: cost.severity === "bleeding"
          ? `تكلفة الطعام عند ${Math.round(signal.foodCostRatio * 100)}% — خسارة نقدية على كل عملية بيع.`
          : `الثقة ${trust.score}/100. أصلح الإشارة الأضعف لفتح التنفيذ.`,
        cta_en: cost.severity === "bleeding" ? "Apply safe reduction plan" : "Open trust",
        cta_ar: cost.severity === "bleeding" ? "طبّق خطة الخفض الآمن" : "افتح الثقة",
        anchor: "cash-bleed",
        impact_en: weeklyCogsLoss > 0 ? `~SAR ${weeklyCogsLoss.toLocaleString("en-US")}/wk at stake` : "Cash impact",
        impact_ar: weeklyCogsLoss > 0 ? `~${weeklyCogsLoss.toLocaleString("ar-SA")} ر.س/أسبوع معرّضة` : "أثر نقدي",
        sensitivity: "today",
      });
    } else if (cost.severity === "critical") {
      out.push({
        lane: "red",
        title_en: "Cost ratio critical",
        title_ar: "نسبة التكلفة حرجة",
        detail_en: cost.headline_en,
        detail_ar: cost.headline_ar,
        cta_en: "Review cost panel", cta_ar: "راجع لوحة التكلفة",
        anchor: "cash-bleed",
        impact_en: "Margin at risk",
        impact_ar: "الهامش معرّض للخطر",
        sensitivity: "today",
      });
    }

    if (trust.tier === "restricted" || (cost.severity === "warning" && out.length === 0)) {
      out.push({
        lane: "amber",
        title_en: trust.tier === "restricted" ? "Restricted execution mode" : "Cost ratio warning",
        title_ar: trust.tier === "restricted" ? "وضع تنفيذ مقيّد" : "تحذير نسبة التكلفة",
        detail_en: trust.tier === "restricted"
          ? `Trust ${trust.score}/100 — high-impact decisions are soft-blocked.`
          : cost.headline_en,
        detail_ar: trust.tier === "restricted"
          ? `الثقة ${trust.score}/100 — القرارات عالية التأثير محجوبة احترازياً.`
          : cost.headline_ar,
        cta_en: "Open trust panel", cta_ar: "افتح لوحة الثقة",
        anchor: "system-trust",
        impact_en: trust.tier === "restricted" ? `+${100 - trust.score}pt trust to unlock` : "Margin watch",
        impact_ar: trust.tier === "restricted" ? `+${100 - trust.score} نقطة ثقة للفتح` : "مراقبة الهامش",
        sensitivity: "this_week",
      });
    }

    out.push({
      lane: "green",
      title_en: trust.tier === "authoritative"
        ? "All green — execute the top decision"
        : "Improve trust to unlock execution",
      title_ar: trust.tier === "authoritative"
        ? "كل المؤشرات خضراء — نفّذ القرار الأعلى أولوية"
        : "ارفع الثقة لفتح التنفيذ",
      detail_en: trust.tier === "authoritative"
        ? "Head to the Decision Board to start the top-ranked action."
        : "Complete the Data Health fixes to raise system trust.",
      detail_ar: trust.tier === "authoritative"
        ? "افتح لوحة القرارات وابدأ الإجراء الأعلى ترتيباً."
        : "أكمل إصلاحات صحة البيانات لرفع ثقة النظام.",
      cta_en: trust.tier === "authoritative" ? "Open decisions" : "Open data health",
      cta_ar: trust.tier === "authoritative" ? "افتح القرارات" : "افتح صحة البيانات",
      anchor: trust.tier === "authoritative" ? "decision-board" : "data-health",
      impact_en: trust.tier === "authoritative" ? "Execution unlocked" : "Unlock revenue insights",
      impact_ar: trust.tier === "authoritative" ? "التنفيذ مفتوح" : "افتح رؤى الإيرادات",
      sensitivity: trust.tier === "authoritative" ? "this_week" : "this_month",
    });

    return out;
  }, [trust, cost, signal]);

  const scrollTo = (id: string) => {
    if (typeof document === "undefined") return;
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <section
      data-bi="command-center"
      aria-label={ar ? "مركز القيادة" : "Command center"}
      className="grid gap-2 md:grid-cols-3"
    >
      {items.map((it, idx) => {
        const s = LANE_STYLES[it.lane];
        const sens = SENS_LABEL[it.sensitivity];
        return (
          <article
            key={idx}
            className={`rounded-lg border-2 p-3 space-y-1.5 ${s.border}`}
          >
            <header className="flex items-center justify-between gap-2">
              <span className={`inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-bold ${s.text}`}>
                <s.Icon className="h-3 w-3" />
                {ar ? s.label_ar : s.label_en}
              </span>
              <span className="inline-flex items-center gap-1 text-[9px] uppercase tracking-wider text-muted-foreground">
                <Clock className="h-2.5 w-2.5" />
                {ar ? sens.ar : sens.en}
              </span>
            </header>
            <h3 className={`text-sm font-semibold leading-tight ${s.text}`}>
              {ar ? it.title_ar : it.title_en}
            </h3>
            <p className="text-[11px] text-foreground/85">
              {ar ? it.detail_ar : it.detail_en}
            </p>
            <div className="flex items-center gap-1.5 text-[10px] text-foreground/75">
              <Wallet className="h-2.5 w-2.5" />
              <span className="font-semibold">{ar ? it.impact_ar : it.impact_en}</span>
            </div>
            <button
              type="button"
              onClick={() => scrollTo(it.anchor)}
              className={`w-full inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${s.cta}`}
            >
              {ar ? it.cta_ar : it.cta_en}
              <ArrowRight className="h-3 w-3" />
            </button>
          </article>
        );
      })}
    </section>
  );
}

/** Back-compat alias — existing imports continue to work. */
export const ActionTriageHeader = CommandCenter;
