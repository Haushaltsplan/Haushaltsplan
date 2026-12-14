/**
 * Offizieller Kommentar-Versand über YouTube Data API v3 (`commentThreads.insert`).
 * Nutzt ausschließlich vom Nutzer autorisiertes OAuth (`youtube.force-ssl`) — kein Browser-Bot,
 * setzt den Status nach erfolgreichem Versand automatisch auf `kommentiert`.
 */
import 'server-only'

import { ladeKommentarVideo, speichereGepostetenKommentar } from '@/lib/youtube/kommentare/db-server'
import { KOMMENTAR_ENTWURF_KEYS } from '@/lib/youtube/kommentare/entwurf'
import type { KommentarEntwurfKey, KommentarGepostet, KommentarVideo } from '@/lib/youtube/kommentare/types'
import { frischesYoutubeAccessToken } from '@/lib/youtube/youtube-oauth-server'

const YT_COMMENTS_URL = 'https://www.googleapis.com/youtube/v3/commentThreads?part=snippet'
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/

function uebersetzeYoutubeKommentarFehler(status: number, rawBody: string): string {
  const low = rawBody.toLowerCase()
  if (low.includes('commentsdisabled') || low.includes('disabled comments')) {
    return 'Für dieses Video sind Kommentare auf YouTube deaktiviert.'
  }
  if (low.includes('quotaexceeded')) {
    return 'YouTube API-Tageskontingent erreicht — bitte später oder manuell kommentieren.'
  }
  if (status === 403 || low.includes('insufficientpermissions') || low.includes('forbidden')) {
    return 'YouTube-Berechtigung fehlt (bitte YouTube einmal neu verbinden, damit der Kommentar-Scope aktiv ist).'
  }
  if (status === 404 || low.includes('videonotfound')) {
    return 'Video wurde auf YouTube nicht gefunden oder ist privat.'
  }
  if (status === 401) {
    return 'YouTube-OAuth-Token abgelaufen — bitte YouTube neu verbinden.'
  }
  let detail = ''
  try {
    const parsed = JSON.parse(rawBody) as { error?: { message?: string } }
    detail = parsed.error?.message?.trim() ?? ''
  } catch {
    /* Rohtext als Fallback */
  }
  return `YouTube Kommentar-API fehlgeschlagen (${status})${detail ? `: ${detail.slice(0, 180)}` : '.'}`
}

export async function posteYoutubeKommentar(opts: {
  ownerUserId: string
  videoId: string
  variantKey: KommentarEntwurfKey
  text: string
}): Promise<{ commentId: string; posted: KommentarGepostet; video: KommentarVideo }> {
  const videoId = opts.videoId.trim()
  if (!VIDEO_ID_RE.test(videoId)) {
    throw new Error('Ungültige YouTube-Video-ID.')
  }
  if (!(KOMMENTAR_ENTWURF_KEYS as readonly string[]).includes(opts.variantKey)) {
    throw new Error('Ungültige Entwurf-Variante.')
  }
  const cleanText = opts.text.trim()
  if (cleanText.length < 10) {
    throw new Error('Kommentartext ist zu kurz (mindestens 10 Zeichen).')
  }
  if (cleanText.length > 2000) {
    throw new Error('Kommentartext darf maximal 2.000 Zeichen lang sein.')
  }

  const existing = await ladeKommentarVideo(videoId)
  if (!existing) {
    throw new Error('Video wurde nicht in deiner Kommentar-Liste gefunden.')
  }
  if (existing.entwuerfe?.posted?.commentId) {
    throw new Error('Für dieses Video wurde bereits ein Kommentar über die YouTube API gepostet.')
  }

  const tokens = await frischesYoutubeAccessToken(opts.ownerUserId)
  const res = await fetch(YT_COMMENTS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokens.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      snippet: {
        videoId,
        topLevelComment: {
          snippet: {
            textOriginal: cleanText,
          },
        },
      },
    }),
    signal: AbortSignal.timeout(20_000),
  })

  const rawText = await res.text()
  if (!res.ok) {
    throw new Error(uebersetzeYoutubeKommentarFehler(res.status, rawText))
  }

  let parsed: { id?: string }
  try {
    parsed = JSON.parse(rawText) as { id?: string }
  } catch {
    throw new Error('Unerwartete Antwort von der YouTube API.')
  }

  const commentId = parsed.id?.trim()
  if (!commentId) {
    throw new Error('YouTube lieferte keine Kommentar-ID zurück.')
  }

  const posted: KommentarGepostet = {
    commentId,
    variantKey: opts.variantKey,
    text: cleanText,
    postedAt: new Date().toISOString(),
    channelTitle: tokens.channelTitle ?? null,
  }
  const video = await speichereGepostetenKommentar(videoId, posted)
  return { commentId, posted, video }
}
