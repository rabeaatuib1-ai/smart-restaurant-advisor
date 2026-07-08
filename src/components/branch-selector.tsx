import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Plus, Check } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";

interface Branch { id: string; name: string }
interface Profile { active_branch_id: string | null }

export function BranchSelector() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const ar = locale === "ar";
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);

  const { data: branches = [] } = useQuery({
    queryKey: ["branches", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Branch[]> => {
      const { data, error } = await supabase.from("branches").select("id,name").order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as Branch[];
    },
  });

  const { data: profile } = useQuery({
    queryKey: ["profile-branch", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Profile> => {
      const { data } = await supabase.from("profiles").select("active_branch_id").eq("id", user!.id).maybeSingle();
      return (data ?? { active_branch_id: null }) as Profile;
    },
  });

  const activeId = profile?.active_branch_id ?? null;
  const activeName = branches.find((b) => b.id === activeId)?.name
    ?? (ar ? "جميع الفروع" : "All branches");

  const setActive = useMutation({
    mutationFn: async (id: string | null) => {
      const { error } = await supabase.from("profiles").update({ active_branch_id: id }).eq("id", user!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["profile-branch"] });
      toast.success(ar ? "تم تبديل الفرع" : "Branch switched");
    },
  });

  const addBranch = useMutation({
    mutationFn: async (name: string) => {
      const { error } = await supabase.from("branches").insert({ user_id: user!.id, name });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["branches"] });
      setAdding(false);
      toast.success(ar ? "تمت إضافة الفرع" : "Branch added");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm">
          <Building2 className="h-4 w-4" />
          <span className="max-w-[140px] truncate">{activeName}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
          {ar ? "عزل البيانات حسب الفرع" : "Branch data isolation"}
        </DropdownMenuLabel>
        <DropdownMenuItem onClick={() => setActive.mutate(null)}>
          {activeId === null && <Check className="h-4 w-4" />}
          <span className={activeId === null ? "" : "ms-6"}>{ar ? "جميع الفروع" : "All branches"}</span>
        </DropdownMenuItem>
        {branches.map((b) => (
          <DropdownMenuItem key={b.id} onClick={() => setActive.mutate(b.id)}>
            {activeId === b.id && <Check className="h-4 w-4" />}
            <span className={activeId === b.id ? "" : "ms-6"}>{b.name}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {adding ? (
          <form
            className="p-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              const name = String(fd.get("name") ?? "").trim();
              if (name) addBranch.mutate(name);
            }}
          >
            <input
              name="name"
              autoFocus
              placeholder={ar ? "اسم الفرع" : "Branch name"}
              className="flex-1 rounded-md border border-border bg-background px-2 py-1 text-xs"
            />
            <Button size="sm" type="submit" disabled={addBranch.isPending}>{ar ? "إضافة" : "Add"}</Button>
          </form>
        ) : (
          <DropdownMenuItem onSelect={(e) => { e.preventDefault(); setAdding(true); }}>
            <Plus className="h-4 w-4" />
            <span>{ar ? "إضافة فرع جديد" : "Add new branch"}</span>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
