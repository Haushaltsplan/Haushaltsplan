/**
 * Offizieller Client für die YouTube Data API v3 und die YouTube Analytics API v2 (`server-only`).
 * v2 Maximum Data:
 * - Erweiterte Basis-Metriken (`shares`, `dislikes`, `videosAddedToPlaylists`, `cardClickRate`, `engagedViews`)
 * - Kanal- & Video-Dimensionen: `day` (Velocity), `country`, `subscribedStatus`, `insightPlaybackLocationType`,
 *   `operatingSystem`, `ageGroup,gender` (Demografie), `insightTrafficSourceDetail` (Suchbegriffe,
 *   vorschlagende Videos inkl. Titel-Lookup & externe Referrer).
 * - Automatische Fallbacks bei HTTP 400 / fehlenden Berechtigungen für einzelne Dimensionen.
 */
import 'server-only'

import {
  countryLabel,
  deviceTypeLabel,
  osLabel,
  parseIso8601Duration,
  playbackLocationLabel,
  subscribedStatusLabel,
  trafficSourceLabel,
} from '@/lib/youtube/analytics/analytics-config'
import type {
  CountryBreakdownEntry,
  DailyTrendPoint,
  DemographicEntry,
  DeviceTypeEntry,
  ExternalSourceEntry,
  OperatingSystemEntry,
  PlaybackLocationEntry,
  RetentionPoint,
  SearchTermEntry,
  SubscribedStatusEntry,
  SuggestedSourceEntry,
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
  dislikes: number
  comments: number
  shares: number
  playlistAdds: number
  cardClickRate: number | null
  subscribersGained: number
  subscribersLost: number
}

export interface YoutubeVideoAnalyticsPayload {
  metrics: YoutubeBaseMetrics
  trafficSources: TrafficSourceEntry[]
  deviceTypes: DeviceTypeEntry[]
  subscribedStatus: SubscribedStatusEntry[]
  playbackLocations: PlaybackLocationEntry[]
  countries: CountryBreakdownEntry[]
  searchTerms: SearchTermEntry[]
  suggestedSources: SuggestedSourceEntry[]
  dailyVelocity: DailyTrendPoint[]
  retentionCurve: RetentionPoint[]
  warnings: string[]
}

export interface YoutubeChannelAnalyticsPayload {
  metrics: YoutubeBaseMetrics
  trafficSources: TrafficSourceEntry[]
  deviceTypes: DeviceTypeEntry[]
  dailyTrend: DailyTrendPoint[]
  countries: CountryBreakdownEntry[]
  subscribedStatus: SubscribedStatusEntry[]
  playbackLocations: PlaybackLocationEntry[]
  operatingSystems: OperatingSystemEntry[]
  demographics: DemographicEntry[]
  topSearchTerms: SearchTermEntry[]
  topSuggestedSources: SuggestedSourceEntry[]
  topExternalSources: ExternalSourceEntry[]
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

function round1(n: number): number {
  return Math.round(n * 10) / 10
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

/** Batch-Lookup von Video-Titeln & Kanalnamen für `topSuggestedSources` (Data API v3). */
async function loeseVideoTitelBatch(
  accessToken: string,
  videoIds: string[],
): Promise<Map<string, { title: string; channelTitle: string | null }>> {
  const map = new Map<string, { title: string; channelTitle: string | null }>()
  const unique = [...new Set(videoIds.filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id)))].slice(0, 50)
  if (unique.length === 0) return map

  const u = new URL(`${DATA_API_BASE}/videos`)
  u.searchParams.set('part', 'snippet')
  u.searchParams.set('id', unique.join(','))
  const res = await googleGetJson<{
    items?: Array<{ id?: string; snippet?: { title?: string; channelTitle?: string } }>
  }>(u.toString(), accessToken, 'YouTube Suggested-Videos Lookup')
  if (!res.ok) return map

