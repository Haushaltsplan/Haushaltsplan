/** Supabase-Queue & Worker-Heartbeat für den autonomen Longform-YouTube-Agenten (`youtube_agent_auftrag`). */
import 'server-only'

import { requireOwnerUserId } from '@/lib/request-owner'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
import {
  AGENT_MANUELL_GESTOPPT_TEXT,
  istManuellGestoppt,
  istTransienterAgentFehler,
} from '@/lib/youtube/agent/qa-logik'
import type {
  AgentAnalystBericht,
  AgentAuftrag,
  AgentAuftragStatus,
  AgentLongformModell,
  AgentQaBericht,
  AgentWorkerHeartbeat,
} from '@/lib/youtube/agent/types'
import {
  AGENT_STANDARD_ZEITZONE,
  berechneNaechstenStartIso,
  istAuftragFaellig,
  normalisiereUhrzeit,
  normalisiereWochentag,
  type AgentWochentag,
} from '@/lib/youtube/agent/zeitplan'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'
import type { YoutubePublishSettings } from '@/lib/youtube/youtube-publish-types'

export { AGENT_MANUELL_GESTOPPT_TEXT, istManuellGestoppt, istTransienterAgentFehler }

const TABELLE = 'youtube_agent_auftrag'
const HEARTBEAT_TABELLE = 'youtube_agent_heartbeat'
const LONGFORM_BUCKET = 'youtube-longform'

async function entferneAgentCheckpointBestEffort(owner: string, id: string): Promise<void> {
  try {
    await createSupabaseAdmin()
      .storage.from(LONGFORM_BUCKET)
      .remove([`${owner}/agent-jobs/${id}/checkpoint.json`])
  } catch {
    /* Cleanup ist best-effort */
  }
}

type Zeile = {
  id: string
  woche: string | null
  geplant_fuer: string
  typ: string
  ticker: string
  isin: string | null
  firmenname: string | null
  ticker_b?: string | null
  isin_b?: string | null
  firmenname_b?: string | null
  thema: string
  hinweise?: string | null
  quartal?: string | null
  start_am?: string | null
  wochentag?: string | null
  uhrzeit?: string | null
  zeitzone?: string | null
  privacy: YoutubePrivacy
  publish_config?: Partial<YoutubePublishSettings> | null
  status: AgentAuftragStatus
  schritt: string
  fortschritt: number
  projekt_id: string | null
  youtube_video_id: string | null
  youtube_url: string | null
  studio_url: string | null
  qa_bericht: AgentQaBericht | null
  analyst_bericht?: AgentAnalystBericht | null
  reparatur_versuche?: number | null
  fehler: string | null
  erstellt_am: string
  aktualisiert_am: string
  gestartet_am: string | null
  beendet_am: string | null
}

function normalisiereModell(raw: string | null | undefined): AgentLongformModell {
  if (raw === 'aktienduell') return 'aktienduell'
  if (raw === 'quarterly_earnings') return 'quarterly_earnings'
  return 'aktienanalyse'
}

function dbFehlerMeldung(prefix: string, errMsg: string): Error {
  if (/check constraint|youtube_agent_auftrag_typ_check|column .* does not exist|in the schema cache/i.test(errMsg)) {
    return new Error(
      `Schema-Upgrade für youtube_agent_auftrag erforderlich (${errMsg}). Bitte Migration 20261214120000_youtube_agent_longform_v2.sql in Supabase ausführen.`,
    )
  }
  if (/relation .* does not exist|could not find the table/i.test(errMsg)) {
    return new Error('Tabelle youtube_agent_auftrag fehlt noch. Bitte einmalig `npm run db:youtube-agent` ausführen.')
  }
  return new Error(`${prefix}: ${errMsg}`)
}

