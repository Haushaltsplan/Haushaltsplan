/**
 * Persistenz-Schicht (Supabase) für Videos, zeitgestempelte Snapshots, Kanal-Snapshots & Reports (`server-only`).
 * Filtert strikt nach `owner_user_id`.
 */
import 'server-only'

import { createSupabaseAdmin } from '@/lib/supabase-admin'
import { bewerteDatenQualitaet } from '@/lib/youtube/analytics/analytics-config'
import type {
  AnalyticsGuardrailConfig,
  AnalyticsReportSummaryJson,
  DeviceTypeEntry,
  RetentionDrop,
  RetentionPoint,
  RetentionSpike,
  SnapshotWindow,
  StudioCtrImportRow,
  TrafficSourceEntry,
  VideoWithLatestSnapshot,
  YoutubeAnalyticsChannelSnapshot,
  YoutubeAnalyticsDashboardData,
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
  return /PGRST205|42P01|does not exist|schema cache|youtube_analytics_/i.test(msg)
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
    videoType: (String(row.video_type ?? 'unknown') as YoutubeVideoType),
    templateVersion: row.template_version ? String(row.template_version) : null,
    promptVersion: row.prompt_version ? String(row.prompt_version) : null,
    hasMidrollCta: typeof row.has_midroll_cta === 'boolean' ? row.has_midroll_cta : null,
    customNotes: row.custom_notes ? String(row.custom_notes) : null,
    agentAuftragId: row.agent_auftrag_id ? String(row.agent_auftrag_id) : null,
    firstSeenAt: String(row.first_seen_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  }
}

function mapSnapshotRow(row: Record<string, unknown>): YoutubeAnalyticsSnapshot {
  return {
    id: String(row.id ?? ''),
    videoId: String(row.video_id ?? ''),
    capturedAt: String(row.captured_at ?? new Date().toISOString()),
    snapshotWindow: String(row.snapshot_window ?? 'manual') as SnapshotWindow,
    videoAgeHours: Number(row.video_age_hours ?? 0),
    views: Number(row.views ?? 0),
    engagedViews: row.engaged_views != null ? Number(row.engaged_views) : null,
    estimatedMinutesWatched: Number(row.estimated_minutes_watched ?? 0),
    averageViewDuration: Number(row.average_view_duration ?? 0),
    averageViewPercentage: Number(row.average_view_percentage ?? 0),
    likes: Number(row.likes ?? 0),
    comments: Number(row.comments ?? 0),
    subscribersGained: Number(row.subscribers_gained ?? 0),
    subscribersLost: Number(row.subscribers_lost ?? 0),
    impressions: row.impressions != null ? Number(row.impressions) : null,
    impressionsCtr: row.impressions_ctr != null ? Number(row.impressions_ctr) : null,
    subConversionRate: Number(row.sub_conversion_rate ?? 0),
    trafficSources: Array.isArray(row.traffic_sources) ? (row.traffic_sources as TrafficSourceEntry[]) : [],
    deviceTypes: Array.isArray(row.device_types) ? (row.device_types as DeviceTypeEntry[]) : [],
    retentionCurve: Array.isArray(row.retention_curve) ? (row.retention_curve as RetentionPoint[]) : [],
    detectedDrops: Array.isArray(row.detected_drops) ? (row.detected_drops as RetentionDrop[]) : [],
    detectedSpikes: Array.isArray(row.detected_spikes) ? (row.detected_spikes as RetentionSpike[]) : [],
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
    comments: Number(row.comments ?? 0),
    subscribersGained: Number(row.subscribers_gained ?? 0),
    subscribersLost: Number(row.subscribers_lost ?? 0),
    totalSubscribers: row.total_subscribers != null ? Number(row.total_subscribers) : null,
    totalVideos: row.total_videos != null ? Number(row.total_videos) : null,
    trafficSources: Array.isArray(row.traffic_sources) ? (row.traffic_sources as TrafficSourceEntry[]) : [],
    deviceTypes: Array.isArray(row.device_types) ? (row.device_types as DeviceTypeEntry[]) : [],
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
    },
    markdownContent: String(row.markdown_content ?? ''),
    reportFilePath: row.report_file_path ? String(row.report_file_path) : null,
  }
}

