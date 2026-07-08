ALTER TABLE public.insights
  ADD COLUMN IF NOT EXISTS locale_context text NOT NULL DEFAULT 'ar';

ALTER TABLE public.decisions
  ADD COLUMN IF NOT EXISTS locale_context text NOT NULL DEFAULT 'ar';

ALTER TABLE public.alerts
  ADD COLUMN IF NOT EXISTS locale_context text NOT NULL DEFAULT 'ar';

ALTER TABLE public.business_journal
  ADD COLUMN IF NOT EXISTS locale_context text NOT NULL DEFAULT 'ar';

CREATE OR REPLACE FUNCTION public.detect_text_locale(_text text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  has_ar boolean := false;
  has_en boolean := false;
BEGIN
  IF _text IS NULL OR btrim(_text) = '' THEN
    RETURN 'unknown';
  END IF;

  has_ar := _text ~ '[\u0600-\u06FF]';
  has_en := _text ~ '[A-Za-z]';

  IF has_ar AND has_en THEN RETURN 'mixed'; END IF;
  IF has_ar THEN RETURN 'ar'; END IF;
  IF has_en THEN RETURN 'en'; END IF;
  RETURN 'unknown';
END;
$$;

CREATE OR REPLACE FUNCTION public.set_locale_context_from_text()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  combined text := '';
  detected text;
BEGIN
  IF TG_TABLE_NAME = 'insights' THEN
    combined := concat_ws(' ', NEW.title, NEW.situation, NEW.recommendation, NEW.impact, NEW.action, NEW.expected_outcome, NEW.risk);
  ELSIF TG_TABLE_NAME = 'decisions' THEN
    combined := concat_ws(' ', NEW.title, NEW.action, NEW.impact_notes, NEW.explanation::text, NEW.tradeoffs::text);
  ELSIF TG_TABLE_NAME = 'alerts' THEN
    combined := concat_ws(' ', NEW.title, NEW.message, NEW.suggested_action);
  ELSIF TG_TABLE_NAME = 'business_journal' THEN
    combined := concat_ws(' ', NEW.title, NEW.description, NEW.payload::text);
  END IF;

  detected := public.detect_text_locale(combined);
  NEW.locale_context := COALESCE(NULLIF(detected, 'unknown'), NEW.locale_context, 'unknown');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_insights_locale_context ON public.insights;
CREATE TRIGGER set_insights_locale_context
BEFORE INSERT OR UPDATE OF title, situation, recommendation, impact, action, expected_outcome, risk ON public.insights
FOR EACH ROW EXECUTE FUNCTION public.set_locale_context_from_text();

DROP TRIGGER IF EXISTS set_decisions_locale_context ON public.decisions;
CREATE TRIGGER set_decisions_locale_context
BEFORE INSERT OR UPDATE OF title, action, impact_notes, explanation, tradeoffs ON public.decisions
FOR EACH ROW EXECUTE FUNCTION public.set_locale_context_from_text();

DROP TRIGGER IF EXISTS set_alerts_locale_context ON public.alerts;
CREATE TRIGGER set_alerts_locale_context
BEFORE INSERT OR UPDATE OF title, message, suggested_action ON public.alerts
FOR EACH ROW EXECUTE FUNCTION public.set_locale_context_from_text();

DROP TRIGGER IF EXISTS set_business_journal_locale_context ON public.business_journal;
CREATE TRIGGER set_business_journal_locale_context
BEFORE INSERT OR UPDATE OF title, description, payload ON public.business_journal
FOR EACH ROW EXECUTE FUNCTION public.set_locale_context_from_text();