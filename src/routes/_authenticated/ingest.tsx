import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Upload, Loader2, FileSpreadsheet, Sparkles, Trash2, Lock, Tag, CalendarClock,
  FolderPlus, Archive, ArchiveRestore, CheckCircle2, Folder, GitCompare, ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { usePersona } from "@/lib/persona";
import { useDashFilters } from "@/lib/dashboard-context";
import { supabase } from "@/integrations/supabase/client";
import { parseFile } from "@/lib/parse-file";
import { analyzeDataset } from "@/lib/analysis.functions";
import { generateAlerts } from "@/lib/alerts-service";
import { runRulesForUser } from "@/lib/rule-engine.functions";
import {
  DATA_TYPE_OPTIONS, TEMPORAL_OPTIONS,
  type DataType, type TemporalRange,
} from "@/lib/dataset-aggregator";
import { recordLineage, metricKeysForDataType, defaultPriority, type SourceSystem } from "@/lib/lineage";
import { recordAudit } from "@/lib/audit";
import { authErrorMessage, runWithAuthRetry } from "@/lib/auth-session";

export const Route = createFileRoute("/_authenticated/ingest")({
  head: () => ({ meta: [{ title: "Data Ingestion — Smart Advisor" }] }),
  component: IngestPage,
});

interface Dataset {
  id: string;
  name: string;
  source_type: string;
  row_count: number;
  created_at: string;
  summary: {
    tags?: { data_type: DataType; temporal_range: TemporalRange };
    anomalies?: { type?: string; message?: string }[];
  } | null;
  source_priority?: number | null;
  source_system?: string | null;
  analysis_session_id?: string | null;
}

interface Session {
  id: string;
  name: string;
  status: "active" | "archived" | "deleted";
  created_at: string;
  date_range_start: string | null;
  date_range_end: string | null;
}

