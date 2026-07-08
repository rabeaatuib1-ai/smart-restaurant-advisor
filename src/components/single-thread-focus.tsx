/**
 * Wave 12 · Phase A — Single-Thread Execution wrapper.
 *
 * In Survival mode, hides everything except a single primary action so the
 * operator focuses on one decision at a time. Pass-through outside Survival.
 */

import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";

export interface SingleThreadFocusProps {
  systemMode: "survival" | "stabilization" | "growth";
  primary: ReactNode;
  children: ReactNode;
}

export function SingleThreadFocus({ systemMode, primary, children }: SingleThreadFocusProps) {
  if (systemMode !== "survival") {
    return <>{children}</>;
  }
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
        <ShieldAlert className="mt-0.5 h-4 w-4 text-destructive" />
        <div>
          <p className="font-semibold text-destructive">Survival mode — single-thread focus</p>
          <p className="text-xs text-muted-foreground">
            Other panels are hidden until the action below is resolved.
          </p>
        </div>
      </div>
      {primary}
    </div>
  );
}
