/**
 * Phase 9 · Wave 9.C — Inline "Why not applied?" micro-feedback.
 *
 * Lightweight popover used on every Dismiss action to capture a structured
 * reason. Persists locally via `adoption-metrics`; later waves can sync to
 * the server through a `decision_outcomes` table.
 */
import { useState } from "react";
import { XCircle } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DISMISS_REASON_LABELS,
  recordDismissReason,
  type DismissReason,
} from "@/lib/adoption-metrics";

export function DismissFeedbackPopover({
  refId,
  onConfirm,
  triggerLabel,
  triggerClassName,
}: {
  refId: string;
  onConfirm: (reason: DismissReason) => void;
  triggerLabel?: string;
  triggerClassName?: string;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [open, setOpen] = useState(false);

  const pick = (reason: DismissReason) => {
    try { recordDismissReason(refId, reason); } catch { /* noop */ }
    setOpen(false);
    onConfirm(reason);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={triggerClassName ?? "inline-flex items-center gap-1 rounded border border-border bg-background/60 px-2 py-1 text-[10px] font-medium text-muted-foreground hover:bg-muted"}
        >
          <XCircle className="h-3 w-3" />
          {triggerLabel ?? (ar ? "تجاهل" : "Dismiss")}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 p-2 text-[11px]">
        <div className="px-1 pb-1.5 font-semibold text-[10px] uppercase tracking-wider text-muted-foreground">
          {ar ? "لماذا لم يُطبَّق؟" : "Why not applied?"}
        </div>
        <ul className="space-y-0.5">
          {(Object.keys(DISMISS_REASON_LABELS) as DismissReason[]).map((r) => (
            <li key={r}>
              <button
                type="button"
                onClick={() => pick(r)}
                className="w-full text-start rounded px-2 py-1 hover:bg-muted"
              >
                {ar ? DISMISS_REASON_LABELS[r].ar : DISMISS_REASON_LABELS[r].en}
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
