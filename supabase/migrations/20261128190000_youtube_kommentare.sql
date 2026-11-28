-- YouTube-Kommentar-Co-Pilot: Zielkanäle und bereits verarbeitete Videos.
-- Nur die Server-Rolle schreibt (Service Role). Die App filtert immer auf owner_user_id.

CREATE TABLE IF NOT EXISTS public.youtube_kommentar_kanal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  handle text NOT NULL,
  channel_id text,
  playlist_id text,
  kanal_name text,
  initial_sync_am timestamptz,
  letzter_fehler text,
  aktualisiert_am timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, handle)
);

CREATE INDEX IF NOT EXISTS idx_youtube_kommentar_kanal_owner
  ON public.youtube_kommentar_kanal (owner_user_id);

CREATE TABLE IF NOT EXISTS public.youtube_kommentar_video (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  kanal_id uuid REFERENCES public.youtube_kommentar_kanal (id) ON DELETE SET NULL,
  video_id text NOT NULL,
  kanal_name text,
  titel text NOT NULL,
  beschreibung text,
  veroeffentlicht_am timestamptz,
  status text NOT NULL CHECK (status IN ('gesehen', 'offen', 'kommentiert', 'ignoriert')),
  quelle text,
  entwuerfe jsonb,
  modell text,
  fehler text,
  versuche integer NOT NULL DEFAULT 0,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  aktualisiert_am timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, video_id)
);

CREATE INDEX IF NOT EXISTS idx_youtube_kommentar_video_owner_zeit
  ON public.youtube_kommentar_video (owner_user_id, veroeffentlicht_am DESC);

CREATE INDEX IF NOT EXISTS idx_youtube_kommentar_video_owner_status
  ON public.youtube_kommentar_video (owner_user_id, status);

ALTER TABLE public.youtube_kommentar_kanal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_kommentar_kanal FORCE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_kommentar_video ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_kommentar_video FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.youtube_kommentar_kanal FROM anon, authenticated, PUBLIC;
REVOKE ALL ON public.youtube_kommentar_video FROM anon, authenticated, PUBLIC;
