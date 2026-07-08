/**
 * Wave 10 · Phase B — Decision Compression Panel.
 *
 * Renders the Top-3 actionable decisions surfaced by `compressDecisions`,
 * with deferred and ignored counts collapsed. Resolves the "200 suggested,
 * 2 executed" execution gap by giving the user a focused, scoped list.
 */
import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Layers, Zap, Calendar, EyeOff } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import {
  compressDecisions, TRIAGE_LABEL,
  type CompressionCandidate, type CompressionCluster,
} from "@/lib/decision-compression";

const TAG_TONE = {
  do_now:        "border-destructive/40 bg-destructive/10 text-destructive",
  schedule:      "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  ignore_safely: "border-border bg-muted text-muted-foreground",
} as const;

export function DecisionCompressionPanel({
  candidates, onAction,
}: {
  candidates: CompressionCandidate[];
  /** Called when user clicks the primary CTA on a cluster. */
  onAction?: (cluster: CompressionCluster) => void;
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const [showDeferred, setShowDeferred] = useState(false);
  const result = useMemo(() => compressDecisions(candidates, { topN: 3 }), [candidates]);

  if (result.total === 0) return null;

  return (
    <section
      data-bi="decision-compression"
      className="rounded-xl border border-border bg-card/40 p-4 space-y-3"
    >
      <header className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-sm inline-flex items-center gap-1.5">
            <Layers className="h-4 w-4 text-primary" />
            {ar ? "أهم 3 قرارات الآن" : "Top 3 decisions right now"}
          </h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {ar
              ? `جمعنا ${result.total} اقتراحاً في ${result.topThree.length + result.deferred.length + result.ignored.length} عناقيد. ركّز على ما يلي:`
              : `Compressed ${result.total} suggestions into ${result.topThree.length + result.deferred.length + result.ignored.length} clusters. Focus on:`}
          </p>
        </div>
      </header>

      <ul className="space-y-2">
        {result.topThree.map((c, idx) => (
          <ClusterRow key={c.id} c={c} ar={ar} rank={idx + 1} onAction={onAction} />
        ))}
        {result.topThree.length === 0 && (
          <li className="text-[11px] text-muted-foreground italic">
            {ar ? "لا توجد قرارات تنفيذية الآن — كل شيء مجدول أو متجاهَل." : "Nothing actionable right now — everything is scheduled or ignored."}
          </li>
        )}
      </ul>

      {(result.deferred.length > 0 || result.ignored.length > 0) && (
        <div className="pt-1 border-t border-border space-y-1.5">
          <button
            type="button"
            onClick={() => setShowDeferred((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
          >
            {showDeferred ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            {ar
              ? `جدوَلة (${result.deferred.length}) · تجاهُل آمن (${result.ignored.length})`
              : `Deferred (${result.deferred.length}) · Safely ignored (${result.ignored.length})`}
          </button>
          {showDeferred && (
            <div className="space-y-1.5">
              {result.deferred.map((c) => (
                <MiniRow key={c.id} c={c} ar={ar} icon={<Calendar className="h-3 w-3" />} />
              ))}
              {result.ignored.map((c) => (
                <MiniRow key={c.id} c={c} ar={ar} icon={<EyeOff className="h-3 w-3" />} />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function ClusterRow({
  c, ar, rank, onAction,
}: {
  c: CompressionCluster; ar: boolean; rank: number;
  onAction?: (c: CompressionCluster) => void;
}) {
  const title = ar ? c.representative.title_ar : c.representative.title_en;
  const body = ar ? c.representative.body_ar : c.representative.body_en;
  const tagLabel = ar ? TRIAGE_LABEL[c.tag].ar : TRIAGE_LABEL[c.tag].en;
  return (
    <li className="rounded-lg border border-border bg-background/60 p-3 space-y-1.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="shrink-0 inline-flex items-center justify-center h-5 w-5 rounded-full bg-primary/15 text-primary text-[10px] font-bold">
              {rank}
            </span>
            <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${TAG_TONE[c.tag]}`}>
              <Zap className="h-2.5 w-2.5" />
              {tagLabel}
            </span>
            {c.count > 1 && (
              <span className="text-[10px] text-muted-foreground">
                {ar ? `يدمج ${c.count} اقتراحات` : `merged ${c.count} suggestions`}
              </span>
            )}
          </div>
          <div className="text-[12px] font-semibold leading-tight mt-1">{title}</div>
          <p className="text-[11px] text-muted-foreground mt-0.5">{body}</p>
        </div>
        <button
          type="button"
          onClick={() => onAction?.(c)}
          className="shrink-0 inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90"
        >
          {ar ? "ابدأ" : "Start"}
        </button>
      </div>
      <p className="text-[10px] text-muted-foreground italic">
        {ar ? c.score.rationale_ar : c.score.rationale_en}
      </p>
    </li>
  );
}

function MiniRow({ c, ar, icon }: { c: CompressionCluster; ar: boolean; icon: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 rounded border border-border bg-card/40 px-2 py-1 text-[11px]">
      <span className="text-muted-foreground">{icon}</span>
      <span className="flex-1 truncate">{ar ? c.representative.title_ar : c.representative.title_en}</span>
      {c.count > 1 && <span className="text-[10px] text-muted-foreground">×{c.count}</span>}
    </div>
  );
}
