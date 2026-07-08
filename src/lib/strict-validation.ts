/**
 * Strict ingestion guardrail.
 *
 * Profitability / survival analytics require two columns on every uploaded
 * file: COGS (Cost of Goods Sold) and Procurement Costs. The parse-file
 * detector maps these from a generous list of AR/EN aliases; this helper
 * surfaces whichever of the two are missing so the UI can refuse the upload
 * and educate the user with the Data Requirement Guide.
 */
import type { ParsedFile } from "@/lib/parse-file";

export type RequiredField = "cogs" | "procurement";

export interface RequirementCheck {
  ok: boolean;
  missing: RequiredField[];
  detected: Record<RequiredField, string | null>;
  allColumns: string[];
}

export function checkRequiredFields(parsed: ParsedFile): RequirementCheck {
  const mapped = parsed.summary.fnb.mappedColumns as Record<string, string | null>;
  const detected: Record<RequiredField, string | null> = {
    cogs: mapped.cost ?? null,
    procurement: mapped.procurement ?? null,
  };
  const missing: RequiredField[] = [];
  if (!detected.cogs) missing.push("cogs");
  if (!detected.procurement) missing.push("procurement");
  return {
    ok: missing.length === 0,
    missing,
    detected,
    allColumns: parsed.summary.columns,
  };
}

export const REQUIRED_FIELD_LABELS: Record<RequiredField, { en: string; ar: string; aliases: string[] }> = {
  cogs: {
    en: "COGS (Cost of Goods Sold)",
    ar: "تكلفة البضاعة المباعة (COGS)",
    aliases: ["cogs", "cost", "expense", "التكلفة", "التكاليف"],
  },
  procurement: {
    en: "Procurement Costs",
    ar: "تكاليف الشراء / المشتريات",
    aliases: ["procurement", "purchases", "purchase_cost", "supplier_cost", "المشتريات", "تكلفة الشراء"],
  },
};

/* -------------------------------------------------------------------------- */
/* Session-level aggregation                                                  */
/* -------------------------------------------------------------------------- */

export type SessionCategory = "sales" | "cogs" | "procurement";

export const SESSION_CATEGORY_LABELS: Record<SessionCategory, { en: string; ar: string }> = {
  sales:       { en: "Sales",       ar: "المبيعات" },
  cogs:        { en: "COGS",        ar: "تكلفة البضاعة المباعة" },
  procurement: { en: "Procurement", ar: "المشتريات" },
};

export interface SessionDatasetLike {
  summary: unknown | null;
}

export interface SessionRequirementCheck {
  ok: boolean;
  missing: SessionCategory[];
  present: SessionCategory[];
}

/**
 * Aggregate validation: looks across every dataset in the active session and
 * confirms that Sales, COGS and Procurement data exist somewhere — either via
 * an explicit data_type tag or via a detected column mapping. Replaces the
 * per-file strict guardrail that used to block individual uploads.
 */
export function checkSessionRequirements(
  datasets: SessionDatasetLike[],
): SessionRequirementCheck {
  const present = new Set<SessionCategory>();
  for (const d of datasets) {
    const summary = (d.summary ?? {}) as {
      tags?: { data_type?: string };
      fnb?: { mappedColumns?: Record<string, string | null> };
    };
    const dt = summary.tags?.data_type;
    const mapped = summary.fnb?.mappedColumns ?? {};
    if (dt === "sales" || dt === "menu_sales" || mapped.revenue) present.add("sales");
    if (dt === "cogs" || dt === "expenses" || mapped.cost) present.add("cogs");
    if (dt === "procurement" || mapped.procurement) present.add("procurement");
  }
  const all: SessionCategory[] = ["sales", "cogs", "procurement"];
  const missing = all.filter((c) => !present.has(c));
  return { ok: missing.length === 0, missing, present: [...present] };
}

