/**
 * Phase VII · Phase 5 — Cash Impact Awareness.
 *
 * Translates a monthly leakage signal into a short-term (7d) and mid-term (30d)
 * cash impact so recommendations align with real liquidity pressure, not just
 * P&L profitability.
 *
 * Inputs:
 *   - monthlyLossLowSar / monthlyLossHighSar — leakage range (SAR/mo)
 *
 * Outputs (SAR):
 *   - shortTerm: 7-day projected impact (low + high)
 *   - midTerm:   30-day projected impact (low + high)
 */

export interface CashImpactInput {
  monthlyLossLowSar: number;
  monthlyLossHighSar: number;
}

export interface CashImpactRange { lowSar: number; highSar: number }

export interface CashImpactResult {
  shortTerm: CashImpactRange; // 7d
  midTerm: CashImpactRange;   // 30d
  hasImpact: boolean;
}

export function deriveCashImpact(input: CashImpactInput): CashImpactResult {
  const low = Math.max(0, input.monthlyLossLowSar);
  const high = Math.max(low, input.monthlyLossHighSar);
  const daily = (n: number) => n / 30;
  const short: CashImpactRange = {
    lowSar: Math.round(daily(low) * 7),
    highSar: Math.round(daily(high) * 7),
  };
  const mid: CashImpactRange = {
    lowSar: Math.round(low),
    highSar: Math.round(high),
  };
  return { shortTerm: short, midTerm: mid, hasImpact: high > 0 };
}

export function formatRangeSar(r: CashImpactRange, ar: boolean): string {
  const k = (n: number) => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
    return `${Math.round(n)}`;
  };
  return ar ? `${k(r.lowSar)}–${k(r.highSar)} ر.س` : `${k(r.lowSar)}–${k(r.highSar)} SAR`;
}
