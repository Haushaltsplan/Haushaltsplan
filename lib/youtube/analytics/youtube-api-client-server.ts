/**
 * Offizieller Client für die YouTube Data API v3 und die YouTube Analytics API v2 (`server-only`).
 * Authentifizierung: OAuth 2.0 via Supabase (`youtube_oauth_tokens`) mit automatischem Token-Refresh
 * oder Fallback über `YOUTUBE_REFRESH_TOKEN` in `.env.local` (niemals hardcoded).
 */
import 'server-only'

import {
  deviceTypeLabel,
  parseIso8601Duration,
  trafficSourceLabel,
} from '@/lib/youtube/analytics/analytics-config'
import type {
  DeviceTypeEntry,
  RetentionPoint,
  TrafficSourceEntry,
} from '@/lib/youtube/analytics/analytics-types'
import { frischesYoutubeAccessToken } from '@/lib/youtube/youtube-oauth-server'

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const DATA_API_BASE = 'https://www.googleapis.com/youtube/v3'
const ANALYTICS_API_BASE = 'https://youtubeanalytics.googleapis.com/v2/reports'

export class YoutubeAnalyticsScopeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'YoutubeAnalyticsScopeError'
  }
}

export interface YoutubeChannelMeta {
  channelId: string
  channelTitle: string
  uploadsPlaylistId: string | null
  totalSubscribers: number | null
  totalVideos: number | null
}

export interface YoutubeVideoMeta {
  videoId: string
  channelId: string | null
  title: string
  description: string
  publishedAt: string
  durationSeconds: number
  tags: string[]
  thumbnailUrl: string | null
  privacyStatus: string | null
  statsViews: number
  statsLikes: number
  statsComments: number
}

export interface YoutubeBaseMetrics {
  views: number
  engagedViews: number | null
  estimatedMinutesWatched: number
  averageViewDuration: number
  averageViewPercentage: number
  likes: number
  comments: number
  subscribersGained: number
  subscribersLost: number
}

export interface YoutubeVideoAnalyticsPayload {
  metrics: YoutubeBaseMetrics
  trafficSources: TrafficSourceEntry[]
  deviceTypes: DeviceTypeEntry[]
  retentionCurve: RetentionPoint[]
  warnings: string[]
}

export interface YoutubeChannelAnalyticsPayload {
  metrics: YoutubeBaseMetrics
  trafficSources: TrafficSourceEntry[]
  deviceTypes: DeviceTypeEntry[]
  warnings: string[]
}

async function tauscheEnvRefreshToken(): Promise<{ accessToken: string; channelId: string | null; channelTitle: string | null } | null> {
  const refreshToken = process.env.YOUTUBE_REFRESH_TOKEN?.trim()
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim()
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim()
  if (!refreshToken || !clientId || !clientSecret) return null

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
  })
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`YOUTUBE_REFRESH_TOKEN Refresh fehlgeschlagen (${res.status}): ${text.slice(0, 220)}`)
  }
  const j = (await res.json()) as { access_token?: string }
  if (!j.access_token) {
    throw new Error('Google lieferte kein access_token für YOUTUBE_REFRESH_TOKEN.')
  }
  return { accessToken: j.access_token, channelId: null, channelTitle: null }
}

/**
 * Liefert ein gültiges OAuth-Access-Token für die YouTube Data & Analytics APIs.
 * Primär: bestehender Supabase-OAuth-Store; Fallback: `YOUTUBE_REFRESH_TOKEN` aus Env.
 */
export async function holeYoutubeAnalyticsAccessToken(ownerUserId?: string): Promise<{
  accessToken: string
  channelId: string | null
  channelTitle: string | null
}> {
  if (ownerUserId) {
    try {
      const tokens = await frischesYoutubeAccessToken(ownerUserId)
      return {
        accessToken: tokens.accessToken,
        channelId: tokens.channelId,
        channelTitle: tokens.channelTitle,
      }
    } catch (err) {
      const envFallback = await tauscheEnvRefreshToken().catch(() => null)
      if (envFallback) return envFallback
      throw err
    }
  }

  const envFallback = await tauscheEnvRefreshToken()
  if (envFallback) return envFallback
  throw new Error('Kein YouTube-OAuth-Token gefunden. Bitte Kanal im YouTube-Studio verbinden oder YOUTUBE_REFRESH_TOKEN in .env.local setzen.')
}

