/**
 * Wave 12 · Phase A — Execution Contract Card.
 *
 * Replaces the loose CTAs on NextBestActionCard when a pipeline plan exists.
 * Shows the contract terms (owner, deadline, expected SAR) and exposes
 * Commit / Start / Done / Fail controls wired to `decision-contract.ts`.
 *
 * Visual-only over selectors — does NOT make decisions on its own.
 */

import { useState, useTransition } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Clock, Target, User, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import type { PipelinePlan } from "@/lib/execution-pipeline";
import {
  commitDecision,
  setCommitmentStatus,
  hoursUntilDeadline,
  type CommitmentStatus,
} from "@/lib/decision-contract";
import { CostOfInactionTicker } from "@/components/cost-of-inaction-ticker";
import { nextEscalationLevel } from "@/lib/accountability-engine";

export interface ExecutionContractCardProps {
  plan: PipelinePlan;
  /** Current contract status if one already exists on the decision. */
  initialStatus?: CommitmentStatus;
  onStatusChange?: (status: CommitmentStatus) => void;
}

const STATUS_LABEL: Record<CommitmentStatus, string> = {
  uncommitted: "Uncommitted",
  committed: "Committed",
  in_progress: "In progress",
  completed: "Completed",
  failed: "Failed",
};

const STATUS_VARIANT: Record<CommitmentStatus, "secondary" | "default" | "destructive" | "outline"> = {
  uncommitted: "outline",
  committed: "secondary",
  in_progress: "default",
  completed: "default",
  failed: "destructive",
};

export function ExecutionContractCard({
  plan,
  initialStatus = "uncommitted",
  onStatusChange,
}: ExecutionContractCardProps) {
  const [status, setStatus] = useState<CommitmentStatus>(initialStatus);
  const [pending, startTransition] = useTransition();
  const hrs = hoursUntilDeadline(plan.deadline);
  const overdue = hrs < 0 && status !== "completed" && status !== "failed";

  const mutate = async (next: CommitmentStatus) => {
    startTransition(() => {
      (async () => {
        try {
          if (next === "committed" && status === "uncommitted") {
            await commitDecision({
              decisionId: plan.candidate.id,
              ownerId: plan.ownerSuggested ?? "",
              deadline: plan.deadline,
              expectedSar: plan.expectedSar,
            });
          } else {
            await setCommitmentStatus(plan.candidate.id, next);
          }
          setStatus(next);
          onStatusChange?.(next);
          toast.success(`Decision marked ${STATUS_LABEL[next]}`);
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Failed to update contract");
        }
      })();
    });
  };

  const deadlineLabel = overdue
    ? `Overdue by ${Math.abs(Math.round(hrs))}h`
    : hrs < 24
      ? `Due in ${Math.max(0, Math.round(hrs))}h`
      : `Due in ${Math.round(hrs / 24)}d`;

  const escalation = nextEscalationLevel({
    deadline: plan.deadline,
    status,
    committedAt: null,
  });
  const escalationBadgeVariant =
    escalation.level === 3 ? "destructive"
      : escalation.level === 2 ? "default"
        : escalation.level === 1 ? "secondary"
          : "outline";
  const escalationLabel =
    escalation.level === 3 ? "Reassign"
      : escalation.level === 2 ? "Overdue"
        : escalation.level === 1 ? "Nudge"
          : null;

  // Surface a live cost-of-inaction ticker derived from the contract's expected SAR.
  const monthlyLossSar = Math.max(0, plan.expectedSar);

  return (
    <Card className={`border-2 ${overdue ? "border-destructive/50 bg-destructive/5" : "border-primary/40"}`}>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Target className="h-5 w-5" />
            Execution Contract
          </CardTitle>
          <div className="flex items-center gap-1.5">
            {escalationLabel && (
              <Badge variant={escalationBadgeVariant} className="text-[10px] uppercase">
                {escalationLabel}
              </Badge>
            )}
            <Badge variant={STATUS_VARIANT[status]} className="uppercase tracking-wide">
              {STATUS_LABEL[status]}
            </Badge>
          </div>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{plan.rationale_en}</p>
      </CardHeader>

      <CardContent className="space-y-4">
        <div>
          <h3 className="text-base font-semibold">{plan.candidate.title_en}</h3>
          {plan.candidate.body_en && (
            <p className="mt-1 text-sm text-muted-foreground line-clamp-2">
              {plan.candidate.body_en}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
          <div className="flex items-center gap-2 rounded-md border bg-muted/30 p-2">
            <User className="h-4 w-4 text-muted-foreground" />
            <span className="truncate text-xs">
              {plan.ownerSuggested ? "You" : "Unassigned"}
            </span>
          </div>
          <div className={`flex items-center gap-2 rounded-md border p-2 ${overdue ? "border-destructive/40 bg-destructive/10" : "bg-muted/30"}`}>
            {overdue ? <AlertTriangle className="h-4 w-4 text-destructive" /> : <Clock className="h-4 w-4 text-muted-foreground" />}
            <span className="text-xs">{deadlineLabel}</span>
          </div>
          <div className="flex items-center gap-2 rounded-md border bg-muted/30 p-2">
            <span className="text-xs font-semibold tabular-nums">
              {Math.round(plan.expectedSar).toLocaleString()} SAR
            </span>
            <span className="text-[10px] uppercase text-muted-foreground">impact</span>
          </div>
        </div>

        {monthlyLossSar > 0 && status !== "completed" && status !== "failed" && (
          <CostOfInactionTicker
            monthlyLossSar={monthlyLossSar}
            surfacedAt={plan.deadline}
            confidence={80}
            variant="block"
          />
        )}

        {plan.autoApply && (
          <div className="rounded-md border border-primary/40 bg-primary/5 p-2 text-xs">
            Autonomous Mode: this decision auto-applied. Override controls below.
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {status === "uncommitted" && (
            <Button size="sm" disabled={pending} onClick={() => mutate("committed")}>
              Commit
            </Button>
          )}
          {(status === "committed" || status === "uncommitted") && (
            <Button size="sm" variant="default" disabled={pending} onClick={() => mutate("in_progress")}>
              Start now
            </Button>
          )}
          {status !== "completed" && status !== "failed" && (
            <>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => mutate("completed")}>
                Done
              </Button>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => mutate("failed")}>
                Mark failed
              </Button>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
