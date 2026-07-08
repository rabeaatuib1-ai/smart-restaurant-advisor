import { Link, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Languages, LogOut, Sparkles, LayoutDashboard, Database, FlaskConical, Plug, GitCompare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { usePersona } from "@/lib/persona";
import { supabase } from "@/integrations/supabase/client";
import { AiUsageBadge } from "@/components/ai-usage-badge";
import type { ReactNode } from "react";


export function BrandMark() {
  const { t } = useI18n();
  return (
    <Link to="/" className="flex items-center gap-2 group">
      <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-elegant">
        <Sparkles className="h-5 w-5" />
      </span>
      <span className="font-display font-semibold text-lg tracking-tight">{t("brand")}</span>
    </Link>
  );
}

export function LangToggle() {
  const { locale, toggle } = useI18n();
  return (
    <Button variant="ghost" size="sm" onClick={toggle} className="gap-1.5" data-no-translate>
      <Languages className="h-4 w-4" />
      <span className="text-xs font-medium">{locale === "ar" ? "EN" : "ع"}</span>
    </Button>
  );
}

export function PublicHeader() {
  const { t } = useI18n();
  const { user } = useAuth();
  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/60 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto flex h-16 items-center justify-between px-4">
        <BrandMark />
        <div className="flex items-center gap-2">
          <LangToggle />
          {user ? (
            <Button asChild size="sm">
              <Link to="/dashboard">{t("cta_dashboard")}</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link to="/auth">{t("cta_signin")}</Link>
              </Button>
              <Button asChild size="sm">
                <Link to="/auth">{t("cta_start")}</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const { roles } = usePersona();
  const ar = locale === "ar";
  const canSeeIntegrations = roles.includes("admin") || roles.includes("finance");
  const integrationsLabel = ar ? "التكاملات" : "Integrations";

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    router.navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/90 backdrop-blur">
        <div className="container mx-auto flex h-16 items-center justify-between gap-4 px-4">
          <BrandMark />
          <nav className="hidden md:flex items-center gap-1">
            <NavLink to="/dashboard" icon={<LayoutDashboard className="h-4 w-4" />} label={t("nav_dashboard")} />
            <NavLink to="/ingest" icon={<Database className="h-4 w-4" />} label={t("nav_ingest")} />
            <NavLink to="/ingest/comparison" icon={<GitCompare className="h-4 w-4" />} label={locale === "ar" ? "مقارنة" : "Compare"} />
            <NavLink to="/simulate" icon={<FlaskConical className="h-4 w-4" />} label={t("nav_simulate")} />
            {canSeeIntegrations && (
              <NavLink to="/settings/integrations" icon={<Plug className="h-4 w-4" />} label={integrationsLabel} />
            )}
          </nav>
          <div className="flex items-center gap-2">
            <AiUsageBadge />
            <LangToggle />
            <Button variant="ghost" size="sm" onClick={signOut} className="gap-1.5">
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">{t("cta_signout")}</span>
            </Button>
          </div>
        </div>
        <nav className="md:hidden border-t border-border/60">
          <div className="container mx-auto flex gap-1 px-2 py-1.5 overflow-x-auto">
            <NavLink to="/dashboard" icon={<LayoutDashboard className="h-4 w-4" />} label={t("nav_dashboard")} />
            <NavLink to="/ingest" icon={<Database className="h-4 w-4" />} label={t("nav_ingest")} />
            <NavLink to="/ingest/comparison" icon={<GitCompare className="h-4 w-4" />} label={locale === "ar" ? "مقارنة" : "Compare"} />
            <NavLink to="/simulate" icon={<FlaskConical className="h-4 w-4" />} label={t("nav_simulate")} />
            {canSeeIntegrations && (
              <NavLink to="/settings/integrations" icon={<Plug className="h-4 w-4" />} label={integrationsLabel} />
            )}
          </div>
        </nav>
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}


function NavLink({ to, icon, label }: { to: string; icon: ReactNode; label: string }) {
  return (
    <Link
      to={to}
      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
      activeProps={{ className: "bg-secondary text-foreground" }}
    >
      {icon}
      {label}
    </Link>
  );
}
