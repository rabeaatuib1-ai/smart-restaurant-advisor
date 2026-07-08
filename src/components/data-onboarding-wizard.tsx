import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, Circle, ArrowRight, Database, Layers, ReceiptText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { evaluateCompleteness, type DataRequirement } from "@/lib/data-completeness";

interface Step {
  id: DataRequirement;
  en: string;
  ar: string;
  hint_en: string;
  hint_ar: string;
  icon: typeof Database;
  href: string;
}

const STEPS: Step[] = [
  { id: "purchases",   en: "Upload Purchases",       ar: "ارفع المشتريات",
    hint_en: "Add purchase invoices (vendor, item, cost, date).", hint_ar: "أضف فواتير المشتريات (مورد، صنف، تكلفة، تاريخ).",
    icon: Database, href: "/ingest?type=purchases" },
  { id: "cogs_linkage",en: "Map to COGS",            ar: "اربط بتكلفة المبيعات",
    hint_en: "Link each purchase to a consumed inventory item.", hint_ar: "اربط كل مشتراة ببند مخزون مستهلَك.",
    icon: Layers, href: "/ingest?type=cogs" },
  { id: "vat_fields",  en: "Validate VAT",            ar: "تحقّق من ضريبة القيمة المضافة",
    hint_en: "Confirm tax/net split matches 15% (±2%).", hint_ar: "تأكّد من نسبة الضريبة 15٪ (±2٪).",
    icon: ReceiptText, href: "/ingest?type=vat" },
];

export function DataOnboardingWizard() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { user } = useAuth();

  const { data: datasets = [] } = useQuery({
    queryKey: ["data-completeness-datasets", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("datasets")
        .select("id,summary")
        .eq("user_id", user!.id)
        .is("deleted_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });

  const completeness = useMemo(() => evaluateCompleteness(datasets as never), [datasets]);
  if (completeness.coverage === 100) return null;

  const doneCount = STEPS.filter((s) => completeness.details[s.id].present).length;
  const pct = Math.round((doneCount / STEPS.length) * 100);
  const nextStep = STEPS.find((s) => !completeness.details[s.id].present);

  return (
    <section className="rounded-xl border border-primary/30 bg-gradient-to-br from-primary/5 via-card to-card p-5" aria-label="Onboarding wizard">
      <header className="flex items-start justify-between gap-3 mb-4 flex-wrap">
        <div>
          <h2 className="font-display font-semibold text-base leading-tight">
            {ar ? "أكمل إعداد البيانات" : "Complete your data setup"}
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            {ar
              ? `${doneCount} من ${STEPS.length} خطوات مكتملة — أكمل لرفع موثوقية القرارات.`
              : `${doneCount} of ${STEPS.length} steps complete — finish to unlock full decision accuracy.`}
          </p>
        </div>
        <div className="text-end">
          <div className="font-display text-2xl font-bold tabular-nums leading-none text-primary">{pct}%</div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">{ar ? "اكتمال" : "Setup"}</div>
        </div>
      </header>

      <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden mb-4">
        <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
      </div>

      <ol className="space-y-2">
        {STEPS.map((s, idx) => {
          const done = completeness.details[s.id].present;
          const isNext = nextStep?.id === s.id;
          const Icon = s.icon;
          return (
            <li key={s.id} className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 ${done ? "border-[oklch(0.6_0.18_155)]/30 bg-[oklch(0.6_0.18_155)]/5" : isNext ? "border-primary/40 bg-primary/5" : "border-border/60 bg-background/40"}`}>
              {done
                ? <CheckCircle2 className="h-5 w-5 text-[oklch(0.45_0.18_155)] shrink-0" />
                : <Circle className={`h-5 w-5 shrink-0 ${isNext ? "text-primary" : "text-muted-foreground"}`} />}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold flex items-center gap-1.5">
                  <span className="text-[10px] text-muted-foreground tabular-nums">{idx + 1}.</span>
                  <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                  {ar ? s.ar : s.en}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5">{ar ? s.hint_ar : s.hint_en}</div>
              </div>
              {!done && (
                <Button asChild size="sm" variant={isNext ? "default" : "outline"} className="shrink-0">
                  <Link to={s.href as never}>
                    {ar ? "ابدأ" : "Start"} <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
