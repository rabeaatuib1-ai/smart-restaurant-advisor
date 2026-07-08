
-- Phase V: Execution & Impact Layer

-- 1. DECISIONS: execution fields
ALTER TABLE public.decisions
  ADD COLUMN IF NOT EXISTS owner_id uuid,
  ADD COLUMN IF NOT EXISTS owner_label text,
  ADD COLUMN IF NOT EXISTS due_date date,
  ADD COLUMN IF NOT EXISTS execution_status text NOT NULL DEFAULT 'todo',
  ADD COLUMN IF NOT EXISTS started_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS snoozed_until timestamptz,
  ADD COLUMN IF NOT EXISTS impact_notes text,
  ADD COLUMN IF NOT EXISTS impact_measured_at timestamptz;

-- 2. DECISION ACTION LOG
CREATE TABLE IF NOT EXISTS public.decision_action_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id uuid NOT NULL REFERENCES public.decisions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  from_status text,
  to_status text,
  note text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.decision_action_log TO authenticated;
GRANT ALL ON public.decision_action_log TO service_role;
ALTER TABLE public.decision_action_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own action log"
  ON public.decision_action_log FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
CREATE INDEX IF NOT EXISTS decision_action_log_decision_idx ON public.decision_action_log(decision_id, created_at DESC);

-- 3. FINANCIAL RULES: severity
ALTER TABLE public.financial_rules
  ADD COLUMN IF NOT EXISTS severity text NOT NULL DEFAULT 'medium';

-- 4. ALERTS: auto-created decision link (suggested_decision_id already exists but rename concept via new column)
ALTER TABLE public.alerts
  ADD COLUMN IF NOT EXISTS auto_created_decision_id uuid REFERENCES public.decisions(id) ON DELETE SET NULL;

-- 5. INSIGHTS: dedup + context
ALTER TABLE public.insights
  ADD COLUMN IF NOT EXISTS cost_context text NOT NULL DEFAULT 'opex',
  ADD COLUMN IF NOT EXISTS occurrence_count integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS dedup_hash text;

CREATE INDEX IF NOT EXISTS insights_dedup_hash_idx ON public.insights(user_id, dedup_hash) WHERE dedup_hash IS NOT NULL;

-- 6. DEDUP TRIGGER for insights
CREATE OR REPLACE FUNCTION public.dedupe_insights_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  existing_id uuid;
BEGIN
  IF NEW.dedup_hash IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT id INTO existing_id
  FROM public.insights
  WHERE user_id = NEW.user_id
    AND dedup_hash = NEW.dedup_hash
    AND deleted_at IS NULL
    AND created_at > now() - interval '14 days'
  LIMIT 1;

  IF existing_id IS NOT NULL THEN
    UPDATE public.insights
    SET occurrence_count = occurrence_count + 1,
        last_seen_at = now(),
        updated_at = now()
    WHERE id = existing_id;
    -- Skip this insert
    RETURN NULL;
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS dedupe_insights ON public.insights;
CREATE TRIGGER dedupe_insights
  BEFORE INSERT ON public.insights
  FOR EACH ROW
  EXECUTE FUNCTION public.dedupe_insights_before_insert();

-- 7. Decision status timestamp trigger
CREATE OR REPLACE FUNCTION public.update_decision_execution_timestamps()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.execution_status IS DISTINCT FROM OLD.execution_status THEN
    IF NEW.execution_status = 'in_progress' AND NEW.started_at IS NULL THEN
      NEW.started_at = now();
    END IF;
    IF NEW.execution_status = 'done' AND NEW.completed_at IS NULL THEN
      NEW.completed_at = now();
      IF NEW.applied_at IS NULL THEN
        NEW.applied_at = now();
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS decision_execution_timestamps ON public.decisions;
CREATE TRIGGER decision_execution_timestamps
  BEFORE UPDATE ON public.decisions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_decision_execution_timestamps();
