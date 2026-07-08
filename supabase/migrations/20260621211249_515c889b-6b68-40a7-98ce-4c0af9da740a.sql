
-- 1. Decisions: explanation + category index
ALTER TABLE public.decisions ADD COLUMN IF NOT EXISTS explanation jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS idx_decisions_user_type ON public.decisions (user_id, type);

-- 2. Audit logs: traceability columns + immutability
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS decision_id uuid REFERENCES public.decisions(id) ON DELETE SET NULL;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS input_snapshot jsonb;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS logic_applied text;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS output_recommendation jsonb;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS phase text;
CREATE INDEX IF NOT EXISTS idx_audit_logs_decision ON public.audit_logs (decision_id, created_at DESC);

-- Block UPDATE and DELETE on audit_logs for authenticated users (immutability).
DROP POLICY IF EXISTS audit_logs_no_update ON public.audit_logs;
CREATE POLICY audit_logs_no_update ON public.audit_logs FOR UPDATE TO authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS audit_logs_no_delete ON public.audit_logs;
CREATE POLICY audit_logs_no_delete ON public.audit_logs FOR DELETE TO authenticated USING (false);

-- 3. Branches (multi-entity)
CREATE TABLE IF NOT EXISTS public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.branches TO authenticated;
GRANT ALL ON public.branches TO service_role;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS branches_own ON public.branches;
CREATE POLICY branches_own ON public.branches FOR ALL TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
DROP TRIGGER IF EXISTS branches_touch ON public.branches;
CREATE TRIGGER branches_touch BEFORE UPDATE ON public.branches FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS active_branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.datasets ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.decisions ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;
ALTER TABLE public.insights ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL;

-- 4. Datasets: row hash for incremental updates
ALTER TABLE public.datasets ADD COLUMN IF NOT EXISTS row_hashes jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.datasets ADD COLUMN IF NOT EXISTS last_increment jsonb;

-- 5. Alerts: suggested decision link + realtime
ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS suggested_decision_id uuid REFERENCES public.decisions(id) ON DELETE SET NULL;
ALTER TABLE public.alerts REPLICA IDENTITY FULL;
DO $$
BEGIN
  BEGIN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.alerts';
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;
