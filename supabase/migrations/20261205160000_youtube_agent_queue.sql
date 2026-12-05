-- Autonomer YouTube-Produktions-Agent: Wochenplan-Queue & QA-Berichte. Nur die Server-Rolle schreibt.

CREATE TABLE IF NOT EXISTS public.youtube_agent_auftrag (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  woche text,
  geplant_fuer text NOT NULL DEFAULT 'Diese Woche',
  typ text NOT NULL CHECK (typ IN ('longform', 'short')),
  ticker text NOT NULL,
  isin text,
  firmenname text,
  thema text NOT NULL DEFAULT '',
  privacy text NOT NULL DEFAULT 'private' CHECK (privacy IN ('private', 'unlisted', 'public')),
  status text NOT NULL DEFAULT 'wartend' CHECK (status IN ('wartend', 'laeuft', 'qa_warnung', 'qa_fehler', 'fertig', 'fehler')),
  schritt text NOT NULL DEFAULT 'Wartet auf Worker',
  fortschritt integer NOT NULL DEFAULT 0,
  projekt_id uuid,
  youtube_video_id text,
  youtube_url text,
  studio_url text,
  qa_bericht jsonb,
  fehler text,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  aktualisiert_am timestamptz NOT NULL DEFAULT now(),
  gestartet_am timestamptz,
  beendet_am timestamptz
);

CREATE INDEX IF NOT EXISTS idx_youtube_agent_auftrag_owner_status
  ON public.youtube_agent_auftrag (owner_user_id, status, erstellt_am DESC);

ALTER TABLE public.youtube_agent_auftrag ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_agent_auftrag FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_agent_auftrag FROM anon, authenticated, PUBLIC;
