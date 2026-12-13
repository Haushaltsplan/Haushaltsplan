-- Upgrade YouTube-Agent auf reinen Longform-Betrieb (Aktienanalyse, Aktienduell, Quarterly Earnings)
-- mit exaktem Produktionszeitplan (Wochentag + Uhrzeit), optionalen Hinweisen, Analysten-Bericht & Worker-Heartbeat.

ALTER TABLE public.youtube_agent_auftrag
  DROP CONSTRAINT IF EXISTS youtube_agent_auftrag_typ_check;

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.youtube_agent_auftrag'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ~* '\ytyp\y'
  LOOP
    EXECUTE format('ALTER TABLE public.youtube_agent_auftrag DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

DELETE FROM public.youtube_agent_auftrag WHERE typ = 'short';

UPDATE public.youtube_agent_auftrag
SET typ = 'aktienanalyse'
WHERE typ = 'longform';

ALTER TABLE public.youtube_agent_auftrag
  ADD CONSTRAINT youtube_agent_auftrag_typ_check
  CHECK (typ IN ('aktienanalyse', 'aktienduell', 'quarterly_earnings'));

ALTER TABLE public.youtube_agent_auftrag
  ADD COLUMN IF NOT EXISTS ticker_b text,
  ADD COLUMN IF NOT EXISTS isin_b text,
  ADD COLUMN IF NOT EXISTS firmenname_b text,
  ADD COLUMN IF NOT EXISTS hinweise text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS quartal text,
  ADD COLUMN IF NOT EXISTS start_am timestamptz,
  ADD COLUMN IF NOT EXISTS wochentag text,
  ADD COLUMN IF NOT EXISTS uhrzeit text,
  ADD COLUMN IF NOT EXISTS zeitzone text NOT NULL DEFAULT 'Europe/Berlin',
  ADD COLUMN IF NOT EXISTS analyst_bericht jsonb,
  ADD COLUMN IF NOT EXISTS reparatur_versuche integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_youtube_agent_auftrag_due
  ON public.youtube_agent_auftrag (owner_user_id, status, start_am ASC NULLS FIRST, erstellt_am ASC);

CREATE TABLE IF NOT EXISTS public.youtube_agent_heartbeat (
  owner_user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  last_seen_am timestamptz NOT NULL DEFAULT now(),
  mode text NOT NULL DEFAULT 'watch',
  current_job_id uuid,
  hostname text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.youtube_agent_heartbeat ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_agent_heartbeat FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.youtube_agent_heartbeat FROM anon, authenticated, PUBLIC;

NOTIFY pgrst, 'reload schema';