function pruefeScopeFehler(status: number, bodyText: string, kontext: string): void {
  if (
    status === 403 &&
    /insufficient|ACCESS_TOKEN_SCOPE_INSUFFICIENT|has not been used|disabled|notEnabled/i.test(bodyText)
  ) {
    throw new YoutubeAnalyticsScopeError(
      `${kontext}: Fehlende Berechtigung oder deaktivierte API. Bitte (1) in der Google Cloud Console „YouTube Data API v3“ und „YouTube Analytics API“ aktivieren und (2) den Kanal im YouTube-Studio einmal trennen & neu verbinden, damit die Scopes youtube.readonly und yt-analytics.readonly erteilt werden.`,
    )
  }
}

async function googleGetJson<T>(url: string, accessToken: string, kontext: string): Promise<{ ok: true; data: T } | { ok: false; status: number; text: string }> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    pruefeScopeFehler(res.status, text, kontext)
    return { ok: false, status: res.status, text }
  }
  const data = (await res.json()) as T
  return { ok: true, data }
}

function toNum(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function todayUtcDate(): string {
  return new Date().toISOString().slice(0, 10)
}

function clampStartDate(isoDate: string): string {
  const d = isoDate.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return '2020-01-01'
  return d < '2010-01-01' ? '2010-01-01' : d
}

interface AnalyticsApiResponse {
  columnHeaders?: Array<{ name: string; columnType?: string; dataType?: string }>
  rows?: Array<Array<string | number>>
}

function mapRowsByHeader(res: AnalyticsApiResponse): Array<Record<string, string | number>> {
  const headers = res.columnHeaders ?? []
  const rows = res.rows ?? []
  return rows.map((row) => {
    const obj: Record<string, string | number> = {}
    headers.forEach((h, idx) => {
      obj[h.name] = row[idx] ?? 0
    })
    return obj
  })
}

/** Lädt Kanal-Metadaten, Uploads-Playlist und aktuelle Kanal-Gesamtwerte (Data API v3). */
export async function ladeKanalMeta(accessToken: string): Promise<YoutubeChannelMeta> {
  const url = `${DATA_API_BASE}/channels?part=snippet,contentDetails,statistics&mine=true`
  const res = await googleGetJson<{
    items?: Array<{
      id?: string
      snippet?: { title?: string }
      contentDetails?: { relatedPlaylists?: { uploads?: string } }
      statistics?: { subscriberCount?: string; videoCount?: string }
    }>
  }>(url, accessToken, 'YouTube Channels API')

  if (!res.ok) {
    throw new Error(`YouTube Data API (channels) HTTP ${res.status}: ${res.text.slice(0, 220)}`)
  }
  const ch = res.data.items?.[0]
  if (!ch?.id) {
    throw new Error('Kein YouTube-Kanal für dieses Google-Konto gefunden.')
  }
  return {
    channelId: ch.id,
    channelTitle: ch.snippet?.title ?? 'Unbenannter Kanal',
    uploadsPlaylistId: ch.contentDetails?.relatedPlaylists?.uploads ?? null,
    totalSubscribers: ch.statistics?.subscriberCount != null ? toNum(ch.statistics.subscriberCount) : null,
    totalVideos: ch.statistics?.videoCount != null ? toNum(ch.statistics.videoCount) : null,
  }
}

/** Lädt die neuesten Videos eines Kanals inkl. Titel, Länge, Veröffentlichungsdatum und Tags (Data API v3). */
export async function ladeKanalVideos(
  accessToken: string,
  uploadsPlaylistId: string,
  maxVideos = 40,
): Promise<YoutubeVideoMeta[]> {
  const ids: string[] = []
  let pageToken: string | undefined

  while (ids.length < maxVideos) {
    const batch = Math.min(50, maxVideos - ids.length)
    const u = new URL(`${DATA_API_BASE}/playlistItems`)
    u.searchParams.set('part', 'contentDetails')
    u.searchParams.set('playlistId', uploadsPlaylistId)
    u.searchParams.set('maxResults', String(batch))
    if (pageToken) u.searchParams.set('pageToken', pageToken)

    const res = await googleGetJson<{
      items?: Array<{ contentDetails?: { videoId?: string } }>
      nextPageToken?: string
    }>(u.toString(), accessToken, 'YouTube PlaylistItems API')

    if (!res.ok) {
      throw new Error(`YouTube Data API (playlistItems) HTTP ${res.status}: ${res.text.slice(0, 220)}`)
    }
    for (const it of res.data.items ?? []) {
      const vid = it.contentDetails?.videoId?.trim()
      if (vid && !ids.includes(vid)) ids.push(vid)
    }
    pageToken = res.data.nextPageToken
    if (!pageToken || (res.data.items?.length ?? 0) === 0) break
  }

  const out: YoutubeVideoMeta[] = []
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50)
    const u = new URL(`${DATA_API_BASE}/videos`)
    u.searchParams.set('part', 'snippet,contentDetails,statistics,status')
    u.searchParams.set('id', chunk.join(','))

    const res = await googleGetJson<{
      items?: Array<{
        id?: string
        snippet?: {
          channelId?: string
          title?: string
          description?: string
          publishedAt?: string
          tags?: string[]
          thumbnails?: {
            maxres?: { url?: string }
            standard?: { url?: string }
            high?: { url?: string }
            medium?: { url?: string }
            default?: { url?: string }
          }
        }
        contentDetails?: { duration?: string }
        statistics?: { viewCount?: string; likeCount?: string; commentCount?: string }
        status?: { privacyStatus?: string }
      }>
    }>(u.toString(), accessToken, 'YouTube Videos API')

    if (!res.ok) {
      throw new Error(`YouTube Data API (videos) HTTP ${res.status}: ${res.text.slice(0, 220)}`)
    }

    for (const item of res.data.items ?? []) {
      if (!item.id) continue
      const sn = item.snippet
      const thumbs = sn?.thumbnails
      out.push({
        videoId: item.id,
        channelId: sn?.channelId ?? null,
        title: sn?.title ?? item.id,
        description: sn?.description ?? '',
        publishedAt: sn?.publishedAt ?? new Date().toISOString(),
        durationSeconds: parseIso8601Duration(item.contentDetails?.duration),
        tags: Array.isArray(sn?.tags) ? sn.tags.map(String) : [],
        thumbnailUrl: thumbs?.medium?.url ?? thumbs?.high?.url ?? thumbs?.default?.url ?? null,
        privacyStatus: item.status?.privacyStatus ?? null,
        statsViews: toNum(item.statistics?.viewCount),
        statsLikes: toNum(item.statistics?.likeCount),
        statsComments: toNum(item.statistics?.commentCount),
      })
    }
  }

  return out.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
}

