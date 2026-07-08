ALTER TABLE public.decisions
  ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS deadline date;

CREATE INDEX IF NOT EXISTS decisions_owner_id_idx ON public.decisions(owner_id);
CREATE INDEX IF NOT EXISTS decisions_deadline_idx ON public.decisions(deadline);