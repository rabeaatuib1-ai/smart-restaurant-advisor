import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ListChecks, Play, CheckCircle2, Ban } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { useTr } from "@/lib/text-translator";
import { Button } from "@/components/ui/button";
import {
  listExecutionDecisions,
  updateDecisionStatus,
  type ExecutionStatus,
  type ExecutionDecisionRow,
} from "@/lib/decision-execution.functions";

const COLUMNS: { id: ExecutionStatus; en: string; ar: string; icon: typeof ListChecks }[] = [
  { id: "todo", en: "To Do", ar: "للتنفيذ", icon: ListChecks },
  { id: "in_progress", en: "Doing", ar: "جارٍ", icon: Play },
  { id: "done", en: "Done", ar: "مكتمل", icon: CheckCircle2 },
];

export function DecisionKanban() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const tr = useTr();
  const qc = useQueryClient();
  const list = useServerFn(listExecutionDecisions);
  const updateStatus = useServerFn(updateDecisionStatus);
  const { data = [], isLoading } = useQuery({ queryKey: ["execution-decisions"], queryFn: () => list() });

  const grouped = useMemo(() => {
    const m: Record<ExecutionStatus, ExecutionDecisionRow[]> = {
      todo: [], in_progress: [], done: [], blocked: [], cancelled: [],
    };
    for (const r of data) {
      const s = (r.execution_status ?? "todo") as ExecutionStatus;
      (m[s] ?? m.todo).push(r);
    }
    return m;
  }, [data]);

  const moveMut = useMutation({
    mutationFn: (vars: { id: string; status: ExecutionStatus }) =>
      updateStatus({ data: vars }),
    onSuccess: () => { toast.success(ar ? "تم النقل" : "Moved"); qc.invalidateQueries({ queryKey: ["execution-decisions"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <div className="text-xs text-muted-foreground">{ar ? "جارٍ التحميل…" : "Loading…"}</div>;
  if (data.length === 0) return (
    <div className="rounded-xl border border-dashed border-border bg-card/40 p-8 text-center text-sm text-muted-foreground">
      {ar ? "لا توجد قرارات بعد" : "No decisions yet"}
    </div>
  );

  return (
    <div className="grid gap-3 lg:grid-cols-3">
      {COLUMNS.map((col) => {
        const rows = grouped[col.id];
        const Icon = col.icon;
        return (
          <div key={col.id} className="rounded-xl border border-border bg-card/60 p-3 min-h-[200px]">
            <div className="flex items-center gap-2 mb-3 pb-2 border-b border-border/60">
              <Icon className="h-4 w-4 text-primary" />
              <h3 className="font-display text-sm font-semibold">{ar ? col.ar : col.en}</h3>
              <span className="ms-auto text-[10px] text-muted-foreground tabular-nums">{rows.length}</span>
            </div>
            <div className="space-y-2">
              {rows.length === 0 && (
                <div className="text-[11px] text-muted-foreground text-center py-4">
                  {ar ? "لا شيء هنا" : "Empty"}
                </div>
              )}
              {rows.map((r) => (
                <article key={r.id} className="rounded-lg border border-border/60 bg-background/50 p-2.5">
                  <h4 className="text-xs font-semibold leading-tight mb-1">{tr(r.title)}</h4>
                  <p className="text-[11px] text-muted-foreground line-clamp-2 mb-1.5">{tr(r.action)}</p>
                  {(r.owner_label || r.due_date) && (
                    <div className="text-[10px] text-muted-foreground mb-1.5 flex flex-wrap gap-x-2">
                      {r.owner_label && <span>👤 {r.owner_label}</span>}
                      {r.due_date && <span>📅 {r.due_date}</span>}
                    </div>
                  )}
                  {r.projected_savings_sar != null && (
                    <div className="text-[10px] text-[oklch(0.45_0.18_155)] font-semibold mb-1.5">
                      {Math.round(r.projected_savings_sar).toLocaleString()} SAR
                    </div>
                  )}
                  <div className="flex gap-1 flex-wrap">
                    {col.id !== "todo" && (
                      <Button size="sm" variant="ghost" className="h-6 text-[10px] px-1.5" onClick={() => moveMut.mutate({ id: r.id, status: "todo" })}>← {ar ? "للتنفيذ" : "To Do"}</Button>
                    )}
                    {col.id !== "in_progress" && col.id !== "done" && (
                      <Button size="sm" variant="ghost" className="h-6 text-[10px] px-1.5" onClick={() => moveMut.mutate({ id: r.id, status: "in_progress" })}><Play className="h-3 w-3" />{ar ? "ابدأ" : "Start"}</Button>
                    )}
                    {col.id === "in_progress" && (
                      <Button size="sm" variant="ghost" className="h-6 text-[10px] px-1.5" onClick={() => moveMut.mutate({ id: r.id, status: "done" })}><CheckCircle2 className="h-3 w-3" />{ar ? "أكمل" : "Done"}</Button>
                    )}
                    {col.id !== "done" && (
                      <Button size="sm" variant="ghost" className="h-6 text-[10px] px-1.5 text-muted-foreground ms-auto" onClick={() => moveMut.mutate({ id: r.id, status: "cancelled" })}><Ban className="h-3 w-3" /></Button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
