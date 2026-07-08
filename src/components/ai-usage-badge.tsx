import { Zap } from "lucide-react";
import { useAiUsage, usagePct } from "@/lib/ai-usage";
import { useI18n } from "@/lib/i18n";

export function AiUsageBadge() {
  const { data } = useAiUsage();
  const { locale } = useI18n();
  const ar = locale === "ar";
  if (!data) return null;

  const pct = usagePct(data);
  const tone =
    pct >= 90 ? "bg-destructive/10 text-destructive border-destructive/30"
    : pct >= 70 ? "bg-warning/10 text-warning-foreground border-warning/30"
    : "bg-secondary text-secondary-foreground border-border";

  const total = data.tokens_in + data.tokens_out;
  const totalK = total >= 1000 ? `${(total / 1000).toFixed(1)}K` : `${total}`;
  const limitK = `${(data.soft_limit / 1000).toFixed(0)}K`;

  return (
    <div
      className={`hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium tabular-nums ${tone}`}
      title={ar
        ? `استخدام الذكاء الاصطناعي هذا الشهر — ${data.call_count} استدعاء`
        : `AI usage this month — ${data.call_count} calls`}
    >
      <Zap className="h-3 w-3" />
      <span dir="ltr">{totalK} / {limitK}</span>
      <span className="opacity-70">·</span>
      <span dir="ltr">{pct}%</span>
    </div>
  );
}
