/**
 * Phase VI · Wave 3 — Balance Sheet Intelligence + Financial Health Score.
 *
 * Operates on `financial_facts` rows with kind='balance_sheet'. Each fact:
 *   account_code (e.g. "1100"), description (e.g. "Current Assets"),
 *   amount_sar, period, meta.category ∈ {current_asset, non_current_asset,
 *   current_liability, non_current_liability, equity, cash, inventory,
 *   receivable, payable, ...}
 *
 * Computes:
 *   - liquidityRatios (current, quick, cash, working capital).
 *   - liabilityPressure (debt-to-equity, short-term liability share).
 *   - trends across periods.
 *   - financialHealthScore (0–100) with explainable components.
 */

export interface BalanceSheetFact {
  account_code: string | null;
  description: string | null;
  amount_sar: number;
  period: string;
  meta?: Record<string, unknown> | null;
}

export type BsCategory =
  | "cash" | "receivable" | "inventory" | "current_asset"
  | "non_current_asset" | "current_liability" | "non_current_liability"
  | "equity" | "other";

export interface BsBuckets {
  cash: number;
  receivables: number;
  inventory: number;
  otherCurrentAssets: number;
  nonCurrentAssets: number;
  currentLiabilities: number;
  nonCurrentLiabilities: number;
  equity: number;
  totalAssets: number;
  totalLiabilities: number;
}

export interface LiquidityRatios {
  current: number | null;
  quick: number | null;
  cash: number | null;
  workingCapital: number;
  debtToEquity: number | null;
  shortTermLiabShare: number | null;
}

export interface PeriodSnapshot {
  period: string;
  buckets: BsBuckets;
  ratios: LiquidityRatios;
}

export interface BalanceSheetReport {
  hasData: boolean;
  periods: PeriodSnapshot[];
  latest: PeriodSnapshot | null;
  workingCapitalTrend: { period: string; value: number }[];
  liabilityPressureFlag: boolean;
}

const KEYWORDS: Record<BsCategory, string[]> = {
  cash: ["cash", "bank", "نقد", "بنك", "صندوق"],
  receivable: ["receivable", "debtor", "مدين", "ذمم مدينة"],
  inventory: ["inventory", "stock", "مخزون", "بضاعة"],
  current_asset: ["current asset", "prepaid", "أصول متداولة", "مصروف مقدم"],
  non_current_asset: ["fixed asset", "property", "equipment", "intangible", "أصول ثابتة", "أصول غير متداولة"],
  current_liability: ["current liab", "payable", "accrued", "short term", "خصوم متداولة", "دائنون", "ذمم دائنة", "قصير الأجل"],
  non_current_liability: ["long term", "loan", "bond", "خصوم غير متداولة", "قرض طويل"],
  equity: ["equity", "capital", "retained", "حقوق ملكية", "رأس المال", "أرباح محتجزة"],
  other: [],
};

export function classifyBsRow(f: BalanceSheetFact): BsCategory {
  const metaCat = (f.meta?.category as string | undefined)?.toLowerCase();
  if (metaCat && metaCat in KEYWORDS) return metaCat as BsCategory;
  const text = `${f.description ?? ""} ${f.account_code ?? ""}`.toLowerCase();
  // Order matters: most specific first.
  const order: BsCategory[] = [
    "cash", "receivable", "inventory", "current_liability",
    "non_current_liability", "current_asset", "non_current_asset", "equity",
  ];
  for (const cat of order) {
    if (KEYWORDS[cat].some((k) => text.includes(k))) return cat;
  }
  return "other";
}

function emptyBuckets(): BsBuckets {
  return {
    cash: 0, receivables: 0, inventory: 0, otherCurrentAssets: 0,
    nonCurrentAssets: 0, currentLiabilities: 0, nonCurrentLiabilities: 0,
    equity: 0, totalAssets: 0, totalLiabilities: 0,
  };
}

