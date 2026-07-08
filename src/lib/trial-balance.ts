/**
 * Phase VI · Wave 3 — Trial Balance Intelligence (pure).
 *
 * Operates on `financial_facts` rows with kind='trial_balance'. Each fact:
 *   account_code, description, amount_sar (signed: + debit / − credit),
 *   period (month bucket), meta (may carry classification/side).
 *
 * Produces:
 *   - balanceCheck: sum of debits vs credits per period.
 *   - accountAnomalies: z-score per account across periods; flags spikes.
 *   - unbalancedAccounts: accounts whose net diverges from prior periods.
 */

export interface TrialBalanceFact {
  account_code: string | null;
  description: string | null;
  amount_sar: number;
  period: string; // ISO date (month bucket)
  meta?: Record<string, unknown> | null;
}

export interface BalanceCheck {
  period: string;
  debits: number;
  credits: number;
  diff: number;
  balanced: boolean;
}

export interface AccountAnomaly {
  account: string;
  description: string | null;
  period: string;
  amount: number;
  mean: number;
  stdev: number;
  zScore: number;
  severity: "low" | "medium" | "high";
  /** Quantified delta in SAR vs historical mean. */
  sarImpact: number;
}

export interface UnbalancedAccount {
  account: string;
  description: string | null;
  netByPeriod: { period: string; net: number }[];
  /** Sign-flip count across periods (instability). */
  flips: number;
  /** Latest net amount in SAR (impact figure). */
  sarImpact: number;
}

export interface TrialBalanceReport {
  hasData: boolean;
  periods: string[];
  accountCount: number;
  balanceChecks: BalanceCheck[];
  unbalancedPeriods: BalanceCheck[];
  accountAnomalies: AccountAnomaly[];
  unbalancedAccounts: UnbalancedAccount[];
  /** Highest-impact issue first; ready to be promoted to decisions. */
  topRisks: AccountAnomaly[];
}

const BALANCE_TOLERANCE_SAR = 1; // sub-riyal rounding only

export function analyzeTrialBalance(facts: TrialBalanceFact[]): TrialBalanceReport {
  if (!facts || facts.length === 0) {
    return {
      hasData: false, periods: [], accountCount: 0,
      balanceChecks: [], unbalancedPeriods: [], accountAnomalies: [],
      unbalancedAccounts: [], topRisks: [],
    };
  }

  // Group by period for balance checks.
  const byPeriod = new Map<string, TrialBalanceFact[]>();
  // Group by account for anomaly detection.
  const byAccount = new Map<string, TrialBalanceFact[]>();

  for (const f of facts) {
    if (!f.period) continue;
    const periodKey = f.period.slice(0, 7); // YYYY-MM
    (byPeriod.get(periodKey) ?? byPeriod.set(periodKey, []).get(periodKey)!).push(f);
    const acc = f.account_code || f.description || "UNKNOWN";
    (byAccount.get(acc) ?? byAccount.set(acc, []).get(acc)!).push(f);
  }

  const balanceChecks: BalanceCheck[] = [];
  for (const [period, rows] of byPeriod) {
    let debits = 0, credits = 0;
    for (const r of rows) {
      if (r.amount_sar >= 0) debits += r.amount_sar;
      else credits += -r.amount_sar;
    }
    const diff = debits - credits;
    balanceChecks.push({
      period, debits, credits, diff,
      balanced: Math.abs(diff) <= BALANCE_TOLERANCE_SAR,
    });
  }
  balanceChecks.sort((a, b) => a.period.localeCompare(b.period));

  // Per-account anomalies: z-score on absolute amount per period.
  const accountAnomalies: AccountAnomaly[] = [];
  const unbalancedAccounts: UnbalancedAccount[] = [];

  for (const [account, rows] of byAccount) {
    // Net by period for this account
    const netMap = new Map<string, number>();
    for (const r of rows) {
      const p = r.period.slice(0, 7);
      netMap.set(p, (netMap.get(p) ?? 0) + r.amount_sar);
    }
    const netByPeriod = Array.from(netMap.entries())
      .map(([period, net]) => ({ period, net }))
      .sort((a, b) => a.period.localeCompare(b.period));

    if (netByPeriod.length === 0) continue;
    const description = rows.find((r) => r.description)?.description ?? null;

    // Sign-flip detector (instability).
    let flips = 0;
    for (let i = 1; i < netByPeriod.length; i++) {
      const a = Math.sign(netByPeriod[i - 1].net);
      const b = Math.sign(netByPeriod[i].net);
      if (a !== 0 && b !== 0 && a !== b) flips++;
    }
    if (flips >= 1 && netByPeriod.length >= 3) {
      unbalancedAccounts.push({
        account, description, netByPeriod, flips,
        sarImpact: Math.abs(netByPeriod[netByPeriod.length - 1].net),
      });
    }

    // Z-score anomalies (need ≥3 periods for meaningful stats).
    if (netByPeriod.length < 3) continue;
    const values = netByPeriod.map((p) => Math.abs(p.net));
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
    const stdev = Math.sqrt(variance);
    if (stdev < 1) continue; // dead account
    for (const p of netByPeriod) {
      const z = (Math.abs(p.net) - mean) / stdev;
      if (Math.abs(z) >= 2) {
        const severity: AccountAnomaly["severity"] =
          Math.abs(z) >= 3.5 ? "high" : Math.abs(z) >= 2.5 ? "medium" : "low";
        accountAnomalies.push({
          account, description,
          period: p.period, amount: p.net,
          mean, stdev, zScore: z, severity,
          sarImpact: Math.abs(p.net - (mean * Math.sign(p.net || 1))),
        });
      }
    }
  }

  accountAnomalies.sort((a, b) => b.sarImpact - a.sarImpact);
  unbalancedAccounts.sort((a, b) => b.sarImpact - a.sarImpact);

  return {
    hasData: true,
    periods: balanceChecks.map((b) => b.period),
    accountCount: byAccount.size,
    balanceChecks,
    unbalancedPeriods: balanceChecks.filter((b) => !b.balanced),
    accountAnomalies,
    unbalancedAccounts,
    topRisks: accountAnomalies.slice(0, 5),
  };
}
