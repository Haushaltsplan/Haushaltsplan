/**
 * vidIQ Slot-Auto-Pitcher & Power-Tools Engine:
 * - `vidiq_best_time_to_post` (optimale Upload-Zeiten pro Wochentag)
 * - `vidiq_reddit_trending_post_search` + `vidiq_x_trending_post_search` (Social Frühwarn-Radar)
 * - `vidiq_title_thumbnail_wins` (2x+ VPH Gewinner aus der Nische)
 * - `vidiq_view_forecast` (Pre-Publish View-Prognose vor Produktion)
 * - `vidiq_youtube_video_idea` + Rising Keywords -> Top 3 fertige Slot-Pitches inkl. 1-Klick-Einplanung
 */
import 'server-only'

import { requireOwnerUserId } from '@/lib/request-owner'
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
import { fuehreOpportunityRadarScanAus } from '@/lib/youtube/vidiq/vidiq-radar-server'
import {
  baueKanalFitProfilAusAnalytics,
  berechneChannelFitDelta,
  berechneSocialBuzzByTicker,
  extrahiereJsonAusMcpContent,
  extrahiereTickerAusText,
  parseVidiqBestTimes,
  parseVidiqKeywords,
  parseVidiqSocialPosts,
  parseVidiqTitleCandidates,
  parseVidiqTitleScore,
  parseVidiqTitleThumbnailWins,
  parseVidiqViewForecast,
} from '@/lib/youtube/vidiq/vidiq-scoring'
import {
  listeVidiqOpportunities,
  rufeVidiqToolMitCacheUndGuard,
} from '@/lib/youtube/vidiq/vidiq-store-server'
import type {
  VidiqBestTimesResult,
  VidiqChannelFitDecision,
  VidiqOpportunity,
  VidiqSlotPitch,
  VidiqSocialBuzzSummary,
  VidiqTitleCandidate,
  VidiqTitleThumbnailWin,
  VidiqViewForecast,
} from '@/lib/youtube/vidiq/vidiq-types'
import { tagsZusammen } from '@/lib/youtube/youtube-tags'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'

function knownTickers(): string[] {
  return alleMarktTicker()
}

function fmtVol(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(Math.round(n))
}

function durationForTemplate(template: string): number {
  if (template === 'quarterly_earnings') return 450
  if (template === 'top5') return 720
  return 840
}

export async function holeUserChannelIdCached(): Promise<string | null> {
  if (!istVidiqKonfiguriert()) return null
  const res = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_user_channels',
    args: {},
    ttlSeconds: 24 * 3600,
    callerContext: 'studio',
    estimatedCredits: 0,
  })
  if (!res.ok || !res.data) return null
  const data = extrahiereJsonAusMcpContent(res.data)
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object'
      ? ((data as Record<string, unknown>).channels ?? (data as Record<string, unknown>).items ?? (data as Record<string, unknown>).data ?? [])
      : []
  const first = Array.isArray(list) ? (list[0] as Record<string, unknown> | undefined) : undefined
  const id =
    (typeof first?.channel_id === 'string' && first.channel_id) ||
    (typeof first?.channelId === 'string' && first.channelId) ||
    (typeof first?.id === 'string' && first.id) ||
    null
  return id
}

export async function holeBesteUploadZeitenMitVidiq(timezoneOffsetMinutes = 60): Promise<VidiqBestTimesResult> {
  const fallback: VidiqBestTimesResult = {
    timezoneOffsetMinutes,
    topSlots: [
      { day: 'Sunday', wochentagDe: 'Sonntag', hour: 17, timeLabel: '17:00', score: null },
      { day: 'Wednesday', wochentagDe: 'Mittwoch', hour: 18, timeLabel: '18:00', score: null },
      { day: 'Friday', wochentagDe: 'Freitag', hour: 16, timeLabel: '16:00', score: null },
    ],
    recommendedByDay: {
      Montag: '18:00',
      Dienstag: '18:00',
      Mittwoch: '18:00',
      Donnerstag: '18:00',
      Freitag: '16:30',
      Samstag: '15:00',
      Sonntag: '17:00',
    },
    summary: 'Standard-Empfehlung für deutsch-/englischsprachige Finanz-Longform-Videos.',
  }
  if (!istVidiqKonfiguriert()) return fallback

  const sign = timezoneOffsetMinutes >= 0 ? '+' : '-'
  const absMin = Math.abs(Math.round(timezoneOffsetMinutes))
  const hh = String(Math.floor(absMin / 60)).padStart(2, '0')
  const mm = String(absMin % 60).padStart(2, '0')
  const offsetStr = `${sign}${hh}:${mm}`

  const res = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_best_time_to_post',
    args: {
      platform: 'youtube',
      timezoneOffset: offsetStr,
    },
    ttlSeconds: 7 * 24 * 3600,
    callerContext: 'studio',
    estimatedCredits: 5,
  })
  if (!res.ok || !res.data) return fallback
  const parsed = parseVidiqBestTimes(res.data, timezoneOffsetMinutes)
  return {
    ...parsed,
    recommendedByDay: {
      ...fallback.recommendedByDay,
      ...parsed.recommendedByDay,
    },
  }
}

