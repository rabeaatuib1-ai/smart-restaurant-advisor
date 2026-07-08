
-- Phase VI Wave 1: Unified Financial Model

-- Reference: SKU catalog
CREATE TABLE public.sku_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sku_code text NOT NULL,
  name text,
  category text,
  unit text,
  default_price_sar numeric,
  default_cost_sar numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, sku_code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sku_catalog TO authenticated;
GRANT ALL ON public.sku_catalog TO service_role;
ALTER TABLE public.sku_catalog ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own sku_catalog" ON public.sku_catalog FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER touch_sku_catalog BEFORE UPDATE ON public.sku_catalog FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Reference: Suppliers
CREATE TABLE public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  normalized_name text NOT NULL,
  tax_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, normalized_name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suppliers TO authenticated;
GRANT ALL ON public.suppliers TO service_role;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own suppliers" ON public.suppliers FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER touch_suppliers BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Reference: Chart of accounts
CREATE TABLE public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  account_type text NOT NULL CHECK (account_type IN ('asset','liability','equity','revenue','cogs','expense','other')),
  is_fixed boolean DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accounts TO authenticated;
GRANT ALL ON public.accounts TO service_role;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own accounts" ON public.accounts FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER touch_accounts BEFORE UPDATE ON public.accounts FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Unified financial facts table (single source of truth)
CREATE TABLE public.financial_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  source_dataset_id uuid REFERENCES public.datasets(id) ON DELETE CASCADE,
  period date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('sales','purchases','expenses','cogs','sku_sales','waste','trial_balance','balance_sheet','invoice')),
  account_code text,
  sku_code text,
  supplier_name text,
  description text,
  amount_sar numeric NOT NULL DEFAULT 0,
  qty numeric,
  unit_cost_sar numeric,
  currency text NOT NULL DEFAULT 'SAR',
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_ff_user_period ON public.financial_facts(user_id, period DESC);
CREATE INDEX idx_ff_user_kind ON public.financial_facts(user_id, kind);
CREATE INDEX idx_ff_user_sku ON public.financial_facts(user_id, sku_code) WHERE sku_code IS NOT NULL;
CREATE INDEX idx_ff_user_branch ON public.financial_facts(user_id, branch_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.financial_facts TO authenticated;
GRANT ALL ON public.financial_facts TO service_role;
ALTER TABLE public.financial_facts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own financial_facts" ON public.financial_facts FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- COGS estimates (for Estimated Profit Mode)
CREATE TABLE public.cogs_estimates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('sku','category','global')),
  scope_value text,
  cogs_ratio numeric NOT NULL CHECK (cogs_ratio >= 0 AND cogs_ratio <= 1),
  method text NOT NULL CHECK (method IN ('historical','benchmark','manual')),
  confidence numeric NOT NULL DEFAULT 0.5 CHECK (confidence >= 0 AND confidence <= 1),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, scope, scope_value)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cogs_estimates TO authenticated;
GRANT ALL ON public.cogs_estimates TO service_role;
ALTER TABLE public.cogs_estimates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own cogs_estimates" ON public.cogs_estimates FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE TRIGGER touch_cogs_estimates BEFORE UPDATE ON public.cogs_estimates FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
