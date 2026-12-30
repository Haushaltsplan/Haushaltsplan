/**
 * Vollständige YouTube Data API v3 Server-Engine:
 * - Resumable Chunk-Upload mit allen Metadaten (`publishAt`, Kategorie, Sprache, Lizenz, Compliance, Werbung, Aufnahme)
 * - Playlists auflisten, erstellen, zuordnen & synchronisieren
 * - Untertitel/Captions hochladen (`multipart/related`)
 * - Post-Upload-Finalisierung (Thumbnail, Playlists, Captions, `containsSyntheticMedia`-Check, Status-Prüfung, Kommentar)
 * - Video-Manager (eigene Videos laden inkl. private/geplant, vollständig aktualisieren, löschen)
 */
import 'server-only'

import { frischesYoutubeAccessToken } from '@/lib/youtube/youtube-oauth-server'
import { sanitiereYoutubeTags } from '@/lib/youtube/youtube-tags'
import {
  baueThumbnailVariantenSpecs,
  rendereBrandThumbnailPng,
  type ThumbnailFormat,
} from '@/lib/youtube/thumbnail/thumbnail-generator-server'
import type { VidiqThumbnailVariantKey } from '@/lib/youtube/vidiq/vidiq-types'
import {
  DEFAULT_YOUTUBE_PUBLISH_SETTINGS,
  effektiveYoutubePrivacy,
  normalisierePublishSettings,
  validierePublishAt,
  type YoutubeFinalizeResult,
  type YoutubeLicense,
  type YoutubeManagedVideo,
  type YoutubePlaylistSummary,
  type YoutubePrivacy,
  type YoutubeProcessingDetails,
  type YoutubePublishSettings,
} from '@/lib/youtube/youtube-publish-types'

export type { YoutubePrivacy }

const YT_API = 'https://www.googleapis.com/youtube/v3'
const YT_UPLOAD_API = 'https://www.googleapis.com/upload/youtube/v3'

function parsePrivacySafe(raw: unknown): YoutubePrivacy {
  if (raw === 'public' || raw === 'unlisted' || raw === 'private') return raw
  return 'private'
}

function parseLicenseSafe(raw: unknown): YoutubeLicense {
  return raw === 'creativeCommon' ? 'creativeCommon' : 'youtube'
}

export async function starteYoutubeUpload(
  opts: Partial<YoutubePublishSettings> & {
    ownerUserId: string
    title: string
    description: string
    tags: string[]
    dateigroesse: number
    origin: string
  },
): Promise<{
  uploadUrl: string
  warnings: string[]
  effectivePrivacy: YoutubePrivacy
  publishAt: string | null
}> {
  if (!Number.isFinite(opts.dateigroesse) || opts.dateigroesse < 8_000 || opts.dateigroesse > 4 * 1024 * 1024 * 1024) {
    throw new Error('MP4 fehlt oder ist größer als 4 GB.')
  }

  const s = normalisierePublishSettings(opts, DEFAULT_YOUTUBE_PUBLISH_SETTINGS)
  const warnings: string[] = []

  let publishAt: string | null = null
  if (s.publishAt) {
    const check = validierePublishAt(s.publishAt, 5)
    if (!check.ok) {
      throw new Error(check.fehler)
    }
    publishAt = check.iso
  }

  const effectivePrivacy = effektiveYoutubePrivacy({ privacy: s.privacy, publishAt })
  const tokens = await frischesYoutubeAccessToken(opts.ownerUserId)

  const cleanTags = sanitiereYoutubeTags(opts.tags)
  const snippet: Record<string, unknown> = {
    title: opts.title.trim().slice(0, 100),
    description: opts.description.slice(0, 4950),
    ...(cleanTags.length > 0 ? { tags: cleanTags } : {}),
    categoryId: s.categoryId || '27',
    ...(s.defaultLanguage ? { defaultLanguage: s.defaultLanguage } : {}),
    ...(s.defaultAudioLanguage ? { defaultAudioLanguage: s.defaultAudioLanguage } : {}),
  }

  const status: Record<string, unknown> = {
    privacyStatus: effectivePrivacy,
    ...(publishAt ? { publishAt } : {}),
    selfDeclaredMadeForKids: s.selfDeclaredMadeForKids,
    containsSyntheticMedia: s.containsSyntheticMedia,
    license: s.license,
    embeddable: s.embeddable,
    publicStatsViewable: s.publicStatsViewable,
  }

  const parts = ['snippet', 'status']
  const body: Record<string, unknown> = { snippet, status }

  if (s.hasPaidProductPlacement) {
    parts.push('paidProductPlacementDetails')
    body.paidProductPlacementDetails = { hasPaidProductPlacement: true }
  }

  if (s.recordingDate) {
    parts.push('recordingDetails')
    body.recordingDetails = { recordingDate: `${s.recordingDate}T00:00:00Z` }
  }

  const makeUrl = (activeParts: string[]) =>
    `${YT_UPLOAD_API}/videos?uploadType=resumable&part=${activeParts.join(',')}&notifySubscribers=${s.notifySubscribers ? 'true' : 'false'}`

  const headers = {
    Authorization: `Bearer ${tokens.accessToken}`,
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': 'video/mp4',
    'X-Upload-Content-Length': String(opts.dateigroesse),
    Origin: opts.origin,
  }

  let activeParts = [...parts]
  let activeBody: Record<string, unknown> = { ...body, status: { ...status } }

  let res = await fetch(makeUrl(activeParts), {
    method: 'POST',
    headers,
    body: JSON.stringify(activeBody),
  })

  // Robuste Fallbacks für optionale / neuere API-Felder sowie `invalidTags`
  let triedStrictTags = false
  for (let attempt = 0; attempt < 4 && !res.ok; attempt++) {
    const errText = await res.clone().text()
    if (/invalidTags|invalid video keywords/i.test(errText) && 'tags' in (activeBody.snippet as Record<string, unknown>)) {
      const nextSnippet = { ...(activeBody.snippet as Record<string, unknown>) }
      if (!triedStrictTags) {
        triedStrictTags = true
        const strictTags = sanitiereYoutubeTags(
          cleanTags.map((t) => t.replace(/[^A-Za-z0-9\s.&+-]/g, ' ').replace(/\s+/g, ' ').trim()),
          380,
          20,
        )
        if (strictTags.length > 0) {
          nextSnippet.tags = strictTags
          activeBody = { ...activeBody, snippet: nextSnippet }
          warnings.push('YouTube lehnte einen Tag ab — Tags wurden automatisch strenger bereinigt und gekürzt.')
          res = await fetch(makeUrl(activeParts), { method: 'POST', headers, body: JSON.stringify(activeBody) })
          continue
        }
      }
      delete nextSnippet.tags
      activeBody = { ...activeBody, snippet: nextSnippet }
      warnings.push('YouTube lehnte die Video-Tags ab — Upload läuft ohne Tags weiter (bitte im Studio ergänzen).')
      res = await fetch(makeUrl(activeParts), { method: 'POST', headers, body: JSON.stringify(activeBody) })
      continue
    }
    if (/containsSyntheticMedia/i.test(errText) && 'containsSyntheticMedia' in (activeBody.status as Record<string, unknown>)) {
      const nextStatus = { ...(activeBody.status as Record<string, unknown>) }
      delete nextStatus.containsSyntheticMedia
      activeBody = { ...activeBody, status: nextStatus }
      warnings.push('KI-Offenlegung (containsSyntheticMedia) wurde von YouTube bei Insert abgelehnt — bitte im Studio prüfen.')
      res = await fetch(makeUrl(activeParts), { method: 'POST', headers, body: JSON.stringify(activeBody) })
      continue
    }
    if (/paidProductPlacementDetails|hasPaidProductPlacement/i.test(errText) && activeParts.includes('paidProductPlacementDetails')) {
      activeParts = activeParts.filter((p) => p !== 'paidProductPlacementDetails')
      delete activeBody.paidProductPlacementDetails
      warnings.push('Produktplatzierungs-Flag wurde von YouTube bei Insert abgelehnt — bitte im Studio prüfen.')
      res = await fetch(makeUrl(activeParts), { method: 'POST', headers, body: JSON.stringify(activeBody) })
      continue
    }
    if (/recordingDetails|recordingDate/i.test(errText) && activeParts.includes('recordingDetails')) {
      activeParts = activeParts.filter((p) => p !== 'recordingDetails')
      delete activeBody.recordingDetails
      warnings.push('Aufnahmedatum konnte nicht gesetzt werden.')
      res = await fetch(makeUrl(activeParts), { method: 'POST', headers, body: JSON.stringify(activeBody) })
      continue
    }
    break
  }

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`YouTube Upload-Init ${res.status}: ${text.slice(0, 300)}`)
  }
  const uploadUrl = res.headers.get('location')
  if (!uploadUrl) throw new Error('YouTube lieferte keine Upload-URL.')
  return { uploadUrl, warnings, effectivePrivacy, publishAt }
}

