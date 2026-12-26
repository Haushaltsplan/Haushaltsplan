/**
 * Stock & Topic Opportunity Radar (100 % Markt-First: Live Demand -> Template Auto-Matcher).
 * Entdeckt heiße Aktien & Themen ausschließlich über steigendes Suchvolumen, Rising Keywords,
 * YouTube-Outliers, Trending Videos und Reddit-Social-Buzz — komplett unabhängig vom Nachkauf-Radar.
 */
import 'server-only'

import { requireOwnerUserId } from '@/lib/request-owner'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
import { legeAgentAuftraegeAn } from '@/lib/youtube/agent/queue-server'
import type { AgentLongformModell } from '@/lib/youtube/agent/types'
import type { AgentWochentag } from '@/lib/youtube/agent/zeitplan'
import { leseAnalyticsConfig } from '@/lib/youtube/analytics/analytics-config'
import { ladeVideosMitLetztemSnapshot } from '@/lib/youtube/analytics/analytics-store-server'
import {
  alleMarktTicker,
  DEFAULT_HIGH_INTEREST_FALLBACK_TICKERS,
  findeMarktAktie,
  MARKET_RIVAL_PAIRS,
} from '@/lib/youtube/vidiq/vidiq-market-universe'
import { istVidiqKonfiguriert } from '@/lib/youtube/vidiq/vidiq-mcp-client'
import {
  baueKanalFitProfilAusAnalytics,
  berechneChannelFitDelta,
  berechneSocialBuzzByTicker,
  berechneViralOpportunityScore,
  extrahiereJsonAusMcpContent,
  extrahiereTickerAusText,
  parseVidiqKeywords,
  parseVidiqOutliers,
  parseVidiqSocialPosts,
  waehleEmpfohlenesTemplate,
} from '@/lib/youtube/vidiq/vidiq-scoring'
import {
  aktualisiereVidiqOpportunityStatus,
  holeVidiqOpportunity,
  ladeAktuellenVidiqCreditStatus,
  listeVidiqOpportunities,
  rufeVidiqToolMitCacheUndGuard,
  upsertVidiqOpportunities,
  upsertVidiqOutliers,
} from '@/lib/youtube/vidiq/vidiq-store-server'
import type {
  VidiqKeywordMetric,
  VidiqOpportunity,
  VidiqOutlierVideo,
  VidiqTemplateKey,
} from '@/lib/youtube/vidiq/vidiq-types'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'

interface MarktKandidat {
  ticker: string
  companyName: string
  sector: string | null
  discoveryHeat: number
  discoverySources: Set<string>
  risingKeywords: VidiqKeywordMetric[]
  outlierCount: number
  maxOutlierMultiplier: number | null
  socialMentions: number
}

const TREND_RANK: Record<VidiqKeywordMetric['trendDirection'], number> = {
  breakout: 4,
  rising: 3,
  stable: 2,
  unknown: 1,
  declining: 0,
}

function normalizeTicker(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 16)
}

function baseSym(ticker: string): string {
  return normalizeTicker(ticker).split('.')[0]
}

function daysBetween(isoDate: string): number {
  const ts = Date.parse(isoDate)
  if (!Number.isFinite(ts)) return 999
  return Math.max(0, Math.round((Date.now() - ts) / (24 * 3600 * 1000)))
}

function fmtVolCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(Math.round(n))
}

function strongestTrend(
  a: VidiqKeywordMetric['trendDirection'],
  b: VidiqKeywordMetric['trendDirection'],
): VidiqKeywordMetric['trendDirection'] {
  return TREND_RANK[a] >= TREND_RANK[b] ? a : b
}

function maxGrowth(a: number | null | undefined, b: number | null | undefined): number | null {
  const vals = [a, b].filter((x): x is number => typeof x === 'number' && Number.isFinite(x))
  return vals.length ? Math.max(...vals) : null
}

async function ladeLetzteProduktionen(knownTickers: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>()
  const owner = requireOwnerUserId()
  const sb = createSupabaseAdmin()

  try {
    const [projRes, ytRes] = await Promise.all([
      sb
        .from('youtube_longform_projekt')
        .select('ticker, aktualisiert_am')
        .eq('owner_user_id', owner)
        .order('aktualisiert_am', { ascending: false })
        .limit(80),
      sb
        .from('youtube_analytics_videos')
        .select('title, published_at')
        .eq('owner_user_id', owner)
        .order('published_at', { ascending: false })
        .limit(80),
    ])

    for (const r of (projRes.data ?? []) as Array<{ ticker?: string; aktualisiert_am?: string }>) {
      if (!r.ticker || !r.aktualisiert_am) continue
      const t = baseSym(r.ticker)
      const days = daysBetween(r.aktualisiert_am)
      if (!map.has(t) || days < map.get(t)!) map.set(t, days)
    }

    for (const r of (ytRes.data ?? []) as Array<{ title?: string; published_at?: string }>) {
      if (!r.title || !r.published_at) continue
      const days = daysBetween(r.published_at)
      const tickers = extrahiereTickerAusText(r.title, knownTickers)
      for (const t of tickers) {
        if (!map.has(t) || days < map.get(t)!) map.set(t, days)
      }
    }
  } catch {
    /* Fail-open */
  }
  return map
}