  for (const item of res.data.items ?? []) {
    if (item.id && item.snippet?.title) {
      map.set(item.id, {
        title: item.snippet.title,
        channelTitle: item.snippet.channelTitle ?? null,
      })
    }
  }
  return map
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
  const attempts = [
    {
      label: 'max-v2',
      metrics:
        'views,engagedViews,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,dislikes,comments,shares,videosAddedToPlaylists,cardClickRate,subscribersGained,subscribersLost',
      hasEngaged: true,
      hasCardClick: true,
    },
    {
      label: 'no-cardclick',
      metrics:
        'views,engagedViews,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,dislikes,comments,shares,videosAddedToPlaylists,subscribersGained,subscribersLost',
      hasEngaged: true,
      hasCardClick: false,
    },
    {
      label: 'core-engaged',
      metrics:
        'views,engagedViews,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,subscribersGained,subscribersLost',
      hasEngaged: true,
      hasCardClick: false,
    },
    {
      label: 'core-minimal',
      metrics:
        'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,subscribersGained,subscribersLost',
      hasEngaged: false,
      hasCardClick: false,
    },
  ]

  let lastErr: { status: number; text: string } = { status: 0, text: '' }
  for (const att of attempts) {
    const params: Record<string, string> = { startDate, endDate, metrics: att.metrics }
    if (filters) params.filters = filters
    const res = await queryAnalyticsReport(accessToken, params, kontext)
    if (res.ok) {
      const row = res.rows[0] ?? {}
      const warning =
        att.label === 'core-minimal'
          ? `${kontext}: Erweiterte Metriken/engagedViews nicht verfügbar, Minimal-Fallback genutzt.`
          : att.label === 'core-engaged'
            ? `${kontext}: shares/dislikes/playlistAdds nicht verfügbar.`
            : null
      return {
        metrics: {
          views: Math.round(toNum(row.views)),
          engagedViews: att.hasEngaged && row.engagedViews != null ? Math.round(toNum(row.engagedViews)) : null,
          estimatedMinutesWatched: Math.round(toNum(row.estimatedMinutesWatched) * 100) / 100,
          averageViewDuration: Math.round(toNum(row.averageViewDuration) * 100) / 100,
          averageViewPercentage: Math.round(toNum(row.averageViewPercentage) * 100) / 100,
          likes: Math.round(toNum(row.likes)),
          dislikes: Math.round(toNum(row.dislikes)),
          comments: Math.round(toNum(row.comments)),
          shares: Math.round(toNum(row.shares)),
          playlistAdds: Math.round(toNum(row.videosAddedToPlaylists)),
          cardClickRate:
            att.hasCardClick && row.cardClickRate != null && Number.isFinite(Number(row.cardClickRate))
              ? Math.round(toNum(row.cardClickRate) * 1000) / 1000
              : null,
          subscribersGained: Math.round(toNum(row.subscribersGained)),
          subscribersLost: Math.round(toNum(row.subscribersLost)),
        },
        warning,
      }
    }
    lastErr = { status: res.status, text: res.text }
    if (res.status !== 400) break
  }

  throw new Error(`${kontext} HTTP ${lastErr.status}: ${lastErr.text.slice(0, 220)}`)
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
        watchTimeMinutes: round1(toNum(r.estimatedMinutesWatched)),
        sharePct: totalViews > 0 ? round1((views / totalViews) * 100) : 0,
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
    const fb: Record<string, string> = {
      startDate,
      endDate,
      dimensions: 'deviceType',
      metrics: 'views,estimatedMinutesWatched,averageViewDuration',
      sort: '-views',
    }
    if (filters) fb.filters = filters
    res = await queryAnalyticsReport(accessToken, fb, kontext)
  }
  if (!res.ok) return []

  const totalViews = res.rows.reduce((acc, r) => acc + toNum(r.views), 0)
  return res.rows
    .map((r) => {
      const deviceType = String(r.deviceType ?? 'UNKNOWN_PLATFORM')
      const views = Math.round(toNum(r.views))
      const avgViewDuration = round1(toNum(r.averageViewDuration))
      const avgViewPercentage = hasPct
        ? round1(toNum(r.averageViewPercentage))
        : durationSeconds > 0
          ? round1(Math.min(100, (avgViewDuration / durationSeconds) * 100))
          : 0
      return {
        deviceType,
        label: deviceTypeLabel(deviceType),
        views,
        watchTimeMinutes: round1(toNum(r.estimatedMinutesWatched)),
        avgViewDuration,
        avgViewPercentage,
        sharePct: totalViews > 0 ? round1((views / totalViews) * 100) : 0,
      }
    })
    .filter((d) => d.views > 0)
}