/** Lädt ein PNG- oder JPEG-Thumbnail (1280×720, max. 2 MB) direkt per YouTube Data API v3 hoch. */
export async function setzeYoutubeThumbnail(opts: {
  ownerUserId: string
  videoId: string
  pngBytes: Buffer | Uint8Array
  contentType?: 'image/png' | 'image/jpeg'
}): Promise<{ ok: boolean }> {
  if (opts.pngBytes.byteLength > 2 * 1024 * 1024) {
    throw new Error('Thumbnail darf maximal 2 MB groß sein.')
  }
  const tokens = await frischesYoutubeAccessToken(opts.ownerUserId)
  const url = `${YT_UPLOAD_API}/thumbnails/set?videoId=${encodeURIComponent(opts.videoId)}&uploadType=media`
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokens.accessToken}`,
      'Content-Type': opts.contentType ?? 'image/png',
    },
    body: new Uint8Array(opts.pngBytes),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`YouTube Thumbnail-Upload ${res.status}: ${text.slice(0, 260)}`)
  }
  return { ok: true }
}

/** Aktualisiert Titel und/oder Beschreibung/Tags eines bestehenden YouTube-Videos unter Erhalt von categoryId. */
export async function aktualisiereYoutubeVideoMetadaten(opts: {
  ownerUserId: string
  videoId: string
  title?: string | null
  description?: string
  tags?: string[]
}): Promise<{ ok: boolean; title: string; tagsUpdated: boolean }> {
  const tokens = await frischesYoutubeAccessToken(opts.ownerUserId)
  const getUrl = `${YT_API}/videos?part=snippet&id=${encodeURIComponent(opts.videoId)}`
  const getRes = await fetch(getUrl, {
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
  })
  if (!getRes.ok) {
    const text = await getRes.text()
    throw new Error(`YouTube Video-Abruf ${getRes.status}: ${text.slice(0, 260)}`)
  }
  const getJson = (await getRes.json()) as {
    items?: Array<{
      snippet?: {
        title?: string
        description?: string
        tags?: string[]
        categoryId?: string
        defaultLanguage?: string
        defaultAudioLanguage?: string
      }
    }>
  }
  const existing = getJson.items?.[0]?.snippet
  if (!existing) {
    throw new Error(`YouTube-Video ${opts.videoId} nicht gefunden.`)
  }

  const nextTags = sanitiereYoutubeTags(opts.tags ?? existing.tags ?? [])
  const nextSnippet = {
    title: (opts.title?.trim() || existing.title || '').slice(0, 100),
    description: (opts.description ?? existing.description ?? '').slice(0, 4950),
    ...(nextTags.length > 0 ? { tags: nextTags } : {}),
    categoryId: existing.categoryId || '27',
    ...(existing.defaultLanguage ? { defaultLanguage: existing.defaultLanguage } : {}),
    ...(existing.defaultAudioLanguage ? { defaultAudioLanguage: existing.defaultAudioLanguage } : {}),
  }

  const putRes = await fetch(`${YT_API}/videos?part=snippet`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${tokens.accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      id: opts.videoId,
      snippet: nextSnippet,
    }),
  })
  if (!putRes.ok) {
    const text = await putRes.text()
    throw new Error(`YouTube Video-Update ${putRes.status}: ${text.slice(0, 260)}`)
  }
  return { ok: true, title: nextSnippet.title, tagsUpdated: Boolean(opts.tags) }
}

/** Postet einen Top-Level-Kommentar (benötigt `youtube.force-ssl` Scope — Nutzer ggf. einmal neu verbinden). */
export async function posteYoutubeKommentar(opts: {
  ownerUserId: string
  videoId: string
  text: string
}): Promise<{ ok: boolean; commentId: string | null }> {
  const tokens = await frischesYoutubeAccessToken(opts.ownerUserId)
  const res = await fetch(`${YT_API}/commentThreads?part=snippet`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokens.accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      snippet: {
        videoId: opts.videoId,
        topLevelComment: {
          snippet: { textOriginal: opts.text.trim().slice(0, 1500) },
        },
      },
    }),
  })
  if (!res.ok) {
    const text = await res.text()
    if (res.status === 403 && /insufficient|scope|permission/i.test(text)) {
      throw new Error('Kommentar-Scope fehlt noch — bitte YouTube einmal trennen & neu verbinden (oder Text kopieren).')
    }
    throw new Error(`YouTube Kommentar ${res.status}: ${text.slice(0, 260)}`)
  }
  const json = (await res.json().catch(() => ({}))) as { id?: string }
  return { ok: true, commentId: json.id ?? null }
}

/* -------------------------------------------------------------------------- */
/* Playlists                                                                  */
/* -------------------------------------------------------------------------- */

export async function listeYoutubePlaylists(ownerUserId: string): Promise<YoutubePlaylistSummary[]> {
  const tokens = await frischesYoutubeAccessToken(ownerUserId)
  const url = `${YT_API}/playlists?part=snippet,status,contentDetails&mine=true&maxResults=50`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`YouTube Playlists laden ${res.status}: ${text.slice(0, 240)}`)
  }
  const json = (await res.json()) as {
    items?: Array<{
      id?: string
      snippet?: {
        title?: string
        description?: string
        thumbnails?: { medium?: { url?: string }; default?: { url?: string } }
      }
      status?: { privacyStatus?: string }
      contentDetails?: { itemCount?: number }
    }>
  }

  return (json.items ?? [])
    .filter((it) => Boolean(it.id))
    .map((it) => ({
      id: String(it.id),
      title: String(it.snippet?.title ?? 'Unbenannte Playlist'),
      description: String(it.snippet?.description ?? ''),
      privacyStatus: parsePrivacySafe(it.status?.privacyStatus),
      itemCount: Number(it.contentDetails?.itemCount ?? 0),
      thumbnailUrl: it.snippet?.thumbnails?.medium?.url ?? it.snippet?.thumbnails?.default?.url ?? null,
    }))
}

export async function erstelleYoutubePlaylist(
  ownerUserId: string,
  opts: { title: string; description?: string; privacyStatus?: YoutubePrivacy },
): Promise<YoutubePlaylistSummary> {
  const title = opts.title.trim().slice(0, 150)
  if (!title) throw new Error('Playlist-Titel fehlt.')
  const tokens = await frischesYoutubeAccessToken(ownerUserId)
  const privacyStatus = parsePrivacySafe(opts.privacyStatus ?? 'public')
  const res = await fetch(`${YT_API}/playlists?part=snippet,status`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokens.accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      snippet: {
        title,
        description: (opts.description ?? '').trim().slice(0, 5000),
      },
      status: { privacyStatus },
    }),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Playlist erstellen ${res.status}: ${text.slice(0, 240)}`)
  }
  const item = (await res.json()) as {
    id?: string
    snippet?: { title?: string; description?: string }
    status?: { privacyStatus?: string }
  }
  return {
    id: String(item.id ?? ''),
    title: String(item.snippet?.title ?? title),
    description: String(item.snippet?.description ?? ''),
    privacyStatus: parsePrivacySafe(item.status?.privacyStatus ?? privacyStatus),
    itemCount: 0,
    thumbnailUrl: null,
  }
}

