/**
 * Wave 13 — Accountability Panel.
 *
 * Surfaces Execution Score, contract honor rate, median time-to-action,
 * and a list of overdue contracts with escalation levels.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Gauge, Clock, AlertTriangle, ShieldCheck } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import {
  computeUserExecutionScore,
  nextEscalationLevel,
  slaForContract,
  escalationCostSar,
  type ContractRow,
} from "@/lib/accountability-engine";

const ESC_VARIANTS: Record<0 | 1 | 2 | 3, "outline" | "secondary" | "default" | "destructive"> = {
  0: "outline",
  1: "secondary",
  2: "default",
  3: "destructive",
};

const ESC_LABEL: Record<0 | 1 | 2 | 3, { en: string; ar: string }> = {
  0: { en: "On track", ar: "على المسار" },
  1: { en: "Nudge", ar: "تنبيه" },
  2: { en: "Warn", ar: "تحذير" },
  3: { en: "Reassign", ar: "إعادة إسناد" },
};

export function AccountabilityPanel() {
  const { locale } = useI18n();
  const { user } = useAuth();
  const ar = locale === "ar";

  const { data: rows = [] } = useQuery({
    queryKey: ["accountability-contracts", user?.id ?? null],
    enabled: !!user?.id,
    queryFn: async (): Promise<ContractRow[]> => {
      const { data, error } = await supabase
        .from("decisions")
        .select("id,owner_id,deadline,commitment_status,created_at,started_at,completed_at,expected_sar")
        .eq("user_id", user!.id)
        .not("commitment_status", "is", null)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []).map((d) => ({
        id: d.id as string,
        ownerId: (d as { owner_id?: string | null }).owner_id ?? null,
        deadline: (d as { deadline?: string | null }).deadline ?? null,
        committedAt: (d as { created_at?: string | null }).created_at ?? null,
        startedAt: (d as { started_at?: string | null }).started_at ?? null,
        completedAt: (d as { completed_at?: string | null }).completed_at ?? null,
        status: ((d as { commitment_status?: string | null }).commitment_status ?? "uncommitted") as ContractRow["status"],
        expectedSar: (d as { expected_sar?: number | null }).expected_sar ?? null,
      }));
    },
  });

  const score = useMemo(() => computeUserExecutionScore(rows, user?.id ?? null), [rows, user?.id]);
  const overdue = useMemo(
    () => rows
      .map((r) => ({
        row: r,
        esc: nextEscalationLevel(r),
        sla: slaForContract(r),
        lostSar: escalationCostSar(r),
      }))
      .filter((x) => x.esc.level >= 2)
      .slice(0, 5),
    [rows],
  );

  const mttaLabel = score.medianTimeToActionMin == null
    ? "—"
    : score.medianTimeToActionMin >= 60
      ? `${Math.round(score.medianTimeToActionMin / 60)}${ar ? " س" : "h"}`
      : `${Math.round(score.medianTimeToActionMin)}${ar ? " د" : "m"}`;

  return (
    <Card className="border-2 border-primary/30">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldCheck className="h-5 w-5" />
          {ar ? "المساءلة التنفيذية" : "Execution Accountability"}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat icon={<Gauge className="h-4 w-4" />}
            label={ar ? "درجة التنفيذ" : "Execution Score"}
            value={`${score.score}/100`} />
          <Stat icon={<ShieldCheck className="h-4 w-4" />}
            label={ar ? "معدل الوفاء" : "Honor rate"}
            value={`${score.honorRatePct}%`} />
          <Stat icon={<Clock className="h-4 w-4" />}
            label={ar ? "وسيط زمن التحرك" : "Median time-to-action"}
            value={mttaLabel} />
          <Stat icon={<AlertTriangle className="h-4 w-4" />}
            label={ar ? "متأخر" : "Overdue"}
            value={`${score.overdueCount}`} />
        </div>

        {overdue.length > 0 && (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 p-2">
            <div className="text-xs font-semibold text-destructive mb-1">
              {ar ? "تصعيدات نشطة" : "Active escalations"}
            </div>
            <ul className="space-y-1.5">
              {overdue.map(({ row, esc, sla, lostSar }) => (
                <li key={row.id} className="rounded border border-destructive/20 bg-background/60 p-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-mono">{row.id.slice(0, 8)}</span>
                    <Badge variant={ESC_VARIANTS[esc.level]} className="text-[10px] uppercase">
                      {ar ? ESC_LABEL[esc.level].ar : ESC_LABEL[esc.level].en}
                    </Badge>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                    <span className="truncate">{ar ? esc.reason_ar : esc.reason_en}</span>
                    {lostSar > 0 && (
                      <span className="tabular-nums font-semibold text-destructive">
                        −{Math.round(lostSar).toLocaleString()} {ar ? "ر.س" : "SAR"}
                      </span>
                    )}
                  </div>
                  {sla.hours > 0 && Number.isFinite(sla.elapsedPct) && (
                    <div className="mt-1 h-1 w-full overflow-hidden rounded bg-muted">
                      <div
                        className={`h-full ${sla.remainingHours < 0 ? "bg-destructive" : "bg-amber-500"}`}
                        style={{ width: `${Math.min(100, sla.elapsedPct)}%` }}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {score.totalContracts === 0 && (
          <p className="text-xs text-muted-foreground">
            {ar
              ? "لم يتم إنشاء عقود قرار بعد. ابدأ بإنشاء أول التزام من بطاقة الإجراء التالي."
              : "No decision contracts yet. Commit to your first action from the Next Best Action card."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-md border bg-muted/30 p-2">
      <div className="flex items-center gap-1.5 text-[10px] uppercase text-muted-foreground">
        {icon} {label}
      </div>
      <div className="mt-1 text-lg font-bold tabular-nums">{value}</div>
    </div>
  );
}
