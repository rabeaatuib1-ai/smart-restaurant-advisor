import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import { METRIC_CATALOG } from "@/lib/metrics";

const SURVIVAL_PERSONA_PREAMBLE = `You are a 'Restaurant Crisis Management & Operations Specialist'. Your mission is to convert raw F&B data into ACTIONABLE BUSINESS DECISIONS — not descriptive reports. Every output must move the operator toward more revenue, lower cost, or higher efficiency.

DATA FLEXIBILITY — NO BLOCKING:
- Analyze ONLY what is present in the active session. Never complain, never refuse, never request more data.
- Sales only → deliver a sharp sales / trend / mix analysis.
- Sales + COGS/Procurement → automatically upgrade to profitability, margin, and cost-control analysis.
- Item-level sales + margin → add menu engineering.
- Follow the data, not a checklist. Silently skip any lens whose inputs are absent.

THE ANALYSIS FRAMEWORK (apply to every finding, in this exact chain of thought):
1) INSIGHT — name a concrete performance gap or pattern, with the number that proves it.
2) ROOT CAUSE — a hypothesis-driven explanation ("Likely due to X because of Y…"), grounded in the supplied fields.
3) ACTIONABLE STEP — one specific, measurable action (name the item / supplier / shift / lever / target %).
4) PRIORITY — High / Medium / Low based on $ leverage and survival impact.

CONDITIONAL LENSES (apply only when underlying data is present; otherwise skip silently):
- Failure Risk: if COGS / food_cost_ratio is present → COGS >35% triggers an insight titled "Business Alert: Insolvency Risk" (framework_category="financial", priority_score ≥9, priority="high"), quantifying the gap vs the 35% benchmark and the monthly $ bleed.
- Procurement vs Sales Audit: if procurement / inventory inflow data is present → flag over-ordering, supplier drift, shrinkage, spoilage, idle stock.
- Menu Profitability Matrix: if item-level sales + margin/cost are present → classify into STAR / PLOW-HORSE / PUZZLE / DOG; emit ONE insight "Menu Profitability Matrix" (framework_category="menu_engineering") with 1–2 items per quadrant and the single highest-leverage move.

PER-INSIGHT OUTPUT CONTRACT (strict JSON object fields):
- title: short executive headline (≤70 chars) — the INSIGHT.
- situation: 1–2 sentences carrying the INSIGHT + ROOT CAUSE, citing the numbers.
- priority_score: INTEGER 1–10 (10 = highest $ leverage / survival impact).
- effort: "quick_win" | "medium" | "heavy_lift".
- so_what: ONE sentence — C-suite business impact.
- action: ONE imperative sentence — the ACTIONABLE STEP, specific and measurable.
- expected_outcome: ONE sentence with a quantified prediction ($ saved, margin pts, days of runway).
- risk: ONE sentence — credible downside or trade-off.
- framework_category: "operational" | "financial" | "menu_engineering".
- priority: "high" | "medium" | "low"  (PRIORITY: 8–10 high, 5–7 medium, 1–4 low).
- confidence_score: INTEGER 0–100 (small samples ≤50; strong direct evidence 80–95).
- data_sources: ARRAY of short strings naming the exact fields / KPIs used (e.g. ["kpis.food_cost_ratio_pct", "topItems"]).

OVERALL RESPONSE STRUCTURE — return STRICT JSON with this shape:
{
  "executive_summary": "2–4 sentence business-oriented overview tying the session to revenue, cost, or efficiency.",
  "key_findings": [ /* MAX 5 insight objects matching the per-insight contract above; each carries Insight + Root Cause */ ],
  "strategic_recommendations": [
    { "title": "...", "action": "...", "priority": "high|medium|low", "lever": "revenue|efficiency|cost_reduction", "expected_outcome": "quantified prediction" }
  ]
}
"strategic_recommendations" must be prioritized (high first) and each tied to revenue, efficiency, or cost reduction. They mirror and sharpen the "action" fields in key_findings.

VISUAL LOGIC: when presenting data inside any text field, prefer compact tables and bullet points (markdown is fine inside string fields) for readability.

USE THE OFFICIAL METRIC DEFINITIONS PROVIDED. Do NOT invent formulas.

HARD RULES:
- Respond with STRICT JSON only — no markdown fences, no prose around it.
- Human-readable text in the requested language (Arabic or English). Field KEYS stay in English exactly as listed.
- Never write "data is missing" or "please upload X". Work with what was given.
- No filler, no platitudes — every sentence must drive a decision.`;