function computeRatios(b: BsBuckets): LiquidityRatios {
  const currentAssets = b.cash + b.receivables + b.inventory + b.otherCurrentAssets;
  const current = b.currentLiabilities > 0 ? currentAssets / b.currentLiabilities : null;
  const quick = b.currentLiabilities > 0 ? (b.cash + b.receivables) / b.currentLiabilities : null;
  const cash = b.currentLiabilities > 0 ? b.cash / b.currentLiabilities : null;
  const workingCapital = currentAssets - b.currentLiabilities;
  const debtToEquity = b.equity > 0 ? b.totalLiabilities / b.equity : null;
  const shortTermLiabShare = b.totalLiabilities > 0 ? b.currentLiabilities / b.totalLiabilities : null;
  return { current, quick, cash, workingCapital, debtToEquity, shortTermLiabShare };
}

export function analyzeBalanceSheet(facts: BalanceSheetFact[]): BalanceSheetReport {
  if (!facts || facts.length === 0) {
    return { hasData: false, periods: [], latest: null, workingCapitalTrend: [], liabilityPressureFlag: false };
  }

  const byPeriod = new Map<string, BsBuckets>();
  for (const f of facts) {
    const period = (f.period ?? "").slice(0, 7);
    if (!period) continue;
    const buckets = byPeriod.get(period) ?? emptyBuckets();
    const cat = classifyBsRow(f);
    const amt = Math.abs(f.amount_sar);
    switch (cat) {
      case "cash": buckets.cash += amt; break;
      case "receivable": buckets.receivables += amt; break;
      case "inventory": buckets.inventory += amt; break;
      case "current_asset": buckets.otherCurrentAssets += amt; break;
      case "non_current_asset": buckets.nonCurrentAssets += amt; break;
      case "current_liability": buckets.currentLiabilities += amt; break;
      case "non_current_liability": buckets.nonCurrentLiabilities += amt; break;
      case "equity": buckets.equity += amt; break;
      default: break;
    }
    byPeriod.set(period, buckets);
  }

  const periods: PeriodSnapshot[] = Array.from(byPeriod.entries())
    .map(([period, b]) => {
      b.totalAssets = b.cash + b.receivables + b.inventory + b.otherCurrentAssets + b.nonCurrentAssets;
      b.totalLiabilities = b.currentLiabilities + b.nonCurrentLiabilities;
      return { period, buckets: b, ratios: computeRatios(b) };
    })
    .sort((a, b) => a.period.localeCompare(b.period));

  const latest = periods[periods.length - 1] ?? null;
  const workingCapitalTrend = periods.map((p) => ({ period: p.period, value: p.ratios.workingCapital }));
  const liabilityPressureFlag = !!latest && (
    (latest.ratios.current !== null && latest.ratios.current < 1) ||
    (latest.ratios.debtToEquity !== null && latest.ratios.debtToEquity > 2) ||
    (latest.ratios.shortTermLiabShare !== null && latest.ratios.shortTermLiabShare > 0.7)
  );

  return { hasData: true, periods, latest, workingCapitalTrend, liabilityPressureFlag };
}

/* ------------------------------ Health Score ------------------------------ */

export interface HealthScoreInput {
  /** Net profit margin %, e.g. 18.5. Null if unknown. */
  profitMarginPct: number | null;
  /** Current ratio (CA / CL). */
  currentRatio: number | null;
  /** Debt-to-equity. */
  debtToEquity: number | null;
  /** Waste / leakage ratio (waste SAR / revenue SAR), 0..1. */
  wasteRatio: number | null;
  /** Count of unresolved high-risk anomalies. */
  anomalyCount: number;
}

export interface HealthScoreComponent {
  name: string;
  weight: number; // 0..1
  score: number;  // 0..100
  detail: string;
  status: "good" | "warn" | "bad" | "unknown";
}