/** Lädt bereits bekannte Agent-Aufträge (`youtube_video_id -> { id, typ }`) für automatisches Format-Tagging. */
export async function ladeAgentAuftragZuordnung(
  ownerUserId: string,
): Promise<Map<string, { id: string; typ: string }>> {
  const map = new Map<string, { id: string; typ: string }>()
  try {
    const sb = createSupabaseAdmin()
    const { data } = await sb
      .from('youtube_agent_auftrag')
      .select('id, typ, youtube_video_id')
      .eq('owner_user_id', ownerUserId)
      .not('youtube_video_id', 'is', null)
      .limit(500)
    for (const r of (data ?? []) as Array<{ id?: string; typ?: string; youtube_video_id?: string | null }>) {
      const vid = r.youtube_video_id?.trim()
      if (vid && r.id) {
        map.set(vid, { id: String(r.id), typ: String(r.typ ?? '') })
      }
    }
  } catch {
    /* optionales Auto-Tagging */
  }
  return map
}

/** Lädt existierende Videos des Owners inkl. letzter Snapshot-CTR-Werte, damit Sync manuelle Edits nicht überschreibt. */
export async function ladeExistierendeVideoZustaende(ownerUserId: string): Promise<{
  videos: Map<string, { videoType: YoutubeVideoType; agentAuftragId: string | null }>
  latestCtr: Map<string, { impressions: number | null; impressionsCtr: number | null }>
}> {
  const sb = createSupabaseAdmin()
  const videos = new Map<string, { videoType: YoutubeVideoType; agentAuftragId: string | null }>()
  const latestCtr = new Map<string, { impressions: number | null; impressionsCtr: number | null }>()

  const { data: vidRows, error: vidErr } = await sb
    .from('youtube_analytics_videos')
    .select('video_id, video_type, agent_auftrag_id')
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
    })
  }

  const { data: snapRows } = await sb
    .from('youtube_analytics_snapshots')
    .select('video_id, impressions, impressions_ctr, captured_at')
    .eq('owner_user_id', ownerUserId)
    .order('captured_at', { ascending: false })
    .limit(2000)

  for (const r of (snapRows ?? []) as Array<Record<string, unknown>>) {
    const vid = String(r.video_id ?? '')
    if (!vid || latestCtr.has(vid)) continue
    if (r.impressions != null || r.impressions_ctr != null) {
      latestCtr.set(vid, {
        impressions: r.impressions != null ? Number(r.impressions) : null,
        impressionsCtr: r.impressions_ctr != null ? Number(r.impressions_ctr) : null,
      })
    }
  }

  return { videos, latestCtr }
}

export async function speichereKanalSnapshot(
  ownerUserId: string,
  payload: Omit<YoutubeAnalyticsChannelSnapshot, 'id' | 'capturedAt'>,
): Promise<YoutubeAnalyticsChannelSnapshot> {
  const sb = createSupabaseAdmin()
  const { data, error } = await sb
    .from('youtube_analytics_channel_snapshots')
    .insert({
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
    })
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(`Kanal-Snapshot speichern fehlgeschlagen: ${error?.message ?? 'unbekannt'}`)
  }
  return mapChannelSnapshotRow(data as Record<string, unknown>)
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
  },
  snapshot: Omit<YoutubeAnalyticsSnapshot, 'id' | 'videoId' | 'capturedAt'>,
): Promise<void> {
  const sb = createSupabaseAdmin()

  const { error: vidErr } = await sb
    .from('youtube_analytics_videos')
    .upsert(
      {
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
      },
      { onConflict: 'owner_user_id,video_id' },
    )

  if (vidErr) {
    throw new Error(`Video upsert (${video.videoId}) fehlgeschlagen: ${vidErr.message}`)
  }

  const { error: snapErr } = await sb.from('youtube_analytics_snapshots').insert({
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
  })

  if (snapErr) {
    throw new Error(`Snapshot insert (${video.videoId}) fehlgeschlagen: ${snapErr.message}`)
  }
}