async function ladeTagesVerlauf(
  accessToken: string,
  startDate: string,
  endDate: string,
  filters: string | null,
  kontext: string,
): Promise<DailyTrendPoint[]> {
  let hasEngaged = true
  const baseParams: Record<string, string> = {
    startDate,
    endDate,
    dimensions: 'day',
    metrics: 'views,engagedViews,estimatedMinutesWatched,subscribersGained,subscribersLost',
    sort: 'day',
  }
  if (filters) baseParams.filters = filters

  let res = await queryAnalyticsReport(accessToken, baseParams, kontext)
  if (!res.ok && res.status === 400) {
    hasEngaged = false
    const fb: Record<string, string> = {
      startDate,
      endDate,
      dimensions: 'day',
      metrics: 'views,estimatedMinutesWatched,subscribersGained,subscribersLost',
      sort: 'day',
    }
    if (filters) fb.filters = filters
    res = await queryAnalyticsReport(accessToken, fb, kontext)
  }
  if (!res.ok) return []

  return res.rows.map((r) => {
    const gained = Math.round(toNum(r.subscribersGained))
    const lost = Math.round(toNum(r.subscribersLost))
    return {
      date: String(r.day ?? ''),
      views: Math.round(toNum(r.views)),
      engagedViews: hasEngaged && r.engagedViews != null ? Math.round(toNum(r.engagedViews)) : null,
      watchTimeMinutes: round1(toNum(r.estimatedMinutesWatched)),
      subscribersGained: gained,
      subscribersLost: lost,
      netSubscribers: gained - lost,
    }
  })
}

async function ladeLaenderSplit(
  accessToken: string,
  startDate: string,
  endDate: string,
  filters: string | null,
  durationSeconds: number,
  maxResults: number,
  kontext: string,
  totalDenominatorViews?: number | null,
): Promise<CountryBreakdownEntry[]> {
  const params: Record<string, string> = {
    startDate,
    endDate,
    dimensions: 'country',
    metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage',
    sort: '-views',
    maxResults: String(maxResults),
  }
  if (filters) params.filters = filters
  let res = await queryAnalyticsReport(accessToken, params, kontext)
  let hasPct = true
  if (!res.ok && res.status === 400) {
    hasPct = false
    const fb: Record<string, string> = {
      startDate,
      endDate,
      dimensions: 'country',
      metrics: 'views,estimatedMinutesWatched,averageViewDuration',
      sort: '-views',
      maxResults: String(maxResults),
    }
    if (filters) fb.filters = filters
    res = await queryAnalyticsReport(accessToken, fb, kontext)
  }
  if (!res.ok) return []

  const sumViews = res.rows.reduce((acc, r) => acc + toNum(r.views), 0)
  const denom =
    totalDenominatorViews != null && totalDenominatorViews > 0 ? totalDenominatorViews : sumViews
  return res.rows
    .map((r) => {
      const countryCode = String(r.country ?? 'ZZ').toUpperCase()
      const views = Math.round(toNum(r.views))
      const avgViewDuration = round1(toNum(r.averageViewDuration))
      const avgViewPercentage = hasPct
        ? round1(toNum(r.averageViewPercentage))
        : durationSeconds > 0
          ? round1(Math.min(100, (avgViewDuration / durationSeconds) * 100))
          : 0
      return {
        countryCode,
        label: countryLabel(countryCode),
        views,
        watchTimeMinutes: round1(toNum(r.estimatedMinutesWatched)),
        avgViewDuration,
        avgViewPercentage,
        sharePct: denom > 0 ? round1((views / denom) * 100) : 0,
      }
    })
    .filter((c) => c.views > 0)
}