export interface HealthScore {
  score: number; // 0..100 weighted
  band: "critical" | "weak" | "fair" | "healthy" | "strong";
  components: HealthScoreComponent[];
  drivers: string[]; // top 3 things to fix
}

function scoreProfitability(pct: number | null): HealthScoreComponent {
  if (pct === null) return { name: "Profitability", weight: 0.35, score: 50, detail: "No profitability data", status: "unknown" };
  // 0% → 0, 10% → 60, 20% → 90, 30%+ → 100
  const s = Math.max(0, Math.min(100, pct * 4));
  const status: HealthScoreComponent["status"] = pct < 5 ? "bad" : pct < 12 ? "warn" : "good";
  return { name: "Profitability", weight: 0.35, score: s, detail: `Net margin ${pct.toFixed(1)}%`, status };
}

function scoreLiquidity(cur: number | null): HealthScoreComponent {
  if (cur === null) return { name: "Liquidity", weight: 0.25, score: 50, detail: "No liquidity data", status: "unknown" };
  // <1 critical, 1–1.5 fair, 1.5–3 good, >3 healthy
  let s = 0;
  if (cur < 1) s = cur * 40;
  else if (cur < 1.5) s = 40 + (cur - 1) * 60;
  else if (cur < 3) s = 70 + (cur - 1.5) * 20;
  else s = 100 - Math.min(20, (cur - 3) * 5);
  const status: HealthScoreComponent["status"] = cur < 1 ? "bad" : cur < 1.3 ? "warn" : "good";
  return { name: "Liquidity", weight: 0.25, score: Math.max(0, Math.min(100, s)), detail: `Current ratio ${cur.toFixed(2)}`, status };
}

function scoreLeverage(de: number | null): HealthScoreComponent {
  if (de === null) return { name: "Leverage", weight: 0.15, score: 50, detail: "No leverage data", status: "unknown" };
  // <0.5 100, 0.5–1 80, 1–2 60, 2–3 30, >3 0
  let s = 100;
  if (de >= 0.5 && de < 1) s = 80;
  else if (de >= 1 && de < 2) s = 60;
  else if (de >= 2 && de < 3) s = 30;
  else if (de >= 3) s = 0;
  const status: HealthScoreComponent["status"] = de > 2 ? "bad" : de > 1 ? "warn" : "good";
  return { name: "Leverage", weight: 0.15, score: s, detail: `Debt/Equity ${de.toFixed(2)}`, status };
}

function scoreOperationalRisk(waste: number | null, anomalies: number): HealthScoreComponent {
  const wasteScore = waste === null ? 70 : Math.max(0, 100 - waste * 100 * 5); // 5% waste → 75, 10% → 50, 20% → 0
  const anomalyScore = Math.max(0, 100 - anomalies * 20);
  const s = (wasteScore + anomalyScore) / 2;
  const status: HealthScoreComponent["status"] = s < 40 ? "bad" : s < 70 ? "warn" : "good";
  const detail = `Waste ${waste === null ? "n/a" : `${(waste * 100).toFixed(1)}%`} · ${anomalies} anomalies`;
  return { name: "Operational Risk", weight: 0.25, score: s, detail, status };
}

export function computeFinancialHealthScore(input: HealthScoreInput): HealthScore {
  const components = [
    scoreProfitability(input.profitMarginPct),
    scoreLiquidity(input.currentRatio),
    scoreLeverage(input.debtToEquity),
    scoreOperationalRisk(input.wasteRatio, input.anomalyCount),
  ];
  const score = Math.round(components.reduce((s, c) => s + c.score * c.weight, 0));
  const band: HealthScore["band"] =
    score >= 85 ? "strong" :
    score >= 70 ? "healthy" :
    score >= 55 ? "fair" :
    score >= 40 ? "weak" : "critical";
  const drivers = components
    .filter((c) => c.status === "bad" || c.status === "warn")
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map((c) => `${c.name}: ${c.detail}`);
  return { score, band, components, drivers };
}
