import { useQuery } from "@tanstack/react-query";
import { Calendar, Building2, UserCog } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { useDashFilters, type DateRangePreset } from "@/lib/dashboard-context";
import { usePersona, type Persona } from "@/lib/persona";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";

const RANGES: { value: DateRangePreset; ar: string; en: string }[] = [
  { value: "7d", ar: "٧ أيام", en: "7d" },
  { value: "30d", ar: "٣٠ يوم", en: "30d" },
  { value: "90d", ar: "٩٠ يوم", en: "90d" },
  { value: "all", ar: "الكل", en: "All" },
];

const PERSONAS: { value: Persona; ar: string; en: string }[] = [
  { value: "ceo", ar: "الرئيس التنفيذي", en: "CEO" },
  { value: "finance", ar: "المالية", en: "Finance" },
  { value: "operations", ar: "العمليات", en: "Operations" },
  { value: "branch_manager", ar: "مدير الفرع", en: "Branch Manager" },
];

export function DashboardFilterBar() {
  const { locale } = useI18n();
  const { user } = useAuth();
  const { range, setRange, branchId, setBranchId, activeSessionId, sessionEpoch } = useDashFilters();
  const { effectivePersona, setPersonaOverride, canSwitch } = usePersona();
  const ar = locale === "ar";

  const { data: datasets = [] } = useQuery({
    queryKey: ["datasets-options", user?.id, activeSessionId, sessionEpoch],
    enabled: !!user,
    gcTime: 0,
    staleTime: 0,
    queryFn: async () => {
      let q = supabase
        .from("datasets")
        .select("id,name")
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (activeSessionId) q = q.eq("analysis_session_id", activeSessionId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card/60 p-2.5">
      {/* Persona switcher (admin/CEO only) */}
      {canSwitch && (
        <div className="flex items-center gap-1.5">
          <UserCog className="h-4 w-4 text-muted-foreground ms-1" />
          <Select value={effectivePersona} onValueChange={(v) => setPersonaOverride(v as Persona)}>
            <SelectTrigger className="h-9 w-[160px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {PERSONAS.map((p) => (
                <SelectItem key={p.value} value={p.value}>{ar ? p.ar : p.en}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Org/branch selector */}
      <div className="flex items-center gap-1.5">
        <Building2 className="h-4 w-4 text-muted-foreground ms-1" />
        <Select value={branchId} onValueChange={setBranchId}>
          <SelectTrigger className="h-9 w-[180px]">
            <SelectValue placeholder={ar ? "كل الفروع" : "All branches"} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{ar ? "كل الفروع / الملفات" : "All branches / files"}</SelectItem>
            {datasets.map((d) => (
              <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Date range presets */}
      <div className="flex items-center gap-1 ms-auto rounded-md border border-border bg-background p-0.5">
        <Calendar className="h-4 w-4 text-muted-foreground mx-1.5" />
        {RANGES.map((r) => (
          <Button
            key={r.value}
            size="sm"
            variant={range === r.value ? "default" : "ghost"}
            className="h-7 px-2.5 text-xs"
            onClick={() => setRange(r.value)}
          >
            {ar ? r.ar : r.en}
          </Button>
        ))}
      </div>
    </div>
  );
}
