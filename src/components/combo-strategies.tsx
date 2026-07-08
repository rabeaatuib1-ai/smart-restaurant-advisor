import { ShieldAlert, CheckCircle2 } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import type { ComboStrategy } from "@/lib/decision-enrichment";
import { applyDecision } from "@/lib/decisions.functions";

export function ComboStrategies({ combos, sessionId }: { combos: ComboStrategy[]; sessionId: string | null }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const qc = useQueryClient();
  const apply = useServerFn(applyDecision);

  const mut = useMutation({
    mutationFn: async (combo: ComboStrategy) => {
      for (const d of combo.members) {
        await apply({ data: { ...d, sessionId } });
      }
    },
    onSuccess: () => {
      toast.success(ar ? "تم تطبيق التركيبة" : "Combo applied");
      qc.invalidateQueries({ queryKey: ["decisions-status"] });
      qc.invalidateQueries({ queryKey: ["decisions-all"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (combos.length === 0) return null;
  return (
    <section className="space-y-3">
      <header>
        <h3 className="font-display text-sm font-semibold inline-flex items-center gap-1.5 text-destructive">
          <ShieldAlert className="h-4 w-4" />
          {ar ? "أفضل التركيبات لمعالجة الضغط النقدي" : "Best Combinations for Cashflow Defense"}
        </h3>
      </header>
      <div className="grid gap-3 md:grid-cols-2">
        {combos.map((c) => {
          const coverage = Math.min(100, Math.round(((c.totalCashFreed + c.totalSavings) / Math.max(1, c.shortfall)) * 100));
          return (
            <article key={c.id} className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 shadow-card">
              <div className="flex items-start justify-between gap-2 mb-2">
                <h4 className="font-display text-sm font-semibold">{c.title}</h4>
                <span className={`text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-md ${coverage >= 100 ? "bg-[oklch(0.6_0.18_155)]/15 text-[oklch(0.45_0.18_155)]" : "bg-warning/20 text-[oklch(0.45_0.14_70)]"}`}>
                  {coverage}% {ar ? "تغطية" : "covered"}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground mb-2">
                {ar ? "فجوة:" : "Shortfall:"} <span className="tabular-nums font-semibold">{c.shortfall.toLocaleString()} SAR</span>
              </p>
              <ol className="space-y-1 mb-3">
                {c.members.map((d, i) => (
                  <li key={d.id} className="text-[11px] leading-tight">
                    <span className="font-bold text-primary">{i + 1}.</span>{" "}
                    <span className="font-semibold">{d.title}</span>{" "}
                    <span className="text-muted-foreground">— {d.action}</span>
                  </li>
                ))}
              </ol>
              <button
                onClick={() => mut.mutate(c)}
                disabled={mut.isPending}
                className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {ar ? "تطبيق التركيبة" : "Apply Combo"}
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