export async function fuegeVideoZuPlaylistHinzu(
  ownerUserId: string,
  playlistId: string,
  videoId: string,
): Promise<{ ok: boolean; playlistItemId: string | null }> {
  const tokens = await frischesYoutubeAccessToken(ownerUserId)
  const res = await fetch(`${YT_API}/playlistItems?part=snippet`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokens.accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      snippet: {
        playlistId,
        resourceId: {
          kind: 'youtube#video',
          videoId,
        },
      },
    }),
  })
  if (!res.ok) {
    const text = await res.text()
    if (res.status === 409) {
      return { ok: true, playlistItemId: null } // Bereits vorhanden
    }
    throw new Error(`Playlist-Zuordnung ${res.status}: ${text.slice(0, 220)}`)
  }
  const j = (await res.json().catch(() => ({}))) as { id?: string }
  return { ok: true, playlistItemId: j.id ?? null }
}

async function ladePlaylistItemMapFuerVideo(
  accessToken: string,
  playlistIds: string[],
  videoId: string,
): Promise<Map<string, string>> {
  const map = new Map<string, string>() // playlistId -> playlistItemId
  await Promise.all(
    playlistIds.map(async (plId) => {
      try {
        const u = `${YT_API}/playlistItems?part=id,snippet&playlistId=${encodeURIComponent(plId)}&videoId=${encodeURIComponent(videoId)}&maxResults=5`
        const res = await fetch(u, { headers: { Authorization: `Bearer ${accessToken}` } })
        if (!res.ok) return
        const j = (await res.json()) as { items?: Array<{ id?: string }> }
        const first = j.items?.[0]?.id
        if (first) map.set(plId, first)
      } catch {
        /* ignore single playlist error */
      }
    }),
  )
  return map
}