function getOrCreateKandidat(map: Map<string, MarktKandidat>, rawTicker: string): MarktKandidat | null {
  const t = baseSym(rawTicker)
  if (!t || t.length < 1 || t.length > 6) return null
  const existing = map.get(t)
  if (existing) return existing
  const meta = findeMarktAktie(rawTicker) ?? findeMarktAktie(t)
  const created: MarktKandidat = {
    ticker: meta?.ticker ?? normalizeTicker(rawTicker),
    companyName: meta?.name ?? t,
    sector: meta?.sector ?? null,
    discoveryHeat: 0,
    discoverySources: new Set<string>(),
    risingKeywords: [],
    outlierCount: 0,
    maxOutlierMultiplier: null,
    socialMentions: 0,
  }
  map.set(t, created)
  return created
}

function schaetzeBasisRpm(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const n = Number(r.rpm ?? r.estimated_rpm ?? r.cpm ?? r.estimated_cpm ?? NaN)
  return Number.isFinite(n) && n > 0 && n < 200 ? Math.round(n * 100) / 100 : null
}

export interface RadarScanResult {
  ok: boolean
  usedVidiq: boolean
  blockedByGuard: boolean
  guardReason?: string
  scannedCandidates: number
  savedOpportunities: number
  savedOutliers: number
  estimatedCreditsSpent: number
  opportunities: VidiqOpportunity[]
  warnings: string[]
}

