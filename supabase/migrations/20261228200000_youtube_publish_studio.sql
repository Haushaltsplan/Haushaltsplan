-- YouTube Publish Center: Kanal-Upload-Defaults & Agent Publish-Konfiguration (publishAt, Playlists, Compliance)
ALTER TABLE public.youtube_agent_auftrag
  ADD COLUMN IF NOT EXISTS publish_config jsonb;

CREATE TABLE IF NOT EXISTS public.youtube_publish_defaults (
  owner_user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  defaults jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.youtube_publish_defaults ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_publish_defaults FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_publish_defaults FROM anon, authenticated, PUBLIC;

NOTIFY pgrst, 'reload schema';