function zuAuftrag(z: Zeile): AgentAuftrag {
  return {
    id: z.id,
    woche: z.woche,
    geplantFuer: z.geplant_fuer,
    typ: normalisiereModell(z.typ),
    ticker: z.ticker,
    isin: z.isin,
    firmenname: z.firmenname,
    tickerB: z.ticker_b ?? null,
    isinB: z.isin_b ?? null,
    firmennameB: z.firmenname_b ?? null,
    thema: z.thema ?? '',
    hinweise: z.hinweise ?? '',
    quartal: z.quartal ?? null,
    startAm: z.start_am ?? null,
    wochentag: normalisiereWochentag(z.wochentag),
    uhrzeit: normalisiereUhrzeit(z.uhrzeit),
    zeitzone: z.zeitzone?.trim() || AGENT_STANDARD_ZEITZONE,
    privacy: z.privacy,
    publishConfig: z.publish_config ?? null,
    status: z.status,
    schritt: z.schritt,
    fortschritt: z.fortschritt,
    projektId: z.projekt_id,
    youtubeVideoId: z.youtube_video_id,
    youtubeUrl: z.youtube_url,
    studioUrl: z.studio_url,
    qaBericht: z.qa_bericht,
    analystBericht: z.analyst_bericht ?? null,
    reparaturVersuche: z.reparatur_versuche ?? 0,
    fehler: z.fehler,
    erstelltAm: z.erstellt_am,
    aktualisiertAm: z.aktualisiert_am,
    gestartetAm: z.gestartet_am,
    beendetAm: z.beendet_am,
  }
}

export async function listeAgentAuftraege(limit = 60): Promise<AgentAuftrag[]> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(TABELLE)
    .select('*')
    .eq('owner_user_id', owner)
    .order('erstellt_am', { ascending: false })
    .limit(limit)
  if (error) throw dbFehlerMeldung('Aufträge laden', error.message)
  return ((data ?? []) as Zeile[])
    .filter((z) => z.typ !== 'short')
    .map(zuAuftrag)
}

export async function holeAgentAuftrag(id: string): Promise<AgentAuftrag | null> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(TABELLE)
    .select('*')
    .eq('owner_user_id', owner)
    .eq('id', id)
    .maybeSingle()
  if (error) throw dbFehlerMeldung('Auftrag laden', error.message)
  if (!data) return null
  const z = data as Zeile
  return z.typ === 'short' ? null : zuAuftrag(z)
}

export async function listeLaufendeAgentAuftraege(): Promise<AgentAuftrag[]> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(TABELLE)
    .select('*')
    .eq('owner_user_id', owner)
    .eq('status', 'laeuft')
    .order('gestartet_am', { ascending: true })
    .limit(10)
  if (error) throw dbFehlerMeldung('Laufende Aufträge laden', error.message)
  return ((data ?? []) as Zeile[])
    .filter((z) => z.typ !== 'short')
    .map(zuAuftrag)
}

/**
 * Atomares Job-Claiming: setzt einen wartenden Auftrag exklusiv auf `laeuft`,
 * damit lokaler Worker, Cron und Inngest denselben Job niemals doppelt starten.
 */
export async function beansprucheAgentAuftrag(id: string, schritt = 'Starte autonomen Longform-Agenten…'): Promise<AgentAuftrag | null> {
  const owner = requireOwnerUserId()
  const jetzt = new Date().toISOString()
  const { data, error } = await createSupabaseAdmin()
    .from(TABELLE)
    .update({
      status: 'laeuft',
      schritt,
      fortschritt: 2,
      fehler: null,
      gestartet_am: jetzt,
      beendet_am: null,
      aktualisiert_am: jetzt,
    })
    .eq('owner_user_id', owner)
    .eq('id', id)
    .eq('status', 'wartend')
    .select('*')
    .maybeSingle()
  if (error) throw dbFehlerMeldung('Auftrag beanspruchen', error.message)
  return data ? zuAuftrag(data as Zeile) : null
}

