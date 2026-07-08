/**
 * Digital Twin Simulation Engine.
 * Parses /simulate commands and applies deltas to KPIs using metrics.ts.
 */
import { grossMarginPct, foodCostRatioPct, grossProfit } from "./metrics";
import type { PersonaKpis } from "./dataset-aggregator";

export type SimVariable = "price" | "revenue" | "cost" | "quantity" | "waste";
export type SimOp = "increase" | "decrease";

export interface SimCommand {
  variable: SimVariable;
  op: SimOp;
  pct: number;
  raw: string;
}

const VAR_MAP: Record<string, SimVariable> = {
  price: "price", prices: "price", pricing: "price", سعر: "price", أسعار: "price",
  revenue: "revenue", sales: "revenue", إيراد: "revenue", مبيعات: "revenue", "الإيراد": "revenue",
  cost: "cost", cogs: "cost", costs: "cost", تكلفة: "cost", "التكلفة": "cost",
  quantity: "quantity", qty: "quantity", volume: "quantity", units: "quantity", كمية: "quantity",
  waste: "waste", هدر: "waste", "الهدر": "waste",
};

const OP_INC = /(increase|raise|boost|up|grow|\+|ارفع|زد|زيادة|رفع)/i;
const OP_DEC = /(decrease|reduce|cut|lower|down|drop|-|خفّض|خفض|قلل|تخفيض)/i;

export function parseSimCommand(input: string): SimCommand | null {
  if (!input) return null;
  const clean = input.replace(/^\/simulate[:\s]*/i, "").trim();
  if (!clean) return null;

  const pctMatch = clean.match(/(\d+(?:\.\d+)?)\s*%?/);
  const pct = pctMatch ? parseFloat(pctMatch[1]) : NaN;
  if (!Number.isFinite(pct) || pct <= 0 || pct > 200) return null;

  let variable: SimVariable | null = null;
  for (const [kw, v] of Object.entries(VAR_MAP)) {
    if (new RegExp(`\\b${kw}\\b`, "i").test(clean) || clean.includes(kw)) {
      variable = v;
      break;
    }
  }
  if (!variable) return null;

  const op: SimOp = OP_DEC.test(clean) ? "decrease" : OP_INC.test(clean) ? "increase" : "increase";
  return { variable, op, pct, raw: input };
}

export interface SimulatedKpis {
  revenue: number;
  cost: number;
  profit: number;
  grossMarginPct: number;
  foodCostRatioPct: number;
  wasteCost: number;
  quantity: number;
}

export function applySimulation(kpis: PersonaKpis, cmd: SimCommand): SimulatedKpis {
  const factor = cmd.op === "increase" ? 1 + cmd.pct / 100 : 1 - cmd.pct / 100;
  let revenue = kpis.revenue;
  let cost = kpis.cost;
  let quantity = kpis.quantity;
  let wasteCost = kpis.wasteCost;

  switch (cmd.variable) {
    case "price":
      // Price change: revenue scales, cost & quantity unchanged (assume short-run inelastic).
      revenue = revenue * factor;
      break;
    case "revenue":
      revenue = revenue * factor;
      break;
    case "cost":
      cost = cost * factor;
      break;
    case "quantity":
      // Quantity scales both revenue and cost proportionally.
      revenue = revenue * factor;
      cost = cost * factor;
      quantity = quantity * factor;
      break;
    case "waste":
      wasteCost = wasteCost * factor;
      cost = Math.max(0, cost - kpis.wasteCost + wasteCost);
      break;
  }

  const profit = grossProfit(revenue, cost);
  return {
    revenue: round(revenue),
    cost: round(cost),
    profit,
    grossMarginPct: grossMarginPct(revenue, cost),
    foodCostRatioPct: foodCostRatioPct(revenue, cost),
    wasteCost: round(wasteCost),
    quantity: Math.round(quantity),
  };
}

function round(n: number) { return Math.round(n * 100) / 100; }

export function originalSnapshot(kpis: PersonaKpis): SimulatedKpis {
  return {
    revenue: kpis.revenue,
    cost: kpis.cost,
    profit: kpis.profit,
    grossMarginPct: kpis.grossMarginPct,
    foodCostRatioPct: kpis.foodCostRatioPct,
    wasteCost: kpis.wasteCost,
    quantity: kpis.quantity,
  };
}

export function describeCommand(cmd: SimCommand, locale: "ar" | "en"): string {
  const ar = locale === "ar";
  const varName: Record<SimVariable, [string, string]> = {
    price: ["السعر", "Price"],
    revenue: ["الإيراد", "Revenue"],
    cost: ["التكلفة", "Cost"],
    quantity: ["الكمية", "Quantity"],
    waste: ["الهدر", "Waste"],
  };
  const opName = cmd.op === "increase" ? (ar ? "زيادة" : "Increase") : (ar ? "تخفيض" : "Decrease");
  return ar
    ? `${opName} ${varName[cmd.variable][0]} بنسبة ${cmd.pct}%`
    : `${opName} ${varName[cmd.variable][1]} by ${cmd.pct}%`;
}

/**
 * Canonical labels for simulated KPI fields. UI must read these through useI18n.t()
 * to render Arabic/English variants and preserve RTL layout.
 */
export const SIM_LABEL_KEYS = {
  revenue: "sim_revenue",
  cost: "sim_cost",
  profit: "sim_profit",
  grossMarginPct: "sim_margin",
  foodCostRatioPct: "sim_cogs",
} as const;
