/** Kanäle und verarbeitete Videos in Supabase. Service Role, immer mit owner_user_id. */
import 'server-only'

import { requireOwnerUserId } from '@/lib/request-owner'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
import { KOMMENTAR_HANDLE_ERSETZEN, KOMMENTAR_KANAL_HANDLES } from '@/lib/youtube/kommentare/handles'
import type {
  KommentarAnsicht,
  KommentarEntwurfKey,
  KommentarEntwuerfe,
  KommentarGepostet,
  KommentarKanal,
  KommentarStatusSichtbar,
  KommentarVideo,
} from '@/lib/youtube/kommentare/types'

const KANAL = 'youtube_kommentar_kanal'
const VIDEO = 'youtube_kommentar_video'

type KanalZeile = {
  id: string
  handle: string
  channel_id: string | null
  playlist_id: string | null
  kanal_name: string | null
  initial_sync_am: string | null
  letzter_fehler: string | null
}

type VideoZeile = {
  id: string
  kanal_id: string | null
  video_id: string
  kanal_name: string | null
  titel: string
  beschreibung: string | null
  veroeffentlicht_am: string | null
  status: string
  quelle: string | null
  entwuerfe: KommentarEntwuerfe | null
  fehler: string | null
  versuche: number
}

export type GespeicherterKanal = KommentarKanal

export type Wiederholung = {
  videoId: string
  kanalId: string | null
  kanalName: string | null
  titel: string
  beschreibung: string
  veroeffentlichtAm: string | null
  versuche: number
}

function dbFehler(aktion: string, message: string): never {
  if (/youtube_kommentar_|does not exist|schema cache|could not find the table/i.test(message)) {
    throw new Error('Tabellen für YouTube-Kommentare fehlen. Migration ausführen: npm run db:youtube-kommentare')
  }
  throw new Error(`${aktion}: ${message}`)
}

function kanalAus(z: KanalZeile): GespeicherterKanal {
  return {
    id: z.id,
    handle: z.handle,
    channelId: z.channel_id,
    playlistId: z.playlist_id,
    kanalName: z.kanal_name,
    initialSyncAm: z.initial_sync_am,
    letzterFehler: z.letzter_fehler,
  }
}

function videoAus(z: VideoZeile): KommentarVideo | null {
  if (z.status !== 'offen' && z.status !== 'kommentiert' && z.status !== 'ignoriert') return null
  const quelle = z.quelle === 'transkript' || z.quelle === 'rss' ? z.quelle : null
  return {
    id: z.id,
    videoId: z.video_id,
    kanalName: z.kanal_name,
    titel: z.titel,
    veroeffentlichtAm: z.veroeffentlicht_am,
    status: z.status,
    quelle,
    entwuerfe: z.entwuerfe,
    fehler: z.fehler,
    url: `https://youtu.be/${z.video_id}`,
  }
}

/** Fehl-Handles umbenennen und die alte Channel-Auflösung verwerfen, damit der nächste Lauf den echten Feed liest. */
async function ersetzeFalscheHandles(owner: string, zeilen: KanalZeile[]): Promise<void> {
  const admin = createSupabaseAdmin()
  const nachHandle = new Map(zeilen.map((z) => [z.handle, z]))
  for (const [alt, neu] of Object.entries(KOMMENTAR_HANDLE_ERSETZEN)) {
    const altZeile = nachHandle.get(alt)
    if (!altZeile) continue
    if (nachHandle.has(neu)) {
      const { error } = await admin.from(KANAL).delete().eq('owner_user_id', owner).eq('id', altZeile.id)
      if (error) dbFehler('Fehl-Handle entfernen', error.message)
      continue
    }
    const { error } = await admin
      .from(KANAL)
      .update({
        handle: neu,
        channel_id: null,
        playlist_id: null,
        kanal_name: null,
        initial_sync_am: null,
        letzter_fehler: null,
        aktualisiert_am: new Date().toISOString(),
      })
      .eq('owner_user_id', owner)
      .eq('id', altZeile.id)
    if (error) dbFehler('Handle korrigieren', error.message)
    nachHandle.set(neu, altZeile)
  }
}

