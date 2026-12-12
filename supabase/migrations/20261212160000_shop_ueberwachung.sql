-- Shopüberwachung: Überwachte Shops, Downtime-Protokoll und Check-Historie.
-- Nur die Server-Rolle schreibt (Service Role). Die App filtert immer auf owner_user_id.

CREATE TABLE IF NOT EXISTS public.shop_ueberwachung_shop (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  slug text NOT NULL,
  name text NOT NULL,
  url text NOT NULL,
  aktiv boolean NOT NULL DEFAULT true,
  sortierung integer NOT NULL DEFAULT 0,
  aktueller_status text NOT NULL DEFAULT 'unbekannt' CHECK (aktueller_status IN ('unbekannt', 'online', 'offline')),
  letzter_http_status integer,
  letzte_antwortzeit_ms integer,
  bot_schutz boolean NOT NULL DEFAULT false,
  letzter_hinweis text,
  letzter_check_am timestamptz,
  online_seit timestamptz,
  offline_seit timestamptz,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  aktualisiert_am timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_shop_ueberwachung_shop_owner
  ON public.shop_ueberwachung_shop (owner_user_id, sortierung);

CREATE TABLE IF NOT EXISTS public.shop_ueberwachung_downtime (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  shop_id uuid NOT NULL REFERENCES public.shop_ueberwachung_shop (id) ON DELETE CASCADE,
  shop_name text NOT NULL,
  shop_url text NOT NULL,
  gestartet_am timestamptz NOT NULL,
  beendet_am timestamptz,
  dauer_sekunden integer,
  ursache text,
  http_status integer,
  notiz text,
  checks_waehrend_downtime integer NOT NULL DEFAULT 1,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  aktualisiert_am timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shop_ueberwachung_downtime_owner_zeit
  ON public.shop_ueberwachung_downtime (owner_user_id, gestartet_am DESC);

CREATE INDEX IF NOT EXISTS idx_shop_ueberwachung_downtime_offen
  ON public.shop_ueberwachung_downtime (owner_user_id, shop_id)
  WHERE beendet_am IS NULL;

CREATE TABLE IF NOT EXISTS public.shop_ueberwachung_check (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  shop_id uuid NOT NULL REFERENCES public.shop_ueberwachung_shop (id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('online', 'offline')),
  http_status integer,
  antwortzeit_ms integer,
  bot_schutz boolean NOT NULL DEFAULT false,
  fehler text,
  geprueft_am timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shop_ueberwachung_check_shop_zeit
  ON public.shop_ueberwachung_check (owner_user_id, shop_id, geprueft_am DESC);

CREATE INDEX IF NOT EXISTS idx_shop_ueberwachung_check_owner_zeit
  ON public.shop_ueberwachung_check (owner_user_id, geprueft_am DESC);

ALTER TABLE public.shop_ueberwachung_shop ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_ueberwachung_shop FORCE ROW LEVEL SECURITY;
ALTER TABLE public.shop_ueberwachung_downtime ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_ueberwachung_downtime FORCE ROW LEVEL SECURITY;
ALTER TABLE public.shop_ueberwachung_check ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_ueberwachung_check FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.shop_ueberwachung_shop FROM anon, authenticated, PUBLIC;
REVOKE ALL ON public.shop_ueberwachung_downtime FROM anon, authenticated, PUBLIC;
REVOKE ALL ON public.shop_ueberwachung_check FROM anon, authenticated, PUBLIC;
