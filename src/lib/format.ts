/** Lightweight currency / unit formatters used across decision UI. */
export function fmtSAR(n: number): string {
  return `${Math.round(n).toLocaleString()} SAR`;
}

export function fmtAnnual(monthly: number, locale: "ar" | "en" = "en"): string {
  const yearly = Math.round(monthly * 12);
  return locale === "ar"
    ? `≈ ${yearly.toLocaleString()} ريال/سنة`
    : `≈ ${yearly.toLocaleString()} SAR/year`;
}

export function fmtPct(n: number, dp = 0): string {
  return `${n.toFixed(dp)}%`;
}
