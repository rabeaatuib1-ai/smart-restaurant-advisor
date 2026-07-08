import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Upload, Loader2, FileSpreadsheet, Sparkles, ArrowLeft, ArrowRight, CheckCircle2,
  AlertTriangle, GitCompare, ShieldAlert, Folder, Tag,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { usePersona } from "@/lib/persona";
import { useDashFilters } from "@/lib/dashboard-context";
import { supabase } from "@/integrations/supabase/client";
import { parseFile } from "@/lib/parse-file";
import { analyzeDataset } from "@/lib/analysis.functions";
import { authErrorMessage, runWithAuthRetry } from "@/lib/auth-session";

export const Route = createFileRoute("/_authenticated/ingest/comparison")({
  head: () => ({ meta: [{ title: "Strategic Comparison Path — Smart Advisor" }] }),
  component: ComparisonIngestPage,
});

type FileCategory = "sales" | "cogs_inventory" | "procurement";

interface SessionRow {
  id: string;
  name: string;
  status: "active" | "archived" | "deleted";
  created_at: string;
  date_range_start: string | null;
  date_range_end: string | null;
  mode: "standard" | "comparison";
}

interface StagedFile {
  file: File;
  category: FileCategory;
}

const CATEGORY_LABELS: Record<FileCategory, { en: string; ar: string }> = {
  sales:          { en: "Sales",           ar: "المبيعات" },
  cogs_inventory: { en: "COGS / Inventory", ar: "تكلفة البضاعة / المخزون" },
  procurement:    { en: "Procurement",     ar: "المشتريات" },
};

