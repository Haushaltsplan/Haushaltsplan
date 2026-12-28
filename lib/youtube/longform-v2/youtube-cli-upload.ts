/**
 * Node/CLI Helfer (ohne server-only) für:
 * 1. Automatischen Depot-Check über Supabase (`portfolio_analyse_buchung`) für Kapitel 7 Offenlegung.
 * 2. Privaten YouTube Data API v3 Resumable Chunked Upload (bis 4 GB) unter Nutzung des
 *    bereits in Supabase (`youtube_oauth_tokens`) gespeicherten Kanal-Refresh-Tokens.
 */
import { createClient } from '@supabase/supabase-js'
import { promises as fs } from 'node:fs'
import {
  DEFAULT_YOUTUBE_PUBLISH_SETTINGS,
  effektiveYoutubePrivacy,
  normalisierePublishSettings,
  validierePublishAt,
  type YoutubePublishSettings,
} from '@/lib/youtube/youtube-publish-types'

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const YT_API = 'https://www.googleapis.com/youtube/v3'
const UPLOAD_INIT_URL = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable'
const CHUNK_BYTES = 16 * 1024 * 1024 // 16 MB Chunks (Vielfaches von 256 KB laut Google API)
const MAX_VIDEO_BYTES = 4 * 1024 * 1024 * 1024 // 4 GB

function baueCliUploadRequest(opts: {
  title: string
  description: string
  tags: string[]
  privacy: 'private' | 'unlisted' | 'public'
  publishConfig?: Partial<YoutubePublishSettings> | null
}): {
  url: string
  meta: Record<string, unknown>
  parts: string[]
  effectivePrivacy: 'private' | 'unlisted' | 'public'
  publishAt: string | null
  settings: YoutubePublishSettings
} {
  const settings = normalisierePublishSettings(
    {
      ...DEFAULT_YOUTUBE_PUBLISH_SETTINGS,
      ...(opts.publishConfig ?? {}),
      privacy: opts.publishConfig?.privacy ?? opts.privacy,
    },
    DEFAULT_YOUTUBE_PUBLISH_SETTINGS,
  )

  let publishAt: string | null = null
  if (settings.publishAt) {
    const check = validierePublishAt(settings.publishAt, 5)
    if (check.ok) publishAt = check.iso
  }

  const effectivePrivacy = effektiveYoutubePrivacy({ privacy: settings.privacy, publishAt })
  const parts = ['snippet', 'status']
  const meta: Record<string, unknown> = {
    snippet: {
      title: opts.title.slice(0, 100),
      description: opts.description.slice(0, 4950),
      tags: opts.tags.slice(0, 30),
      categoryId: settings.categoryId || '27',
      ...(settings.defaultLanguage ? { defaultLanguage: settings.defaultLanguage } : {}),
      ...(settings.defaultAudioLanguage ? { defaultAudioLanguage: settings.defaultAudioLanguage } : {}),
    },
    status: {
      privacyStatus: effectivePrivacy,
      ...(publishAt ? { publishAt } : {}),
      selfDeclaredMadeForKids: settings.selfDeclaredMadeForKids,
      containsSyntheticMedia: settings.containsSyntheticMedia,
      license: settings.license,
      embeddable: settings.embeddable,
      publicStatsViewable: settings.publicStatsViewable,
    },
  }

  if (settings.hasPaidProductPlacement) {
    parts.push('paidProductPlacementDetails')
    meta.paidProductPlacementDetails = { hasPaidProductPlacement: true }
  }
  if (settings.recordingDate) {
    parts.push('recordingDetails')
    meta.recordingDetails = { recordingDate: `${settings.recordingDate}T00:00:00Z` }
  }

  const url = `${UPLOAD_INIT_URL}&part=${parts.join(',')}&notifySubscribers=${settings.notifySubscribers ? 'true' : 'false'}`
  return { url, meta, parts, effectivePrivacy, publishAt, settings }
}

