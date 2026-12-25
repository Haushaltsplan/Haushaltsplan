-- Supabase Security & Performance Advisor Fixes (zur Prüfung — NICHT automatisch ausgeführt)
-- Behebt:
--   1. 5x `function_search_path_mutable` (Security WARN)
--   2. 15x `unindexed_foreign_keys` (Performance INFO, Spalten live gegen DB verifiziert)

-- ============================================================================
-- 1. Festes search_path für public-Funktionen
-- ============================================================================
DO $$
DECLARE
  fn RECORD;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'lager_nach_basis_umrechnen',
        'lager_buche_mahlzeit',
        'lager_verbrauch_rueckgaengig',
        'app_owner_uid',
        'ensure_owner_user_id'
      )
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', fn.sig);
  END LOOP;
END $$;

-- ============================================================================
-- 2. Fehlende Covering-Indizes für Foreign Keys
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_einkaeufe_produkt_id
  ON public.einkaeufe (produkt_id);
CREATE INDEX IF NOT EXISTS idx_einkaeufe_user_id
  ON public.einkaeufe (user_id);
CREATE INDEX IF NOT EXISTS idx_etsy_content_idee_owner_user_id
  ON public.etsy_content_idee (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_etsy_gravur_anfrage_owner_user_id
  ON public.etsy_gravur_anfrage (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_etsy_nachricht_notiz_owner_user_id
  ON public.etsy_nachricht_notiz (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_etsy_oauth_pending_owner_user_id
  ON public.etsy_oauth_pending (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_etsy_review_notiz_owner_user_id
  ON public.etsy_review_notiz (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_lager_charge_lager_einkauf_id
  ON public.lager_charge (lager_einkauf_id);
CREATE INDEX IF NOT EXISTS idx_lagerbestand_user_id
  ON public.lagerbestand (user_id);
CREATE INDEX IF NOT EXISTS idx_produkte_user_id
  ON public.produkte (user_id);
CREATE INDEX IF NOT EXISTS idx_shop_ueberwachung_check_shop_id
  ON public.shop_ueberwachung_check (shop_id);
CREATE INDEX IF NOT EXISTS idx_shop_ueberwachung_downtime_shop_id
  ON public.shop_ueberwachung_downtime (shop_id);
CREATE INDEX IF NOT EXISTS idx_strava_oauth_pending_owner_user_id
  ON public.strava_oauth_pending (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_whoop_oauth_pending_owner_user_id
  ON public.whoop_oauth_pending (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_youtube_oauth_pending_owner_user_id
  ON public.youtube_oauth_pending (owner_user_id);
