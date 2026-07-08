import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Sparkles, Play, CheckCircle2, Clock, X } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { useTr } from "@/lib/text-translator";
import { Button } from "@/components/ui/button";
import {
  listExecutionDecisions,
  updateDecisionStatus,
  snoozeDecision,
} from "@/lib/decision-execution.functions";
import { rankForToday } from "@/lib/execution-score";

export function DailyFocus() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const tr = useTr();
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();

  const list = useServerFn(listExecutionDecisions);
  const update = useServerFn(updateDecisionStatus);
  const snooze = useServerFn(snoozeDecision);

  const { data = [] } = useQuery({ queryKey: ["execution-decisions"], queryFn: () => list() });
  const top3 = rankForToday(data);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["execution-decisions"] });

  const startMut = useMutation({
    mutationFn: (id: string) => update({ data: { id, status: "in_progress" } }),
    onSuccess: () => { toast.success(ar ? "تم البدء" : "Started"); invalidate(); },
  });
  const doneMut = useMutation({
    mutationFn: (id: string) => update({ data: { id, status: "done" } }),
    onSuccess: () => { toast.success(ar ? "تم الإكمال" : "Done"); invalidate(); },
  });
  const snoozeMut = useMutation({
    mutationFn: (id: string) => snooze({ data: { id, days: 1 } }),
    onSuccess: () => { toast.success(ar ? "تم التأجيل ليوم" : "Snoozed for 1 day"); invalidate(); },
  });

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        disabled={top3.length === 0}
        className="w-full rounded-xl border border-primary/40 bg-gradient-to-r from-primary/10 via-card to-primary/5 px-5 py-4 flex items-center justify-between gap-3 hover:bg-primary/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-start"
      >
        <div className="flex items-center gap-3">
          <Sparkles className="h-5 w-5 text-primary" />
          <div>
            <div className="font-display font-semibold text-sm">
              {ar ? "ماذا أفعل اليوم؟" : "What should I do today?"}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {top3.length > 0
                ? (ar ? `${top3.length} قرارات ذات أولوية` : `${top3.length} top-priority decisions`)
                : (ar ? "لا توجد إجراءات معلّقة" : "No pending actions")}
            </div>
          </div>
        </div>
        <span className="text-xs font-semibold text-primary">{ar ? "اعرض" : "View"} →</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOpen(false)}>
          <div className="bg-card border border-border rounded-2xl shadow-xl max-w-2xl w-full p-6 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <header className="flex items-center justify-between mb-4 pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-primary" />
                <h2 className="font-display text-lg font-semibold">{ar ? "تركيز اليوم" : "Today's Focus"}</h2>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setOpen(false)}><X className="h-4 w-4" /></Button>
            </header>

            <div className="space-y-3">
              {top3.map((r, i) => (
                <article key={r.id} className="rounded-lg border border-border bg-background/40 p-4">
                  <div className="flex items-start gap-3">
                    <div className="rounded-full bg-primary/10 text-primary font-display font-bold w-7 h-7 flex items-center justify-center text-sm shrink-0">{i + 1}</div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-display font-semibold text-sm leading-tight">{tr(r.title)}</h3>
                      <p className="text-xs text-muted-foreground mt-1">{tr(r.action)}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px] text-muted-foreground">
                        <span className="rounded-md border border-border bg-secondary/40 px-1.5 py-0.5">{ar ? "ثقة" : "Confidence"}: {r.confidence}</span>
                        <span className="rounded-md border border-border bg-secondary/40 px-1.5 py-0.5">{ar ? "قابل للتنفيذ الآن" : "Actionable now"}</span>
                      </div>
                      {r.projected_savings_sar != null && (
                        <div className="text-[11px] font-semibold text-[oklch(0.45_0.18_155)] mt-1.5">
                          ≈ {Math.round(r.projected_savings_sar).toLocaleString()} SAR
                        </div>
                      )}
                      <div className="flex gap-1.5 mt-3 flex-wrap">
                        <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => startMut.mutate(r.id)}>
                          <Play className="h-3 w-3" />{ar ? "ابدأ الآن" : "Start now"}
                        </Button>
                        <Button size="sm" className="h-7 text-[11px]" onClick={() => doneMut.mutate(r.id)}>
                          <CheckCircle2 className="h-3 w-3" />{ar ? "أكمل" : "Mark done"}
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 text-[11px] text-muted-foreground" onClick={() => snoozeMut.mutate(r.id)}>
                          <Clock className="h-3 w-3" />{ar ? "أجّل يومًا" : "Snooze 1d"}
                        </Button>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
