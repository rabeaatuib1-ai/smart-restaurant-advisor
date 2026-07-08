/**
 * Wave 13 — Pricing Guardrail Banner.
 *
 * Surfaces SKUs that violate the pricing floor (cost ≥ price or margin
 * below minimum). Blocking lane is rendered as a hard alert; warn lane
 * collapses underneath.
 */
import { AlertTriangle, ShieldOff } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { classifyPricing } from "@/lib/pricing-enforcer";
import type { SkuPricingInput } from "@/lib/pricing-guardrails";

export interface PricingGuardrailBannerProps {
  items: SkuPricingInput[];
}

export function PricingGuardrailBanner({ items }: PricingGuardrailBannerProps) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  if (items.length === 0) return null;
  const { blocked, warn } = classifyPricing(items);
  if (blocked.length === 0 && warn.length === 0) return null;

  return (
    <section className="space-y-2">
      {blocked.length > 0 && (
        <div className="rounded-lg border-2 border-destructive bg-destructive/10 p-3">
          <div className="flex items-start gap-2">
            <ShieldOff className="h-5 w-5 mt-0.5 shrink-0 text-destructive" />
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-destructive">
                {ar
                  ? `حظر تسعير — ${blocked.length} صنف تباع بخسارة`
                  : `Pricing blocked — ${blocked.length} SKU(s) selling at a loss`}
              </h3>
              <ul className="mt-1.5 space-y-1 text-xs">
                {blocked.slice(0, 5).map((b) => (
                  <li key={b.sku} className="flex items-center justify-between gap-2">
                    <span className="font-semibold truncate">{b.sku}</span>
                    <span className="tabular-nums text-destructive">
                      −{b.lossPerUnitSar.toFixed(2)} {ar ? "ر.س/وحدة" : "SAR/unit"}
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {ar ? "ارفع إلى ≥" : "min price ≥"} {b.suggestedMinPriceSar} {ar ? "ر.س" : "SAR"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
      {warn.length > 0 && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
          <div className="flex items-start gap-2 text-amber-700 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <div className="text-xs">
              {ar
                ? `${warn.length} صنف هامشه دون الحد الأدنى — راجع الأسعار.`
                : `${warn.length} SKU(s) below the minimum margin floor — review pricing.`}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
