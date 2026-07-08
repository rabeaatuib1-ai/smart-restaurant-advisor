ALTER TABLE public.decisions
  ADD COLUMN IF NOT EXISTS expected_sar numeric,
  ADD COLUMN IF NOT EXISTS commitment_status text;

CREATE INDEX IF NOT EXISTS idx_decisions_commitment_status
  ON public.decisions(commitment_status)
  WHERE commitment_status IS NOT NULL;