export async function scanneSocialTrendsMitVidiq(opts?: {
  query?: string
  knownTickers?: string[]
  skipCache?: boolean
}): Promise<{ buzz: VidiqSocialBuzzSummary; warnings: string[] }> {
  const warnings: string[] = []
  const tickers = opts?.knownTickers?.length ? opts.knownTickers : knownTickers()
  if (!istVidiqKonfiguriert()) {
    return { buzz: { posts: [], tickerCounts: {} }, warnings: ['VIDIQ_API_KEY nicht konfiguriert.'] }
  }

  const q = opts?.query?.trim() || 'stock valuation moat earnings'
  const [redditRes, xRes] = await Promise.all([
    rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_reddit_trending_post_search',
      args: {
        query: q,
        subreddits: ['stocks', 'investing', 'ValueInvesting', 'SecurityAnalysis', 'wallstreetbets'],
        sort: 'top',
        limit: 15,
      },
      ttlSeconds: 12 * 3600,
      callerContext: 'studio',
      estimatedCredits: 5,
      skipCache: opts?.skipCache,
    }),
    rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_x_trending_post_search',
      args: {
        query: q,
        limit: 15,
      },
      ttlSeconds: 12 * 3600,
      callerContext: 'studio',
      estimatedCredits: 5,
      skipCache: opts?.skipCache,
    }),
  ])

  const posts = [
    ...(redditRes.ok && redditRes.data ? parseVidiqSocialPosts(redditRes.data, 'reddit', tickers) : []),
    ...(xRes.ok && xRes.data ? parseVidiqSocialPosts(xRes.data, 'x', tickers) : []),
  ]
  if (!redditRes.ok && redditRes.reason) warnings.push(`Reddit-Trends: ${redditRes.reason}`)
  if (!xRes.ok && xRes.reason) warnings.push(`X-Trends: ${xRes.reason}`)

  return { buzz: berechneSocialBuzzByTicker(posts), warnings }
}

export async function holeTitleThumbnailWinsMitVidiq(
  summary = 'stock market investing fundamental analysis',
  skipCache = false,
): Promise<{ wins: VidiqTitleThumbnailWin[]; warnings: string[] }> {
  if (!istVidiqKonfiguriert()) {
    return { wins: [], warnings: ['VIDIQ_API_KEY nicht konfiguriert.'] }
  }
  const res = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_title_thumbnail_wins',
    args: {
      summary,
      sort: 'views_ratio',
      language: 'en',
      publishedWithin: '3_months',
      changedWithin: '3_months',
      limit: 12,
    },
    ttlSeconds: 24 * 3600,
    callerContext: 'studio',
    estimatedCredits: 5,
    skipCache,
  })
  if (!res.ok || !res.data) {
    return { wins: [], warnings: res.reason ? [`Title/Thumbnail Wins: ${res.reason}`] : [] }
  }
  return { wins: parseVidiqTitleThumbnailWins(res.data), warnings: [] }
}