async function queryAnalyticsReport(
  accessToken: string,
  params: Record<string, string>,
  kontext: string,
): Promise<{ ok: true; rows: Array<Record<string, string | number>> } | { ok: false; status: number; text: string }> {
  const u = new URL(ANALYTICS_API_BASE)
  u.searchParams.set('ids', 'channel==MINE')
  for (const [k, v] of Object.entries(params)) {
    u.searchParams.set(k, v)
  }
  const res = await googleGetJson<AnalyticsApiResponse>(u.toString(), accessToken, kontext)
  if (!res.ok) return res
  return { ok: true, rows: mapRowsByHeader(res.data) }
}

async function ladeBasisMetrikenMitFallback(
  accessToken: string,
  startDate: string,
  endDate: string,
  filters: string | null,
  kontext: string,
): Promise<{ metrics: YoutubeBaseMetrics; warning: string | null }> {
  const fullMetrics =
    'views,engagedViews,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,subscribersGained,subscribersLost'
  const fallbackMetrics =
    'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,subscribersGained,subscribersLost'

  const baseParams: Record<string, string> = { startDate, endDate, metrics: fullMetrics }
  if (filters) baseParams.filters = filters

  let res = await queryAnalyticsReport(accessToken, baseParams, kontext)
  let usedEngaged = true
  let warning: string | null = null

  if (!res.ok && res.status === 400) {
    usedEngaged = false
    const retryParams: Record<string, string> = { startDate, endDate, metrics: fallbackMetrics }
    if (filters) retryParams.filters = filters
    res = await queryAnalyticsReport(accessToken, retryParams, kontext)
    if (res.ok) {
      warning = `${kontext}: engagedViews nicht verfügbar, Fallback ohne engagedViews genutzt.`
    }
  }

  if (!res.ok) {
    throw new Error(`${kontext} HTTP ${res.status}: ${res.text.slice(0, 220)}`)
  }

  const row = res.rows[0] ?? {}
  return {
    metrics: {
      views: Math.round(toNum(row.views)),
      engagedViews: usedEngaged && row.engagedViews != null ? Math.round(toNum(row.engagedViews)) : null,
      estimatedMinutesWatched: Math.round(toNum(row.estimatedMinutesWatched) * 100) / 100,
      averageViewDuration: Math.round(toNum(row.averageViewDuration) * 100) / 100,
      averageViewPercentage: Math.round(toNum(row.averageViewPercentage) * 100) / 100,
      likes: Math.round(toNum(row.likes)),
      comments: Math.round(toNum(row.comments)),
      subscribersGained: Math.round(toNum(row.subscribersGained)),
      subscribersLost: Math.round(toNum(row.subscribersLost)),
    },
    warning,
  }
}