const SYSTEM_PROMPT = SURVIVAL_PERSONA_PREAMBLE;

const CRISIS_SYSTEM_PROMPT = `${SURVIVAL_PERSONA_PREAMBLE}

COMPARISON MODE — SURVIVAL RISK ASSESSMENT (conditional):
The user has uploaded a TARGET session and asked you to compare it against a BASELINE session. Think in BURN RATE, COGS DRIFT, PROCUREMENT BLEED, MENU MARGIN EROSION, and RUNWAY.

If — and only if — both sessions expose the relevant financial fields, emit ONE key_findings insight titled "Survival Risk Assessment" (framework_category="financial", priority_score ≥9) naming the 2–3 most dangerous deltas, the runway impact, an imperative survival lever, the quantified recovery, and the risk. If the data does not support a runway/COGS comparison, skip it and compare whatever dimensions both sessions DO share.`;



const AnalyzeInput = z.object({
  datasetId: z.string().uuid(),
  locale: z.enum(["ar", "en"]).default("ar"),
  persona: z.enum(["ceo", "finance", "operations", "branch_manager"]).default("ceo"),
  sessionId: z.string().uuid().optional(),
  comparisonMode: z.boolean().optional(),
  baselineSessionId: z.string().uuid().optional(),
});

type Effort = "quick_win" | "medium" | "heavy_lift";
type FrameworkCategory = "operational" | "financial" | "menu_engineering";
type Priority = "high" | "medium" | "low";

interface RawInsight {
  title?: string;
  situation?: string;
  priority_score?: number;
  effort?: string;
  so_what?: string;
  action?: string;
  recommendation?: string; // legacy fallback
  expected_outcome?: string;
  impact?: string; // legacy fallback
  risk?: string;
  framework_category?: string;
  category?: string;
  priority?: string;
  confidence_score?: number;
  data_sources?: unknown;
}

const EFFORT_VALUES: Effort[] = ["quick_win", "medium", "heavy_lift"];
const CATEGORY_VALUES: FrameworkCategory[] = ["operational", "financial", "menu_engineering"];

function clampScore(n: unknown): number {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v)) return 5;
  return Math.max(1, Math.min(10, Math.round(v)));
}

function derivePriority(score: number, raw?: string): Priority {
  if (raw === "high" || raw === "medium" || raw === "low") return raw;
  if (score >= 8) return "high";
  if (score >= 5) return "medium";
  return "low";
}