export async function prognostiziereViewsMitVidiq(input: {
  title: string
  contextType: string
  caption?: string
  thumbnailUrl?: string | null
}): Promise<VidiqViewForecast | null> {
  if (!istVidiqKonfiguriert() || !input.title.trim()) return null
  const args: Record<string, unknown> = {
    platform: 'youtube',
    videoFormat: 'long',
    title: input.title.trim().slice(0, 100),
    caption: input.caption?.trim().slice(0, 500) || undefined,
    durationSeconds: durationForTemplate(input.contextType),
  }
  if (input.thumbnailUrl?.trim()) args.thumbnailUrl = input.thumbnailUrl.trim()

  const res = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_view_forecast',
    args,
    ttlSeconds: 24 * 3600,
    callerContext: 'studio',
    estimatedCredits: 5,
  })
  if (!res.ok || !res.data) return null
  return parseVidiqViewForecast(res.data)
}

export async function generiereSlotPitchesMitVidiq(input: {
  targetFormat: 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings' | 'top5' | 'auto'
  wochentag: AgentWochentag
  uhrzeit?: string | null
  wunschFokus?: string
  includeSocialBuzz?: boolean
  includeViewForecast?: boolean
  forceFreshScan?: boolean
}): Promise<{
  bestTimes: VidiqBestTimesResult
  socialBuzz: VidiqSocialBuzzSummary
  pitches: VidiqSlotPitch[]
  channelFitSummary: { qualifiedVideos: number; totalVideos: number }
  warnings: string[]
}> {
  const warnings: string[] = []
  const wunsch = (input.wunschFokus ?? '').trim()
  const wunschLower = wunsch.toLowerCase()
  const includeSocial = input.includeSocialBuzz !== false
  const includeForecast = input.includeViewForecast !== false

  const [bestTimes, existingOpps, socialRes, channelId, analyticsItems] = await Promise.all([
    holeBesteUploadZeitenMitVidiq(60),
    listeVidiqOpportunities('open').catch(() => [] as VidiqOpportunity[]),
    includeSocial
      ? scanneSocialTrendsMitVidiq({ query: wunsch || 'stock valuation moat earnings' })
      : Promise.resolve({ buzz: { posts: [], tickerCounts: {} } as VidiqSocialBuzzSummary, warnings: [] as string[] }),
    holeUserChannelIdCached().catch(() => null),
    ladeVideosMitLetztemSnapshot(requireOwnerUserId(), leseAnalyticsConfig())
      .then((r) => r.items)
      .catch(() => []),
  ])
  const allKnownTickers = knownTickers()
  const channelFitProfile = baueKanalFitProfilAusAnalytics(analyticsItems, allKnownTickers)

  warnings.push(...socialRes.warnings)
  const socialBuzz = socialRes.buzz

  let opportunities = existingOpps
  const allLegacyOpps =
    opportunities.length > 0 &&
    opportunities.every((o) => !Array.isArray(o.fundamentalContext?.discoverySources))
  const newestScannedMs = opportunities.reduce((max, o) => {
    const ts = Date.parse(o.scannedAt)
    return Number.isFinite(ts) && ts > max ? ts : max
  }, 0)
  const isStale = opportunities.length > 0 && (newestScannedMs === 0 || Date.now() - newestScannedMs > 24 * 3600 * 1000)
  const needsRadarScan = Boolean(input.forceFreshScan) || opportunities.length === 0 || allLegacyOpps || isStale

  if (needsRadarScan) {
    const radar = await fuehreOpportunityRadarScanAus({ maxKeywordChecks: 8 })
    opportunities = radar.opportunities.filter((o) => o.status === 'open')
    warnings.push(...radar.warnings)
  }

  // Rising keywords & vidIQ Video-Idea als zusätzliches Signal (Fail-Open, 12h Cache)
  const risingTerms: string[] = []
  const risingMatchedTickers = new Set<string>()
  if (istVidiqKonfiguriert()) {
    const risingRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_keyword_research',
      args: {
        mode: 'rising',
        period: 'week',
        sort: 'growth',
        niche: wunsch || 'investing stocks',
        language: 'en',
        limit: 10,
      },
      ttlSeconds: 12 * 3600,
      callerContext: 'studio',
      estimatedCredits: 5,
    })
    if (risingRes.ok && risingRes.data) {
      const parsedRising = parseVidiqKeywords(risingRes.data)
      for (const kw of parsedRising) {
        risingTerms.push(kw.keyword.toLowerCase())
        for (const tk of extrahiereTickerAusText(kw.keyword, allKnownTickers)) {
          risingMatchedTickers.add(tk.toUpperCase())
        }
      }
      const txt = JSON.stringify(extrahiereJsonAusMcpContent(risingRes.data)).toLowerCase()
      risingTerms.push(txt)
    }

    if (channelId) {
      await rufeVidiqToolMitCacheUndGuard({
        toolName: 'vidiq_youtube_video_idea',
        args: {
          channelId,
          videoFormat: 'long',
          topic: wunsch || 'trending stock analysis',
        },
        ttlSeconds: 12 * 3600,
        callerContext: 'studio',
        estimatedCredits: 5,
      }).catch(() => undefined)
    }
  }

  // Filter & Re-Rank auf gewünschtes Format + Fokus + Social Buzz
  type Candidate = {
    template: 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings' | 'top5'
    ticker: string
    tickerB: string | null
    tickersExtra: string[]
    companyName: string
    baseTitle: string
    angleSummary: string
    targetKeywords: string[]
    viralScore: number
    rankBoost: number
    whyNow: string[]
    socialMentions: number
    socialExamples: string[]
    estimatedRpmUsd: number | null
    channelFit: VidiqChannelFitDecision
  }

  const candidates: Candidate[] = []
  const seenKeys = new Set<string>()

  for (const opp of opportunities) {
    if (opp.recommendedTemplate === 'new_template') continue
    if (input.targetFormat !== 'auto' && opp.recommendedTemplate !== input.targetFormat) continue

    const baseTicker = opp.ticker.split('.')[0].toUpperCase()
    const buzz = socialBuzz.tickerCounts[baseTicker]
    const fit = berechneChannelFitDelta(channelFitProfile, {
      template: opp.recommendedTemplate,
      ticker: opp.ticker,
      tickerB: opp.tickerB,
    })
    const matchesWunsch =
      Boolean(wunschLower) &&
      (opp.ticker.toLowerCase().includes(wunschLower) ||
        opp.companyName.toLowerCase().includes(wunschLower) ||
        opp.topicTitle.toLowerCase().includes(wunschLower) ||
        opp.angleSummary.toLowerCase().includes(wunschLower) ||
        opp.targetKeywords.some((k) => k.toLowerCase().includes(wunschLower)))
    const matchesRising = risingMatchedTickers.has(baseTicker) || risingTerms.some((t) => t.includes(baseTicker.toLowerCase()))

    let boost = fit.totalDelta
    const whyNow: string[] = []
    if (matchesWunsch) {
      boost += 30
      whyNow.push(`Passt direkt zu deinem Fokus „${wunsch}“.`)
    }
    if (buzz && buzz.mentions > 0) {
      boost += Math.min(25, buzz.mentions * 10)
      whyNow.push(`${buzz.mentions}× Trending auf Reddit/X (${buzz.sampleTitle.slice(0, 75)}).`)
    }
    if (matchesRising) {
      boost += 12
      whyNow.push('In den wöchentlich steigenden vidIQ-Suchbegriffen erkannt.')
    }
    if (opp.searchVolume && opp.searchVolume >= 5000) {
      whyNow.push(`Hohes Suchvolumen (~${fmtVol(opp.searchVolume)}/Monat).`)
    }
    if (opp.competitionScore !== null && opp.competitionScore <= 40) {
      whyNow.push(`Niedriger Wettbewerb (${Math.round(opp.competitionScore)}/100).`)
    }
    const trendDir = String(opp.fundamentalContext?.trendDirection ?? '')
    if (trendDir === 'breakout' || trendDir === 'rising') {
      whyNow.push(`vidIQ-Suchtrend: ${trendDir.toUpperCase()}.`)
    }
    const maxMult = Number(opp.fundamentalContext?.maxOutlierMultiplier ?? NaN)
    if (Number.isFinite(maxMult) && maxMult >= 2) {
      whyNow.push(`Aktive YouTube-Outliers bis ${maxMult.toFixed(1)}×.`)
    }
    if (fit.reason) {
      whyNow.push(fit.reason)
    }
    if (whyNow.length === 0) {
      whyNow.push(opp.angleSummary || 'Starke Live-vidIQ-Nachfrage und attraktives Chance/Wettbewerb-Verhältnis.')
    }

    const key = `${opp.recommendedTemplate}:${opp.ticker}:${opp.tickerB ?? ''}`
    if (seenKeys.has(key)) continue
    seenKeys.add(key)

    candidates.push({
      template: opp.recommendedTemplate,
      ticker: opp.ticker,
      tickerB: opp.tickerB,
      tickersExtra: opp.tickersExtra,
      companyName: opp.companyName,
      baseTitle: opp.topicTitle,
      angleSummary: opp.angleSummary,
      targetKeywords: opp.targetKeywords,
      viralScore: opp.viralScore,
      rankBoost: boost,
      whyNow,
      socialMentions: buzz?.mentions ?? 0,
      socialExamples: buzz ? [buzz.sampleTitle] : [],
      estimatedRpmUsd: opp.estimatedRpmUsd,
      channelFit: fit,
    })
  }

  // Marktgetriebener Fallback ergänzen, wenn für das gewählte Format < 3 Opportunities existieren
  if (candidates.length < 3) {
    const desiredTemplate: Candidate['template'] = input.targetFormat === 'auto' ? 'aktienanalyse' : input.targetFormat

    // Pool aus heißen Markt-Tickern: 1) offene Opportunities, 2) Social-Buzz, 3) Rising Keywords, 4) breiter Markt-Pool
    const rankedSocialTickers = Object.entries(socialBuzz.tickerCounts)
      .sort((a, b) => b[1].mentions * 1000 + b[1].engagement - (a[1].mentions * 1000 + a[1].engagement))
      .map(([t]) => t.toUpperCase())
    const hotTickerPool = [
      ...new Set([
        ...[...opportunities].sort((a, b) => b.viralScore - a.viralScore).map((o) => o.ticker.split('.')[0].toUpperCase()),
        ...rankedSocialTickers,
        ...risingMatchedTickers,
        ...DEFAULT_HIGH_INTEREST_FALLBACK_TICKERS,
      ]),
    ].filter(Boolean)

    if (desiredTemplate === 'top5' && hotTickerPool.length >= 5) {
      const top5Tickers = hotTickerPool.slice(0, 5)
      const top5Fit = berechneChannelFitDelta(channelFitProfile, { template: 'top5', ticker: top5Tickers[0] })
      candidates.push({
        template: 'top5',
        ticker: top5Tickers[0],
        tickerB: null,
        tickersExtra: top5Tickers.slice(1),
        companyName: top5Tickers.join(', '),
        baseTitle: `5 Trending Stocks to Watch Right Now (${top5Tickers.slice(0, 3).join(', ')} & More)`,
        angleSummary: 'Zusammengestellt aus den stärksten aktuellen vidIQ-Markt-, Rising- und Social-Signalen.',
        targetKeywords: ['5 stocks to buy now', 'trending stocks', ...top5Tickers.map((t) => `${t} stock`)],
        viralScore: 76,
        rankBoost: 10 + top5Fit.totalDelta,
        whyNow: ['Gebündelt aus den heißesten Live-Markt-Tickern (vidIQ, Rising Keywords & Reddit/X).', top5Fit.reason],
        socialMentions: top5Tickers.reduce((s, t) => s + (socialBuzz.tickerCounts[t]?.mentions ?? 0), 0),
        socialExamples: [],
        estimatedRpmUsd: 16,
        channelFit: top5Fit,
      })
    } else {
      for (const baseTicker of hotTickerPool) {
        const meta = findeMarktAktie(baseTicker)
        const ticker = meta?.ticker ?? baseTicker
        const name = meta?.name ?? baseTicker
        let rivalTicker: string | null = null
        if (desiredTemplate === 'aktienduell') {
          const matchedPair = MARKET_RIVAL_PAIRS.find(([a, b]) => a === baseTicker || b === baseTicker)
          if (matchedPair) {
            rivalTicker = matchedPair[0] === baseTicker ? matchedPair[1] : matchedPair[0]
          } else {
            const sameSector = hotTickerPool.find((other) => other !== baseTicker && meta?.sector && findeMarktAktie(other)?.sector === meta.sector)
            rivalTicker = sameSector ?? hotTickerPool.find((other) => other !== baseTicker) ?? null
          }
        }
        const key = `${desiredTemplate}:${ticker}:${rivalTicker ?? ''}`
        if (seenKeys.has(key)) continue
        seenKeys.add(key)
        const buzz = socialBuzz.tickerCounts[baseTicker]
        const fit = berechneChannelFitDelta(channelFitProfile, { template: desiredTemplate, ticker, tickerB: rivalTicker })
        const rivalName = rivalTicker ? findeMarktAktie(rivalTicker)?.name ?? rivalTicker : ''
        const baseTitle =
          desiredTemplate === 'quarterly_earnings'
            ? `${name} (${ticker}) Earnings Breakdown: Beat, Miss & What Comes Next`
            : desiredTemplate === 'aktienduell' && rivalTicker
              ? `${baseTicker} vs. ${rivalTicker}: Which Trending Stock Is the Better Buy Right Now?`
              : `${name} (${ticker}) Stock Analysis — Moat, Valuation & Growth Outlook`
        const fromSocial = Boolean(buzz && buzz.mentions > 0)
        const fromRising = risingMatchedTickers.has(baseTicker)
        candidates.push({
          template: desiredTemplate,
          ticker,
          tickerB: rivalTicker,
          tickersExtra: [],
          companyName: desiredTemplate === 'aktienduell' && rivalName ? `${name} vs. ${rivalName}` : name,
          baseTitle,
          angleSummary: fromSocial
            ? `Hohe Social-Aktivität auf Reddit/X (${buzz!.mentions}× erwähnt) rund um ${name}.`
            : fromRising
              ? `In den wöchentlich steigenden vidIQ-Suchbegriffen erkannt.`
              : `Hochvolumiger Markt-Kandidat aus dem globalen Stock-Universum (${meta?.sector ?? 'Market'}).`,
          targetKeywords:
            desiredTemplate === 'aktienduell' && rivalTicker
              ? [`${baseTicker} vs ${rivalTicker}`, `${baseTicker} stock`, `${rivalTicker} stock`, 'best stock to buy']
              : [`${baseTicker} stock`, `${name} stock analysis`, 'stocks to buy now'],
          viralScore: fromSocial ? 74 : fromRising ? 72 : 62,
          rankBoost: (buzz ? buzz.mentions * 8 : 0) + (fromRising ? 10 : 0) + fit.totalDelta,
          whyNow: [
            ...(fromSocial ? [`${buzz!.mentions}× Trending auf Reddit/X (${buzz!.sampleTitle.slice(0, 65)}).`] : []),
            ...(fromRising ? ['In den wöchentlich steigenden vidIQ-Suchbegriffen erkannt.'] : []),
            ...(!fromSocial && !fromRising ? [`Starkes Basis-Suchinteresse im Sektor ${meta?.sector ?? 'Aktienmarkt'}.`] : []),
            fit.reason,
          ],
          socialMentions: buzz?.mentions ?? 0,
          socialExamples: buzz ? [buzz.sampleTitle] : [],
          estimatedRpmUsd: 15,
          channelFit: fit,
        })
        if (candidates.length >= 3) break
      }
    }
  }

  candidates.sort((a, b) => b.viralScore + b.rankBoost - (a.viralScore + a.rankBoost))
  const top3 = candidates.slice(0, 3)
  const recommendedTime = input.uhrzeit?.trim() || bestTimes.recommendedByDay[input.wochentag] || '18:00'

  const pitches: VidiqSlotPitch[] = []
  for (let i = 0; i < top3.length; i++) {
    const c = top3[i]
    let titleCandidates: VidiqTitleCandidate[] = [{ title: c.baseTitle.slice(0, 100), score: null, source: 'base' }]
    let recommendedTitle = c.baseTitle.slice(0, 100)
    let titleScore: number | null = null

    if (istVidiqKonfiguriert()) {
      const genRes = await rufeVidiqToolMitCacheUndGuard({
        toolName: 'vidiq_generate_titles',
        args: {
          title: c.baseTitle,
          description: c.angleSummary,
          numTitles: 4,
          type: 'long',
          language: 'en',
          regionCode: 'US',
        },
        ttlSeconds: 24 * 3600,
        callerContext: 'studio',
        estimatedCredits: 5,
      })
      if (genRes.ok && genRes.data) {
        titleCandidates.push(...parseVidiqTitleCandidates(genRes.data))
      }

      // Base + Top-2 Varianten scoren (credit-schonend)
      const toScore = titleCandidates.slice(0, 3)
      const scored: VidiqTitleCandidate[] = []
      for (const tc of toScore) {
        if (tc.score !== null) {
          scored.push(tc)
          continue
        }
        const scRes = await rufeVidiqToolMitCacheUndGuard({
          toolName: 'vidiq_score_title',
          args: { title: tc.title, type: 'long' },
          ttlSeconds: 48 * 3600,
          callerContext: 'studio',
          estimatedCredits: 5,
        })
        if (scRes.ok && scRes.data) {
          const parsed = parseVidiqTitleScore(scRes.data)
          scored.push({ ...tc, score: parsed.score, verdict: parsed.verdict, reasons: parsed.reasons })
        } else {
          scored.push(tc)
        }
      }
      scored.sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
      titleCandidates = scored
      recommendedTitle = (scored[0]?.title ?? c.baseTitle).slice(0, 100)
      titleScore = scored[0]?.score ?? null
    }

    const viewForecast = includeForecast
      ? await prognostiziereViewsMitVidiq({
          title: recommendedTitle,
          contextType: c.template,
          caption: c.angleSummary,
        })
      : null

    const optimizedTags = tagsZusammen(
      c.targetKeywords,
      [c.ticker, c.tickerB ?? '', 'stock analysis', 'quality investing'].filter(Boolean),
    )

    pitches.push({
      pitchId: `pitch-${c.template}-${c.ticker}-${i}`,
      template: c.template,
      ticker: c.ticker,
      tickerB: c.tickerB,
      tickersExtra: c.tickersExtra,
      companyName: c.companyName,
      recommendedTitle,
      titleScore,
      alternativeTitles: titleCandidates.slice(0, 4),
      viralScore: c.viralScore,
      targetKeywords: c.targetKeywords,
      optimizedTags,
      angleSummary: c.angleSummary,
      whyNow: c.whyNow,
      wochentag: input.wochentag,
      recommendedTime,
      viewForecast,
      socialMentions: c.socialMentions,
      socialExamples: c.socialExamples,
      estimatedRpmUsd: c.estimatedRpmUsd,
      channelFit: c.channelFit,
    })
  }

  return {
    bestTimes,
    socialBuzz,
    pitches,
    channelFitSummary: {
      qualifiedVideos: channelFitProfile.qualifiedVideos,
      totalVideos: channelFitProfile.totalVideos,
    },
    warnings,
  }
}

