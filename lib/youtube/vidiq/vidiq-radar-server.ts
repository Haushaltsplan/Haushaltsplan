/**
 * Stock & Topic Opportunity Radar (Trend -> Template Auto-Matcher).
 * Verknüpft vidIQ-Nachfrage (`vidiq_keyword_research`, `vidiq_outliers`, `vidiq_trending_videos`,
 * `vidiq_earnings_calculate`) mit dem bestehenden Depot-/Nachkauf-Radar-Universum und ordnet
 * Themen deterministisch den 4 Remotion-Templates zu.
 */
import 'server-only'

import { ladeNachkaufScanAusCloud } from '@/lib/portfolio-analyse/nachkauf-radar/nachkauf-radar-db-server'
import { NACHKAUF_RADAR_WHITELIST } from '@/lib/portfolio-analyse/nachkauf-radar/nachkauf-radar-whitelist'
import { requireOwnerUserId } from '@/lib/request-owner'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
import { legeAgentAuftraegeAn } from '@/lib/youtube/agent/queue-server'
import type { AgentLongformModell } from '@/lib/youtube/agent/types'
import type { AgentWochentag } from '@/lib/youtube/agent/zeitplan'
import { leseAnalyticsConfig } from '@/lib/youtube/analytics/analytics-config'
import { ladeVideosMitLetztemSnapshot } from '@/lib/youtube/analytics/analytics-store-server'
import { istVidiqKonfiguriert } from '@/lib/youtube/vidiq/vidiq-mcp-client'
import {
  baueKanalFitProfilAusAnalytics,
  berechneChannelFitDelta,
  berechneViralOpportunityScore,
  extrahiereJsonAusMcpContent,
  extrahiereTickerAusText,
  parseVidiqKeywords,
  parseVidiqOutliers,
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

type UniversumKandidat = {
  ticker: string
  companyName: string
  sektor: string | null
  ampel: 'gruen' | 'gelb' | 'rot' | 'teuer' | 'grau' | null
  nachkaufScore: number | null
  drawdown52wPct: number | null
  forwardPe: number | null
  premiumDiscountPct: number | null
  quelle: 'depot' | 'whitelist' | 'seed'
}

const DEFAULT_RIVAL_PAIRS: Array<[string, string, string]> = [
  ['MSFT', 'GOOGL', 'Big Tech Cloud & AI Compounders'],
  ['V', 'MA', 'Global Payment Duopoly'],
  ['ASML', 'TSM', 'Semiconductor Bottleneck Titans'],
  ['COST', 'WMT', 'Warehouse & Retail Moat Showdown'],
  ['SPGI', 'MCO', 'Credit Rating Duopoly'],
  ['NVDA', 'AVGO', 'AI Semiconductor Leaders'],
  ['UNH', 'LLY', 'Healthcare Compounders'],
  ['AMZN', 'MELI', 'E-Commerce & Cloud Empires'],
]

const NICHE_OUTLIER_QUERIES = [
  'stock analysis wide moat',
  'undervalued quality stocks',
  'stocks to buy now fundamental',
]

function normalizeTicker(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 16)
}

function daysBetween(isoDate: string): number {
  const ts = Date.parse(isoDate)
  if (!Number.isFinite(ts)) return 999
  return Math.max(0, Math.round((Date.now() - ts) / (24 * 3600 * 1000)))
}

async function ladeLetzteProduktionen(): Promise<Map<string, number>> {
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
      const t = normalizeTicker(r.ticker).split('.')[0]
      const days = daysBetween(r.aktualisiert_am)
      if (!map.has(t) || days < map.get(t)!) map.set(t, days)
    }

    for (const r of (ytRes.data ?? []) as Array<{ title?: string; published_at?: string }>) {
      if (!r.title || !r.published_at) continue
      const days = daysBetween(r.published_at)
      const tickers = extrahiereTickerAusText(r.title, [])
      for (const t of tickers) {
        if (!map.has(t) || days < map.get(t)!) map.set(t, days)
      }
    }
  } catch {
    /* Fail-open */
  }
  return map
}

