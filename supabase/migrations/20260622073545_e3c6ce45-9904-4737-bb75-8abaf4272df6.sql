-- Phase VI · Wave 5.1 — user_corrections: persistent feedback loop
-- Captures user overrides on AI suggestions so the system learns from real decisions.
-- Two kinds for now: anomaly validation (confirm/reject outliers) and
-- expense classification overrides.

CREATE TABLE public.user_corrections (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind          text        NOT NULL CHECK (kind IN ('anomaly_validation', 'expense_classification')),
  entity_type   text        NOT NULL,                -- e.g. 'financial_fact', 'insight', 'decision'
  entity_id     text        NOT NULL,                -- string to support both uuids and synthetic ids
  original      jsonb       NOT NULL DEFAULT '{}'::jsonb,   -- what the system proposed
  corrected     jsonb       NOT NULL DEFAULT '{}'::jsonb,   -- what the user chose
  decision      text        NOT NULL CHECK (decision IN ('confirm', 'reject', 'override')),
  confidence    numeric,                              -- model confidence at correction time (0..1)
  reason        text,                                 -- optional free-text reason
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_corrections TO authenticated;
GRANT ALL ON public.user_corrections TO service_role;

ALTER TABLE public.user_corrections ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage their own corrections"
  ON public.user_corrections
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE INDEX idx_user_corrections_user_kind ON public.user_corrections (user_id, kind, created_at DESC);
CREATE INDEX idx_user_corrections_entity ON public.user_corrections (user_id, entity_type, entity_id);

CREATE TRIGGER user_corrections_touch_updated_at
  BEFORE UPDATE ON public.user_corrections
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();