/**
 * Packaging & CTR Booster (vidIQ Keywords, Titel-Schmiede + Scoring, Tag-Optimierung,
 * Thumbnail-Benchmarks/-Scoring & Kommentar-Pain-Points).
 * 100 % Fail-Open: Wenn vidIQ fehlt oder blockiert ist, werden die bestehenden Defaults zurückgegeben.
 */
import 'server-only'

import { pruefeBrowseTitelQualitaet } from '@/lib/youtube/longform/longform-youtube-meta'
import { findeMarktAktie } from '@/lib/youtube/vidiq/vidiq-market-universe'
import { istVidiqKonfiguriert } from '@/lib/youtube/vidiq/vidiq-mcp-client'
import {
  baueOptimierteVidiqSeoTags,
  extrahiereJsonAusMcpContent,
  parseVidiqCommentInsights,
  parseVidiqGeneratedThumbnail,
  parseVidiqKeywords,
  parseVidiqSearchSuggestions,
  parseVidiqThumbnails,
  parseVidiqThumbnailScore,
  parseVidiqTitleCandidates,
  parseVidiqTitleScore,
  parseVidiqViewForecast,
} from '@/lib/youtube/vidiq/vidiq-scoring'
import {
  rufeVidiqToolMitCacheUndGuard,
  speichereVidiqPackagingRun,
} from '@/lib/youtube/vidiq/vidiq-store-server'
import type {
  VidiqCallerContext,
  VidiqKeywordMetric,
  VidiqPackagingResult,
  VidiqThumbnailBenchmark,
  VidiqThumbnailScore,
  VidiqTitleCandidate,
  VidiqViewForecast,
} from '@/lib/youtube/vidiq/vidiq-types'

export interface VidiqPackagingInput {
  contextType: 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings' | 'top5' | 'manual'
  ticker: string
  tickerB?: string | null
  companyName?: string
  baseTitle: string
  baseDescription?: string
  baseTags?: string[]
  draftThumbnailUrl?: string | null
  topicHint?: string
  callerContext?: VidiqCallerContext
  generateThumbnailConcept?: boolean
  fetchCommentInsights?: boolean
  agentAuftragId?: string | null
  youtubeVideoId?: string | null
}

function cleanCompanyName(raw: string | undefined, fallback: string): string {
  const s = (raw ?? '').replace(/\b(Inc\.?|Corp\.?|Corporation|Ltd\.?|PLC|S\.A\.?|N\.V\.?|AG|SE)\b/gi, '').trim()
  return s || fallback
}

function buildSeoLead(opts: {
  company: string
  ticker: string
  tickerB?: string | null
  contextType: string
  primaryKeyword: string
  secondaryKeywords: string[]
}): string {
  const kw2 = opts.secondaryKeywords[0] ?? 'intrinsic value'
  const kw3 = opts.secondaryKeywords[1] ?? 'economic moat'
  if (opts.contextType === 'aktienduell' && opts.tickerB) {
    return `${opts.ticker} vs. ${opts.tickerB} — in this ${opts.primaryKeyword} showdown we compare 10-year returns, ${kw3}, ROIC vs. WACC, and ${kw2} to find the better long-term buy.`
  }
  if (opts.contextType === 'quarterly_earnings') {
    return `${opts.company} (${opts.ticker}) earnings breakdown: ${opts.primaryKeyword}, guidance vs. expectations, margin trends, and what it means for ${kw2}.`
  }
  if (opts.contextType === 'top5') {
    return `${opts.primaryKeyword}: 5 wide-moat compounders trading in the buy zone right now — ranked by ${kw3}, balance sheet strength, and ${kw2}.`
  }
  return `${opts.company} (${opts.ticker}) deep dive: ${opts.primaryKeyword}, ${kw3}, 10-year financial track record, valuation corridor, and fair buy zone (${kw2}).`
}

/**
 * Vollständiger Packaging- & CTR-Optimierungslauf (Fail-Open).
 */