async function ladeAbonnentenStatus(
  accessToken: string,
  startDate: string,
  endDate: string,
  filters: string | null,
  durationSeconds: number,
  kontext: string,
): Promise<SubscribedStatusEntry[]> {
  const params: Record<string, string> = {
    startDate,
    endDate,
    dimensions: 'subscribedStatus',
    metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage',
    sort: '-views',
  }
  if (filters) params.filters = filters
  let res = await queryAnalyticsReport(accessToken, params, kontext)
  let hasPct = true
  if (!res.ok && res.status === 400) {
    hasPct = false
    const fb: Record<string, string> = {
      startDate,
      endDate,
      dimensions: 'subscribedStatus',
      metrics: 'views,estimatedMinutesWatched,averageViewDuration',
      sort: '-views',
    }
    if (filters) fb.filters = filters
    res = await queryAnalyticsReport(accessToken, fb, kontext)
  }
  if (!res.ok) return []

  const totalViews = res.rows.reduce((acc, r) => acc + toNum(r.views), 0)
  return res.rows
    .map((r) => {
      const status = String(r.subscribedStatus ?? 'UNSUBSCRIBED').toUpperCase()
      const views = Math.round(toNum(r.views))
      const avgViewDuration = round1(toNum(r.averageViewDuration))
      const avgViewPercentage = hasPct
        ? round1(toNum(r.averageViewPercentage))
        : durationSeconds > 0
          ? round1(Math.min(100, (avgViewDuration / durationSeconds) * 100))
          : 0
      return {
        status,
        label: subscribedStatusLabel(status),
        views,
        watchTimeMinutes: round1(toNum(r.estimatedMinutesWatched)),
        avgViewDuration,
        avgViewPercentage,
        sharePct: totalViews > 0 ? round1((views / totalViews) * 100) : 0,
      }
    })
    .filter((s) => s.views > 0)
}

async function ladeWiedergabeOrte(
  accessToken: string,
  startDate: string,
  endDate: string,
  filters: string | null,
  kontext: string,
): Promise<PlaybackLocationEntry[]> {
  const params: Record<string, string> = {
    startDate,
    endDate,
    dimensions: 'insightPlaybackLocationType',
    metrics: 'views,estimatedMinutesWatched',
    sort: '-views',
  }
  if (filters) params.filters = filters
  const res = await queryAnalyticsReport(accessToken, params, kontext)
  if (!res.ok) return []

  const totalViews = res.rows.reduce((acc, r) => acc + toNum(r.views), 0)
  return res.rows
    .map((r) => {
      const locationType = String(r.insightPlaybackLocationType ?? 'YT_OTHER').toUpperCase()
      const views = Math.round(toNum(r.views))
      return {
        locationType,
        label: playbackLocationLabel(locationType),
        views,
        watchTimeMinutes: round1(toNum(r.estimatedMinutesWatched)),
        sharePct: totalViews > 0 ? round1((views / totalViews) * 100) : 0,
      }
    })
    .filter((l) => l.views > 0)
}

async function ladeBetriebssysteme(
  accessToken: string,
  startDate: string,
  endDate: string,
  kontext: string,
  totalDenominatorViews?: number | null,
): Promise<OperatingSystemEntry[]> {
  const res = await queryAnalyticsReport(
    accessToken,
    {
      startDate,
      endDate,
      dimensions: 'operatingSystem',
      metrics: 'views,estimatedMinutesWatched',
      sort: '-views',
      maxResults: '10',
    },
    kontext,
  )
  if (!res.ok) return []
  const sumViews = res.rows.reduce((acc, r) => acc + toNum(r.views), 0)
  const denom =
    totalDenominatorViews != null && totalDenominatorViews > 0 ? totalDenominatorViews : sumViews
  return res.rows
    .map((r) => {
      const os = String(r.operatingSystem ?? 'UNKNOWN_OS').toUpperCase()
      const views = Math.round(toNum(r.views))
      return {
        os,
        label: osLabel(os),
        views,
        watchTimeMinutes: round1(toNum(r.estimatedMinutesWatched)),
        sharePct: denom > 0 ? round1((views / denom) * 100) : 0,
      }
    })
    .filter((o) => o.views > 0)
}

async function ladeDemografie(
  accessToken: string,
  startDate: string,
  endDate: string,
  kontext: string,
): Promise<DemographicEntry[]> {
  const res = await queryAnalyticsReport(
    accessToken,
    {
      startDate,
      endDate,
      dimensions: 'ageGroup,gender',
      metrics: 'viewerPercentage',
      sort: '-viewerPercentage',
    },
    kontext,
  )
  if (!res.ok) return []
  return res.rows
    .map((r) => ({
      ageGroup: String(r.ageGroup ?? '').replace(/^age/i, ''),
      gender: String(r.gender ?? '').toLowerCase(),
      viewerPercentage: round1(toNum(r.viewerPercentage)),
    }))
    .filter((d) => d.viewerPercentage > 0)
}