export async function synchronisiereVideoPlaylists(
  ownerUserId: string,
  videoId: string,
  targetPlaylistIds: string[],
): Promise<{ added: string[]; removed: string[]; warnings: string[] }> {
  const tokens = await frischesYoutubeAccessToken(ownerUserId)
  const allPlaylists = await listeYoutubePlaylists(ownerUserId)
  const knownIds = allPlaylists.map((p) => p.id)
  const existingMap = await ladePlaylistItemMapFuerVideo(tokens.accessToken, knownIds, videoId)
  const targetSet = new Set(targetPlaylistIds.filter(Boolean))

  const added: string[] = []
  const removed: string[] = []
  const warnings: string[] = []

  for (const plId of targetSet) {
    if (existingMap.has(plId)) continue
    try {
      await fuegeVideoZuPlaylistHinzu(ownerUserId, plId, videoId)
      added.push(plId)
    } catch (e) {
      warnings.push(e instanceof Error ? e.message : `Playlist ${plId} konnte nicht zugeordnet werden.`)
    }
  }

  for (const [plId, itemId] of existingMap.entries()) {
    if (targetSet.has(plId)) continue
    try {
      const delRes = await fetch(`${YT_API}/playlistItems?id=${encodeURIComponent(itemId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokens.accessToken}` },
      })
      if (delRes.ok || delRes.status === 204) removed.push(plId)
      else warnings.push(`Playlist ${plId} entfernen: HTTP ${delRes.status}`)
    } catch (e) {
      warnings.push(e instanceof Error ? e.message : `Playlist ${plId} konnte nicht entfernt werden.`)
    }
  }

  return { added, removed, warnings }
}

/* -------------------------------------------------------------------------- */
/* Untertitel / Captions                                                      */
/* -------------------------------------------------------------------------- */

export async function ladeYoutubeUntertitelHoch(
  ownerUserId: string,
  opts: {
    videoId: string
    language: string
    name: string
    srtContent: string
    isDraft?: boolean
  },
): Promise<{ ok: boolean; captionId: string | null }> {
  const content = opts.srtContent.trim()
  if (!content) throw new Error('Untertitel-Datei ist leer.')
  const tokens = await frischesYoutubeAccessToken(ownerUserId)
  const boundary = `-------ytcap_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`

  const metadata = JSON.stringify({
    snippet: {
      videoId: opts.videoId,
      language: (opts.language || 'en').trim(),
      name: (opts.name || 'Untertitel').trim().slice(0, 100),
      isDraft: Boolean(opts.isDraft),
    },
  })

  const multipartBody = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    metadata,
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    '',
    content,
    `--${boundary}--`,
    '',
  ].join('\r\n')

  const res = await fetch(`${YT_UPLOAD_API}/captions?uploadType=multipart&part=snippet`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokens.accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Untertitel-Upload ${res.status}: ${text.slice(0, 260)}`)
  }
  const j = (await res.json().catch(() => ({}))) as { id?: string }
  return { ok: true, captionId: j.id ?? null }
}

/* -------------------------------------------------------------------------- */
/* Video-Status & Post-Upload-Finalisierung                                   */
/* -------------------------------------------------------------------------- */

export async function holeYoutubeVideoStatus(
  ownerUserId: string,
  videoId: string,
): Promise<{
  privacyStatus: YoutubePrivacy | null
  publishAt: string | null
  containsSyntheticMedia: boolean | null
  processing: YoutubeProcessingDetails
}> {
  const tokens = await frischesYoutubeAccessToken(ownerUserId)
  const url = `${YT_API}/videos?part=status,processingDetails&id=${encodeURIComponent(videoId)}`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Video-Status ${res.status}: ${text.slice(0, 220)}`)
  }
  const j = (await res.json()) as {
    items?: Array<{
      status?: {
        privacyStatus?: string
        publishAt?: string
        uploadStatus?: string
        failureReason?: string
        rejectionReason?: string
        madeForKids?: boolean
        containsSyntheticMedia?: boolean
      }
      processingDetails?: {
        processingStatus?: string
        processingProgress?: { partsTotal?: string; partsProcessed?: string }
      }
    }>
  }
  const item = j.items?.[0]
  const total = Number(item?.processingDetails?.processingProgress?.partsTotal ?? 0)
  const done = Number(item?.processingDetails?.processingProgress?.partsProcessed ?? 0)
  const progressPercentage = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : null

  return {
    privacyStatus: item?.status?.privacyStatus ? parsePrivacySafe(item.status.privacyStatus) : null,
    publishAt: item?.status?.publishAt ?? null,
    containsSyntheticMedia:
      typeof item?.status?.containsSyntheticMedia === 'boolean' ? item.status.containsSyntheticMedia : null,
    processing: {
      processingStatus: item?.processingDetails?.processingStatus ?? null,
      progressPercentage,
      uploadStatus: item?.status?.uploadStatus ?? null,
      failureReason: item?.status?.failureReason ?? null,
      rejectionReason: item?.status?.rejectionReason ?? null,
      madeForKids: typeof item?.status?.madeForKids === 'boolean' ? item.status.madeForKids : null,
    },
  }
}

