/** Startet eine resumable YouTube-Session. Die Datei lädt der Browser direkt zu Google. */
import 'server-only'

import { frischesYoutubeAccessToken } from '@/lib/youtube/youtube-oauth-server'

export type YoutubePrivacy = 'unlisted' | 'private' | 'public'

export async function starteYoutubeUpload(opts: {
  ownerUserId: string
  title: string
  description: string
  tags: string[]
  privacy: YoutubePrivacy
  dateigroesse: number
  origin: string
}): Promise<{ uploadUrl: string }> {
  if (opts.dateigroesse < 8_000 || opts.dateigroesse > 4 * 1024 * 1024 * 1024) {
    throw new Error('MP4 fehlt oder ist größer als 4 GB.')
  }
  const tokens = await frischesYoutubeAccessToken(opts.ownerUserId)
  const meta = {
    snippet: {
      title: opts.title.slice(0, 100),
      description: opts.description.slice(0, 4900),
      tags: opts.tags.slice(0, 30),
      categoryId: '27',
    },
    status: {
      privacyStatus: opts.privacy,
      selfDeclaredMadeForKids: false,
      containsSyntheticMedia: true,
    },
  }

  const url = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status'
  const headers = {
    Authorization: `Bearer ${tokens.accessToken}`,
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': 'video/mp4',
    'X-Upload-Content-Length': String(opts.dateigroesse),
    Origin: opts.origin,
  }
  let res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(meta) })
  if (!res.ok && /containsSyntheticMedia|unknown|invalid/i.test(await res.clone().text())) {
    const ohne = { ...meta, status: { privacyStatus: opts.privacy, selfDeclaredMadeForKids: false } }
    res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(ohne) })
  }
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`YouTube Upload-Init ${res.status}: ${text.slice(0, 280)}`)
  }
  const uploadUrl = res.headers.get('location')
  if (!uploadUrl) throw new Error('YouTube lieferte keine Upload-URL.')
  return { uploadUrl }
}

/** Lädt ein PNG- oder JPEG-Thumbnail (1280×720, max. 2 MB) direkt per YouTube Data API v3 hoch. */
export async function setzeYoutubeThumbnail(opts: {
  ownerUserId: string
  videoId: string
  pngBytes: Buffer | Uint8Array
  contentType?: 'image/png' | 'image/jpeg'
}): Promise<{ ok: boolean }> {
  const tokens = await frischesYoutubeAccessToken(opts.ownerUserId)
  const url = `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(opts.videoId)}&uploadType=media`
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
  const getUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(opts.videoId)}`
  const getRes = await fetch(getUrl, {
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
  })
  if (!getRes.ok) {
    const text = await getRes.text()
    throw new Error(`YouTube Video-Abruf ${getRes.status}: ${text.slice(0, 260)}`)
  }
  const getJson = (await getRes.json()) as {
    items?: Array<{ snippet?: { title?: string; description?: string; tags?: string[]; categoryId?: string; defaultLanguage?: string } }>
  }
  const existing = getJson.items?.[0]?.snippet
  if (!existing) {
    throw new Error(`YouTube-Video ${opts.videoId} nicht gefunden.`)
  }

  const nextSnippet = {
    title: (opts.title?.trim() || existing.title || '').slice(0, 100),
    description: (opts.description ?? existing.description ?? '').slice(0, 4900),
    tags: (opts.tags ?? existing.tags ?? []).slice(0, 30),
    categoryId: existing.categoryId || '27',
    ...(existing.defaultLanguage ? { defaultLanguage: existing.defaultLanguage } : {}),
  }

  const putRes = await fetch('https://www.googleapis.com/youtube/v3/videos?part=snippet', {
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
  const res = await fetch('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet', {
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