export async function listeOffeneAgentAuftraege(): Promise<AgentAuftrag[]> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(TABELLE)
    .select('*')
    .eq('owner_user_id', owner)
    .eq('status', 'wartend')
    .order('erstellt_am', { ascending: true })
    .limit(40)
  if (error) throw dbFehlerMeldung('Offene Aufträge laden', error.message)
  return ((data ?? []) as Zeile[])
    .filter((z) => z.typ !== 'short')
    .map(zuAuftrag)
}

export async function listeFaelligeAgentAuftraege(jetzt: Date = new Date()): Promise<AgentAuftrag[]> {
  const offen = await listeOffeneAgentAuftraege()
  return offen
    .filter((a) => istAuftragFaellig(a, jetzt))
    .sort((a, b) => {
      if (a.startAm && b.startAm) return a.startAm.localeCompare(b.startAm)
      if (!a.startAm && b.startAm) return -1
      if (a.startAm && !b.startAm) return 1
      return a.erstelltAm.localeCompare(b.erstelltAm)
    })
}

export async function listeNaechsteGeplanteAuftraege(jetzt: Date = new Date()): Promise<AgentAuftrag[]> {
  const offen = await listeOffeneAgentAuftraege()
  return offen
    .filter((a) => !istAuftragFaellig(a, jetzt) && Boolean(a.startAm))
    .sort((a, b) => (a.startAm ?? '').localeCompare(b.startAm ?? ''))
}

export type NeuerAgentAuftragEingabe = {
  woche?: string | null
  geplantFuer?: string
  typ: AgentLongformModell
  ticker: string
  isin?: string | null
  firmenname?: string | null
  tickerB?: string | null
  isinB?: string | null
  firmennameB?: string | null
  thema?: string
  hinweise?: string
  quartal?: string | null
  startAm?: string | null
  wochentag?: AgentWochentag | string | null
  uhrzeit?: string | null
  zeitzone?: string | null
  privacy?: YoutubePrivacy
  publishConfig?: Partial<YoutubePublishSettings> | null
}

export function loeseZeitplanFuerEingabe(e: {
  geplantFuer?: string | null
  startAm?: string | null
  wochentag?: AgentWochentag | string | null
  uhrzeit?: string | null
  zeitzone?: string | null
}): {
  startAm: string | null
  wochentag: AgentWochentag | null
  uhrzeit: string | null
  zeitzone: string
  geplantFuer: string
  schritt: string
} {
  const zeitzone = e.zeitzone?.trim() || AGENT_STANDARD_ZEITZONE
  const wochentag = normalisiereWochentag(e.wochentag)
  const uhrzeit = normalisiereUhrzeit(e.uhrzeit)
  const explicitIso =
    e.startAm && Number.isFinite(Date.parse(e.startAm)) ? new Date(e.startAm).toISOString() : null

  if (wochentag && uhrzeit && !explicitIso) {
    const calc = berechneNaechstenStartIso({ wochentag, uhrzeit, zeitzone })
    return {
      startAm: calc.startAmIso,
      wochentag,
      uhrzeit,
      zeitzone,
      geplantFuer: e.geplantFuer?.trim() || calc.geplantFuerKurz,
      schritt: `Geplant für ${calc.anzeigeLabel} (${zeitzone})`,
    }
  }

  if (explicitIso) {
    const label = e.geplantFuer?.trim() || (wochentag && uhrzeit ? `${wochentag} · ${uhrzeit}` : 'Geplanter Start')
    return {
      startAm: explicitIso,
      wochentag,
      uhrzeit,
      zeitzone,
      geplantFuer: label,
      schritt: `Geplant für ${label}`,
    }
  }

  return {
    startAm: null,
    wochentag,
    uhrzeit,
    zeitzone,
    geplantFuer: e.geplantFuer?.trim() || 'Sofort',
    schritt: 'Startbereit — startet vollautomatisch',
  }
}

