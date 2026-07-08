import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Circle, Link2, Link2Off } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { Badge } from "@/components/ui/badge";
import {
  buildUnifiedModelMap,
  KIND_LABELS_AR, KIND_LABELS_EN, type FactKind,
} from "@/lib/unified-model";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

export function UnifiedDataMap() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isAr = locale === "ar";

  const { data: datasets = [] } = useQuery({
    queryKey: ["unified-datasets", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<DatasetRecord[]> => {
      const { data, error } = await supabase
        .from("datasets")
        .select("id, name, created_at, summary, parsed_data, source_priority, source_system")
        .eq("user_id", user!.id);
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });

  const map = useMemo(() => buildUnifiedModelMap(datasets), [datasets]);
  const labels = isAr ? KIND_LABELS_AR : KIND_LABELS_EN;
  const coveragePct = Math.round(map.coverage * 100);

  return (
    <section className="rounded-xl border border-border bg-card/40 p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight">
            {isAr ? "النموذج المالي الموحد" : "Unified Financial Model"}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isAr
              ? "ربط جميع مصادر البيانات في نموذج واحد"
              : "All your data sources linked into a single financial model"}
          </p>
        </div>
        <Badge variant={coveragePct >= 60 ? "default" : "secondary"} className="tabular-nums">
          {coveragePct}% {isAr ? "تغطية" : "coverage"}
        </Badge>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-2 mb-4">
        {map.kinds.map((k) => (
          <KindChip key={k.kind} kind={k.kind} present={k.present} rowCount={k.rowCount} label={labels[k.kind]} />
        ))}
      </div>

      <div className="space-y-1.5">
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">
          {isAr ? "الروابط بين البيانات" : "Cross-data links"}
        </div>
        {map.links.map((l, i) => (
          <div
            key={i}
            className="flex items-center justify-between text-xs px-3 py-2 rounded-md bg-background/40 border border-border/60"
          >
            <div className="flex items-center gap-2">
              {l.linked
                ? <Link2 className="h-3.5 w-3.5 text-emerald-500" />
                : <Link2Off className="h-3.5 w-3.5 text-muted-foreground" />}
              <span className="font-medium">{labels[l.from]}</span>
              <span className="text-muted-foreground">↔</span>
              <span className="font-medium">{labels[l.to]}</span>
            </div>
            <span className={l.linked ? "text-emerald-500" : "text-muted-foreground"}>
              {l.linked ? (isAr ? "مرتبط" : "Linked") : l.note}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function KindChip({ kind, present, rowCount, label }: { kind: FactKind; present: boolean; rowCount: number; label: string }) {
  return (
    <div
      className={`rounded-lg border px-2.5 py-2 text-center transition-colors ${
        present
          ? "border-emerald-500/30 bg-emerald-500/5"
          : "border-dashed border-border bg-background/30 opacity-60"
      }`}
      title={kind}
    >
      <div className="flex justify-center mb-1">
        {present
          ? <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          : <Circle className="h-4 w-4 text-muted-foreground" />}
      </div>
      <div className="text-[11px] font-medium leading-tight">{label}</div>
      {present && <div className="text-[9px] text-muted-foreground tabular-nums mt-0.5">{rowCount.toLocaleString()}</div>}
    </div>
  );
}