export async function verifiziereUndFinalisiereYoutubeUpload(opts: {
  ownerUserId: string
  videoId: string
  thumbnailBase64?: string | null
  thumbnailContentType?: 'image/png' | 'image/jpeg'
  brandThumbnail?: {
    format: ThumbnailFormat
    variant: VidiqThumbnailVariantKey
    ticker: string
    tickerB?: string | null
    companyName?: string
    title?: string
  } | null
  playlistIds?: string[]
  captions?: {
    srtContent: string
    language: string
    name: string
  } | null
  commentText?: string | null
  autoPostComment?: boolean
  expectedPrivacy?: YoutubePrivacy
  publishAt?: string | null
  containsSyntheticMedia?: boolean
}): Promise<YoutubeFinalizeResult> {
  const warnings: string[] = []
  let thumbnailStatus: YoutubeFinalizeResult['thumbnailStatus'] = 'skipped'
  let thumbnailError: string | undefined
  let captionsStatus: YoutubeFinalizeResult['captionsStatus'] = 'skipped'
  let captionsError: string | undefined
  let commentStatus: YoutubeFinalizeResult['commentStatus'] = 'skipped'
  let commentId: string | null = null
  let commentError: string | undefined
  const playlistsAdded: string[] = []
  const playlistsFailed: string[] = []
  let syntheticMediaUpdated = false

  // 1) Thumbnail (Base64 oder Brand-Generator)
  try {
    if (opts.thumbnailBase64) {
      const cleaned = opts.thumbnailBase64.replace(/^data:image\/(png|jpe?g);base64,/i, '')
      const bytes = Buffer.from(cleaned, 'base64')
      if (bytes.byteLength > 2 * 1024 * 1024) {
        throw new Error('Thumbnail überschreitet das 2-MB-Limit von YouTube.')
      }
      await setzeYoutubeThumbnail({
        ownerUserId: opts.ownerUserId,
        videoId: opts.videoId,
        pngBytes: bytes,
        contentType: opts.thumbnailContentType ?? 'image/png',
      })
      thumbnailStatus = 'ok'
    } else if (opts.brandThumbnail) {
      const specs = baueThumbnailVariantenSpecs({
        format: opts.brandThumbnail.format,
        ticker: opts.brandThumbnail.ticker,
        tickerB: opts.brandThumbnail.tickerB,
        companyName: opts.brandThumbnail.companyName,
        title: opts.brandThumbnail.title,
      })
      const chosen = specs.find((s) => s.variant === opts.brandThumbnail!.variant) ?? specs[0]
      const pngBytes = await rendereBrandThumbnailPng(chosen)
      await setzeYoutubeThumbnail({
        ownerUserId: opts.ownerUserId,
        videoId: opts.videoId,
        pngBytes,
        contentType: 'image/png',
      })
      thumbnailStatus = 'ok'
    }
  } catch (e) {
    thumbnailStatus = 'error'
    thumbnailError = e instanceof Error ? e.message : 'Thumbnail-Upload fehlgeschlagen.'
    warnings.push(`Thumbnail: ${thumbnailError}`)
  }

  // 2) Playlists
  if (opts.playlistIds?.length) {
    for (const plId of opts.playlistIds) {
      try {
        await fuegeVideoZuPlaylistHinzu(opts.ownerUserId, plId, opts.videoId)
        playlistsAdded.push(plId)
      } catch (e) {
        playlistsFailed.push(plId)
        warnings.push(`Playlist (${plId}): ${e instanceof Error ? e.message : 'fehlgeschlagen'}`)
      }
    }
  }

  // 3) Untertitel / Captions
  if (opts.captions?.srtContent?.trim()) {
    try {
      await ladeYoutubeUntertitelHoch(opts.ownerUserId, {
        videoId: opts.videoId,
        language: opts.captions.language || 'en',
        name: opts.captions.name || 'Subtitles',
        srtContent: opts.captions.srtContent,
      })
      captionsStatus = 'ok'
    } catch (e) {
      captionsStatus = 'error'
      captionsError = e instanceof Error ? e.message : 'Untertitel-Upload fehlgeschlagen.'
      warnings.push(`Untertitel: ${captionsError}`)
    }
  }

  // 4) Status & Processing abrufen (+ optional containsSyntheticMedia absichern)
  let actualPrivacy: YoutubePrivacy | null = null
  let actualPublishAt: string | null = null
  let processingStatus: string | null = null
  let uploadStatus: string | null = null
  try {
    const st = await holeYoutubeVideoStatus(opts.ownerUserId, opts.videoId)
    actualPrivacy = st.privacyStatus
    actualPublishAt = st.publishAt
    processingStatus = st.processing.processingStatus
    uploadStatus = st.processing.uploadStatus

    if (
      typeof opts.containsSyntheticMedia === 'boolean' &&
      st.containsSyntheticMedia !== null &&
      st.containsSyntheticMedia !== opts.containsSyntheticMedia
    ) {
      try {
        await aktualisiereYoutubeVideoVollstaendig(opts.ownerUserId, {
          videoId: opts.videoId,
          containsSyntheticMedia: opts.containsSyntheticMedia,
        })
        syntheticMediaUpdated = true
      } catch (e) {
        warnings.push(`KI-Hinweis-Update: ${e instanceof Error ? e.message : 'fehlgeschlagen'}`)
      }
    }
  } catch (e) {
    warnings.push(`Status-Check: ${e instanceof Error ? e.message : 'nicht verfügbar'}`)
  }

  // Prüfung: Sperrt eine unverifizierte Google-OAuth-App Uploads auf "private"?
  const lockedPrivateWarning = Boolean(
    opts.expectedPrivacy &&
      opts.expectedPrivacy !== 'private' &&
      !opts.publishAt &&
      actualPrivacy === 'private',
  )
  if (lockedPrivateWarning) {
    warnings.push(
      'YouTube hat das Video auf „Privat“ zurückgestuft (typisch bei unverifizierter Google-OAuth-App im Testing-Modus). Bitte Sichtbarkeit im Video-Manager oder YouTube Studio prüfen.',
    )
  }

  // 5) Ersten Kommentar posten (NUR wenn Video nicht privat/geplant ist)
  const trimmedComment = (opts.commentText ?? '').trim()
  if (opts.autoPostComment && trimmedComment) {
    const effektiveSichtbarkeit = actualPrivacy ?? (opts.publishAt ? 'private' : opts.expectedPrivacy ?? 'private')
    if (effektiveSichtbarkeit === 'private' || Boolean(actualPublishAt || opts.publishAt)) {
      commentStatus = 'skipped_private'
      warnings.push('Erster Kommentar wurde übersprungen, weil YouTube Kommentare auf privaten/geplanten Videos blockiert. Sobald live, 1-Klick im Video-Manager nachreichen.')
    } else {
      try {
        const c = await posteYoutubeKommentar({
          ownerUserId: opts.ownerUserId,
          videoId: opts.videoId,
          text: trimmedComment,
        })
        commentStatus = 'ok'
        commentId = c.commentId
      } catch (e) {
        commentStatus = 'error'
        commentError = e instanceof Error ? e.message : 'Kommentar fehlgeschlagen.'
        warnings.push(`Kommentar: ${commentError}`)
      }
    }
  }

  return {
    ok: true,
    videoId: opts.videoId,
    thumbnailStatus,
    thumbnailError,
    playlistsAdded,
    playlistsFailed,
    captionsStatus,
    captionsError,
    commentStatus,
    commentId,
    commentError,
    syntheticMediaUpdated,
    actualPrivacy,
    actualPublishAt,
    processingStatus,
    uploadStatus,
    lockedPrivateWarning,
    warnings,
  }
}

