import { createFileRoute } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { RulesSettings } from "@/components/rules-settings";

export const Route = createFileRoute("/_authenticated/settings/rules")({
  head: () => ({ meta: [{ title: "Rule Engine — Smart Advisor" }] }),
  component: RulesPage,
});

function RulesPage() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  return (
    <div className="container mx-auto px-4 py-6 space-y-4 max-w-3xl">
      <header>
        <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">{ar ? "الإعدادات" : "Settings"}</div>
        <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight">{ar ? "محرك القواعد المالية" : "Financial Rule Engine"}</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {ar ? "ضبط عتبات الموافقة، اكتشاف ضريبة القيمة المضافة، وتضخم الخصومات." : "Tune approval thresholds, VAT mismatch detection, and discount inflation triggers."}
        </p>
      </header>
      <RulesSettings />
    </div>
  );
}
