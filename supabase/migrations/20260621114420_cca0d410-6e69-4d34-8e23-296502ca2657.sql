
-- =========================================================
-- 1. AUDIT LOGS: enrich with old/new values + success
-- =========================================================
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS action_type text,
  ADD COLUMN IF NOT EXISTS old_value jsonb,
  ADD COLUMN IF NOT EXISTS new_value jsonb,
  ADD COLUMN IF NOT EXISTS success boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ip_address text,
  ADD COLUMN IF NOT EXISTS error_message text;

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created ON public.audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id);

-- Helper to record audits consistently
CREATE OR REPLACE FUNCTION public.record_audit(
  _action_type text,
  _entity_type text,
  _entity_id uuid,
  _old_value jsonb DEFAULT NULL,
  _new_value jsonb DEFAULT NULL,
  _success boolean DEFAULT true,
  _error text DEFAULT NULL,
  _metadata jsonb DEFAULT '{}'::jsonb
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  log_id uuid;
BEGIN
  INSERT INTO public.audit_logs (
    user_id, action, action_type, entity_type, entity_id,
    old_value, new_value, success, error_message, metadata
  ) VALUES (
    auth.uid(), _action_type, _action_type, _entity_type, _entity_id,
    _old_value, _new_value, _success, _error, _metadata
  ) RETURNING id INTO log_id;
  RETURN log_id;
END $$;

GRANT EXECUTE ON FUNCTION public.record_audit(text, text, uuid, jsonb, jsonb, boolean, text, jsonb) TO authenticated;

-- =========================================================
-- 2. SOFT-DELETE columns across business tables
-- =========================================================
ALTER TABLE public.datasets         ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE public.insights         ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE public.alerts           ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE public.business_journal ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_datasets_active         ON public.datasets         (user_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_insights_active         ON public.insights         (user_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_alerts_active           ON public.alerts           (user_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_business_journal_active ON public.business_journal (user_id) WHERE deleted_at IS NULL;

-- =========================================================
-- 3. SOURCE PRIORITY on datasets
-- =========================================================
ALTER TABLE public.datasets
  ADD COLUMN IF NOT EXISTS source_priority integer NOT NULL DEFAULT 50,
  ADD COLUMN IF NOT EXISTS source_system   text    NOT NULL DEFAULT 'upload';

COMMENT ON COLUMN public.datasets.source_priority IS '0–100. Higher wins on conflict during aggregation. POS=90, Accounting=80, Upload=50, Manual=30.';

-- =========================================================
-- 4. DATA LINEAGE
-- =========================================================
CREATE TABLE IF NOT EXISTS public.data_lineage (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  dataset_id  uuid REFERENCES public.datasets(id) ON DELETE CASCADE,
  source_file text,
  source_system text NOT NULL DEFAULT 'upload',
  data_type   text,                 -- sales | expenses | waste | menu_sales | inventory
  metric_keys text[] NOT NULL DEFAULT '{}',   -- ['revenue','cost','profit',...]
  row_count   integer NOT NULL DEFAULT 0,
  column_mapping jsonb NOT NULL DEFAULT '{}'::jsonb,
  ingested_at timestamptz NOT NULL DEFAULT now(),
  notes       text
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.data_lineage TO authenticated;
GRANT ALL ON public.data_lineage TO service_role;

ALTER TABLE public.data_lineage ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage their own lineage"
  ON public.data_lineage FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_lineage_dataset ON public.data_lineage (dataset_id);
CREATE INDEX IF NOT EXISTS idx_lineage_user_metric ON public.data_lineage USING GIN (metric_keys);

-- =========================================================
-- 5. AI USAGE TRACKING + soft budgets
-- =========================================================
CREATE TABLE IF NOT EXISTS public.ai_usage (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  persona       text NOT NULL DEFAULT 'ceo',
  period_month  date NOT NULL,    -- first day of month (UTC)
  tokens_in     bigint NOT NULL DEFAULT 0,
  tokens_out    bigint NOT NULL DEFAULT 0,
  call_count    integer NOT NULL DEFAULT 0,
  soft_limit    bigint NOT NULL DEFAULT 200000,   -- default tokens/month
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, persona, period_month)
);

GRANT SELECT, INSERT, UPDATE ON public.ai_usage TO authenticated;
GRANT ALL ON public.ai_usage TO service_role;

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read their own AI usage"
  ON public.ai_usage FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users insert their own AI usage"
  ON public.ai_usage FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users update their own AI usage"
  ON public.ai_usage FOR UPDATE
  USING (auth.uid() = user_id);

-- RPC: increment usage idempotently (upsert)
CREATE OR REPLACE FUNCTION public.bump_ai_usage(
  _persona text,
  _tokens_in bigint,
  _tokens_out bigint
) RETURNS public.ai_usage
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  row public.ai_usage;
  m date := date_trunc('month', now() AT TIME ZONE 'UTC')::date;
BEGIN
  INSERT INTO public.ai_usage (user_id, persona, period_month, tokens_in, tokens_out, call_count)
  VALUES (auth.uid(), _persona, m, GREATEST(_tokens_in, 0), GREATEST(_tokens_out, 0), 1)
  ON CONFLICT (user_id, persona, period_month) DO UPDATE
    SET tokens_in  = public.ai_usage.tokens_in  + EXCLUDED.tokens_in,
        tokens_out = public.ai_usage.tokens_out + EXCLUDED.tokens_out,
        call_count = public.ai_usage.call_count + 1,
        updated_at = now()
  RETURNING * INTO row;
  RETURN row;
END $$;

GRANT EXECUTE ON FUNCTION public.bump_ai_usage(text, bigint, bigint) TO authenticated;

-- =========================================================
-- 6. SENSITIVE FINANCIALS (field-level / persona gate)
-- =========================================================
CREATE TABLE IF NOT EXISTS public.sensitive_financials (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  record_type   text NOT NULL,                 -- 'staff_wage' | 'vendor_contract' | 'bank_statement'
  party_name    text NOT NULL,
  amount        numeric(14,2) NOT NULL,
  currency      text NOT NULL DEFAULT 'USD',
  effective_date date NOT NULL DEFAULT now(),
  details       jsonb NOT NULL DEFAULT '{}'::jsonb,
  deleted_at    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sensitive_financials TO authenticated;
GRANT ALL ON public.sensitive_financials TO service_role;

ALTER TABLE public.sensitive_financials ENABLE ROW LEVEL SECURITY;

-- Only the owning user AND only if they hold Finance or Admin role can read row detail.
CREATE POLICY "Finance/Admin read sensitive financials"
  ON public.sensitive_financials FOR SELECT
  USING (
    auth.uid() = user_id AND (
      public.has_role(auth.uid(), 'admin')
      OR EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = auth.uid() AND ur.role::text = 'finance'
      )
    )
  );

CREATE POLICY "Finance/Admin write sensitive financials"
  ON public.sensitive_financials FOR INSERT
  WITH CHECK (
    auth.uid() = user_id AND (
      public.has_role(auth.uid(), 'admin')
      OR EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = auth.uid() AND ur.role::text = 'finance'
      )
    )
  );

CREATE POLICY "Finance/Admin update sensitive financials"
  ON public.sensitive_financials FOR UPDATE
  USING (
    auth.uid() = user_id AND (
      public.has_role(auth.uid(), 'admin')
      OR EXISTS (
        SELECT 1 FROM public.user_roles ur
        WHERE ur.user_id = auth.uid() AND ur.role::text = 'finance'
      )
    )
  );

-- CEO-safe aggregate view (totals only, no party_name / details)
CREATE OR REPLACE VIEW public.sensitive_financials_summary
WITH (security_invoker = on) AS
SELECT
  user_id,
  record_type,
  date_trunc('month', effective_date)::date AS period_month,
  COUNT(*)::int AS line_count,
  SUM(amount)::numeric(14,2) AS total_amount,
  currency
FROM public.sensitive_financials
WHERE deleted_at IS NULL
GROUP BY user_id, record_type, date_trunc('month', effective_date), currency;

GRANT SELECT ON public.sensitive_financials_summary TO authenticated;

-- updated_at trigger reuse
DROP TRIGGER IF EXISTS sensitive_financials_touch ON public.sensitive_financials;
CREATE TRIGGER sensitive_financials_touch
  BEFORE UPDATE ON public.sensitive_financials
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS ai_usage_touch ON public.ai_usage;
CREATE TRIGGER ai_usage_touch
  BEFORE UPDATE ON public.ai_usage
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