/* -------------------------------------------------------------------------- */
/* Video-Manager (Mein Studio)                                                */
/* -------------------------------------------------------------------------- */

export async function listeEigeneYoutubeVideos(
  ownerUserId: string,
  limit = 25,
): Promise<{ videos: YoutubeManagedVideo[]; playlists: YoutubePlaylistSummary[] }> {
  const tokens = await frischesYoutubeAccessToken(ownerUserId)
  const maxItems = Math.max(1, Math.min(50, Math.round(limit)))

  const [chRes, playlists] = await Promise.all([
    fetch(`${YT_API}/channels?part=contentDetails&mine=true`, {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
    }),
    listeYoutubePlaylists(ownerUserId).catch(() => [] as YoutubePlaylistSummary[]),
  ])

  if (!chRes.ok) {
    throw new Error(`Kanal-Info laden fehlgeschlagen (${chRes.status}).`)
  }
  const chJson = (await chRes.json()) as {
    items?: Array<{ contentDetails?: { relatedPlaylists?: { uploads?: string } } }>
  }
  const uploadsPlaylistId = chJson.items?.[0]?.contentDetails?.relatedPlaylists?.uploads
  if (!uploadsPlaylistId) return { videos: [], playlists }

  const plRes = await fetch(
    `${YT_API}/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(uploadsPlaylistId)}&maxResults=${maxItems}`,
    { headers: { Authorization: `Bearer ${tokens.accessToken}` } },
  )
  if (!plRes.ok) {
    throw new Error(`Uploads-Liste laden fehlgeschlagen (${plRes.status}).`)
  }
  const plJson = (await plRes.json()) as {
    items?: Array<{ contentDetails?: { videoId?: string } }>
  }
  const videoIds = (plJson.items ?? [])
    .map((it) => it.contentDetails?.videoId)
    .filter((id): id is string => Boolean(id))

  if (!videoIds.length) return { videos: [], playlists }

  const fetchVideos = (withPaidPlacement: boolean) =>
    fetch(
      `${YT_API}/videos?part=snippet,status,contentDetails,statistics,recordingDetails,processingDetails${
        withPaidPlacement ? ',paidProductPlacementDetails' : ''
      }&id=${encodeURIComponent(videoIds.join(','))}`,
      { headers: { Authorization: `Bearer ${tokens.accessToken}` } },
    )

  let vRes = await fetchVideos(true)
  if (!vRes.ok && vRes.status === 400) {
    vRes = await fetchVideos(false)
  }
  if (!vRes.ok) {
    throw new Error(`Video-Details laden fehlgeschlagen (${vRes.status}).`)
  }

  const vJson = (await vRes.json()) as {
    items?: Array<{
      id?: string
      snippet?: {
        title?: string
        description?: string
        tags?: string[]
        categoryId?: string
        defaultLanguage?: string
        defaultAudioLanguage?: string
        publishedAt?: string
        thumbnails?: { medium?: { url?: string }; high?: { url?: string }; default?: { url?: string } }
      }
      status?: {
        privacyStatus?: string
        publishAt?: string
        selfDeclaredMadeForKids?: boolean
        madeForKids?: boolean
        containsSyntheticMedia?: boolean
        license?: string
        embeddable?: boolean
        publicStatsViewable?: boolean
        uploadStatus?: string
        failureReason?: string
        rejectionReason?: string
      }
      contentDetails?: { duration?: string }
      statistics?: { viewCount?: string; likeCount?: string; commentCount?: string }
      recordingDetails?: { recordingDate?: string }
      processingDetails?: {
        processingStatus?: string
        processingProgress?: { partsTotal?: string; partsProcessed?: string }
      }
      paidProductPlacementDetails?: { hasPaidProductPlacement?: boolean }
    }>
  }

  // Playlist-Zugehörigkeiten parallel für die geladenen Videos ermitteln (max. 20 Playlists)
  const playlistMemberships = new Map<string, string[]>()
  await Promise.all(
    playlists.slice(0, 20).map(async (pl) => {
      try {
        const res = await fetch(
          `${YT_API}/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(pl.id)}&maxResults=50`,
          { headers: { Authorization: `Bearer ${tokens.accessToken}` } },
        )
        if (!res.ok) return
        const j = (await res.json()) as { items?: Array<{ contentDetails?: { videoId?: string } }> }
        for (const it of j.items ?? []) {
          const vid = it.contentDetails?.videoId
          if (!vid) continue
          const arr = playlistMemberships.get(vid) ?? []
          arr.push(pl.id)
          playlistMemberships.set(vid, arr)
        }
      } catch {
        /* ignore */
      }
    }),
  )

  const videos: YoutubeManagedVideo[] = (vJson.items ?? [])
    .filter((v) => Boolean(v.id))
    .map((v) => {
      const id = String(v.id)
      const total = Number(v.processingDetails?.processingProgress?.partsTotal ?? 0)
      const done = Number(v.processingDetails?.processingProgress?.partsProcessed ?? 0)
      const rawRec = v.recordingDetails?.recordingDate ?? null
      return {
        id,
        title: String(v.snippet?.title ?? ''),
        description: String(v.snippet?.description ?? ''),
        tags: Array.isArray(v.snippet?.tags) ? v.snippet.tags.map(String) : [],
        categoryId: String(v.snippet?.categoryId ?? '27'),
        defaultLanguage: String(v.snippet?.defaultLanguage ?? 'en'),
        defaultAudioLanguage: String(v.snippet?.defaultAudioLanguage ?? 'en'),
        thumbnailUrl:
          v.snippet?.thumbnails?.medium?.url ??
          v.snippet?.thumbnails?.high?.url ??
          v.snippet?.thumbnails?.default?.url ??
          null,
        publishedAt: v.snippet?.publishedAt ?? null,
        publishAt: v.status?.publishAt ?? null,
        privacyStatus: parsePrivacySafe(v.status?.privacyStatus),
        selfDeclaredMadeForKids: Boolean(v.status?.selfDeclaredMadeForKids ?? v.status?.madeForKids ?? false),
        containsSyntheticMedia:
          typeof v.status?.containsSyntheticMedia === 'boolean' ? v.status.containsSyntheticMedia : null,
        hasPaidProductPlacement: Boolean(v.paidProductPlacementDetails?.hasPaidProductPlacement ?? false),
        license: parseLicenseSafe(v.status?.license),
        embeddable: v.status?.embeddable !== false,
        publicStatsViewable: v.status?.publicStatsViewable !== false,
        recordingDate: rawRec ? rawRec.slice(0, 10) : null,
        durationIso: v.contentDetails?.duration ?? null,
        viewCount: Number(v.statistics?.viewCount ?? 0),
        likeCount: Number(v.statistics?.likeCount ?? 0),
        commentCount: Number(v.statistics?.commentCount ?? 0),
        processing: {
          processingStatus: v.processingDetails?.processingStatus ?? null,
          progressPercentage: total > 0 ? Math.min(100, Math.round((done / total) * 100)) : null,
          uploadStatus: v.status?.uploadStatus ?? null,
          failureReason: v.status?.failureReason ?? null,
          rejectionReason: v.status?.rejectionReason ?? null,
          madeForKids: typeof v.status?.madeForKids === 'boolean' ? v.status.madeForKids : null,
        },
        playlistIds: playlistMemberships.get(id) ?? [],
      }
    })

  return { videos, playlists }
}

