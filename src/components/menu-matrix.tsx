import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, ZAxis,
  CartesianGrid, Tooltip, ReferenceLine, Cell,
} from "recharts";
import { Sparkles, TrendingUp, HelpCircle, AlertTriangle, Utensils } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { useDashFilters } from "@/lib/dashboard-context";
import { classifyMenuItems, type MenuQuadrant, type MenuItemStat } from "@/lib/intelligence";
import type { DatasetRecord } from "@/lib/dataset-aggregator";

const QUAD_META: Record<MenuQuadrant, {
  en: string; ar: string;
  color: string;            // chart color (oklch via inline)
  badge: string;            // tailwind classes
  icon: React.ComponentType<{ className?: string }>;
  hintEn: string; hintAr: string;
}> = {
  star:       { en: "Stars",       ar: "نجوم",       color: "oklch(0.6 0.18 155)", badge: "bg-[oklch(0.6_0.18_155)]/15 text-[oklch(0.4_0.14_155)] border-[oklch(0.6_0.18_155)]/30", icon: Sparkles,      hintEn: "Promote & protect",  hintAr: "روّج واحمِ" },
  plow_horse: { en: "Plow-horses", ar: "أحصنة جر",   color: "oklch(0.65 0.15 75)", badge: "bg-warning/15 text-[oklch(0.45_0.14_70)] border-warning/30",                                  icon: TrendingUp,    hintEn: "Reprice or re-cost", hintAr: "أعد التسعير" },
  puzzle:     { en: "Puzzles",     ar: "ألغاز",      color: "oklch(0.6 0.15 250)", badge: "bg-primary/10 text-primary border-primary/20",                                                icon: HelpCircle,    hintEn: "Push visibility",    hintAr: "زِد الظهور" },
  dog:        { en: "Dogs",        ar: "كلاب",       color: "oklch(0.55 0.18 25)", badge: "bg-destructive/10 text-destructive border-destructive/20",                                    icon: AlertTriangle, hintEn: "Cut or redesign",    hintAr: "احذف أو أعد التصميم" },
};