async function initResumableMitFallback(opts: {
  accessToken: string
  fileSize: number
  built: ReturnType<typeof baueCliUploadRequest>
}): Promise<Response> {
  const headers = {
    Authorization: `Bearer ${opts.accessToken}`,
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': 'video/mp4',
    'X-Upload-Content-Length': String(opts.fileSize),
  }

  let activeParts = [...opts.built.parts]
  const activeMeta: Record<string, unknown> = {
    ...opts.built.meta,
    status: { ...(opts.built.meta.status as Record<string, unknown>) },
  }

  const makeUrl = () =>
    `${UPLOAD_INIT_URL}&part=${activeParts.join(',')}&notifySubscribers=${opts.built.settings.notifySubscribers ? 'true' : 'false'}`

  let initRes = await fetch(makeUrl(), { method: 'POST', headers, body: JSON.stringify(activeMeta) })
  for (let i = 0; i < 2 && !initRes.ok; i++) {
    const errText = await initRes.clone().text()
    if (/containsSyntheticMedia/i.test(errText) && 'containsSyntheticMedia' in (activeMeta.status as Record<string, unknown>)) {
      delete (activeMeta.status as Record<string, unknown>).containsSyntheticMedia
      initRes = await fetch(makeUrl(), { method: 'POST', headers, body: JSON.stringify(activeMeta) })
      continue
    }
    if (/paidProductPlacementDetails/i.test(errText) && activeParts.includes('paidProductPlacementDetails')) {
      activeParts = activeParts.filter((p) => p !== 'paidProductPlacementDetails')
      delete activeMeta.paidProductPlacementDetails
      initRes = await fetch(makeUrl(), { method: 'POST', headers, body: JSON.stringify(activeMeta) })
      continue
    }
    if (/recordingDetails/i.test(errText) && activeParts.includes('recordingDetails')) {
      activeParts = activeParts.filter((p) => p !== 'recordingDetails')
      delete activeMeta.recordingDetails
      initRes = await fetch(makeUrl(), { method: 'POST', headers, body: JSON.stringify(activeMeta) })
      continue
    }
    break
  }
  return initRes
}

async function nachUploadAktionenCli(opts: {
  accessToken: string
  videoId: string
  settings: YoutubePublishSettings
  effectivePrivacy: 'private' | 'unlisted' | 'public'
  publishAt: string | null
  pinnedComment?: string | null
}): Promise<void> {
  // 1) Playlists zuordnen (fail-open)
  for (const plId of opts.settings.playlistIds) {
    try {
      await fetch(`${YT_API}/playlistItems?part=snippet`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${opts.accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify({
          snippet: {
            playlistId: plId,
            resourceId: { kind: 'youtube#video', videoId: opts.videoId },
          },
        }),
      })
    } catch {
      /* fail-open */
    }
  }

  // 2) Ersten Kommentar posten (nur wenn nicht privat / nicht geplant)
  const commentText = (opts.settings.pinnedCommentText || opts.pinnedComment || '').trim()
  if (opts.settings.autoPostComment && commentText && opts.effectivePrivacy !== 'private' && !opts.publishAt) {
    try {
      await fetch(`${YT_API}/commentThreads?part=snippet`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${opts.accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify({
          snippet: {
            videoId: opts.videoId,
            topLevelComment: { snippet: { textOriginal: commentText.slice(0, 1500) } },
          },
        }),
      })
    } catch {
      /* fail-open */
    }
  }
}

function supabaseAdminCli() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

/**
 * Prüft im Supabase-Depot, ob aktuell eine offene Position zu Ticker oder Firmenname besteht.
 * Gibt null zurück, falls Supabase nicht erreichbar oder unkonfiguriert ist.
 */