export async function stelleKanaeleSicher(): Promise<GespeicherterKanal[]> {
  const owner = requireOwnerUserId()
  const admin = createSupabaseAdmin()
  const { data, error } = await admin.from(KANAL).select('*').eq('owner_user_id', owner)
  if (error) dbFehler('Kanäle laden', error.message)
  await ersetzeFalscheHandles(owner, (data ?? []) as KanalZeile[])
  const nachErsetzen = await admin.from(KANAL).select('handle').eq('owner_user_id', owner)
  if (nachErsetzen.error) dbFehler('Kanäle laden', nachErsetzen.error.message)
  const vorhanden = new Set(((nachErsetzen.data ?? []) as Array<{ handle: string }>).map((z) => z.handle))
  const fehlend = KOMMENTAR_KANAL_HANDLES.filter((handle) => !vorhanden.has(handle))
  if (fehlend.length) {
    const { error: insertFehler } = await admin.from(KANAL).insert(
      fehlend.map((handle) => ({ owner_user_id: owner, handle })),
    )
    if (insertFehler && !/duplicate/i.test(insertFehler.message)) dbFehler('Kanäle anlegen', insertFehler.message)
  }
  const neu = await admin.from(KANAL).select('*').eq('owner_user_id', owner)
  if (neu.error) dbFehler('Kanäle laden', neu.error.message)
  const reihe = new Map<string, number>(KOMMENTAR_KANAL_HANDLES.map((h, i) => [h, i]))
  return ((neu.data ?? []) as KanalZeile[])
    .sort((a, b) => (reihe.get(a.handle) ?? 99) - (reihe.get(b.handle) ?? 99) || a.handle.localeCompare(b.handle))
    .map(kanalAus)
}

export async function speichereKanalAufloesung(
  id: string,
  werte: { channelId: string; playlistId: string; kanalName?: string | null },
): Promise<void> {
  const owner = requireOwnerUserId()
  const { error } = await createSupabaseAdmin()
    .from(KANAL)
    .update({
      channel_id: werte.channelId,
      playlist_id: werte.playlistId,
      ...(werte.kanalName ? { kanal_name: werte.kanalName } : {}),
      letzter_fehler: null,
      aktualisiert_am: new Date().toISOString(),
    })
    .eq('owner_user_id', owner)
    .eq('id', id)
  if (error) dbFehler('Kanal speichern', error.message)
}

export async function speichereKanalFehler(id: string, fehler: string): Promise<void> {
  const owner = requireOwnerUserId()
  const { error } = await createSupabaseAdmin()
    .from(KANAL)
    .update({ letzter_fehler: fehler.slice(0, 300), aktualisiert_am: new Date().toISOString() })
    .eq('owner_user_id', owner)
    .eq('id', id)
  if (error) dbFehler('Kanalfehler speichern', error.message)
}

export async function markiereInitialSync(id: string, kanalName: string | null): Promise<void> {
  const owner = requireOwnerUserId()
  const { error } = await createSupabaseAdmin()
    .from(KANAL)
    .update({
      initial_sync_am: new Date().toISOString(),
      ...(kanalName ? { kanal_name: kanalName } : {}),
      letzter_fehler: null,
      aktualisiert_am: new Date().toISOString(),
    })
    .eq('owner_user_id', owner)
    .eq('id', id)
  if (error) dbFehler('Erstsync speichern', error.message)
}

export async function bekannteVideoIds(videoIds: string[]): Promise<Set<string>> {
  const owner = requireOwnerUserId()
  const bekannt = new Set<string>()
  for (let i = 0; i < videoIds.length; i += 100) {
    const scheibe = videoIds.slice(i, i + 100)
    if (!scheibe.length) continue
    const { data, error } = await createSupabaseAdmin()
      .from(VIDEO)
      .select('video_id')
      .eq('owner_user_id', owner)
      .in('video_id', scheibe)
    if (error) dbFehler('Videos prüfen', error.message)
    for (const z of (data ?? []) as Array<{ video_id: string }>) bekannt.add(z.video_id)
  }
  return bekannt
}

