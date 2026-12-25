-- YouTube Analytics Pipeline v3: Geschlossener Regelkreis (Experimente & Vorher/Nachher-Auswertung).
-- Additiv, strikt mit RLS auf owner_user_id abgesichert.

CREATE TABLE IF NOT EXISTS public.youtube_analytics_experiments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  report_id uuid,
  title text NOT NULL,
  video_type text NOT NULL DEFAULT 'deep_dive'
    CHECK (video_type IN ('all', 'deep_dive', 'duel', 'earnings', 'short', 'other')),
  ziel text NOT NULL DEFAULT 'skript_prompt'
    CHECK (ziel IN ('skript_prompt', 'remotion_visual', 'packaging_traffic')),
  template_version_tag text NOT NULL,
  hypothesis text NOT NULL DEFAULT '',
  antigravity_prompt text NOT NULL DEFAULT '',
  target_files text[] NOT NULL DEFAULT '{}',
  primary_metric text NOT NULL DEFAULT 'intro_retention_60s',
  target_delta numeric(8,2) NOT NULL DEFAULT 5.0,
  min_treatment_videos integer NOT NULL DEFAULT 3,
  status text NOT NULL DEFAULT 'running'
    CHECK (status IN ('planned', 'running', 'won', 'inconclusive', 'reverted')),
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  baseline_video_ids text[] NOT NULL DEFAULT '{}',
  baseline_metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_yt_analytics_experiments_owner_status
  ON public.youtube_analytics_experiments (owner_user_id, status, started_at DESC);

ALTER TABLE public.youtube_analytics_experiments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_analytics_experiments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_analytics_experiments FROM anon, authenticated, PUBLIC;

NOTIFY pgrst, 'reload schema';