export async function pruefeDepotPositionCli(ticker: string, companyName: string): Promise<boolean | null> {
  const sb = supabaseAdminCli()
  if (!sb) return null
  try {
    const { data, error } = await sb
      .from('portfolio_analyse_buchung')
      .select('typ, stueck, wertpapier_name, isin')
      .limit(5000)
    if (error || !data?.length) return null

    const needleName = companyName.toLowerCase().split(/\s+/)[0] ?? ''
    const baseTicker = ticker.split(/[.-]/)[0]?.toLowerCase() ?? ticker.toLowerCase()
    const stueckProIsin = new Map<string, { name: string; stueck: number }>()

    for (const row of data as { typ?: string; stueck?: number | null; wertpapier_name?: string | null; isin?: string | null }[]) {
      const isin = String(row.isin ?? '').trim().toUpperCase()
      const name = String(row.wertpapier_name ?? '')
      if (!isin) continue
      const typ = String(row.typ ?? '').toLowerCase()
      const delta = Number(row.stueck ?? 0)
      if (!Number.isFinite(delta)) continue
      const cur = stueckProIsin.get(isin) ?? { name, stueck: 0 }
      if (typ.includes('kauf') || typ === 'buy' || typ === 'einlieferung') cur.stueck += Math.abs(delta)
      else if (typ.includes('verkauf') || typ === 'sell' || typ === 'auslieferung') cur.stueck -= Math.abs(delta)
      if (name && !cur.name) cur.name = name
      stueckProIsin.set(isin, cur)
    }

    for (const entry of stueckProIsin.values()) {
      if (entry.stueck <= 0.0001) continue
      const low = entry.name.toLowerCase()
      if ((needleName.length >= 4 && low.includes(needleName)) || new RegExp(`\\b${baseTicker}\\b`, 'i').test(entry.name)) {
        return true
      }
    }
    return false
  } catch {
    return null
  }
}

async function holeFrischenYoutubeTokenCli(): Promise<{ accessToken: string; channelTitle: string | null }> {
  const sb = supabaseAdminCli()
  if (!sb) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL oder SUPABASE_SERVICE_ROLE_KEY fehlt für YouTube-OAuth-Lookup.')
  }
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim()
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim()
  if (!clientId || !clientSecret) {
    throw new Error('YOUTUBE_CLIENT_ID oder YOUTUBE_CLIENT_SECRET fehlt in .env.local.')
  }

  const { data, error } = await sb
    .from('youtube_oauth_tokens')
    .select('owner_user_id, access_token, refresh_token, expires_at_ms, channel_id, channel_title')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error || !data?.refresh_token) {
    throw new Error(
      'Kein verbundener YouTube-Kanal in Supabase (youtube_oauth_tokens) gefunden. Bitte einmalig auf http://localhost:3000/youtube mit YouTube verbinden.',
    )
  }

  const expiresAt = Number(data.expires_at_ms ?? 0)
  if (data.access_token && expiresAt > Date.now() + 30_000) {
    return { accessToken: String(data.access_token), channelTitle: data.channel_title ? String(data.channel_title) : null }
  }

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: String(data.refresh_token),
    client_id: clientId,
    client_secret: clientSecret,
  })
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!res.ok) {
    throw new Error(`YouTube Token-Refresh fehlgeschlagen (${res.status}): ${(await res.text()).slice(0, 240)}`)
  }
  const j = (await res.json()) as { access_token: string; refresh_token?: string; expires_in?: number }
  const neuExpires = Date.now() + Number(j.expires_in || 3600) * 1000 - 60_000

  await sb
    .from('youtube_oauth_tokens')
    .update({
      access_token: j.access_token,
      refresh_token: j.refresh_token || data.refresh_token,
      expires_at_ms: neuExpires,
      updated_at: new Date().toISOString(),
    })
    .eq('owner_user_id', data.owner_user_id)

  return { accessToken: j.access_token, channelTitle: data.channel_title ? String(data.channel_title) : null }
}

/**
 * Lädt eine fertige MP4 direkt aus Node per YouTube Data API v3 Resumable Chunked Upload hoch.
 */