export async function speichereGesehen(
  kanalId: string,
  kanalName: string | null,
  videos: Array<{ videoId: string; titel: string; beschreibung: string; veroeffentlichtAm: string | null }>,
): Promise<void> {
  if (!videos.length) return
  const owner = requireOwnerUserId()
  const jetzt = new Date().toISOString()
  const { error } = await createSupabaseAdmin()
    .from(VIDEO)
    .upsert(
      videos.map((v) => ({
        owner_user_id: owner,
        kanal_id: kanalId,
        video_id: v.videoId,
        kanal_name: kanalName,
        titel: v.titel.slice(0, 300),
        beschreibung: v.beschreibung.slice(0, 1500) || null,
        veroeffentlicht_am: v.veroeffentlichtAm,
        status: 'gesehen',
        versuche: 0,
        aktualisiert_am: jetzt,
      })),
      { onConflict: 'owner_user_id,video_id', ignoreDuplicates: true },
    )
  if (error) dbFehler('Gesehene Videos speichern', error.message)
}

export async function speichereAnalyse(werte: {
  kanalId: string | null
  videoId: string
  kanalName: string | null
  titel: string
  beschreibung: string
  veroeffentlichtAm: string | null
  quelle: 'transkript' | 'rss' | null
  entwuerfe: KommentarEntwuerfe | null
  modell: string | null
  fehler: string | null
  versuche: number
}): Promise<void> {
  const owner = requireOwnerUserId()
  const { error } = await createSupabaseAdmin()
    .from(VIDEO)
    .upsert(
      {
        owner_user_id: owner,
        kanal_id: werte.kanalId,
        video_id: werte.videoId,
        kanal_name: werte.kanalName,
        titel: werte.titel.slice(0, 300),
        beschreibung: werte.beschreibung.slice(0, 1500) || null,
        veroeffentlicht_am: werte.veroeffentlichtAm,
        status: 'offen',
        quelle: werte.quelle,
        entwuerfe: werte.entwuerfe,
        modell: werte.modell,
        fehler: werte.fehler ? werte.fehler.slice(0, 400) : null,
        versuche: werte.versuche,
        aktualisiert_am: new Date().toISOString(),
      },
      { onConflict: 'owner_user_id,video_id' },
    )
  if (error) dbFehler('Analyse speichern', error.message)
}

export async function ladeWiederholungen(): Promise<Wiederholung[]> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(VIDEO)
    .select('kanal_id, video_id, kanal_name, titel, beschreibung, veroeffentlicht_am, versuche')
    .eq('owner_user_id', owner)
    .eq('status', 'offen')
    .is('entwuerfe', null)
    .lt('versuche', 3)
    .order('veroeffentlicht_am', { ascending: false })
    .limit(8)
  if (error) dbFehler('Wiederholungen laden', error.message)
  return ((data ?? []) as VideoZeile[]).map((z) => ({
    videoId: z.video_id,
    kanalId: z.kanal_id,
    kanalName: z.kanal_name,
    titel: z.titel,
    beschreibung: z.beschreibung ?? '',
    veroeffentlichtAm: z.veroeffentlicht_am,
    versuche: z.versuche ?? 0,
  }))
}

export async function ladeKommentarAnsicht(): Promise<KommentarAnsicht> {
  const owner = requireOwnerUserId()
  const admin = createSupabaseAdmin()
  const kanaele = await stelleKanaeleSicher()
  const videos = await admin
    .from(VIDEO)
    .select('id, video_id, kanal_name, titel, veroeffentlicht_am, status, quelle, entwuerfe, fehler')
    .eq('owner_user_id', owner)
    .in('status', ['offen', 'kommentiert', 'ignoriert'])
    .order('veroeffentlicht_am', { ascending: false })
    .limit(80)
  if (videos.error) dbFehler('Videos laden', videos.error.message)
  const gesehen = await admin
    .from(VIDEO)
    .select('id', { count: 'exact', head: true })
    .eq('owner_user_id', owner)
    .eq('status', 'gesehen')
  if (gesehen.error) dbFehler('Gesehene zählen', gesehen.error.message)
  return {
    kanaele,
    videos: ((videos.data ?? []) as VideoZeile[]).flatMap((z) => {
      const v = videoAus(z)
      return v ? [v] : []
    }),
    gesehenAnzahl: gesehen.count ?? 0,
  }
}