function IngestPage() {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const { effectivePersona } = usePersona();
  const { activeSessionId, setActiveSessionId } = useDashFilters();
  const qc = useQueryClient();
  const analyze = useServerFn(analyzeDataset);
  const runRules = useServerFn(runRulesForUser);
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [dataType, setDataType] = useState<DataType>("sales");
  const [temporal, setTemporal] = useState<TemporalRange>("monthly");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [sourceSystem, setSourceSystem] = useState<SourceSystem>("upload");

  // Session initializer state
  const [sessionInitOpen, setSessionInitOpen] = useState(false);
  const [sessionName, setSessionName] = useState("");
  const [sessionStart, setSessionStart] = useState("");
  const [sessionEnd, setSessionEnd] = useState("");


  const ar = locale === "ar";

  const { data: sessions = [] } = useQuery({
    queryKey: ["analysis-sessions", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Session[]> => {
      const { data, error } = await runWithAuthRetry(() => supabase
        .from("analysis_sessions")
        .select("id,name,status,created_at,date_range_start,date_range_end")
        .neq("status", "deleted")
        .order("created_at", { ascending: false }), { queryClient: qc });
      if (error) throw error;
      return (data ?? []) as unknown as Session[];
    },
  });

  const { data: datasets = [] } = useQuery({
    queryKey: ["datasets", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Dataset[]> => {
      const { data, error } = await runWithAuthRetry(() => supabase
        .from("datasets")
        .select("id,name,source_type,row_count,created_at,summary,source_priority,source_system,analysis_session_id")
        .is("deleted_at", null)
        .order("created_at", { ascending: false }), { queryClient: qc });
      if (error) throw error;
      return (data ?? []) as unknown as Dataset[];
    },
  });

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId],
  );

  const groupedBySession = useMemo(() => {
    const map = new Map<string | null, Dataset[]>();
    for (const d of datasets) {
      const key = d.analysis_session_id ?? null;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(d);
    }
    return map;
  }, [datasets]);

  function openSessionInit() {
    const now = new Date();
    const defaultName = ar
      ? `جلسة تحليل — ${now.toLocaleDateString("ar", { day: "2-digit", month: "short" })}`
      : `Analysis — ${now.toLocaleDateString("en", { day: "2-digit", month: "short", year: "numeric" })}`;
    setSessionName(defaultName);
    const monthAgo = new Date(now); monthAgo.setDate(now.getDate() - 30);
    setSessionStart(monthAgo.toISOString().slice(0, 10));
    setSessionEnd(now.toISOString().slice(0, 10));
    setSessionInitOpen(true);
  }

  async function createSession() {
    if (!user) return;
    if (!sessionName.trim()) {
      toast.error(ar ? "أدخل اسم الجلسة" : "Enter a session name");
      return;
    }
    if (!sessionStart || !sessionEnd) {
      toast.error(ar ? "حدد النطاق الزمني" : "Pick a date range");
      return;
    }
    const { data, error } = await runWithAuthRetry(() => supabase
      .from("analysis_sessions")
      .insert({
        user_id: user.id,
        name: sessionName.trim(),
        status: "active",
        date_range_start: sessionStart,
        date_range_end: sessionEnd,
      } as never)
      .select("id")
      .single(), { queryClient: qc });
    if (error || !data) {
      toast.error(authErrorMessage(error, "Could not create session"));
      return;
    }
    const newId = (data as { id: string }).id;
    setActiveSessionId(newId);
    qc.invalidateQueries({ queryKey: ["analysis-sessions", user.id] });
    setSessionInitOpen(false);
    toast.success(ar ? "تم إنشاء الجلسة — جاهز للرفع" : "Session created — ready to upload");
    // immediately open file picker
    setTimeout(() => inputRef.current?.click(), 50);
  }

  function onPickFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    if (!activeSessionId) {
      toast.error(ar ? "ابدأ جلسة تحليل أولاً" : "Start an analysis session first");
      openSessionInit();
      return;
    }
    const arr: File[] = [];
    for (const f of Array.from(files)) {
      if (f.size > 10 * 1024 * 1024) {
        toast.error(ar ? `${f.name}: يتجاوز 10MB` : `${f.name}: exceeds 10MB`);
        continue;
      }
      arr.push(f);
    }
    if (arr.length === 0) return;
    setPendingFiles(arr);
    setDataType("sales");
    setTemporal("monthly");
    setCustomStart(activeSession?.date_range_start ?? "");
    setCustomEnd(activeSession?.date_range_end ?? "");
    setSourceSystem("upload");
  }

  async function confirmUpload() {
    if (pendingFiles.length === 0 || !user || !activeSessionId) return;
    if (temporal === "custom" && (!customStart || !customEnd)) {
      toast.error(ar ? "حدد تاريخي 'من' و 'إلى' للنطاق المخصص" : "Pick both From and To dates for the custom range");
      return;
    }
    if (temporal === "custom" && customStart && customEnd && customStart > customEnd) {
      toast.error(ar ? "تاريخ 'من' يجب أن يسبق 'إلى'" : "'From' must be before 'To'");
      return;
    }
    setUploading(true);
    let success = 0;
    try {
      for (const file of pendingFiles) {
        try {
          const parsed = await parseFile(file);

          const source_type = file.name.toLowerCase().endsWith(".csv") ? "csv" : "excel";
          const dateRange = temporal === "custom"
            ? { start: customStart, end: customEnd }
            : null;
          const summaryWithTags = {
            ...parsed.summary,
            tags: { data_type: dataType, temporal_range: temporal, date_range: dateRange },
          };
          const priority = defaultPriority(sourceSystem);

          const { data: inserted, error } = await runWithAuthRetry(() => supabase
            .from("datasets")
            .insert({
              user_id: user.id,
              name: file.name,
              source_type,
              summary: JSON.parse(JSON.stringify(summaryWithTags)),
              parsed_data: JSON.parse(JSON.stringify(parsed.normalized)),
              row_count: parsed.summary.rowCount,
              source_system: sourceSystem,
              source_priority: priority,
              analysis_session_id: activeSessionId,
            } as never)
            .select("id")
            .single(), { queryClient: qc });
          if (error) throw error;

          const newId = (inserted as { id: string } | null)?.id ?? null;

          await recordLineage({
            user_id: user.id,
            dataset_id: newId,
            source_file: file.name,
            source_system: sourceSystem,
            data_type: dataType,
            metric_keys: metricKeysForDataType(dataType),
            row_count: parsed.summary.rowCount,
            column_mapping: ((parsed.summary.fnb as unknown as { mappedColumns?: Record<string, string | null> } | undefined)?.mappedColumns) ?? null,
          });

          await recordAudit({
            action_type: "ingest_file",
            entity_type: "dataset",
            entity_id: newId,
            new_value: { name: file.name, data_type: dataType, source_system: sourceSystem, rows: parsed.summary.rowCount, analysis_session_id: activeSessionId },
            success: true,
            metadata: { temporal },
          });
          success++;
        } catch (fileErr) {
          const msg = authErrorMessage(fileErr, "upload failed");
          toast.error(`${file.name}: ${msg}`);
        }
      }





      if (success > 0) {
        toast.success(ar
          ? `تم رفع ${success} ملف(ات) وربطها بالجلسة`
          : `Uploaded ${success} file(s) into the active session`);
        qc.invalidateQueries({ queryKey: ["datasets", user.id] });
        qc.invalidateQueries({ queryKey: ["datasets-full", user.id] });
        qc.invalidateQueries({ queryKey: ["datasets-options", user.id] });

        try {
          const res = await generateAlerts({ userId: user.id, locale });
          if (res.inserted > 0) {
            toast.message(ar ? `🔔 ${res.inserted} تنبيهات استباقية جديدة` : `🔔 ${res.inserted} new proactive alerts`);
            qc.invalidateQueries({ queryKey: ["alerts"] });
          }
        } catch (alertErr) { console.warn("alert scan failed", alertErr); }

        try {
          const ruleRes = await runRules({ data: {} });
          if (ruleRes.hits > 0) {
            toast.message(ar
              ? `⚖️ محرك القواعد: ${ruleRes.hits} بند للمراجعة`
              : `⚖️ Rule engine: ${ruleRes.hits} new items flagged`);
            qc.invalidateQueries({ queryKey: ["pending-approvals"] });
            qc.invalidateQueries({ queryKey: ["alerts"] });
          }
        } catch (ruleErr) { console.warn("rule engine failed", ruleErr); }
      }
      setPendingFiles([]);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function onAnalyzeSession(sessionId: string) {
    if (!user) return;
    const sessionDatasets = (groupedBySession.get(sessionId) ?? []);
    if (sessionDatasets.length === 0) {
      toast.error(ar ? "لا توجد ملفات في هذه الجلسة" : "No files in this session");
      return;
    }
    // Flexible analysis: every file accepted, AI analyzes whatever fields are present.
    setAnalyzingId(sessionId);
    try {
      let total = 0;
      for (const d of sessionDatasets) {
        const res = await analyze({ data: { datasetId: d.id, locale, persona: effectivePersona, sessionId } });
        total += res.count;
      }
      setActiveSessionId(sessionId);
      toast.success(ar ? `تم توليد ${total} رؤى استراتيجية` : `Generated ${total} strategic insights`);
      qc.invalidateQueries({ queryKey: ["insights", user.id] });
      qc.invalidateQueries({ queryKey: ["analysis-sessions", user.id] });
      qc.invalidateQueries({ queryKey: ["datasets-full", user.id] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Analysis failed");
    } finally {
      setAnalyzingId(null);
    }
  }


  async function onAnalyzeSingle(id: string, sessionId: string | null) {
    setAnalyzingId(id);
    try {
      const res = await analyze({ data: { datasetId: id, locale, persona: effectivePersona, sessionId: sessionId ?? activeSessionId ?? undefined } });
      if (res.sessionId) setActiveSessionId(res.sessionId);
      toast.success(ar ? `تم توليد ${res.count} رؤى` : `Generated ${res.count} insights`);
      qc.invalidateQueries({ queryKey: ["insights", user?.id] });
      qc.invalidateQueries({ queryKey: ["analysis-sessions", user?.id] });
      qc.invalidateQueries({ queryKey: ["datasets-full", user?.id] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Analysis failed");
    } finally {
      setAnalyzingId(null);
    }
  }

  async function toggleArchiveSession(s: Session) {
    const nextStatus = s.status === "archived" ? "active" : "archived";
    const { error } = await supabase
      .from("analysis_sessions")
      .update({ status: nextStatus } as never)
      .eq("id", s.id);
    if (error) { toast.error(error.message); return; }
    if (nextStatus === "archived" && activeSessionId === s.id) setActiveSessionId(null);
    qc.invalidateQueries({ queryKey: ["analysis-sessions", user?.id] });
    toast.success(nextStatus === "archived"
      ? (ar ? "تمت أرشفة الجلسة" : "Session archived")
      : (ar ? "تم استعادة الجلسة" : "Session restored"));
  }

  async function onDelete(id: string) {
    const { error } = await supabase
      .from("datasets")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);
    await recordAudit({
      action_type: "soft_delete",
      entity_type: "dataset",
      entity_id: id,
      success: !error,
      error_message: error?.message ?? null,
    });
    if (error) toast.error(error.message);
    else {
      toast.success(ar ? "تم الأرشفة (قابل للاسترجاع)" : "Archived (recoverable)");
      qc.invalidateQueries({ queryKey: ["datasets", user?.id] });
      qc.invalidateQueries({ queryKey: ["datasets-full", user?.id] });
      qc.invalidateQueries({ queryKey: ["datasets-options", user?.id] });
    }
  }

  const fmtRange = (s: Session) => {
    if (!s.date_range_start && !s.date_range_end) return null;
    return `${s.date_range_start ?? "…"} → ${s.date_range_end ?? "…"}`;
  };

  return (
    <div className="container mx-auto px-4 py-8 space-y-8 max-w-5xl">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight">{t("ingest_title")}</h1>
          <p className="text-sm text-muted-foreground mt-1">{t("ingest_sub")}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button asChild variant="outline" className="gap-2">
            <Link to="/integrity">
              <ShieldCheck className="h-4 w-4" />
              {ar ? "مركز نزاهة البيانات" : "Data Integrity Center"}
            </Link>
          </Button>
          <Button asChild variant="outline" className="gap-2">
            <Link to="/ingest/comparison">
              <GitCompare className="h-4 w-4" />
              {ar ? "مسار المقارنة الاستراتيجية" : "Strategic Comparison Path"}
            </Link>
          </Button>
          <Button onClick={openSessionInit} variant="default" className="gap-2">
            <FolderPlus className="h-4 w-4" />
            {ar ? "بدء جلسة تحليل جديدة" : "Start New Analysis Session"}
          </Button>
        </div>
      </div>

      {/* Active session banner */}
      {activeSession ? (
        <div className="rounded-xl border border-primary/40 bg-primary/[0.04] p-4 flex items-center gap-3 flex-wrap">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-primary/15 text-primary">
            <CheckCircle2 className="h-4 w-4" />
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">
              {ar ? "الجلسة النشطة" : "Active session"}
            </div>
            <div className="font-medium truncate">{activeSession.name}</div>
            {fmtRange(activeSession) && (
              <div className="text-xs text-muted-foreground tabular-nums mt-0.5">{fmtRange(activeSession)}</div>
            )}
          </div>
          <Button variant="outline" size="sm" onClick={() => setActiveSessionId(null)}>
            {ar ? "إلغاء التنشيط" : "Deactivate"}
          </Button>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-warning/40 bg-warning/[0.04] p-4 text-sm text-muted-foreground">
          {ar
            ? "لا توجد جلسة نشطة. ابدأ جلسة لربط ملفاتك ورؤاك بمشروع تحليل واحد."
            : "No active session. Start one to group files and insights under a single analysis project."}
        </div>
      )}

      <div
        onClick={() => {
          if (!activeSessionId) { openSessionInit(); return; }
          inputRef.current?.click();
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); onPickFiles(e.dataTransfer.files); }}
        className="cursor-pointer rounded-2xl border-2 border-dashed border-border bg-card hover:border-primary/40 hover:bg-primary/[0.02] transition-colors p-12 text-center"
      >
        <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary mb-4">
          {uploading ? <Loader2 className="h-6 w-6 animate-spin" /> : <Upload className="h-6 w-6" />}
        </div>
        <p className="font-medium">{uploading ? t("uploading") : t("drop_files")}</p>
        <p className="text-xs text-muted-foreground mt-1">
          {activeSessionId
            ? (ar ? "يمكنك اختيار عدة ملفات دفعة واحدة — ستُضاف لنفس الجلسة" : "Pick multiple files at once — they all join the active session")
            : (ar ? "ابدأ جلسة تحليل أولاً" : "Start an analysis session first")}
        </p>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          multiple
          className="hidden"
          onChange={(e) => onPickFiles(e.target.files)}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[t("connector_odoo"), t("connector_sql"), t("connector_pdf")].map((name) => (
          <div key={name} className="rounded-xl border border-border/70 bg-card/40 p-4 flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">{name}</span>
            <Badge variant="secondary" className="gap-1"><Lock className="h-3 w-3" />{t("coming_soon")}</Badge>
          </div>
        ))}
      </div>

      {/* Session Cards */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold">{ar ? "الجلسات والمشاريع" : "Sessions & Projects"}</h2>

        {sessions.length === 0 && datasets.length === 0 && (
          <p className="text-sm text-muted-foreground">—</p>
        )}

        {sessions.map((s) => {
          const sessionFiles = groupedBySession.get(s.id) ?? [];
          const isActive = activeSessionId === s.id;
          const isArchived = s.status === "archived";
          return (
            <div
              key={s.id}
              className={`rounded-xl border bg-card overflow-hidden ${
                isActive ? "border-primary/50 ring-1 ring-primary/20" : "border-border/70"
              } ${isArchived ? "opacity-60" : ""}`}
            >
              <div className="flex items-center gap-3 p-4 border-b border-border/60 bg-secondary/20">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-primary/10 text-primary">
                  <Folder className="h-4 w-4" />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="font-medium truncate">{s.name}</div>
                    {isActive && <Badge className="text-[10px] py-0 h-4">{ar ? "نشطة" : "Active"}</Badge>}
                    {isArchived && <Badge variant="secondary" className="text-[10px] py-0 h-4">{ar ? "مؤرشفة" : "Archived"}</Badge>}
                  </div>
                  <div className="text-xs text-muted-foreground flex items-center gap-3 mt-0.5 tabular-nums">
                    <span>{sessionFiles.length} {ar ? "ملف" : "files"}</span>
                    {fmtRange(s) && <span>· {fmtRange(s)}</span>}
                  </div>
                </div>
                {!isArchived && !isActive && (
                  <Button size="sm" variant="outline" onClick={() => setActiveSessionId(s.id)}>
                    {ar ? "تنشيط" : "Activate"}
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={() => onAnalyzeSession(s.id)}
                  disabled={analyzingId === s.id || sessionFiles.length === 0}
                >
                  {analyzingId === s.id
                    ? <><Loader2 className="h-4 w-4 animate-spin" />{t("analyzing")}</>
                    : <><Sparkles className="h-4 w-4" />{ar ? "توليد الرؤى" : "Generate Insights"}</>}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => toggleArchiveSession(s)}
                  aria-label={isArchived ? "Restore" : "Archive"}
                >
                  {isArchived
                    ? <ArchiveRestore className="h-4 w-4 text-muted-foreground" />
                    : <Archive className="h-4 w-4 text-muted-foreground" />}
                </Button>
              </div>

              {sessionFiles.length === 0 ? (
                <div className="p-4 text-xs text-muted-foreground">
                  {ar ? "لا توجد ملفات بعد — قم بتنشيط الجلسة ثم ارفع." : "No files yet — activate the session and upload."}
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {sessionFiles.map((d) => {
                    const tags = d.summary?.tags;
                    const dtLabel = tags ? (ar
                      ? DATA_TYPE_OPTIONS.find((o) => o.value === tags.data_type)?.ar
                      : DATA_TYPE_OPTIONS.find((o) => o.value === tags.data_type)?.en) : null;
                    const trLabel = tags ? (ar
                      ? TEMPORAL_OPTIONS.find((o) => o.value === tags.temporal_range)?.ar
                      : TEMPORAL_OPTIONS.find((o) => o.value === tags.temporal_range)?.en) : null;
                    return (
                      <li key={d.id} className="flex items-center gap-3 p-3 ps-6">
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-secondary text-secondary-foreground">
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium truncate">{d.name}</div>
                          <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-2 mt-0.5">
                            <span>{d.row_count} {t("rows")} · {d.source_type}</span>
                            {dtLabel && <Badge variant="outline" className="text-[10px] py-0 h-4 gap-1"><Tag className="h-2.5 w-2.5" />{dtLabel}</Badge>}
                            {trLabel && <Badge variant="outline" className="text-[10px] py-0 h-4 gap-1"><CalendarClock className="h-2.5 w-2.5" />{trLabel}</Badge>}
                          </div>
                        </div>
                        <Button size="sm" variant="outline" onClick={() => onAnalyzeSingle(d.id, s.id)} disabled={analyzingId === d.id}>
                          {analyzingId === d.id
                            ? <Loader2 className="h-4 w-4 animate-spin" />
                            : <Sparkles className="h-4 w-4" />}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => onDelete(d.id)} aria-label={t("delete")}>
                          <Trash2 className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}

        {/* Orphan files (no session) */}
        {(groupedBySession.get(null) ?? []).length > 0 && (
          <div className="rounded-xl border border-dashed border-border/70 bg-card/40 overflow-hidden">
            <div className="px-4 py-3 border-b border-border/40 text-xs uppercase tracking-wider text-muted-foreground">
              {ar ? "ملفات بدون جلسة (قديمة)" : "Unassigned files (legacy)"}
            </div>
            <ul className="divide-y divide-border">
              {(groupedBySession.get(null) ?? []).map((d) => (
                <li key={d.id} className="flex items-center gap-3 p-3">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-secondary text-secondary-foreground">
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{d.name}</div>
                    <div className="text-xs text-muted-foreground">{d.row_count} {t("rows")} · {d.source_type}</div>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => onAnalyzeSingle(d.id, null)} disabled={analyzingId === d.id}>
                    {analyzingId === d.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => onDelete(d.id)} aria-label={t("delete")}>
                    <Trash2 className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Session Initializer Dialog */}
      <Dialog open={sessionInitOpen} onOpenChange={setSessionInitOpen}>
        <DialogContent className="max-w-md max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{ar ? "بدء جلسة تحليل جديدة" : "Start a new analysis session"}</DialogTitle>
            <DialogDescription>
              {ar
                ? "اعطِ الجلسة اسماً واضحاً وحدد النطاق الزمني. كل الملفات التي ترفعها لاحقاً ستُربط بهذه الجلسة."
                : "Name the project and pick its date range. Every file you upload next will be grouped under this session."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="session-name" className="text-xs uppercase tracking-wider text-muted-foreground mb-1.5 block">
                {ar ? "اسم الجلسة" : "Session name"}
              </Label>
              <Input
                id="session-name"
                value={sessionName}
                onChange={(e) => setSessionName(e.target.value)}
                placeholder={ar ? "مثال: تدقيق مبيعات يونيو" : "e.g. June Sales Audit"}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="session-start" className="text-xs uppercase tracking-wider text-muted-foreground mb-1.5 block">
                  {ar ? "من" : "From"}
                </Label>
                <Input id="session-start" type="date" value={sessionStart} onChange={(e) => setSessionStart(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="session-end" className="text-xs uppercase tracking-wider text-muted-foreground mb-1.5 block">
                  {ar ? "إلى" : "To"}
                </Label>
                <Input id="session-end" type="date" value={sessionEnd} onChange={(e) => setSessionEnd(e.target.value)} />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setSessionInitOpen(false)}>
              {ar ? "إلغاء" : "Cancel"}
            </Button>
            <Button onClick={createSession} className="gap-2">
              <FolderPlus className="h-4 w-4" />
              {ar ? "إنشاء وبدء الرفع" : "Create & start upload"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Contextual Upload Wizard (multi-file) */}
      <Dialog open={pendingFiles.length > 0} onOpenChange={(o) => { if (!o && !uploading) setPendingFiles([]); }}>
        <DialogContent className="max-w-md max-h-[80vh] overflow-y-auto flex flex-col">
          <DialogHeader>
            <DialogTitle>{ar ? "وسم الملفات قبل الرفع" : "Tag your files before upload"}</DialogTitle>
            <DialogDescription>
              {activeSession ? (
                <span>
                  {ar ? "ستُضاف إلى الجلسة: " : "Will be added to session: "}
                  <span className="font-medium text-foreground">{activeSession.name}</span>
                </span>
              ) : (ar ? "اختر جلسة نشطة أولاً" : "Activate a session first")}
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-md border border-border bg-secondary/30 p-2 max-h-32 overflow-auto space-y-1">
            {pendingFiles.map((f, i) => (
              <div key={i} className="text-xs text-muted-foreground flex items-center gap-2">
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate flex-1">{f.name}</span>
                <span className="shrink-0 tabular-nums">{(f.size / 1024).toFixed(0)} KB</span>
              </div>
            ))}
          </div>

          <div className="space-y-4">
            <div>
              <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-2 block flex items-center gap-1.5">
                <Tag className="h-3 w-3" /> {ar ? "نوع البيانات" : "Data Type"}
              </Label>
              <div className="grid grid-cols-2 gap-1.5">
                {DATA_TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDataType(opt.value)}
                    className={`rounded-md border px-3 py-2 text-sm text-start transition-colors ${
                      dataType === opt.value
                        ? "border-primary bg-primary/10 text-primary font-medium"
                        : "border-border bg-card hover:bg-secondary/40"
                    }`}
                  >
                    {ar ? opt.ar : opt.en}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-2 block flex items-center gap-1.5">
                <CalendarClock className="h-3 w-3" /> {ar ? "النطاق الزمني" : "Temporal Range"}
              </Label>
              <div className="grid grid-cols-4 gap-1.5">
                {TEMPORAL_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTemporal(opt.value)}
                    className={`rounded-md border px-2 py-2 text-xs transition-colors ${
                      temporal === opt.value
                        ? "border-primary bg-primary/10 text-primary font-medium"
                        : "border-border bg-card hover:bg-secondary/40"
                    }`}
                  >
                    {ar ? opt.ar : opt.en}
                  </button>
                ))}
              </div>
              {temporal === "custom" && (
                <div className="mt-3 grid grid-cols-2 gap-3 rounded-md border border-primary/30 bg-primary/[0.04] p-3 animate-in fade-in slide-in-from-top-1">
                  <div>
                    <Label htmlFor="custom-from" className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 block">
                      {ar ? "من *" : "From *"}
                    </Label>
                    <Input
                      id="custom-from"
                      type="date"
                      required
                      value={customStart}
                      onChange={(e) => setCustomStart(e.target.value)}
                      max={customEnd || undefined}
                    />
                  </div>
                  <div>
                    <Label htmlFor="custom-to" className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1 block">
                      {ar ? "إلى *" : "To *"}
                    </Label>
                    <Input
                      id="custom-to"
                      type="date"
                      required
                      value={customEnd}
                      onChange={(e) => setCustomEnd(e.target.value)}
                      min={customStart || undefined}
                    />
                  </div>
                  <p className="col-span-2 text-[10px] text-muted-foreground">
                    {ar
                      ? "حقول إلزامية — تحدد الحدود الزمنية لجلسة التحليل."
                      : "Required — defines the temporal boundary of this analysis session."}
                  </p>
                </div>
              )}
            </div>

            <div>
              <Label className="text-xs uppercase tracking-wider text-muted-foreground mb-2 block flex items-center gap-1.5">
                <Lock className="h-3 w-3" /> {ar ? "نظام المصدر" : "Source System"}
              </Label>
              <div className="grid grid-cols-3 gap-1.5">
                {(["pos", "accounting", "odoo", "upload", "api", "manual"] as SourceSystem[]).map((s) => {
                  const labels: Record<SourceSystem, [string, string]> = {
                    pos:        ["POS",        "POS"],
                    accounting: ["محاسبة",     "Accounting"],
                    odoo:       ["Odoo",       "Odoo"],
                    upload:     ["رفع ملف",    "Upload"],
                    sql:        ["SQL",        "SQL"],
                    api:        ["API",        "API"],
                    manual:     ["يدوي",       "Manual"],
                  };
                  const [arL, enL] = labels[s];
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSourceSystem(s)}
                      className={`rounded-md border px-2 py-2 text-xs transition-colors ${
                        sourceSystem === s
                          ? "border-primary bg-primary/10 text-primary font-medium"
                          : "border-border bg-card hover:bg-secondary/40"
                      }`}
                    >
                      <span className="block">{ar ? arL : enL}</span>
                      <span className="block text-[9px] text-muted-foreground tabular-nums">P{defaultPriority(s)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setPendingFiles([])} disabled={uploading}>
              {ar ? "إلغاء" : "Cancel"}
            </Button>
            <Button onClick={confirmUpload} disabled={uploading || !activeSessionId || (temporal === "custom" && (!customStart || !customEnd))}>
              {uploading
                ? <><Loader2 className="h-4 w-4 animate-spin" />{t("uploading")}</>
                : <><Upload className="h-4 w-4" />{ar ? `رفع ${pendingFiles.length} ملف` : `Upload ${pendingFiles.length} file(s)`}</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


    </div>
  );
}