export function MenuMatrix() {
  const { locale } = useI18n();
  const { user } = useAuth();
  const { activeSessionId, sessionEpoch } = useDashFilters();

  const { data: datasets = [] } = useQuery({
    queryKey: ["datasets-full", user?.id, activeSessionId, sessionEpoch],
    enabled: !!user,
    gcTime: 0,
    staleTime: 0,
    queryFn: async (): Promise<DatasetRecord[]> => {
      let q = supabase
        .from("datasets")
        .select("id,name,created_at,summary,parsed_data,source_priority,source_system")
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (activeSessionId) q = q.eq("analysis_session_id", activeSessionId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as DatasetRecord[];
    },
  });

  const matrix = useMemo(() => classifyMenuItems(datasets), [datasets]);

  if (matrix.items.length === 0) return null;

  const title = locale === "ar" ? "مصفوفة ربحية القائمة" : "Menu Profitability Matrix";

  // Hard block: menu engineering (Stars/Dogs/Puzzles/Plow-horses) is meaningless
  // without per-item cost. Show a locked notice instead of a misleading
  // revenue-only classification.
  if (!matrix.hasMarginSignal) {
    return (
      <section className="rounded-xl border border-dashed border-border/70 bg-card/60 p-5">
        <header className="flex items-center gap-2 mb-2">
          <Utensils className="h-4 w-4 text-muted-foreground" />
          <h2 className="font-display text-lg font-semibold tracking-tight">{title}</h2>
          <span className="ms-2 inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[oklch(0.45_0.14_70)]">
            {locale === "ar" ? "مقفل" : "Locked"}
          </span>
        </header>
        <p className="text-sm text-muted-foreground">
          {locale === "ar"
            ? "تصنيف القائمة (نجوم / كلاب / ألغاز) مقفل — يتطلب تكلفة لكل صنف أو وصفات. ارفع ملف التكاليف أو وصفات الأصناف لتفعيل تحليل ربحية القائمة."
            : "Menu engineering (Stars / Dogs / Puzzles) is hidden — it requires per-item cost or recipe data. Upload item cost or recipe data to unlock menu-level profitability."}
        </p>
      </section>
    );
  }

  const subtitle = locale === "ar" ? "مصنّفة حسب الحجم × الهامش" : "Classified by volume × contribution margin";

  // Top 5 per quadrant for the table view.
  const grouped: Record<MenuQuadrant, MenuItemStat[]> = {
    star: [], plow_horse: [], puzzle: [], dog: [],
  };
  for (const it of matrix.items) grouped[it.quadrant].push(it);

  return (
    <section className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
      <header className="flex items-center justify-between flex-wrap gap-2 mb-4">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight inline-flex items-center gap-2">
            <Utensils className="h-4 w-4 text-primary" /> {title}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(QUAD_META) as MenuQuadrant[]).map((q) => {
            const m = QUAD_META[q];
            const Icon = m.icon;
            return (
              <span key={q} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${m.badge}`}>
                <Icon className="h-3 w-3" /> {locale === "ar" ? m.ar : m.en} · {matrix.counts[q]}
              </span>
            );
          })}
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <div className="h-72 rounded-lg border border-border/50 bg-secondary/20 p-2">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 10, right: 18, bottom: 28, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.4} />
              <XAxis
                type="number" dataKey="quantity" name={locale === "ar" ? "الكمية" : "Volume"}
                stroke="hsl(var(--muted-foreground))" fontSize={11}
                label={{ value: locale === "ar" ? "الحجم →" : "Volume →", position: "insideBottom", offset: -10, fill: "hsl(var(--muted-foreground))", fontSize: 11 }}
              />
              <YAxis
                type="number" dataKey="margin" name={locale === "ar" ? "الهامش" : "Margin"}
                stroke="hsl(var(--muted-foreground))" fontSize={11}
                label={{ value: locale === "ar" ? "الهامش ↑" : "Margin ↑", angle: -90, position: "insideLeft", fill: "hsl(var(--muted-foreground))", fontSize: 11 }}
              />
              <ZAxis type="number" dataKey="revenue" range={[40, 320]} />
              <ReferenceLine x={matrix.medianQty} stroke="hsl(var(--border))" strokeDasharray="4 4" />
              <ReferenceLine y={matrix.medianMargin} stroke="hsl(var(--border))" strokeDasharray="4 4" />
              <Tooltip
                cursor={{ strokeDasharray: "3 3" }}
                contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }}
                formatter={(value: number, name: string) => {
                  if (name === "revenue") return [value.toLocaleString(), locale === "ar" ? "الإيراد" : "Revenue"];
                  if (name === "margin") return [value.toLocaleString(), locale === "ar" ? "الهامش" : "Margin"];
                  if (name === "quantity") return [value.toLocaleString(), locale === "ar" ? "الكمية" : "Quantity"];
                  return [value, name];
                }}
                labelFormatter={(_l, payload) => (payload?.[0]?.payload as MenuItemStat | undefined)?.item ?? ""}
              />
              <Scatter data={matrix.items}>
                {matrix.items.map((it) => (
                  <Cell key={it.item} fill={QUAD_META[it.quadrant].color} />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </div>

        <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
          {(Object.keys(QUAD_META) as MenuQuadrant[]).map((q) => {
            const list = grouped[q].slice(0, 4);
            if (list.length === 0) return null;
            const m = QUAD_META[q];
            const Icon = m.icon;
            return (
              <div key={q}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${m.badge}`}>
                    <Icon className="h-3 w-3" /> {locale === "ar" ? m.ar : m.en}
                  </span>
                  <span className="text-[10px] text-muted-foreground">{locale === "ar" ? m.hintAr : m.hintEn}</span>
                </div>
                <ul className="text-xs divide-y divide-border/60 rounded-md border border-border/50 bg-secondary/20">
                  {list.map((it) => (
                    <li key={it.item} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                      <span className="truncate font-medium">{it.item}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {it.quantity.toLocaleString()} · {it.marginPct != null ? `${it.marginPct.toFixed(0)}%` : it.revenue.toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