async function ladeTrafficSourceDetail(
  accessToken: string,
  startDate: string,
  endDate: string,
  sourceType: 'YT_SEARCH' | 'RELATED_VIDEO' | 'EXT_URL',
  videoId: string | null,
  maxResults: number,
  kontext: string,
  totalDenominatorViews?: number | null,
): Promise<Array<{ detail: string; views: number; watchTimeMinutes: number; sharePct: number }>> {
  const filter = videoId
    ? `video==${videoId};insightTrafficSourceType==${sourceType}`
    : `insightTrafficSourceType==${sourceType}`
  const res = await queryAnalyticsReport(
    accessToken,
    {
      startDate,
      endDate,
      dimensions: 'insightTrafficSourceDetail',
      metrics: 'views,estimatedMinutesWatched',
      filters: filter,
      sort: '-views',
      maxResults: String(maxResults),
    },
    kontext,
  )
  if (!res.ok) return []
  const sumViews = res.rows.reduce((acc, r) => acc + toNum(r.views), 0)
  const denom =
    totalDenominatorViews != null && totalDenominatorViews > 0 ? totalDenominatorViews : sumViews
  return res.rows
    .map((r) => {
      const detail = String(r.insightTrafficSourceDetail ?? '').trim()
      const views = Math.round(toNum(r.views))
      return {
        detail,
        views,
        watchTimeMinutes: round1(toNum(r.estimatedMinutesWatched)),
        sharePct: denom > 0 ? round1((views / denom) * 100) : 0,
      }
    })
    .filter((d) => d.detail.length > 0 && d.views > 0)
}

async function ladeRetentionKurve(
  accessToken: string,
  videoId: string,
  startDate: string,
  endDate: string,
  durationSeconds: number,
): Promise<RetentionPoint[]> {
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

/** Lädt maximale Kanal-Analytics der letzten `windowDays` Tage (inkl. Trend, Länder, Zielgruppe, SEO & Suggested). */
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

  const [
    trafficSources,
    deviceTypes,
    dailyTrend,
    rawCountries,
    subscribedStatus,
    playbackLocations,
    rawOperatingSystems,
    demographics,
  ] = await Promise.all([
    ladeTrafficSources(accessToken, start, endDate, null, 'Kanal-Traffic'),
    ladeDeviceTypes(accessToken, start, endDate, null, 0, 'Kanal-Geräte'),
    ladeTagesVerlauf(accessToken, start, endDate, null, 'Kanal-Tagesverlauf'),
    ladeLaenderSplit(accessToken, start, endDate, null, 0, 15, 'Kanal-Länder', metrics.views),
    ladeAbonnentenStatus(accessToken, start, endDate, null, 0, 'Kanal-Abo-Status'),
    ladeWiedergabeOrte(accessToken, start, endDate, null, 'Kanal-Wiedergabeorte'),
    ladeBetriebssysteme(accessToken, start, endDate, 'Kanal-Betriebssysteme', metrics.views),
    ladeDemografie(accessToken, start, endDate, 'Kanal-Demografie'),
  ])

  const srcViews = (type: string): number | null => {
    const hit = trafficSources.find((t) => t.sourceType.toUpperCase() === type)
    return hit && hit.views > 0 ? hit.views : null
  }
  const searchTotalViews = srcViews('YT_SEARCH')
  const suggestedTotalViews = srcViews('RELATED_VIDEO')
  const externalTotalViews = srcViews('EXT_URL')

  const [rawSearchTerms, rawSuggested, rawExternal] = await Promise.all([
    ladeTrafficSourceDetail(accessToken, start, endDate, 'YT_SEARCH', null, 25, 'Kanal-Suchbegriffe', searchTotalViews),
    ladeTrafficSourceDetail(accessToken, start, endDate, 'RELATED_VIDEO', null, 20, 'Kanal-Suggested', suggestedTotalViews),
    ladeTrafficSourceDetail(accessToken, start, endDate, 'EXT_URL', null, 15, 'Kanal-Extern', externalTotalViews),
  ])

  const countries = rawCountries
  const operatingSystems = rawOperatingSystems

  const suggestedIds = rawSuggested.map((s) => s.detail)
  const titleMap = await loeseVideoTitelBatch(accessToken, suggestedIds)

  const topSearchTerms: SearchTermEntry[] = rawSearchTerms.map((t) => ({
    term: t.detail,
    views: t.views,
    watchTimeMinutes: t.watchTimeMinutes,
    sharePct: t.sharePct,
  }))
  const topSuggestedSources: SuggestedSourceEntry[] = rawSuggested.map((s) => {
    const meta = titleMap.get(s.detail)
    return {
      sourceVideoId: s.detail,
      title: meta?.title ?? null,
      channelTitle: meta?.channelTitle ?? null,
      views: s.views,
      watchTimeMinutes: s.watchTimeMinutes,
      sharePct: s.sharePct,
    }
  })
  const topExternalSources: ExternalSourceEntry[] = rawExternal.map((e) => ({
    source: e.detail,
    views: e.views,
    watchTimeMinutes: e.watchTimeMinutes,
    sharePct: e.sharePct,
  }))

  return {
    metrics,
    trafficSources,
    deviceTypes,
    dailyTrend,
    countries,
    subscribedStatus,
    playbackLocations,
    operatingSystems,
    demographics,
    topSearchTerms,
    topSuggestedSources,
    topExternalSources,
    warnings,
  }
}

