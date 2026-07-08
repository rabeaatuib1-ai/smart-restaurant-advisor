/**
 * Phase 9 · Wave 9.C — Guided Recovery Panel.
 *
 * Replaces hard "blocked by data gate" messaging with a constructive
 * recovery flow: shows exactly which files are missing, the expected
 * uplift, and a single CTA that routes to /ingest.
 */
import { Link } from "@tanstack/react-router";
import { ArrowRight, ShieldAlert, CheckCircle2, Lock } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { DataFix, DataHealthReport } from "@/lib/data-health";

export function GuidedRecoveryPanel({
  health, fixes, headline_en, headline_ar,
}: {
  health: Pick<DataHealthReport, "score" | "band">;
  fixes: DataFix[];
  headline_en?: string;
  headline_ar?: string;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  if (fixes.length === 0) return null;

  const totalLift = fixes.reduce((s, f) => s + (f.scoreLift ?? 0), 0);
  const target = Math.min(100, health.score + totalLift);

  return (
    <section
      data-bi="guided-recovery"
      className="rounded-xl border-2 border-amber-500/40 bg-amber-500/5 p-4 space-y-3"
    >
      <header className="flex items-start gap-2">
        <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-300 mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-sm text-amber-700 dark:text-amber-300 leading-tight">
            {ar ? (headline_ar ?? "بوابة البيانات — مسار الاسترداد") : (headline_en ?? "Data Gate — Guided Recovery")}
          </h3>
          <p className="text-[11px] text-foreground/80 mt-0.5">
            {ar
              ? `صحة البيانات ${health.score}/100 — أكمل المهام التالية لرفعها إلى ${target}/100 وفتح القرارات عالية التأثير.`
              : `Data health ${health.score}/100 — complete the steps below to reach ${target}/100 and unlock high-impact decisions.`}
          </p>
        </div>
      </header>
      <ol className="space-y-1.5">
        {fixes.slice(0, 5).map((f) => (
          <li
            key={f.kind}
            className="flex items-center gap-2 rounded-md border border-border bg-background/60 p-2"
          >
            <Lock className="h-3 w-3 text-muted-foreground shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[12px] font-medium leading-tight">
                {ar ? f.title_ar : f.title_en}
              </div>
              <div className="text-[10px] text-muted-foreground">
                {ar ? f.action_ar : f.action_en}
                {f.scoreLift > 0 && (
                  <span className="ms-1 text-[oklch(0.45_0.18_155)] dark:text-[oklch(0.7_0.18_155)]">
                    · +{f.scoreLift} {ar ? "نقطة" : "pts"}
                  </span>
                )}
              </div>
            </div>
            <Link
              to={f.href}
              className="shrink-0 inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/20"
            >
              {ar ? "ابدأ" : "Start"}
              <ArrowRight className="h-3 w-3" />
            </Link>
          </li>
        ))}
      </ol>
      <p className="text-[10px] text-muted-foreground inline-flex items-center gap-1">
        <CheckCircle2 className="h-2.5 w-2.5" />
        {ar
          ? "كل ملف يرفع الموثوقية ويفتح قرارات إضافية."
          : "Each file raises reliability and unlocks more decisions."}
      </p>
    </section>
  );
}