export async function legeAgentAuftraegeAn(eintraege: NeuerAgentAuftragEingabe[]): Promise<AgentAuftrag[]> {
  const owner = requireOwnerUserId()
  if (!eintraege.length) return []
  const rows = eintraege.map((e) => {
    const plan = loeseZeitplanFuerEingabe(e)
    return {
      owner_user_id: owner,
      woche: e.woche ?? null,
      geplant_fuer: plan.geplantFuer,
      typ: normalisiereModell(e.typ),
      ticker: e.ticker.trim().toUpperCase(),
      isin: e.isin?.trim().toUpperCase() || null,
      firmenname: e.firmenname?.trim() || null,
      ticker_b: e.tickerB?.trim().toUpperCase() || null,
      isin_b: e.isinB?.trim().toUpperCase() || null,
      firmenname_b: e.firmennameB?.trim() || null,
      thema: (e.thema ?? '').trim(),
      hinweise: (e.hinweise ?? '').trim(),
      quartal: e.quartal?.trim() || null,
      start_am: plan.startAm,
      wochentag: plan.wochentag,
      uhrzeit: plan.uhrzeit,
      zeitzone: plan.zeitzone,
      privacy: e.privacy === 'unlisted' || e.privacy === 'public' ? e.privacy : 'private',
      ...(e.publishConfig ? { publish_config: e.publishConfig } : {}),
      status: 'wartend',
      schritt: plan.schritt,
      fortschritt: 0,
      reparatur_versuche: 0,
    }
  })
  const { data, error } = await createSupabaseAdmin().from(TABELLE).insert(rows).select('*')
  if (error) throw dbFehlerMeldung('Aufträge anlegen', error.message)
  return ((data ?? []) as Zeile[]).map(zuAuftrag)
}

export async function aktualisiereAgentAuftrag(
  id: string,
  felder: Partial<{
    geplant_fuer: string
    thema: string
    hinweise: string
    quartal: string | null
    start_am: string | null
    wochentag: string | null
    uhrzeit: string | null
    zeitzone: string
    privacy: YoutubePrivacy
    publish_config: Partial<YoutubePublishSettings> | null
    status: AgentAuftragStatus
    schritt: string
    fortschritt: number
    firmenname: string | null
    isin: string | null
    firmenname_b: string | null
    isin_b: string | null
    projekt_id: string | null
    youtube_video_id: string | null
    youtube_url: string | null
    studio_url: string | null
    qa_bericht: AgentQaBericht | null
    analyst_bericht: AgentAnalystBericht | null
    reparatur_versuche: number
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
  if (error) throw dbFehlerMeldung('Auftrag aktualisieren', error.message)
  return zuAuftrag(data as Zeile)
}

export async function istAgentAuftragNochAktiv(id: string): Promise<boolean> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(TABELLE)
    .select('status')
    .eq('owner_user_id', owner)
    .eq('id', id)
    .maybeSingle()
  if (error || !data) return false
  return (data as { status?: string }).status === 'laeuft'
}

export async function stoppeAgentAuftrag(id: string): Promise<AgentAuftrag> {
  const owner = requireOwnerUserId()
  const nowIso = new Date().toISOString()
  const supabase = createSupabaseAdmin()
  const { data, error } = await supabase
    .from(TABELLE)
    .update({
      status: 'fehler',
      schritt: 'Produktion manuell gestoppt',
      fehler: AGENT_MANUELL_GESTOPPT_TEXT,
      beendet_am: nowIso,
      aktualisiert_am: nowIso,
    })
    .eq('owner_user_id', owner)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw dbFehlerMeldung('Auftrag stoppen', error.message)

  await entferneAgentCheckpointBestEffort(owner, id)
  await supabase
    .from(HEARTBEAT_TABELLE)
    .update({ current_job_id: null, updated_at: nowIso })
    .eq('owner_user_id', owner)
    .eq('current_job_id', id)
    .then(() => undefined, () => undefined)

  return zuAuftrag(data as Zeile)
}

