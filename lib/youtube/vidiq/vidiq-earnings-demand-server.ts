/**
 * Earnings-Demand-Scanner für die ~15 festen Stamm-Aktien des Nutzers (kein Kalender!).
 * Zeigt datenbasiert: Welche Earnings-Results-Videos werden gerade gesucht, wo ist der
 * Wettbewerb niedrig, welche Zuschauerfragen brennen und welche Outliers ziehen?
 * Persistiert die Core-Liste im bestehenden `youtube_vidiq_cache` (0 neue DB-Tabellen).
 */
import 'server-only'

import { ladeNachkaufScanAusCloud } from '@/lib/portfolio-analyse/nachkauf-radar/nachkauf-radar-db-server'
import { NACHKAUF_RADAR_WHITELIST } from '@/lib/portfolio-analyse/nachkauf-radar/nachkauf-radar-whitelist'
import { requireOwnerUserId } from '@/lib/request-owner'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
import { legeAgentAuftraegeAn } from '@/lib/youtube/agent/queue-server'
import { istVidiqKonfiguriert } from '@/lib/youtube/vidiq/vidiq-mcp-client'
import {
  berechneEarningsAttentionScore,
  extrahiereJsonAusMcpContent,
  parseVidiqKeywords,
  parseVidiqOutliers,
} from '@/lib/youtube/vidiq/vidiq-scoring'
import { rufeVidiqToolMitCacheUndGuard } from '@/lib/youtube/vidiq/vidiq-store-server'
import type { VidiqEarningsDemandItem } from '@/lib/youtube/vidiq/vidiq-types'

const CORE_TICKERS_CACHE_KEY = 'settings:earnings_core_tickers'
const LAST_SCAN_CACHE_KEY = 'settings:earnings_demand_last_scan'
const SETTINGS_TTL_SECONDS = 365 * 24 * 3600

function normalizeTicker(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, '').slice(0, 16)
}

async function readSetting<T>(key: string): Promise<T | null> {
  try {
    const owner = requireOwnerUserId()
    const { data, error } = await createSupabaseAdmin()
      .from('youtube_vidiq_cache')
      .select('response_json')
      .eq('owner_user_id', owner)
      .eq('cache_key', key)
      .maybeSingle()
    if (error || !data) return null
    return data.response_json as T
  } catch {
    return null
  }
}

async function writeSetting(key: string, value: unknown): Promise<void> {
  const owner = requireOwnerUserId()
  const expiresAt = new Date(Date.now() + SETTINGS_TTL_SECONDS * 1000).toISOString()
  await createSupabaseAdmin()
    .from('youtube_vidiq_cache')
    .upsert(
      {
        owner_user_id: owner,
        cache_key: key,
        tool_name: 'settings',
        args_json: {},
        response_json: value,
        estimated_credits: 0,
        expires_at: expiresAt,
      },
      { onConflict: 'owner_user_id,cache_key' },
    )
}

export async function ladeEarningsCoreTickers(): Promise<string[]> {
  const saved = await readSetting<{ tickers?: string[] }>(CORE_TICKERS_CACHE_KEY)
  if (saved?.tickers?.length) return saved.tickers.slice(0, 25)

  // Default: Top 15 aus Nachkauf-Radar / Whitelist
  const scan = await ladeNachkaufScanAusCloud().catch(() => [])
  const fromScan = scan
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .map((s) => normalizeTicker(s.ticker))
    .filter(Boolean)
  if (fromScan.length >= 10) return [...new Set(fromScan)].slice(0, 15)

  const fromWl = NACHKAUF_RADAR_WHITELIST.map((w) => normalizeTicker(w.symbolYahoo || w.symbolCandidates?.[0] || '')).filter(Boolean)
  return [...new Set([...fromScan, ...fromWl])].slice(0, 15)
}

export async function speichereEarningsCoreTickers(rawTickers: string[]): Promise<string[]> {
  const cleaned = [...new Set(rawTickers.map(normalizeTicker).filter(Boolean))].slice(0, 25)
  await writeSetting(CORE_TICKERS_CACHE_KEY, { tickers: cleaned, updatedAt: new Date().toISOString() })
  return cleaned
}

