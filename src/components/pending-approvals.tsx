import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, XCircle, ShieldAlert, Play } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { useTr } from "@/lib/text-translator";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { listPendingApprovals, decideAlert, runRulesForUser } from "@/lib/rule-engine.functions";

export function PendingApprovals() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const tr = useTr();
  const qc = useQueryClient();
  const list = useServerFn(listPendingApprovals);
  const decide = useServerFn(decideAlert);
  const runRules = useServerFn(runRulesForUser);

  const { data: alerts = [], isLoading } = useQuery({
    queryKey: ["pending-approvals"],
    queryFn: () => list(),
  });

  const decideMut = useMutation({
    mutationFn: (vars: { id: string; decision: "approve" | "reject" }) => decide({ data: vars }),
    onSuccess: (_, vars) => {
      toast.success(vars.decision === "approve"
        ? (ar ? "تمت الموافقة" : "Approved")
        : (ar ? "تم الرفض" : "Rejected"));
      qc.invalidateQueries({ queryKey: ["pending-approvals"] });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const runMut = useMutation({
    mutationFn: () => runRules({ data: { locale } }),
    onSuccess: (res) => {
      toast.success(ar
        ? `محرك القواعد: ${res.hits} تنبيه جديد عبر ${res.datasets} مجموعة بيانات`
        : `Rule engine: ${res.hits} new flags across ${res.datasets} datasets`);
      qc.invalidateQueries({ queryKey: ["pending-approvals"] });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-card" aria-label="Pending approvals">
      <header className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-warning" />
          <h2 className="font-display font-semibold text-base">
            {ar ? "موافقات معلّقة" : "Pending Approvals"}
          </h2>
          <Badge variant="secondary" className="text-[10px]">{alerts.length}</Badge>
        </div>
        <Button size="sm" variant="outline" onClick={() => runMut.mutate()} disabled={runMut.isPending}>
          <Play className="h-4 w-4" />
          {runMut.isPending ? (ar ? "تشغيل…" : "Running…") : (ar ? "شغّل محرك القواعد" : "Run Rule Engine")}
        </Button>
      </header>

      {isLoading ? (
        <div className="text-sm text-muted-foreground py-6 text-center">{ar ? "جاري التحميل…" : "Loading…"}</div>
      ) : alerts.length === 0 ? (
        <div className="text-sm text-muted-foreground py-6 text-center border border-dashed border-border rounded-lg">
          {ar ? "لا توجد بنود تتطلب موافقة." : "No items currently require approval."}
        </div>
      ) : (
        <ul className="space-y-2">
          {alerts.map((a) => {
            const sev =
              a.severity === "critical" ? "bg-destructive/15 text-destructive border-destructive/40"
              : a.severity === "high" ? "bg-destructive/10 text-destructive border-destructive/30"
              : a.severity === "warning" || a.severity === "medium" ? "bg-warning/15 text-[oklch(0.45_0.14_70)] border-warning/30"
              : "bg-secondary text-secondary-foreground border-border";
            return (
              <li key={a.id} className="rounded-lg border border-border/70 bg-background/50 p-3">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${sev}`}>
                        {a.severity}
                      </span>
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{a.category}</span>
                    </div>
                    <div className="font-medium text-sm">{tr(a.title)}</div>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-snug">{tr(a.message)}</p>
                    {a.suggested_action && (
                      <p className="text-[11px] mt-1 text-primary">→ {tr(a.suggested_action)}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button size="sm" variant="outline" onClick={() => decideMut.mutate({ id: a.id, decision: "reject" })} disabled={decideMut.isPending}>
                      <XCircle className="h-4 w-4" />
                      {ar ? "رفض" : "Reject"}
                    </Button>
                    <Button size="sm" onClick={() => decideMut.mutate({ id: a.id, decision: "approve" })} disabled={decideMut.isPending}>
                      <CheckCircle2 className="h-4 w-4" />
                      {ar ? "موافقة" : "Approve"}
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
