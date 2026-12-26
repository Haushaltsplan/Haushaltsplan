/**
 * Brücke zwischen vidIQ Channel-Analytics/Audit und der bestehenden
 * YouTube-Analytics-Experiment-Suite (`youtube_analytics_experiments`).
 */
import 'server-only'

import { leseAnalyticsConfig } from '@/lib/youtube/analytics/analytics-config'
import { erstelleExperiment, ladeExperimente } from '@/lib/youtube/analytics/analytics-store-server'
import type { ExperimentVideoScope, YoutubeAnalyticsExperiment } from '@/lib/youtube/analytics/analytics-types'
import { requireOwnerUserId } from '@/lib/request-owner'
import { istVidiqKonfiguriert } from '@/lib/youtube/vidiq/vidiq-mcp-client'
import { extrahiereJsonAusMcpContent } from '@/lib/youtube/vidiq/vidiq-scoring'
import {
  listeVidiqPackagingRuns,
  rufeVidiqToolMitCacheUndGuard,
} from '@/lib/youtube/vidiq/vidiq-store-server'
import { holeUserChannelIdCached } from '@/lib/youtube/vidiq/vidiq-slot-pitcher-server'

export interface VidiqChannelInsightsPayload {
  configured: boolean
  channelAnalytics: unknown | null
  performanceTrends: unknown | null
  subscriberInsights: unknown | null
  channelAudit: unknown | null
  packagingRuns: Record<string, unknown>[]
  experiments: YoutubeAnalyticsExperiment[]
  warnings: string[]
}

export async function holeVidiqChannelInsights(opts?: {
  forceRefresh?: boolean
  includeAudit?: boolean
}): Promise<VidiqChannelInsightsPayload> {
  const warnings: string[] = []
  const owner = requireOwnerUserId()
  const [packagingRuns, expRes] = await Promise.all([
    listeVidiqPackagingRuns(25),
    ladeExperimente(owner).catch(() => ({ experiments: [] as YoutubeAnalyticsExperiment[], schemaFehlt: true })),
  ])

  if (!istVidiqKonfiguriert()) {
    return {
      configured: false,
      channelAnalytics: null,
      performanceTrends: null,
      subscriberInsights: null,
      channelAudit: null,
      packagingRuns,
      experiments: expRes.experiments,
      warnings: ['VIDIQ_API_KEY nicht konfiguriert.'],
    }
  }

  let channelAnalytics: unknown | null = null
  let performanceTrends: unknown | null = null
  let subscriberInsights: unknown | null = null
  let channelAudit: unknown | null = null

  const skipCache = Boolean(opts?.forceRefresh)
  const ttl = 24 * 3600

  const [caRes, ptRes, siRes] = await Promise.all([
    rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_channel_analytics',
      args: { period: '28d' },
      ttlSeconds: ttl,
      callerContext: 'studio',
      estimatedCredits: 5,
      skipCache,
    }),
    rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_channel_performance_trends',
      args: { period: '28d' },
      ttlSeconds: ttl,
      callerContext: 'studio',
      estimatedCredits: 5,
      skipCache,
    }),
    rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_subscriber_insights',
      args: {},
      ttlSeconds: ttl,
      callerContext: 'studio',
      estimatedCredits: 5,
      skipCache,
    }),
  ])

  if (caRes.ok && caRes.data) channelAnalytics = extrahiereJsonAusMcpContent(caRes.data)
  else if (caRes.reason) warnings.push(`Kanal-Analytics: ${caRes.reason}`)

  if (ptRes.ok && ptRes.data) performanceTrends = extrahiereJsonAusMcpContent(ptRes.data)
  else if (ptRes.reason) warnings.push(`Performance-Trends: ${ptRes.reason}`)

  if (siRes.ok && siRes.data) subscriberInsights = extrahiereJsonAusMcpContent(siRes.data)
  else if (siRes.reason) warnings.push(`Subscriber-Insights: ${siRes.reason}`)

  if (opts?.includeAudit) {
    const auditRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_youtube_channel_audit',
      args: {},
      ttlSeconds: 3 * 24 * 3600,
      callerContext: 'manual',
      estimatedCredits: 15,
      skipCache,
      pollAsync: true,
      timeoutMs: 45_000,
    })
    if (auditRes.ok && auditRes.data) channelAudit = extrahiereJsonAusMcpContent(auditRes.data)
    else if (auditRes.reason) warnings.push(`Kanal-Audit: ${auditRes.reason}`)
  }

  return {
    configured: true,
    channelAnalytics,
    performanceTrends,
    subscriberInsights,
    channelAudit,
    packagingRuns,
    experiments: expRes.experiments,
    warnings,
  }
}

