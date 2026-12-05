/** Supabase-Queue für den autonomen YouTube-Produktions-Agenten (`youtube_agent_auftrag`). */
import 'server-only'

import { requireOwnerUserId } from '@/lib/request-owner'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
import type { AgentAuftrag, AgentAuftragStatus, AgentQaBericht, AgentVideoTyp } from '@/lib/youtube/agent/types'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'

const TABELLE = 'youtube_agent_auftrag'

type Zeile = {
  id: string
  woche: string | null
  geplant_fuer: string
  typ: AgentVideoTyp
  ticker: string
  isin: string | null
  firmenname: string | null
  thema: string
  privacy: YoutubePrivacy
  status: AgentAuftragStatus
  schritt: string
  fortschritt: number
  projekt_id: string | null
  youtube_video_id: string | null
  youtube_url: string | null
  studio_url: string | null
  qa_bericht: AgentQaBericht | null
  fehler: string | null
  erstellt_am: string
  aktualisiert_am: string
  gestartet_am: string | null
  beendet_am: string | null
}

function zuAuftrag(z: Zeile): AgentAuftrag {
  return {
    id: z.id,
    woche: z.woche,
    geplantFuer: z.geplant_fuer,
    typ: z.typ,
    ticker: z.ticker,
    isin: z.isin,
    firmenname: z.firmenname,
    thema: z.thema,
    privacy: z.privacy,
    status: z.status,
    schritt: z.schritt,
    fortschritt: z.fortschritt,
    projektId: z.projekt_id,
    youtubeVideoId: z.youtube_video_id,
    youtubeUrl: z.youtube_url,
    studioUrl: z.studio_url,
    qaBericht: z.qa_bericht,
    fehler: z.fehler,
    erstelltAm: z.erstellt_am,
    aktualisiertAm: z.aktualisiert_am,
    gestartetAm: z.gestartet_am,
    beendetAm: z.beendet_am,
  }
}

export async function listeAgentAuftraege(limit = 50): Promise<AgentAuftrag[]> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(TABELLE)
    .select('*')
    .eq('owner_user_id', owner)
    .order('erstellt_am', { ascending: false })
    .limit(limit)
  if (error) {
    if (/does not exist|relation/i.test(error.message)) {
      throw new Error('Tabelle youtube_agent_auftrag fehlt noch. Bitte einmalig `npm run db:youtube-agent` ausführen.')
    }
    throw new Error(`Aufträge laden: ${error.message}`)
  }
  return ((data ?? []) as Zeile[]).map(zuAuftrag)
}

export async function listeOffeneAgentAuftraege(): Promise<AgentAuftrag[]> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(TABELLE)
    .select('*')
    .eq('owner_user_id', owner)
    .eq('status', 'wartend')
    .order('erstellt_am', { ascending: true })
    .limit(30)
  if (error) throw new Error(`Offene Aufträge laden: ${error.message}`)
  return ((data ?? []) as Zeile[]).map(zuAuftrag)
}

export async function legeAgentAuftraegeAn(
  eintraege: {
    woche?: string | null
    geplantFuer: string
    typ: AgentVideoTyp
    ticker: string
    isin?: string | null
    firmenname?: string | null
    thema?: string
    privacy?: YoutubePrivacy
  }[],
): Promise<AgentAuftrag[]> {
  const owner = requireOwnerUserId()
  if (!eintraege.length) return []
  const rows = eintraege.map((e) => ({
    owner_user_id: owner,
    woche: e.woche ?? null,
    geplant_fuer: e.geplantFuer.trim() || 'Diese Woche',
    typ: e.typ === 'short' ? 'short' : 'longform',
    ticker: e.ticker.trim().toUpperCase(),
    isin: e.isin?.trim().toUpperCase() || null,
    firmenname: e.firmenname?.trim() || null,
    thema: (e.thema ?? '').trim(),
    privacy: e.privacy === 'unlisted' || e.privacy === 'public' ? e.privacy : 'private',
    status: 'wartend',
    schritt: 'Bereit — warte auf Start am PC (npm run youtube:agent)',
    fortschritt: 0,
  }))
  const { data, error } = await createSupabaseAdmin().from(TABELLE).insert(rows).select('*')
  if (error) throw new Error(`Aufträge anlegen: ${error.message}`)
  return ((data ?? []) as Zeile[]).map(zuAuftrag)
}

export async function aktualisiereAgentAuftrag(
  id: string,
  felder: Partial<{
    geplant_fuer: string
    thema: string
    privacy: YoutubePrivacy
    status: AgentAuftragStatus
    schritt: string
    fortschritt: number
    firmenname: string | null
    isin: string | null
    projekt_id: string | null
    youtube_video_id: string | null
    youtube_url: string | null
    studio_url: string | null
    qa_bericht: AgentQaBericht | null
    fehler: string | null
    gestartet_am: string | null
    beendet_am: string | null
  }>,
): Promise<AgentAuftrag> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(TABELLE)
    .update({ ...felder, aktualisiert_am: new Date().toISOString() })
    .eq('owner_user_id', owner)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw new Error(`Auftrag aktualisieren: ${error.message}`)
  return zuAuftrag(data as Zeile)
}

export async function loescheAgentAuftrag(id: string): Promise<void> {
  const owner = requireOwnerUserId()
  const { error } = await createSupabaseAdmin().from(TABELLE).delete().eq('owner_user_id', owner).eq('id', id)
  if (error) throw new Error(`Auftrag löschen: ${error.message}`)
}
