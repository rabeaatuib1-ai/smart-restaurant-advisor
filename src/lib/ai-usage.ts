/**
 * AI token budgeting per user + persona, per month.
 * Server-side increments via `bump_ai_usage` RPC; client read via useAiUsage().
 *
 * Soft limits are NOT hard caps — they surface "approaching budget" UX so the
 * customer can decide before the cost runs away.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { usePersona, type Persona } from "@/lib/persona";

export interface AiUsageRow {
  persona: Persona;
  period_month: string;
  tokens_in: number;
  tokens_out: number;
  call_count: number;
  soft_limit: number;
}

export const DEFAULT_SOFT_LIMITS: Record<Persona, number> = {
  ceo: 150_000,
  finance: 200_000,
  operations: 250_000,
  branch_manager: 100_000,
};

/** Read current-month usage for the active persona. */
export function useAiUsage() {
  const { user } = useAuth();
  const { effectivePersona } = usePersona();

  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const period = monthStart.toISOString().slice(0, 10);

  return useQuery({
    queryKey: ["ai-usage", user?.id, effectivePersona, period],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async (): Promise<AiUsageRow> => {
      const { data, error } = await supabase
        .from("ai_usage")
        .select("persona,period_month,tokens_in,tokens_out,call_count,soft_limit")
        .eq("persona", effectivePersona)
        .eq("period_month", period)
        .maybeSingle();
      if (error) throw error;
      return (data as AiUsageRow | null) ?? {
        persona: effectivePersona,
        period_month: period,
        tokens_in: 0,
        tokens_out: 0,
        call_count: 0,
        soft_limit: DEFAULT_SOFT_LIMITS[effectivePersona],
      };
    },
  });
}

/** Server-side helper: increment usage for the signed-in user. */
export async function bumpAiUsageServer(
  client: {
    rpc: (
      fn: "bump_ai_usage",
      args: { _persona: string; _tokens_in: number; _tokens_out: number },
    ) => Promise<{ error: { message: string } | null }>;
  },
  persona: Persona,
  tokensIn: number,
  tokensOut: number,
): Promise<void> {
  const { error } = await client.rpc("bump_ai_usage", {
    _persona: persona,
    _tokens_in: Math.max(0, Math.round(tokensIn)),
    _tokens_out: Math.max(0, Math.round(tokensOut)),
  });
  if (error) console.warn("[ai-usage] bump failed:", error.message);
}

export function usagePct(row: AiUsageRow): number {
  const total = row.tokens_in + row.tokens_out;
  if (row.soft_limit <= 0) return 0;
  return Math.min(100, Math.round((total / row.soft_limit) * 100));
}
