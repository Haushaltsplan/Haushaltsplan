/**
 * Orchestriert den vollständigen Sync aus YouTube Data API v3 & YouTube Analytics API v2
 * in das Snapshot-System inkl. Drop-/Spike-Erkennung & statistischen Leitplanken (`server-only`).
 */
import 'server-only'

import { erkenneRetentionDropsUndSpikes } from '@/lib/youtube/analytics/analytics-aggregator'
import {
  bewerteDatenQualitaet,
  erkenneVideoFormat,
  klassifiziereSnapshotWindow,
  leseAnalyticsConfig,
} from '@/lib/youtube/analytics/analytics-config'
import {
  ladeAgentAuftragZuordnung,
  ladeExistierendeVideoZustaende,
  speichereKanalSnapshot,
  upsertVideoUndSnapshot,
} from '@/lib/youtube/analytics/analytics-store-server'
import {
  holeYoutubeAnalyticsAccessToken,
  ladeKanalAnalytics,
  ladeKanalMeta,
  ladeKanalVideos,
  ladeVideoAnalyticsKomplett,
  YoutubeAnalyticsScopeError,
} from '@/lib/youtube/analytics/youtube-api-client-server'
import type { AnalyticsGuardrailConfig } from '@/lib/youtube/analytics/analytics-types'

export interface YoutubeAnalyticsSyncResult {
  channelId: string
  channelTitle: string
  syncedVideos: number
  qualifiedCount: number
  insufficientCount: number
  warnings: string[]
  capturedAt: string
}

