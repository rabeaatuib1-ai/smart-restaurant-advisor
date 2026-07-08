import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plug, Plus, Trash2, CheckCircle2, AlertCircle, Loader2, KeyRound, Link2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { listAdapters, getAdapter, type AdapterId } from "@/lib/integrations/sync-engine";
import { recordAudit } from "@/lib/audit";

export const Route = createFileRoute("/_authenticated/settings/integrations")({
  component: IntegrationsSettingsPage,
});

interface ConfigRow {
  id: string;
  provider_type: "predefined" | "custom";
  provider_id: string;
  display_name: string;
  base_url: string | null;
  api_key_encrypted: string | null;
  webhook_secret: string | null;
  webhook_url: string | null;
  is_active: boolean;
  last_sync_at: string | null;
  last_sync_status: string | null;
  settings: Record<string, unknown>;
  created_at: string;
}

function IntegrationsSettingsPage() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const qc = useQueryClient();
  const ar = locale === "ar";

  const adapters = listAdapters();
  const [providerId, setProviderId] = useState<AdapterId>("foodics");
  const [displayName, setDisplayName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [customDocs, setCustomDocs] = useState("");
  const [showForm, setShowForm] = useState(false);

  const selectedAdapter = getAdapter(providerId);
  const isCustom = providerId === "custom";

  const { data: configs = [], isLoading } = useQuery({
    queryKey: ["integration_configs", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<ConfigRow[]> => {
      const { data, error } = await supabase
        .from("integration_configs")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as ConfigRow[];
    },
  });

  const webhookBase =
    typeof window !== "undefined" ? `${window.location.origin}/api/public/webhooks/pos-sync` : "/api/public/webhooks/pos-sync";

  const resetForm = () => {
    setProviderId("foodics");
    setDisplayName("");
    setBaseUrl(""); setApiKey(""); setWebhookSecret(""); setCustomDocs("");
    setShowForm(false);
  };

  const create = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Not signed in");
      const adapter = getAdapter(providerId);
      if (adapter.meta.needsBaseUrl && !baseUrl) throw new Error(ar ? "الرابط الأساسي مطلوب" : "Base URL is required");
      if (adapter.meta.needsApiKey && !apiKey) throw new Error(ar ? "مفتاح API مطلوب" : "API key is required");

      const settings: Record<string, unknown> = isCustom
        ? { docs: customDocs || null, field_map: {} }
        : {};

      // NOTE: api_key_encrypted is stored as-pasted here; production should
      // route through a server fn that wraps it with pgsodium / kms.
      const { data, error } = await supabase
        .from("integration_configs")
        .insert({
          user_id: user.id,
          provider_type: isCustom ? "custom" : "predefined",
          provider_id: providerId,
          display_name: displayName || adapter.meta.label,
          base_url: baseUrl || null,
          api_key_encrypted: apiKey || null,
          webhook_secret: webhookSecret || null,
          webhook_url: webhookBase,
          is_active: true,
          settings: settings as never,

        })
        .select("id")
        .single();
      if (error) throw error;
      await recordAudit({
        action_type: "integration_added",
        entity_type: "integration_config",
        entity_id: (data as { id: string }).id,
        new_value: { provider_id: providerId, provider_type: isCustom ? "custom" : "predefined" },
      });
      return data;
    },
    onSuccess: () => {
      toast.success(ar ? "تم حفظ التكامل" : "Integration saved");
      qc.invalidateQueries({ queryKey: ["integration_configs"] });
      resetForm();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggleActive = useMutation({
    mutationFn: async (row: ConfigRow) => {
      const { error } = await supabase
        .from("integration_configs")
        .update({ is_active: !row.is_active })
        .eq("id", row.id);
      if (error) throw error;
      await recordAudit({
        action_type: row.is_active ? "integration_deactivated" : "integration_activated",
        entity_type: "integration_config",
        entity_id: row.id,
        old_value: { is_active: row.is_active },
        new_value: { is_active: !row.is_active },
      });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["integration_configs"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (row: ConfigRow) => {
      const { error } = await supabase.from("integration_configs").delete().eq("id", row.id);
      if (error) throw error;
      await recordAudit({
        action_type: "integration_removed",
        entity_type: "integration_config",
        entity_id: row.id,
        old_value: { provider_id: row.provider_id },
      });
    },
    onSuccess: () => {
      toast.success(ar ? "تم حذف التكامل" : "Integration removed");
      qc.invalidateQueries({ queryKey: ["integration_configs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const testConnection = useMutation({
    mutationFn: async (row: ConfigRow) => {
      const adapter = getAdapter(row.provider_id);
      const result = await adapter.validateConnection({
        baseUrl: row.base_url ?? undefined,
        apiKey: row.api_key_encrypted ?? undefined,
        webhookSecret: row.webhook_secret ?? undefined,
        settings: row.settings,
      });
      await supabase
        .from("integration_configs")
        .update({ last_sync_at: new Date().toISOString(), last_sync_status: result.ok ? "ok" : `error:${result.message ?? ""}` })
        .eq("id", row.id);
      if (!result.ok) throw new Error(result.message ?? "Validation failed");
      return result;
    },
    onSuccess: (r) => {
      toast.success(ar ? `الاتصال صالح: ${r.message ?? "OK"}` : `Connection valid: ${r.message ?? "OK"}`);
      qc.invalidateQueries({ queryKey: ["integration_configs"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <AppShell>
      <div className="space-y-6 max-w-5xl">
        <header className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h1 className="font-display text-2xl font-semibold flex items-center gap-2">
              <Plug className="h-6 w-6 text-primary" />
              {ar ? "بوابة التكاملات الموحّدة" : "Universal POS Integration Gateway"}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {ar
                ? "اربط أي نظام نقاط بيع أو ERP — يتم تطبيع البيانات تلقائياً قبل دخولها إلى المحرك التحليلي."
                : "Connect any POS / ERP. Every payload is normalized before it reaches the analytics engine."}
            </p>
          </div>
          {!showForm && (
            <Button onClick={() => setShowForm(true)}>
              <Plus className="h-4 w-4" />
              {ar ? "إضافة تكامل" : "Add Integration"}
            </Button>
          )}
        </header>

        {showForm && (
          <section className="rounded-xl border border-border/70 bg-card p-5 shadow-card space-y-4">
            <h2 className="font-semibold flex items-center gap-2">
              <Plus className="h-4 w-4" />
              {ar ? "تكامل جديد" : "New integration"}
            </h2>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>{ar ? "المزوّد" : "Provider"}</Label>
                <select
                  value={providerId}
                  onChange={(e) => setProviderId(e.target.value as AdapterId)}
                  className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                >
                  {adapters.map((a) => (
                    <option key={a.meta.id} value={a.meta.id}>
                      {a.meta.label} {a.meta.id === "custom" ? "" : `· priority ${a.meta.sourcePriority}`}
                    </option>
                  ))}
                </select>
                {selectedAdapter.meta.docsUrl && (
                  <a href={selectedAdapter.meta.docsUrl} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">
                    {ar ? "وثائق المزوّد ↗" : "Provider docs ↗"}
                  </a>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>{ar ? "اسم العرض" : "Display name"}</Label>
                <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={selectedAdapter.meta.label} />
              </div>

              {selectedAdapter.meta.needsBaseUrl && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="flex items-center gap-1.5"><Link2 className="h-3.5 w-3.5" /> {ar ? "الرابط الأساسي" : "Base URL"}</Label>
                  <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://api.vendor.com/v1" />
                </div>
              )}

              {selectedAdapter.meta.needsApiKey && (
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1.5"><KeyRound className="h-3.5 w-3.5" /> {ar ? "مفتاح API" : "API key"}</Label>
                  <Input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="sk_..." />
                </div>
              )}

              {selectedAdapter.meta.needsWebhookSecret && (
                <div className="space-y-1.5">
                  <Label>{ar ? "سرّ الويب هوك" : "Webhook secret"}</Label>
                  <Input type="password" value={webhookSecret} onChange={(e) => setWebhookSecret(e.target.value)} placeholder="whsec_..." />
                </div>
              )}

              {isCustom && (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>{ar ? "وثائق API أو ملاحظات" : "API documentation / notes"}</Label>
                  <Textarea
                    value={customDocs}
                    onChange={(e) => setCustomDocs(e.target.value)}
                    rows={4}
                    placeholder={ar ? "ألصق رابط الوثائق أو وصف نقاط النهاية..." : "Paste your endpoint spec or docs URL..."}
                  />
                </div>
              )}
            </div>

            <div className="rounded-md bg-muted/40 border border-border/60 p-3 text-xs space-y-1">
              <div className="font-semibold text-foreground">{ar ? "رابط الويب هوك" : "Webhook URL"}</div>
              <code className="block break-all text-[11px] text-primary">{webhookBase}</code>
              <p className="text-muted-foreground">
                {ar ? "أضف هذا الرابط في لوحة المزوّد. سيتم التحقق من التوقيع باستخدام السر أعلاه." : "Add this in your provider's dashboard. Requests are HMAC-verified with the secret above."}
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={resetForm}>{ar ? "إلغاء" : "Cancel"}</Button>
              <Button onClick={() => create.mutate()} disabled={create.isPending}>
                {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                {ar ? "حفظ" : "Save integration"}
              </Button>
            </div>
          </section>
        )}

        <section className="rounded-xl border border-border/70 bg-card p-5 shadow-card">
          <h2 className="font-semibold mb-3">{ar ? "التكاملات النشطة" : "Configured integrations"}</h2>
          {isLoading ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2" />
              {ar ? "جارٍ التحميل..." : "Loading..."}
            </div>
          ) : configs.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              {ar ? "لم يتم تهيئة أي تكامل بعد." : "No integrations configured yet."}
            </p>
          ) : (
            <ul className="divide-y divide-border/60">
              {configs.map((c) => {
                const adapter = getAdapter(c.provider_id);
                return (
                  <li key={c.id} className="py-3 flex items-start justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold">{c.display_name}</h3>
                        <Badge variant="secondary" className="text-[10px]">{adapter.meta.label}</Badge>
                        <Badge variant="outline" className="text-[10px]">{ar ? "أولوية" : "priority"} {adapter.meta.sourcePriority}</Badge>
                        {c.is_active
                          ? <Badge className="bg-[oklch(0.55_0.14_155)] text-white text-[10px]">{ar ? "نشط" : "active"}</Badge>
                          : <Badge variant="outline" className="text-[10px]">{ar ? "متوقف" : "paused"}</Badge>}
                      </div>
                      <div className="text-xs text-muted-foreground mt-1 flex items-center gap-3 flex-wrap">
                        {c.base_url && <span className="truncate max-w-[280px]">{c.base_url}</span>}
                        {c.last_sync_at && (
                          <span className="flex items-center gap-1">
                            {c.last_sync_status?.startsWith("ok")
                              ? <CheckCircle2 className="h-3 w-3 text-[oklch(0.55_0.14_155)]" />
                              : <AlertCircle className="h-3 w-3 text-warning" />}
                            {new Date(c.last_sync_at).toLocaleString(ar ? "ar" : "en")}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => testConnection.mutate(c)} disabled={testConnection.isPending}>
                        {ar ? "اختبار" : "Test"}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => toggleActive.mutate(c)}>
                        {c.is_active ? (ar ? "إيقاف" : "Pause") : (ar ? "تفعيل" : "Resume")}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => { if (confirm(ar ? "حذف هذا التكامل؟" : "Delete this integration?")) remove.mutate(c); }}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