export async function optimierePackagingMitVidiq(input: VidiqPackagingInput): Promise<VidiqPackagingResult> {
  const ticker = input.ticker.trim().toUpperCase()
  const tickerB = input.tickerB ? input.tickerB.trim().toUpperCase() : null
  const company = cleanCompanyName(input.companyName, ticker)
  const companyB = tickerB ? (findeMarktAktie(tickerB)?.name ?? tickerB) : null
  const callerContext: VidiqCallerContext = input.callerContext ?? 'packaging'
  const baseTags = input.baseTags ?? []

  const primaryQuery =
    input.contextType === 'aktienduell' && tickerB
      ? `${ticker} vs ${tickerB} stock`
      : input.contextType === 'quarterly_earnings'
        ? `${company} earnings`
        : input.contextType === 'top5'
          ? 'best wide moat stocks to buy now'
          : `${company} stock`

  const fallbackResult = (reason: string): VidiqPackagingResult => ({
    runId: null,
    usedVidiq: false,
    fallbackReason: reason,
    contextType: input.contextType,
    ticker,
    tickerB,
    primaryKeyword: primaryQuery,
    keywords: [],
    baseTitle: input.baseTitle,
    baseTitleScore: null,
    titleCandidates: [{ title: input.baseTitle, score: null, source: 'base' }],
    selectedTitle: input.baseTitle,
    selectedTitleScore: null,
    optimizedTags: baueOptimierteVidiqSeoTags({
      ticker,
      tickerB,
      companyName: company,
      companyNameB: companyB,
      contextType: input.contextType,
      primaryKeyword: primaryQuery,
      keywords: [],
      baseTags,
    }),
    seoDescriptionLead: buildSeoLead({
      company,
      ticker,
      tickerB,
      contextType: input.contextType,
      primaryKeyword: primaryQuery,
      secondaryKeywords: [],
    }),
    thumbnailBenchmarks: [],
    thumbnailScore: null,
    generatedThumbnailUrl: null,
    commentPainPoints: [],
    creditsEstimated: 0,
  })

  if (!istVidiqKonfiguriert()) {
    return fallbackResult('VIDIQ_API_KEY nicht konfiguriert.')
  }

  let creditsEstimated = 0
  let usedVidiq = false
  let keywords: VidiqKeywordMetric[] = []
  let titleCandidates: VidiqTitleCandidate[] = []
  let baseTitleScore: number | null = null
  let thumbnailBenchmarks: VidiqThumbnailBenchmark[] = []
  let thumbnailScore: VidiqThumbnailScore | null = null
  let generatedThumbnailUrl: string | null = null
  let commentPainPoints: string[] = []

  // 1) Keyword-Research (48h Cache, exaktes Live-Schema)
  const kwRes = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_keyword_research',
    args: {
      mode: 'research',
      keyword: primaryQuery,
      includeRelated: true,
      language: 'en',
      country: 'US',
      limit: 15,
    },
    ttlSeconds: 48 * 3600,
    callerContext,
    estimatedCredits: 5,
  })
  if (kwRes.ok && kwRes.data) {
    usedVidiq = true
    creditsEstimated += kwRes.estimatedCredits
    keywords = parseVidiqKeywords(kwRes.data, primaryQuery)
  } else if (kwRes.blockedByGuard) {
    return fallbackResult(kwRes.reason ?? 'Credit-Guard hat Packaging pausiert.')
  }

  // 2) Titel-Ideen generieren (exaktes Live-Schema)
  const genTitleRes = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_generate_titles',
    args: {
      title: input.baseTitle,
      description: input.baseDescription?.slice(0, 600) || input.topicHint || primaryQuery,
      numTitles: 5,
      type: 'long',
      language: 'en',
      regionCode: 'US',
    },
    ttlSeconds: 24 * 3600,
    callerContext,
    estimatedCredits: 5,
  })
  if (genTitleRes.ok && genTitleRes.data) {
    usedVidiq = true
    creditsEstimated += genTitleRes.estimatedCredits
    titleCandidates.push(...parseVidiqTitleCandidates(genTitleRes.data))
  }

  // 3) Base-Title & Top-4 Varianten deterministisch gegenscoren (required: title, type!)
  const uniqueToScore: VidiqTitleCandidate[] = [
    { title: input.baseTitle.slice(0, 100), score: null, source: 'base' },
    ...titleCandidates.filter((c) => c.title.toLowerCase() !== input.baseTitle.toLowerCase()).slice(0, 4),
  ]

  const scoredCandidates: VidiqTitleCandidate[] = []
  for (const cand of uniqueToScore) {
    if (cand.score !== null) {
      scoredCandidates.push(cand)
      if (cand.source === 'base') baseTitleScore = cand.score
      continue
    }
    const scRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_score_title',
      args: { title: cand.title, type: 'long' },
      ttlSeconds: 48 * 3600,
      callerContext,
      estimatedCredits: 5,
    })
    if (scRes.ok && scRes.data) {
      usedVidiq = true
      creditsEstimated += scRes.estimatedCredits
      const parsed = parseVidiqTitleScore(scRes.data)
      if (cand.source === 'base') baseTitleScore = parsed.score
      scoredCandidates.push({
        ...cand,
        score: parsed.score,
        verdict: parsed.verdict,
        reasons: parsed.reasons,
      })
    } else {
      scoredCandidates.push(cand)
      if (scRes.blockedByGuard) break
    }
  }

  // Browse-Disziplin-Filter für Deep Dive & Duel: "Stock Analysis", Ticker-Klammern & >72 Zeichen hart abstrafen
  const enforceBrowseDiscipline =
    input.contextType === 'aktienanalyse' || input.contextType === 'aktienduell'
  if (enforceBrowseDiscipline) {
    for (let i = 0; i < scoredCandidates.length; i++) {
      const c = scoredCandidates[i]!
      const check = pruefeBrowseTitelQualitaet(c.title)
      if (!check.ok) {
        scoredCandidates[i] = {
          ...c,
          score: c.score != null ? Math.max(0, c.score - 40) : null,
          reasons: [...(c.reasons ?? []), ...check.gruende],
        }
      }
    }
  }

  // Sortiere nach Score (höchster zuerst; fehlende Scores nach hinten)
  scoredCandidates.sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
  const best = scoredCandidates[0] ?? { title: input.baseTitle, score: null, source: 'base' as const }
  const baseCheck = enforceBrowseDiscipline ? pruefeBrowseTitelQualitaet(input.baseTitle) : { ok: true, gruende: [] }
  const bestCheck = enforceBrowseDiscipline ? pruefeBrowseTitelQualitaet(best.title) : { ok: true, gruende: [] }
  const shouldUseBest =
    best.source !== 'base' &&
    (bestCheck.ok || !baseCheck.ok) &&
    best.score !== null &&
    (baseTitleScore === null || !baseCheck.ok || best.score >= baseTitleScore)
  const selectedTitle = (shouldUseBest ? best.title : input.baseTitle).slice(0, 100)
  const selectedTitleScore = shouldUseBest ? best.score : baseTitleScore

  // 4) Thumbnail-Benchmarks (nur außerhalb extrem knapper Agent-Budgets)
  if (callerContext !== 'agent') {
    const thumbRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_similar_thumbnails',
      args: { query: primaryQuery, title: selectedTitle, limit: 8 },
      ttlSeconds: 48 * 3600,
      callerContext,
      estimatedCredits: 5,
    })
    if (thumbRes.ok && thumbRes.data) {
      usedVidiq = true
      creditsEstimated += thumbRes.estimatedCredits
      thumbnailBenchmarks = parseVidiqThumbnails(thumbRes.data)
    }
  }

  // 5) Optional: Draft-Thumbnail bewerten
  if (input.draftThumbnailUrl?.trim()) {
    const tsRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_score_thumbnail',
      args: {
        thumbnail_url: input.draftThumbnailUrl.trim(),
        title: selectedTitle,
      },
      ttlSeconds: 24 * 3600,
      callerContext,
      estimatedCredits: 5,
    })
    if (tsRes.ok && tsRes.data) {
      usedVidiq = true
      creditsEstimated += tsRes.estimatedCredits
      thumbnailScore = parseVidiqThumbnailScore(tsRes.data)
    }
  }

  // 6) Optional (nur explizit per Opt-in wegen Credit-Kosten): KI-Thumbnail generieren
  if (input.generateThumbnailConcept) {
    const genThumbRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_generate_thumbnail',
      args: {
        title: selectedTitle,
        description: input.baseDescription?.slice(0, 1200) || undefined,
        userQuery:
          input.contextType === 'aktienduell' && tickerB
            ? `High-contrast YouTube finance thumbnail split-screen showdown: ${ticker} vs ${tickerB}, editorial cinematic dark lighting, bold brand contrast, maximum 2 to 3 bold ultra-legible words, no clutter, mobile CTR focus`
            : `High-contrast YouTube finance thumbnail for ${company} (${ticker}) matching title "${selectedTitle}", cinematic editorial dark background, dramatic stock chart depth, crisp corporate focal subject, maximum 2 to 3 bold ultra-legible words, no clutter`,
        purpose: 'thumbnail',
        orientation: 'landscape',
      },
      ttlSeconds: 7 * 24 * 3600,
      callerContext,
      estimatedCredits: 22,
      pollAsync: true,
      timeoutMs: 90_000,
    })
    if (genThumbRes.ok && genThumbRes.data) {
      usedVidiq = true
      creditsEstimated += genThumbRes.estimatedCredits
      generatedThumbnailUrl = parseVidiqGeneratedThumbnail(genThumbRes.data)?.imageUrl ?? null
    }
  }

  // 7) Live YouTube-Autocomplete für Long-Tail SEO-Tags (48h Cache, Fail-Open)
  let autocompleteSuggestions: string[] = []
  const suggestRes = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_channel_analytics_extended',
    args: {
      report: 'search_suggestions',
      query: primaryQuery,
      language: 'en',
      country: 'US',
    },
    ttlSeconds: 48 * 3600,
    callerContext,
    estimatedCredits: 5,
  })
  if (suggestRes.ok && suggestRes.data) {
    usedVidiq = true
    creditsEstimated += suggestRes.estimatedCredits
    autocompleteSuggestions = parseVidiqSearchSuggestions(suggestRes.data)
  }

  // 8) Optional: Zuschauerfragen aus Konkurrenz-Kommentaren
  if (input.fetchCommentInsights) {
    commentPainPoints = await holeVidiqZuschauerFragenFuerTicker(ticker, company, callerContext)
  }

  const optimizedTags = baueOptimierteVidiqSeoTags({
    ticker,
    tickerB,
    companyName: company,
    companyNameB: companyB,
    contextType: input.contextType,
    primaryKeyword: keywords[0]?.keyword ?? primaryQuery,
    keywords,
    autocompleteSuggestions,
    baseTags,
  })
  const secondaryKws = keywords
    .map((k) => k.keyword)
    .filter((k) => k.toLowerCase() !== primaryQuery.toLowerCase())
    .slice(0, 4)
  const seoDescriptionLead = buildSeoLead({
    company,
    ticker,
    tickerB,
    contextType: input.contextType,
    primaryKeyword: keywords[0]?.keyword ?? primaryQuery,
    secondaryKeywords: secondaryKws,
  })

  // 8) Pre-Publish View Forecast (außer im Agent-Hintergrundlauf zur Credit-Schonung)
  let viewForecast: VidiqViewForecast | null = null
  if (callerContext !== 'agent') {
    const durationSeconds =
      input.contextType === 'quarterly_earnings' ? 450 : input.contextType === 'top5' ? 720 : 840
    const vfArgs: Record<string, unknown> = {
      platform: 'youtube',
      videoFormat: 'long',
      title: selectedTitle,
      caption: seoDescriptionLead,
      durationSeconds,
    }
    if (input.draftThumbnailUrl?.trim()) vfArgs.thumbnailUrl = input.draftThumbnailUrl.trim()
    const vfRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_view_forecast',
      args: vfArgs,
      ttlSeconds: 24 * 3600,
      callerContext,
      estimatedCredits: 5,
    })
    if (vfRes.ok && vfRes.data) {
      usedVidiq = true
      creditsEstimated += vfRes.estimatedCredits
      viewForecast = parseVidiqViewForecast(vfRes.data)
    }
  }

  const result: VidiqPackagingResult = {
    runId: null,
    usedVidiq,
    contextType: input.contextType,
    ticker,
    tickerB,
    primaryKeyword: keywords[0]?.keyword ?? primaryQuery,
    keywords: keywords.slice(0, 12),
    baseTitle: input.baseTitle,
    baseTitleScore,
    titleCandidates: scoredCandidates.slice(0, 6),
    selectedTitle,
    selectedTitleScore,
    optimizedTags,
    seoDescriptionLead,
    thumbnailBenchmarks,
    thumbnailScore,
    generatedThumbnailUrl,
    commentPainPoints,
    creditsEstimated,
    viewForecast,
  }

  result.runId = await speichereVidiqPackagingRun(result, {
    agentAuftragId: input.agentAuftragId ?? null,
    youtubeVideoId: input.youtubeVideoId ?? null,
  })

  return result
}

