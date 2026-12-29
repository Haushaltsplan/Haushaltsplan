/**
 * Orchestriert den vollständigen Sync aus YouTube Data API v3 & YouTube Analytics API v2 (Max Data)
 * in das Snapshot-System inkl. zweiphasiger Drop-/Spike-Erkennung, Kapitel-Overlay & Hook-Metriken (`server-only`).
 */
import 'server-only'

import {
  berechneHookUndVelocityMetriken,
  berechneKapitelRetention,
  erkenneRetentionDropsUndSpikes,
} from '@/lib/youtube/analytics/analytics-aggregator'
import {
  bewerteDatenQualitaet,
  erkenneVideoFormat,
  klassifiziereSnapshotWindow,
  leseAnalyticsConfig,
  parseVideoChapters,
} from '@/lib/youtube/analytics/analytics-config'
import {
  ladeAgentAuftragZuordnung,
  ladeExistierendeVideoZustaende,
  ladeExperimente,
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
  erweiterteSpaltenFehlen: boolean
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
  let erweiterteSpaltenFehlen = false
  const log = opts.onProgress ?? (() => {})

  log('Prüfe OAuth-Token & YouTube-Kanal...')
  const { accessToken } = await holeYoutubeAnalyticsAccessToken(opts.ownerUserId)
  const channel = await ladeKanalMeta(accessToken)

  const [{ videos: existingVideos, latestCtr, latestTrafficCtr, latestStudioOverride }, agentMap, expRes] =
    await Promise.all([
      ladeExistierendeVideoZustaende(opts.ownerUserId),
      ladeAgentAuftragZuordnung(opts.ownerUserId),
      ladeExperimente(opts.ownerUserId).catch(() => ({ experiments: [], schemaFehlt: true })),
    ])
  const runningExperiments = expRes.experiments.filter((e) => e.status === 'running')

  log(`Lade 28-Tage-Kanal-Analytics (Max-Data) für "${channel.channelTitle}"...`)
  try {
    const chAnalytics = await ladeKanalAnalytics(accessToken, 28)
    warnings.push(...chAnalytics.warnings)
    const chRes = await speichereKanalSnapshot(opts.ownerUserId, {
      channelId: channel.channelId,
      channelTitle: channel.channelTitle,
      windowDays: 28,
      views: chAnalytics.metrics.views,
      engagedViews: chAnalytics.metrics.engagedViews,
      estimatedMinutesWatched: chAnalytics.metrics.estimatedMinutesWatched,
      averageViewDuration: chAnalytics.metrics.averageViewDuration,
      averageViewPercentage: chAnalytics.metrics.averageViewPercentage,
      likes: chAnalytics.metrics.likes,
      dislikes: chAnalytics.metrics.dislikes,
      comments: chAnalytics.metrics.comments,
      shares: chAnalytics.metrics.shares,
      playlistAdds: chAnalytics.metrics.playlistAdds,
      subscribersGained: chAnalytics.metrics.subscribersGained,
      subscribersLost: chAnalytics.metrics.subscribersLost,
      totalSubscribers: channel.totalSubscribers,
      totalVideos: channel.totalVideos,
      trafficSources: chAnalytics.trafficSources,
      deviceTypes: chAnalytics.deviceTypes,
      dailyTrend: chAnalytics.dailyTrend,
      countries: chAnalytics.countries,
      subscribedStatus: chAnalytics.subscribedStatus,
      playbackLocations: chAnalytics.playbackLocations,
      operatingSystems: chAnalytics.operatingSystems,
      demographics: chAnalytics.demographics,
      topSearchTerms: chAnalytics.topSearchTerms,
      topSuggestedSources: chAnalytics.topSuggestedSources,
      topExternalSources: chAnalytics.topExternalSources,
    })
    if (chRes.erweiterteSpaltenFehlen) erweiterteSpaltenFehlen = true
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
      erweiterteSpaltenFehlen,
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
  const BATCH_SIZE = 2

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
                dislikes: 0,
                comments: meta.statsComments,
                shares: 0,
                playlistAdds: 0,
                cardClickRate: null,
                subscribersGained: 0,
                subscribersLost: 0,
              },
              trafficSources: [],
              deviceTypes: [],
              subscribedStatus: [],
              playbackLocations: [],
              countries: [],
              searchTerms: [],
              suggestedSources: [],
              dailyVelocity: [],
              retentionCurve: [],
              warnings: [],
            }
          }

          const prevOverride = latestStudioOverride.get(meta.videoId)
          const apiViews = payload.metrics.views > 0 ? payload.metrics.views : 0
          const apiEngaged = payload.metrics.engagedViews ?? -1
          const keepStudioOverride =
            prevOverride != null &&
            ((prevOverride.views != null && apiViews < prevOverride.views) ||
              (prevOverride.engagedViews != null && apiEngaged < prevOverride.engagedViews))

          const analyticsViews = keepStudioOverride
            ? Math.max(apiViews, prevOverride.views ?? 0) || null
            : apiViews > 0
              ? apiViews
              : null
          const views = Math.max(apiViews, meta.statsViews, keepStudioOverride ? (prevOverride.views ?? 0) : 0)
          const engagedViews = keepStudioOverride
            ? Math.max(apiEngaged < 0 ? 0 : apiEngaged, prevOverride.engagedViews ?? 0)
            : payload.metrics.engagedViews
          const estimatedMinutesWatched = keepStudioOverride
            ? Math.max(payload.metrics.estimatedMinutesWatched, prevOverride.estimatedMinutesWatched ?? 0)
            : payload.metrics.estimatedMinutesWatched
          const averageViewDuration =
            keepStudioOverride && prevOverride.averageViewDuration != null
              ? prevOverride.averageViewDuration
              : payload.metrics.averageViewDuration
          const averageViewPercentage =
            keepStudioOverride && prevOverride.averageViewPercentage != null
              ? prevOverride.averageViewPercentage
              : payload.metrics.averageViewPercentage
          const subscribersGained = keepStudioOverride
            ? Math.max(payload.metrics.subscribersGained, prevOverride.subscribersGained ?? 0)
            : payload.metrics.subscribersGained

          const denomViews = analyticsViews ?? views
          const likes = Math.max(payload.metrics.likes, meta.statsLikes)
          const comments = Math.max(payload.metrics.comments, meta.statsComments)
          const subConversionRate =
            denomViews > 0 ? Math.round((subscribersGained / denomViews) * 100000) / 100000 : 0

          const { drops, spikes } = erkenneRetentionDropsUndSpikes(
            payload.retentionCurve,
            meta.durationSeconds,
            config,
          )
          const parsedChapters = parseVideoChapters(meta.description, meta.durationSeconds)
          const chaptersAnalysis = berechneKapitelRetention(
            parsedChapters,
            payload.retentionCurve,
            spikes,
            meta.durationSeconds,
          )
          const hookMetrics = berechneHookUndVelocityMetriken({
            curve: payload.retentionCurve,
            durationSeconds: meta.durationSeconds,
            views,
            analyticsViews,
            engagedViews,
            dailyVelocity: payload.dailyVelocity,
          })

          const quality = bewerteDatenQualitaet(
            {
              videoAgeHours,
              views: denomViews,
              engagedViews,
            },
            config,
          )

          const prevCtr = latestCtr.get(meta.videoId)
          const prevTrafficCtr = latestTrafficCtr.get(meta.videoId)
          const mergedTrafficSources = payload.trafficSources.map((t) => {
            const hit = prevTrafficCtr?.get(t.sourceType.toUpperCase())
            if (!hit) return t
            return {
              ...t,
              ...(hit.impressions != null ? { impressions: hit.impressions } : {}),
              ...(hit.impressionsCtr != null ? { impressionsCtr: hit.impressionsCtr } : {}),
            }
          })

          // Auto-Tagging: zuerst aus dem verknüpften Agent-Auftrag, sonst aus einem eindeutigen laufenden Experiment
          let autoTemplateVersion: string | null = !existing?.templateVersion ? (agentHit?.templateVersion ?? null) : null
          const autoHasMidrollCta: boolean | null = existing?.hasMidrollCta == null ? (agentHit?.hasMidrollCta ?? null) : null
          if (!existing?.templateVersion && !autoTemplateVersion && runningExperiments.length > 0 && Number.isFinite(pubMs)) {
            const matchingExps = runningExperiments.filter(
              (exp) =>
                (exp.videoType === 'all' || exp.videoType === videoType) &&
                pubMs >= Date.parse(exp.startedAt) &&
                !exp.baselineVideoIds.includes(meta.videoId),
            )
            if (matchingExps.length === 1) {
              autoTemplateVersion = matchingExps[0]!.templateVersionTag
            }
          }

          const saveRes = await upsertVideoUndSnapshot(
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
              autoTemplateVersion,
              autoHasMidrollCta,
            },
            {
              snapshotWindow,
              videoAgeHours,
              views,
              analyticsViews,
              studioOverrideAt: keepStudioOverride ? prevOverride.overrideAt : null,
              studioOverrideSnapshot: keepStudioOverride ? prevOverride : null,
              engagedViews,
              estimatedMinutesWatched,
              averageViewDuration,
              averageViewPercentage,
              likes,
              dislikes: payload.metrics.dislikes,
              comments,
              shares: payload.metrics.shares,
              playlistAdds: payload.metrics.playlistAdds,
              cardClickRate: payload.metrics.cardClickRate,
              subscribersGained,
              subscribersLost: payload.metrics.subscribersLost,
              impressions: prevCtr?.impressions ?? null,
              impressionsCtr: prevCtr?.impressionsCtr ?? null,
              subConversionRate,
              trafficSources: mergedTrafficSources,
              deviceTypes: payload.deviceTypes,
              subscribedStatus: payload.subscribedStatus,
              playbackLocations: payload.playbackLocations,
              countries: payload.countries,
              searchTerms: payload.searchTerms,
              suggestedSources: payload.suggestedSources,
              chaptersAnalysis,
              dailyVelocity: payload.dailyVelocity,
              hookMetrics,
              retentionCurve: payload.retentionCurve,
              detectedDrops: drops,
              detectedSpikes: spikes,
              analysisStatus: quality.analysisStatus,
              insufficientReason: quality.insufficientReason,
            },
          )
          if (saveRes.erweiterteSpaltenFehlen) erweiterteSpaltenFehlen = true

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

  if (erweiterteSpaltenFehlen) {
    warnings.unshift(
      'Erweiterte v2-Spalten fehlen in Supabase — bitte `npm run db:youtube-analytics` ausführen, damit Länder, Abo-Status, Wiedergabeorte, Suchbegriffe & Tagesverläufe dauerhaft gespeichert werden.',
    )
  }

  return {
    channelId: channel.channelId,
    channelTitle: channel.channelTitle,
    syncedVideos,
    qualifiedCount,
    insufficientCount,
    erweiterteSpaltenFehlen,
    warnings: [...new Set(warnings)].slice(0, 15),
    capturedAt: new Date().toISOString(),
  }
}
