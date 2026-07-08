import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plane, Shield, Zap } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { STRATEGY_META, type StrategyMode } from "@/lib/strategy-mode";

const MODES: StrategyMode[] = ["conservative", "aggressive", "autopilot"];
const ICONS = { conservative: Shield, aggressive: Zap, autopilot: Plane } as const;

export function StrategyToggle({ value }: { value: StrategyMode }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const { user } = useAuth();
  const qc = useQueryClient();

  const mut = useMutation({
    mutationFn: async (mode: StrategyMode) => {
      if (!user) throw new Error("not-auth");
      const { error } = await supabase.from("profiles").update({ strategy_mode: mode }).eq("id", user.id);
      if (error) throw error;
    },
    onSuccess: (_d, mode) => {
      toast.success(ar ? `الوضع: ${STRATEGY_META[mode].ar}` : `Mode: ${STRATEGY_META[mode].en}`);
      qc.invalidateQueries({ queryKey: ["profile-strategy"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-card p-1">
      {MODES.map((m) => {
        const Icon = ICONS[m];
        const active = value === m;
        return (
          <button
            key={m}
            onClick={() => mut.mutate(m)}
            disabled={mut.isPending}
            title={ar ? STRATEGY_META[m].hint_ar : STRATEGY_META[m].hint_en}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
              active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {ar ? STRATEGY_META[m].ar : STRATEGY_META[m].en}
          </button>
        );
      })}
    </div>
  );
}