async function ladeUniversum(seedTickers: string[] = []): Promise<UniversumKandidat[]> {
  const byTicker = new Map<string, UniversumKandidat>()

  // 1) Manuelle Seed-Tickers haben höchste Priorität
  for (const raw of seedTickers) {
    const t = normalizeTicker(raw)
    if (!t) continue
    byTicker.set(t, {
      ticker: t,
      companyName: t,
      sektor: null,
      ampel: null,
      nachkaufScore: null,
      drawdown52wPct: null,
      forwardPe: null,
      premiumDiscountPct: null,
      quelle: 'seed',
    })
  }

  // 2) Live Nachkauf-Radar (Depot)
  const scan = await ladeNachkaufScanAusCloud().catch(() => [])
  for (const s of scan) {
    const t = normalizeTicker(s.ticker)
    if (!t) continue
    byTicker.set(t, {
      ticker: t,
      companyName: s.name || t,
      sektor: null,
      ampel: s.ampel,
      nachkaufScore: typeof s.score === 'number' ? s.score : null,
      drawdown52wPct: s.bewertung?.drawdown52wPct ?? null,
      forwardPe: s.bewertung?.forwardPe ?? null,
      premiumDiscountPct: s.bewertung?.premiumDiscountPct ?? null,
      quelle: 'depot',
    })
  }

  // 3) Bekannte Qualitäts-Whitelist ergänzen
  for (const w of NACHKAUF_RADAR_WHITELIST) {
    const rawSym = w.symbolYahoo || w.symbolCandidates?.[0] || ''
    const t = normalizeTicker(rawSym)
    if (!t || byTicker.has(t)) continue
    byTicker.set(t, {
      ticker: t,
      companyName: w.name,
      sektor: w.sektor ?? null,
      ampel: null,
      nachkaufScore: null,
      drawdown52wPct: null,
      forwardPe: null,
      premiumDiscountPct: null,
      quelle: 'whitelist',
    })
  }

  return [...byTicker.values()]
}

