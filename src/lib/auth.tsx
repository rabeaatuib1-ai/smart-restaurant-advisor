import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { getFreshSession, installAuthFetchInterceptor } from "@/lib/auth-session";

interface AuthCtx {
  user: User | null;
  session: Session | null;
  loading: boolean;
}

const Ctx = createContext<AuthCtx>({ user: null, session: null, loading: true });

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    installAuthFetchInterceptor(queryClient);

    const setReadySession = (nextSession: Session | null) => {
      if (!mounted) return;
      setSession(nextSession);
      setLoading(false);
    };

    void getFreshSession().then(setReadySession).catch(() => setReadySession(null));

    supabase.auth.startAutoRefresh?.();

    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "INITIAL_SESSION") return;
      setReadySession(s);
    });

    const refreshOnFocus = () => {
      if (document.visibilityState === "visible") {
        void getFreshSession().then((nextSession) => {
          if (nextSession) setReadySession(nextSession);
        });
      }
    };
    document.addEventListener("visibilitychange", refreshOnFocus);

    return () => {
      mounted = false;
      document.removeEventListener("visibilitychange", refreshOnFocus);
      sub.subscription.unsubscribe();
    };
  }, [queryClient]);

  return <Ctx.Provider value={{ user: session?.user ?? null, session, loading }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