export async function fuehreOpportunityRadarScanAus(opts?: {
  seedTickers?: string[]
  maxKeywordChecks?: number
}): Promise<RadarScanResult> {
  const warnings: string[] = []
  const configured = istVidiqKonfiguriert()
  const seedTickers = (opts?.seedTickers ?? []).map(normalizeTicker).filter(Boolean)
  const maxKeywordChecks = Math.min(12, Math.max(3, opts?.maxKeywordChecks ?? 8))
  const knownTickers = [...new Set([...alleMarktTicker(), ...seedTickers.map(baseSym)])]

  const [lastProduced, analyticsItems] = await Promise.all([
    ladeLetzteProduktionen(knownTickers),
    ladeVideosMitLetztemSnapshot(requireOwnerUserId(), leseAnalyticsConfig())
      .then((r) => r.items)
      .catch(() => []),
  ])
  const channelFitProfile = baueKanalFitProfilAusAnalytics(analyticsItems, knownTickers)

  let usedVidiq = false
  let blockedByGuard = false
  let guardReason: string | undefined
  let estimatedCreditsSpent = 0
  let nicheRpmUsd = 14

  if (configured) {
    await ladeAktuellenVidiqCreditStatus(false)
  } else {
    warnings.push('VIDIQ_API_KEY fehlt — Radar nutzt den breiten Markt-Pool ohne Live-Suchvolumen.')
  }

  // -------------------------------------------------------------------------
  // Phase 1: Live-Marktsignale ZUERST einsammeln (Cache + Credit-Guard)
  // -------------------------------------------------------------------------
  const risingKws: VidiqKeywordMetric[] = []
  const allOutliers: VidiqOutlierVideo[] = []
  let socialTickerCounts: Record<string, { mentions: number; engagement: number; sampleTitle: string }> = {}

  if (configured) {
    const rpmRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_earnings_calculate',
      args: { niche: 'stock analysis investing', views: 100000, country: 'US' },
      ttlSeconds: 7 * 24 * 3600,
      callerContext: 'radar',
      estimatedCredits: 5,
    })
    if (rpmRes.ok && rpmRes.data) {
      usedVidiq = true
      estimatedCreditsSpent += rpmRes.estimatedCredits
      const parsedRpm = schaetzeBasisRpm(extrahiereJsonAusMcpContent(rpmRes.data))
      if (parsedRpm) nicheRpmUsd = parsedRpm
    } else if (rpmRes.blockedByGuard) {
      blockedByGuard = true
      guardReason = rpmRes.reason
    }
  }

  if (configured && !blockedByGuard) {
    const risingRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_keyword_research',
      args: {
        mode: 'rising',
        period: 'week',
        sort: 'growth',
        niche: 'stock market investing',
        language: 'en',
        limit: 20,
      },
      ttlSeconds: 12 * 3600,
      callerContext: 'radar',
      estimatedCredits: 5,
    })
    if (risingRes.ok && risingRes.data) {
      usedVidiq = true
      estimatedCreditsSpent += risingRes.estimatedCredits
      risingKws.push(...parseVidiqKeywords(risingRes.data))
    } else if (risingRes.blockedByGuard) {
      blockedByGuard = true
      guardReason = risingRes.reason
    } else if (risingRes.reason) {
      warnings.push(`vidiq_keyword_research (rising): ${risingRes.reason}`)
    }
  }

  if (configured && !blockedByGuard) {
    const risingVphRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_keyword_research',
      args: {
        mode: 'rising_vph',
        period: 'week',
        sort: 'trending',
        niche: 'stocks to buy',
        language: 'en',
        limit: 20,
      },
      ttlSeconds: 12 * 3600,
      callerContext: 'radar',
      estimatedCredits: 5,
    })
    if (risingVphRes.ok && risingVphRes.data) {
      usedVidiq = true
      estimatedCreditsSpent += risingVphRes.estimatedCredits
      risingKws.push(...parseVidiqKeywords(risingVphRes.data))
    } else if (risingVphRes.blockedByGuard) {
      blockedByGuard = true
      guardReason = risingVphRes.reason
    } else if (risingVphRes.reason) {
      warnings.push(`vidiq_keyword_research (rising_vph): ${risingVphRes.reason}`)
    }
  }

  if (configured && !blockedByGuard) {
    const outAnalysisRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_outliers',
      args: {
        keyword: 'stock analysis',
        contentType: 'long',
        publishedWithin: 'thisMonth',
        language: 'en',
        sort: 'breakoutScore',
        limit: 25,
      },
      ttlSeconds: 24 * 3600,
      callerContext: 'radar',
      estimatedCredits: 5,
    })
    if (outAnalysisRes.ok && outAnalysisRes.data) {
      usedVidiq = true
      estimatedCreditsSpent += outAnalysisRes.estimatedCredits
      allOutliers.push(...parseVidiqOutliers(outAnalysisRes.data, knownTickers))
    } else if (outAnalysisRes.blockedByGuard) {
      blockedByGuard = true
      guardReason = outAnalysisRes.reason
    } else if (outAnalysisRes.reason) {
      warnings.push(`vidiq_outliers (stock analysis): ${outAnalysisRes.reason}`)
    }
  }

  if (configured && !blockedByGuard) {
    const outBuyRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_outliers',
      args: {
        keyword: 'stocks to buy now',
        contentType: 'long',
        publishedWithin: 'thisWeek',
        language: 'en',
        sort: 'breakoutScore',
        limit: 20,
      },
      ttlSeconds: 12 * 3600,
      callerContext: 'radar',
      estimatedCredits: 5,
    })
    if (outBuyRes.ok && outBuyRes.data) {
      usedVidiq = true
      estimatedCreditsSpent += outBuyRes.estimatedCredits
      allOutliers.push(...parseVidiqOutliers(outBuyRes.data, knownTickers))
    } else if (outBuyRes.blockedByGuard) {
      blockedByGuard = true
      guardReason = outBuyRes.reason
    } else if (outBuyRes.reason) {
      warnings.push(`vidiq_outliers (stocks to buy now): ${outBuyRes.reason}`)
    }
  }

  if (configured && !blockedByGuard) {
    const trRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_trending_videos',
      args: { query: 'stock market', category: 'finance', limit: 15 },
      ttlSeconds: 12 * 3600,
      callerContext: 'radar',
      estimatedCredits: 5,
    })
    if (trRes.ok && trRes.data) {
      usedVidiq = true
      estimatedCreditsSpent += trRes.estimatedCredits
      allOutliers.push(...parseVidiqOutliers(trRes.data, knownTickers))
    } else if (trRes.blockedByGuard) {
      blockedByGuard = true
      guardReason = trRes.reason
    }
  }

  // Direktes Reddit-Social-Signal (kein Zirkelimport aus vidiq-slot-pitcher-server.ts!)
  if (configured && !blockedByGuard) {
    const redditRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_reddit_trending_post_search',
      args: {
        query: 'stock investing earnings',
        subreddits: ['stocks', 'investing', 'ValueInvesting', 'SecurityAnalysis', 'wallstreetbets'],
        sort: 'top',
        limit: 15,
      },
      ttlSeconds: 12 * 3600,
      callerContext: 'radar',
      estimatedCredits: 5,
    })
    if (redditRes.ok && redditRes.data) {
      usedVidiq = true
      estimatedCreditsSpent += redditRes.estimatedCredits
      const posts = parseVidiqSocialPosts(redditRes.data, 'reddit', knownTickers)
      socialTickerCounts = berechneSocialBuzzByTicker(posts).tickerCounts
    } else if (redditRes.blockedByGuard) {
      blockedByGuard = true
      guardReason = redditRes.reason
    }
  }

  // Outliers speichern & nach Ticker indexieren
  const savedOutliers = allOutliers.length ? await upsertVidiqOutliers(allOutliers) : 0
  const outliersByTicker = new Map<string, VidiqOutlierVideo[]>()
  const seenOutlierPerTicker = new Map<string, Set<string>>()
  for (const o of allOutliers) {
    for (const tk of o.detectedTickers) {
      const bt = baseSym(tk)
      const seenSet = seenOutlierPerTicker.get(bt) ?? new Set<string>()
      if (seenSet.has(o.videoId)) continue
      seenSet.add(o.videoId)
      seenOutlierPerTicker.set(bt, seenSet)
      const list = outliersByTicker.get(bt) ?? []
      list.push(o)
      outliersByTicker.set(bt, list)
    }
  }

  // -------------------------------------------------------------------------
  // Phase 2: Dynamische Markt-Kandidaten aus Live-Signalen extrahieren
  // -------------------------------------------------------------------------
  const kandidatenMap = new Map<string, MarktKandidat>()

  // 1) Manuelle Seed-Tickers des Nutzers zuerst
  for (const rawSeed of seedTickers) {
    const c = getOrCreateKandidat(kandidatenMap, rawSeed)
    if (!c) continue
    c.discoveryHeat += 1000
    c.discoverySources.add('seed')
  }

  // 2) Rising & Rising-VPH Keywords
  for (const kw of risingKws) {
    const matched = extrahiereTickerAusText(kw.keyword, knownTickers)
    for (const bt of matched) {
      const c = getOrCreateKandidat(kandidatenMap, bt)
      if (!c) continue
      c.discoveryHeat += 60 + Math.min(40, Math.max(0, kw.searchDemandGrowthPct ?? 0))
      c.discoverySources.add('rising_keyword')
      c.risingKeywords.push(kw)
    }
  }

  // 3) Outliers & Trending Videos
  for (const o of allOutliers) {
    for (const tk of o.detectedTickers) {
      const c = getOrCreateKandidat(kandidatenMap, tk)
      if (!c) continue
      c.discoveryHeat += 45 * Math.min(4, o.outlierMultiplier ?? 1.5)
      c.discoverySources.add('outlier')
      c.outlierCount += 1
      if (o.outlierMultiplier && (c.maxOutlierMultiplier === null || o.outlierMultiplier > c.maxOutlierMultiplier)) {
        c.maxOutlierMultiplier = o.outlierMultiplier
      }
    }
  }

  // 4) Reddit Social Buzz
  for (const [bt, info] of Object.entries(socialTickerCounts)) {
    if (!info || info.mentions <= 0) continue
    const c = getOrCreateKandidat(kandidatenMap, bt)
    if (!c) continue
    c.discoveryHeat += info.mentions * 25
    c.socialMentions = Math.max(c.socialMentions, info.mentions)
    c.discoverySources.add('social_buzz')
  }

  // 5) Fallback auf breiten High-Interest-Markt-Pool nur wenn zu wenig live entdeckt wurde
  if (kandidatenMap.size < maxKeywordChecks) {
    for (const fb of DEFAULT_HIGH_INTEREST_FALLBACK_TICKERS) {
      if (kandidatenMap.has(baseSym(fb))) continue
      const c = getOrCreateKandidat(kandidatenMap, fb)
      if (!c) continue
      c.discoveryHeat += 10
      c.discoverySources.add('market_pool')
      if (kandidatenMap.size >= maxKeywordChecks) break
    }
  }

  const topKandidaten = [...kandidatenMap.values()]
    .sort((a, b) => b.discoveryHeat - a.discoveryHeat)
    .slice(0, maxKeywordChecks)

  // -------------------------------------------------------------------------
  // Phase 3: Präzise Nachfrage-Prüfung (mode: 'research', 48h Cache)
  // -------------------------------------------------------------------------
  const kwByBase = new Map<string, VidiqKeywordMetric[]>()
  if (configured && !blockedByGuard) {
    for (const cand of topKandidaten) {
      const bt = baseSym(cand.ticker)
      const cleanName = cand.companyName.replace(/\b(Inc\.?|Corp\.?|Corporation|Ltd\.?|PLC|S\.A\.?|N\.V\.?|AG|SE)\b/gi, '').trim()
      const kwQuery = cleanName && cleanName.toUpperCase() !== bt ? `${cleanName} stock` : `${bt} stock`
      const kwRes = await rufeVidiqToolMitCacheUndGuard({
        toolName: 'vidiq_keyword_research',
        args: {
          mode: 'research',
          keyword: kwQuery,
          includeRelated: true,
          language: 'en',
          country: 'US',
          limit: 10,
        },
        ttlSeconds: 48 * 3600,
        callerContext: 'radar',
        estimatedCredits: 5,
      })
      if (kwRes.ok && kwRes.data) {
        usedVidiq = true
        estimatedCreditsSpent += kwRes.estimatedCredits
        kwByBase.set(bt, parseVidiqKeywords(kwRes.data, kwQuery))
      } else if (kwRes.blockedByGuard) {
        blockedByGuard = true
        guardReason = kwRes.reason
        warnings.push(kwRes.reason ?? 'Credit-Guard hat weitere Keyword-Checks pausiert.')
        break
      } else if (kwRes.reason) {
        warnings.push(`${cand.ticker}: ${kwRes.reason}`)
      }
    }
  }

  // -------------------------------------------------------------------------
  // Phase 4: Marktgetriebene Opportunities deterministisch berechnen
  // -------------------------------------------------------------------------
  type OpportunityDraft = Omit<VidiqOpportunity, 'id' | 'status' | 'agentAuftragId' | 'scannedAt' | 'updatedAt'>
  const oppItems: OpportunityDraft[] = []
  const singleStockOpps: OpportunityDraft[] = []

  const getCombinedSignals = (cand: MarktKandidat) => {
    const bt = baseSym(cand.ticker)
    const researchKws = kwByBase.get(bt) ?? []
    const primary = researchKws[0] ?? cand.risingKeywords[0] ?? null
    const bestRising = cand.risingKeywords[0] ?? null

    const searchVolume = primary?.searchVolume ?? bestRising?.searchVolume ?? null
    const competitionScore = primary?.competitionScore ?? bestRising?.competitionScore ?? null
    const trendDirection: VidiqKeywordMetric['trendDirection'] = bestRising
      ? strongestTrend(primary?.trendDirection ?? 'unknown', bestRising.trendDirection === 'unknown' ? 'rising' : bestRising.trendDirection)
      : (primary?.trendDirection ?? 'unknown')
    const searchDemandGrowthPct = maxGrowth(primary?.searchDemandGrowthPct, bestRising?.searchDemandGrowthPct)
    const tickerOutliers = outliersByTicker.get(bt) ?? []
    const maxOutlierMult = tickerOutliers.reduce<number | null>(
      (max, o) => (o.outlierMultiplier && (max === null || o.outlierMultiplier > max) ? o.outlierMultiplier : max),
      cand.maxOutlierMultiplier,
    )
    const relatedKws = [
      ...new Set([
        ...(primary ? [primary.keyword, ...primary.relatedKeywords] : []),
        ...cand.risingKeywords.slice(0, 4).map((k) => k.keyword),
        ...researchKws.slice(1, 5).map((k) => k.keyword),
        `${cand.companyName} stock analysis`,
        `${bt} stock`,
      ]),
    ].slice(0, 8)

    return {
      researchKws,
      primary,
      searchVolume,
      competitionScore,
      trendDirection,
      searchDemandGrowthPct,
      tickerOutliers,
      maxOutlierMult,
      relatedKws,
      isRisingKeyword: cand.risingKeywords.length > 0,
    }
  }

  for (const cand of topKandidaten) {
    const bt = baseSym(cand.ticker)
    const sig = getCombinedSignals(cand)
    const isEarningsKw = sig.relatedKws.some((k) => /\bearnings|q[1-4]\b/i.test(k))
    const hasEarningsSpike = isEarningsKw && sig.tickerOutliers.some((o) => o.formatCluster === 'quarterly_earnings')
    const daysSinceLast = lastProduced.get(bt) ?? null

    const template: VidiqTemplateKey = waehleEmpfohlenesTemplate({
      hasUpcomingEarnings: false,
      isEarningsKeyword: hasEarningsSpike,
    })

    const channelFit = berechneChannelFitDelta(channelFitProfile, {
      template,
      ticker: cand.ticker,
    })

    const breakdown = berechneViralOpportunityScore({
      searchVolume: sig.searchVolume,
      trendDirection: sig.trendDirection,
      searchDemandGrowthPct: sig.searchDemandGrowthPct,
      competitionScore: sig.competitionScore,
      maxOutlierMultiplier: sig.maxOutlierMult,
      isRisingKeyword: sig.isRisingKeyword,
      socialMentions: cand.socialMentions,
      hasEarningsSpike,
      estimatedRpmUsd: sig.primary?.estimatedCpmUsd ?? nicheRpmUsd,
      daysSinceLastProduced: daysSinceLast,
      channelFitDelta: channelFit.totalDelta,
    })

    const cleanName = cand.companyName || cand.ticker
    const topicTitle =
      template === 'quarterly_earnings'
        ? `${cleanName} (${cand.ticker}) Earnings Breakdown: Expectations vs. Reality`
        : `${cleanName} (${cand.ticker}) Stock Analysis — Moat, Valuation & Buy Zone`

    const angleParts: string[] = []
    if (sig.searchVolume && sig.searchVolume > 0) {
      angleParts.push(`Suchvolumen ca. ${fmtVolCompact(sig.searchVolume)}/Monat.`)
    }
    if (sig.trendDirection === 'breakout' || sig.trendDirection === 'rising') {
      const gTxt =
        typeof sig.searchDemandGrowthPct === 'number' && sig.searchDemandGrowthPct > 0
          ? ` (+${Math.round(sig.searchDemandGrowthPct)}%)`
          : ''
      angleParts.push(`vidIQ-Suchtrend: ${sig.trendDirection.toUpperCase()}${gTxt}.`)
    }
    if (sig.competitionScore !== null && sig.competitionScore <= 40) {
      angleParts.push(`Niedriger Wettbewerb (${Math.round(sig.competitionScore)}/100).`)
    }
    if (sig.isRisingKeyword) {
      angleParts.push('In den wöchentlich steigenden vidIQ-Keywords erkannt.')
    }
    if (sig.maxOutlierMult && sig.maxOutlierMult >= 2) {
      angleParts.push(`YouTube-Outlier bis ${sig.maxOutlierMult.toFixed(1)}× erkannt.`)
    }
    if (cand.socialMentions > 0) {
      angleParts.push(`${cand.socialMentions}× Trending auf Reddit.`)
    }
    if (channelFit.mode === 'active') {
      angleParts.push(channelFit.reason)
    }
    if (daysSinceLast !== null) {
      angleParts.push(`Letztes eigenes Video vor ${daysSinceLast} Tagen.`)
    }

    const opp: OpportunityDraft = {
      opportunityKey: `${template}:${cand.ticker}`,
      recommendedTemplate: template,
      ticker: cand.ticker,
      tickerB: null,
      tickersExtra: [],
      companyName: cleanName,
      topicTitle,
      angleSummary: angleParts.join(' ') || 'Live entdecktes Markt-Thema aus vidIQ Demand-Signalen.',
      targetKeywords: sig.relatedKws,
      viralScore: breakdown.total,
      scoreBreakdown: breakdown,
      searchVolume: sig.searchVolume,
      competitionScore: sig.competitionScore,
      estimatedRpmUsd: sig.primary?.estimatedCpmUsd ?? nicheRpmUsd,
      fundamentalContext: {
        discoverySources: [...cand.discoverySources],
        trendDirection: sig.trendDirection,
        searchDemandGrowthPct: sig.searchDemandGrowthPct,
        maxOutlierMultiplier: sig.maxOutlierMult,
        socialMentions: cand.socialMentions,
        sector: cand.sector,
        daysSinceLastProduced: daysSinceLast,
        channelFit,
      },
      evidenceJson: {
        keywords: sig.researchKws.slice(0, 6),
        risingKeywords: cand.risingKeywords.slice(0, 4),
        outliers: sig.tickerOutliers.slice(0, 4).map((o) => ({
          videoId: o.videoId,
          title: o.title,
          views: o.views,
          multiplier: o.outlierMultiplier,
        })),
      },
    }

    oppItems.push(opp)
    singleStockOpps.push(opp)
  }

  // -------------------------------------------------------------------------
  // Phase 5: Dynamische Aktienduell-Paare (heißeste Rivalen + Outlier-VS)
  // -------------------------------------------------------------------------
  const topBaseSet = new Set(topKandidaten.map((c) => baseSym(c.ticker)))
  const addedDuelKeys = new Set<string>()
  const duelSpecs: Array<{ tA: string; tB: string; label: string; heat: number }> = []

  // a) Kuratierte Rival-Paare, bei denen mind. 1 Ticker heiß entdeckt wurde
  for (const [tA, tB, themeLabel] of MARKET_RIVAL_PAIRS) {
    const bA = baseSym(tA)
    const bB = baseSym(tB)
    const cA = kandidatenMap.get(bA)
    const cB = kandidatenMap.get(bB)
    if (!topBaseSet.has(bA) && !topBaseSet.has(bB) && !outliersByTicker.has(bA) && !outliersByTicker.has(bB)) continue
    duelSpecs.push({
      tA: bA,
      tB: bB,
      label: themeLabel,
      heat: (cA?.discoveryHeat ?? 0) + (cB?.discoveryHeat ?? 0),
    })
  }

  // b) Direkte "vs"-Paare aus YouTube-Outliers mit 2 erkannten Tickern
  for (const o of allOutliers) {
    if (o.formatCluster !== 'aktienduell' || o.detectedTickers.length < 2) continue
    const bA = baseSym(o.detectedTickers[0])
    const bB = baseSym(o.detectedTickers[1])
    if (bA === bB) continue
    duelSpecs.push({
      tA: bA,
      tB: bB,
      label: `Outlier-Duell (${o.outlierMultiplier ? `${o.outlierMultiplier.toFixed(1)}× Breakout` : 'Trending'})`,
      heat: 150 + (o.outlierMultiplier ?? 1) * 30,
    })
  }

  // c) Dynamische Sektor-Paare aus zwei heißen entdeckten Kandidaten im selben Sektor
  const bySector = new Map<string, MarktKandidat[]>()
  for (const c of topKandidaten) {
    if (!c.sector) continue
    const arr = bySector.get(c.sector) ?? []
    arr.push(c)
    bySector.set(c.sector, arr)
  }
  for (const [sector, list] of bySector.entries()) {
    if (list.length < 2) continue
    const [first, second] = list.sort((a, b) => b.discoveryHeat - a.discoveryHeat)
    duelSpecs.push({
      tA: baseSym(first.ticker),
      tB: baseSym(second.ticker),
      label: `${sector} Trending Showdown`,
      heat: first.discoveryHeat + second.discoveryHeat,
    })
  }

  duelSpecs.sort((a, b) => b.heat - a.heat)
  let duelsCreated = 0
  for (const spec of duelSpecs) {
    if (duelsCreated >= 6) break
    const pairKey = [spec.tA, spec.tB].sort().join('_VS_')
    if (addedDuelKeys.has(pairKey)) continue
    addedDuelKeys.add(pairKey)

    const metaA = findeMarktAktie(spec.tA)
    const metaB = findeMarktAktie(spec.tB)
    const cA = kandidatenMap.get(spec.tA)
    const cB = kandidatenMap.get(spec.tB)
    const kwsA = kwByBase.get(spec.tA) ?? []
    const kwsB = kwByBase.get(spec.tB) ?? []
    const volA = kwsA[0]?.searchVolume ?? cA?.risingKeywords[0]?.searchVolume ?? 0
    const volB = kwsB[0]?.searchVolume ?? cB?.risingKeywords[0]?.searchVolume ?? 0
    const compA = kwsA[0]?.competitionScore ?? null
    const compB = kwsB[0]?.competitionScore ?? null
    const avgComp = compA !== null && compB !== null ? (compA + compB) / 2 : compA ?? compB ?? null
    const bestTrend = strongestTrend(
      kwsA[0]?.trendDirection ?? (cA?.risingKeywords.length ? 'rising' : 'unknown'),
      kwsB[0]?.trendDirection ?? (cB?.risingKeywords.length ? 'rising' : 'unknown'),
    )
    const bestGrowth = maxGrowth(kwsA[0]?.searchDemandGrowthPct, kwsB[0]?.searchDemandGrowthPct)
    const duelOutliers = [...(outliersByTicker.get(spec.tA) ?? []), ...(outliersByTicker.get(spec.tB) ?? [])]
    const maxMult = duelOutliers.reduce<number | null>(
      (max, o) => (o.outlierMultiplier && (max === null || o.outlierMultiplier > max) ? o.outlierMultiplier : max),
      Math.max(cA?.maxOutlierMultiplier ?? 0, cB?.maxOutlierMultiplier ?? 0) || null,
    )
    const totalSocial = (cA?.socialMentions ?? 0) + (cB?.socialMentions ?? 0)
    const isRising = Boolean(cA?.risingKeywords.length || cB?.risingKeywords.length)
    const duelFit = berechneChannelFitDelta(channelFitProfile, {
      template: 'aktienduell',
      ticker: metaA?.ticker ?? spec.tA,
      tickerB: metaB?.ticker ?? spec.tB,
    })

    const breakdown = berechneViralOpportunityScore({
      searchVolume: volA + volB > 0 ? Math.round((volA + volB) * 0.65) : null,
      trendDirection: bestTrend,
      searchDemandGrowthPct: bestGrowth,
      competitionScore: avgComp !== null ? Math.max(0, avgComp - 5) : null,
      maxOutlierMultiplier: maxMult,
      isRisingKeyword: isRising,
      socialMentions: totalSocial,
      estimatedRpmUsd: nicheRpmUsd + 1.5,
      daysSinceLastProduced: null,
      channelFitDelta: duelFit.totalDelta,
    })

    const sources = [...new Set([...(cA?.discoverySources ?? []), ...(cB?.discoverySources ?? []), 'duel_match'])]

    oppItems.push({
      opportunityKey: `aktienduell:${spec.tA}_VS_${spec.tB}`,
      recommendedTemplate: 'aktienduell',
      ticker: metaA?.ticker ?? spec.tA,
      tickerB: metaB?.ticker ?? spec.tB,
      tickersExtra: [],
      companyName: `${metaA?.name ?? spec.tA} vs. ${metaB?.name ?? spec.tB}`,
      topicTitle: `${spec.tA} vs. ${spec.tB}: Which Trending Stock Is the Better Buy Right Now?`,
      angleSummary: `${spec.label} — Head-to-Head Vergleich mit 10Y-Backtest, ROIC vs. WACC & Fair Value Scorecard.${bestGrowth && bestGrowth > 0 ? ` Demand +${Math.round(bestGrowth)}%.` : ''}${duelFit.mode === 'active' ? ` ${duelFit.reason}` : ''}`,
      targetKeywords: [`${spec.tA} vs ${spec.tB}`, `${spec.tA} vs ${spec.tB} stock`, `${spec.tA} stock`, `${spec.tB} stock`, 'best stock to buy'],
      viralScore: breakdown.total,
      scoreBreakdown: breakdown,
      searchVolume: volA + volB > 0 ? Math.round((volA + volB) * 0.65) : null,
      competitionScore: avgComp,
      estimatedRpmUsd: nicheRpmUsd + 1.5,
      fundamentalContext: {
        themeLabel: spec.label,
        discoverySources: sources,
        trendDirection: bestTrend,
        searchDemandGrowthPct: bestGrowth,
        maxOutlierMultiplier: maxMult,
        socialMentions: totalSocial,
        channelFit: duelFit,
      },
      evidenceJson: {
        outliers: duelOutliers.slice(0, 4).map((o) => ({ videoId: o.videoId, title: o.title, multiplier: o.outlierMultiplier })),
      },
    })
    duelsCreated += 1
  }

  // -------------------------------------------------------------------------
  // Phase 6: Top 5 Trending Basket aus den stärksten Einzelaktien-Opportunities
  // -------------------------------------------------------------------------
  const top5Eligible = [...singleStockOpps].sort((a, b) => b.viralScore - a.viralScore)
  if (top5Eligible.length >= 5) {
    const basket = top5Eligible.slice(0, 5)
    const tickers = basket.map((b) => b.ticker)
    const top5Fit = berechneChannelFitDelta(channelFitProfile, {
      template: 'top5',
      ticker: tickers[0],
    })
    const avgVol = Math.round(
      basket.reduce((s, b) => s + (b.searchVolume ?? 15000), 0) / basket.length,
    )
    const avgComp = Math.round(
      basket.reduce((s, b) => s + (b.competitionScore ?? 45), 0) / basket.length,
    )
    const maxBasketOutlier = basket.reduce<number | null>((m, b) => {
      const bm = b.scoreBreakdown.outlierScore > 0 ? (b.fundamentalContext.maxOutlierMultiplier as number | null) : null
      return bm && (m === null || bm > m) ? bm : m
    }, null)
    const totalBasketSocial = basket.reduce(
      (s, b) => s + (typeof b.fundamentalContext.socialMentions === 'number' ? b.fundamentalContext.socialMentions : 0),
      0,
    )
    const breakdown = berechneViralOpportunityScore({
      searchVolume: Math.max(18000, avgVol),
      trendDirection: 'rising',
      competitionScore: avgComp,
      maxOutlierMultiplier: maxBasketOutlier ?? 2.8,
      isRisingKeyword: basket.some((b) => {
        const ds = b.fundamentalContext.discoverySources
        return Array.isArray(ds) && ds.includes('rising_keyword')
      }),
      socialMentions: totalBasketSocial,
      estimatedRpmUsd: nicheRpmUsd + 2,
      daysSinceLastProduced: null,
      channelFitDelta: top5Fit.totalDelta,
    })

    oppItems.push({
      opportunityKey: `top5:${[...tickers].sort().join('_')}`,
      recommendedTemplate: 'top5',
      ticker: tickers[0],
      tickerB: null,
      tickersExtra: tickers.slice(1),
      companyName: tickers.join(', '),
      topicTitle: `5 Trending Stocks Everyone Is Watching Right Now (${tickers.slice(0, 3).join(', ')} & More)`,
      angleSummary: `Top-5-Markt-Trend-Bundle aus den stärksten Live-vidIQ-Signalen (Suchvolumen, Breakout-Momentum & YouTube-Outliers).`,
      targetKeywords: ['5 stocks to buy now', 'trending stocks', 'best stocks to watch', ...tickers.map((t) => `${baseSym(t)} stock`)],
      viralScore: breakdown.total,
      scoreBreakdown: breakdown,
      searchVolume: Math.max(18000, avgVol),
      competitionScore: avgComp,
      estimatedRpmUsd: nicheRpmUsd + 2,
      fundamentalContext: {
        discoverySources: ['market_trending_top5'],
        trendDirection: 'rising',
        maxOutlierMultiplier: maxBasketOutlier,
        socialMentions: totalBasketSocial,
        tickers,
        channelFit: top5Fit,
      },
      evidenceJson: { source: 'vidiq_market_trending_top5', tickers },
    })
  }

  oppItems.sort((a, b) => b.viralScore - a.viralScore)
  const savedOpportunities = await upsertVidiqOpportunities(oppItems.slice(0, 30))
  const opportunities = await listeVidiqOpportunities()

  return {
    ok: true,
    usedVidiq,
    blockedByGuard,
    guardReason,
    scannedCandidates: topKandidaten.length,
    savedOpportunities,
    savedOutliers,
    estimatedCreditsSpent,
    opportunities,
    warnings,
  }
}

