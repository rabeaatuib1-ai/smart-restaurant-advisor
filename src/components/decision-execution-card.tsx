import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Play, CheckCircle2, Pause, X, Calendar, User, Lock } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  updateDecisionStatus,
  assignDecision,
  recordActualImpact,
  type ExecutionStatus,
  type ExecutionDecisionRow,
} from "@/lib/decision-execution.functions";
import { useProfitTrust } from "@/lib/use-profit-trust";
import { readinessLevel } from "@/lib/readiness-gate";
import { EnforcementGate } from "@/components/enforcement-gate";

export function DecisionExecutionCard({ decision }: { decision: ExecutionDecisionRow }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const qc = useQueryClient();
  const updateStatus = useServerFn(updateDecisionStatus);
  const assign = useServerFn(assignDecision);
  const recordImpact = useServerFn(recordActualImpact);

  const [owner, setOwner] = useState(decision.owner_label ?? "");
  const [due, setDue] = useState(decision.due_date ?? "");
  const [actual, setActual] = useState<string>(decision.actual_savings_sar?.toString() ?? "");

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["execution-decisions"] });
  };

  const statusMut = useMutation({
    mutationFn: (status: ExecutionStatus) => updateStatus({ data: { id: decision.id, status } }),
    onSuccess: () => { toast.success(ar ? "تم تحديث الحالة" : "Status updated"); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const assignMut = useMutation({
    mutationFn: () => assign({ data: { id: decision.id, ownerLabel: owner || null, dueDate: due || null } }),
    onSuccess: () => { toast.success(ar ? "تم الإسناد" : "Assigned"); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const impactMut = useMutation({
    mutationFn: () => recordImpact({ data: { id: decision.id, actualSar: Number(actual) || 0 } }),
    onSuccess: () => { toast.success(ar ? "تم تسجيل الأثر" : "Impact recorded"); invalidate(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const status = (decision.execution_status ?? "todo") as ExecutionStatus;
  const isDone = status === "done";

  // Phase 7 · Wave B · R2 — Execution gate.
  // A task can only be Started when:
  //   • Readiness = green (system-wide decision mode unlocked), AND
  //   • Decision confidence is not "low" (≥75% reliability tier), AND
  //   • Owner + Due date are saved (Expected Outcome already on the decision).
  const trust = useProfitTrust();
  const readiness = readinessLevel(trust, trust.completeness);
  const confidenceOk = decision.confidence !== "low";
  const assignmentOk = !!decision.owner_label && !!decision.due_date;
  const canStart = readiness.level === "green" && confidenceOk && assignmentOk;
  const gateReason = !confidenceOk
    ? (ar
        ? "ثقة القرار منخفضة — حوّله إلى فرضية واختبر قبل التنفيذ."
        : "Decision confidence is low — convert to a hypothesis and pilot first.")
    : readiness.level !== "green"
      ? (ar ? readiness.reason_ar : readiness.reason_en)
      : !assignmentOk
        ? (ar ? "حدّد المسؤول وتاريخ الاستحقاق ثم احفظ قبل البدء." : "Set owner + due date and save before starting.")
        : null;

  return (
    <div className="rounded-lg border border-border/60 bg-background/40 p-3 mt-2 space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-[11px] space-y-1">
          <span className="inline-flex items-center gap-1 text-muted-foreground"><User className="h-3 w-3" />{ar ? "المسؤول" : "Owner"}</span>
          <Input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder={ar ? "محاسب / مدير" : "Accountant / Manager"} className="h-7 text-xs" />
        </label>
        <label className="text-[11px] space-y-1">
          <span className="inline-flex items-center gap-1 text-muted-foreground"><Calendar className="h-3 w-3" />{ar ? "تاريخ الاستحقاق" : "Due date"}</span>
          <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} className="h-7 text-xs" />
        </label>
      </div>

      {gateReason && status !== "in_progress" && !isDone && (
        <div className="flex items-start gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/5 p-2 text-[11px] text-amber-700 dark:text-amber-300">
          <Lock className="h-3 w-3 shrink-0 mt-0.5" />
          <span>{gateReason}</span>
        </div>
      )}

      <div className="flex items-center gap-1.5 flex-wrap">
        <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => assignMut.mutate()} disabled={assignMut.isPending}>
          {ar ? "حفظ" : "Save"}
        </Button>
        <span className="mx-1 text-[10px] text-muted-foreground">·</span>
        {status !== "in_progress" && !isDone && (
          <EnforcementGate kind="generic">
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              onClick={() => statusMut.mutate("in_progress")}
              disabled={!canStart}
              title={canStart ? undefined : gateReason ?? undefined}
            >
              <Play className="h-3 w-3" />{ar ? "ابدأ" : "Start"}
            </Button>
          </EnforcementGate>
        )}
        {!isDone && (
          <Button size="sm" className="h-7 text-[11px]" onClick={() => statusMut.mutate("done")} disabled={status !== "in_progress"}>
            <CheckCircle2 className="h-3 w-3" />{ar ? "أكمل" : "Mark Done"}
          </Button>
        )}
        {!isDone && status !== "blocked" && (
          <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => statusMut.mutate("blocked")}>
            <Pause className="h-3 w-3" />{ar ? "معلّق" : "Block"}
          </Button>
        )}
        {!isDone && (
          <Button size="sm" variant="ghost" className="h-7 text-[11px] text-muted-foreground" onClick={() => statusMut.mutate("cancelled")}>
            <X className="h-3 w-3" />{ar ? "ألغِ" : "Cancel"}
          </Button>
        )}
      </div>

      {isDone && (
        <div className="rounded-md border border-[oklch(0.6_0.18_155)]/30 bg-[oklch(0.6_0.18_155)]/5 p-2 space-y-1.5">
          <div className="text-[10px] uppercase tracking-wider font-semibold text-[oklch(0.45_0.18_155)]">
            {ar ? "سجّل الأثر الفعلي" : "Record actual impact"}
          </div>
          <div className="flex items-center gap-1.5">
            <Input
              type="number"
              inputMode="decimal"
              value={actual}
              onChange={(e) => setActual(e.target.value)}
              placeholder="SAR"
              className="h-7 text-xs"
            />
            <Button size="sm" className="h-7 text-[11px]" onClick={() => impactMut.mutate()} disabled={impactMut.isPending}>
              {ar ? "احفظ" : "Save"}
            </Button>
          </div>
          {decision.accuracy_pct != null && (
            <div className="text-[10px] text-muted-foreground">
              {ar ? "دقة التوقع:" : "Forecast accuracy:"} <span className="tabular-nums font-semibold">{Math.round(decision.accuracy_pct)}%</span>
              {decision.projected_savings_sar != null && (
                <> · {ar ? "متوقع" : "projected"} {Math.round(decision.projected_savings_sar).toLocaleString()} SAR</>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
