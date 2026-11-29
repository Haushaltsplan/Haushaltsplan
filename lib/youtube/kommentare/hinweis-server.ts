/** Neue Kommentar-Entwürfe merken und an Laptop (Web Push) sowie Geräte-Abfragen verteilen. */
import 'server-only'

import { sendNotification, setVapidDetails } from 'web-push'
import { requireOwnerUserId } from '@/lib/request-owner'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
import type { KommentarHinweis } from '@/lib/youtube/kommentare/types'

const HINWEIS = 'youtube_kommentar_hinweis'
const GERAET = 'youtube_kommentar_geraet'
const LAUF = 'youtube_kommentar_lauf'
const LAUF_SPERRE_MS = 8 * 60_000

type GeraetZeile = {
  id: string
  owner_user_id: string
  art: string
  push_json: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null
  gemeldete_ids: string[] | null
}

type HinweisZeile = {
  video_id: string
  titel: string
  kanal_name: string | null
  erstellt_am: string
}

function dbFehler(aktion: string, message: string): never {
  if (/youtube_kommentar_|does not exist|schema cache|could not find the table/i.test(message)) {
    throw new Error('Tabellen für YouTube-Kommentare fehlen. Migration ausführen: npm run db:youtube-kommentare')
  }
  throw new Error(`${aktion}: ${message}`)
}

function hinweisAus(z: HinweisZeile): KommentarHinweis {
  return { videoId: z.video_id, titel: z.titel, kanalName: z.kanal_name || 'Kanal' }
}

export async function beansprucheLauf(): Promise<boolean> {
  const owner = requireOwnerUserId()
  const admin = createSupabaseAdmin()
  const { data, error } = await admin.from(LAUF).select('lauf_seit').eq('owner_user_id', owner).maybeSingle()
  if (error) dbFehler('Lauf lesen', error.message)
  const seit = data?.lauf_seit ? Date.parse(String(data.lauf_seit)) : 0
  if (seit && Date.now() - seit < LAUF_SPERRE_MS) return false
  const { error: schreib } = await admin.from(LAUF).upsert({
    owner_user_id: owner,
    lauf_seit: new Date().toISOString(),
  })
  if (schreib) dbFehler('Lauf sperren', schreib.message)
  return true
}

export async function beendeLauf(): Promise<void> {
  const owner = requireOwnerUserId()
  const { error } = await createSupabaseAdmin().from(LAUF).upsert({
    owner_user_id: owner,
    letzter_lauf: new Date().toISOString(),
    lauf_seit: null,
  })
  if (error) dbFehler('Lauf beenden', error.message)
}

export async function letzterLaufIso(): Promise<string | null> {
  const owner = requireOwnerUserId()
  const { data, error } = await createSupabaseAdmin()
    .from(LAUF)
    .select('letzter_lauf')
    .eq('owner_user_id', owner)
    .maybeSingle()
  if (error) dbFehler('Lauf lesen', error.message)
  return data?.letzter_lauf ? String(data.letzter_lauf) : null
}

export async function merkeHinweise(videos: KommentarHinweis[]): Promise<void> {
  if (!videos.length) return
  const owner = requireOwnerUserId()
  const admin = createSupabaseAdmin()
  const ids = videos.map((v) => v.videoId)
  const vorhanden = await admin.from(HINWEIS).select('video_id').eq('owner_user_id', owner).in('video_id', ids)
  if (vorhanden.error) dbFehler('Hinweise lesen', vorhanden.error.message)
  const da = new Set(((vorhanden.data ?? []) as Array<{ video_id: string }>).map((z) => z.video_id))
  const neu = videos.filter((v) => !da.has(v.videoId))
  if (!neu.length) return
  const { error } = await admin.from(HINWEIS).insert(
    neu.map((v) => ({
      owner_user_id: owner,
      video_id: v.videoId,
      kanal_name: v.kanalName,
      titel: v.titel.slice(0, 300),
    })),
  )
  if (error) dbFehler('Hinweise speichern', error.message)
  await sendeWebPush(owner, neu)
}

export async function ladeHinweise(limit = 20): Promise<KommentarHinweis[]> {
  const owner = requireOwnerUserId()
  const seit = new Date(Date.now() - 7 * 24 * 3600_000).toISOString()
  const { data, error } = await createSupabaseAdmin()
    .from(HINWEIS)
    .select('video_id, titel, kanal_name, erstellt_am')
    .eq('owner_user_id', owner)
    .gte('erstellt_am', seit)
    .order('erstellt_am', { ascending: false })
    .limit(limit)
  if (error) dbFehler('Hinweise laden', error.message)
  return ((data ?? []) as HinweisZeile[]).map(hinweisAus)
}