/**
 * Semi-autonome 1-Klick-Übernahme einer Opportunity in `youtube_agent_auftrag`.
 * Für `top5` wird ein direkter Deep-Link ins Top-5-Studio zurückgegeben.
 */
export async function uebernehmeOpportunityInWochenplan(
  opportunityId: string,
  opts?: {
    wochentag?: AgentWochentag | null
    uhrzeit?: string | null
    privacy?: YoutubePrivacy
    sofortStart?: boolean
  },
): Promise<{ ok: boolean; auftragId?: string | null; deepLink?: string | null; message: string }> {
  const opp = await holeVidiqOpportunity(opportunityId)
  if (!opp) throw new Error('Opportunity nicht gefunden.')

  if (opp.recommendedTemplate === 'top5') {
    const allTickers = [opp.ticker, ...opp.tickersExtra].join(',')
    const deepLink = `/youtube?modus=top5&tickers=${encodeURIComponent(allTickers)}`
    await aktualisiereVidiqOpportunityStatus(opp.id, 'queued', null)
    return {
      ok: true,
      deepLink,
      message: 'Top-5-Set markiert — öffne das Top-5-Studio mit den vorausgewählten Tickern.',
    }
  }

  if (opp.recommendedTemplate === 'new_template') {
    await aktualisiereVidiqOpportunityStatus(opp.id, 'queued', null)
    return {
      ok: true,
      deepLink: '/youtube?modus=vidiq',
      message: 'Blueprint-Idee vorgemerkt.',
    }
  }

  const modell: AgentLongformModell = opp.recommendedTemplate
  const kwNote = opp.targetKeywords.length ? `Ziel-Keywords (vidIQ): ${opp.targetKeywords.slice(0, 6).join(', ')}` : ''
  const hinweise = [opp.angleSummary, kwNote].filter(Boolean).join('\n')

  const [auftrag] = await legeAgentAuftraegeAn([
    {
      typ: modell,
      ticker: opp.ticker,
      firmenname: opp.companyName || opp.ticker,
      tickerB: modell === 'aktienduell' ? opp.tickerB : null,
      thema: opp.topicTitle,
      hinweise,
      wochentag: opts?.sofortStart ? null : (opts?.wochentag ?? null),
      uhrzeit: opts?.sofortStart ? null : (opts?.uhrzeit ?? null),
      privacy: opts?.privacy ?? 'private',
    },
  ])

  await aktualisiereVidiqOpportunityStatus(opp.id, 'queued', auftrag.id)
  return {
    ok: true,
    auftragId: auftrag.id,
    deepLink: '/youtube?modus=wochenplan',
    message: `"${opp.topicTitle}" wurde in den KI-Agent-Wochenplan übernommen.`,
  }
}
