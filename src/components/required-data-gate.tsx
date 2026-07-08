import { useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ShieldAlert, CheckCircle2, ArrowRight, Database } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { evaluateCompleteness, reqLabel, type DataRequirement } from "@/lib/data-completeness";

export function useDataCompleteness() {
  const { user } = useAuth();
  const { data: datasets = [] } = useQuery({
    queryKey: ["data-completeness-datasets", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("datasets")
        .select("id,summary")
        .eq("user_id", user!.id)
        .is("deleted_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });
  return useMemo(() => evaluateCompleteness(datasets as never), [datasets]);
}

export function RequiredDataGate() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const result = useDataCompleteness();

  if (result.coverage === 100) return null;

  const tone =
    result.blocksProfitability ? "border-destructive/40 bg-destructive/5"
    : result.coverage >= 60 ? "border-warning/40 bg-warning/5"
    : "border-border bg-card";

  return (
    <section className={`rounded-xl border ${tone} p-5`} aria-label="Data completeness">
      <header className="flex items-start justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display font-semibold text-base leading-tight">
              {ar ? "اكتمال البيانات" : "Required Data Gate"}
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              {result.blocksProfitability
                ? (ar ? "مقاييس الربحية معطّلة حتى اكتمال البيانات الأساسية." : "Profitability metrics are gated until core data is uploaded.")
                : (ar ? "تغطية جزئية — أكمل البيانات لرفع موثوقية التحليل." : "Partial coverage — complete data to raise analytical reliability.")}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="font-display text-2xl font-bold tabular-nums leading-none">{result.coverage}%</div>
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground mt-0.5">{ar ? "تغطية" : "Coverage"}</div>
          </div>
          <Button asChild size="sm">
            <Link to="/ingest">
              <Database className="h-4 w-4" />
              {ar ? "ارفع البيانات" : "Upload data"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </header>

      <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden mb-4" role="progressbar" aria-valuenow={result.coverage}>
        <div className="h-full bg-primary transition-all" style={{ width: `${result.coverage}%` }} />
      </div>

      <ul className="grid gap-2 md:grid-cols-2">
        {(Object.keys(result.details) as DataRequirement[]).map((k) => {
          const d = result.details[k];
          return (
            <li key={k} className="flex items-start gap-2 rounded-lg border border-border/60 bg-background/50 px-3 py-2">
              {d.present
                ? <CheckCircle2 className="h-4 w-4 text-success shrink-0 mt-0.5" />
                : <ShieldAlert className="h-4 w-4 text-destructive shrink-0 mt-0.5" />}
              <div className="min-w-0">
                <div className="text-sm font-medium">{reqLabel(k, ar ? "ar" : "en")}</div>
                <div className="text-[11px] text-muted-foreground leading-snug">{d.reason}</div>
              </div>
              {!d.present && (
                <Badge variant="outline" className="ms-auto text-[10px] uppercase tracking-wider shrink-0">{ar ? "ناقص" : "Missing"}</Badge>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Wrap profitability widgets so they blur when core data is missing. */
export function ProfitabilityGuard({ children }: { children: ReactNode }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { blocksProfitability } = useDataCompleteness();
  if (!blocksProfitability) return <>{children}</>;
  return (
    <div className="relative">
      <div className="pointer-events-none select-none blur-sm opacity-50" aria-hidden>{children}</div>
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="rounded-xl border border-destructive/40 bg-card/90 backdrop-blur px-5 py-4 text-center shadow-card max-w-sm">
          <ShieldAlert className="h-5 w-5 text-destructive mx-auto mb-2" />
          <div className="text-sm font-semibold">{ar ? "بيانات الربحية معطّلة" : "Profitability metrics gated"}</div>
          <p className="text-xs text-muted-foreground mt-1">
            {ar ? "أكمل المبيعات وربط تكلفة المبيعات لتفعيل هذا القسم." : "Upload sales and link COGS to unlock this section."}
          </p>
          <Button asChild size="sm" className="mt-3">
            <Link to="/ingest"><Database className="h-4 w-4" />{ar ? "أكمل البيانات" : "Complete data"}</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