/**
 * Leichtgewichtiger Briefing-Helfer für Skript-Pipelines (72h Cache, 100 % Fail-Open):
 * Findet das Top-Konkurrenzvideo zur Aktie und zieht häufige Zuschauerfragen aus den Kommentaren.
 */
export async function holeVidiqZuschauerFragenFuerTicker(
  ticker: string,
  companyName?: string,
  callerContext: VidiqCallerContext = 'agent',
): Promise<string[]> {
  if (!istVidiqKonfiguriert()) return []
  const company = cleanCompanyName(companyName, ticker)
  const searchRes = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_youtube_search',
    args: { query: `${company} ${ticker} stock analysis`, limit: 5 },
    ttlSeconds: 72 * 3600,
    callerContext,
    estimatedCredits: 5,
  })
  if (!searchRes.ok || !searchRes.data) return []

  const data = extrahiereJsonAusMcpContent(searchRes.data)
  const items = Array.isArray(data)
    ? data
    : data && typeof data === 'object'
      ? ((data as Record<string, unknown>).videos ??
          (data as Record<string, unknown>).results ??
          (data as Record<string, unknown>).items ??
          [])
      : []
  const first = Array.isArray(items) ? (items[0] as Record<string, unknown> | undefined) : undefined
  const videoId =
    (typeof first?.video_id === 'string' && first.video_id) ||
    (typeof first?.videoId === 'string' && first.videoId) ||
    (typeof first?.id === 'string' && first.id) ||
    null
  if (!videoId) return []

  const insightsRes = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_comment_insights',
    args: { video_id: videoId },
    ttlSeconds: 72 * 3600,
    callerContext,
    estimatedCredits: 10,
    pollAsync: true,
    timeoutMs: 35_000,
  })
  if (insightsRes.ok && insightsRes.data) {
    const parsed = parseVidiqCommentInsights(insightsRes.data)
    if (parsed.length) return parsed.slice(0, 6)
  }

  // Fallback auf einfache Kommentar-Liste
  const commentsRes = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_video_comments',
    args: { video_id: videoId, limit: 20 },
    ttlSeconds: 72 * 3600,
    callerContext,
    estimatedCredits: 5,
  })
  if (commentsRes.ok && commentsRes.data) {
    return parseVidiqCommentInsights(commentsRes.data).slice(0, 6)
  }
  return []
}