export async function aktualisiereYoutubeVideoVollstaendig(
  ownerUserId: string,
  opts: {
    videoId: string
    title?: string
    description?: string
    tags?: string[]
    categoryId?: string
    defaultLanguage?: string
    defaultAudioLanguage?: string
    privacy?: YoutubePrivacy
    publishAt?: string | null
    selfDeclaredMadeForKids?: boolean
    containsSyntheticMedia?: boolean
    hasPaidProductPlacement?: boolean
    license?: YoutubeLicense
    embeddable?: boolean
    publicStatsViewable?: boolean
    recordingDate?: string | null
    playlistIds?: string[]
  },
): Promise<{ ok: boolean; warnings: string[] }> {
  const tokens = await frischesYoutubeAccessToken(ownerUserId)
  const warnings: string[] = []

  const getUrl = `${YT_API}/videos?part=snippet,status,recordingDetails&id=${encodeURIComponent(opts.videoId)}`
  const getRes = await fetch(getUrl, { headers: { Authorization: `Bearer ${tokens.accessToken}` } })
  if (!getRes.ok) {
    throw new Error(`YouTube Video abrufen ${getRes.status}: ${(await getRes.text()).slice(0, 240)}`)
  }
  const getJson = (await getRes.json()) as {
    items?: Array<{
      snippet?: Record<string, unknown>
      status?: Record<string, unknown>
      recordingDetails?: Record<string, unknown>
    }>
  }
  const item = getJson.items?.[0]
  if (!item?.snippet || !item?.status) {
    throw new Error(`YouTube-Video ${opts.videoId} nicht gefunden.`)
  }

  const nextTags = sanitiereYoutubeTags(
    opts.tags ?? (Array.isArray(item.snippet.tags) ? item.snippet.tags.map(String) : []),
  )
  const nextSnippet: Record<string, unknown> = {
    title: (opts.title?.trim() ?? String(item.snippet.title ?? '')).slice(0, 100),
    description: (opts.description ?? String(item.snippet.description ?? '')).slice(0, 4950),
    ...(nextTags.length > 0 ? { tags: nextTags } : {}),
    categoryId: opts.categoryId ?? String(item.snippet.categoryId ?? '27'),
  }
  const nextDefLang = opts.defaultLanguage ?? (typeof item.snippet.defaultLanguage === 'string' ? item.snippet.defaultLanguage : undefined)
  if (nextDefLang) nextSnippet.defaultLanguage = nextDefLang
  const nextAudioLang =
    opts.defaultAudioLanguage ?? (typeof item.snippet.defaultAudioLanguage === 'string' ? item.snippet.defaultAudioLanguage : undefined)
  if (nextAudioLang) nextSnippet.defaultAudioLanguage = nextAudioLang

  // Status-Merge (YouTube verlangt privacyStatus='private' wenn publishAt gesetzt ist)
  let nextPublishAt: string | null =
    opts.publishAt !== undefined
      ? opts.publishAt
      : typeof item.status.publishAt === 'string'
        ? item.status.publishAt
        : null

  if (nextPublishAt) {
    const check = validierePublishAt(nextPublishAt, 2)
    if (!check.ok && opts.publishAt !== undefined) {
      throw new Error(check.fehler)
    }
    nextPublishAt = check.ok ? check.iso : null
  }

  const desiredPrivacy = opts.privacy ?? parsePrivacySafe(item.status.privacyStatus)
  const effectivePrivacy: YoutubePrivacy = nextPublishAt ? 'private' : desiredPrivacy

  const nextStatus: Record<string, unknown> = {
    privacyStatus: effectivePrivacy,
    ...(nextPublishAt ? { publishAt: nextPublishAt } : {}),
    selfDeclaredMadeForKids:
      opts.selfDeclaredMadeForKids !== undefined
        ? opts.selfDeclaredMadeForKids
        : Boolean(item.status.selfDeclaredMadeForKids ?? item.status.madeForKids ?? false),
    license: opts.license ?? parseLicenseSafe(item.status.license),
    embeddable: opts.embeddable !== undefined ? opts.embeddable : item.status.embeddable !== false,
    publicStatsViewable:
      opts.publicStatsViewable !== undefined ? opts.publicStatsViewable : item.status.publicStatsViewable !== false,
  }
  if (opts.containsSyntheticMedia !== undefined) {
    nextStatus.containsSyntheticMedia = opts.containsSyntheticMedia
  } else if (typeof item.status.containsSyntheticMedia === 'boolean') {
    nextStatus.containsSyntheticMedia = item.status.containsSyntheticMedia
  }

  const parts = ['snippet', 'status']
  const payload: Record<string, unknown> = {
    id: opts.videoId,
    snippet: nextSnippet,
    status: nextStatus,
  }

  if (opts.hasPaidProductPlacement !== undefined) {
    parts.push('paidProductPlacementDetails')
    payload.paidProductPlacementDetails = { hasPaidProductPlacement: opts.hasPaidProductPlacement }
  }

  if (opts.recordingDate !== undefined) {
    parts.push('recordingDetails')
    payload.recordingDetails = opts.recordingDate ? { recordingDate: `${opts.recordingDate}T00:00:00Z` } : {}
  }

  let activeParts = [...parts]
  let activePayload: Record<string, unknown> = { ...payload, status: { ...nextStatus } }
  let putRes = await fetch(`${YT_API}/videos?part=${activeParts.join(',')}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${tokens.accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify(activePayload),
  })

  for (let attempt = 0; attempt < 2 && !putRes.ok; attempt++) {
    const errText = await putRes.clone().text()
    if (/containsSyntheticMedia/i.test(errText) && 'containsSyntheticMedia' in (activePayload.status as Record<string, unknown>)) {
      const stCopy = { ...(activePayload.status as Record<string, unknown>) }
      delete stCopy.containsSyntheticMedia
      activePayload = { ...activePayload, status: stCopy }
      warnings.push('KI-Offenlegung (containsSyntheticMedia) wurde von YouTube nicht angenommen.')
      putRes = await fetch(`${YT_API}/videos?part=${activeParts.join(',')}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${tokens.accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify(activePayload),
      })
      continue
    }
    if (/paidProductPlacementDetails/i.test(errText) && activeParts.includes('paidProductPlacementDetails')) {
      activeParts = activeParts.filter((p) => p !== 'paidProductPlacementDetails')
      delete activePayload.paidProductPlacementDetails
      warnings.push('Produktplatzierung konnte über die API nicht aktualisiert werden.')
      putRes = await fetch(`${YT_API}/videos?part=${activeParts.join(',')}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${tokens.accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify(activePayload),
      })
      continue
    }
    break
  }

  if (!putRes.ok) {
    throw new Error(`YouTube Video-Update ${putRes.status}: ${(await putRes.text()).slice(0, 280)}`)
  }

  if (opts.playlistIds) {
    const plSync = await synchronisiereVideoPlaylists(ownerUserId, opts.videoId, opts.playlistIds)
    warnings.push(...plSync.warnings)
  }

  return { ok: true, warnings }
}

export async function loescheYoutubeVideo(ownerUserId: string, videoId: string): Promise<{ ok: boolean }> {
  const tokens = await frischesYoutubeAccessToken(ownerUserId)
  const res = await fetch(`${YT_API}/videos?id=${encodeURIComponent(videoId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
  })
  if (!res.ok && res.status !== 204) {
    throw new Error(`YouTube Video löschen ${res.status}: ${(await res.text()).slice(0, 240)}`)
  }
  return { ok: true }
}