export async function setzeKommentarStatus(videoId: string, status: KommentarStatusSichtbar): Promise<void> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(VIDEO)
    .update({ status, aktualisiert_am: new Date().toISOString() })
    .eq('owner_user_id', owner)
    .eq('video_id', videoId)
    .neq('status', 'gesehen')
    .select('id')
  if (error) dbFehler('Status speichern', error.message)
  if (!data?.length) throw new Error('Video nicht gefunden.')
}

export async function ladeZuletztGeposteteVarianten(limit = 6): Promise<KommentarEntwurfKey[]> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(VIDEO)
    .select('entwuerfe')
    .eq('owner_user_id', owner)
    .eq('status', 'kommentiert')
    .order('aktualisiert_am', { ascending: false })
    .limit(limit)
  if (error) dbFehler('Letzte Varianten laden', error.message)
  const out: KommentarEntwurfKey[] = []
  for (const row of (data ?? []) as Array<{ entwuerfe: KommentarEntwuerfe | null }>) {
    const key = row.entwuerfe?.posted?.variantKey ?? row.entwuerfe?.recommended_key
    if (key === 'moat_insight' || key === 'risk_counterpoint' || key === 'concise_takeaway') {
      out.push(key)
    }
  }
  return out
}

export async function ladeKommentarVideo(videoId: string): Promise<KommentarVideo | null> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(VIDEO)
    .select('id, video_id, kanal_name, titel, veroeffentlicht_am, status, quelle, entwuerfe, fehler')
    .eq('owner_user_id', owner)
    .eq('video_id', videoId)
    .maybeSingle()
  if (error) dbFehler('Video laden', error.message)
  if (!data) return null
  return videoAus(data as VideoZeile)
}

export async function speichereGepostetenKommentar(
  videoId: string,
  gepostet: KommentarGepostet,
): Promise<KommentarVideo> {
  const owner = requireOwnerUserId()
  const admin = createSupabaseAdmin()
  const { data: existingRow, error: readErr } = await admin
    .from(VIDEO)
    .select('id, video_id, kanal_name, titel, veroeffentlicht_am, status, quelle, entwuerfe, fehler')
    .eq('owner_user_id', owner)
    .eq('video_id', videoId)
    .maybeSingle()
  if (readErr) dbFehler('Video laden', readErr.message)
  const zeile = existingRow as VideoZeile | null
  if (!zeile) throw new Error('Video nicht gefunden.')

  const nextEntwuerfe: KommentarEntwuerfe = {
    moat_insight: zeile.entwuerfe?.moat_insight ?? '',
    risk_counterpoint: zeile.entwuerfe?.risk_counterpoint ?? '',
    concise_takeaway: zeile.entwuerfe?.concise_takeaway ?? '',
    ...(zeile.entwuerfe?.recommended_key ? { recommended_key: zeile.entwuerfe.recommended_key } : {}),
    ...(zeile.entwuerfe?.recommended_reason ? { recommended_reason: zeile.entwuerfe.recommended_reason } : {}),
    posted: gepostet,
  }

  const { data: updated, error: updErr } = await admin
    .from(VIDEO)
    .update({
      status: 'kommentiert',
      entwuerfe: nextEntwuerfe,
      fehler: null,
      aktualisiert_am: new Date().toISOString(),
    })
    .eq('owner_user_id', owner)
    .eq('video_id', videoId)
    .select('id, video_id, kanal_name, titel, veroeffentlicht_am, status, quelle, entwuerfe, fehler')
    .maybeSingle()
  if (updErr) dbFehler('Kommentar speichern', updErr.message)
  const video = updated ? videoAus(updated as VideoZeile) : null
  if (!video) throw new Error('Aktualisiertes Video konnte nicht gelesen werden.')
  return video
}
