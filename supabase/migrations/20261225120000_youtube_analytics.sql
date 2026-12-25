-- YouTube Analytics Pipeline: Videos (inkl. Template-/Prompt-Versionierung),
-- zeitgestempelte Performance-/Retention-Snapshots, Kanal-Snapshots & KI-Analyse-Reports.
-- Nur die Server-Rolle (Service Role) liest und schreibt.

CREATE TABLE IF NOT EXISTS public.youtube_analytics_videos (
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  video_id text NOT NULL,
  channel_id text,
  title text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  published_at timestamptz NOT NULL,
  duration_seconds integer NOT NULL DEFAULT 0,
  tags text[] NOT NULL DEFAULT '{}',
  thumbnail_url text,
  privacy_status text,
  -- Template-/Prompt-Versionierung für saubere Vorher/Nachher-Vergleiche
  video_type text NOT NULL DEFAULT 'unknown'
    CHECK (video_type IN ('deep_dive', 'duel', 'earnings', 'short', 'other', 'unknown')),
  template_version text,
  prompt_version text,
  has_midroll_cta boolean,
  custom_notes text,
  agent_auftrag_id uuid,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_user_id, video_id)
);

CREATE INDEX IF NOT EXISTS idx_yt_analytics_videos_owner_type
  ON public.youtube_analytics_videos (owner_user_id, video_type, published_at DESC);

CREATE TABLE IF NOT EXISTS public.youtube_analytics_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  video_id text NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT now(),
  snapshot_window text NOT NULL DEFAULT 'manual'
    CHECK (snapshot_window IN ('48h', '7d', '28d', '90d', 'lifetime', 'manual')),
  video_age_hours numeric(10,2) NOT NULL DEFAULT 0,
  -- Basis-Metriken
  views integer NOT NULL DEFAULT 0,
  engaged_views integer,
  estimated_minutes_watched numeric(12,2) NOT NULL DEFAULT 0,
  average_view_duration numeric(10,2) NOT NULL DEFAULT 0,
  average_view_percentage numeric(6,2) NOT NULL DEFAULT 0,
  likes integer NOT NULL DEFAULT 0,
  comments integer NOT NULL DEFAULT 0,
  subscribers_gained integer NOT NULL DEFAULT 0,
  subscribers_lost integer NOT NULL DEFAULT 0,
  -- Optionale Studio-CTR-Daten (YouTube Analytics API liefert keine Impressions/CTR für alle Kanäle)
  impressions integer,
  impressions_ctr numeric(6,3),
  sub_conversion_rate numeric(8,5) NOT NULL DEFAULT 0,
  -- Reichweiten-Kontext & Retention-Kurve
  traffic_sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  device_types jsonb NOT NULL DEFAULT '[]'::jsonb,
  retention_curve jsonb NOT NULL DEFAULT '[]'::jsonb,
  detected_drops jsonb NOT NULL DEFAULT '[]'::jsonb,
  detected_spikes jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Statistische Leitplanken
  analysis_status text NOT NULL DEFAULT 'insufficient_data'
    CHECK (analysis_status IN ('qualified', 'insufficient_data')),
  insufficient_reason text,
  FOREIGN KEY (owner_user_id, video_id)
    REFERENCES public.youtube_analytics_videos (owner_user_id, video_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_yt_analytics_snapshots_video_time
  ON public.youtube_analytics_snapshots (owner_user_id, video_id, captured_at DESC);

CREATE INDEX IF NOT EXISTS idx_yt_analytics_snapshots_status_time
  ON public.youtube_analytics_snapshots (owner_user_id, analysis_status, captured_at DESC);

CREATE TABLE IF NOT EXISTS public.youtube_analytics_channel_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  channel_id text,
  channel_title text,
  captured_at timestamptz NOT NULL DEFAULT now(),
  window_days integer NOT NULL DEFAULT 28,
  views integer NOT NULL DEFAULT 0,
  engaged_views integer,
  estimated_minutes_watched numeric(12,2) NOT NULL DEFAULT 0,
  average_view_duration numeric(10,2) NOT NULL DEFAULT 0,
  average_view_percentage numeric(6,2) NOT NULL DEFAULT 0,
  likes integer NOT NULL DEFAULT 0,
  comments integer NOT NULL DEFAULT 0,
  subscribers_gained integer NOT NULL DEFAULT 0,
  subscribers_lost integer NOT NULL DEFAULT 0,
  total_subscribers integer,
  total_videos integer,
  traffic_sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  device_types jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_yt_analytics_channel_owner_time
  ON public.youtube_analytics_channel_snapshots (owner_user_id, captured_at DESC);

CREATE TABLE IF NOT EXISTS public.youtube_analytics_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  report_date date NOT NULL,
  video_type_filter text NOT NULL DEFAULT 'all',
  config_min_views integer NOT NULL DEFAULT 150,
  config_min_age_hours integer NOT NULL DEFAULT 72,
  qualified_video_count integer NOT NULL DEFAULT 0,
  excluded_video_count integer NOT NULL DEFAULT 0,
  model_used text,
  summary_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  markdown_content text NOT NULL,
  report_file_path text
);

CREATE INDEX IF NOT EXISTS idx_yt_analytics_reports_owner_time
  ON public.youtube_analytics_reports (owner_user_id, created_at DESC);

ALTER TABLE public.youtube_analytics_videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_analytics_videos FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_analytics_videos FROM anon, authenticated, PUBLIC;

ALTER TABLE public.youtube_analytics_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_analytics_snapshots FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_analytics_snapshots FROM anon, authenticated, PUBLIC;

ALTER TABLE public.youtube_analytics_channel_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_analytics_channel_snapshots FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_analytics_channel_snapshots FROM anon, authenticated, PUBLIC;

ALTER TABLE public.youtube_analytics_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_analytics_reports FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_analytics_reports FROM anon, authenticated, PUBLIC;

NOTIFY pgrst, 'reload schema';
