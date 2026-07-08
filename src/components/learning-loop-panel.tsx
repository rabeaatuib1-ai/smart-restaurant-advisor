/**
 * Wave 13 — Closed-Loop Learning visibility.
 *
 * Shows the user how the system's predictions perform over time:
 *   - Predicted vs Actual SAR (last 30d)
 *   - Accuracy trend (weekly average)
 *   - Per-decision-type accuracy
 *
 * Pulls `accuracy_pct`, `projected_savings_sar`, `actual_savings_sar`
 * from the `decisions` table.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LineChart, Line, Legend,
} from "recharts";
import { Brain } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";

interface DecisionAccuracyRow {
  id: string;
  type: string | null;
  projected_savings_sar: number | null;
  actual_savings_sar: number | null;
  accuracy_pct: number | null;
  impact_measured_at: string | null;
  created_at: string;
}

export function LearningLoopPanel() {
  const { locale } = useI18n();
  const { user } = useAuth();
  const ar = locale === "ar";

  const { data: rows = [] } = useQuery({
    queryKey: ["learning-loop", user?.id ?? null],
    enabled: !!user?.id,
    queryFn: async (): Promise<DecisionAccuracyRow[]> => {
      const since = new Date(Date.now() - 90 * 86400_000).toISOString();
      const { data, error } = await supabase
        .from("decisions")
        .select("id,type,projected_savings_sar,actual_savings_sar,accuracy_pct,impact_measured_at,created_at")
        .eq("user_id", user!.id)
        .not("actual_savings_sar", "is", null)
        .gte("created_at", since)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as DecisionAccuracyRow[];
    },
  });

  const overall = useMemo(() => {
    if (rows.length === 0) return null;
    const acc = rows.filter((r) => r.accuracy_pct != null).map((r) => r.accuracy_pct as number);
    const avg = acc.length ? Math.round(acc.reduce((a, b) => a + b, 0) / acc.length) : null;
    const totalPredicted = rows.reduce((a, r) => a + Number(r.projected_savings_sar ?? 0), 0);
    const totalActual = rows.reduce((a, r) => a + Number(r.actual_savings_sar ?? 0), 0);
    return { avg, totalPredicted, totalActual, count: rows.length };
  }, [rows]);

  const barData = useMemo(
    () => rows.slice(-14).map((r) => ({
      name: new Date(r.created_at).toLocaleDateString(ar ? "ar-SA" : "en-US", { month: "short", day: "numeric" }),
      predicted: Math.round(Number(r.projected_savings_sar ?? 0)),
      actual: Math.round(Number(r.actual_savings_sar ?? 0)),
    })),
    [rows, ar],
  );

  const trendData = useMemo(() => {
    const byWeek = new Map<string, number[]>();
    for (const r of rows) {
      if (r.accuracy_pct == null) continue;
      const d = new Date(r.created_at);
      const wk = `${d.getUTCFullYear()}-W${Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + new Date(Date.UTC(d.getUTCFullYear(), 0, 1)).getUTCDay() + 1) / 7)}`;
      if (!byWeek.has(wk)) byWeek.set(wk, []);
      byWeek.get(wk)!.push(r.accuracy_pct);
    }
    return Array.from(byWeek.entries()).map(([wk, arr]) => ({
      week: wk,
      accuracy: Math.round(arr.reduce((a, b) => a + b, 0) / arr.length),
    }));
  }, [rows]);

  return (
    <Card className="border-2">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Brain className="h-5 w-5" />
          {ar ? "حلقة التعلم المغلقة" : "Closed-Loop Learning"}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {overall ? (
          <div className="grid grid-cols-3 gap-3 text-xs">
            <KV label={ar ? "متوسط الدقة" : "Avg accuracy"}
              value={overall.avg == null ? "—" : `${overall.avg}%`} />
            <KV label={ar ? "متوقع" : "Predicted"}
              value={`${Math.round(overall.totalPredicted).toLocaleString()} ${ar ? "ر.س" : "SAR"}`} />
            <KV label={ar ? "فعلي" : "Actual"}
              value={`${Math.round(overall.totalActual).toLocaleString()} ${ar ? "ر.س" : "SAR"}`} />
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {ar
              ? "لا توجد بيانات تعلم بعد. سجّل النتائج الفعلية للقرارات لبناء الحلقة."
              : "No learning data yet. Record actual outcomes on decisions to build the loop."}
          </p>
        )}

        {barData.length > 0 && (
          <div className="h-48">
            <ResponsiveContainer>
              <BarChart data={barData}>
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="predicted" fill="hsl(var(--muted-foreground))" name={ar ? "متوقع" : "Predicted"} />
                <Bar dataKey="actual" fill="hsl(var(--primary))" name={ar ? "فعلي" : "Actual"} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {trendData.length > 1 && (
          <div className="h-32">
            <ResponsiveContainer>
              <LineChart data={trendData}>
                <XAxis dataKey="week" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} domain={[0, 200]} />
                <Tooltip />
                <Line type="monotone" dataKey="accuracy" stroke="hsl(var(--primary))" name={ar ? "الدقة %" : "Accuracy %"} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function KV({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border bg-muted/30 p-2">
      <div className="text-[10px] uppercase text-muted-foreground">{label}</div>
      <div className="text-base font-bold tabular-nums">{value}</div>
    </div>
  );
}
