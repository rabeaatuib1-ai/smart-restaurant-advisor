/**
 * Phase VII · Wave A — Readiness Banner.
 *
 * Always-visible chip on the dashboard showing the global decision-readiness
 * level so users know which class of recommendation the system is allowed to
 * emit (insights / suggestions / actions).
 */
import { Link } from "@tanstack/react-router";
import { ShieldCheck, ShieldAlert, ShieldX, ArrowRight } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useProfitTrust } from "@/lib/use-profit-trust";
import { readinessLevel } from "@/lib/readiness-gate";

export function ReadinessBanner() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const trust = useProfitTrust();
  const state = readinessLevel(trust, trust.completeness);

  const tone =
    state.level === "green"
      ? "border-[oklch(0.6_0.18_155)]/40 bg-[oklch(0.6_0.18_155)]/10 text-[oklch(0.35_0.18_155)]"
      : state.level === "yellow"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200"
        : "border-destructive/40 bg-destructive/10 text-destructive";

  const Icon = state.level === "green" ? ShieldCheck : state.level === "yellow" ? ShieldAlert : ShieldX;

  return (
    <section className={`rounded-xl border ${tone} p-3 flex items-start gap-3 text-sm`}>
      <Icon className="h-4 w-4 mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="font-semibold leading-tight">
          {ar ? state.label_ar : state.label_en}
          <span className="ms-2 text-[10px] uppercase tracking-wider opacity-70">
            {ar ? "جاهزية القرار" : "Decision readiness"}
          </span>
        </div>
        <div className="text-[12px] opacity-80 mt-0.5">{ar ? state.reason_ar : state.reason_en}</div>
      </div>
      {state.level !== "green" && (
        <Link
          to="/ingest"
          className="shrink-0 inline-flex items-center gap-1 rounded-md border border-current/30 px-2 py-1 text-[11px] font-semibold hover:bg-background/40"
        >
          {ar ? "أكمل البيانات" : "Complete data"}
          <ArrowRight className="h-3 w-3" />
        </Link>
      )}
    </section>
  );
}
