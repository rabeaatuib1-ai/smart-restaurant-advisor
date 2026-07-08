
-- 1. Insights -> Decision auto-promotion
ALTER TABLE public.insights
  ADD COLUMN IF NOT EXISTS promoted_decision_id uuid REFERENCES public.decisions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_insights_promoted_decision ON public.insights(promoted_decision_id);

CREATE OR REPLACE FUNCTION public.map_insight_to_decision_type(_category text, _framework text)
RETURNS text
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE
    WHEN _category ILIKE '%vat%' OR _category ILIKE '%compliance%' THEN 'compliance'
    WHEN _category ILIKE '%outlier%' OR _category ILIKE '%procurement%' THEN 'procurement_control'
    WHEN _category ILIKE '%discount%' OR _category ILIKE '%cost%' THEN 'cost_audit'
    WHEN _category ILIKE '%fragment%' OR _category ILIKE '%consolid%' THEN 'consolidation'
    WHEN _framework = 'financial' THEN 'financial'
    WHEN _framework = 'menu_engineering' THEN 'menu'
    ELSE 'operational'
  END
$$;

CREATE OR REPLACE FUNCTION public.promote_insight_to_decision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_decision_id uuid;
  dtype text;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN RETURN NEW; END IF;
  IF COALESCE(NEW.priority_score, 0) < 7 THEN RETURN NEW; END IF;
  IF NEW.promoted_decision_id IS NOT NULL THEN RETURN NEW; END IF;

  dtype := public.map_insight_to_decision_type(COALESCE(NEW.category, ''), COALESCE(NEW.framework_category, ''));

  INSERT INTO public.decisions (
    user_id, session_id, type, title, action,
    expected_impact, confidence, status,
    explanation, branch_id, source_widgets
  ) VALUES (
    NEW.user_id,
    NEW.analysis_session_id,
    dtype,
    NEW.title,
    COALESCE(NEW.action, NEW.recommendation),
    jsonb_build_object('summary', COALESCE(NEW.expected_outcome, NEW.impact), 'priority_score', NEW.priority_score),
    CASE WHEN COALESCE(NEW.confidence_score, 0) >= 80 THEN 'high'
         WHEN COALESCE(NEW.confidence_score, 0) >= 60 THEN 'medium'
         ELSE 'low' END,
    'proposed',
    jsonb_build_object(
      'source', 'insight_auto_promotion',
      'insight_id', NEW.id,
      'triggers', ARRAY[NEW.so_what],
      'logic', 'priority_score >= 7 → auto-promoted',
      'dataPoints', jsonb_build_object('priority_score', NEW.priority_score, 'confidence_score', NEW.confidence_score)
    ),
    NEW.branch_id,
    jsonb_build_array('insight:' || NEW.id::text)
  ) RETURNING id INTO new_decision_id;

  NEW.promoted_decision_id := new_decision_id;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_promote_insight ON public.insights;
CREATE TRIGGER trg_promote_insight
  BEFORE INSERT OR UPDATE OF priority_score ON public.insights
  FOR EACH ROW EXECUTE FUNCTION public.promote_insight_to_decision();

-- Backfill existing eligible insights (one-shot)
DO $$
DECLARE r record; new_id uuid; dtype text;
BEGIN
  FOR r IN
    SELECT * FROM public.insights
    WHERE deleted_at IS NULL
      AND COALESCE(priority_score, 0) >= 7
      AND promoted_decision_id IS NULL
  LOOP
    dtype := public.map_insight_to_decision_type(COALESCE(r.category, ''), COALESCE(r.framework_category, ''));
    INSERT INTO public.decisions (
      user_id, session_id, type, title, action,
      expected_impact, confidence, status, explanation, branch_id, source_widgets
    ) VALUES (
      r.user_id, r.analysis_session_id, dtype, r.title,
      COALESCE(r.action, r.recommendation),
      jsonb_build_object('summary', COALESCE(r.expected_outcome, r.impact), 'priority_score', r.priority_score),
      CASE WHEN COALESCE(r.confidence_score, 0) >= 80 THEN 'high'
           WHEN COALESCE(r.confidence_score, 0) >= 60 THEN 'medium' ELSE 'low' END,
      'proposed',
      jsonb_build_object('source','insight_auto_promotion','insight_id',r.id,'logic','backfill'),
      r.branch_id,
      jsonb_build_array('insight:' || r.id::text)
    ) RETURNING id INTO new_id;
    UPDATE public.insights SET promoted_decision_id = new_id WHERE id = r.id;
  END LOOP;
END $$;

-- 2. Financial rules table
CREATE TABLE IF NOT EXISTS public.financial_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  rule_type text NOT NULL,
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, rule_type)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.financial_rules TO authenticated;
GRANT ALL ON public.financial_rules TO service_role;

ALTER TABLE public.financial_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own rules" ON public.financial_rules
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TRIGGER touch_financial_rules
  BEFORE UPDATE ON public.financial_rules
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 3. Alerts <- rule traceability
ALTER TABLE public.alerts
  ADD COLUMN IF NOT EXISTS rule_id uuid REFERENCES public.financial_rules(id) ON DELETE SET NULL;

-- 4. Default rules seeder
CREATE OR REPLACE FUNCTION public.seed_default_rules(_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.financial_rules (user_id, name, rule_type, params)
  VALUES
    (_user_id, 'Outlier Approval', 'outlier_approval', '{"multiplier": 5, "min_sar": 1500}'::jsonb),
    (_user_id, 'VAT Mismatch', 'vat_mismatch', '{"tolerance_pct": 2, "expected_vat_pct": 15}'::jsonb),
    (_user_id, 'Discount Inflation', 'discount_inflation', '{"ratio_threshold": 0.5}'::jsonb)
  ON CONFLICT (user_id, rule_type) DO NOTHING;
END $$;

-- Backfill rules for existing users
DO $$
DECLARE u record;
BEGIN
  FOR u IN SELECT id FROM auth.users LOOP
    PERFORM public.seed_default_rules(u.id);
  END LOOP;
END $$;

-- Auto-seed rules on new user
CREATE OR REPLACE FUNCTION public.handle_new_user_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.seed_default_rules(NEW.id);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS on_auth_user_created_rules ON auth.users;
CREATE TRIGGER on_auth_user_created_rules
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_rules();
