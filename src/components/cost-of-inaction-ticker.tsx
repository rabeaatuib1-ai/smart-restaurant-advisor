/**
 * Wave 13 — Cost of Inaction live ticker.
 *
 * Shared component that animates the SAR-foregone counter. Re-used by
 * dashboard header, contract cards, and alerts.
 */
import { useEffect, useState } from "react";
import { Flame } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import {
  computeInactionState,
  formatInactionSar,
  inactionUrgencyTier,
  type InactionInputs,
} from "@/lib/cost-of-inaction";

export interface CostOfInactionTickerProps {
  monthlyLossSar: number;
  surfacedAt: string;
  confidence?: number;
  variant?: "inline" | "chip" | "block";
  className?: string;
}

const TIER_STYLES = {
  low: "text-muted-foreground border-muted",
  medium: "text-amber-700 dark:text-amber-300 border-amber-500/40 bg-amber-500/5",
  high: "text-destructive border-destructive/40 bg-destructive/5",
  critical: "text-destructive-foreground border-destructive bg-destructive",
} as const;

export function CostOfInactionTicker({
  monthlyLossSar,
  surfacedAt,
  confidence = 80,
  variant = "chip",
  className = "",
}: CostOfInactionTickerProps) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const inputs: InactionInputs = { monthlyLossSar, surfacedAt, confidence };
  const [state, setState] = useState(() => computeInactionState(inputs));

  useEffect(() => {
    if (monthlyLossSar <= 0) return;
    const id = setInterval(() => setState(computeInactionState(inputs)), 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthlyLossSar, surfacedAt, confidence]);

  if (monthlyLossSar <= 0) return null;

  const tier = inactionUrgencyTier(state);
  const styles = TIER_STYLES[tier];
  const lostLabel = ar ? "خسارة تراكمية" : "lost so far";
  const dripLabel = ar ? "ر.س/يوم" : "SAR/day";

  if (variant === "inline") {
    return (
      <span className={`inline-flex items-center gap-1 text-xs tabular-nums ${styles} ${className}`}>
        <Flame className="h-3 w-3" />
        −{formatInactionSar(state.elapsedSar)} {ar ? "ر.س" : "SAR"} ·
        ~{formatInactionSar(state.perDaySar)} {dripLabel}
      </span>
    );
  }
  if (variant === "block") {
    return (
      <div className={`rounded-md border-2 p-2 text-xs ${styles} ${className}`}>
        <div className="flex items-center gap-1.5 font-semibold">
          <Flame className="h-3.5 w-3.5" />
          {ar ? "تكلفة عدم التحرك" : "Cost of inaction"}
        </div>
        <div className="mt-0.5 tabular-nums">
          <span className="text-base font-bold">−{formatInactionSar(state.elapsedSar)}</span>{" "}
          {ar ? "ر.س " : "SAR "} {lostLabel}
        </div>
        <div className="opacity-80 tabular-nums">
          ~{formatInactionSar(state.perDaySar)} {dripLabel}
        </div>
      </div>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${styles} ${className}`}
      title={ar ? "تكلفة عدم التحرك" : "Cost of inaction"}
    >
      <Flame className="h-3 w-3" />
      −{formatInactionSar(state.elapsedSar)} {ar ? "ر.س" : "SAR"}
    </span>
  );
}
