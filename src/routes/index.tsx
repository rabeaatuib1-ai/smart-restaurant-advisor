import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Database, LineChart, Sparkles, ShieldCheck, Brain, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PublicHeader } from "@/components/app-shell";
import { useI18n } from "@/lib/i18n";
import { useTr } from "@/lib/text-translator";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "المساعد الذكي — Smart Advisor for Restaurants" },
      { name: "description", content: "AI strategic consultant for F&B operators. Boost profit, reduce waste — in minutes." },
      { property: "og:title", content: "المساعد الذكي — Smart Advisor" },
      { property: "og:description", content: "AI strategic consultant for F&B operators." },
    ],
  }),
  component: Landing,
});

function Landing() {
  const { t, dir } = useI18n();
  const tr = useTr();
  const arrow = dir === "rtl" ? "rotate-180" : "";

  return (
    <div className="min-h-screen flex flex-col">
      <PublicHeader />

      {/* Hero */}
      <section className="relative overflow-hidden bg-hero-gradient">
        <div className="absolute inset-0 bg-grid-faint opacity-40" aria-hidden />
        <div className="container relative mx-auto px-4 py-24 md:py-32">
          <div className="mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-card/70 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur">
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              {t("tagline")}
            </div>
            <h1 className="mt-6 font-display text-4xl md:text-6xl font-bold tracking-tight text-foreground leading-[1.1]">
              {t("brand")}
            </h1>
            <p className="mt-6 text-lg md:text-xl text-muted-foreground leading-relaxed max-w-2xl mx-auto">
              {t("heroSub")}
            </p>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
              <Button asChild size="lg" className="h-12 px-6 shadow-elegant">
                <Link to="/auth">
                  {t("cta_start")}
                  <ArrowRight className={`h-4 w-4 ${arrow}`} />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-12 px-6">
                <Link to="/dashboard">{t("cta_dashboard")}</Link>
              </Button>
            </div>

            {/* trust strip */}
            <div className="mt-12 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" /> {tr("Enterprise-grade security")}</span>
              <span className="inline-flex items-center gap-1.5"><Brain className="h-3.5 w-3.5" /> {tr("Powered by Lovable AI")}</span>
              <span className="inline-flex items-center gap-1.5"><LineChart className="h-3.5 w-3.5" /> {tr("ROI-oriented analysis")}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="container mx-auto px-4 py-20 md:py-28">
        <div className="grid gap-6 md:grid-cols-3">
          <FeatureCard
            icon={<Upload className="h-5 w-5" />}
            title={t("feature_ingest_t")}
            desc={t("feature_ingest_d")}
          />
          <FeatureCard
            icon={<Brain className="h-5 w-5" />}
            title={t("feature_ai_t")}
            desc={t("feature_ai_d")}
          />
          <FeatureCard
            icon={<LineChart className="h-5 w-5" />}
            title={t("feature_dash_t")}
            desc={t("feature_dash_d")}
          />
        </div>
      </section>

      <footer className="border-t border-border/60 py-8">
        <div className="container mx-auto px-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} {t("brand")}</span>
          <span className="inline-flex items-center gap-1.5"><Database className="h-3.5 w-3.5" /> {tr("F&B Intelligence Platform")}</span>
        </div>
      </footer>
    </div>
  );
}

function FeatureCard({ icon, title, desc }: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="group relative rounded-xl border border-border/70 bg-card p-6 shadow-card transition-all hover:shadow-elegant hover:-translate-y-0.5">
      <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary mb-4">
        {icon}
      </div>
      <h3 className="font-display text-lg font-semibold tracking-tight">{title}</h3>
      <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{desc}</p>
    </div>
  );
}
