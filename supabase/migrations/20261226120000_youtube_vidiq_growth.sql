-- vidIQ Growth Engine: Cache, Credit-Log, Opportunity Radar, Competitors, Outliers,
-- Template-Blueprints & Packaging-Runs.
-- Alle Tabellen: Service-Role-only (RLS + FORCE RLS + REVOKE ALL von anon/authenticated/PUBLIC).

CREATE TABLE IF NOT EXISTS public.youtube_vidiq_cache (
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  cache_key text NOT NULL,
  tool_name text NOT NULL,
  args_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  response_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  estimated_credits integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (owner_user_id, cache_key)
);

CREATE INDEX IF NOT EXISTS idx_yt_vidiq_cache_expires
  ON public.youtube_vidiq_cache (owner_user_id, expires_at);

CREATE INDEX IF NOT EXISTS idx_yt_vidiq_cache_tool_time
  ON public.youtube_vidiq_cache (owner_user_id, tool_name, created_at DESC);

CREATE TABLE IF NOT EXISTS public.youtube_vidiq_credit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  tool_name text NOT NULL,
  caller_context text NOT NULL DEFAULT 'manual',
  cache_hit boolean NOT NULL DEFAULT false,
  estimated_credits integer NOT NULL DEFAULT 0,
  balance_after integer,
  duration_ms integer NOT NULL DEFAULT 0,
  ok boolean NOT NULL DEFAULT true,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_yt_vidiq_credit_log_owner_time
  ON public.youtube_vidiq_credit_log (owner_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.youtube_vidiq_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  opportunity_key text NOT NULL,
  recommended_template text NOT NULL
    CHECK (recommended_template IN ('aktienanalyse', 'aktienduell', 'quarterly_earnings', 'top5', 'new_template')),
  ticker text NOT NULL,
  ticker_b text,
  tickers_extra text[] NOT NULL DEFAULT '{}',
  company_name text NOT NULL DEFAULT '',
  topic_title text NOT NULL DEFAULT '',
  angle_summary text NOT NULL DEFAULT '',
  target_keywords text[] NOT NULL DEFAULT '{}',
  viral_score numeric(5,2) NOT NULL DEFAULT 0,
  score_breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
  search_volume integer,
  competition_score numeric(6,2),
  estimated_rpm_usd numeric(8,2),
  fundamental_context jsonb NOT NULL DEFAULT '{}'::jsonb,
  evidence_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'queued', 'dismissed', 'produced')),
  agent_auftrag_id uuid,
  scanned_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, opportunity_key)
);

CREATE INDEX IF NOT EXISTS idx_yt_vidiq_opportunities_status_score
  ON public.youtube_vidiq_opportunities (owner_user_id, status, viral_score DESC);

CREATE TABLE IF NOT EXISTS public.youtube_vidiq_competitors (
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  channel_id text NOT NULL,
  channel_title text NOT NULL DEFAULT '',
  channel_handle text,
  subscriber_count bigint,
  avg_views integer,
  niche_tag text,
  active boolean NOT NULL DEFAULT true,
  last_scanned_at timestamptz,
  meta_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_user_id, channel_id)
);

CREATE TABLE IF NOT EXISTS public.youtube_vidiq_outliers (
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  video_id text NOT NULL,
  channel_id text,
  channel_title text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  thumbnail_url text,
  published_at timestamptz,
  views bigint NOT NULL DEFAULT 0,
  channel_avg_views bigint,
  outlier_multiplier numeric(8,2),
  detected_tickers text[] NOT NULL DEFAULT '{}',
  format_cluster text NOT NULL DEFAULT 'other',
  matches_existing_template text,
  transcript_summary text,
  comment_pain_points jsonb NOT NULL DEFAULT '[]'::jsonb,
  change_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  raw_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_user_id, video_id)
);

CREATE INDEX IF NOT EXISTS idx_yt_vidiq_outliers_multiplier
  ON public.youtube_vidiq_outliers (owner_user_id, outlier_multiplier DESC NULLS LAST, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.youtube_vidiq_template_blueprints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  blueprint_key text NOT NULL,
  name text NOT NULL,
  hook_pattern text NOT NULL DEFAULT '',
  target_length_minutes integer NOT NULL DEFAULT 12,
  evidence_count integer NOT NULL DEFAULT 0,
  avg_outlier_multiplier numeric(8,2) NOT NULL DEFAULT 1,
  estimated_rpm_usd numeric(8,2) NOT NULL DEFAULT 12,
  example_video_ids text[] NOT NULL DEFAULT '{}',
  data_requirements jsonb NOT NULL DEFAULT '[]'::jsonb,
  chapter_outline jsonb NOT NULL DEFAULT '[]'::jsonb,
  remotion_visual_ideas jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'idea'
    CHECK (status IN ('idea', 'planned', 'built', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, blueprint_key)
);

CREATE TABLE IF NOT EXISTS public.youtube_vidiq_packaging_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  context_type text NOT NULL DEFAULT 'manual',
  ticker text NOT NULL,
  ticker_b text,
  agent_auftrag_id uuid,
  youtube_video_id text,
  primary_keyword text,
  keywords_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  title_candidates jsonb NOT NULL DEFAULT '[]'::jsonb,
  selected_title text,
  optimized_tags text[] NOT NULL DEFAULT '{}',
  seo_description_lead text,
  thumbnail_benchmarks jsonb NOT NULL DEFAULT '[]'::jsonb,
  thumbnail_score jsonb,
  generated_thumbnail_url text,
  comment_pain_points jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_yt_vidiq_packaging_runs_owner_time
  ON public.youtube_vidiq_packaging_runs (owner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_yt_vidiq_packaging_runs_owner_ticker
  ON public.youtube_vidiq_packaging_runs (owner_user_id, ticker, created_at DESC);

-- RLS & Zugriffsbeschränkung für alle 7 Tabellen
ALTER TABLE public.youtube_vidiq_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_vidiq_cache FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_vidiq_cache FROM anon, authenticated, PUBLIC;

ALTER TABLE public.youtube_vidiq_credit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_vidiq_credit_log FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_vidiq_credit_log FROM anon, authenticated, PUBLIC;

ALTER TABLE public.youtube_vidiq_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_vidiq_opportunities FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_vidiq_opportunities FROM anon, authenticated, PUBLIC;

ALTER TABLE public.youtube_vidiq_competitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_vidiq_competitors FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_vidiq_competitors FROM anon, authenticated, PUBLIC;

ALTER TABLE public.youtube_vidiq_outliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_vidiq_outliers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_vidiq_outliers FROM anon, authenticated, PUBLIC;

ALTER TABLE public.youtube_vidiq_template_blueprints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_vidiq_template_blueprints FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_vidiq_template_blueprints FROM anon, authenticated, PUBLIC;

ALTER TABLE public.youtube_vidiq_packaging_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_vidiq_packaging_runs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_vidiq_packaging_runs FROM anon, authenticated, PUBLIC;

NOTIFY pgrst, 'reload schema';
