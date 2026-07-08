import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export type Role = "admin" | "user" | "ceo" | "finance" | "operations" | "branch_manager";
export type Persona = "ceo" | "finance" | "operations" | "branch_manager";

export const ROLE_TO_PERSONA: Record<Role, Persona> = {
  admin: "ceo",
  user: "operations",
  ceo: "ceo",
  finance: "finance",
  operations: "operations",
  branch_manager: "branch_manager",
};

interface PersonaCtx {
  roles: Role[];
  effectivePersona: Persona;
  setPersonaOverride: (p: Persona | null) => void;
  canSwitch: boolean;
  loading: boolean;
}

const Ctx = createContext<PersonaCtx | null>(null);

export function PersonaProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [override, setOverride] = useState<Persona | null>(null);

  const { data: roles = [], isLoading } = useQuery({
    queryKey: ["roles", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Role[]> => {
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user!.id);
      if (error) throw error;
      return (data ?? []).map((r) => r.role as Role);
    },
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = localStorage.getItem("persona_override") as Persona | null;
    if (stored && ["ceo", "finance", "operations", "branch_manager"].includes(stored)) {
      setOverride(stored);
    }
  }, []);

  const canSwitch = roles.includes("admin") || roles.includes("ceo");
  const defaultPersona: Persona =
    roles.length === 0 ? "ceo" : ROLE_TO_PERSONA[roles[0]];
  const effectivePersona = canSwitch && override ? override : defaultPersona;

  const setPersonaOverride = (p: Persona | null) => {
    setOverride(p);
    if (typeof window !== "undefined") {
      if (p) localStorage.setItem("persona_override", p);
      else localStorage.removeItem("persona_override");
    }
  };

  return (
    <Ctx.Provider value={{ roles, effectivePersona, setPersonaOverride, canSwitch, loading: isLoading }}>
      {children}
    </Ctx.Provider>
  );
}

export function usePersona() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("usePersona must be used inside PersonaProvider");
  return ctx;
}