export async function synchronisiereYoutubeAnalytics(opts: {
  ownerUserId: string
  maxVideos?: number
  configOverrides?: Partial<AnalyticsGuardrailConfig>
  onProgress?: (msg: string) => void
}): Promise<YoutubeAnalyticsSyncResult> {
  const config = leseAnalyticsConfig(opts.configOverrides)
  const maxVideos = Math.min(100, Math.max(1, opts.maxVideos ?? 40))
  const warnings: string[] = []
  const log = opts.onProgress ?? (() => {})

  log('Prüfe OAuth-Token & YouTube-Kanal...')
  const { accessToken } = await holeYoutubeAnalyticsAccessToken(opts.ownerUserId)
  const channel = await ladeKanalMeta(accessToken)

  // Vorhandene Videos/CTR-Werte und Agent-Zuordnungen laden (bewahrt manuelle Tags!)
  const [{ videos: existingVideos, latestCtr }, agentMap] = await Promise.all([
    ladeExistierendeVideoZustaende(opts.ownerUserId),
    ladeAgentAuftragZuordnung(opts.ownerUserId),
  ])

  log(`Lade 28-Tage-Kanal-Analytics für "${channel.channelTitle}"...`)
  try {
    const chAnalytics = await ladeKanalAnalytics(accessToken, 28)
    warnings.push(...chAnalytics.warnings)
    await speichereKanalSnapshot(opts.ownerUserId, {
      channelId: channel.channelId,
      channelTitle: channel.channelTitle,
      windowDays: 28,
      views: chAnalytics.metrics.views,
      engagedViews: chAnalytics.metrics.engagedViews,
      estimatedMinutesWatched: chAnalytics.metrics.estimatedMinutesWatched,
      averageViewDuration: chAnalytics.metrics.averageViewDuration,
      averageViewPercentage: chAnalytics.metrics.averageViewPercentage,
      likes: chAnalytics.metrics.likes,
      comments: chAnalytics.metrics.comments,
      subscribersGained: chAnalytics.metrics.subscribersGained,
      subscribersLost: chAnalytics.metrics.subscribersLost,
      totalSubscribers: channel.totalSubscribers,
      totalVideos: channel.totalVideos,
      trafficSources: chAnalytics.trafficSources,
      deviceTypes: chAnalytics.deviceTypes,
    })
  } catch (err) {
    if (err instanceof YoutubeAnalyticsScopeError) throw err
    warnings.push(`Kanal-Snapshot übersprungen: ${err instanceof Error ? err.message : String(err)}`)
  }

  if (!channel.uploadsPlaylistId) {
    return {
      channelId: channel.channelId,
      channelTitle: channel.channelTitle,
      syncedVideos: 0,
      qualifiedCount: 0,
      insufficientCount: 0,
      warnings: [...warnings, 'Keine Uploads-Playlist für diesen Kanal gefunden.'],
      capturedAt: new Date().toISOString(),
    }
  }

  log(`Lade bis zu ${maxVideos} Videos über YouTube Data API v3...`)
  const videoList = await ladeKanalVideos(accessToken, channel.uploadsPlaylistId, maxVideos)

  let syncedVideos = 0
  let qualifiedCount = 0
  let insufficientCount = 0
  const nowMs = Date.now()
  const BATCH_SIZE = 3

  for (let i = 0; i < videoList.length; i += BATCH_SIZE) {
    const batch = videoList.slice(i, i + BATCH_SIZE)
    await Promise.all(
      batch.map(async (meta) => {
        try {
          const existing = existingVideos.get(meta.videoId)
          const agentHit = agentMap.get(meta.videoId) ?? null
          const videoType =
            existing && existing.videoType !== 'unknown'
              ? existing.videoType
              : erkenneVideoFormat({
                  title: meta.title,
                  durationSeconds: meta.durationSeconds,
                  agentTyp: agentHit?.typ ?? null,
                })
          const agentAuftragId = existing?.agentAuftragId ?? agentHit?.id ?? null

          const pubMs = Date.parse(meta.publishedAt)
          const videoAgeHours = Number.isFinite(pubMs)
            ? Math.max(0, Math.round(((nowMs - pubMs) / 3_600_000) * 100) / 100)
            : 0
          const snapshotWindow = klassifiziereSnapshotWindow(videoAgeHours)

          let payload
          try {
            payload = await ladeVideoAnalyticsKomplett(
              accessToken,
              meta.videoId,
              meta.publishedAt,
              meta.durationSeconds,
            )
            warnings.push(...payload.warnings)
          } catch (err) {
            if (err instanceof YoutubeAnalyticsScopeError) throw err
            warnings.push(
              `Video ${meta.videoId} (${meta.title.slice(0, 32)}): Analytics-API fehlgeschlagen — nutze Data-API-Basiswerte.`,
            )
            payload = {
              metrics: {
                views: meta.statsViews,
                engagedViews: null,
                estimatedMinutesWatched: 0,
                averageViewDuration: 0,
                averageViewPercentage: 0,
                likes: meta.statsLikes,
                comments: meta.statsComments,
                subscribersGained: 0,
                subscribersLost: 0,
              },
              trafficSources: [],
              deviceTypes: [],
              retentionCurve: [],
              warnings: [],
            }
          }

          // YouTube Analytics API hinkt bei sehr frischen Videos 24–48 Std. hinterher -> Data-API-Views als Untergrenze
          const views = Math.max(payload.metrics.views, meta.statsViews)
          const likes = Math.max(payload.metrics.likes, meta.statsLikes)
          const comments = Math.max(payload.metrics.comments, meta.statsComments)
          const subConversionRate =
            views > 0 ? Math.round((payload.metrics.subscribersGained / views) * 100000) / 100000 : 0

          const { drops, spikes } = erkenneRetentionDropsUndSpikes(
            payload.retentionCurve,
            meta.durationSeconds,
            config,
          )

          const quality = bewerteDatenQualitaet(
            {
              videoAgeHours,
              views,
              engagedViews: payload.metrics.engagedViews,
            },
            config,
          )

          const prevCtr = latestCtr.get(meta.videoId)

          await upsertVideoUndSnapshot(
            opts.ownerUserId,
            {
              videoId: meta.videoId,
              channelId: meta.channelId ?? channel.channelId,
              title: meta.title,
              description: meta.description,
              publishedAt: meta.publishedAt,
              durationSeconds: meta.durationSeconds,
              tags: meta.tags,
              thumbnailUrl: meta.thumbnailUrl,
              privacyStatus: meta.privacyStatus,
              videoType,
              agentAuftragId,
            },
            {
              snapshotWindow,
              videoAgeHours,
              views,
              engagedViews: payload.metrics.engagedViews,
              estimatedMinutesWatched: payload.metrics.estimatedMinutesWatched,
              averageViewDuration: payload.metrics.averageViewDuration,
              averageViewPercentage: payload.metrics.averageViewPercentage,
              likes,
              comments,
              subscribersGained: payload.metrics.subscribersGained,
              subscribersLost: payload.metrics.subscribersLost,
              impressions: prevCtr?.impressions ?? null,
              impressionsCtr: prevCtr?.impressionsCtr ?? null,
              subConversionRate,
              trafficSources: payload.trafficSources,
              deviceTypes: payload.deviceTypes,
              retentionCurve: payload.retentionCurve,
              detectedDrops: drops,
              detectedSpikes: spikes,
              analysisStatus: quality.analysisStatus,
              insufficientReason: quality.insufficientReason,
            },
          )

          syncedVideos += 1
          if (quality.analysisStatus === 'qualified') {
            qualifiedCount += 1
          } else {
            insufficientCount += 1
          }
        } catch (err) {
          if (err instanceof YoutubeAnalyticsScopeError) throw err
          warnings.push(`Fehler bei ${meta.videoId}: ${err instanceof Error ? err.message : String(err)}`)
        }
      }),
    )
    log(`Fortschritt: ${Math.min(i + BATCH_SIZE, videoList.length)} / ${videoList.length} Videos verarbeitet`)
  }

  return {
    channelId: channel.channelId,
    channelTitle: channel.channelTitle,
    syncedVideos,
    qualifiedCount,
    insufficientCount,
    warnings: [...new Set(warnings)].slice(0, 15),
    capturedAt: new Date().toISOString(),
  }
}
