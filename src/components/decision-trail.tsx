import { useQuery } from "@tanstack/react-query";
import { Clock, FileText, Check, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

interface AuditRow {
  id: string;
  action: string;
  action_type: string | null;
  phase: string | null;
  created_at: string;
  input_snapshot: unknown;
  logic_applied: string | null;
  output_recommendation: unknown;
  new_value: unknown;
  old_value: unknown;
  success: boolean;
  error_message: string | null;
}

export function DecisionTrail({ decisionId, title }: { decisionId: string; title: string }) {
  const { user } = useAuth();
  const { locale } = useI18n();
  const ar = locale === "ar";

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["decision-trail", decisionId, user?.id],
    enabled: !!user && !!decisionId,
    queryFn: async (): Promise<AuditRow[]> => {
      const { data, error } = await supabase
        .from("audit_logs")
        .select("id,action,action_type,phase,created_at,input_snapshot,logic_applied,output_recommendation,new_value,old_value,success,error_message")
        .eq("decision_id", decisionId)
        .eq("user_id", user!.id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as AuditRow[];
    },
  });

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground hover:bg-secondary/40"
        >
          <Clock className="h-3.5 w-3.5" />
          {ar ? "السجل" : "Trail"}
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-base">
            {ar ? "سجل القرار: " : "Decision trail: "}{title}
          </DialogTitle>
        </DialogHeader>
        {isLoading && <div className="text-xs text-muted-foreground p-4">{ar ? "جارٍ التحميل…" : "Loading…"}</div>}
        {!isLoading && rows.length === 0 && (
          <div className="text-xs text-muted-foreground p-4 border border-dashed rounded-md">
            {ar ? "لا توجد سجلات بعد. سيُسجَّل كل تطبيق/تجاهل/قياس هنا." : "No log entries yet. Every apply / dismiss / outcome measurement will land here."}
          </div>
        )}
        <ol className="relative border-s border-border ps-4 space-y-4">
          {rows.map((r) => {
            const phase = (r.phase ?? r.action_type ?? r.action).toLowerCase();
            const tone = phase.includes("apply") ? "text-[oklch(0.45_0.18_155)]"
              : phase.includes("dismiss") ? "text-destructive"
              : phase.includes("measure") || phase.includes("outcome") ? "text-primary"
              : "text-foreground";
            return (
              <li key={r.id} className="relative">
                <div className="absolute -start-[19px] top-1 h-3 w-3 rounded-full border-2 border-background bg-primary" />
                <div className="flex items-center gap-2 text-[11px] mb-1">
                  <span className={`font-semibold uppercase tracking-wider ${tone}`}>
                    {phase}
                  </span>
                  <span className="text-muted-foreground">{new Date(r.created_at).toLocaleString(locale === "ar" ? "ar" : "en")}</span>
                  {r.success ? <Check className="h-3 w-3 text-[oklch(0.45_0.18_155)]" /> : <X className="h-3 w-3 text-destructive" />}
                </div>
                {r.logic_applied && (
                  <div className="text-xs rounded-md bg-secondary/40 px-2 py-1 mb-1 font-mono">{r.logic_applied}</div>
                )}
                {r.output_recommendation != null && (
                  <details className="text-[11px] text-muted-foreground">
                    <summary className="cursor-pointer inline-flex items-center gap-1"><FileText className="h-3 w-3" />{ar ? "التوصية الناتجة" : "Output recommendation"}</summary>
                    <pre className="mt-1 overflow-x-auto rounded-md bg-secondary/30 p-2 text-[10px] whitespace-pre-wrap break-all">{JSON.stringify(r.output_recommendation, null, 2)}</pre>
                  </details>
                )}
                {r.input_snapshot != null && (
                  <details className="text-[11px] text-muted-foreground">
                    <summary className="cursor-pointer inline-flex items-center gap-1"><FileText className="h-3 w-3" />{ar ? "لقطة المدخلات" : "Input snapshot"}</summary>
                    <pre className="mt-1 overflow-x-auto rounded-md bg-secondary/30 p-2 text-[10px] whitespace-pre-wrap break-all">{JSON.stringify(r.input_snapshot, null, 2)}</pre>
                  </details>
                )}
                {r.error_message && (
                  <div className="text-[11px] text-destructive">{r.error_message}</div>
                )}
              </li>
            );
          })}
        </ol>
      </DialogContent>
    </Dialog>
  );
}
