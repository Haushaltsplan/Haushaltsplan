-- YouTube Analytics Pipeline v2: Maximale offizielle YouTube Analytics API v2 Datenbasis.
-- Additiv (nur ADD COLUMN IF NOT EXISTS), alle bestehenden Snapshots bleiben unangetastet.

ALTER TABLE public.youtube_analytics_snapshots
  ADD COLUMN IF NOT EXISTS shares integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS dislikes integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS playlist_adds integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS card_click_rate numeric(6,3),
  ADD COLUMN IF NOT EXISTS subscribed_status jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS playback_locations jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS countries jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS search_terms jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS chapters_analysis jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS daily_velocity jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS hook_metrics jsonb;

ALTER TABLE public.youtube_analytics_channel_snapshots
  ADD COLUMN IF NOT EXISTS shares integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS dislikes integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS playlist_adds integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS daily_trend jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS countries jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS subscribed_status jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS playback_locations jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS operating_systems jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS demographics jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS top_search_terms jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS top_suggested_sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS top_external_sources jsonb NOT NULL DEFAULT '[]'::jsonb;

NOTIFY pgrst, 'reload schema';
