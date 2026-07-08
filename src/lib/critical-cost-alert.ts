/**
 * Phase 9 · Wave 9.A (+ Hardening) — Adaptive Critical Cost Alert Engine.
 *
 * Severity classification of food-cost ratio + prescriptive playbook.
 * Hardening: when optional context (sales velocity, inventory turnover,
 * waste rate) is supplied, the playbook steps and recommended cut % adapt
 * to the actual operational state instead of returning a fixed range.
 *
 * Severity tiers
 *  - bleeding : ratio >= 1.0   → losing cash on every sale.
 *  - critical : ratio >= 0.70  → margin nearly gone, immediate action.
 *  - warning  : ratio >= 0.35  → above healthy ceiling.
 *  - healthy  : ratio <  0.35  → no action required.
 */

export type CostSeverity = "bleeding" | "critical" | "warning" | "healthy";

export interface CriticalCostContext {
  revenue: number;
  cogs: number;
  /** Signed % change in sales velocity vs baseline (e.g. -0.12 = -12%). */
  salesVelocityDelta?: number;
  /** Inventory turnover ratio (cogs / avg inventory). Lower = overstock. */
  inventoryTurnover?: number;
  /** Waste rate 0..1 (waste cost / cogs). */
  wasteRate?: number;
}

export interface CriticalCostState {
  severity: CostSeverity;
  ratio: number;
  ratioPct: number;
  headline_en: string;
  headline_ar: string;
  diagnosis_en: string;
  diagnosis_ar: string;
  playbook: Array<{ en: string; ar: string }>;
  blockHighImpactDecisions: boolean;
  /** Adaptive — recommended purchase cut % for the next cycle. */
  recommendedCutPct: number;
  /** Bilingual rationale for the recommended cut. */
  rationale_en: string;
  rationale_ar: string;
}

export const HEALTHY_CEILING = 0.35;
export const WARNING_CEILING = 0.70;
export const BLEEDING_FLOOR = 1.0;

/** Map context into an adaptive cut %. */
function recommendCut(severity: CostSeverity, ctx: CriticalCostContext): {
  pct: number; reason_en: string; reason_ar: string;
} {
  // Baseline by severity.
  let pct = severity === "bleeding" ? 18 : severity === "critical" ? 12 : severity === "warning" ? 6 : 0;
  const factors_en: string[] = [];
  const factors_ar: string[] = [];

  if (typeof ctx.salesVelocityDelta === "number" && ctx.salesVelocityDelta < 0) {
    const drag = Math.min(10, Math.round(Math.abs(ctx.salesVelocityDelta) * 100 * 0.6));
    pct += drag;
    factors_en.push(`declining sales velocity (${Math.round(ctx.salesVelocityDelta * 100)}%)`);
    factors_ar.push(`تراجع سرعة المبيعات (${Math.round(ctx.salesVelocityDelta * 100)}%)`);
  }
  if (typeof ctx.inventoryTurnover === "number" && ctx.inventoryTurnover > 0 && ctx.inventoryTurnover < 1) {
    const overstock = Math.round((1 / ctx.inventoryTurnover) * 10) / 10;
    pct += 4;
    factors_en.push(`overstock ratio ${overstock.toFixed(1)}x`);
    factors_ar.push(`نسبة فائض مخزون ${overstock.toFixed(1)}x`);
  }
  if (typeof ctx.wasteRate === "number" && ctx.wasteRate > 0.05) {
    pct += Math.round(ctx.wasteRate * 100 * 0.3);
    factors_en.push(`waste rate ${Math.round(ctx.wasteRate * 100)}%`);
    factors_ar.push(`نسبة هدر ${Math.round(ctx.wasteRate * 100)}%`);
  }

  pct = Math.max(0, Math.min(35, pct));
  const reason_en = factors_en.length
    ? `Adjusted by ${factors_en.join(", ")}.`
    : "Based on severity baseline only — supply velocity/turnover/waste signals to refine.";
  const reason_ar = factors_ar.length
    ? `معدّل بناءً على ${factors_ar.join("، ")}.`
    : "بناءً على خط الأساس للشدة فقط — أدخل إشارات السرعة/الدوران/الهدر لضبط دقيق.";
  return { pct, reason_en, reason_ar };
}

