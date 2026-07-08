
-- Proactive Alerts (Action Cards)
CREATE TABLE public.alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  dataset_id uuid REFERENCES public.datasets(id) ON DELETE CASCADE,
  persona text NOT NULL CHECK (persona IN ('ceo','finance','operations','branch_manager')),
  category text NOT NULL,
  severity text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low','medium','critical')),
  title text NOT NULL,
  message text NOT NULL,
  metric_value numeric,
  threshold numeric,
  suggested_action text,
  suggested_delta jsonb,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','dismissed','actioned')),
  dedup_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX alerts_user_dedup_idx ON public.alerts(user_id, dedup_key);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.alerts TO authenticated;
GRANT ALL ON public.alerts TO service_role;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_alerts" ON public.alerts FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Business Journal (logs of executed actions / simulations / decisions)
CREATE TABLE public.business_journal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  entry_type text NOT NULL,
  title text NOT NULL,
  description text,
  related_alert_id uuid REFERENCES public.alerts(id) ON DELETE SET NULL,
  related_dataset_id uuid REFERENCES public.datasets(id) ON DELETE SET NULL,
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.business_journal TO authenticated;
GRANT ALL ON public.business_journal TO service_role;
ALTER TABLE public.business_journal ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own_journal" ON public.business_journal FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- updated_at trigger for alerts
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE TRIGGER alerts_touch BEFORE UPDATE ON public.alerts
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
