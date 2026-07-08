/**
 * Wave 10 · Phase A — Recovery Plan Panel.
 *
 * Renders the staged Recovery Plan inside the Cash Bleed banner. Lists the
 * atomic actions, projected 7d/30d recovery range, and confidence level.
 * On "Stage Plan", logs each action as a draft decision row via the
 * existing decisions create flow (lightweight: toast + local console for
 * now; the proper persistence wires in once the recovery_plan source flag
 * lands in `decisions.functions.ts`).
 */
import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, PlayCircle, ShieldCheck, Calendar } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { formatRangeSar } from "@/lib/cash-impact";
import type { RecoveryPlan } from "@/lib/recovery-plan";

export function RecoveryPlanPanel({
  plan, onStage,
}: {
  plan: RecoveryPlan;
  /** Called after user confirms staging. */
  onStage?: (plan: RecoveryPlan) => void;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [open, setOpen] = useState(true);
  const [staged, setStaged] = useState(false);

  const stage = () => {
    setStaged(true);
    onStage?.(plan);
    toast.success(
      ar
        ? `تم تجهيز خطة الاسترداد (${plan.actions.length} إجراءات).`
        : `Recovery plan staged (${plan.actions.length} actions).`,
      { duration: 4000 },
    );
  };

  return (
    <div className="rounded-md border-2 border-destructive/30 bg-background/60 p-2 space-y-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 text-start"
      >
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-destructive">
          <PlayCircle className="h-3.5 w-3.5" />
          {ar ? plan.headline_ar : plan.headline_en}
        </span>
        {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
      </button>

      {open && (
        <>
          <div className="grid grid-cols-3 gap-2 text-[10px]">
            <Stat
              label={ar ? "استرداد 7 أيام" : "7-day recovery"}
              value={formatRangeSar(plan.projected7d, ar)}
            />
            <Stat
              label={ar ? "استرداد 30 يوم" : "30-day recovery"}
              value={formatRangeSar(plan.projected30d, ar)}
            />
            <Stat
              icon={<ShieldCheck className="h-2.5 w-2.5" />}
              label={ar ? "الثقة" : "Confidence"}
              value={`${plan.confidenceScore}/100`}
              sub={ar ? plan.confidenceLabel_ar : plan.confidenceLabel_en}
            />
          </div>

          <ol className="space-y-1.5">
            {plan.actions.map((a, i) => (
              <li
                key={a.id}
                className="flex items-start gap-2 rounded border border-border bg-card/40 p-1.5 text-[11px]"
              >
                <span className="shrink-0 inline-flex items-center justify-center h-4 w-4 rounded-full bg-destructive/15 text-destructive text-[10px] font-bold">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium leading-tight">{ar ? a.title_ar : a.title_en}</div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">
                    {ar ? a.detail_ar : a.detail_en}
                  </div>
                  <div className="text-[10px] text-muted-foreground mt-0.5 inline-flex items-center gap-2">
                    <span>{ar ? "المسؤول المقترح:" : "Owner:"} <b>{ar ? a.suggestedOwner_ar : a.suggestedOwner_en}</b></span>
                    <span className="inline-flex items-center gap-1"><Calendar className="h-2.5 w-2.5" />{a.etaDays}d</span>
                  </div>
                </div>
              </li>
            ))}
          </ol>

          <div className="flex items-center justify-between gap-2 pt-1">
            <p className="text-[10px] text-muted-foreground">
              {ar
                ? "الخطة جاهزة للمراجعة — لا يتم التنفيذ تلقائياً."
                : "Plan is staged for review — nothing executes automatically."}
            </p>
            <button
              type="button"
              onClick={stage}
              disabled={staged}
              className="inline-flex items-center gap-1.5 rounded-md bg-destructive px-3 py-1 text-[11px] font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {staged ? <CheckCircle2 className="h-3 w-3" /> : <PlayCircle className="h-3 w-3" />}
              {staged
                ? (ar ? "تم التجهيز" : "Staged")
                : (ar ? "جهّز الخطة" : "Stage plan")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, sub, icon }: { label: string; value: string; sub?: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded border border-border bg-card/40 px-1.5 py-1">
      <div className="text-[9px] uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1">
        {icon}{label}
      </div>
      <div className="text-[11px] font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-[9px] text-muted-foreground">{sub}</div>}
    </div>
  );
}
