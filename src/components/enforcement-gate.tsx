/**
 * Wave 10 · Phase A — Enforcement Gate.
 *
 * Wrapper that renders execution CTAs (`children`) with the proper
 * Decision Enforcement Layer verdict applied:
 *   - allow      → render children as-is
 *   - warn       → render children + caution row
 *   - block_soft → disable children pointer events, show reason + override
 *   - block_hard → replace children with reason + optional recovery CTA
 *
 * Components stay declarative — no per-CTA gating logic duplicated.
 */
import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Lock, AlertTriangle, Info, ArrowRight } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import {
  resolveEnforcement,
  type DecisionKind,
  type EnforcementVerdict,
} from "@/lib/decision-enforcement";
import { useSystemTrust } from "@/components/system-trust-gauge";
import { useSurvivalSignal } from "@/lib/use-survival-signal";
import { evaluateCriticalCost } from "@/lib/critical-cost-alert";
import type { PurchaseVerdict } from "@/lib/purchase-guard";

interface Props {
  kind: DecisionKind;
  children: ReactNode;
  /** Optional purchase verdict for purchase_* kinds. */
  purchaseVerdict?: PurchaseVerdict;
  /** When true, render even an `allow` verdict with no chrome. */
  silentOnAllow?: boolean;
  className?: string;
}

export function EnforcementGate({
  kind, children, purchaseVerdict, silentOnAllow = true, className = "",
}: Props) {
  const verdict = useEnforcementVerdict(kind, purchaseVerdict);
  return (
    <EnforcementGateView
      verdict={verdict}
      silentOnAllow={silentOnAllow}
      className={className}
    >
      {children}
    </EnforcementGateView>
  );
}

export function useEnforcementVerdict(
  kind: DecisionKind,
  purchaseVerdict?: PurchaseVerdict,
): EnforcementVerdict {
  const trust = useSystemTrust();
  const signal = useSurvivalSignal();
  const cost = evaluateCriticalCost(signal.foodCostRatio, {
    revenue: signal.revenue, cogs: signal.cogs,
  });
  return resolveEnforcement({
    kind,
    trust,
    costSeverity: cost.severity,
    purchaseVerdict,
  });
}

function EnforcementGateView({
  verdict, children, silentOnAllow, className,
}: {
  verdict: EnforcementVerdict;
  children: ReactNode;
  silentOnAllow: boolean;
  className: string;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [overridden, setOverridden] = useState(false);

  if (verdict.mode === "allow") {
    return silentOnAllow ? <>{children}</> : (
      <div className={className}>
        {children}
        <p className="mt-1 text-[10px] text-muted-foreground inline-flex items-center gap-1">
          <Info className="h-2.5 w-2.5" /> {ar ? verdict.reason_ar : verdict.reason_en}
        </p>
      </div>
    );
  }

  if (verdict.mode === "warn") {
    return (
      <div className={`space-y-1.5 ${className}`}>
        {children}
        <div className="flex items-start gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/5 p-2 text-[11px] text-amber-700 dark:text-amber-300">
          <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
          <span>{ar ? verdict.reason_ar : verdict.reason_en}</span>
        </div>
      </div>
    );
  }

  if (verdict.mode === "block_soft") {
    if (overridden) {
      return (
        <div className={`space-y-1.5 ${className}`}>
          {children}
          <p className="text-[10px] text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
            <AlertTriangle className="h-2.5 w-2.5" />
            {ar ? "تم التنفيذ بتجاوز يدوي — تم التسجيل." : "Manual override applied — logged."}
          </p>
        </div>
      );
    }
    return (
      <div className={`space-y-1.5 ${className}`}>
        <div className="opacity-50 pointer-events-none select-none" aria-disabled>
          {children}
        </div>
        <div className="flex items-start gap-2 rounded-md border-2 border-amber-500/40 bg-amber-500/5 p-2 text-[11px]">
          <Lock className="h-3 w-3 mt-0.5 shrink-0 text-amber-700 dark:text-amber-300" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-amber-700 dark:text-amber-300">
              {ar ? "محجوب احترازياً" : "Soft-blocked"}
            </div>
            <div className="text-amber-700/90 dark:text-amber-300/90">
              {ar ? verdict.reason_ar : verdict.reason_en}
            </div>
            {verdict.allowOverride && (
              <button
                type="button"
                onClick={() => setOverridden(true)}
                className="mt-1 text-[10px] font-semibold underline underline-offset-2 hover:opacity-80"
              >
                {ar ? "تنفيذ بتجاوز يدوي" : "Override and proceed"}
              </button>
            )}
            {verdict.unlock && (
              <div className="mt-1.5">
                <UnlockPanel unlock={verdict.unlock} ar={ar} />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // block_hard
  return (
    <div className={`rounded-md border-2 border-destructive/40 bg-destructive/5 p-2 text-[11px] space-y-1.5 ${className}`}>
      <div className="flex items-start gap-2">
        <Lock className="h-3 w-3 mt-0.5 shrink-0 text-destructive" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-destructive">
            {ar ? "تنفيذ معلّق" : "Execution suspended"}
          </div>
          <div className="text-destructive/90">
            {ar ? verdict.reason_ar : verdict.reason_en}
          </div>
        </div>
      </div>
      {verdict.unlock && <UnlockPanel unlock={verdict.unlock} ar={ar} />}
      {verdict.recoveryHref && !verdict.unlock && (
        <Link
          to={verdict.recoveryHref}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-destructive underline underline-offset-2"
        >
          {ar ? "افتح مسار الاسترداد" : "Open recovery path"}
          <ArrowRight className="h-3 w-3" />
        </Link>
      )}
    </div>
  );
}

function UnlockPanel({ unlock, ar }: { unlock: NonNullable<EnforcementVerdict["unlock"]>; ar: boolean }) {
  const steps = ar ? unlock.steps_ar : unlock.steps_en;
  const impact = ar ? unlock.impactCopy_ar : unlock.impactCopy_en;
  return (
    <div className="rounded border border-destructive/30 bg-background/60 p-2 space-y-1">
      <div className="text-[10px] uppercase tracking-wider text-destructive font-bold">
        {ar ? "كيف تفتح التنفيذ" : "How to unlock execution"}
      </div>
      <ol className="text-[11px] list-decimal ps-4 space-y-0.5">
        {steps.map((s, i) => <li key={i}>{s}</li>)}
      </ol>
      <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
        <span className="text-[10px] text-muted-foreground">
          ⏱ ~{unlock.etaMin}{ar ? " د" : "m"} · +{unlock.trustGain} {ar ? "ثقة" : "trust"} · {impact}
        </span>
        <Link
          to={unlock.href}
          className="inline-flex items-center gap-1 rounded-md bg-destructive px-2 py-0.5 text-[10px] font-semibold text-destructive-foreground hover:bg-destructive/90"
        >
          {ar ? "ابدأ الفتح" : "Start unlock"}
          <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}
