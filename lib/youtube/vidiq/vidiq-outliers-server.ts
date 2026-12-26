/**
 * Competitor Outlier Radar & New-Template Discovery Lab.
 * Entdeckt Nischen-Konkurrenten, findet 3x–10x Ausreißer-Videos, analysiert Transkripte,
 * Kommentare & Titel-Änderungshistorie und clustert neue Remotion-Template-Blueprints.
 */
import 'server-only'

import { NACHKAUF_RADAR_WHITELIST } from '@/lib/portfolio-analyse/nachkauf-radar/nachkauf-radar-whitelist'
import { istVidiqKonfiguriert } from '@/lib/youtube/vidiq/vidiq-mcp-client'
import {
  baueDeterministischeTemplateBlueprints,
  extrahiereJsonAusMcpContent,
  parseVidiqChannels,
  parseVidiqCommentInsights,
  parseVidiqOutliers,
} from '@/lib/youtube/vidiq/vidiq-scoring'
import {
  aktualisiereVidiqOutlierDeepDive,
  listeVidiqCompetitors,
  listeVidiqOutliers,
  listeVidiqTemplateBlueprints,
  rufeVidiqToolMitCacheUndGuard,
  upsertVidiqCompetitors,
  upsertVidiqOutliers,
  upsertVidiqTemplateBlueprints,
} from '@/lib/youtube/vidiq/vidiq-store-server'
import type {
  VidiqCompetitorChannel,
  VidiqOutlierVideo,
  VidiqTemplateBlueprint,
} from '@/lib/youtube/vidiq/vidiq-types'

function knownTickers(): string[] {
  return NACHKAUF_RADAR_WHITELIST.map((w) => (w.symbolYahoo || w.symbolCandidates?.[0] || '').split('.')[0]).filter(Boolean)
}

export async function entdeckeKonkurrentenMitVidiq(seedQuery = 'fundamental stock analysis wide moat'): Promise<{
  ok: boolean
  saved: number
  competitors: VidiqCompetitorChannel[]
  warnings: string[]
}> {
  const warnings: string[] = []
  if (!istVidiqKonfiguriert()) {
    return {
      ok: false,
      saved: 0,
      competitors: await listeVidiqCompetitors(),
      warnings: ['VIDIQ_API_KEY nicht konfiguriert.'],
    }
  }

  const found: VidiqCompetitorChannel[] = []

  // 1) Bereits im vidIQ-Konto hinterlegte Competitors
  const listRes = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_list_competitors',
    args: {},
    ttlSeconds: 12 * 3600,
    callerContext: 'competitors',
    estimatedCredits: 0,
  })
  if (listRes.ok && listRes.data) {
    found.push(...parseVidiqChannels(listRes.data))
  }

  // 2) Nischen-Kanäle über Channel-Search entdecken
  const searchRes = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_channel_search',
    args: { query: seedQuery, limit: 10 },
    ttlSeconds: 7 * 24 * 3600,
    callerContext: 'competitors',
    estimatedCredits: 5,
  })
  if (searchRes.ok && searchRes.data) {
    found.push(...parseVidiqChannels(searchRes.data))
  } else if (searchRes.reason) {
    warnings.push(`vidiq_channel_search: ${searchRes.reason}`)
  }

  // 3) Ähnliche Kanäle zum stärksten Treffer
  const anchor = found[0]
  if (anchor) {
    const simRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_similar_channels',
      args: { channel_id: anchor.channelId, limit: 8 },
      ttlSeconds: 7 * 24 * 3600,
      callerContext: 'competitors',
      estimatedCredits: 5,
    })
    if (simRes.ok && simRes.data) {
      found.push(...parseVidiqChannels(simRes.data))
    }
  }

  // Deduplizieren
  const unique = new Map<string, VidiqCompetitorChannel>()
  for (const c of found) {
    if (!unique.has(c.channelId)) unique.set(c.channelId, { ...c, nicheTag: c.nicheTag ?? seedQuery })
  }
  const saved = await upsertVidiqCompetitors([...unique.values()])
  return {
    ok: true,
    saved,
    competitors: await listeVidiqCompetitors(),
    warnings,
  }
}