/** Lädt alle Performance-Daten eines einzelnen Videos (Basis, Traffic, Geräte, Abo-Status, Orte, Länder, SEO, Velocity & Retention). */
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

  const [
    trafficSources,
    deviceTypes,
    subscribedStatus,
    playbackLocations,
    countries,
    dailyVelocity,
    retentionCurve,
  ] = await Promise.all([
    ladeTrafficSources(accessToken, startDate, endDate, filter, `Traffic (${videoId})`),
    ladeDeviceTypes(accessToken, startDate, endDate, filter, durationSeconds, `Geräte (${videoId})`),
    ladeAbonnentenStatus(accessToken, startDate, endDate, filter, durationSeconds, `Abo-Status (${videoId})`),
    ladeWiedergabeOrte(accessToken, startDate, endDate, filter, `Wiedergabeorte (${videoId})`),
    ladeLaenderSplit(accessToken, startDate, endDate, filter, durationSeconds, 10, `Länder (${videoId})`, metrics.views),
    ladeTagesVerlauf(accessToken, startDate, endDate, filter, `Velocity (${videoId})`),
    ladeRetentionKurve(accessToken, videoId, startDate, endDate, durationSeconds),
  ])

  const searchTotalViews = trafficSources.find((t) => t.sourceType.toUpperCase() === 'YT_SEARCH')?.views ?? null
  const suggestedTotalViews = trafficSources.find((t) => t.sourceType.toUpperCase() === 'RELATED_VIDEO')?.views ?? null

  const [rawSearchTerms, rawSuggested] = await Promise.all([
    ladeTrafficSourceDetail(
      accessToken,
      startDate,
      endDate,
      'YT_SEARCH',
      videoId,
      15,
      `Suchbegriffe (${videoId})`,
      searchTotalViews,
    ),
    durationSeconds > 0
      ? ladeTrafficSourceDetail(
          accessToken,
          startDate,
          endDate,
          'RELATED_VIDEO',
          videoId,
          10,
          `Suggested (${videoId})`,
          suggestedTotalViews,
        )
      : Promise.resolve([]),
  ])

  const suggestedTitleMap =
    rawSuggested.length > 0
      ? await loeseVideoTitelBatch(
          accessToken,
          rawSuggested.map((s) => s.detail),
        )
      : new Map<string, { title: string; channelTitle: string | null }>()

  const searchTerms: SearchTermEntry[] = rawSearchTerms.map((t) => ({
    term: t.detail,
    views: t.views,
    watchTimeMinutes: t.watchTimeMinutes,
    sharePct: t.sharePct,
  }))
  const suggestedSources: SuggestedSourceEntry[] = rawSuggested.map((s) => {
    const meta = suggestedTitleMap.get(s.detail)
    return {
      sourceVideoId: s.detail,
      title: meta?.title ?? null,
      channelTitle: meta?.channelTitle ?? null,
      views: s.views,
      watchTimeMinutes: s.watchTimeMinutes,
      sharePct: s.sharePct,
    }
  })

  return {
    metrics,
    trafficSources,
    deviceTypes,
    subscribedStatus,
    playbackLocations,
    countries,
    searchTerms,
    suggestedSources,
    dailyVelocity,
    retentionCurve,
    warnings,
  }
}
