/**
 * Phase 7 · Wave B (Hardening) — Survival Mode.
 *
 * When the business is burning cash or losing on every order, the UI must stop
 * being exploratory and become decisive. Survival Mode is a hard global flag:
 *
 *   trigger: expenses > revenue  OR  foodCostRatio > 0.70  OR  grossMargin < 0
 *
 * Effects (read by top-actions, hypothesis-engine, decision surfaces):
 *   - Limit to 1–2 hypotheses (critical only)
 *   - Block "exploratory" tier completely
 *   - Force short pilots (≤ 3 days)
 *   - Promote a Survival banner above all panels
 */

export type SurvivalReason =
  | "expenses_exceed_revenue"
  | "food_cost_critical"
  | "negative_margin"
  | "cash_burn";

export interface SurvivalState {
  active: boolean;
  reasons: SurvivalReason[];
  /** Headline label for the banner. */
  label_en: string;
  label_ar: string;
  /** Plain-English driver, includes the failing number. */
  detail_en: string;
  detail_ar: string;
  /** Max pilot window allowed when active (days). */
  maxPilotDays: number;
  /** Max hypotheses allowed on screen at once. */
  maxHypotheses: number;
}

export interface SurvivalInputs {
  revenue: number;
  operatingExpenses: number;
  cogs: number;
  /** Food-cost ratio (0..1). When > 0.7 = losing money per order. */
  foodCostRatio: number;
}

const SAR = (n: number) => `${Math.round(n).toLocaleString()} SAR`;

export function evaluateSurvivalMode(input: SurvivalInputs): SurvivalState {
  const reasons: SurvivalReason[] = [];
  const totalBurn = input.cogs + input.operatingExpenses;

  if (input.revenue > 0 && input.operatingExpenses > input.revenue) {
    reasons.push("expenses_exceed_revenue");
  }
  if (input.foodCostRatio > 0.7) reasons.push("food_cost_critical");
  if (input.revenue > 0 && input.cogs > input.revenue) reasons.push("negative_margin");
  if (input.revenue > 0 && totalBurn > input.revenue * 1.1) reasons.push("cash_burn");

  if (reasons.length === 0) {
    return {
      active: false,
      reasons: [],
      label_en: "",
      label_ar: "",
      detail_en: "",
      detail_ar: "",
      maxPilotDays: 7,
      maxHypotheses: 3,
    };
  }

  // Pick the most severe reason for the headline.
  const head = reasons[0];
  let detail_en = "";
  let detail_ar = "";
  switch (head) {
    case "expenses_exceed_revenue":
      detail_en = `Operating expenses ${SAR(input.operatingExpenses)} exceed revenue ${SAR(input.revenue)}. Sustainability risk — reduce non-essential spend now.`;
      detail_ar = `المصروفات ${SAR(input.operatingExpenses)} تتجاوز الإيرادات ${SAR(input.revenue)}. خطر على الاستدامة — قلّص المصروفات غير الضرورية الآن.`;
      break;
    case "food_cost_critical":
      detail_en = `Food cost at ${Math.round(input.foodCostRatio * 100)}% — every order is loss-making. Audit top 3 SKUs today.`;
      detail_ar = `تكلفة الطعام ${Math.round(input.foodCostRatio * 100)}٪ — كل طلب يخسر. دقّق أعلى ٣ أصناف اليوم.`;
      break;
    case "negative_margin":
      detail_en = `Cost of goods ${SAR(input.cogs)} exceeds revenue ${SAR(input.revenue)}. Stop the bleed before optimizing.`;
      detail_ar = `تكلفة المبيعات ${SAR(input.cogs)} تتجاوز الإيرادات ${SAR(input.revenue)}. أوقف النزيف قبل التحسين.`;
      break;
    case "cash_burn":
      detail_en = `Total burn ${SAR(totalBurn)} is consuming reserves. Triage costs this week.`;
      detail_ar = `إجمالي الإنفاق ${SAR(totalBurn)} يستنزف الاحتياطي. رتّب المصروفات هذا الأسبوع.`;
      break;
  }

  return {
    active: true,
    reasons,
    label_en: "Survival Mode — focus on cash",
    label_ar: "وضع البقاء — التركيز على السيولة",
    detail_en,
    detail_ar,
    maxPilotDays: 3,
    maxHypotheses: 2,
  };
}
