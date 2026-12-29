/**
 * Persistenz-Schicht (Supabase) für Videos, zeitgestempelte Snapshots (v1 + v2 Max-Data),
 * Kanal-Snapshots & Reports (`server-only`). Filtert strikt nach `owner_user_id`.
 */
import 'server-only'

import { createSupabaseAdmin } from '@/lib/supabase-admin'
import {
  aggregiereKanalMuster,
  berechneHookUndVelocityMetriken,
  berechneKapitelRetention,
  klassifiziereVideosFuerPackaging,
  resolveAnalyticsViews,
  type PackagingExtraContext,
} from '@/lib/youtube/analytics/analytics-aggregator'
import {
  berechneMetrikSnapshotFuerVideos,
  bewerteExperiment,
} from '@/lib/youtube/analytics/analytics-experiments'
import {
  bewerteDatenQualitaet,
  countryLabel,
  deviceTypeLabel,
  osLabel,
  parseVideoChapters,
  playbackLocationLabel,
  subscribedStatusLabel,
  trafficSourceLabel,
} from '@/lib/youtube/analytics/analytics-config'
import type {
  AnalyticsGuardrailConfig,
  AnalyticsReportSummaryJson,
  ChapterRetentionEntry,
  CountryBreakdownEntry,
  DailyTrendPoint,
  DemographicEntry,
  DeviceTypeEntry,
  ExperimentMetricKey,
  ExperimentMetricsSnapshot,
  ExperimentStatus,
  ExperimentVideoScope,
  ExperimentZiel,
  ExternalSourceEntry,
  HookMetrics,
  OperatingSystemEntry,
  PlaybackLocationEntry,
  RetentionDrop,
  RetentionPoint,
  RetentionSpike,
  SearchTermEntry,
  SnapshotWindow,
  StudioCtrImportRow,
  SubscribedStatusEntry,
  SuggestedSourceEntry,
  TrafficSourceEntry,
  VideoWithLatestSnapshot,
  YoutubeAnalyticsChannelSnapshot,
  YoutubeAnalyticsDashboardData,
  YoutubeAnalyticsExperiment,
  YoutubeAnalyticsReport,
  YoutubeAnalyticsSnapshot,
  YoutubeAnalyticsVideo,
  YoutubeAnalyticsVideoPatch,
  YoutubeVideoType,
  YoutubeVideoTypeFilter,
} from '@/lib/youtube/analytics/analytics-types'

function istTabelleFehltFehler(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  const msg = `${error.code ?? ''} ${error.message ?? ''}`
  return /PGRST205|42P01|relation .* does not exist/i.test(msg)
}

function istSpalteFehltFehler(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  const msg = `${error.code ?? ''} ${error.message ?? ''}`
  return /42703|PGRST204|column .* does not exist|Could not find the .* column/i.test(msg)
}

