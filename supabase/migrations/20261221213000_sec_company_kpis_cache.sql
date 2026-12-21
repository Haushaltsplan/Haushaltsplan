-- Persistenter Cache für US-SEC Unternehmens-KPIs (10-K / 10-Q: Ebene A Segment-Profitabilität + Ebene B Operative KPIs).
-- Zugriff nur über Service Role (kein Browser-Anon-Zugriff).

CREATE TABLE IF NOT EXISTS public.sec_company_kpis_cache (
  ticker text NOT NULL,
  isin text,
  cik bigint NOT NULL,
  cache_version integer NOT NULL,
  verarbeitete_accessions text[] NOT NULL DEFAULT '{}',
  paket_json jsonb NOT NULL,
  aktualisiert_am timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ticker)
);

CREATE INDEX IF NOT EXISTS idx_sec_company_kpis_cache_aktualisiert
  ON public.sec_company_kpis_cache (aktualisiert_am DESC);

COMMENT ON TABLE public.sec_company_kpis_cache IS
  'US-SEC Unternehmens-KPIs (10-K / 10-Q, jährlich & quartalsweise, verifiziert) — nur für Depot- & Watchlist-Titel.';

ALTER TABLE public.sec_company_kpis_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sec_company_kpis_cache FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.sec_company_kpis_cache FROM anon, PUBLIC, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sec_company_kpis_cache TO service_role;

NOTIFY pgrst, 'reload schema';
