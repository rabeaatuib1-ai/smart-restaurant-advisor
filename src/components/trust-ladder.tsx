/**
 * Wave 10 · Phase B — Trust Progression Ladder.
 *
 * Visualizes the Locked → Assisted → Autonomous rungs from
 * `unified-trust.ladder`, with the current score plotted against thresholds.
 * Shown inline below the SystemTrustGauge or near any block reason.
 */
import { Lock, HandMetal, Sparkles } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { SystemTrust, TrustRung } from "@/lib/unified-trust";

const RUNG_ICON: Record<TrustRung, typeof Lock> = {
  locked: Lock, assisted: HandMetal, autonomous: Sparkles,
};

export function TrustLadder({ trust }: { trust: SystemTrust }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const current = trust.score;

  return (
    <div className="space-y-1.5">
      <div className="relative h-1.5 rounded-full bg-muted overflow-hidden">
        <div
          className="absolute inset-y-0 left-0 bg-primary transition-all"
          style={{ width: `${current}%` }}
        />
        {/* Threshold ticks */}
        <span className="absolute top-0 bottom-0 w-px bg-foreground/30" style={{ left: "60%" }} />
        <span className="absolute top-0 bottom-0 w-px bg-foreground/30" style={{ left: "80%" }} />
      </div>
      <div className="grid grid-cols-3 text-[10px]">
        {trust.ladder.map((step) => {
          const Icon = RUNG_ICON[step.rung];
          return (
            <div
              key={step.rung}
              className={[
                "inline-flex items-center gap-1",
                step.achieved ? "text-primary font-semibold" : "text-muted-foreground",
              ].join(" ")}
            >
              <Icon className="h-2.5 w-2.5" />
              <span>{ar ? step.label_ar : step.label_en}</span>
              <span className="text-[9px] opacity-70">{step.threshold}+</span>
            </div>
          );
        })}
      </div>
      {trust.stalePenalty > 0 && (
        <div className="text-[10px] text-amber-700 dark:text-amber-300">
          {ar
            ? `بيانات قديمة: −${trust.stalePenalty} نقطة ثقة. حدّث البيانات لاستعادتها.`
            : `Stale data: −${trust.stalePenalty}pt trust. Refresh data to restore.`}
        </div>
      )}
    </div>
  );
}
