import { useState, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { listRules, updateRule } from "@/lib/rule-engine.functions";
import type { RuleType } from "@/lib/rule-engine";

const RULE_DESCRIPTIONS: Record<RuleType, { en: string; ar: string }> = {
  outlier_approval:    { en: "Flag purchase invoices above N× average or minimum SAR threshold.", ar: "وضع علامة على فواتير الشراء التي تتجاوز N× المتوسط أو حد SAR الأدنى." },
  vat_mismatch:        { en: "Flag invoices where tax/net deviates from expected VAT by more than the tolerance.", ar: "وضع علامة على الفواتير التي تنحرف فيها نسبة الضريبة/الصافي عن النسبة المتوقعة." },
  discount_inflation:  { en: "Flag datasets where total discounts exceed a share of total purchases.", ar: "تنبيه عندما يتجاوز إجمالي الخصومات نسبة من إجمالي المشتريات." },
};

export function RulesSettings() {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const qc = useQueryClient();
  const list = useServerFn(listRules);
  const save = useServerFn(updateRule);

  const { data: rules = [], isLoading } = useQuery({ queryKey: ["financial-rules"], queryFn: () => list() });
  const [drafts, setDrafts] = useState<Record<string, { enabled: boolean; params: Record<string, number>; severity: "low" | "medium" | "high" | "critical" }>>({});

  useEffect(() => {
    const next: typeof drafts = {};
    for (const r of rules) next[r.id] = { enabled: r.enabled, params: { ...r.params }, severity: r.severity ?? "medium" };
    setDrafts(next);
  }, [rules]);

  const saveMut = useMutation({
    mutationFn: (vars: { id: string; enabled: boolean; params: Record<string, number>; severity: "low" | "medium" | "high" | "critical" }) => save({ data: vars }),
    onSuccess: () => {
      toast.success(ar ? "تم الحفظ" : "Saved");
      qc.invalidateQueries({ queryKey: ["financial-rules"] });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  if (isLoading) return <div className="text-sm text-muted-foreground">{ar ? "تحميل…" : "Loading…"}</div>;

  const SEV_LABEL: Record<string, { en: string; ar: string }> = {
    low: { en: "Low", ar: "منخفضة" },
    medium: { en: "Medium", ar: "متوسطة" },
    high: { en: "High", ar: "عالية" },
    critical: { en: "Critical", ar: "حرجة" },
  };

  return (
    <div className="space-y-4">
      {rules.map((r) => {
        const draft = drafts[r.id] ?? { enabled: r.enabled, params: r.params, severity: r.severity ?? "medium" };
        const setParam = (k: string, v: number) =>
          setDrafts((p) => ({ ...p, [r.id]: { ...draft, params: { ...draft.params, [k]: v } } }));
        const setEnabled = (v: boolean) =>
          setDrafts((p) => ({ ...p, [r.id]: { ...draft, enabled: v } }));
        const setSeverity = (v: "low" | "medium" | "high" | "critical") =>
          setDrafts((p) => ({ ...p, [r.id]: { ...draft, severity: v } }));
        return (
          <section key={r.id} className="rounded-xl border border-border bg-card p-5">
            <header className="flex items-start justify-between gap-3 mb-3">
              <div>
                <h3 className="font-semibold">{r.name}</h3>
                <p className="text-xs text-muted-foreground mt-1">{RULE_DESCRIPTIONS[r.rule_type][ar ? "ar" : "en"]}</p>
              </div>
              <Switch checked={draft.enabled} onCheckedChange={setEnabled} aria-label="Toggle rule" />
            </header>

            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">{ar ? "الخطورة" : "Severity"}</Label>
                <select
                  value={draft.severity}
                  onChange={(e) => setSeverity(e.target.value as "low" | "medium" | "high" | "critical")}
                  className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  {(["low", "medium", "high", "critical"] as const).map((s) => (
                    <option key={s} value={s}>{SEV_LABEL[s][ar ? "ar" : "en"]}</option>
                  ))}
                </select>
              </div>
              {Object.entries(draft.params).map(([k, v]) => (
                <div key={k}>
                  <Label htmlFor={`${r.id}-${k}`} className="text-xs uppercase tracking-wider text-muted-foreground">{k}</Label>
                  <Input
                    id={`${r.id}-${k}`}
                    type="number"
                    step="0.1"
                    value={v}
                    onChange={(e) => setParam(k, Number(e.target.value))}
                    className="mt-1"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end mt-4">
              <Button size="sm" onClick={() => saveMut.mutate({ id: r.id, enabled: draft.enabled, params: draft.params, severity: draft.severity })} disabled={saveMut.isPending}>
                <Save className="h-4 w-4" />{ar ? "حفظ" : "Save"}
              </Button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