export async function speichereGeraet(werte: {
  token: string
  art: 'web' | 'android'
  push: unknown | null
}): Promise<void> {
  const owner = requireOwnerUserId()
  const token = werte.token.trim()
  if (token.length < 16 || token.length > 120) throw new Error('Gerätetoken ungültig.')
  const { error } = await createSupabaseAdmin().from(GERAET).upsert(
    {
      owner_user_id: owner,
      token,
      art: werte.art,
      push_json: werte.art === 'web' ? werte.push : null,
      aktualisiert_am: new Date().toISOString(),
    },
    { onConflict: 'token' },
  )
  if (error) dbFehler('Gerät speichern', error.message)
}

export async function geraetAusToken(token: string): Promise<{ id: string; ownerUserId: string } | null> {
  const { data, error } = await createSupabaseAdmin()
    .from(GERAET)
    .select('id, owner_user_id')
    .eq('token', token)
    .maybeSingle()
  if (error) dbFehler('Gerät lesen', error.message)
  if (!data) return null
  const z = data as { id: string; owner_user_id: string }
  return { id: z.id, ownerUserId: z.owner_user_id }
}

export async function ungemeldeteHinweise(geraetId: string): Promise<KommentarHinweis[]> {
  const admin = createSupabaseAdmin()
  const geraet = await admin.from(GERAET).select('owner_user_id, gemeldete_ids').eq('id', geraetId).maybeSingle()
  if (geraet.error) dbFehler('Gerät lesen', geraet.error.message)
  if (!geraet.data) return []
  const zeile = geraet.data as { owner_user_id: string; gemeldete_ids: string[] | null }
  const gemeldet = new Set(zeile.gemeldete_ids ?? [])
  const seit = new Date(Date.now() - 7 * 24 * 3600_000).toISOString()
  const { data, error } = await admin
    .from(HINWEIS)
    .select('video_id, titel, kanal_name, erstellt_am')
    .eq('owner_user_id', zeile.owner_user_id)
    .gte('erstellt_am', seit)
    .order('erstellt_am', { ascending: false })
    .limit(20)
  if (error) dbFehler('Hinweise laden', error.message)
  return ((data ?? []) as HinweisZeile[])
    .filter((z) => !gemeldet.has(z.video_id))
    .slice(0, 8)
    .map(hinweisAus)
}

export async function quittiereHinweise(geraetId: string, videoIds: string[]): Promise<void> {
  const ids = [...new Set(videoIds.map((id) => id.trim()).filter(Boolean))].slice(0, 30)
  if (!ids.length) return
  const admin = createSupabaseAdmin()
  const { data, error } = await admin.from(GERAET).select('gemeldete_ids').eq('id', geraetId).maybeSingle()
  if (error) dbFehler('Gerät lesen', error.message)
  const bisher = ((data as { gemeldete_ids?: string[] } | null)?.gemeldete_ids ?? []).filter(Boolean)
  const vereint = [...new Set([...bisher, ...ids])].slice(-200)
  const { error: schreib } = await admin
    .from(GERAET)
    .update({ gemeldete_ids: vereint, aktualisiert_am: new Date().toISOString() })
    .eq('id', geraetId)
  if (schreib) dbFehler('Hinweise quittieren', schreib.message)
}

export function vapidPublicKey(): string | null {
  const key = process.env.VAPID_PUBLIC_KEY?.trim()
  return key || null
}

async function sendeWebPush(owner: string, videos: KommentarHinweis[]): Promise<void> {
  const pub = process.env.VAPID_PUBLIC_KEY?.trim()
  const priv = process.env.VAPID_PRIVATE_KEY?.trim()
  if (!pub || !priv || !videos.length) return
  const mail = (process.env.APP_ALLOWED_EMAILS || '').split(/[,;\s]+/).find(Boolean)
  setVapidDetails(mail ? `mailto:${mail}` : 'mailto:omnia@localhost', pub, priv)
  const { data, error } = await createSupabaseAdmin()
    .from(GERAET)
    .select('id, push_json')
    .eq('owner_user_id', owner)
    .eq('art', 'web')
    .not('push_json', 'is', null)
  if (error || !data?.length) return
  const titel = videos.length === 1 ? 'Neuer Kommentar-Entwurf' : `${videos.length} neue Kommentar-Entwürfe`
  const body = videos
    .slice(0, 3)
    .map((v) => `${v.kanalName}: ${v.titel}`)
    .join('\n')
  const payload = JSON.stringify({
    title: titel,
    body,
    url: '/youtube?modus=kommentare',
    tag: 'yt-kommentare',
  })
  for (const zeile of data as GeraetZeile[]) {
    const sub = zeile.push_json
    if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) continue
    try {
      await sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } },
        payload,
      )
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode
      if (status === 404 || status === 410) {
        await createSupabaseAdmin().from(GERAET).update({ push_json: null }).eq('id', zeile.id)
      }
    }
  }
}
