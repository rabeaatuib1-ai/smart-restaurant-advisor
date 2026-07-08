import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

/**
 * Realtime cashflow / risk alert subscription.
 * Mounted inside useEffect to avoid the channel-leak / billing pitfall.
 */
export function useRealtimeAlerts() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { locale } = useI18n();
  const ar = locale === "ar";

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`alerts:${user.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "alerts", filter: `user_id=eq.${user.id}` },
        (payload) => {
          const row = payload.new as { title?: string; severity?: string; message?: string };
          const isCritical = row.severity === "critical";
          const fn = isCritical ? toast.error : toast.message;
          fn(row.title ?? (ar ? "تنبيه جديد" : "New alert"), {
            description: row.message ?? "",
          });
          qc.invalidateQueries({ queryKey: ["alerts"] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, qc, ar]);
}