export async function ladeLetztenEarningsDemandScan(): Promise<{
  tickers: string[]
  items: VidiqEarningsDemandItem[]
  scannedAt: string | null
}> {
  const [tickers, last] = await Promise.all([
    ladeEarningsCoreTickers(),
    readSetting<{ items?: VidiqEarningsDemandItem[]; scannedAt?: string }>(LAST_SCAN_CACHE_KEY),
  ])
  return {
    tickers,
    items: last?.items ?? [],
    scannedAt: last?.scannedAt ?? null,
  }
}

export async function scanneEarningsDemandMitVidiq(explicitTickers?: string[]): Promise<{
  tickers: string[]
  items: VidiqEarningsDemandItem[]
  scannedAt: string
  warnings: string[]
}> {
  const warnings: string[] = []
  const tickers = explicitTickers?.length
    ? await speichereEarningsCoreTickers(explicitTickers)
    : await ladeEarningsCoreTickers()

  if (!istVidiqKonfiguriert()) {
    warnings.push('VIDIQ_API_KEY nicht konfiguriert.')
    return { tickers, items: [], scannedAt: new Date().toISOString(), warnings }
  }

  // Namen für präzisere Suchanfragen auflösen
  const nameMap = new Map<string, string>()
  const scan = await ladeNachkaufScanAusCloud().catch(() => [])
  for (const s of scan) nameMap.set(normalizeTicker(s.ticker), s.name)
  for (const w of NACHKAUF_RADAR_WHITELIST) {
    const t = normalizeTicker(w.symbolYahoo || w.symbolCandidates?.[0] || '')
    if (t && !nameMap.has(t)) nameMap.set(t, w.name)
  }

  // 1) Ein globaler Earnings-Outlier-Call für alle 15 Stamm-Aktien
  const baseTickers = tickers.map((t) => t.split('.')[0])
  const outRes = await rufeVidiqToolMitCacheUndGuard({
    toolName: 'vidiq_outliers',
    args: {
      keyword: 'earnings results stock',
      contentType: 'long',
      publishedWithin: 'thisMonth',
      language: 'en',
      sort: 'breakoutScore',
      limit: 25,
    },
    ttlSeconds: 24 * 3600,
    callerContext: 'studio',
    estimatedCredits: 5,
  })
  const earningsOutliers = outRes.ok && outRes.data ? parseVidiqOutliers(outRes.data, baseTickers) : []
  if (!outRes.ok && outRes.reason) warnings.push(`Outliers: ${outRes.reason}`)

  // 2) Keyword-Demand je Stamm-Aktie (48h Cache, Credit-Guard geschützt)
  const items: VidiqEarningsDemandItem[] = []
  for (const ticker of tickers.slice(0, 18)) {
    const rawName = nameMap.get(ticker) ?? ticker
    const cleanName = rawName.replace(/\b(Inc\.?|Corp\.?|Corporation|Ltd\.?|PLC|S\.A\.?|N\.V\.?|AG|SE)\b/gi, '').trim() || ticker
    const baseT = ticker.split('.')[0]
    const kwQuery = `${cleanName} earnings`

    const kwRes = await rufeVidiqToolMitCacheUndGuard({
      toolName: 'vidiq_keyword_research',
      args: {
        mode: 'research',
        keyword: kwQuery,
        includeRelated: true,
        language: 'en',
        country: 'US',
        limit: 8,
      },
      ttlSeconds: 48 * 3600,
      callerContext: 'radar',
      estimatedCredits: 5,
    })

    let earningsSearchVolume: number | null = null
    let competitionScore: number | null = null
    let growthPct: number | null = null
    let relatedTerms: string[] = []
    if (kwRes.ok && kwRes.data) {
      const kws = parseVidiqKeywords(kwRes.data, kwQuery)
      earningsSearchVolume = kws[0]?.searchVolume ?? null
      competitionScore = kws[0]?.competitionScore ?? null
      relatedTerms = kws.slice(0, 6).map((k) => k.keyword)
      // Growth-% direkt aus seedKeyword lesen
      const rawRec = extrahiereJsonAusMcpContent(kwRes.data) as Record<string, unknown> | null
      const metaWidget = (kwRes.data as { _meta?: { widgetData?: { seedKeyword?: { searchDemandGrowthPct?: unknown } } } })?._meta?.widgetData?.seedKeyword
      const g = metaWidget?.searchDemandGrowthPct ?? (rawRec?.seedKeyword as { searchDemandGrowthPct?: unknown } | undefined)?.searchDemandGrowthPct
      if (typeof g === 'number' && Number.isFinite(g)) growthPct = Math.round(g * 10) / 10
    } else if (kwRes.blockedByGuard) {
      warnings.push(kwRes.reason ?? 'Credit-Guard pausierte weitere Earnings-Checks.')
    }

    // Fragen-Check (72h Cache) — nur wenn Suchvolumen existiert oder Top-8
    let topQuestions: string[] = []
    if (items.length < 8 && !kwRes.blockedByGuard) {
      const qRes = await rufeVidiqToolMitCacheUndGuard({
        toolName: 'vidiq_keyword_research',
        args: {
          mode: 'questions',
          keyword: kwQuery,
          language: 'en',
          country: 'US',
          sort: 'volume',
          limit: 5,
        },
        ttlSeconds: 72 * 3600,
        callerContext: 'radar',
        estimatedCredits: 5,
      })
      if (qRes.ok && qRes.data) {
        topQuestions = parseVidiqKeywords(qRes.data, kwQuery)
          .map((k) => k.keyword)
          .filter((k) => k.toLowerCase() !== kwQuery.toLowerCase())
          .slice(0, 4)
      }
    }

    const matchingOutliers = earningsOutliers
      .filter((o) => o.detectedTickers.includes(baseT) || o.title.toLowerCase().includes(cleanName.toLowerCase()))
      .slice(0, 3)
      .map((o) => ({
        videoId: o.videoId,
        title: o.title,
        views: o.views,
        breakoutScore: o.outlierMultiplier,
      }))

    const maxBreakout = matchingOutliers.reduce<number | null>(
      (m, o) => (o.breakoutScore && (m === null || o.breakoutScore > m) ? o.breakoutScore : m),
      null,
    )

    const attentionScore = berechneEarningsAttentionScore({
      earningsSearchVolume,
      growthPct,
      competitionScore,
      matchingOutlierCount: matchingOutliers.length,
      maxOutlierBreakout: maxBreakout,
      questionCount: topQuestions.length,
    })

    items.push({
      ticker,
      companyName: cleanName,
      attentionScore,
      earningsSearchVolume,
      competitionScore,
      growthPct,
      topQuestions,
      relatedTerms,
      matchingOutliers,
      recommendedTitle: `${cleanName} (${ticker}) Earnings Breakdown: Beat, Guidance & Real Valuation`,
    })
  }

  items.sort((a, b) => b.attentionScore - a.attentionScore)
  const scannedAt = new Date().toISOString()
  await writeSetting(LAST_SCAN_CACHE_KEY, { items, scannedAt })
  return { tickers, items, scannedAt, warnings }
}

export async function planeEarningsDemandEin(item: { ticker: string; companyName: string; recommendedTitle: string; topQuestions?: string[] }) {
  const hinweise = item.topQuestions?.length
    ? `Top Zuschauerfragen (vidIQ): ${item.topQuestions.join(' | ')}`
    : 'Earnings-Fokus aus vidIQ Earnings-Demand Scanner.'
  const [auftrag] = await legeAgentAuftraegeAn([
    {
      typ: 'quarterly_earnings',
      ticker: item.ticker,
      firmenname: item.companyName,
      thema: item.recommendedTitle,
      hinweise,
      privacy: 'private',
    },
  ])
  return { ok: true, auftragId: auftrag.id, message: `${item.ticker} als Quarterly Earnings eingeplant.` }
}