/** Lädt alle Videos + jeweils neuesten Snapshot für Dashboard & Analyse-Agent. */
export async function ladeVideosMitLetztemSnapshot(
  ownerUserId: string,
  config: AnalyticsGuardrailConfig,
): Promise<{ items: VideoWithLatestSnapshot[]; schemaFehlt: boolean }> {
  const sb = createSupabaseAdmin()

  const { data: vidRows, error: vidErr } = await sb
    .from('youtube_analytics_videos')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .order('published_at', { ascending: false })
    .limit(500)

  if (vidErr) {
    if (istTabelleFehltFehler(vidErr)) {
      return { items: [], schemaFehlt: true }
    }
    throw new Error(`Videos laden fehlgeschlagen: ${vidErr.message}`)
  }

  const { data: snapRows, error: snapErr } = await sb
    .from('youtube_analytics_snapshots')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .order('captured_at', { ascending: false })
    .limit(3000)

  if (snapErr && istTabelleFehltFehler(snapErr)) {
    return { items: [], schemaFehlt: true }
  }

  const latestByVideo = new Map<string, YoutubeAnalyticsSnapshot>()
  const countByVideo = new Map<string, number>()

  for (const raw of (snapRows ?? []) as Array<Record<string, unknown>>) {
    const vid = String(raw.video_id ?? '')
    if (!vid) continue
    countByVideo.set(vid, (countByVideo.get(vid) ?? 0) + 1)
    if (!latestByVideo.has(vid)) {
      const snap = mapSnapshotRow(raw)
      const q = bewerteDatenQualitaet(
        { videoAgeHours: snap.videoAgeHours, views: snap.views, engagedViews: snap.engagedViews },
        config,
      )
      latestByVideo.set(vid, {
        ...snap,
        analysisStatus: q.analysisStatus,
        insufficientReason: q.insufficientReason,
      })
    }
  }

  const items: VideoWithLatestSnapshot[] = (vidRows ?? []).map((raw) => {
    const video = mapVideoRow(raw as Record<string, unknown>)
    return {
      video,
      latestSnapshot: latestByVideo.get(video.videoId) ?? null,
      snapshotCount: countByVideo.get(video.videoId) ?? 0,
    }
  })

  return { items, schemaFehlt: false }
}

export async function ladeAnalyticsDashboard(
  ownerUserId: string,
  config: AnalyticsGuardrailConfig,
): Promise<YoutubeAnalyticsDashboardData> {
  const { items, schemaFehlt } = await ladeVideosMitLetztemSnapshot(ownerUserId, config)

  if (schemaFehlt) {
    return {
      ok: true,
      schemaFehlt: true,
      config,
      channelSnapshot: null,
      videos: [],
      reports: [],
      stats: {
        totalVideos: 0,
        qualifiedVideos: 0,
        insufficientVideos: 0,
        byType: { deep_dive: 0, duel: 0, earnings: 0, short: 0, other: 0, unknown: 0 },
      },
    }
  }

  const sb = createSupabaseAdmin()
  const [{ data: chRows }, { data: repRows }] = await Promise.all([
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
  ])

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
    config,
    channelSnapshot: chRows?.[0] ? mapChannelSnapshotRow(chRows[0] as Record<string, unknown>) : null,
    videos: items,
    reports: (repRows ?? []).map((r) => mapReportRow(r as Record<string, unknown>)),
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

  const { data: snapRows } = await sb
    .from('youtube_analytics_snapshots')
    .select('*')
    .eq('owner_user_id', ownerUserId)
    .eq('video_id', videoId)
    .order('captured_at', { ascending: false })
    .limit(60)

  return {
    video: mapVideoRow(vidRow as Record<string, unknown>),
    snapshots: (snapRows ?? []).map((r) => mapSnapshotRow(r as Record<string, unknown>)),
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
      latestSnapshot = updatedSnap ? mapSnapshotRow(updatedSnap as Record<string, unknown>) : null
    } else {
      latestSnapshot = mapSnapshotRow(snapRow as Record<string, unknown>)
    }
  }

  return { video: mapVideoRow(vidRow as Record<string, unknown>), latestSnapshot }
}

/** Überträgt importierte YouTube-Studio-CTR-/Impressionen-Werte jeweils auf den neuesten Snapshot des Videos. */
export async function importiereStudioCtrWerte(
  ownerUserId: string,
  rows: StudioCtrImportRow[],
): Promise<{ updated: number; unmatched: string[] }> {
  const sb = createSupabaseAdmin()
  let updated = 0
  const unmatched: string[] = []

  for (const row of rows) {
    const { data: snap } = await sb
      .from('youtube_analytics_snapshots')
      .select('id')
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
    if (Object.keys(patch).length === 0) continue

    const { error } = await sb
      .from('youtube_analytics_snapshots')
      .update(patch)
      .eq('owner_user_id', ownerUserId)
      .eq('id', String(snap.id))

    if (!error) updated += 1
  }

  return { updated, unmatched }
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