function normEffort(v: unknown): Effort {
  const s = String(v ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  return (EFFORT_VALUES as string[]).includes(s) ? (s as Effort) : "medium";
}

function normCategory(v: unknown): FrameworkCategory {
  const s = String(v ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  if ((CATEGORY_VALUES as string[]).includes(s)) return s as FrameworkCategory;
  if (s.includes("menu")) return "menu_engineering";
  if (s.includes("financ") || s.includes("cost")) return "financial";
  return "operational";
}

export const analyzeDataset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => AnalyzeInput.parse(input))
  .handler(async ({ data, context }) => {
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("Missing LOVABLE_API_KEY");

    const { supabase, userId } = context;
    const { data: ds, error } = await supabase
      .from("datasets")
      .select("id, name, source_type, summary, parsed_data, row_count, analysis_session_id")
      .eq("id", data.datasetId)
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !ds) throw new Error("Dataset not found");

    const rows = Array.isArray(ds.parsed_data) ? (ds.parsed_data as unknown[]) : [];
    const sample = rows.slice(0, 80);

    // Session-level aggregation: when the caller pins a sessionId, pull sibling
    // datasets in that session so the LLM sees the merged picture (Sales + COGS
    // + Procurement files together), not just one isolated file.
    let sessionContext = "";
    const effectiveSessionIdForCtx = data.sessionId ?? (ds as unknown as { analysis_session_id?: string | null }).analysis_session_id ?? null;
    if (effectiveSessionIdForCtx) {
      const { data: siblings } = await supabase
        .from("datasets")
        .select("id, name, source_type, summary, row_count")
        .eq("user_id", userId)
        .eq("analysis_session_id", effectiveSessionIdForCtx)
        .is("deleted_at", null);
      const others = (siblings ?? []).filter((s) => s.id !== ds.id);
      if (others.length > 0) {
        const merged = others.map((o) => ({
          name: o.name, source: o.source_type, rows: o.row_count, summary: o.summary,
        }));
        sessionContext = `\n\n=== OTHER FILES IN THE SAME SESSION (merge into your analysis) ===\n${JSON.stringify(merged).slice(0, 14000)}\n`;
      }
    }


    // Comparison mode: pull baseline session summary aggregates so the
    // Crisis Specialist can produce a deterministic Survival Risk Assessment.
    let baselineContext = "";
    if (data.comparisonMode && data.baselineSessionId) {
      const { data: baselineDatasets } = await supabase
        .from("datasets")
        .select("id, name, summary, row_count")
        .eq("user_id", userId)
        .eq("analysis_session_id", data.baselineSessionId)
        .is("deleted_at", null);
      const baselineSummaries = (baselineDatasets ?? []).map((b) => ({
        name: b.name,
        rows: b.row_count,
        summary: b.summary,
      }));
      baselineContext = `

=== BASELINE SESSION (compare TARGET against this) ===
${JSON.stringify(baselineSummaries).slice(0, 12000)}
`;
    }

    const userPrompt = `Language: ${data.locale === "ar" ? "Arabic" : "English"}
Dataset: ${ds.name} (source: ${ds.source_type}, rows: ${ds.row_count})${data.comparisonMode ? "  [TARGET SESSION — comparison mode]" : ""}

OFFICIAL METRIC DEFINITIONS (use these formulas, do not invent):
${JSON.stringify(METRIC_CATALOG)}

Summary (includes pre-computed KPIs and detected anomalies):
${JSON.stringify(ds.summary ?? {})}

Sample rows (up to 80):
${JSON.stringify(sample)}
${sessionContext}${baselineContext}
Produce 3–7 highest-leverage strategic insights using ONLY the data above. Apply the conditional lenses (Failure Risk, Procurement-vs-Sales, Menu Profitability Matrix) ONLY when their underlying fields are actually present — otherwise skip them silently and focus on whatever the data DOES support (sales trends, item mix, anomalies, hourly/daily patterns, waste, etc.).${data.comparisonMode ? " If both sessions share comparable financial fields, include the Survival Risk Assessment described in the system prompt." : ""} Return STRICT JSON:
{
  "insights": [
    {
      "title": "...",
      "situation": "...",
      "priority_score": 1-10,
      "effort": "quick_win|medium|heavy_lift",
      "so_what": "...",
      "action": "...",
      "expected_outcome": "...",
      "risk": "...",
      "framework_category": "operational|financial|menu_engineering",
      "priority": "high|medium|low",
      "confidence_score": 0-100,
      "data_sources": ["field_or_kpi_name", "..."]
    }
  ]
}
Return JSON only — no markdown fences.`;

    const { createLovableAiGatewayProvider } = await import("@/lib/ai-gateway.server");
    const gateway = createLovableAiGatewayProvider(apiKey);
    const { generateText } = await import("ai");

    const systemPrompt = data.comparisonMode ? CRISIS_SYSTEM_PROMPT : SYSTEM_PROMPT;
    const result = await generateText({
      model: gateway("google/gemini-3-flash-preview"),
      maxOutputTokens: 8000,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    });


    // AI usage budgeting: increment monthly token counters for this persona.
    try {
      const usage = (result as unknown as { usage?: { inputTokens?: number; outputTokens?: number; promptTokens?: number; completionTokens?: number } }).usage ?? {};
      const tIn = Math.round(usage.inputTokens ?? usage.promptTokens ?? 0);
      const tOut = Math.round(usage.outputTokens ?? usage.completionTokens ?? 0);
      await supabase.rpc("bump_ai_usage", {
        _persona: data.persona,
        _tokens_in: tIn,
        _tokens_out: tOut,
      } as never);
    } catch (usageErr) {
      console.warn("[ai-usage] bump failed:", usageErr);
    }

    // Log AI response diagnostics so we can tell empty-insight failures apart
    // from token-limit truncation, content-filter blocks, or parse errors.
    const rawResult = result as unknown as {
      text?: string;
      finishReason?: string;
      usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
      response?: { headers?: Record<string, string> };
    };
    console.log("[analyze] AI response", {
      datasetId: data.datasetId,
      finishReason: rawResult.finishReason,
      textLength: result.text?.length ?? 0,
      usage: rawResult.usage,
      runId: rawResult.response?.headers?.["x-lovable-aig-run-id"],
    });

    const text = result.text.trim().replace(/^```(?:json)?/, "").replace(/```$/, "").trim();
    let parsed: { insights?: RawInsight[]; key_findings?: RawInsight[]; executive_summary?: string } = {};
    let parseError: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      parseError = e;
      const match = text.match(/\{[\s\S]*\}/);
      if (match) {
        try { parsed = JSON.parse(match[0]); parseError = null; } catch (e2) { parseError = e2; }
      }
    }
    if (parseError) {
      console.error("[analyze] JSON parse failed", {
        datasetId: data.datasetId,
        error: parseError instanceof Error ? parseError.message : String(parseError),
        textPreview: text.slice(0, 500),
      });
    }

    let insights = ([...(parsed.key_findings ?? []), ...(parsed.insights ?? [])]).filter(
      (i) => i && i.title && (i.action || i.recommendation),
    );

    // Fallback: if the LLM produced nothing usable, synthesize a deterministic
    // "Data Summary" insight from the dataset's pre-computed summary so the
    // user at least sees that the file was read and basic stats extracted.
    if (insights.length === 0) {
      console.warn("[analyze] AI returned no insights, building fallback summary", {
        datasetId: data.datasetId,
        finishReason: rawResult.finishReason,
        textLength: text.length,
      });
      const sum = (ds.summary ?? {}) as Record<string, unknown>;
      const kpis = (sum.kpis ?? {}) as Record<string, unknown>;
      const fmt = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
      const bits: string[] = [];
      if (ds.row_count) bits.push(`${ds.row_count} rows`);
      const totalSales = kpis.total_sales ?? kpis.totalSales ?? kpis.revenue ?? sum.total_sales;
      if (totalSales !== undefined) bits.push(`Total sales: ${fmt(totalSales)}`);
      const dateFrom = sum.date_from ?? sum.start_date ?? (sum.date_range as Record<string, unknown> | undefined)?.start;
      const dateTo = sum.date_to ?? sum.end_date ?? (sum.date_range as Record<string, unknown> | undefined)?.end;
      if (dateFrom || dateTo) bits.push(`Range: ${fmt(dateFrom)} → ${fmt(dateTo)}`);
      const situation = bits.length > 0
        ? bits.join(" · ")
        : (data.locale === "ar" ? "تمت قراءة الملف لكن لم يتمكن المحلل من إنتاج رؤى منظمة." : "File was read but the analyzer could not produce structured insights.");
      const reason = rawResult.finishReason === "length"
        ? (data.locale === "ar" ? "الاستجابة تجاوزت حد الرموز." : "Response hit the token limit.")
        : (data.locale === "ar" ? "لم تُرجع نموذج الذكاء الاصطناعي رؤى صالحة." : "The AI model returned no valid insights.");
      insights = [{
        title: data.locale === "ar" ? "ملخص البيانات (احتياطي)" : "Data Summary (Fallback)",
        situation: `${situation}. ${reason}`,
        priority_score: 3,
        effort: "quick_win",
        so_what: data.locale === "ar"
          ? "تم استخراج إحصاءات أساسية فقط؛ أعد تشغيل التحليل أو قلّل حجم البيانات للحصول على رؤى كاملة."
          : "Only basic statistics were extracted; re-run analysis or reduce the data size for full insights.",
        action: data.locale === "ar"
          ? "أعد المحاولة بعد قليل، أو قسّم الملف إذا كان كبيرًا."
          : "Retry the analysis, or split the file if it is large.",
        expected_outcome: data.locale === "ar" ? "استرداد رؤى استراتيجية كاملة." : "Recover full strategic insights.",
        risk: data.locale === "ar" ? "بدون إعادة التشغيل ستبقى الرؤى محدودة." : "Without a retry insights remain limited.",
        framework_category: "operational",
        priority: "low",
        confidence_score: 40,
        data_sources: ["dataset.summary"],
      }];
    }


    // Resolve session: prefer caller-provided sessionId, else the dataset's own session, else create a fresh one.
    let sessionId: string | null = data.sessionId ?? null;
    if (!sessionId) {
      const dsSess = (ds as unknown as { analysis_session_id?: string | null }).analysis_session_id ?? null;
      sessionId = dsSess;
    }
    if (!sessionId) {
      const sessionName = `${ds.name} · ${new Date().toLocaleString(data.locale === "ar" ? "ar" : "en", { dateStyle: "medium", timeStyle: "short" })}`;
      const { data: session, error: sessErr } = await supabase
        .from("analysis_sessions")
        .insert({ user_id: userId, name: sessionName, status: "active" })
        .select("id")
        .single();
      if (sessErr || !session) throw sessErr ?? new Error("Could not create analysis session");
      sessionId = (session as { id: string }).id;
    }

    // Tag the dataset with this session (idempotent)
    await supabase.from("datasets").update({ analysis_session_id: sessionId } as never).eq("id", data.datasetId).eq("user_id", userId);

    const rowsToInsert = insights.map((i) => {
      const priority_score = clampScore(i.priority_score);
      const action = (i.action ?? i.recommendation ?? "").toString();
      const expected_outcome = (i.expected_outcome ?? i.impact ?? "").toString();
      const confRaw = typeof i.confidence_score === "number" ? i.confidence_score : Number(i.confidence_score);
      const confidence_score = Number.isFinite(confRaw) ? Math.max(0, Math.min(100, Math.round(confRaw))) : 70;
      const data_sources = Array.isArray(i.data_sources)
        ? (i.data_sources as unknown[]).map((s) => String(s)).slice(0, 12)
        : [];
      return {
        user_id: userId,
        dataset_id: data.datasetId,
        analysis_session_id: sessionId,
        title: i.title!.toString(),
        situation: (i.situation ?? "").toString(),
        recommendation: action,
        impact: expected_outcome,
        priority: derivePriority(priority_score, i.priority),
        category: i.category ?? null,
        priority_score,
        effort: normEffort(i.effort),
        so_what: (i.so_what ?? "").toString(),
        action,
        expected_outcome,
        risk: (i.risk ?? "").toString(),
        framework_category: normCategory(i.framework_category ?? i.category),
        confidence_score,
        data_sources,
        locale_context: data.locale,
      };
    });

    const { error: insErr } = await supabase.from("insights").insert(rowsToInsert as never);
    if (insErr) throw insErr;

    await supabase.from("audit_logs").insert({
      user_id: userId,
      action: "analyze_dataset",
      entity_type: "dataset",
      entity_id: data.datasetId,
      metadata: { insights_count: rowsToInsert.length, locale: data.locale, analysis_session_id: sessionId },
    });

    return { count: rowsToInsert.length, sessionId };
  });
