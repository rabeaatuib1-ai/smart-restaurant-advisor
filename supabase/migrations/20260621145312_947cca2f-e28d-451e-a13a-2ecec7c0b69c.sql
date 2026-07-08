ALTER TABLE public.analysis_sessions
  ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS baseline_session_id uuid NULL REFERENCES public.analysis_sessions(id) ON DELETE SET NULL;

ALTER TABLE public.analysis_sessions
  DROP CONSTRAINT IF EXISTS analysis_sessions_mode_check;
ALTER TABLE public.analysis_sessions
  ADD CONSTRAINT analysis_sessions_mode_check
  CHECK (mode IN ('standard','comparison'));

CREATE INDEX IF NOT EXISTS analysis_sessions_baseline_idx
  ON public.analysis_sessions (baseline_session_id);