export async function planeAutomatischenRetryOderFehler(opts: {
  auftrag: AgentAuftrag
  fehler: string
  istQaStopp?: boolean
  maxAutoRetries?: number
}): Promise<'retry_geplant' | 'qa_fehler' | 'fehler'> {
  if (istManuellGestoppt({ status: 'fehler', fehler: opts.fehler })) {
    return 'fehler'
  }
  const aktuell = await holeAgentAuftrag(opts.auftrag.id).catch(() => null)
  if (istManuellGestoppt(aktuell)) {
    return 'fehler'
  }
  const maxRetries = opts.maxAutoRetries ?? 4
  const versuche = opts.auftrag.reparaturVersuche ?? 0
  if (!opts.istQaStopp && istTransienterAgentFehler(opts.fehler) && versuche < maxRetries) {
    const neuVersuch = versuche + 1
    const delayMin = [2, 4, 8, 15][Math.min(3, versuche)] ?? 10
    const naechsterStartIso = new Date(Date.now() + delayMin * 60_000).toISOString()
    await aktualisiereAgentAuftrag(opts.auftrag.id, {
      status: 'wartend',
      start_am: naechsterStartIso,
      reparatur_versuche: neuVersuch,
      schritt: `Auto-Retry in ${delayMin} Min (Versuch ${neuVersuch}/${maxRetries}) nach temporärem Fehler`,
      fehler: opts.fehler.slice(0, 500),
      beendet_am: null,
    })
    return 'retry_geplant'
  }

  const endStatus: 'qa_fehler' | 'fehler' = opts.istQaStopp ? 'qa_fehler' : 'fehler'
  await aktualisiereAgentAuftrag(opts.auftrag.id, {
    status: endStatus,
    fehler: opts.fehler.slice(0, 1000),
    beendet_am: new Date().toISOString(),
  })
  return endStatus
}

export async function loescheAgentAuftrag(id: string): Promise<void> {
  const owner = requireOwnerUserId()
  const { error } = await createSupabaseAdmin().from(TABELLE).delete().eq('owner_user_id', owner).eq('id', id)
  if (error) throw dbFehlerMeldung('Auftrag löschen', error.message)
  await entferneAgentCheckpointBestEffort(owner, id)
}

/**
 * Stellt hängende Jobs (`status = 'laeuft'`, kein Heartbeat seit > `staleMinuten`) automatisch wieder her.
 */
export async function stelleHaengendeAuftraegeWiederHer(staleMinuten = 25): Promise<number> {
  const owner = requireOwnerUserId()
  const cutoffIso = new Date(Date.now() - staleMinuten * 60_000).toISOString()
  const { data, error } = await createSupabaseAdmin()
    .from(TABELLE)
    .select('*')
    .eq('owner_user_id', owner)
    .eq('status', 'laeuft')
    .lt('aktualisiert_am', cutoffIso)
  if (error || !data?.length) return 0

  let recovered = 0
  for (const row of data as Zeile[]) {
    const versuche = row.reparatur_versuche ?? 0
    if (versuche < 4) {
      await aktualisiereAgentAuftrag(row.id, {
        status: 'wartend',
        schritt: `Automatische Wiederaufnahme nach Timeout (Versuch ${versuche + 1}/4)…`,
        fortschritt: Math.max(0, row.fortschritt),
        reparatur_versuche: versuche + 1,
        fehler: null,
        gestartet_am: null,
      }).catch(() => undefined)
      recovered += 1
    } else {
      await aktualisiereAgentAuftrag(row.id, {
        status: 'fehler',
        fehler: `Job hing länger als ${staleMinuten} Min. ohne Fortschritt (nach 4 Auto-Retries gestoppt).`,
        beendet_am: new Date().toISOString(),
      }).catch(() => undefined)
    }
  }
  return recovered
}

/**
 * Reaktiviert ältere `fehler`-Aufträge mit rein transientem Fehler (z. B. JSON-/API-/Netzwerk-Abbruch
 * vor einem Deploy) sowie `qa_fehler`-Abbrüche vom Script-Critic nach dem Critic-Upgrade.
 * Harte fachliche/Daten-Audit-/Auth-Fehler werden niemals automatisch neu gestartet.
 */