export function evaluateCriticalCost(
  ratio: number,
  ctx: CriticalCostContext = { revenue: 0, cogs: 0 },
): CriticalCostState {
  const safe = Number.isFinite(ratio) ? Math.max(0, ratio) : 0;
  const ratioPct = Math.round(safe * 1000) / 10;

  if (ctx.revenue <= 0 || ctx.cogs <= 0) {
    return {
      severity: "healthy",
      ratio: safe,
      ratioPct,
      headline_en: "Cost ratio unavailable",
      headline_ar: "نسبة التكلفة غير متاحة",
      diagnosis_en: "Need both sales and cost data to evaluate margin risk.",
      diagnosis_ar: "نحتاج بيانات المبيعات والتكاليف لتقييم خطر الهامش.",
      playbook: [],
      blockHighImpactDecisions: false,
      recommendedCutPct: 0,
      rationale_en: "No data.",
      rationale_ar: "لا توجد بيانات.",
    };
  }

  const severity: CostSeverity =
    safe >= BLEEDING_FLOOR ? "bleeding"
    : safe >= WARNING_CEILING ? "critical"
    : safe >= HEALTHY_CEILING ? "warning"
    : "healthy";

  const cut = recommendCut(severity, ctx);
  const cutEn = `${cut.pct}%`;
  const cutAr = `${cut.pct}%`;

  if (severity === "bleeding") {
    return {
      severity, ratio: safe, ratioPct,
      headline_en: `Cash bleed: food cost is ${ratioPct}% of sales`,
      headline_ar: `نزيف نقدي: تكلفة الغذاء ${ratioPct}% من المبيعات`,
      diagnosis_en:
        "You are losing money on every order. Each new purchase deepens the loss until throughput is corrected.",
      diagnosis_ar:
        "أنت تخسر مع كل عملية بيع. كل عملية شراء جديدة تزيد النزيف حتى يتم تصحيح الدورة.",
      playbook: [
        {
          en: `Freeze new purchase orders for 7 days; drain existing stock first.`,
          ar: `أوقف طلبات الشراء الجديدة لمدة 7 أيام وصرّف المخزون الحالي أولاً.`,
        },
        {
          en: `Reduce next purchase cycle by ${cutEn} as a controlled pilot.`,
          ar: `خفّض دورة الشراء القادمة بنسبة ${cutAr} كاختبار محكم.`,
        },
        {
          en: "Audit top 5 cost contributors today; renegotiate or substitute.",
          ar: "راجع أعلى 5 بنود تكلفة اليوم — تفاوض أو استبدل.",
        },
        {
          en: "Suspend discount campaigns until ratio returns below 70%.",
          ar: "أوقف حملات الخصم حتى تعود النسبة تحت 70%.",
        },
      ],
      blockHighImpactDecisions: true,
      recommendedCutPct: cut.pct,
      rationale_en: cut.reason_en,
      rationale_ar: cut.reason_ar,
    };
  }

  if (severity === "critical") {
    return {
      severity, ratio: safe, ratioPct,
      headline_en: `Critical: food cost at ${ratioPct}% of sales`,
      headline_ar: `حرج: تكلفة الغذاء ${ratioPct}% من المبيعات`,
      diagnosis_en: "Margin is almost gone. One bad week tips this into a cash loss.",
      diagnosis_ar: "الهامش يكاد ينتهي. أسبوع سيّئ واحد يحوّل هذا إلى خسارة نقدية.",
      playbook: [
        {
          en: `Run a ${cutEn} purchase-reduction pilot on the next cycle.`,
          ar: `نفّذ اختبار خفض المشتريات بنسبة ${cutAr} في الدورة القادمة.`,
        },
        {
          en: "Tighten portion control on top-3 cost SKUs this week.",
          ar: "اضبط حصص أعلى 3 أصناف تكلفة هذا الأسبوع.",
        },
        {
          en: "Block menu price discounts > 15% pending review.",
          ar: "أوقف خصومات القائمة فوق 15% حتى المراجعة.",
        },
      ],
      blockHighImpactDecisions: true,
      recommendedCutPct: cut.pct,
      rationale_en: cut.reason_en,
      rationale_ar: cut.reason_ar,
    };
  }

  if (severity === "warning") {
    return {
      severity, ratio: safe, ratioPct,
      headline_en: `Above healthy ceiling: ${ratioPct}% food cost`,
      headline_ar: `أعلى من الحد الصحي: ${ratioPct}% تكلفة غذاء`,
      diagnosis_en: "You are above the 35% ceiling. Watch trend over next 14 days.",
      diagnosis_ar: "تجاوزت الحد الصحي 35%. راقب الاتجاه خلال 14 يوماً القادمة.",
      playbook: [
        {
          en: "Tag this week as a baseline; compare next week's ratio.",
          ar: "اعتبر هذا الأسبوع خط الأساس وقارن نسبة الأسبوع القادم.",
        },
        {
          en: "Investigate top 3 ingredient price moves in last 30 days.",
          ar: "تحقّق من أكبر 3 تغيرات لأسعار المكونات خلال آخر 30 يوم.",
        },
      ],
      blockHighImpactDecisions: false,
      recommendedCutPct: cut.pct,
      rationale_en: cut.reason_en,
      rationale_ar: cut.reason_ar,
    };
  }

  return {
    severity, ratio: safe, ratioPct,
    headline_en: `Healthy food cost (${ratioPct}%)`,
    headline_ar: `تكلفة غذاء صحية (${ratioPct}%)`,
    diagnosis_en: "Within healthy band. Maintain current procurement discipline.",
    diagnosis_ar: "ضمن النطاق الصحي. حافظ على انضباط الشراء الحالي.",
    playbook: [],
    blockHighImpactDecisions: false,
    recommendedCutPct: 0,
    rationale_en: "No action required.",
    rationale_ar: "لا حاجة لإجراء.",
  };
}
