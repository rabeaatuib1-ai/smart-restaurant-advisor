ALTER TABLE public.insights
  ADD COLUMN IF NOT EXISTS priority_score INTEGER CHECK (priority_score BETWEEN 1 AND 10),
  ADD COLUMN IF NOT EXISTS effort TEXT CHECK (effort IN ('quick_win','medium','heavy_lift')),
  ADD COLUMN IF NOT EXISTS so_what TEXT,
  ADD COLUMN IF NOT EXISTS action TEXT,
  ADD COLUMN IF NOT EXISTS expected_outcome TEXT,
  ADD COLUMN IF NOT EXISTS risk TEXT,
  ADD COLUMN IF NOT EXISTS framework_category TEXT CHECK (framework_category IN ('operational','financial','menu_engineering'));