function waehleTopScanKandidaten(all: UniversumKandidat[], maxCount: number): UniversumKandidat[] {
  const rank = (k: UniversumKandidat): number => {
    let r = 0
    if (k.quelle === 'seed') r += 1000
    if (k.quelle === 'depot') r += 200
    if (k.ampel === 'gruen') r += 120
    else if (k.ampel === 'gelb') r += 80
    else if (k.ampel === 'teuer') r += 40
    if (typeof k.drawdown52wPct === 'number') r += Math.min(40, Math.max(0, k.drawdown52wPct))
    if (typeof k.nachkaufScore === 'number') r += k.nachkaufScore * 0.6
    return r
  }
  return [...all].sort((a, b) => rank(b) - rank(a)).slice(0, maxCount)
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

  const [universum, lastProduced, analyticsItems] = await Promise.all([
    ladeUniversum(seedTickers),
    ladeLetzteProduktionen(),
    ladeVideosMitLetztemSnapshot(requireOwnerUserId(), leseAnalyticsConfig())
      .then((r) => r.items)
      .catch(() => []),
  ])
  const knownTickers = universum.map((u) => u.ticker)
  const channelFitProfile = baueKanalFitProfilAusAnalytics(analyticsItems, knownTickers)
  const topKandidaten = waehleTopScanKandidaten(universum, maxKeywordChecks)

  let usedVidiq = false
  let blockedByGuard = false
  let guardReason: string | undefined
  let estimatedCreditsSpent = 0
  let nicheRpmUsd = 14

  if (configured) {
    await ladeAktuellenVidiqCreditStatus(false)
  } else {
    warnings.push('VIDIQ_API_KEY fehlt — Radar läuft im Fundamental-Fallback-Modus ohne Live-Suchvolumen.')
  }

  // 1) Nischen-RPM optional über vidiq_earnings_calculate (24h Cache)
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

  // 2) Nischen-Outliers & Trending Videos
  const allOutliers: VidiqOutlierVideo[] = []
  if (configured && !blockedByGuard) {
    const query = NICHE_OUTLIER_QUERIES[0]
    const outRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_outliers',
      args: {
        keyword: query,
        contentType: 'long',
        publishedWithin: 'thisMonth',
        language: 'en',
        sort: 'breakoutScore',
        limit: 20,
      },
      ttlSeconds: 24 * 3600,
      callerContext: 'radar',
      estimatedCredits: 5,
    })
    if (outRes.ok && outRes.data) {
      usedVidiq = true
      estimatedCreditsSpent += outRes.estimatedCredits
      allOutliers.push(...parseVidiqOutliers(outRes.data, knownTickers))
    } else if (outRes.blockedByGuard) {
      blockedByGuard = true
      guardReason = outRes.reason
    } else if (outRes.reason) {
      warnings.push(`vidiq_outliers: ${outRes.reason}`)
    }

    if (!blockedByGuard) {
      const trRes = await rufeVidiqToolMitCacheUndGuard({
        toolName: 'vidiq_trending_videos',
        args: { query: 'stock market analysis', category: 'finance', limit: 15 },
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
  }

  // Outliers speichern & nach Ticker indexieren
  const savedOutliers = allOutliers.length ? await upsertVidiqOutliers(allOutliers) : 0
  const outliersByTicker = new Map<string, VidiqOutlierVideo[]>()
  for (const o of allOutliers) {
    for (const tk of o.detectedTickers) {
      const list = outliersByTicker.get(tk) ?? []
      list.push(o)
      outliersByTicker.set(tk, list)
    }
  }

  // 3) Keyword-Research pro Top-Kandidat (48h Cache!)
  const kwByTicker = new Map<string, VidiqKeywordMetric[]>()
  if (configured && !blockedByGuard) {
    for (const cand of topKandidaten) {
      const cleanName = cand.companyName.replace(/\b(Inc\.?|Corp\.?|Corporation|Ltd\.?|PLC|S\.A\.?|N\.V\.?|AG|SE)\b/gi, '').trim()
      const kwQuery = cleanName && cleanName !== cand.ticker ? `${cleanName} stock` : `${cand.ticker} stock`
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
        kwByTicker.set(cand.ticker, parseVidiqKeywords(kwRes.data, kwQuery))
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

  // 4) Opportunities deterministisch berechnen
  const oppItems: Omit<VidiqOpportunity, 'id' | 'status' | 'agentAuftragId' | 'scannedAt' | 'updatedAt'>[] = []
  const top5Eligible: UniversumKandidat[] = []

  for (const cand of topKandidaten) {
    const baseTicker = cand.ticker.split('.')[0]
    const kws = kwByTicker.get(cand.ticker) ?? []
    const primaryKw = kws[0]
    const relatedKws = [
      ...new Set([
        ...(primaryKw ? [primaryKw.keyword, ...primaryKw.relatedKeywords] : []),
        ...kws.slice(1, 6).map((k) => k.keyword),
        `${cand.companyName} stock analysis`,
        `${cand.ticker} stock`,
      ]),
    ].slice(0, 8)

    const tickerOutliers = outliersByTicker.get(baseTicker) ?? []
    const maxOutlierMult = tickerOutliers.reduce<number | null>(
      (max, o) => (o.outlierMultiplier && (max === null || o.outlierMultiplier > max) ? o.outlierMultiplier : max),
      null,
    )
    const isEarningsKw = relatedKws.some((k) => /\bearnings|q[1-4]\b/i.test(k))
    const daysSinceLast = lastProduced.get(baseTicker) ?? null

    const template: VidiqTemplateKey = waehleEmpfohlenesTemplate({
      hasUpcomingEarnings: false,
      isEarningsKeyword: isEarningsKw && tickerOutliers.some((o) => o.formatCluster === 'quarterly_earnings'),
    })

    const channelFit = berechneChannelFitDelta(channelFitProfile, {
      template,
      ticker: cand.ticker,
    })

    const breakdown = berechneViralOpportunityScore({
      searchVolume: primaryKw?.searchVolume ?? null,
      trendDirection: primaryKw?.trendDirection ?? 'unknown',
      competitionScore: primaryKw?.competitionScore ?? null,
      maxOutlierMultiplier: maxOutlierMult,
      nachkaufAmpel: cand.ampel,
      drawdownPct: cand.drawdown52wPct,
      hasUpcomingEarnings: isEarningsKw && tickerOutliers.some((o) => o.formatCluster === 'quarterly_earnings'),
      estimatedRpmUsd: primaryKw?.estimatedCpmUsd ?? nicheRpmUsd,
      daysSinceLastProduced: daysSinceLast,
      channelFitDelta: channelFit.totalDelta,
    })

    const cleanName = cand.companyName || cand.ticker
    const topicTitle =
      template === 'quarterly_earnings'
        ? `${cleanName} (${cand.ticker}) Earnings Breakdown: Expectations vs. Reality`
        : `${cleanName} (${cand.ticker}) Stock Analysis — Moat, Valuation & Buy Zone`

    const angleParts: string[] = []
    if (cand.ampel === 'gruen') angleParts.push('Im Nachkauf-Radar aktuell auf GRÜN (Kaufzone).')
    else if (cand.ampel === 'gelb') angleParts.push('Im Nachkauf-Radar auf GELB (attraktiv mit Vorbehalt).')
    if (typeof cand.drawdown52wPct === 'number' && cand.drawdown52wPct >= 10) {
      angleParts.push(`Ca. -${Math.round(cand.drawdown52wPct)}% vom 52W-Hoch.`)
    }
    if (primaryKw?.trendDirection === 'breakout' || primaryKw?.trendDirection === 'rising') {
      angleParts.push(`vidIQ-Suchtrend: ${primaryKw.trendDirection.toUpperCase()}.`)
    }
    if (maxOutlierMult && maxOutlierMult >= 2) {
      angleParts.push(`Nischen-Outlier bis ${maxOutlierMult.toFixed(1)}× erkannt.`)
    }
    if (channelFit.mode === 'active') {
      angleParts.push(channelFit.reason)
    }
    if (daysSinceLast !== null) {
      angleParts.push(`Letztes eigenes Video vor ${daysSinceLast} Tagen.`)
    }

    oppItems.push({
      opportunityKey: `${template}:${cand.ticker}`,
      recommendedTemplate: template,
      ticker: cand.ticker,
      tickerB: null,
      tickersExtra: [],
      companyName: cleanName,
      topicTitle,
      angleSummary: angleParts.join(' ') || 'Qualitätsaktie aus deinem Universum mit stabiler Nachfrage.',
      targetKeywords: relatedKws,
      viralScore: breakdown.total,
      scoreBreakdown: breakdown,
      searchVolume: primaryKw?.searchVolume ?? null,
      competitionScore: primaryKw?.competitionScore ?? null,
      estimatedRpmUsd: primaryKw?.estimatedCpmUsd ?? nicheRpmUsd,
      fundamentalContext: {
        quelle: cand.quelle,
        ampel: cand.ampel,
        nachkaufScore: cand.nachkaufScore,
        drawdown52wPct: cand.drawdown52wPct,
        forwardPe: cand.forwardPe,
        premiumDiscountPct: cand.premiumDiscountPct,
        daysSinceLastProduced: daysSinceLast,
        channelFit,
      },
      evidenceJson: {
        keywords: kws.slice(0, 6),
        outliers: tickerOutliers.slice(0, 4).map((o) => ({
          videoId: o.videoId,
          title: o.title,
          views: o.views,
          multiplier: o.outlierMultiplier,
        })),
      },
    })

    if (cand.ampel === 'gruen' || cand.ampel === 'gelb' || (cand.drawdown52wPct ?? 0) >= 12 || cand.quelle === 'depot') {
      top5Eligible.push(cand)
    }
  }

  // 5) Automatische Aktienduell-Paare erzeugen
  const byBase = new Map(universum.map((u) => [u.ticker.split('.')[0], u]))
  for (const [tA, tB, themeLabel] of DEFAULT_RIVAL_PAIRS) {
    const a = byBase.get(tA)
    const b = byBase.get(tB)
    if (!a && !b) continue
    const kwsA = kwByTicker.get(a?.ticker ?? tA) ?? []
    const kwsB = kwByTicker.get(b?.ticker ?? tB) ?? []
    const volA = kwsA[0]?.searchVolume ?? 0
    const volB = kwsB[0]?.searchVolume ?? 0
    const avgComp =
      kwsA[0]?.competitionScore != null && kwsB[0]?.competitionScore != null
        ? (kwsA[0].competitionScore + kwsB[0].competitionScore) / 2
        : kwsA[0]?.competitionScore ?? kwsB[0]?.competitionScore ?? null
    const bestTrend =
      kwsA[0]?.trendDirection === 'breakout' || kwsB[0]?.trendDirection === 'breakout'
        ? 'breakout'
        : kwsA[0]?.trendDirection === 'rising' || kwsB[0]?.trendDirection === 'rising'
          ? 'rising'
          : 'stable'
    const duelOutliers = [...(outliersByTicker.get(tA) ?? []), ...(outliersByTicker.get(tB) ?? [])]
    const maxMult = duelOutliers.reduce<number | null>(
      (max, o) => (o.outlierMultiplier && (max === null || o.outlierMultiplier > max) ? o.outlierMultiplier : max),
      null,
    )
    const bestAmpel = a?.ampel === 'gruen' || b?.ampel === 'gruen' ? 'gruen' : a?.ampel ?? b?.ampel ?? null
    const duelFit = berechneChannelFitDelta(channelFitProfile, {
      template: 'aktienduell',
      ticker: a?.ticker ?? tA,
      tickerB: b?.ticker ?? tB,
    })
    const breakdown = berechneViralOpportunityScore({
      searchVolume: volA + volB > 0 ? Math.round((volA + volB) * 0.65) : null,
      trendDirection: bestTrend,
      competitionScore: avgComp !== null ? Math.max(0, avgComp - 5) : null,
      maxOutlierMultiplier: maxMult,
      nachkaufAmpel: bestAmpel,
      drawdownPct: Math.max(a?.drawdown52wPct ?? 0, b?.drawdown52wPct ?? 0) || null,
      estimatedRpmUsd: nicheRpmUsd + 1.5,
      daysSinceLastProduced: null,
      channelFitDelta: duelFit.totalDelta,
    })

    oppItems.push({
      opportunityKey: `aktienduell:${tA}_VS_${tB}`,
      recommendedTemplate: 'aktienduell',
      ticker: a?.ticker ?? tA,
      tickerB: b?.ticker ?? tB,
      tickersExtra: [],
      companyName: `${a?.companyName ?? tA} vs. ${b?.companyName ?? tB}`,
      topicTitle: `${tA} vs. ${tB}: Which Quality Stock Is the Better Buy Right Now?`,
      angleSummary: `${themeLabel} — Head-to-Head Vergleich mit 10Y-Backtest, ROIC vs. WACC & Fair Value Scorecard.${duelFit.mode === 'active' ? ` ${duelFit.reason}` : ''}`,
      targetKeywords: [`${tA} vs ${tB}`, `${tA} vs ${tB} stock`, `${tA} stock`, `${tB} stock`, 'best stock to buy'],
      viralScore: breakdown.total,
      scoreBreakdown: breakdown,
      searchVolume: volA + volB > 0 ? Math.round((volA + volB) * 0.65) : null,
      competitionScore: avgComp,
      estimatedRpmUsd: nicheRpmUsd + 1.5,
      fundamentalContext: {
        themeLabel,
        ampelA: a?.ampel ?? null,
        ampelB: b?.ampel ?? null,
        drawdownA: a?.drawdown52wPct ?? null,
        drawdownB: b?.drawdown52wPct ?? null,
        channelFit: duelFit,
      },
      evidenceJson: {
        outliers: duelOutliers.slice(0, 4).map((o) => ({ videoId: o.videoId, title: o.title, multiplier: o.outlierMultiplier })),
      },
    })
  }

  // 6) Top 5 Buy Zone Basket erzeugen, wenn >= 5 passende Qualitätsaktien vorhanden
  if (top5Eligible.length >= 5) {
    const basket = top5Eligible.slice(0, 5)
    const tickers = basket.map((b) => b.ticker)
    const avgDd =
      basket.reduce((s, b) => s + (b.drawdown52wPct ?? 0), 0) / basket.length
    const top5Fit = berechneChannelFitDelta(channelFitProfile, {
      template: 'top5',
      ticker: tickers[0],
    })
    const breakdown = berechneViralOpportunityScore({
      searchVolume: 18000,
      trendDirection: 'rising',
      competitionScore: 48,
      maxOutlierMultiplier: 3.2,
      nachkaufAmpel: basket.some((b) => b.ampel === 'gruen') ? 'gruen' : 'gelb',
      drawdownPct: avgDd > 0 ? avgDd : 12,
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
      topicTitle: `5 Wide-Moat Stocks in the Buy Zone (${tickers.slice(0, 3).join(', ')} & More)`,
      angleSummary: `Countdown #5 → #1 aus deinem aktuellen Nachkauf-/Watchlist-Universum (Ø Drawdown ca. -${Math.round(avgDd)}%).`,
      targetKeywords: ['5 stocks to buy now', 'wide moat stocks', 'undervalued quality stocks', ...tickers.map((t) => `${t} stock`)],
      viralScore: breakdown.total,
      scoreBreakdown: breakdown,
      searchVolume: 18000,
      competitionScore: 48,
      estimatedRpmUsd: nicheRpmUsd + 2,
      fundamentalContext: {
        tickers,
        avgDrawdownPct: Math.round(avgDd * 10) / 10,
        channelFit: top5Fit,
      },
      evidenceJson: { source: 'nachkauf_radar_basket' },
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