export async function planeSlotPitchEin(
  pitch: VidiqSlotPitch,
  opts?: { privacy?: YoutubePrivacy; sofortStart?: boolean },
): Promise<{ ok: boolean; auftragId?: string | null; deepLink?: string | null; message: string }> {
  if (pitch.template === 'top5') {
    const allTickers = [pitch.ticker, ...pitch.tickersExtra].join(',')
    return {
      ok: true,
      deepLink: `/youtube?modus=top5&tickers=${encodeURIComponent(allTickers)}`,
      message: 'Top-5-Pitch geöffnet — Ticker sind vorausgewählt.',
    }
  }

  const modell: AgentLongformModell = pitch.template
  const lines = [
    pitch.angleSummary,
    pitch.targetKeywords.length ? `Ziel-Keywords (vidIQ): ${pitch.targetKeywords.slice(0, 8).join(', ')}` : '',
    pitch.socialExamples.length ? `Social-Buzz (Reddit/X): ${pitch.socialExamples[0]}` : '',
    pitch.viewForecast?.recommendations?.length
      ? `View-Forecast Tipps: ${pitch.viewForecast.recommendations.slice(0, 2).join(' | ')}`
      : '',
  ].filter(Boolean)

  const [auftrag] = await legeAgentAuftraegeAn([
    {
      typ: modell,
      ticker: pitch.ticker,
      firmenname: pitch.companyName || pitch.ticker,
      tickerB: modell === 'aktienduell' ? pitch.tickerB : null,
      thema: pitch.recommendedTitle,
      hinweise: lines.join('\n'),
      wochentag: opts?.sofortStart ? null : pitch.wochentag,
      uhrzeit: opts?.sofortStart ? null : pitch.recommendedTime,
      privacy: opts?.privacy ?? 'private',
    },
  ])

  return {
    ok: true,
    auftragId: auftrag.id,
    deepLink: '/youtube?modus=wochenplan',
    message: `"${pitch.recommendedTitle}" wurde für ${pitch.wochentag} ${pitch.recommendedTime} eingeplant.`,
  }
}
