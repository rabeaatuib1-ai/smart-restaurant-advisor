
CREATE TABLE public.decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id uuid REFERENCES public.analysis_sessions(id) ON DELETE SET NULL,
  type text NOT NULL,
  title text NOT NULL,
  vendor text,
  action text NOT NULL,
  expected_impact jsonb NOT NULL DEFAULT '{}'::jsonb,
  tradeoffs jsonb NOT NULL DEFAULT '[]'::jsonb,
  confidence text NOT NULL DEFAULT 'medium',
  status text NOT NULL DEFAULT 'proposed',
  applied_at timestamptz,
  projected_savings_sar numeric,
  actual_savings_sar numeric,
  accuracy_pct numeric,
  baseline_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_widgets jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.decisions TO authenticated;
GRANT ALL ON public.decisions TO service_role;

ALTER TABLE public.decisions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage their own decisions"
  ON public.decisions FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TRIGGER decisions_touch_updated_at
  BEFORE UPDATE ON public.decisions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE INDEX decisions_user_session_idx ON public.decisions(user_id, session_id, status);
