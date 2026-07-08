/**
 * Wave 11 · Phase A — Survival Horizon Gauge.
 *
 * Reads `CashFlowBrain` from `financial-nervous-system.ts` and renders
 * "days of cash left" with burn-rate context. Visual-only.
 */

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Activity, TrendingDown, TrendingUp } from "lucide-react";
import type { CashAggregates } from "@/lib/financial-nervous-system";
import { computeCashFlowBrain } from "@/lib/financial-nervous-system";

export interface SurvivalHorizonGaugeProps {
  aggregates: CashAggregates;
}

export function SurvivalHorizonGauge({ aggregates }: SurvivalHorizonGaugeProps) {
  const brain = computeCashFlowBrain(aggregates);

  const tone =
    brain.health === "critical" ? "border-destructive/40 bg-destructive/5"
    : brain.health === "stressed" ? "border-amber-500/40 bg-amber-500/5"
    : brain.health === "watch" ? "border-yellow-500/30 bg-yellow-500/5"
    : "border-emerald-500/30 bg-emerald-500/5";

  const headingTone =
    brain.health === "critical" ? "text-destructive"
    : brain.health === "stressed" ? "text-amber-600 dark:text-amber-400"
    : brain.health === "watch" ? "text-yellow-700 dark:text-yellow-400"
    : "text-emerald-600 dark:text-emerald-400";

  const daysLabel = isFinite(brain.survivalHorizonDays)
    ? `${Math.floor(brain.survivalHorizonDays).toLocaleString()} d`
    : "∞";

  const AccelIcon = brain.acceleration === "worsening" ? TrendingDown
    : brain.acceleration === "improving" ? TrendingUp
    : Activity;

  return (
    <Card className={`border-2 ${tone}`}>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className={`flex items-center gap-2 text-base ${headingTone}`}>
            <Activity className="h-4 w-4" />
            Survival horizon
          </CardTitle>
          <Badge variant="outline" className="uppercase tracking-wide">
            {brain.health}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="flex items-baseline gap-3">
          <span className={`text-3xl font-bold tabular-nums ${headingTone}`}>
            {daysLabel}
          </span>
          <span className="text-xs text-muted-foreground">of cash runway</span>
        </div>
        <p className="text-sm text-muted-foreground">{brain.narrative_en}</p>
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <AccelIcon className="h-3.5 w-3.5" />
          <span className="capitalize">{brain.acceleration}</span>
          {brain.isBurning && (
            <span className="ml-2">
              · 7d burn ≈ {Math.round(brain.shortWindowBurnDailySar).toLocaleString()} SAR/d
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