async function ladeTrafficSources(
  accessToken: string,
  startDate: string,
  endDate: string,
  filters: string | null,
  kontext: string,
): Promise<TrafficSourceEntry[]> {
  const params: Record<string, string> = {
    startDate,
    endDate,
    dimensions: 'insightTrafficSourceType',
    metrics: 'views,estimatedMinutesWatched',
    sort: '-views',
  }
  if (filters) params.filters = filters

  const res = await queryAnalyticsReport(accessToken, params, kontext)
  if (!res.ok) return []

  const totalViews = res.rows.reduce((acc, r) => acc + toNum(r.views), 0)
  return res.rows
    .map((r) => {
      const sourceType = String(r.insightTrafficSourceType ?? 'UNKNOWN')
      const views = Math.round(toNum(r.views))
      return {
        sourceType,
        label: trafficSourceLabel(sourceType),
        views,
        watchTimeMinutes: Math.round(toNum(r.estimatedMinutesWatched) * 10) / 10,
        sharePct: totalViews > 0 ? Math.round((views / totalViews) * 1000) / 10 : 0,
      }
    })
    .filter((t) => t.views > 0)
}

async function ladeDeviceTypes(
  accessToken: string,
  startDate: string,
  endDate: string,
  filters: string | null,
  durationSeconds: number,
  kontext: string,
): Promise<DeviceTypeEntry[]> {
  const params: Record<string, string> = {
    startDate,
    endDate,
    dimensions: 'deviceType',
    metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage',
    sort: '-views',
  }
  if (filters) params.filters = filters

  let res = await queryAnalyticsReport(accessToken, params, kontext)
  let hasPct = true
  if (!res.ok && res.status === 400) {
    hasPct = false
    const fallbackParams: Record<string, string> = {
      startDate,
      endDate,
      dimensions: 'deviceType',
      metrics: 'views,estimatedMinutesWatched,averageViewDuration',
      sort: '-views',
    }
    if (filters) fallbackParams.filters = filters
    res = await queryAnalyticsReport(accessToken, fallbackParams, kontext)
  }
  if (!res.ok) return []

  const totalViews = res.rows.reduce((acc, r) => acc + toNum(r.views), 0)
  return res.rows
    .map((r) => {
      const deviceType = String(r.deviceType ?? 'UNKNOWN_PLATFORM')
      const views = Math.round(toNum(r.views))
      const avgViewDuration = Math.round(toNum(r.averageViewDuration) * 10) / 10
      const avgViewPercentage = hasPct
        ? Math.round(toNum(r.averageViewPercentage) * 10) / 10
        : durationSeconds > 0
          ? Math.round(Math.min(100, (avgViewDuration / durationSeconds) * 100) * 10) / 10
          : 0
      return {
        deviceType,
        label: deviceTypeLabel(deviceType),
        views,
        watchTimeMinutes: Math.round(toNum(r.estimatedMinutesWatched) * 10) / 10,
        avgViewDuration,
        avgViewPercentage,
        sharePct: totalViews > 0 ? Math.round((views / totalViews) * 1000) / 10 : 0,
      }
    })
    .filter((d) => d.views > 0)
}