function mapVideoRow(row: Record<string, unknown>): YoutubeAnalyticsVideo {
  return {
    videoId: String(row.video_id ?? ''),
    channelId: row.channel_id ? String(row.channel_id) : null,
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    publishedAt: String(row.published_at ?? new Date().toISOString()),
    durationSeconds: Number(row.duration_seconds ?? 0),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : null,
    privacyStatus: row.privacy_status ? String(row.privacy_status) : null,
    videoType: String(row.video_type ?? 'unknown') as YoutubeVideoType,
    templateVersion: row.template_version ? String(row.template_version) : null,
    promptVersion: row.prompt_version ? String(row.prompt_version) : null,
    hasMidrollCta: typeof row.has_midroll_cta === 'boolean' ? row.has_midroll_cta : null,
    customNotes: row.custom_notes ? String(row.custom_notes) : null,
    agentAuftragId: row.agent_auftrag_id ? String(row.agent_auftrag_id) : null,
    firstSeenAt: String(row.first_seen_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  }
}

function normalizeTrafficSources(raw: unknown): TrafficSourceEntry[] {
  if (!Array.isArray(raw)) return []
  return (raw as TrafficSourceEntry[]).map((t) => ({
    ...t,
    label: trafficSourceLabel(t.sourceType),
  }))
}

function normalizeDevices(raw: unknown): DeviceTypeEntry[] {
  if (!Array.isArray(raw)) return []
  return (raw as DeviceTypeEntry[]).map((d) => ({
    ...d,
    label: deviceTypeLabel(d.deviceType),
  }))
}

function normalizeSubscribed(raw: unknown): SubscribedStatusEntry[] {
  if (!Array.isArray(raw)) return []
  return (raw as SubscribedStatusEntry[]).map((s) => ({
    ...s,
    label: subscribedStatusLabel(s.status),
  }))
}

function normalizePlayback(raw: unknown): PlaybackLocationEntry[] {
  if (!Array.isArray(raw)) return []
  return (raw as PlaybackLocationEntry[]).map((p) => ({
    ...p,
    label: playbackLocationLabel(p.locationType),
  }))
}

function normalizeCountries(raw: unknown): CountryBreakdownEntry[] {
  if (!Array.isArray(raw)) return []
  return (raw as CountryBreakdownEntry[]).map((c) => ({
    ...c,
    label: countryLabel(c.countryCode),
  }))
}

function normalizeOperatingSystems(raw: unknown): OperatingSystemEntry[] {
  if (!Array.isArray(raw)) return []
  return (raw as OperatingSystemEntry[]).map((o) => ({
    ...o,
    label: osLabel(o.os),
  }))
}

function mapSnapshotRow(row: Record<string, unknown>, videoMeta?: YoutubeAnalyticsVideo): YoutubeAnalyticsSnapshot {
  const retentionCurve = Array.isArray(row.retention_curve) ? (row.retention_curve as RetentionPoint[]) : []
  const detectedDrops = Array.isArray(row.detected_drops) ? (row.detected_drops as RetentionDrop[]) : []
  const detectedSpikes = Array.isArray(row.detected_spikes) ? (row.detected_spikes as RetentionSpike[]) : []
  const dailyVelocity = Array.isArray(row.daily_velocity) ? (row.daily_velocity as DailyTrendPoint[]) : []
  const trafficSources = normalizeTrafficSources(row.traffic_sources)
  const playbackLocations = normalizePlayback(row.playback_locations)
  const views = Number(row.views ?? 0)
  const engagedViews = row.engaged_views != null ? Number(row.engaged_views) : null

  const rawHookObj =
    row.hook_metrics && typeof row.hook_metrics === 'object'
      ? (row.hook_metrics as Record<string, unknown>)
      : null
  const storedAnalyticsViews =
    rawHookObj && typeof rawHookObj._analyticsViews === 'number' && Number.isFinite(rawHookObj._analyticsViews)
      ? Math.round(rawHookObj._analyticsViews)
      : null
  const suggestedSources: SuggestedSourceEntry[] =
    rawHookObj && Array.isArray(rawHookObj._suggestedSources)
      ? (rawHookObj._suggestedSources as SuggestedSourceEntry[])
      : []
  const studioOverrideAt =
    rawHookObj && typeof rawHookObj._studioOverrideAt === 'string' && rawHookObj._studioOverrideAt
      ? rawHookObj._studioOverrideAt
      : null
  const lastAnalyticsDate =
    dailyVelocity.length > 0
      ? dailyVelocity
          .map((d) => d.date)
          .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
          .sort()
          .pop() ?? null
      : null

  const analyticsViews = resolveAnalyticsViews({
    views,
    analyticsViews: storedAnalyticsViews,
    playbackLocations,
    trafficSources,
  })

  let chaptersAnalysis = Array.isArray(row.chapters_analysis)
    ? (row.chapters_analysis as ChapterRetentionEntry[])
    : []
  if (videoMeta && retentionCurve.length >= 3) {
    const parsed = parseVideoChapters(videoMeta.description, videoMeta.durationSeconds)
    if (parsed.length > 0) {
      chaptersAnalysis = berechneKapitelRetention(parsed, retentionCurve, detectedSpikes, videoMeta.durationSeconds)
    }
  }

  let hookMetrics: HookMetrics | null = null
  if (videoMeta && (retentionCurve.length >= 3 || engagedViews != null)) {
    hookMetrics = berechneHookUndVelocityMetriken({
      curve: retentionCurve,
      durationSeconds: videoMeta.durationSeconds,
      views,
      analyticsViews,
      engagedViews,
      dailyVelocity,
    })
  } else if (rawHookObj) {
    const {
      _analyticsViews: _a,
      _suggestedSources: _s,
      _studioOverrideAt: _o,
      _studioSnapshot: _ss,
      ...cleanHook
    } = rawHookObj
    void _a
    void _s
    void _o
    void _ss
    hookMetrics = cleanHook as unknown as HookMetrics
  }

  const subConversionRate =
    analyticsViews > 0
      ? Math.round((Number(row.subscribers_gained ?? 0) / analyticsViews) * 100000) / 100000
      : Number(row.sub_conversion_rate ?? 0)

  return {
    id: String(row.id ?? ''),
    videoId: String(row.video_id ?? ''),
    capturedAt: String(row.captured_at ?? new Date().toISOString()),
    snapshotWindow: String(row.snapshot_window ?? 'manual') as SnapshotWindow,
    videoAgeHours: Number(row.video_age_hours ?? 0),
    views,
    analyticsViews: storedAnalyticsViews ?? (playbackLocations.length > 0 || trafficSources.length > 0 ? analyticsViews : null),
    studioOverrideAt,
    lastAnalyticsDate,
    engagedViews,
    estimatedMinutesWatched: Number(row.estimated_minutes_watched ?? 0),
    averageViewDuration: Number(row.average_view_duration ?? 0),
    averageViewPercentage: Number(row.average_view_percentage ?? 0),
    likes: Number(row.likes ?? 0),
    dislikes: Number(row.dislikes ?? 0),
    comments: Number(row.comments ?? 0),
    shares: Number(row.shares ?? 0),
    playlistAdds: Number(row.playlist_adds ?? 0),
    cardClickRate: row.card_click_rate != null ? Number(row.card_click_rate) : null,
    subscribersGained: Number(row.subscribers_gained ?? 0),
    subscribersLost: Number(row.subscribers_lost ?? 0),
    impressions: row.impressions != null ? Number(row.impressions) : null,
    impressionsCtr: row.impressions_ctr != null ? Number(row.impressions_ctr) : null,
    subConversionRate,
    trafficSources,
    deviceTypes: normalizeDevices(row.device_types),
    subscribedStatus: normalizeSubscribed(row.subscribed_status),
    playbackLocations,
    countries: normalizeCountries(row.countries),
    searchTerms: Array.isArray(row.search_terms) ? (row.search_terms as SearchTermEntry[]) : [],
    suggestedSources,
    chaptersAnalysis,
    dailyVelocity,
    hookMetrics,
    retentionCurve,
    detectedDrops,
    detectedSpikes,
    analysisStatus: row.analysis_status === 'qualified' ? 'qualified' : 'insufficient_data',
    insufficientReason: row.insufficient_reason ? String(row.insufficient_reason) : null,
  }
}

function mapChannelSnapshotRow(row: Record<string, unknown>): YoutubeAnalyticsChannelSnapshot {
  return {
    id: String(row.id ?? ''),
    channelId: row.channel_id ? String(row.channel_id) : null,
    channelTitle: row.channel_title ? String(row.channel_title) : null,
    capturedAt: String(row.captured_at ?? new Date().toISOString()),
    windowDays: Number(row.window_days ?? 28),
    views: Number(row.views ?? 0),
    engagedViews: row.engaged_views != null ? Number(row.engaged_views) : null,
    estimatedMinutesWatched: Number(row.estimated_minutes_watched ?? 0),
    averageViewDuration: Number(row.average_view_duration ?? 0),
    averageViewPercentage: Number(row.average_view_percentage ?? 0),
    likes: Number(row.likes ?? 0),
    dislikes: Number(row.dislikes ?? 0),
    comments: Number(row.comments ?? 0),
    shares: Number(row.shares ?? 0),
    playlistAdds: Number(row.playlist_adds ?? 0),
    subscribersGained: Number(row.subscribers_gained ?? 0),
    subscribersLost: Number(row.subscribers_lost ?? 0),
    totalSubscribers: row.total_subscribers != null ? Number(row.total_subscribers) : null,
    totalVideos: row.total_videos != null ? Number(row.total_videos) : null,
    trafficSources: normalizeTrafficSources(row.traffic_sources),
    deviceTypes: normalizeDevices(row.device_types),
    dailyTrend: Array.isArray(row.daily_trend) ? (row.daily_trend as DailyTrendPoint[]) : [],
    countries: normalizeCountries(row.countries),
    subscribedStatus: normalizeSubscribed(row.subscribed_status),
    playbackLocations: normalizePlayback(row.playback_locations),
    operatingSystems: normalizeOperatingSystems(row.operating_systems),
    demographics: Array.isArray(row.demographics) ? (row.demographics as DemographicEntry[]) : [],
    topSearchTerms: Array.isArray(row.top_search_terms) ? (row.top_search_terms as SearchTermEntry[]) : [],
    topSuggestedSources: Array.isArray(row.top_suggested_sources)
      ? (row.top_suggested_sources as SuggestedSourceEntry[])
      : [],
    topExternalSources: Array.isArray(row.top_external_sources)
      ? (row.top_external_sources as ExternalSourceEntry[])
      : [],
  }
}

function mapReportRow(row: Record<string, unknown>): YoutubeAnalyticsReport {
  const summaryRaw = (row.summary_json && typeof row.summary_json === 'object'
    ? row.summary_json
    : {}) as Partial<AnalyticsReportSummaryJson>
  return {
    id: String(row.id ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
    reportDate: String(row.report_date ?? ''),
    videoTypeFilter: String(row.video_type_filter ?? 'all') as YoutubeVideoTypeFilter,
    configMinViews: Number(row.config_min_views ?? 150),
    configMinAgeHours: Number(row.config_min_age_hours ?? 72),
    qualifiedVideoCount: Number(row.qualified_video_count ?? 0),
    excludedVideoCount: Number(row.excluded_video_count ?? 0),
    modelUsed: row.model_used ? String(row.model_used) : null,
    summaryJson: {
      datenbasis: String(summaryRaw.datenbasis ?? ''),
      topMuster: Array.isArray(summaryRaw.topMuster) ? summaryRaw.topMuster : [],
      aenderungsvorschlaege: Array.isArray(summaryRaw.aenderungsvorschlaege) ? summaryRaw.aenderungsvorschlaege : [],
      geraeteUndTrafficKontext: String(summaryRaw.geraeteUndTrafficKontext ?? ''),
      kapitelUndHookDiagnose: summaryRaw.kapitelUndHookDiagnose ? String(summaryRaw.kapitelUndHookDiagnose) : undefined,
      seoUndZielgruppenInsights: summaryRaw.seoUndZielgruppenInsights
        ? String(summaryRaw.seoUndZielgruppenInsights)
        : undefined,
    },
    markdownContent: String(row.markdown_content ?? ''),
    reportFilePath: row.report_file_path ? String(row.report_file_path) : null,
  }
}

export async function ladeAgentAuftragZuordnung(
  ownerUserId: string,
): Promise<Map<string, { id: string; typ: string; templateVersion: string | null; hasMidrollCta: boolean | null }>> {
  const map = new Map<string, { id: string; typ: string; templateVersion: string | null; hasMidrollCta: boolean | null }>()
  try {
    const sb = createSupabaseAdmin()
    const { data } = await sb
      .from('youtube_agent_auftrag')
      .select('id, typ, youtube_video_id, analyst_bericht')
      .eq('owner_user_id', ownerUserId)
      .not('youtube_video_id', 'is', null)
      .limit(500)
    for (const r of (data ?? []) as Array<{
      id?: string
      typ?: string
      youtube_video_id?: string | null
      analyst_bericht?: { packaging?: { templateVersion?: string | null; hasMidrollCta?: boolean | null } | null } | null
    }>) {
      const vid = r.youtube_video_id?.trim()
      if (!vid || !r.id) continue
      const pkg = r.analyst_bericht?.packaging ?? null
      map.set(vid, {
        id: String(r.id),
        typ: String(r.typ ?? ''),
        templateVersion: typeof pkg?.templateVersion === 'string' && pkg.templateVersion.trim() ? pkg.templateVersion.trim() : null,
        hasMidrollCta: typeof pkg?.hasMidrollCta === 'boolean' ? pkg.hasMidrollCta : null,
      })
    }
  } catch {
    /* optionales Auto-Tagging */
  }
  return map
}

async function ladePackagingKontext(ownerUserId: string): Promise<PackagingExtraContext> {
  const activeAgentVideoIds = new Map<string, string>()
  const vidiqByVideoId = new Map<
    string,
    { selectedTitle: string | null; titleCandidates: string[]; thumbnailUrl: string | null; thumbnailScore: number | null }
  >()
  const vidiqByAuftragId = new Map<
    string,
    { selectedTitle: string | null; titleCandidates: string[]; thumbnailUrl: string | null; thumbnailScore: number | null }
  >()

  try {
    const sb = createSupabaseAdmin()
    const [agentRes, vidiqRes] = await Promise.all([
      sb
        .from('youtube_agent_auftrag')
        .select('id, youtube_video_id')
        .eq('owner_user_id', ownerUserId)
        .not('youtube_video_id', 'is', null)
        .limit(500),
      sb
        .from('youtube_vidiq_packaging_runs')
        .select('youtube_video_id, agent_auftrag_id, selected_title, title_candidates, generated_thumbnail_url, thumbnail_score, created_at')
        .eq('owner_user_id', ownerUserId)
        .order('created_at', { ascending: false })
        .limit(200),
    ])

    for (const r of (agentRes.data ?? []) as Array<{ id?: string; youtube_video_id?: string | null }>) {
      if (r.id && r.youtube_video_id) {
        activeAgentVideoIds.set(String(r.id), String(r.youtube_video_id).trim())
      }
    }

    for (const r of (vidiqRes.data ?? []) as Array<Record<string, unknown>>) {
      const candidatesRaw = Array.isArray(r.title_candidates) ? r.title_candidates : []
      const titleCandidates = candidatesRaw
        .map((c) => {
          if (typeof c === 'string') return c.trim()
          if (c && typeof c === 'object' && typeof (c as { title?: unknown }).title === 'string') {
            return String((c as { title: string }).title).trim()
          }
          return ''
        })
        .filter(Boolean)
        .slice(0, 8)
      const scoreRaw = r.thumbnail_score
      let thumbnailScore: number | null = null
      if (typeof scoreRaw === 'number' && Number.isFinite(scoreRaw)) {
        thumbnailScore = scoreRaw
      } else if (scoreRaw && typeof scoreRaw === 'object' && typeof (scoreRaw as { score?: unknown }).score === 'number') {
        thumbnailScore = Number((scoreRaw as { score: number }).score)
      }
      const entry = {
        selectedTitle: r.selected_title ? String(r.selected_title) : null,
        titleCandidates,
        thumbnailUrl: r.generated_thumbnail_url ? String(r.generated_thumbnail_url) : null,
        thumbnailScore,
      }
      const vid = r.youtube_video_id ? String(r.youtube_video_id).trim() : ''
      if (vid && !vidiqByVideoId.has(vid)) {
        vidiqByVideoId.set(vid, entry)
      }
      const aid = r.agent_auftrag_id ? String(r.agent_auftrag_id).trim() : ''
      if (aid && !vidiqByAuftragId.has(aid)) {
        vidiqByAuftragId.set(aid, entry)
      }
    }
  } catch {
    /* optionales Packaging-Enrichment (fail-open) */
  }

  return { activeAgentVideoIds, vidiqByVideoId, vidiqByAuftragId }
}

export interface StoredStudioOverride {
  overrideAt: string
  views: number | null
  engagedViews: number | null
  estimatedMinutesWatched: number | null
  averageViewDuration: number | null
  averageViewPercentage: number | null
  subscribersGained: number | null
}

export async function ladeExistierendeVideoZustaende(ownerUserId: string): Promise<{
  videos: Map<string, { videoType: YoutubeVideoType; agentAuftragId: string | null; templateVersion: string | null; hasMidrollCta: boolean | null }>
  latestCtr: Map<string, { impressions: number | null; impressionsCtr: number | null }>
  latestTrafficCtr: Map<string, Map<string, { impressions: number | null; impressionsCtr: number | null }>>
  latestStudioOverride: Map<string, StoredStudioOverride>
}> {
  const sb = createSupabaseAdmin()
  const videos = new Map<string, { videoType: YoutubeVideoType; agentAuftragId: string | null; templateVersion: string | null; hasMidrollCta: boolean | null }>()
  const latestCtr = new Map<string, { impressions: number | null; impressionsCtr: number | null }>()
  const latestTrafficCtr = new Map<string, Map<string, { impressions: number | null; impressionsCtr: number | null }>>()
  const latestStudioOverride = new Map<string, StoredStudioOverride>()

  const { data: vidRows, error: vidErr } = await sb
    .from('youtube_analytics_videos')
    .select('video_id, video_type, agent_auftrag_id, template_version, has_midroll_cta')
    .eq('owner_user_id', ownerUserId)
    .limit(1000)

  if (vidErr) {
    if (istTabelleFehltFehler(vidErr)) {
      throw new Error('Analytics-Tabellen fehlen in Supabase. Bitte einmalig `npm run db:youtube-analytics` ausführen.')
    }
    throw new Error(`Fehler beim Laden vorhandener Videos: ${vidErr.message}`)
  }

  for (const r of (vidRows ?? []) as Array<Record<string, unknown>>) {
    videos.set(String(r.video_id), {
      videoType: String(r.video_type ?? 'unknown') as YoutubeVideoType,
      agentAuftragId: r.agent_auftrag_id ? String(r.agent_auftrag_id) : null,
      templateVersion: r.template_version ? String(r.template_version) : null,
      hasMidrollCta: typeof r.has_midroll_cta === 'boolean' ? r.has_midroll_cta : null,
    })
  }

  const { data: snapRows } = await sb
    .from('youtube_analytics_snapshots')
    .select('video_id, impressions, impressions_ctr, traffic_sources, hook_metrics, captured_at')
    .eq('owner_user_id', ownerUserId)
    .order('captured_at', { ascending: false })
    .limit(2000)

  for (const r of (snapRows ?? []) as Array<Record<string, unknown>>) {
    const vid = String(r.video_id ?? '')
    if (!vid) continue
    if (!latestCtr.has(vid) && (r.impressions != null || r.impressions_ctr != null)) {
      latestCtr.set(vid, {
        impressions: r.impressions != null ? Number(r.impressions) : null,
        impressionsCtr: r.impressions_ctr != null ? Number(r.impressions_ctr) : null,
      })
    }
    if (!latestTrafficCtr.has(vid) && Array.isArray(r.traffic_sources)) {
      const srcMap = new Map<string, { impressions: number | null; impressionsCtr: number | null }>()
      for (const rawSrc of r.traffic_sources as Array<Record<string, unknown>>) {
        const st = String(rawSrc.sourceType ?? '').toUpperCase()
        const imp = rawSrc.impressions != null ? Number(rawSrc.impressions) : null
        const ctr = rawSrc.impressionsCtr != null ? Number(rawSrc.impressionsCtr) : null
        if (st && (imp != null || ctr != null)) {
          srcMap.set(st, { impressions: imp, impressionsCtr: ctr })
        }
      }
      if (srcMap.size > 0) {
        latestTrafficCtr.set(vid, srcMap)
      }
    }
    if (!latestStudioOverride.has(vid) && r.hook_metrics && typeof r.hook_metrics === 'object') {
      const hm = r.hook_metrics as Record<string, unknown>
      if (typeof hm._studioOverrideAt === 'string' && hm._studioSnapshot && typeof hm._studioSnapshot === 'object') {
        const ss = hm._studioSnapshot as Record<string, unknown>
        latestStudioOverride.set(vid, {
          overrideAt: hm._studioOverrideAt,
          views: typeof ss.views === 'number' ? ss.views : null,
          engagedViews: typeof ss.engagedViews === 'number' ? ss.engagedViews : null,
          estimatedMinutesWatched:
            typeof ss.estimatedMinutesWatched === 'number' ? ss.estimatedMinutesWatched : null,
          averageViewDuration: typeof ss.averageViewDuration === 'number' ? ss.averageViewDuration : null,
          averageViewPercentage: typeof ss.averageViewPercentage === 'number' ? ss.averageViewPercentage : null,
          subscribersGained: typeof ss.subscribersGained === 'number' ? ss.subscribersGained : null,
        })
      }
    }
  }

  return { videos, latestCtr, latestTrafficCtr, latestStudioOverride }
}

export async function speichereKanalSnapshot(
  ownerUserId: string,
  payload: Omit<YoutubeAnalyticsChannelSnapshot, 'id' | 'capturedAt'>,
): Promise<{ snapshot: YoutubeAnalyticsChannelSnapshot; erweiterteSpaltenFehlen: boolean }> {
  const sb = createSupabaseAdmin()
  const basePayload = {
    owner_user_id: ownerUserId,
    channel_id: payload.channelId,
    channel_title: payload.channelTitle,
    window_days: payload.windowDays,
    views: payload.views,
    engaged_views: payload.engagedViews,
    estimated_minutes_watched: payload.estimatedMinutesWatched,
    average_view_duration: payload.averageViewDuration,
    average_view_percentage: payload.averageViewPercentage,
    likes: payload.likes,
    comments: payload.comments,
    subscribers_gained: payload.subscribersGained,
    subscribers_lost: payload.subscribersLost,
    total_subscribers: payload.totalSubscribers,
    total_videos: payload.totalVideos,
    traffic_sources: payload.trafficSources,
    device_types: payload.deviceTypes,
  }
  const v2Payload = {
    ...basePayload,
    shares: payload.shares,
    dislikes: payload.dislikes,
    playlist_adds: payload.playlistAdds,
    daily_trend: payload.dailyTrend,
    countries: payload.countries,
    subscribed_status: payload.subscribedStatus,
    playback_locations: payload.playbackLocations,
    operating_systems: payload.operatingSystems,
    demographics: payload.demographics,
    top_search_terms: payload.topSearchTerms,
    top_suggested_sources: payload.topSuggestedSources,
    top_external_sources: payload.topExternalSources,
  }

  let res = await sb.from('youtube_analytics_channel_snapshots').insert(v2Payload).select('*').single()
  let erweiterteSpaltenFehlen = false
  if (res.error && istSpalteFehltFehler(res.error)) {
    erweiterteSpaltenFehlen = true
    res = await sb.from('youtube_analytics_channel_snapshots').insert(basePayload).select('*').single()
  }
  if (res.error || !res.data) {
    throw new Error(`Kanal-Snapshot speichern fehlgeschlagen: ${res.error?.message ?? 'unbekannt'}`)
  }
  return { snapshot: mapChannelSnapshotRow(res.data as Record<string, unknown>), erweiterteSpaltenFehlen }
}

export async function upsertVideoUndSnapshot(
  ownerUserId: string,
  video: {
    videoId: string
    channelId: string | null
    title: string
    description: string
    publishedAt: string
    durationSeconds: number
    tags: string[]
    thumbnailUrl: string | null
    privacyStatus: string | null
    videoType: YoutubeVideoType
    agentAuftragId: string | null
    autoTemplateVersion?: string | null
    autoHasMidrollCta?: boolean | null
  },
  snapshot: Omit<YoutubeAnalyticsSnapshot, 'id' | 'videoId' | 'capturedAt'> & {
    studioOverrideSnapshot?: StoredStudioOverride | null
  },
): Promise<{ erweiterteSpaltenFehlen: boolean }> {
  const sb = createSupabaseAdmin()

  const videoRow: Record<string, unknown> = {
    owner_user_id: ownerUserId,
    video_id: video.videoId,
    channel_id: video.channelId,
    title: video.title,
    description: video.description.slice(0, 5000),
    published_at: video.publishedAt,
    duration_seconds: video.durationSeconds,
    tags: video.tags.slice(0, 50),
    thumbnail_url: video.thumbnailUrl,
    privacy_status: video.privacyStatus,
    video_type: video.videoType,
    agent_auftrag_id: video.agentAuftragId,
    updated_at: new Date().toISOString(),
  }
  if (video.autoTemplateVersion) {
    videoRow.template_version = video.autoTemplateVersion
  }
  if (typeof video.autoHasMidrollCta === 'boolean') {
    videoRow.has_midroll_cta = video.autoHasMidrollCta
  }

  const { error: vidErr } = await sb
    .from('youtube_analytics_videos')
    .upsert(videoRow, { onConflict: 'owner_user_id,video_id' })

  if (vidErr) {
    throw new Error(`Video upsert (${video.videoId}) fehlgeschlagen: ${vidErr.message}`)
  }

  const baseSnap = {
    owner_user_id: ownerUserId,
    video_id: video.videoId,
    snapshot_window: snapshot.snapshotWindow,
    video_age_hours: snapshot.videoAgeHours,
    views: snapshot.views,
    engaged_views: snapshot.engagedViews,
    estimated_minutes_watched: snapshot.estimatedMinutesWatched,
    average_view_duration: snapshot.averageViewDuration,
    average_view_percentage: snapshot.averageViewPercentage,
    likes: snapshot.likes,
    comments: snapshot.comments,
    subscribers_gained: snapshot.subscribersGained,
    subscribers_lost: snapshot.subscribersLost,
    impressions: snapshot.impressions,
    impressions_ctr: snapshot.impressionsCtr,
    sub_conversion_rate: snapshot.subConversionRate,
    traffic_sources: snapshot.trafficSources,
    device_types: snapshot.deviceTypes,
    retention_curve: snapshot.retentionCurve,
    detected_drops: snapshot.detectedDrops,
    detected_spikes: snapshot.detectedSpikes,
    analysis_status: snapshot.analysisStatus,
    insufficient_reason: snapshot.insufficientReason,
  }
  // Ohne DB-Migration: `analyticsViews`, `suggestedSources` und optionale `studioOverride*` werden sicher in `hook_metrics` (jsonb) abgelegt
  const storedHookMetrics: Record<string, unknown> = {
    ...(snapshot.hookMetrics ?? {}),
    ...(snapshot.analyticsViews != null ? { _analyticsViews: snapshot.analyticsViews } : {}),
    ...(snapshot.suggestedSources && snapshot.suggestedSources.length > 0
      ? { _suggestedSources: snapshot.suggestedSources }
      : {}),
    ...(snapshot.studioOverrideAt ? { _studioOverrideAt: snapshot.studioOverrideAt } : {}),
    ...(snapshot.studioOverrideSnapshot ? { _studioSnapshot: snapshot.studioOverrideSnapshot } : {}),
  }

  const v2Snap = {
    ...baseSnap,
    shares: snapshot.shares,
    dislikes: snapshot.dislikes,
    playlist_adds: snapshot.playlistAdds,
    card_click_rate: snapshot.cardClickRate,
    subscribed_status: snapshot.subscribedStatus,
    playback_locations: snapshot.playbackLocations,
    countries: snapshot.countries,
    search_terms: snapshot.searchTerms,
    chapters_analysis: snapshot.chaptersAnalysis,
    daily_velocity: snapshot.dailyVelocity,
    hook_metrics: storedHookMetrics,
  }

  let snapErr = (await sb.from('youtube_analytics_snapshots').insert(v2Snap)).error
  let erweiterteSpaltenFehlen = false
  if (snapErr && istSpalteFehltFehler(snapErr)) {
    erweiterteSpaltenFehlen = true
    snapErr = (await sb.from('youtube_analytics_snapshots').insert(baseSnap)).error
  }
  if (snapErr) {
    throw new Error(`Snapshot insert (${video.videoId}) fehlgeschlagen: ${snapErr.message}`)
  }
  return { erweiterteSpaltenFehlen }
}

export async function ladeVideosMitLetztemSnapshot(
  ownerUserId: string,
  config: AnalyticsGuardrailConfig,
): Promise<{ items: VideoWithLatestSnapshot[]; schemaFehlt: boolean; erweiterteSpaltenFehlen: boolean }> {
  const sb = createSupabaseAdmin()

  const { data: vidRows, error: vidErr } = await sb
    .from('youtube_analytics_videos')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .order('published_at', { ascending: false })
    .limit(500)

  if (vidErr) {
    if (istTabelleFehltFehler(vidErr)) {
      return { items: [], schemaFehlt: true, erweiterteSpaltenFehlen: false }
    }
    throw new Error(`Videos laden fehlgeschlagen: ${vidErr.message}`)
  }

  const [{ data: snapRows, error: snapErr }, packagingExtra] = await Promise.all([
    sb
      .from('youtube_analytics_snapshots')
      .select('*')
      .eq('owner_user_id', ownerUserId)
      .order('captured_at', { ascending: false })
      .limit(3000),
    ladePackagingKontext(ownerUserId),
  ])

  if (snapErr && istTabelleFehltFehler(snapErr)) {
    return { items: [], schemaFehlt: true, erweiterteSpaltenFehlen: false }
  }

  const videoMap = new Map<string, YoutubeAnalyticsVideo>()
  for (const raw of (vidRows ?? []) as Array<Record<string, unknown>>) {
    const v = mapVideoRow(raw)
    videoMap.set(v.videoId, v)
  }

  const firstSnapRaw = (snapRows?.[0] as Record<string, unknown> | undefined) ?? undefined
  const erweiterteSpaltenFehlen = firstSnapRaw ? !('chapters_analysis' in firstSnapRaw) : false

  const latestByVideo = new Map<string, YoutubeAnalyticsSnapshot>()
  const countByVideo = new Map<string, number>()

  for (const raw of (snapRows ?? []) as Array<Record<string, unknown>>) {
    const vid = String(raw.video_id ?? '')
    if (!vid) continue
    countByVideo.set(vid, (countByVideo.get(vid) ?? 0) + 1)
    if (!latestByVideo.has(vid)) {
      const snap = mapSnapshotRow(raw, videoMap.get(vid))
      const aViews = resolveAnalyticsViews(snap)
      const q = bewerteDatenQualitaet(
        { videoAgeHours: snap.videoAgeHours, views: aViews > 0 ? aViews : snap.views, engagedViews: snap.engagedViews },
        config,
      )
      latestByVideo.set(vid, {
        ...snap,
        analysisStatus: q.analysisStatus,
        insufficientReason: q.insufficientReason,
      })
    }
  }

  const rawItems: VideoWithLatestSnapshot[] = [...videoMap.values()].map((video) => ({
    video,
    latestSnapshot: latestByVideo.get(video.videoId) ?? null,
    snapshotCount: countByVideo.get(video.videoId) ?? 0,
  }))

  const packagingMap = klassifiziereVideosFuerPackaging(rawItems, packagingExtra)
  const items: VideoWithLatestSnapshot[] = rawItems.map((it) => ({
    ...it,
    packaging: packagingMap.get(it.video.videoId),
  }))

  return { items, schemaFehlt: false, erweiterteSpaltenFehlen }
}

function mapExperimentRow(row: Record<string, unknown>): YoutubeAnalyticsExperiment {
  const bmRaw =
    row.baseline_metrics && typeof row.baseline_metrics === 'object'
      ? (row.baseline_metrics as Partial<ExperimentMetricsSnapshot>)
      : {}
  return {
    id: String(row.id ?? ''),
    reportId: row.report_id ? String(row.report_id) : null,
    title: String(row.title ?? ''),
    videoType: String(row.video_type ?? 'deep_dive') as ExperimentVideoScope,
    ziel: String(row.ziel ?? 'skript_prompt') as ExperimentZiel,
    templateVersionTag: String(row.template_version_tag ?? ''),
    hypothesis: String(row.hypothesis ?? ''),
    antigravityPrompt: String(row.antigravity_prompt ?? ''),
    targetFiles: Array.isArray(row.target_files) ? row.target_files.map(String) : [],
    primaryMetric: String(row.primary_metric ?? 'intro_retention_60s') as ExperimentMetricKey,
    targetDelta: Number(row.target_delta ?? 5),
    minTreatmentVideos: Math.max(1, Number(row.min_treatment_videos ?? 3)),
    status: String(row.status ?? 'running') as ExperimentStatus,
    startedAt: String(row.started_at ?? new Date().toISOString()),
    completedAt: row.completed_at ? String(row.completed_at) : null,
    baselineVideoIds: Array.isArray(row.baseline_video_ids) ? row.baseline_video_ids.map(String) : [],
    baselineMetrics: {
      sampleSize: Number(bmRaw.sampleSize ?? 0),
      intro_retention_30s: bmRaw.intro_retention_30s ?? null,
      intro_retention_60s: bmRaw.intro_retention_60s ?? null,
      chapter1_drop_pp: bmRaw.chapter1_drop_pp ?? null,
      avg_view_percentage: bmRaw.avg_view_percentage ?? null,
      retention_midpoint_pct: bmRaw.retention_midpoint_pct ?? null,
      engaged_rate_pct: bmRaw.engaged_rate_pct ?? null,
      watch_page_share_pct: bmRaw.watch_page_share_pct ?? null,
      desktop_retention_pct: bmRaw.desktop_retention_pct ?? null,
      mobile_retention_pct: bmRaw.mobile_retention_pct ?? null,
      sub_conversion_pct: bmRaw.sub_conversion_pct ?? null,
      impressions_ctr_pct: bmRaw.impressions_ctr_pct ?? null,
    },
    notes: row.notes ? String(row.notes) : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  }
}

export async function ladeExperimente(
  ownerUserId: string,
): Promise<{ experiments: YoutubeAnalyticsExperiment[]; schemaFehlt: boolean }> {
  const sb = createSupabaseAdmin()
  const { data, error } = await sb
    .from('youtube_analytics_experiments')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .order('created_at', { ascending: false })
    .limit(100)

  if (error) {
    if (istTabelleFehltFehler(error)) {
      return { experiments: [], schemaFehlt: true }
    }
    throw new Error(`Experimente laden fehlgeschlagen: ${error.message}`)
  }

  return {
    experiments: (data ?? []).map((r) => mapExperimentRow(r as Record<string, unknown>)),
    schemaFehlt: false,
  }
}

export async function erstelleExperiment(
  ownerUserId: string,
  input: {
    reportId?: string | null
    title: string
    videoType: ExperimentVideoScope
    ziel: ExperimentZiel
    templateVersionTag: string
    hypothesis?: string
    antigravityPrompt?: string
    targetFiles?: string[]
    primaryMetric: ExperimentMetricKey
    targetDelta: number
    minTreatmentVideos?: number
    status?: ExperimentStatus
    startedAt?: string
    notes?: string | null
  },
  config: AnalyticsGuardrailConfig,
): Promise<YoutubeAnalyticsExperiment> {
  const { items } = await ladeVideosMitLetztemSnapshot(ownerUserId, config)
  const baselineVideos = items.filter((it) => {
    if (input.videoType !== 'all' && it.video.videoType !== input.videoType) return false
    return it.latestSnapshot?.analysisStatus === 'qualified'
  })
  const baselineVideoIds = baselineVideos.map((v) => v.video.videoId)
  const baselineMetrics = berechneMetrikSnapshotFuerVideos(baselineVideos)

  const sb = createSupabaseAdmin()
  const { data, error } = await sb
    .from('youtube_analytics_experiments')
    .insert({
      owner_user_id: ownerUserId,
      report_id: input.reportId ?? null,
      title: input.title.trim().slice(0, 180),
      video_type: input.videoType,
      ziel: input.ziel,
      template_version_tag: input.templateVersionTag.trim().slice(0, 60),
      hypothesis: (input.hypothesis ?? '').trim().slice(0, 1500),
      antigravity_prompt: (input.antigravityPrompt ?? '').trim().slice(0, 12000),
      target_files: (input.targetFiles ?? []).slice(0, 10),
      primary_metric: input.primaryMetric,
      target_delta: Number.isFinite(input.targetDelta) ? input.targetDelta : 5,
      min_treatment_videos: Math.max(1, Math.min(20, Math.round(input.minTreatmentVideos ?? 3))),
      status: input.status ?? 'running',
      started_at: input.startedAt ?? new Date().toISOString(),
      baseline_video_ids: baselineVideoIds,
      baseline_metrics: baselineMetrics,
      notes: input.notes?.trim() || null,
    })
    .select('*')
    .single()

  if (error || !data) {
    if (istTabelleFehltFehler(error)) {
      throw new Error('Experiment-Tabelle fehlt in Supabase. Bitte einmalig `npm run db:youtube-analytics` ausführen.')
    }
    throw new Error(`Experiment anlegen fehlgeschlagen: ${error?.message ?? 'unbekannt'}`)
  }
  return mapExperimentRow(data as Record<string, unknown>)
}

export async function aktualisiereExperiment(
  ownerUserId: string,
  id: string,
  patch: {
    status?: ExperimentStatus
    notes?: string | null
    targetDelta?: number
    minTreatmentVideos?: number
    startedAt?: string
  },
): Promise<YoutubeAnalyticsExperiment> {
  const sb = createSupabaseAdmin()
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (patch.status !== undefined) {
    update.status = patch.status
    if (patch.status === 'won' || patch.status === 'inconclusive' || patch.status === 'reverted') {
      update.completed_at = new Date().toISOString()
    } else if (patch.status === 'running') {
      update.completed_at = null
      if (!patch.startedAt) update.started_at = new Date().toISOString()
    }
  }
  if (patch.startedAt) update.started_at = patch.startedAt
  if (patch.notes !== undefined) update.notes = patch.notes?.trim() || null
  if (patch.targetDelta !== undefined && Number.isFinite(patch.targetDelta)) {
    update.target_delta = patch.targetDelta
  }
  if (patch.minTreatmentVideos !== undefined && Number.isFinite(patch.minTreatmentVideos)) {
    update.min_treatment_videos = Math.max(1, Math.min(20, Math.round(patch.minTreatmentVideos)))
  }

  const { data, error } = await sb
    .from('youtube_analytics_experiments')
    .update(update)
    .eq('owner_user_id', ownerUserId)
    .eq('id', id)
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(`Experiment aktualisieren fehlgeschlagen: ${error?.message ?? 'nicht gefunden'}`)
  }
  return mapExperimentRow(data as Record<string, unknown>)
}

export async function loescheExperiment(ownerUserId: string, id: string): Promise<void> {
  const sb = createSupabaseAdmin()
  const { error } = await sb
    .from('youtube_analytics_experiments')
    .delete()
    .eq('owner_user_id', ownerUserId)
    .eq('id', id)
  if (error) {
    throw new Error(`Experiment löschen fehlgeschlagen: ${error.message}`)
  }
}

export async function ladeAnalyticsDashboard(
  ownerUserId: string,
  config: AnalyticsGuardrailConfig,
): Promise<YoutubeAnalyticsDashboardData> {
  const { items, schemaFehlt, erweiterteSpaltenFehlen: snapV2Missing } = await ladeVideosMitLetztemSnapshot(
    ownerUserId,
    config,
  )
  const channelAggregation = aggregiereKanalMuster(items, config, 'all')

  if (schemaFehlt) {
    return {
      ok: true,
      schemaFehlt: true,
      erweiterteSpaltenFehlen: false,
      experimenteSchemaFehlt: false,
      config,
      channelSnapshot: null,
      channelAggregation,
      videos: [],
      reports: [],
      experiments: [],
      stats: {
        totalVideos: 0,
        qualifiedVideos: 0,
        insufficientVideos: 0,
        byType: { deep_dive: 0, duel: 0, earnings: 0, short: 0, other: 0, unknown: 0 },
      },
    }
  }

  const sb = createSupabaseAdmin()
  const [{ data: chRows }, { data: repRows }, expRes] = await Promise.all([
    sb
      .from('youtube_analytics_channel_snapshots')
      .select('*')
      .eq('owner_user_id', ownerUserId)
      .order('captured_at', { ascending: false })
      .limit(1),
    sb
      .from('youtube_analytics_reports')
      .select('*')
      .eq('owner_user_id', ownerUserId)
      .order('created_at', { ascending: false })
      .limit(20),
    ladeExperimente(ownerUserId),
  ])

  const evaluatedExperiments = expRes.experiments.map((exp) => bewerteExperiment(exp, items, config))
  const firstChRaw = (chRows?.[0] as Record<string, unknown> | undefined) ?? undefined
  const chV2Missing = firstChRaw ? !('daily_trend' in firstChRaw) : false

  const byType: Record<YoutubeVideoType, number> = {
    deep_dive: 0,
    duel: 0,
    earnings: 0,
    short: 0,
    other: 0,
    unknown: 0,
  }
  let qualifiedVideos = 0
  let insufficientVideos = 0

  for (const it of items) {
    byType[it.video.videoType] = (byType[it.video.videoType] ?? 0) + 1
    if (it.latestSnapshot?.analysisStatus === 'qualified') {
      qualifiedVideos += 1
    } else {
      insufficientVideos += 1
    }
  }

  return {
    ok: true,
    schemaFehlt: false,
    erweiterteSpaltenFehlen: snapV2Missing || chV2Missing,
    experimenteSchemaFehlt: expRes.schemaFehlt,
    config,
    channelSnapshot: firstChRaw ? mapChannelSnapshotRow(firstChRaw) : null,
    channelAggregation,
    videos: items,
    reports: (repRows ?? []).map((r) => mapReportRow(r as Record<string, unknown>)),
    experiments: evaluatedExperiments,
    stats: {
      totalVideos: items.length,
      qualifiedVideos,
      insufficientVideos,
      byType,
    },
  }
}

export async function ladeVideoDetailMitHistorie(
  ownerUserId: string,
  videoId: string,
): Promise<{ video: YoutubeAnalyticsVideo; snapshots: YoutubeAnalyticsSnapshot[] } | null> {
  const sb = createSupabaseAdmin()
  const { data: vidRow, error: vidErr } = await sb
    .from('youtube_analytics_videos')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .eq('video_id', videoId)
    .maybeSingle()

  if (vidErr || !vidRow) return null
  const video = mapVideoRow(vidRow as Record<string, unknown>)

  const { data: snapRows } = await sb
    .from('youtube_analytics_snapshots')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .eq('video_id', videoId)
    .order('captured_at', { ascending: false })
    .limit(60)

  return {
    video,
    snapshots: (snapRows ?? []).map((r) => mapSnapshotRow(r as Record<string, unknown>, video)),
  }
}

export async function aktualisiereVideoMetadaten(
  ownerUserId: string,
  videoId: string,
  patch: YoutubeAnalyticsVideoPatch,
): Promise<{ video: YoutubeAnalyticsVideo; latestSnapshot: YoutubeAnalyticsSnapshot | null }> {
  const sb = createSupabaseAdmin()

  const videoUpdate: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (patch.videoType !== undefined) videoUpdate.video_type = patch.videoType
  if (patch.templateVersion !== undefined) videoUpdate.template_version = patch.templateVersion?.trim() || null
  if (patch.promptVersion !== undefined) videoUpdate.prompt_version = patch.promptVersion?.trim() || null
  if (patch.hasMidrollCta !== undefined) videoUpdate.has_midroll_cta = patch.hasMidrollCta
  if (patch.customNotes !== undefined) videoUpdate.custom_notes = patch.customNotes?.trim() || null

  const { data: vidRow, error: vidErr } = await sb
    .from('youtube_analytics_videos')
    .update(videoUpdate)
    .eq('owner_user_id', ownerUserId)
    .eq('video_id', videoId)
    .select('*')
    .single()

  if (vidErr || !vidRow) {
    throw new Error(`Video-Metadaten speichern fehlgeschlagen: ${vidErr?.message ?? 'nicht gefunden'}`)
  }
  const video = mapVideoRow(vidRow as Record<string, unknown>)

  let latestSnapshot: YoutubeAnalyticsSnapshot | null = null
  const { data: snapRow } = await sb
    .from('youtube_analytics_snapshots')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .eq('video_id', videoId)
    .order('captured_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (snapRow) {
    const snapId = String(snapRow.id)
    if (patch.impressions !== undefined || patch.impressionsCtr !== undefined) {
      const snapPatch: Record<string, unknown> = {}
      if (patch.impressions !== undefined) snapPatch.impressions = patch.impressions
      if (patch.impressionsCtr !== undefined) snapPatch.impressions_ctr = patch.impressionsCtr

      const { data: updatedSnap, error: snapErr } = await sb
        .from('youtube_analytics_snapshots')
        .update(snapPatch)
        .eq('owner_user_id', ownerUserId)
        .eq('id', snapId)
        .select('*')
        .single()
      if (snapErr) {
        throw new Error(`CTR-Werte speichern fehlgeschlagen: ${snapErr.message}`)
      }
      latestSnapshot = updatedSnap ? mapSnapshotRow(updatedSnap as Record<string, unknown>, video) : null
    } else {
      latestSnapshot = mapSnapshotRow(snapRow as Record<string, unknown>, video)
    }
  }

  return { video, latestSnapshot }
}

export async function importiereStudioCtrWerte(
  ownerUserId: string,
  rows: StudioCtrImportRow[],
): Promise<{ updated: number; refreshedMetrics: number; unmatched: string[] }> {
  const sb = createSupabaseAdmin()
  let updated = 0
  let refreshedMetrics = 0
  const unmatched: string[] = []
  const nowIso = new Date().toISOString()

  const { data: videoDurations } = await sb
    .from('youtube_analytics_videos')
    .select('video_id, duration_seconds')
    .eq('owner_user_id', ownerUserId)
    .limit(1000)
  const durationByVideo = new Map<string, number>()
  for (const v of (videoDurations ?? []) as Array<{ video_id?: string; duration_seconds?: number }>) {
    if (v.video_id) durationByVideo.set(String(v.video_id), Number(v.duration_seconds ?? 0))
  }

  for (const row of rows) {
    const { data: snap } = await sb
      .from('youtube_analytics_snapshots')
      .select(
        'id, views, engaged_views, estimated_minutes_watched, average_view_duration, average_view_percentage, subscribers_gained, playback_locations, traffic_sources, hook_metrics',
      )
      .eq('owner_user_id', ownerUserId)
      .eq('video_id', row.videoId)
      .order('captured_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (!snap?.id) {
      unmatched.push(row.videoId)
      continue
    }

    const patch: Record<string, unknown> = {}
    if (row.impressions != null) patch.impressions = row.impressions
    if (row.impressionsCtr != null) patch.impressions_ctr = row.impressionsCtr

    const existingSources = Array.isArray(snap.traffic_sources)
      ? (snap.traffic_sources as TrafficSourceEntry[]).map((t) => ({ ...t }))
      : []

    if (row.byTrafficSource && row.byTrafficSource.length > 0) {
      for (const srcRow of row.byTrafficSource) {
        const key = srcRow.sourceType.toUpperCase()
        const hit = existingSources.find((t) => t.sourceType.toUpperCase() === key)
        if (hit) {
          if (srcRow.impressions != null) hit.impressions = srcRow.impressions
          if (srcRow.impressionsCtr != null) hit.impressionsCtr = srcRow.impressionsCtr
        } else {
          existingSources.push({
            sourceType: key,
            label: trafficSourceLabel(key),
            views: 0,
            watchTimeMinutes: 0,
            sharePct: 0,
            ...(srcRow.impressions != null ? { impressions: srcRow.impressions } : {}),
            ...(srcRow.impressionsCtr != null ? { impressionsCtr: srcRow.impressionsCtr } : {}),
          })
        }
      }
      patch.traffic_sources = existingSources
    }

    // Frische Metriken der letzten 2–3 Tage (Studio-Override), sofern aktueller als finalisierte API-v2-Daten
    const existingHook =
      snap.hook_metrics && typeof snap.hook_metrics === 'object'
        ? { ...(snap.hook_metrics as Record<string, unknown>) }
        : {}
    const curViews = Number(snap.views ?? 0)
    const curEngaged = snap.engaged_views != null ? Number(snap.engaged_views) : -1
    const curWatchMin = Number(snap.estimated_minutes_watched ?? 0)
    const curSubs = Number(snap.subscribers_gained ?? 0)
    const curAvd = Number(snap.average_view_duration ?? 0)
    const curAvp = Number(snap.average_view_percentage ?? 0)
    const playbackLocs = Array.isArray(snap.playback_locations)
      ? (snap.playback_locations as PlaybackLocationEntry[])
      : []
    const curAnalyticsViews = resolveAnalyticsViews({
      views: curViews,
      analyticsViews:
        typeof existingHook._analyticsViews === 'number' ? existingHook._analyticsViews : null,
      playbackLocations: playbackLocs,
      trafficSources: existingSources,
    })

    const hasFresherViews = row.views != null && row.views > curAnalyticsViews
    const hasFresherEngaged = row.engagedViews != null && row.engagedViews > curEngaged
    const hasFresherWatch = row.watchTimeMinutes != null && row.watchTimeMinutes > curWatchMin + 0.5
    const hasFresherSubs = row.subscribersGained != null && row.subscribersGained > curSubs

    if (hasFresherViews || hasFresherEngaged || hasFresherWatch || hasFresherSubs) {
      const nextViews = Math.max(curViews, row.views ?? 0)
      const nextAnalyticsViews = Math.max(curAnalyticsViews, row.views ?? 0)
      const nextEngaged = row.engagedViews != null ? Math.max(curEngaged < 0 ? 0 : curEngaged, row.engagedViews) : (curEngaged >= 0 ? curEngaged : null)
      const nextWatchMin = row.watchTimeMinutes != null ? Math.max(curWatchMin, row.watchTimeMinutes) : curWatchMin
      const nextSubs = row.subscribersGained != null ? Math.max(curSubs, row.subscribersGained) : curSubs
      const nextAvd = row.averageViewDuration != null ? row.averageViewDuration : curAvd
      const durSec = durationByVideo.get(row.videoId) ?? 0
      const nextAvp =
        row.averageViewPercentage != null
          ? row.averageViewPercentage
          : row.averageViewDuration != null && durSec > 0
            ? Math.round((row.averageViewDuration / durSec) * 10000) / 100
            : curAvp

      patch.views = nextViews
      if (nextEngaged != null) patch.engaged_views = nextEngaged
      patch.estimated_minutes_watched = nextWatchMin
      patch.average_view_duration = nextAvd
      patch.average_view_percentage = nextAvp
      patch.subscribers_gained = nextSubs
      if (nextAnalyticsViews > 0) {
        patch.sub_conversion_rate = Math.round((nextSubs / nextAnalyticsViews) * 100000) / 100000
      }

      const nextOverride: StoredStudioOverride = {
        overrideAt: nowIso,
        views: nextAnalyticsViews,
        engagedViews: nextEngaged,
        estimatedMinutesWatched: nextWatchMin,
        averageViewDuration: nextAvd,
        averageViewPercentage: nextAvp,
        subscribersGained: nextSubs,
      }
      existingHook._analyticsViews = nextAnalyticsViews
      existingHook._studioOverrideAt = nowIso
      existingHook._studioSnapshot = nextOverride
      if (nextEngaged != null && nextAnalyticsViews > 0) {
        existingHook.engagedRatePct = Math.round((nextEngaged / nextAnalyticsViews) * 1000) / 10
      }
      patch.hook_metrics = existingHook
      refreshedMetrics += 1
    }

    if (Object.keys(patch).length === 0) continue

    const { error } = await sb
      .from('youtube_analytics_snapshots')
      .update(patch)
      .eq('owner_user_id', ownerUserId)
      .eq('id', String(snap.id))

    if (!error) updated += 1
  }

  return { updated, refreshedMetrics, unmatched }
}

export async function speichereAnalyticsReport(
  ownerUserId: string,
  report: Omit<YoutubeAnalyticsReport, 'id' | 'createdAt'>,
): Promise<YoutubeAnalyticsReport> {
  const sb = createSupabaseAdmin()
  const { data, error } = await sb
    .from('youtube_analytics_reports')
    .insert({
      owner_user_id: ownerUserId,
      report_date: report.reportDate,
      video_type_filter: report.videoTypeFilter,
      config_min_views: report.configMinViews,
      config_min_age_hours: report.configMinAgeHours,
      qualified_video_count: report.qualifiedVideoCount,
      excluded_video_count: report.excludedVideoCount,
      model_used: report.modelUsed,
      summary_json: report.summaryJson,
      markdown_content: report.markdownContent,
      report_file_path: report.reportFilePath,
    })
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(`Analytics-Report speichern fehlgeschlagen: ${error?.message ?? 'unbekannt'}`)
  }
  return mapReportRow(data as Record<string, unknown>)
}