export async function stelleTransienteFehlerAuftraegeWiederHer(minAlterMinuten = 2, maxAutoRetries = 4): Promise<number> {
  const owner = requireOwnerUserId()
  const cutoffIso = new Date(Date.now() - minAlterMinuten * 60_000).toISOString()
  const { data, error } = await createSupabaseAdmin()
    .from(TABELLE)
    .select('*')
    .eq('owner_user_id', owner)
    .in('status', ['fehler', 'qa_fehler'])
    .lt('aktualisiert_am', cutoffIso)
    .order('aktualisiert_am', { ascending: true })
    .limit(10)
  if (error || !data?.length) return 0

  let recovered = 0
  for (const row of data as Zeile[]) {
    if (row.typ === 'short') continue
    const versuche = row.reparatur_versuche ?? 0
    if (!row.fehler) continue
    if (istManuellGestoppt(row)) continue

    if (row.status === 'qa_fehler') {
      if (!/QA gestoppt — (?:Duel |Earnings )?Script-Critic/i.test(row.fehler)) continue
      if (versuche >= 2) continue
      await aktualisiereAgentAuftrag(row.id, {
        status: 'wartend',
        start_am: new Date().toISOString(),
        schritt: `Automatische Selbstkorrektur (Script-Critic Upgrade, Versuch ${versuche + 1}/2)…`,
        fortschritt: Math.max(0, row.fortschritt),
        reparatur_versuche: versuche + 1,
        fehler: null,
        gestartet_am: null,
        beendet_am: null,
      }).catch(() => undefined)
      recovered += 1
      continue
    }

    if (versuche >= maxAutoRetries) continue
    if (/QA gestoppt|QA vorab gestoppt|Daten-Audit blockiert/i.test(row.fehler)) continue
    if (!istTransienterAgentFehler(row.fehler)) continue

    await aktualisiereAgentAuftrag(row.id, {
      status: 'wartend',
      start_am: new Date().toISOString(),
      schritt: `Automatische Selbstheilung nach temporärem Fehler (Versuch ${versuche + 1}/${maxAutoRetries})…`,
      fortschritt: Math.max(0, row.fortschritt),
      reparatur_versuche: versuche + 1,
      fehler: null,
      gestartet_am: null,
      beendet_am: null,
    }).catch(() => undefined)
    recovered += 1
  }
  return recovered
}

export async function aktualisiereWorkerHeartbeat(opts: {
  mode: string
  currentJobId?: string | null
  hostname?: string | null
}): Promise<void> {
  const owner = requireOwnerUserId()
  const nowIso = new Date().toISOString()
  await createSupabaseAdmin()
    .from(HEARTBEAT_TABELLE)
    .upsert(
      {
        owner_user_id: owner,
        last_seen_am: nowIso,
        mode: opts.mode,
        current_job_id: opts.currentJobId ?? null,
        hostname: opts.hostname ?? null,
        updated_at: nowIso,
      },
      { onConflict: 'owner_user_id' },
    )
    .then(() => undefined, () => undefined)
}

export async function leseWorkerHeartbeat(): Promise<AgentWorkerHeartbeat | null> {
  const owner = requireOwnerUserId()
  try {
    const { data, error } = await createSupabaseAdmin()
      .from(HEARTBEAT_TABELLE)
      .select('*')
      .eq('owner_user_id', owner)
      .maybeSingle()
    if (error || !data) return null
    const row = data as {
      last_seen_am: string
      mode: string
      current_job_id: string | null
      hostname: string | null
    }
    const sekundenHer = Math.max(0, Math.round((Date.now() - Date.parse(row.last_seen_am)) / 1000))
    return {
      lastSeenAm: row.last_seen_am,
      mode: row.mode,
      currentJobId: row.current_job_id,
      hostname: row.hostname,
      online: Number.isFinite(sekundenHer) && sekundenHer <= 90,
      sekundenHer: Number.isFinite(sekundenHer) ? sekundenHer : 9999,
    }
  } catch {
    return null
  }
}
