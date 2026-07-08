
CREATE TABLE public.analysis_sessions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived','deleted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.analysis_sessions TO authenticated;
GRANT ALL ON public.analysis_sessions TO service_role;

ALTER TABLE public.analysis_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own analysis sessions"
  ON public.analysis_sessions
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE TRIGGER trg_analysis_sessions_updated_at
  BEFORE UPDATE ON public.analysis_sessions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE INDEX idx_analysis_sessions_user_status ON public.analysis_sessions(user_id, status, created_at DESC);

ALTER TABLE public.datasets
  ADD COLUMN analysis_session_id UUID REFERENCES public.analysis_sessions(id) ON DELETE SET NULL;
CREATE INDEX idx_datasets_session ON public.datasets(analysis_session_id);

ALTER TABLE public.insights
  ADD COLUMN analysis_session_id UUID REFERENCES public.analysis_sessions(id) ON DELETE SET NULL;
CREATE INDEX idx_insights_session ON public.insights(analysis_session_id);
