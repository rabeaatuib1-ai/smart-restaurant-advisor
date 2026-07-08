import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FlaskConical, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { listScenarios, saveScenario, deleteScenario } from "@/lib/scenarios.functions";

interface ScenarioRow {
  id: string;
  name: string;
  params: { targetPerWeek?: number; adminCostPerInvoice?: number };
  projected: { monthlySavingsSAR?: number; cogsImpactPct?: number };
  created_at: string;
}

export function ScenarioLab({
  sessionId,
  current,
}: {
  sessionId: string | null;
  current: { targetPerWeek: number; adminCostPerInvoice: number; monthlySavingsSAR: number; cogsImpactPct: number };
}) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const qc = useQueryClient();
  const list = useServerFn(listScenarios);
  const save = useServerFn(saveScenario);
  const del = useServerFn(deleteScenario);
  const [name, setName] = useState("");

  const { data: scenarios = [] } = useQuery({
    queryKey: ["scenarios"],
    queryFn: async (): Promise<ScenarioRow[]> => (await list()) as unknown as ScenarioRow[],
  });

  const saveMut = useMutation({
    mutationFn: async () => save({
      data: {
        name: name || (ar ? `خطة ${scenarios.length + 1}` : `Plan ${String.fromCharCode(65 + scenarios.length)}`),
        baselineSessionId: sessionId,
        params: { targetPerWeek: current.targetPerWeek, adminCostPerInvoice: current.adminCostPerInvoice },
        projected: { monthlySavingsSAR: current.monthlySavingsSAR, cogsImpactPct: current.cogsImpactPct },
      },
    }),
    onSuccess: () => {
      toast.success(ar ? "تم حفظ السيناريو" : "Scenario saved");
      setName("");
      qc.invalidateQueries({ queryKey: ["scenarios"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const delMut = useMutation({
    mutationFn: async (id: string) => del({ data: { id } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["scenarios"] }); },
  });

  return (
    <section className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
      <header className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <h3 className="font-display text-base font-semibold inline-flex items-center gap-2">
          <FlaskConical className="h-4 w-4 text-primary" />
          {ar ? "مختبر السيناريوهات (خطة أ مقابل خطة ب)" : "Scenario Lab (Plan A vs Plan B)"}
        </h3>
        <div className="flex items-center gap-1.5">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={ar ? "اسم السيناريو" : "Scenario name"}
            className="rounded-md border border-border bg-background px-2 py-1 text-xs w-40"
          />
          <button
            onClick={() => saveMut.mutate()}
            disabled={saveMut.isPending}
            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            {ar ? "احفظ الحالة الحالية" : "Save current"}
          </button>
        </div>
      </header>

      {scenarios.length === 0 ? (
        <p className="text-xs text-muted-foreground py-4 text-center">
          {ar ? "لا توجد سيناريوهات بعد — اضبط المحاكي ثم احفظ كخطة" : "No scenarios yet — tweak the simulator and save as a plan"}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-secondary/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-start font-semibold uppercase tracking-wider text-[10px]">{ar ? "الاسم" : "Name"}</th>
                <th className="px-3 py-2 text-end font-semibold uppercase tracking-wider text-[10px]">{ar ? "تردد/أس" : "Freq/wk"}</th>
                <th className="px-3 py-2 text-end font-semibold uppercase tracking-wider text-[10px]">{ar ? "تكلفة/فاتورة" : "Admin/inv"}</th>
                <th className="px-3 py-2 text-end font-semibold uppercase tracking-wider text-[10px]">{ar ? "وفر/شهر" : "Savings/mo"}</th>
                <th className="px-3 py-2 text-end font-semibold uppercase tracking-wider text-[10px]">COGS Δ</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {scenarios.map((s) => (
                <tr key={s.id} className="border-t border-border/40 hover:bg-secondary/20">
                  <td className="px-3 py-2 font-semibold">{s.name}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{s.params?.targetPerWeek ?? "—"}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{s.params?.adminCostPerInvoice ?? "—"}</td>
                  <td className="px-3 py-2 text-end tabular-nums font-semibold text-[oklch(0.45_0.18_155)]">
                    {(s.projected?.monthlySavingsSAR ?? 0).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 text-end tabular-nums">{(s.projected?.cogsImpactPct ?? 0).toFixed(2)}%</td>
                  <td className="px-3 py-2 text-end">
                    <button onClick={() => delMut.mutate(s.id)} className="text-muted-foreground hover:text-destructive">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