function ComparisonIngestPage() {
  const { locale, dir } = useI18n();
  const { user } = useAuth();
  const { effectivePersona } = usePersona();
  const { setActiveSessionId } = useDashFilters();
  const qc = useQueryClient();
  const analyze = useServerFn(analyzeDataset);
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const ar = locale === "ar";
  const arrow = dir === "rtl" ? "rotate-180" : "";

  // --- Wizard state -------------------------------------------------------
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [baselineId, setBaselineId] = useState<string | null>(null);
  const [targetName, setTargetName] = useState("");
  const [targetStart, setTargetStart] = useState("");
  const [targetEnd, setTargetEnd] = useState("");
  const [targetSessionId, setTargetSessionId] = useState<string | null>(null);
  const [staged, setStaged] = useState<StagedFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);

  const { data: sessions = [] } = useQuery({
    queryKey: ["analysis-sessions", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<SessionRow[]> => {
      const { data, error } = await runWithAuthRetry(() => supabase
        .from("analysis_sessions")
        .select("id,name,status,created_at,date_range_start,date_range_end,mode")
        .neq("status", "deleted")
        .order("created_at", { ascending: false }), { queryClient: qc });
      if (error) throw error;
      return (data ?? []) as unknown as SessionRow[];
    },
  });

  // Eligible baselines: any session that is not the in-progress target.
  const baselineCandidates = useMemo(
    () => sessions.filter((s) => s.id !== targetSessionId),
    [sessions, targetSessionId],
  );
  const baseline = sessions.find((s) => s.id === baselineId) ?? null;

  function nextFromStep1() {
    if (!baselineId) {
      toast.error(ar ? "اختر الجلسة المرجعية" : "Pick a baseline session");
      return;
    }
    const now = new Date();
    const defaultName = ar
      ? `هدف المقارنة — ${now.toLocaleDateString("ar", { day: "2-digit", month: "short" })}`
      : `Comparison Target — ${now.toLocaleDateString("en", { day: "2-digit", month: "short", year: "numeric" })}`;
    if (!targetName) setTargetName(defaultName);
    if (!targetStart) {
      const monthAgo = new Date(now); monthAgo.setDate(now.getDate() - 30);
      setTargetStart(monthAgo.toISOString().slice(0, 10));
    }
    if (!targetEnd) setTargetEnd(now.toISOString().slice(0, 10));
    setStep(2);
  }

  async function createTargetAndAdvance() {
    if (!user || !baselineId) return;
    if (!targetName.trim()) {
      toast.error(ar ? "أدخل اسم الجلسة المستهدفة" : "Enter target session name");
      return;
    }
    if (!targetStart || !targetEnd) {
      toast.error(ar ? "حدد النطاق الزمني" : "Pick the date range");
      return;
    }
    const { data, error } = await runWithAuthRetry(() => supabase
      .from("analysis_sessions")
      .insert({
        user_id: user.id,
        name: targetName.trim(),
        status: "active",
        date_range_start: targetStart,
        date_range_end: targetEnd,
        mode: "comparison",
        baseline_session_id: baselineId,
      } as never)
      .select("id")
      .single(), { queryClient: qc });
    if (error || !data) {
      toast.error(authErrorMessage(error, "Could not create target session"));
      return;
    }
    const newId = (data as { id: string }).id;
    setTargetSessionId(newId);
    setActiveSessionId(newId);
    qc.invalidateQueries({ queryKey: ["analysis-sessions", user.id] });
    setStep(3);
  }

  function onPickFiles(files: FileList | null) {
    if (!files) return;
    const arr: StagedFile[] = [];
    for (const f of Array.from(files)) {
      if (f.size > 10 * 1024 * 1024) {
        toast.error(ar ? `${f.name}: يتجاوز 10MB` : `${f.name}: exceeds 10MB`);
        continue;
      }
      // Heuristic default category from filename.
      const lower = f.name.toLowerCase();
      const cat: FileCategory =
        /cogs|inventory|stock|مخزون|تكلفة/i.test(lower) ? "cogs_inventory"
        : /procure|purchase|supplier|مشتريات|مورد/i.test(lower) ? "procurement"
        : "sales";
      arr.push({ file: f, category: cat });
    }
    setStaged((prev) => [...prev, ...arr]);
  }

  function updateCategory(idx: number, cat: FileCategory) {
    setStaged((prev) => prev.map((s, i) => (i === idx ? { ...s, category: cat } : s)));
  }
  function removeStaged(idx: number) {
    setStaged((prev) => prev.filter((_, i) => i !== idx));
  }

  const cogsPresent = staged.some((s) => s.category === "cogs_inventory");

  async function uploadAll() {
    if (!user || !targetSessionId || staged.length === 0) return;
    setUploading(true);
    let success = 0;
    const uploadedNames: string[] = [];
    try {
      for (const sf of staged) {
        try {
          const parsed = await parseFile(sf.file);
          const source_type = sf.file.name.toLowerCase().endsWith(".csv") ? "csv" : "excel";
          const summaryWithTags = {
            ...parsed.summary,
            tags: { data_type: sf.category, temporal_range: "monthly", comparison_category: sf.category },
          };
          const { error } = await runWithAuthRetry(() => supabase
            .from("datasets")
            .insert({
              user_id: user.id,
              name: sf.file.name,
              source_type,
              summary: JSON.parse(JSON.stringify(summaryWithTags)),
              parsed_data: JSON.parse(JSON.stringify(parsed.normalized)),
              row_count: parsed.summary.rowCount,
              source_system: "upload",
              source_priority: 50,
              analysis_session_id: targetSessionId,
            } as never), { queryClient: qc });
          if (error) throw error;
          success++;
          uploadedNames.push(sf.file.name);
        } catch (e) {
          toast.error(`${sf.file.name}: ${authErrorMessage(e, "upload failed")}`);
        }
      }
      if (success > 0) {
        toast.success(ar
          ? `تم رفع ${success} ملف(ات) إلى جلسة المقارنة`
          : `Uploaded ${success} file(s) into comparison target`);
        qc.invalidateQueries({ queryKey: ["datasets", user.id] });
        qc.invalidateQueries({ queryKey: ["datasets-full", user.id] });
        setStaged((prev) => prev.filter((sf) => !uploadedNames.includes(sf.file.name)));
      }
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }


  async function runCrisisAnalysis() {
    if (!user || !targetSessionId || !baselineId) return;
    setAnalyzing(true);
    try {
      const { data: targetDatasets } = await supabase
        .from("datasets")
        .select("id")
        .eq("user_id", user.id)
        .eq("analysis_session_id", targetSessionId)
        .is("deleted_at", null);
      const ids = (targetDatasets ?? []).map((d) => (d as { id: string }).id);
      if (ids.length === 0) {
        toast.error(ar ? "لا توجد ملفات في الجلسة المستهدفة" : "No files in the target session yet");
        return;
      }
      let total = 0;
      for (const id of ids) {
        const res = await analyze({
          data: {
            datasetId: id,
            locale,
            persona: effectivePersona,
            sessionId: targetSessionId,
            comparisonMode: true,
            baselineSessionId: baselineId,
          },
        });
        total += res.count;
      }
      toast.success(ar
        ? `🛡️ تم توليد ${total} رؤى مع تقييم مخاطر البقاء`
        : `🛡️ Generated ${total} crisis insights incl. Survival Risk Assessment`);
      qc.invalidateQueries({ queryKey: ["insights", user.id] });
      qc.invalidateQueries({ queryKey: ["analysis-sessions", user.id] });
      // Send the user straight into the side-by-side compare view.
      navigate({ to: "/dashboard/compare", search: { a: baselineId, b: targetSessionId } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Analysis failed");
    } finally {
      setAnalyzing(false);
    }
  }

  // -----------------------------------------------------------------------
  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl space-y-8">
      <div className="space-y-2">
        <Button asChild variant="ghost" size="sm" className="-ms-2">
          <Link to="/ingest"><ArrowLeft className={`h-4 w-4 ${arrow}`} /> {ar ? "العودة للاستيراد العادي" : "Back to standard ingest"}</Link>
        </Button>
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="inline-flex items-center gap-2 text-xs uppercase tracking-wider text-primary mb-2">
              <ShieldAlert className="h-3.5 w-3.5" />
              {ar ? "تحليل بقاء المطعم" : "Restaurant Survival Analytics"}
            </div>
            <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight">
              {ar ? "مسار المقارنة الاستراتيجية" : "Strategic Comparison Wizard"}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {ar
                ? "قارن الأداء الحالي بفترة مرجعية، واحصل على تقييم مخاطر البقاء من متخصص إدارة الأزمات."
                : "Compare current performance against a historical baseline and get a Survival Risk Assessment from the Crisis Management Specialist."}
            </p>
          </div>
        </div>
      </div>

      {/* Stepper */}
      <ol className="flex items-center gap-2 text-xs">
        {[1, 2, 3].map((n) => {
          const labels = [
            { en: "Baseline", ar: "الجلسة المرجعية" },
            { en: "Target",   ar: "الجلسة المستهدفة" },
            { en: "Files",    ar: "الملفات" },
          ];
          const done = step > n;
          const active = step === n;
          return (
            <li key={n} className="flex items-center gap-2">
              <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full border ${
                done ? "border-success bg-success/20 text-success"
                : active ? "border-primary bg-primary/15 text-primary font-semibold"
                : "border-border text-muted-foreground"
              }`}>
                {done ? <CheckCircle2 className="h-4 w-4" /> : n}
              </span>
              <span className={active ? "font-medium" : "text-muted-foreground"}>
                {ar ? labels[n - 1].ar : labels[n - 1].en}
              </span>
              {n < 3 && <ArrowRight className={`h-3.5 w-3.5 text-muted-foreground ${arrow}`} />}
            </li>
          );
        })}
      </ol>

      {/* ===== Step 1: Baseline ===== */}
      {step === 1 && (
        <section className="rounded-xl border border-border bg-card p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold">{ar ? "اختر الجلسة المرجعية" : "Select baseline session"}</h2>
            <p className="text-sm text-muted-foreground mt-1">
              {ar ? "هذه هي الفترة التي سنقارن الأداء الجديد بها." : "This is the historical period we'll compare new performance against."}
            </p>
          </div>
          {baselineCandidates.length === 0 ? (
            <div className="rounded-md border border-dashed border-warning/40 bg-warning/[0.04] p-4 text-sm text-muted-foreground">
              {ar
                ? "لا توجد جلسات سابقة. أنشئ جلسة تحليل عادية أولاً، ثم عُد إلى هنا."
                : "No existing sessions yet. Create a standard analysis session first, then return here."}
              <div className="mt-3">
                <Button asChild size="sm" variant="outline"><Link to="/ingest">{ar ? "إلى الاستيراد العادي" : "Go to standard ingest"}</Link></Button>
              </div>
            </div>
          ) : (
            <div className="grid gap-2 max-h-80 overflow-auto">
              {baselineCandidates.map((s) => {
                const selected = baselineId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setBaselineId(s.id)}
                    className={`text-start rounded-lg border p-3 transition-colors flex items-start gap-3 ${
                      selected ? "border-primary bg-primary/[0.06]" : "border-border hover:bg-secondary/40"
                    }`}
                  >
                    <Folder className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium truncate">{s.name}</span>
                        {s.mode === "comparison" && (
                          <Badge variant="secondary" className="text-[10px] py-0 h-4 gap-1">
                            <GitCompare className="h-2.5 w-2.5" /> comparison
                          </Badge>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground tabular-nums mt-0.5">
                        {s.date_range_start ?? "…"} → {s.date_range_end ?? "…"}
                      </div>
                    </div>
                    {selected && <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex justify-end">
            <Button onClick={nextFromStep1} disabled={!baselineId} className="gap-2">
              {ar ? "التالي" : "Next"}
              <ArrowRight className={`h-4 w-4 ${arrow}`} />
            </Button>
          </div>
        </section>
      )}

      {/* ===== Step 2: Target ===== */}
      {step === 2 && (
        <section className="rounded-xl border border-border bg-card p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold">{ar ? "تعريف الجلسة المستهدفة" : "Initialize target session"}</h2>
            <p className="text-sm text-muted-foreground mt-1">
              {ar
                ? `سنقارنها مع: `
                : `It will be compared against: `}
              <span className="font-medium text-foreground">{baseline?.name}</span>
            </p>
          </div>
          <div>
            <Label htmlFor="t-name" className="text-xs uppercase tracking-wider text-muted-foreground mb-1.5 block">
              {ar ? "اسم الجلسة المستهدفة" : "Target session name"}
            </Label>
            <Input id="t-name" value={targetName} onChange={(e) => setTargetName(e.target.value)} placeholder={ar ? "مثال: يوليو 2026" : "e.g. July 2026"} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="t-start" className="text-xs uppercase tracking-wider text-muted-foreground mb-1.5 block">{ar ? "من" : "From"}</Label>
              <Input id="t-start" type="date" value={targetStart} onChange={(e) => setTargetStart(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="t-end" className="text-xs uppercase tracking-wider text-muted-foreground mb-1.5 block">{ar ? "إلى" : "To"}</Label>
              <Input id="t-end" type="date" value={targetEnd} onChange={(e) => setTargetEnd(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setStep(1)} className="gap-2">
              <ArrowLeft className={`h-4 w-4 ${arrow}`} />
              {ar ? "السابق" : "Back"}
            </Button>
            <Button onClick={createTargetAndAdvance} className="gap-2">
              {ar ? "إنشاء وبدء الرفع" : "Create & continue"}
              <ArrowRight className={`h-4 w-4 ${arrow}`} />
            </Button>
          </div>
        </section>
      )}

      {/* ===== Step 3: Files ===== */}
      {step === 3 && (
        <section className="rounded-xl border border-border bg-card p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-semibold">{ar ? "ربط الملفات بالفئات" : "Categorize & upload files"}</h2>
            <p className="text-sm text-muted-foreground mt-1">
              {ar
                ? "ارفع ملفات الجلسة المستهدفة وحدّد فئة كل ملف بوضوح. كل ملف يجب أن يحتوي على عمودي COGS وتكلفة الشراء."
                : "Drop the target-session files and label each one. Every file must include both COGS and Procurement Cost columns."}
            </p>
          </div>

          <div
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); onPickFiles(e.dataTransfer.files); }}
            className="cursor-pointer rounded-lg border-2 border-dashed border-border bg-secondary/20 hover:border-primary/40 transition-colors p-8 text-center"
          >
            <Upload className="h-6 w-6 mx-auto text-primary mb-2" />
            <p className="text-sm font-medium">{ar ? "اسحب ملفاتك هنا أو انقر للاختيار" : "Drop files here or click to pick"}</p>
            <p className="text-xs text-muted-foreground mt-1">CSV · XLSX · ≤10MB</p>
            <input ref={inputRef} type="file" accept=".csv,.xlsx,.xls" multiple className="hidden" onChange={(e) => onPickFiles(e.target.files)} />
          </div>

          {!cogsPresent && staged.length > 0 && (
            <div className="rounded-md border border-warning/40 bg-warning/[0.05] p-3 text-xs flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
              <span>
                {ar
                  ? "تحذير: لم يتم تحديد أي ملف كـ COGS/مخزون. تقييم البقاء يحتاج بيانات تكلفة البضاعة لقياس مخاطر الانحراف."
                  : "Warning: no file is tagged as COGS/Inventory. The Survival Risk Assessment needs cost-of-goods data to detect drift."}
              </span>
            </div>
          )}

          {staged.length > 0 && (
            <ul className="space-y-2">
              {staged.map((sf, i) => (
                <li key={i} className="flex items-center gap-3 rounded-md border border-border bg-background p-2.5">
                  <FileSpreadsheet className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{sf.file.name}</div>
                    <div className="text-xs text-muted-foreground tabular-nums">{(sf.file.size / 1024).toFixed(0)} KB</div>
                  </div>
                  <div className="flex gap-1">
                    {(Object.keys(CATEGORY_LABELS) as FileCategory[]).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => updateCategory(i, cat)}
                        className={`rounded px-2 py-1 text-[11px] border transition-colors ${
                          sf.category === cat
                            ? "border-primary bg-primary/10 text-primary font-medium"
                            : "border-border text-muted-foreground hover:bg-secondary/40"
                        }`}
                      >
                        <Tag className="h-2.5 w-2.5 inline me-1" />
                        {ar ? CATEGORY_LABELS[cat].ar : CATEGORY_LABELS[cat].en}
                      </button>
                    ))}
                  </div>
                  <button onClick={() => removeStaged(i)} className="text-muted-foreground hover:text-destructive text-xs px-2" aria-label="remove">×</button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/60">
            <Button variant="ghost" onClick={() => setStep(2)} className="gap-2" disabled={uploading || analyzing}>
              <ArrowLeft className={`h-4 w-4 ${arrow}`} />
              {ar ? "السابق" : "Back"}
            </Button>
            <div className="flex gap-2">
              <Button onClick={uploadAll} disabled={staged.length === 0 || uploading || analyzing} variant="outline" className="gap-2">
                {uploading
                  ? <Loader2 className="h-4 w-4 animate-spin" />
                  : <Upload className="h-4 w-4" />}
                {ar ? `رفع ${staged.length}` : `Upload ${staged.length}`}
              </Button>
              <Button onClick={runCrisisAnalysis} disabled={analyzing || uploading} className="gap-2">
                {analyzing
                  ? <><Loader2 className="h-4 w-4 animate-spin" /> {ar ? "جاري التحليل…" : "Analyzing…"}</>
                  : <><Sparkles className="h-4 w-4" /> {ar ? "تشغيل تحليل الأزمات" : "Run Crisis Analysis"}</>}
              </Button>
            </div>
          </div>
        </section>
      )}

    </div>
  );
}
