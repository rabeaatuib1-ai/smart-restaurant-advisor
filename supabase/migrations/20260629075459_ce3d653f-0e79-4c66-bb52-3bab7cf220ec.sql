ALTER TABLE public.decisions
  ADD COLUMN IF NOT EXISTS escalation_level smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_escalated_at timestamptz,
  ADD COLUMN IF NOT EXISTS trust_snapshot jsonb;

CREATE INDEX IF NOT EXISTS idx_decisions_escalation_level
  ON public.decisions (escalation_level)
  WHERE escalation_level > 0;