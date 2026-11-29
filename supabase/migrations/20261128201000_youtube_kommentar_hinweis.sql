-- Hinweise und Geräte für YouTube-Kommentar-Benachrichtigungen.
-- Nur die Server-Rolle schreibt. Die App filtert immer auf owner_user_id.

CREATE TABLE IF NOT EXISTS public.youtube_kommentar_hinweis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  video_id text NOT NULL,
  kanal_name text,
  titel text NOT NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, video_id)
);

CREATE INDEX IF NOT EXISTS idx_youtube_kommentar_hinweis_owner
  ON public.youtube_kommentar_hinweis (owner_user_id, erstellt_am DESC);

CREATE TABLE IF NOT EXISTS public.youtube_kommentar_geraet (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  art text NOT NULL CHECK (art IN ('web', 'android')),
  push_json jsonb,
  gemeldete_ids text[] NOT NULL DEFAULT '{}',
  aktualisiert_am timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_youtube_kommentar_geraet_owner
  ON public.youtube_kommentar_geraet (owner_user_id);

CREATE TABLE IF NOT EXISTS public.youtube_kommentar_lauf (
  owner_user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  letzter_lauf timestamptz,
  lauf_seit timestamptz
);

ALTER TABLE public.youtube_kommentar_hinweis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_kommentar_hinweis FORCE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_kommentar_geraet ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_kommentar_geraet FORCE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_kommentar_lauf ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_kommentar_lauf FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.youtube_kommentar_hinweis FROM anon, authenticated, PUBLIC;
REVOKE ALL ON public.youtube_kommentar_geraet FROM anon, authenticated, PUBLIC;
REVOKE ALL ON public.youtube_kommentar_lauf FROM anon, authenticated, PUBLIC;