export async function ladeLongformVideoAufYoutubeHoch(opts: {
  filePath: string
  title: string
  description: string
  tags: string[]
  privacy: 'private' | 'unlisted' | 'public'
  publishConfig?: Partial<YoutubePublishSettings> | null
  pinnedComment?: string | null
}): Promise<{ videoId: string; studioUrl: string; channelTitle: string | null }> {
  const stat = await fs.stat(opts.filePath)
  const fileSize = stat.size
  if (fileSize < 10_000 || fileSize > MAX_VIDEO_BYTES) {
    throw new Error(`Ungültige MP4-Dateigröße: ${(fileSize / 1e6).toFixed(1)} MB (erlaubt bis 4 GB).`)
  }

  const { accessToken, channelTitle } = await holeFrischenYoutubeTokenCli()
  const built = baueCliUploadRequest(opts)
  process.stdout.write(
    `  [YouTube] Starte ${built.publishAt ? `SCHEDULED (${built.publishAt})` : built.effectivePrivacy.toUpperCase()}-Upload auf Kanal "${channelTitle ?? 'Default'}" (${(fileSize / 1e6).toFixed(1)} MB)...\n`,
  )

  const initRes = await initResumableMitFallback({ accessToken, fileSize, built })
  if (!initRes.ok) {
    throw new Error(`YouTube Upload-Init ${initRes.status}: ${(await initRes.text()).slice(0, 280)}`)
  }

  const uploadUrl = initRes.headers.get('location')
  if (!uploadUrl) throw new Error('YouTube lieferte keine Resumable Upload-URL.')

  // Datei in 16-MB-Chunks streamen
  const handle = await fs.open(opts.filePath, 'r')
  try {
    let offset = 0
    while (offset < fileSize) {
      const length = Math.min(CHUNK_BYTES, fileSize - offset)
      const buf = Buffer.allocUnsafe(length)
      const { bytesRead } = await handle.read(buf, 0, length, offset)
      const slice = bytesRead === length ? buf : buf.subarray(0, bytesRead)
      const end = offset + bytesRead - 1

      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': String(bytesRead),
          'Content-Range': `bytes ${offset}-${end}/${fileSize}`,
        },
        body: slice,
      })

      const pct = Math.min(100, Math.round(((end + 1) / fileSize) * 100))
      process.stdout.write(`  [YouTube] Upload ${pct}% (${((end + 1) / 1e6).toFixed(1)} / ${(fileSize / 1e6).toFixed(1)} MB)\n`)

      if (putRes.status === 200 || putRes.status === 201) {
        const result = (await putRes.json()) as { id?: string }
        const videoId = result.id ?? 'unknown'
        if (videoId !== 'unknown') {
          await nachUploadAktionenCli({
            accessToken,
            videoId,
            settings: built.settings,
            effectivePrivacy: built.effectivePrivacy,
            publishAt: built.publishAt,
            pinnedComment: opts.pinnedComment,
          })
        }
        return {
          videoId,
          studioUrl: `https://studio.youtube.com/video/${videoId}/edit`,
          channelTitle,
        }
      }
      if (putRes.status !== 308) {
        throw new Error(`YouTube Chunk-Upload fehlgeschlagen (${putRes.status}): ${(await putRes.text()).slice(0, 260)}`)
      }
      offset += bytesRead
    }
    throw new Error('YouTube Upload endete ohne Video-ID.')
  } finally {
    await handle.close()
  }
}

async function ermittleRemoteDateigroesse(sourceUrl: string): Promise<number> {
  const head = await fetch(sourceUrl, { method: 'HEAD', signal: AbortSignal.timeout(20_000) }).catch(() => null)
  if (head?.ok) {
    const len = Number(head.headers.get('content-length') ?? 0)
    if (Number.isFinite(len) && len >= 10_000) return len
  }
  const probe = await fetch(sourceUrl, {
    method: 'GET',
    headers: { Range: 'bytes=0-0' },
    signal: AbortSignal.timeout(20_000),
  })
  const rangeHeader = probe.headers.get('content-range') || ''
  const match = /bytes\s+\d+-\d+\/(\d+)/i.exec(rangeHeader)
  if (match?.[1]) {
    const total = Number(match[1])
    if (Number.isFinite(total) && total >= 10_000) return total
  }
  const cl = Number(probe.headers.get('content-length') ?? 0)
  if (Number.isFinite(cl) && cl >= 10_000) return cl
  throw new Error(`Konnte MP4-Dateigröße von Remote-URL nicht ermitteln (HTTP ${probe.status}).`)
}

/**
 * Serverless S3-to-YouTube Streaming Upload: streamt 16-MB-Chunks per HTTP Range
 * direkt von einer presigned URL zu YouTube, ohne die komplette MP4 in RAM oder Disk zu halten.
 */
