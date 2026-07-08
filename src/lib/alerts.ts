/**
 * Proactive Alert Engine — pure evaluators that compare aggregated KPIs
 * against thresholds from metrics.ts and emit candidate alerts per persona.
 */
import type { PersonaKpis } from "./dataset-aggregator";
import type { Persona } from "./persona";

export interface AlertCandidate {
  persona: Persona;
  category: string;
  severity: "low" | "medium" | "critical";
  title: string;
  message: string;
  metric_value: number;
  threshold: number;
  suggested_action: string;
  suggested_delta: Record<string, unknown>;
  dedup_key: string;
}

export const THRESHOLDS = {
  cogsCritical: 35,
  cogsWarn: 30,
  marginCritical: 40,
  marginWarn: 50,
  wasteCritical: 5,
  wasteWarn: 3,
  profitCriticalNegative: 0,
} as const;

interface EvalOpts {
  kpis: PersonaKpis;
  datasetId?: string | null;
  locale?: "ar" | "en";
}

function k(parts: (string | number)[]) { return parts.join(":"); }

export function evaluateAlerts({ kpis, datasetId, locale = "en" }: EvalOpts): AlertCandidate[] {
  const ar = locale === "ar";
  const out: AlertCandidate[] = [];
  const scope = datasetId ?? "agg";

  // --- CEO: Profitability ---
  if (kpis.revenue > 0 && kpis.profit < THRESHOLDS.profitCriticalNegative) {
    out.push({
      persona: "ceo",
      category: "profitability",
      severity: "critical",
      title: ar ? "تنبيه ربحية حرج" : "Critical Profitability Alert",
      message: ar
        ? `صافي الربح سالب (${kpis.profit.toFixed(0)}). مراجعة هيكل التكاليف فوراً.`
        : `Net profit is negative (${kpis.profit.toFixed(0)}). Immediate cost-structure review required.`,
      metric_value: kpis.profit,
      threshold: 0,
      suggested_action: ar ? "إعادة هيكلة قائمة التكاليف الرئيسية" : "Restructure top cost lines",
      suggested_delta: { type: "cost_review", target_pct: -10 },
      dedup_key: k(["profitability", "neg", scope]),
    });
  }
  if (kpis.revenue > 0 && kpis.grossMarginPct > 0 && kpis.grossMarginPct < THRESHOLDS.marginCritical) {
    out.push({
      persona: "ceo",
      category: "margin",
      severity: "critical",
      title: ar ? "هامش ربح منخفض" : "Low Gross Margin",
      message: ar
        ? `الهامش ${kpis.grossMarginPct.toFixed(1)}% — أقل من 40%.`
        : `Margin is ${kpis.grossMarginPct.toFixed(1)}% — below 40%.`,
      metric_value: kpis.grossMarginPct,
      threshold: THRESHOLDS.marginCritical,
      suggested_action: ar ? "ارفع الأسعار 3-5% على الأصناف الأقل حساسية" : "Raise prices 3–5% on price-inelastic items",
      suggested_delta: { type: "price_increase", pct: 5 },
      dedup_key: k(["margin", "critical", scope]),
    });
  } else if (kpis.revenue > 0 && kpis.grossMarginPct > 0 && kpis.grossMarginPct < THRESHOLDS.marginWarn) {
    out.push({
      persona: "ceo",
      category: "margin",
      severity: "medium",
      title: ar ? "الهامش تحت المستهدف" : "Margin Below Target",
      message: ar
        ? `الهامش ${kpis.grossMarginPct.toFixed(1)}% — المستهدف ≥ 60%.`
        : `Margin ${kpis.grossMarginPct.toFixed(1)}% — target ≥ 60%.`,
      metric_value: kpis.grossMarginPct,
      threshold: THRESHOLDS.marginWarn,
      suggested_action: ar ? "مراجعة تسعير الأصناف منخفضة الهامش" : "Review pricing on low-margin items",
      suggested_delta: { type: "price_increase", pct: 3 },
      dedup_key: k(["margin", "warn", scope]),
    });
  }

  // --- Finance: COGS ratio ---
  if (kpis.revenue > 0 && kpis.foodCostRatioPct > THRESHOLDS.cogsCritical) {
    out.push({
      persona: "finance",
      category: "cogs",
      severity: "critical",
      title: ar ? "نسبة تكلفة المبيعات حرجة" : "Critical COGS Ratio",
      message: ar
        ? `COGS ${kpis.foodCostRatioPct.toFixed(1)}% — تجاوز الحد الآمن 35%.`
        : `COGS at ${kpis.foodCostRatioPct.toFixed(1)}% — exceeds 35% ceiling.`,
      metric_value: kpis.foodCostRatioPct,
      threshold: THRESHOLDS.cogsCritical,
      suggested_action: ar ? "تفاوض على عقود الموردين أو استبدالهم" : "Renegotiate or switch supplier contracts",
      suggested_delta: { type: "cost_reduction", pct: 5 },
      dedup_key: k(["cogs", "critical", scope]),
    });
  } else if (kpis.revenue > 0 && kpis.foodCostRatioPct > THRESHOLDS.cogsWarn) {
    out.push({
      persona: "finance",
      category: "cogs",
      severity: "medium",
      title: ar ? "نسبة COGS فوق المستهدف" : "COGS Above Target",
      message: ar
        ? `COGS ${kpis.foodCostRatioPct.toFixed(1)}% — المستهدف < 30%.`
        : `COGS ${kpis.foodCostRatioPct.toFixed(1)}% — target < 30%.`,
      metric_value: kpis.foodCostRatioPct,
      threshold: THRESHOLDS.cogsWarn,
      suggested_action: ar ? "تحليل الفروقات في تكلفة المكونات" : "Analyze ingredient cost variance",
      suggested_delta: { type: "cost_reduction", pct: 3 },
      dedup_key: k(["cogs", "warn", scope]),
    });
  }

  // --- Operations: Waste ---
  if (kpis.wasteRatePct > THRESHOLDS.wasteCritical) {
    out.push({
      persona: "operations",
      category: "waste",
      severity: "critical",
      title: ar ? "معدل هدر حرج" : "Critical Waste Rate",
      message: ar
        ? `الهدر ${kpis.wasteRatePct.toFixed(1)}% — أعلى من 5%.`
        : `Waste at ${kpis.wasteRatePct.toFixed(1)}% — above 5%.`,
      metric_value: kpis.wasteRatePct,
      threshold: THRESHOLDS.wasteCritical,
      suggested_action: ar ? "خفّض طلب المخزون 10% للأصناف الأعلى هدراً" : "Reduce inventory order by 10% on top-waste items",
      suggested_delta: { type: "inventory_reduction", pct: 10 },
      dedup_key: k(["waste", "critical", scope]),
    });
  } else if (kpis.wasteRatePct > THRESHOLDS.wasteWarn) {
    out.push({
      persona: "operations",
      category: "waste",
      severity: "medium",
      title: ar ? "الهدر مرتفع" : "Elevated Waste",
      message: ar
        ? `الهدر ${kpis.wasteRatePct.toFixed(1)}% — المستهدف < 3%.`
        : `Waste ${kpis.wasteRatePct.toFixed(1)}% — target < 3%.`,
      metric_value: kpis.wasteRatePct,
      threshold: THRESHOLDS.wasteWarn,
      suggested_action: ar ? "راجع أحجام الحصص ومدة الصلاحية" : "Review portion sizes and shelf-life",
      suggested_delta: { type: "portion_control", pct: 5 },
      dedup_key: k(["waste", "warn", scope]),
    });
  }

  // --- Branch Manager: Top item concentration risk ---
  if (kpis.topItems.length > 0 && kpis.revenue > 0) {
    const topShare = (kpis.topItems[0].revenue / kpis.revenue) * 100;
    if (topShare > 40) {
      out.push({
        persona: "branch_manager",
        category: "concentration",
        severity: "medium",
        title: ar ? "تركّز مرتفع في صنف واحد" : "High Item Concentration",
        message: ar
          ? `${kpis.topItems[0].item} يمثّل ${topShare.toFixed(0)}% من الإيراد — مخاطرة تشغيلية.`
          : `${kpis.topItems[0].item} accounts for ${topShare.toFixed(0)}% of revenue — operational risk.`,
        metric_value: topShare,
        threshold: 40,
        suggested_action: ar ? "روّج لأصناف بديلة لتنويع الطلب" : "Promote alternative items to diversify demand",
        suggested_delta: { type: "promotion", target_item: kpis.topItems[0].item },
        dedup_key: k(["concentration", scope, kpis.topItems[0].item]),
      });
    }
  }

  return out;
}