export async function erstelleVidiqPackagingExperiment(input: {
  title: string
  videoType: ExperimentVideoScope
  ticker?: string
  hypothesis?: string
  targetDelta?: number
}): Promise<YoutubeAnalyticsExperiment> {
  const owner = requireOwnerUserId()
  const config = leseAnalyticsConfig()
  const tag = `vidiq-pkg-${new Date().toISOString().slice(0, 10)}`
  return erstelleExperiment(
    owner,
    {
      title: input.title,
      videoType: input.videoType,
      ziel: 'packaging_traffic',
      templateVersionTag: tag,
      hypothesis:
        input.hypothesis ||
        `vidIQ-optimierte Titel, High-Intent Tags & SEO-Einleitungen${input.ticker ? ` (z. B. ${input.ticker})` : ''} steigern die Impressions-CTR und den Watch-Page-Anteil gegenüber dem bisherigen Standard-Packaging.`,
      antigravityPrompt: `Überprüfe das Packaging-Ergebnis für Tag ${tag} in YouTube Analytics & vidIQ Growth Studio.`,
      targetFiles: ['lib/youtube/vidiq/vidiq-packaging-server.ts', 'lib/youtube/longform/longform-youtube-meta.ts'],
      primaryMetric: 'impressions_ctr_pct',
      targetDelta: input.targetDelta ?? 1.5,
      minTreatmentVideos: 3,
      status: 'running',
      notes: 'Angelegt über vidIQ Growth Cockpit.',
    },
    config,
  )
}

export async function holeVidiqAbTestsMitInsights(opts?: {
  generateInsights?: boolean
  skipCache?: boolean
}): Promise<{ tests: unknown | null; insights: unknown | null; warnings: string[] }> {
  const warnings: string[] = []
  if (!istVidiqKonfiguriert()) {
    return { tests: null, insights: null, warnings: ['VIDIQ_API_KEY nicht konfiguriert.'] }
  }

  const listRes = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_youtube_ab_test_list',
    args: { limit: 20 },
    ttlSeconds: 12 * 3600,
    callerContext: 'studio',
    estimatedCredits: 5,
    skipCache: opts?.skipCache,
  })
  const tests = listRes.ok && listRes.data ? extrahiereJsonAusMcpContent(listRes.data) : null
  if (!listRes.ok && listRes.reason) warnings.push(`A/B-Tests: ${listRes.reason}`)

  let insights: unknown | null = null
  if (opts?.generateInsights) {
    const insRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_youtube_ab_test_insights_generate',
      args: { refresh: Boolean(opts.skipCache) },
      ttlSeconds: 24 * 3600,
      callerContext: 'manual',
      estimatedCredits: 10,
      skipCache: opts?.skipCache,
    })
    insights = insRes.ok && insRes.data ? extrahiereJsonAusMcpContent(insRes.data) : null
    if (!insRes.ok && insRes.reason) warnings.push(`A/B-Insights: ${insRes.reason}`)
  }

  return { tests, insights, warnings }
}

export async function holeVidiqExtendedAnalytics(opts: {
  report: 'ab_tests' | 'search_suggestions' | 'advanced_analytics'
  analyticsReport?: string
  query?: string
  skipCache?: boolean
}): Promise<{ data: unknown | null; warnings: string[] }> {
  const warnings: string[] = []
  if (!istVidiqKonfiguriert()) {
    return { data: null, warnings: ['VIDIQ_API_KEY nicht konfiguriert.'] }
  }

  const args: Record<string, unknown> = { report: opts.report }
  const channelId = await holeUserChannelIdCached().catch(() => null)
  if (channelId && opts.report !== 'search_suggestions') args.channelId = channelId
  if (opts.report === 'search_suggestions') {
    args.query = opts.query?.trim() || 'stock analysis'
    args.expand = 'questions'
    args.language = 'en'
    args.country = 'US'
  } else if (opts.report === 'advanced_analytics') {
    args.analyticsReport = opts.analyticsReport || 'thumbnail_traffic_sources'
  }

  const res = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_channel_analytics_extended',
    args,
    ttlSeconds: 24 * 3600,
    callerContext: 'studio',
    estimatedCredits: 5,
    skipCache: opts.skipCache,
    pollAsync: true,
    timeoutMs: 35_000,
  })
  if (!res.ok) {
    return { data: null, warnings: res.reason ? [`Extended Analytics: ${res.reason}`] : [] }
  }
  return { data: extrahiereJsonAusMcpContent(res.data), warnings }
}