export async function scanneKonkurrenzOutliersMitVidiq(opts?: {
  nicheQuery?: string
  maxChannels?: number
}): Promise<{
  ok: boolean
  savedOutliers: number
  savedBlueprints: number
  outliers: VidiqOutlierVideo[]
  blueprints: VidiqTemplateBlueprint[]
  warnings: string[]
}> {
  const warnings: string[] = []
  if (!istVidiqKonfiguriert()) {
    return {
      ok: false,
      savedOutliers: 0,
      savedBlueprints: 0,
      outliers: await listeVidiqOutliers(60),
      blueprints: await listeVidiqTemplateBlueprints(),
      warnings: ['VIDIQ_API_KEY nicht konfiguriert.'],
    }
  }

  const tickers = knownTickers()
  const collected: VidiqOutlierVideo[] = []
  const maxChannels = Math.min(6, Math.max(1, opts?.maxChannels ?? 4))

  // 1) Globale Nischen-Outliers
  const nicheQueries = [
    opts?.nicheQuery?.trim() || 'stock analysis compounder moat',
    'dividend stocks portfolio crash',
  ]
  for (const q of nicheQueries) {
    const outRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_outliers',
      args: {
        keyword: q,
        contentType: 'long',
        publishedWithin: 'thisMonth',
        language: 'en',
        sort: 'breakoutScore',
        limit: 20,
      },
      ttlSeconds: 24 * 3600,
      callerContext: 'outliers',
      estimatedCredits: 5,
    })
    if (outRes.ok && outRes.data) {
      collected.push(...parseVidiqOutliers(outRes.data, tickers))
    } else if (outRes.blockedByGuard) {
      warnings.push(outRes.reason ?? 'Credit-Guard hat Outlier-Scan pausiert.')
      break
    } else if (outRes.reason) {
      warnings.push(`vidiq_outliers (${q}): ${outRes.reason}`)
    }
  }

  // 2) Videos aktiver Konkurrenten scannen
  const competitors = (await listeVidiqCompetitors()).filter((c) => c.active).slice(0, maxChannels)
  for (const comp of competitors) {
    const cvRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_channel_videos',
      args: { channel_id: comp.channelId, limit: 12 },
      ttlSeconds: 24 * 3600,
      callerContext: 'outliers',
      estimatedCredits: 5,
    })
    if (cvRes.ok && cvRes.data) {
      const parsed = parseVidiqOutliers(cvRes.data, tickers).map((v) => {
        const avg = v.channelAvgViews ?? comp.avgViews
        const mult =
          v.outlierMultiplier ?? (avg && avg > 0 && v.views > 0 ? Math.round((v.views / avg) * 100) / 100 : null)
        return {
          ...v,
          channelId: v.channelId ?? comp.channelId,
          channelTitle: v.channelTitle || comp.channelTitle,
          channelAvgViews: avg ?? null,
          outlierMultiplier: mult,
        }
      })
      collected.push(...parsed)
    } else if (cvRes.blockedByGuard) {
      warnings.push(cvRes.reason ?? 'Credit-Guard hat Kanal-Scans pausiert.')
      break
    }
  }

  const savedOutliers = await upsertVidiqOutliers(collected)
  const allOutliers = await listeVidiqOutliers(100)
  const bpCandidates = baueDeterministischeTemplateBlueprints(allOutliers)
  const savedBlueprints = await upsertVidiqTemplateBlueprints(bpCandidates)

  return {
    ok: true,
    savedOutliers,
    savedBlueprints,
    outliers: allOutliers.slice(0, 60),
    blueprints: await listeVidiqTemplateBlueprints(),
    warnings,
  }
}

export async function analysiereOutlierVideoMitVidiq(videoId: string): Promise<{
  ok: boolean
  transcriptSummary: string | null
  commentPainPoints: string[]
  changeHistory: Record<string, unknown>[]
  warnings: string[]
}> {
  const warnings: string[] = []
  if (!istVidiqKonfiguriert()) {
    return {
      ok: false,
      transcriptSummary: null,
      commentPainPoints: [],
      changeHistory: [],
      warnings: ['VIDIQ_API_KEY nicht konfiguriert.'],
    }
  }

  let transcriptSummary: string | null = null
  let commentPainPoints: string[] = []
  let changeHistory: Record<string, unknown>[] = []

  // 1) Transkript
  const trRes = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_video_transcript',
    args: { video_id: videoId },
    ttlSeconds: 7 * 24 * 3600,
    callerContext: 'manual',
    estimatedCredits: 10,
  })
  if (trRes.ok && trRes.data) {
    const data = extrahiereJsonAusMcpContent(trRes.data)
    const rawText =
      typeof data === 'string'
        ? data
        : data && typeof data === 'object'
          ? String(
              (data as Record<string, unknown>).transcript ??
                (data as Record<string, unknown>).text ??
                JSON.stringify(data),
            )
          : ''
    if (rawText.trim()) {
      transcriptSummary = rawText.replace(/\s+/g, ' ').trim().slice(0, 1400)
    }
  } else if (trRes.reason) {
    warnings.push(`Transkript: ${trRes.reason}`)
  }

  // 2) Kommentar-Insights
  const ciRes = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_comment_insights',
    args: { video_id: videoId },
    ttlSeconds: 7 * 24 * 3600,
    callerContext: 'manual',
    estimatedCredits: 10,
    pollAsync: true,
    timeoutMs: 35_000,
  })
  if (ciRes.ok && ciRes.data) {
    commentPainPoints = parseVidiqCommentInsights(ciRes.data)
  } else if (ciRes.reason) {
    warnings.push(`Kommentar-Insights: ${ciRes.reason}`)
  }

  // 3) Titel-/Thumbnail-Change-History
  const chRes = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_video_change_history',
    args: { video_id: videoId },
    ttlSeconds: 7 * 24 * 3600,
    callerContext: 'manual',
    estimatedCredits: 5,
  })
  if (chRes.ok && chRes.data) {
    const data = extrahiereJsonAusMcpContent(chRes.data)
    if (Array.isArray(data)) {
      changeHistory = data.slice(0, 12).map((x) => (typeof x === 'object' && x ? (x as Record<string, unknown>) : { entry: x }))
    } else if (data && typeof data === 'object') {
      const arr = (data as Record<string, unknown>).changes ?? (data as Record<string, unknown>).history ?? (data as Record<string, unknown>).items
      if (Array.isArray(arr)) {
        changeHistory = arr.slice(0, 12).map((x) => (typeof x === 'object' && x ? (x as Record<string, unknown>) : { entry: x }))
      } else {
        changeHistory = [data as Record<string, unknown>]
      }
    }
  }

  await aktualisiereVidiqOutlierDeepDive(videoId, {
    transcriptSummary,
    commentPainPoints,
    changeHistory,
  })

  return { ok: true, transcriptSummary, commentPainPoints, changeHistory, warnings }
}

export async function aktualisiereTemplateBlueprintsAusOutliers(): Promise<VidiqTemplateBlueprint[]> {
  const allOutliers = await listeVidiqOutliers(120)
  const bpCandidates = baueDeterministischeTemplateBlueprints(allOutliers)
  await upsertVidiqTemplateBlueprints(bpCandidates)
  return listeVidiqTemplateBlueprints()
}
