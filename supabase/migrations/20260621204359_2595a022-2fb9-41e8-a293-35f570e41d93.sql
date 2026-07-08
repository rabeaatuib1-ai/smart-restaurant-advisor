
ALTER TABLE public.decisions
  ADD COLUMN IF NOT EXISTS behavior_delta jsonb,
  ADD COLUMN IF NOT EXISTS risk_score int,
  ADD COLUMN IF NOT EXISTS compliance_flags jsonb;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS strategy_mode text NOT NULL DEFAULT 'conservative'
  CHECK (strategy_mode IN ('autopilot','conservative','aggressive'));

CREATE TABLE IF NOT EXISTS public.scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  baseline_session_id uuid REFERENCES public.analysis_sessions(id) ON DELETE SET NULL,
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  projected jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scenarios TO authenticated;
GRANT ALL ON public.scenarios TO service_role;
ALTER TABLE public.scenarios ENABLE ROW LEVEL SECURITY;
CREATE POLICY "scenarios_owner_all" ON public.scenarios FOR ALL
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER scenarios_touch_updated_at BEFORE UPDATE ON public.scenarios
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.industry_benchmarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  segment text NOT NULL,
  kpi text NOT NULL,
  p25 numeric NOT NULL,
  p50 numeric NOT NULL,
  p75 numeric NOT NULL,
  unit text NOT NULL DEFAULT 'percent',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (segment, kpi)
);
GRANT SELECT ON public.industry_benchmarks TO authenticated;
GRANT ALL ON public.industry_benchmarks TO service_role;
ALTER TABLE public.industry_benchmarks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "benchmarks_read_all_auth" ON public.industry_benchmarks FOR SELECT TO authenticated USING (true);

INSERT INTO public.industry_benchmarks (segment, kpi, p25, p50, p75, unit) VALUES
  ('restaurant', 'cogs_pct', 28, 32, 38, 'percent'),
  ('restaurant', 'food_cost_pct', 26, 30, 35, 'percent'),
  ('restaurant', 'labor_pct', 22, 28, 33, 'percent'),
  ('restaurant', 'prime_cost_pct', 55, 60, 65, 'percent'),
  ('restaurant', 'avg_discount_pct', 1.5, 3, 5, 'percent'),
  ('restaurant', 'vendor_count', 8, 14, 22, 'count'),
  ('restaurant', 'invoices_per_week', 6, 12, 20, 'count')
ON CONFLICT (segment, kpi) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.anonymous_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  segment text NOT NULL DEFAULT 'restaurant',
  kpis jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT INSERT ON public.anonymous_metrics TO authenticated;
GRANT ALL ON public.anonymous_metrics TO service_role;
ALTER TABLE public.anonymous_metrics ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anon_metrics_insert_auth" ON public.anonymous_metrics FOR INSERT TO authenticated WITH CHECK (true);