export async function ladeVideoVonUrlAufYoutubeHoch(opts: {
  sourceUrl: string
  title: string
  description: string
  tags: string[]
  privacy: 'private' | 'unlisted' | 'public'
  publishConfig?: Partial<YoutubePublishSettings> | null
  pinnedComment?: string | null
  onProgress?: (pct: number, uploadedBytes: number, totalBytes: number) => void
}): Promise<{ videoId: string; studioUrl: string; channelTitle: string | null }> {
  const fileSize = await ermittleRemoteDateigroesse(opts.sourceUrl)
  if (fileSize < 10_000 || fileSize > MAX_VIDEO_BYTES) {
    throw new Error(`Ungültige Remote-MP4-Dateigröße: ${(fileSize / 1e6).toFixed(1)} MB (erlaubt bis 4 GB).`)
  }

  const { accessToken, channelTitle } = await holeFrischenYoutubeTokenCli()
  const built = baueCliUploadRequest(opts)
  process.stdout.write(
    `  [YouTube Cloud] Starte ${built.publishAt ? `SCHEDULED (${built.publishAt})` : built.effectivePrivacy.toUpperCase()}-Upload auf "${channelTitle ?? 'Default'}" (${(fileSize / 1e6).toFixed(1)} MB)...\n`,
  )

  const initRes = await initResumableMitFallback({ accessToken, fileSize, built })
  if (!initRes.ok) {
    throw new Error(`YouTube Upload-Init ${initRes.status}: ${(await initRes.text()).slice(0, 280)}`)
  }

  const uploadUrl = initRes.headers.get('location')
  if (!uploadUrl) throw new Error('YouTube lieferte keine Resumable Upload-URL.')

  let offset = 0
  while (offset < fileSize) {
    const end = Math.min(fileSize - 1, offset + CHUNK_BYTES - 1)
    let letzterFehler: Error | null = null

    for (let versuch = 1; versuch <= 3; versuch++) {
      try {
        const rangeRes = await fetch(opts.sourceUrl, {
          headers: { Range: `bytes=${offset}-${end}` },
          signal: AbortSignal.timeout(90_000),
        })
        if (!rangeRes.ok && rangeRes.status !== 206) {
          throw new Error(`S3 Range-Download HTTP ${rangeRes.status}`)
        }
        const slice = Buffer.from(await rangeRes.arrayBuffer())
        const chunkEnd = offset + slice.length - 1

        const putRes = await fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': 'video/mp4',
            'Content-Length': String(slice.length),
            'Content-Range': `bytes ${offset}-${chunkEnd}/${fileSize}`,
          },
          body: slice,
          signal: AbortSignal.timeout(120_000),
        })

        const pct = Math.min(100, Math.round(((chunkEnd + 1) / fileSize) * 100))
        opts.onProgress?.(pct, chunkEnd + 1, fileSize)

        if (putRes.status === 200 || putRes.status === 201) {
          const result = (await putRes.json()) as { id?: string }
          const videoId = result.id ?? 'unknown'
          if (videoId !== 'unknown') {
            await nachUploadAktionenCli({
              accessToken,
              videoId,
              settings: built.settings,
              effectivePrivacy: built.effectivePrivacy,
              publishAt: built.publishAt,
              pinnedComment: opts.pinnedComment,
            })
          }
          return {
            videoId,
            studioUrl: `https://studio.youtube.com/video/${videoId}/edit`,
            channelTitle,
          }
        }
        if (putRes.status === 308) {
          offset = chunkEnd + 1
          letzterFehler = null
          break
        }
        const errText = (await putRes.text()).slice(0, 260)
        if ((putRes.status === 429 || putRes.status >= 500) && versuch < 3) {
          throw new Error(`YouTube Chunk HTTP ${putRes.status}: ${errText}`)
        }
        throw new Error(`YouTube Chunk-Upload fehlgeschlagen (${putRes.status}): ${errText}`)
      } catch (err) {
        letzterFehler = err instanceof Error ? err : new Error(String(err))
        if (versuch < 3) {
          await new Promise((r) => setTimeout(r, versuch * 2000))
        }
      }
    }

    if (letzterFehler) throw letzterFehler
  }

  throw new Error('YouTube Cloud-Upload endete ohne Video-ID.')
}