async function ladeRetentionKurve(
  accessToken: string,
  videoId: string,
  startDate: string,
  endDate: string,
  durationSeconds: number,
): Promise<RetentionPoint[]> {
  // Primär ORGANIC-Traffic, um bezahlte/verzerrte Peaks zu vermeiden
  const orgRes = await queryAnalyticsReport(
    accessToken,
    {
      startDate,
      endDate,
      dimensions: 'elapsedVideoTimeRatio',
      metrics: 'audienceWatchRatio,relativeRetentionPerformance',
      filters: `video==${videoId};audienceType==ORGANIC`,
      sort: 'elapsedVideoTimeRatio',
    },
    'YouTube Retention API (organic)',
  )

  let rows = orgRes.ok ? orgRes.rows : []
  if (rows.length === 0) {
    const allRes = await queryAnalyticsReport(
      accessToken,
      {
        startDate,
        endDate,
        dimensions: 'elapsedVideoTimeRatio',
        metrics: 'audienceWatchRatio,relativeRetentionPerformance',
        filters: `video==${videoId}`,
        sort: 'elapsedVideoTimeRatio',
      },
      'YouTube Retention API',
    )
    if (allRes.ok) rows = allRes.rows
  }

  return rows
    .map((r) => {
      const elapsedRatio = Math.round(toNum(r.elapsedVideoTimeRatio) * 10000) / 10000
      const audienceWatchRatio = Math.round(toNum(r.audienceWatchRatio) * 10000) / 10000
      const relRaw = r.relativeRetentionPerformance
      const relativeRetentionPerformance =
        relRaw != null && Number.isFinite(Number(relRaw))
          ? Math.round(Number(relRaw) * 10000) / 10000
          : null
      return {
        elapsedRatio,
        elapsedSeconds: Math.round(elapsedRatio * durationSeconds),
        audienceWatchRatio,
        relativeRetentionPerformance,
      }
    })
    .sort((a, b) => a.elapsedRatio - b.elapsedRatio)
}

/** Lädt Kanal-Performance der letzten `windowDays` Tage inkl. Traffic- und Geräte-Split. */
export async function ladeKanalAnalytics(
  accessToken: string,
  windowDays = 28,
): Promise<YoutubeChannelAnalyticsPayload> {
  const endDate = todayUtcDate()
  const start = new Date(Date.now() - windowDays * 86_400_000).toISOString().slice(0, 10)
  const warnings: string[] = []

  const { metrics, warning } = await ladeBasisMetrikenMitFallback(
    accessToken,
    start,
    endDate,
    null,
    'YouTube Analytics Kanal-Basis',
  )
  if (warning) warnings.push(warning)

  const [trafficSources, deviceTypes] = await Promise.all([
    ladeTrafficSources(accessToken, start, endDate, null, 'YouTube Analytics Kanal-Traffic'),
    ladeDeviceTypes(accessToken, start, endDate, null, 0, 'YouTube Analytics Kanal-Geräte'),
  ])

  return { metrics, trafficSources, deviceTypes, warnings }
}

/** Lädt alle Performance-Daten eines einzelnen Videos (Basis, Traffic, Geräte, Retention-Kurve). */
export async function ladeVideoAnalyticsKomplett(
  accessToken: string,
  videoId: string,
  publishedAtIso: string,
  durationSeconds: number,
): Promise<YoutubeVideoAnalyticsPayload> {
  const startDate = clampStartDate(publishedAtIso)
  const endDate = todayUtcDate()
  const filter = `video==${videoId}`
  const warnings: string[] = []

  const { metrics, warning } = await ladeBasisMetrikenMitFallback(
    accessToken,
    startDate,
    endDate,
    filter,
    `YouTube Analytics Video (${videoId})`,
  )
  if (warning) warnings.push(warning)

  const [trafficSources, deviceTypes, retentionCurve] = await Promise.all([
    ladeTrafficSources(accessToken, startDate, endDate, filter, `Traffic (${videoId})`),
    ladeDeviceTypes(accessToken, startDate, endDate, filter, durationSeconds, `Geräte (${videoId})`),
    ladeRetentionKurve(accessToken, videoId, startDate, endDate, durationSeconds),
  ])

  return { metrics, trafficSources, deviceTypes, retentionCurve, warnings }
}
