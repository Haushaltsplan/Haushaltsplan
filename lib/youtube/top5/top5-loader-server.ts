/**
 * Server-seitiger Daten-Loader für „Top 5 Buy Zone“ (`server-only`).
 * Lädt für die 5 manuell ausgewählten Aktien (#5 → #1):
 *  - Aktuelle Fundamentaldaten (`holeFrischeUnternehmensdaten` + `baueFaktenblatt`)
 *  - 1Y-Tageskurse & exakten 52W-Drawdown (Yahoo Finance)
 *  - Depot-Check (`ladeDepotRadarAktien`) für ehrliches Ownership-Disclosure
 *  - Firmenlogos (`findeMoatShortLogo`) & aktuelle News-Headlines
 *  - Verifizierte englische Bear-Case- & Moat-Argumente (Gemini `GEMINI_API_KEY` Billing) mit sicherem Fallback
 */
import 'server-only'

import { resolveCoachProviderFromMode, runCoachCompletion } from '@/lib/ki-coach-backend'
import { ladeDepotRadarAktien } from '@/lib/portfolio-analyse/depot-gewichte-server'
import { ladeFundamentalNews } from '@/lib/portfolio-analyse/fundamentaldaten-news-server'
import type { FundamentaldatenPaket } from '@/lib/portfolio-analyse/fundamentaldaten-types'
import { holeFrischeUnternehmensdaten } from '@/lib/youtube/agent/frische-daten-server'
import { analyseTickerFuerPosition } from '@/lib/portfolio-analyse/isin-kenntnisse'
import { ladeSecCompanyKpisAusCache } from '@/lib/portfolio-analyse/sec-company-kpis-cloud-server'
import {
  baueSecKpiYoutubeBlock,
  baueVerifizierteSecKpiSummary,
  formatSecKpiPromptBlockEn,
  type SecKpiYoutubeBlock,
} from '@/lib/portfolio-analyse/sec-company-kpis-summary'
import { erfasseGeminiPipelineUsage, pipelineFastModelle } from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import { sanitiereVideoTextEnglisch, sektorEnglischSicher } from '@/lib/youtube/longform/longform-en'
import { baueFaktenblatt } from '@/lib/youtube/longform/longform-fakten'
import { bereinigeFirmenname } from '@/lib/youtube/longform/longform-sync'
import type { LongformFaktenblatt } from '@/lib/youtube/longform/longform-types'
import { findeMoatShortLogo } from '@/lib/youtube/moat-short-logo-server'
import {
  assignDiverseVariants,
  computeDrawdownSeries,
  computeTop5Valuation,
  pickBrandColorForTicker,
  recalculateAndGroundTop5,
} from '@/lib/youtube/top5/top5-math'
import type {
  Top5AnnualMetric,
  Top5ComparisonData,
  Top5StockData,
  Top5StockInput,
} from '@/lib/youtube/top5/top5-types'

const YAHOO_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
  Referer: 'https://finance.yahoo.com/',
  Accept: 'application/json',
} as const

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function kmNumAny(paket: FundamentaldatenPaket, ids: readonly string[]): number | null {
  for (const id of ids) {
    const v = paket.keyMetrics.find((m) => m.id === id)?.zahl
    if (v != null && Number.isFinite(v)) return v
  }
  return null
}

function seriesLinePoints(fb: LongformFaktenblatt, reiheId: string, lineId?: string) {
  const r = fb.reihen.find((x) => x.id === reiheId)
  const line = lineId ? r?.linien.find((l) => l.id === lineId) : r?.linien[0]
  const pts = line?.punkte ?? []
  return [...pts].sort((a, b) => a.jahr - b.jahr)
}

const FX_FALLBACK_TO_USD: Record<string, number> = {
  USD: 1,
  EUR: 1.08,
  GBP: 1.27,
  GBp: 0.0127,
  GBX: 0.0127,
  CHF: 1.12,
  CAD: 0.72,
  AUD: 0.65,
  DKK: 0.145,
  SEK: 0.095,
  NOK: 0.092,
  JPY: 0.0065,
  HKD: 0.128,
  SGD: 0.74,
  TWD: 0.031,
}

async function ladeFxKursZuUsd(currency: string): Promise<number> {
  const raw = (currency || 'USD').trim()
  if (!raw || raw.toUpperCase() === 'USD') return 1
  const isPence = raw === 'GBp' || raw.toUpperCase() === 'GBX'
  const iso = isPence ? 'GBP' : raw.toUpperCase()
  const divisor = isPence ? 100 : 1
  try {
    const fxSymbol = `${iso}USD=X`
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(fxSymbol)}?range=5d&interval=1d`
    const res = await fetch(url, { headers: YAHOO_HEADERS, signal: AbortSignal.timeout(10_000) })
    if (res.ok) {
      const json = (await res.json()) as {
        chart?: {
          result?: Array<{
            meta?: { regularMarketPrice?: number }
            indicators?: { quote?: Array<{ close?: (number | null)[] }> }
          }>
        }
      }
      const r = json.chart?.result?.[0]
      const metaPrice = r?.meta?.regularMarketPrice
      if (typeof metaPrice === 'number' && Number.isFinite(metaPrice) && metaPrice > 0) {
        return metaPrice / divisor
      }
      const closes = (r?.indicators?.quote?.[0]?.close ?? []).filter(
        (c): c is number => typeof c === 'number' && Number.isFinite(c) && c > 0,
      )
      if (closes.length > 0) {
        return closes[closes.length - 1]! / divisor
      }
    }
  } catch {
    /* Fallback unten */
  }
  return FX_FALLBACK_TO_USD[raw] ?? FX_FALLBACK_TO_USD[iso] ?? 1
}

async function ladeYahoo1YKurseInUsd(
  ticker: string,
  symbolYahoo: string,
): Promise<{ currency: 'USD'; points: { date: string; close: number }[]; usedSymbol: string }> {
  const cleanTicker = ticker.trim().toUpperCase()
  const cleanSymbol = (symbolYahoo || cleanTicker).trim()

  // Für US-Ticker mit ausländischer Yahoo-Börse (z. B. ASML.AS, SAP.DE, NVO.CO) zuerst US-USD-Listing laden
  if (cleanSymbol.includes('.') && /^[A-Z]{1,5}$/.test(cleanTicker)) {
    const usChart = await ladeYahoo1YKurse(cleanTicker)
    if (usChart.currency.toUpperCase() === 'USD' && usChart.points.length >= 20) {
      return { currency: 'USD', points: usChart.points, usedSymbol: cleanTicker }
    }
  }

  const chart = await ladeYahoo1YKurse(cleanSymbol)
  if (chart.currency.toUpperCase() !== 'USD' && chart.points.length > 0) {
    const fx = await ladeFxKursZuUsd(chart.currency)
    return {
      currency: 'USD',
      points: chart.points.map((p) => ({ date: p.date, close: p.close * fx })),
      usedSymbol: cleanSymbol,
    }
  }
  return { currency: 'USD', points: chart.points, usedSymbol: cleanSymbol }
}

function cagrFromSeries(
  pts: { jahr: number; wert: number; schaetzung: boolean }[],
  yearsWindow: number,
): number | null {
  const actuals = pts.filter((p) => !p.schaetzung && p.wert > 0)
  if (actuals.length < 3) return null
  const end = actuals[actuals.length - 1]!
  const targetStart = end.jahr - yearsWindow
  const start = actuals.find((p) => p.jahr >= targetStart) ?? actuals[0]!
  const span = end.jahr - start.jahr
  if (span < 2 || start.wert <= 0) return null
  return round1((Math.pow(end.wert / start.wert, 1 / span) - 1) * 100)
}

async function ladeYahoo1YKurse(symbol: string): Promise<{
  currency: string
  points: { date: string; close: number }[]
}> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1y&interval=1d`
    const res = await fetch(url, { headers: YAHOO_HEADERS, signal: AbortSignal.timeout(15_000) })
    if (!res.ok) return { currency: 'USD', points: [] }
    const json = (await res.json()) as {
      chart?: {
        result?: Array<{
          meta?: { currency?: string }
          timestamp?: number[]
          indicators?: { quote?: Array<{ close?: (number | null)[] }> }
        }>
      }
    }
    const r = json.chart?.result?.[0]
    const ts = r?.timestamp ?? []
    const closes = r?.indicators?.quote?.[0]?.close ?? []
    const currency = r?.meta?.currency ?? 'USD'
    const points: { date: string; close: number }[] = []
    for (let i = 0; i < ts.length; i++) {
      const c = closes[i]
      if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
        points.push({ date: new Date(ts[i]! * 1000).toISOString().slice(0, 10), close: c })
      }
    }
    return { currency, points }
  } catch {
    return { currency: 'USD', points: [] }
  }
}

const INSIGHT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    bearCaseSummary: { type: 'string' },
    moatArguments: { type: 'array', items: { type: 'string' } },
    keyRisk: { type: 'string' },
    secEvidenceQuote: { type: 'string' },
  },
  required: ['bearCaseSummary', 'moatArguments', 'keyRisk', 'secEvidenceQuote'],
}

async function extrahiereQualitativeMoatUndBearCase(opts: {
  ticker: string
  companyName: string
  drawdownPct: number
  sector: string
  moatVerdict: string
  moatScore: number
  roicPct: number | null
  operatingMarginPct: number | null
  fcfMarginPct: number | null
  revCagr5yPct: number | null
  newsHeadlines: string[]
  userNote: string
  secKpiBlock?: SecKpiYoutubeBlock | null
}): Promise<{
  bearCaseSummary: string
  moatArguments: string[]
  keyRisk: string
  secEvidenceQuote: string
  sourceLabel: string
}> {
  const fallback = {
    bearCaseSummary: `${opts.companyName} is trading ${Math.abs(opts.drawdownPct).toFixed(1)}% below its 52-week high amid broader market caution around growth durability and valuation multiples.`,
    moatArguments: [
      `Consistent ${opts.moatVerdict.toLowerCase()} competitive moat score (${opts.moatScore.toFixed(1)}/10) built on durable industry positioning in ${opts.sector}.`,
      opts.operatingMarginPct != null
        ? `Strong operating profitability (${opts.operatingMarginPct.toFixed(1)}% operating margin) reflecting pricing power and scale economics.`
        : `Scale advantages and high switching costs protecting recurring cash flows.`,
      opts.roicPct != null
        ? `Capital-efficient compounding with ${opts.roicPct.toFixed(1)}% ROIC creating sustained shareholder value.`
        : `Disciplined reinvestment engine supporting multi-year intrinsic value growth.`,
    ],
    keyRisk: `Sustained multiple compression or competitive disruption in ${opts.sector} could delay valuation recovery.`,
    secEvidenceQuote: `${opts.companyName} maintains structural operating leverage backed by its core platform.`,
    sourceLabel: 'Fundamental Data & News Audit',
  }

  const provider = resolveCoachProviderFromMode(process.env.FINANCE_COACH_PROVIDER)
  if (!provider) return fallback

  const prompt = `Create concise, institutional, YPP-monetization-safe ENGLISH research bullets for ${opts.companyName} (${opts.ticker}).
HARD FACTS (use ONLY these numbers — never invent figures):
- Sector: ${opts.sector}
- Drawdown from 52W high: ${opts.drawdownPct.toFixed(1)}%
- Moat Score: ${opts.moatScore.toFixed(1)}/10 (${opts.moatVerdict})
- ROIC: ${opts.roicPct != null ? `${opts.roicPct.toFixed(1)}%` : 'N/A'}
- Operating Margin: ${opts.operatingMarginPct != null ? `${opts.operatingMarginPct.toFixed(1)}%` : 'N/A'}
- FCF Margin: ${opts.fcfMarginPct != null ? `${opts.fcfMarginPct.toFixed(1)}%` : 'N/A'}
- 5Y Revenue CAGR: ${opts.revCagr5yPct != null ? `${opts.revCagr5yPct.toFixed(1)}%` : 'N/A'}
${opts.secKpiBlock ? `${formatSecKpiPromptBlockEn(opts.secKpiBlock, { maxSegments: 4, maxKpis: 4 }) ?? ''}\n` : ''}${opts.userNote ? `- Creator editorial angle: ${opts.userNote}` : ''}
- Recent news headlines:
${opts.newsHeadlines.slice(0, 6).map((h) => `  * ${h}`).join('\n') || '  * (none)'}

Return JSON:
- bearCaseSummary: 1-2 crisp sentences explaining why the market is currently cautious / why the stock pulled back (neutral, analytical).
- moatArguments: EXACTLY 3 specific, non-generic long-term moat arguments for ${opts.companyName} (each 1 concise sentence, referencing its actual business model & verified figures above).
- keyRisk: 1 honest risk sentence that could challenge the thesis.
- secEvidenceQuote: 1 crisp institutional proof sentence (max 120 chars, no invented numbers).`

  try {
    const fastModels = pipelineFastModelle()
    const res = await runCoachCompletion(
      provider.provider,
      provider.apiKey,
      'You are an institutional equity analyst writing neutral, educational English bullet points. Never give financial advice or invent numbers.',
      [{ role: 'user', content: prompt }],
      {
        jsonResponse: { schema: INSIGHT_SCHEMA },
        geminiModels: fastModels,
        geminiForcePaidApiKey: true,
        geminiServiceTier: 'flex',
        thinkingLevel: 'low',
        temperature: 0.25,
        maxOutputTokens: 2_048,
        timeoutMs: 45_000,
      },
    )
    if (!res.ok) return fallback
    if (res.usage) {
      erfasseGeminiPipelineUsage({
        schritt: 'Top5 Moat & Bear-Case',
        modell: res.model ?? fastModels[0]!,
        rolle: 'fast',
        ...res.usage,
      })
    }
    const parsed = parseLlmJsonRobust<{
      bearCaseSummary?: string
      moatArguments?: string[]
      keyRisk?: string
      secEvidenceQuote?: string
    }>(res.reply)
    const args = Array.isArray(parsed.moatArguments)
      ? parsed.moatArguments.map((s) => String(s).trim()).filter(Boolean).slice(0, 3)
      : []
    return {
      bearCaseSummary: parsed.bearCaseSummary?.trim() || fallback.bearCaseSummary,
      moatArguments: args.length >= 2 ? args : fallback.moatArguments,
      keyRisk: parsed.keyRisk?.trim() || fallback.keyRisk,
      secEvidenceQuote: parsed.secEvidenceQuote?.trim() || fallback.secEvidenceQuote,
      sourceLabel: `${opts.ticker} Fundamentals & Recent News`,
    }
  } catch {
    return fallback
  }
}

async function ladeEinzelAktie(
  input: Top5StockInput,
  index: number,
  ownedSet: Set<string>,
  warnings: string[],
): Promise<Top5StockData> {
  const ticker = input.ticker.trim().toUpperCase()
  const frisch = await holeFrischeUnternehmensdaten({
    ticker,
    isin: input.isin ?? null,
    name: input.firmenname ?? null,
  })
  const fb = baueFaktenblatt({
    paket: frisch.paket,
    isin: frisch.isin,
    exportDatum: frisch.geholtAm,
    chart: null,
    moatKi: null,
    logoUrl: null,
    imDepot: null,
  })
  const companyName = bereinigeFirmenname(frisch.firmenname || ticker)

  const symbolYahoo = frisch.paket.symbolYahoo || ticker
  const paketCurrencyRaw = (frisch.paket.waehrung || 'USD').trim()
  const [chart1y, logoUrl, newsRes, secCompanyKpisRaw, paketFxToUsd] = await Promise.all([
    ladeYahoo1YKurseInUsd(ticker, symbolYahoo),
    findeMoatShortLogo({
      ticker,
      firmenname: companyName,
      isin: frisch.isin,
      website: frisch.paket.website,
      symbolYahoo,
    }).catch(() => null),
    ladeFundamentalNews(symbolYahoo, companyName).catch(() => []),
    ladeSecCompanyKpisAusCache(analyseTickerFuerPosition(frisch.isin ?? '', symbolYahoo)).catch(() => null),
    paketCurrencyRaw.toUpperCase() !== 'USD' ? ladeFxKursZuUsd(paketCurrencyRaw) : Promise.resolve(1),
  ])
  const verifiedSecKpis = baueSecKpiYoutubeBlock(baueVerifizierteSecKpiSummary(secCompanyKpisRaw))

  const dd = computeDrawdownSeries(chart1y.points)
  if (dd.series.length === 0) {
    warnings.push(`${ticker}: 1Y-Kursreihe von Yahoo nicht verfügbar — Fallback-Kurs genutzt.`)
  }
  const fallbackPriceRaw = kmNumAny(frisch.paket, ['kurs', 'kurs_aktuell', 'price'])
  const fallbackPrice = fallbackPriceRaw != null ? fallbackPriceRaw * paketFxToUsd : 100
  const currentPrice = dd.currentPrice > 0 ? dd.currentPrice : fallbackPrice
  const high52w = dd.high52w > 0 ? dd.high52w : currentPrice

  // Kennzahlen aus Faktenblatt / KeyMetrics mit den echten Repo-IDs extrahieren
  const revSeries = seriesLinePoints(fb, 'umsatz')
  const fcfSeries = seriesLinePoints(fb, 'fcf')
  const grossMarginSeries = seriesLinePoints(fb, 'marge', 'brutto')
  const omSeries = seriesLinePoints(fb, 'marge', 'ebit')
  const roicSeries = seriesLinePoints(fb, 'roic')
  const kgvSeries = seriesLinePoints(fb, 'kgv')
  const evEbitdaSeries = seriesLinePoints(fb, 'ev_ebitda')
  const fcfYieldSeries = seriesLinePoints(fb, 'fcf_rendite')

  const fcfMarginSeries = revSeries.flatMap((r) => {
    const f = fcfSeries.find((p) => p.jahr === r.jahr)
    if (!f || !Number.isFinite(r.wert) || r.wert <= 0) return []
    return [{ jahr: r.jahr, wert: round1((f.wert / r.wert) * 100), schaetzung: Boolean(r.schaetzung || f.schaetzung) }]
  })

  const lastActual = <T extends { schaetzung: boolean }>(arr: T[]): T | null => {
    const act = arr.filter((p) => !p.schaetzung)
    return act[act.length - 1] ?? arr[arr.length - 1] ?? null
  }

  const roicPct = kmNumAny(frisch.paket, ['ltm_roic', 'roic']) ?? lastActual(roicSeries)?.wert ?? null
  const roicReihe = fb.reihen.find((r) => r.id === 'roic')
  const waccRaw = roicReihe?.wacc ?? kmNumAny(frisch.paket, ['wacc'])
  const waccPct = waccRaw != null && Number.isFinite(waccRaw) ? round1(waccRaw) : 8.5
  const grossMarginPct =
    kmNumAny(frisch.paket, ['ltm_brutto', 'grossMargin']) ?? lastActual(grossMarginSeries)?.wert ?? null
  const operatingMarginPct =
    kmNumAny(frisch.paket, ['ltm_op_marge', 'ltm_ebit', 'operatingMargin']) ?? lastActual(omSeries)?.wert ?? null
  const fcfMarginPct =
    lastActual(fcfMarginSeries)?.wert ?? kmNumAny(frisch.paket, ['fcf_marge', 'fcfMargin']) ?? null
  const revCagr5yPct =
    cagrFromSeries(revSeries, 5) ??
    kmNumAny(frisch.paket, ['rev_cagr_5y', 'fwd_rev_cagr_2y']) ??
    cagrFromSeries(revSeries, 3)
  const netDebtToEbitda = kmNumAny(frisch.paket, ['net_debt_ebitda', 'netDebtToEbitda'])
  const fcfYieldPct =
    kmNumAny(frisch.paket, ['ntm_fcf_rendite', 'ltm_fcf_rendite', 'fcf_rendite', 'fcfYield']) ??
    lastActual(fcfYieldSeries)?.wert ??
    null
  const divYieldPct = kmNumAny(frisch.paket, ['div_yield', 'dividendenrendite', 'dividendYield'])
  const marketCapRaw = kmNumAny(frisch.paket, ['boersenwert', 'market_cap', 'marketCap'])
  const marketCapUsdM = marketCapRaw != null ? marketCapRaw * paketFxToUsd : null

  // Mehrjahres-Reihe für variable Remotion-Charts (Monetäre Größen strikt in USD)
  const years = [...new Set([...revSeries, ...omSeries, ...fcfMarginSeries, ...roicSeries].map((p) => p.jahr))]
    .sort((a, b) => a - b)
    .slice(-7)
  const annualSeries: Top5AnnualMetric[] = years.map((year) => {
    const r = revSeries.find((p) => p.jahr === year)
    const o = omSeries.find((p) => p.jahr === year)
    const f = fcfMarginSeries.find((p) => p.jahr === year)
    const ro = roicSeries.find((p) => p.jahr === year)
    return {
      year,
      revenueUsdM: r ? Math.round(r.wert * paketFxToUsd) : null,
      operatingMarginPct: o ? round1(o.wert) : null,
      fcfMarginPct: f ? round1(f.wert) : null,
      roicPct: ro ? round1(ro.wert) : null,
      isEstimate: Boolean(r?.schaetzung ?? o?.schaetzung),
    }
  })

  // Bewertungskorridor (bevorzugt Forward P/E, sonst EV/EBITDA)
  const ntmPe = kmNumAny(frisch.paket, ['ntm_pe', 'fwd_pe', 'forwardPe', 'ltm_pe', 'kgv'])
  const ntmEvEbitda = kmNumAny(frisch.paket, ['ntm_ev_ebitda', 'ev_ebitda', 'evEbitda'])
  const peSeriesClean = kgvSeries
    .filter((p) => !p.schaetzung && p.wert > 0 && p.wert < 150)
    .map((p) => ({ year: p.jahr, value: round1(p.wert) }))
  const evSeriesClean = evEbitdaSeries
    .filter((p) => !p.schaetzung && p.wert > 0 && p.wert < 150)
    .map((p) => ({ year: p.jahr, value: round1(p.wert) }))

  const usePe =
    (ntmPe != null && ntmPe > 0 && ntmPe < 150 && peSeriesClean.length >= 3) ||
    (peSeriesClean.length >= 3 && evSeriesClean.length < 3) ||
    (evSeriesClean.length < 3 && !(ntmEvEbitda != null && ntmEvEbitda > 0))
  const rawValSeries = usePe ? peSeriesClean : evSeriesClean
  const currentMultipleRaw = usePe
    ? ntmPe ?? rawValSeries[rawValSeries.length - 1]?.value ?? null
    : ntmEvEbitda ?? rawValSeries[rawValSeries.length - 1]?.value ?? null
  const currentMultiple = currentMultipleRaw != null && Number.isFinite(currentMultipleRaw) ? round1(currentMultipleRaw) : null
  const valuation = computeTop5Valuation({
    metricLabel: usePe ? 'Forward P/E' : 'EV/EBITDA',
    current: currentMultiple,
    series: rawValSeries,
    fcfYieldPct: fcfYieldPct != null ? round1(fcfYieldPct) : null,
    growthCagrPct: revCagr5yPct ?? 8,
    divYieldPct: divYieldPct != null ? round1(divYieldPct) : null,
  })

  // Moat-Säulen (deterministisch aus Fundamentalfakten)
  const moatBaseScore = Math.max(
    4.5,
    Math.min(
      9.6,
      (roicPct != null ? (roicPct >= 25 ? 9.0 : roicPct >= 15 ? 7.8 : 6.2) : 7.0) * 0.4 +
        (operatingMarginPct != null ? (operatingMarginPct >= 30 ? 9.2 : operatingMarginPct >= 18 ? 7.8 : 6.0) : 7.0) * 0.35 +
        (fcfMarginPct != null ? (fcfMarginPct >= 25 ? 9.0 : fcfMarginPct >= 15 ? 7.7 : 6.0) : 7.0) * 0.25,
    ),
  )
  const moatScore = round1(moatBaseScore)
  const moatVerdict: 'Wide' | 'Narrow' | 'None' = moatScore >= 7.5 ? 'Wide' : moatScore >= 5.8 ? 'Narrow' : 'None'

  const moatPillars: Top5StockData['moatPillars'] = [
    {
      id: 'pricing_power',
      label: 'Pricing Power',
      score: round1(Math.min(10, Math.max(4, (operatingMarginPct ?? 20) / 4))),
      note: operatingMarginPct != null ? `${operatingMarginPct.toFixed(1)}% operating margin` : 'Margin durability',
    },
    {
      id: 'barriers_to_replication',
      label: 'Barriers to Entry',
      score: round1(Math.min(10, Math.max(4, moatScore + 0.2))),
      note: 'Capital, brand & ecosystem scale',
    },
    {
      id: 'switching_costs',
      label: 'Switching Costs',
      score: round1(Math.min(10, Math.max(4, (roicPct ?? 18) / 3))),
      note: roicPct != null ? `${roicPct.toFixed(1)}% ROIC efficiency` : 'Embedded customer workflows',
    },
    {
      id: 'market_control',
      label: 'Market Position',
      score: round1(Math.min(10, Math.max(4, moatScore - 0.1))),
      note: revCagr5yPct != null ? `${revCagr5yPct.toFixed(1)}% 5Y revenue CAGR` : 'Category leadership',
    },
  ]

  const newsHeadlines = (newsRes ?? []).slice(0, 6).map((n) => n.titel).filter(Boolean)
  const sector = sektorEnglischSicher(frisch.paket.sektor || fb.sektor, 'Global Equity')
  const industry = sektorEnglischSicher(frisch.paket.branche || fb.branche, sector)

  const qual = await extrahiereQualitativeMoatUndBearCase({
    ticker,
    companyName,
    drawdownPct: dd.drawdownPct,
    sector,
    moatVerdict,
    moatScore,
    roicPct: roicPct != null ? round1(roicPct) : null,
    operatingMarginPct: operatingMarginPct != null ? round1(operatingMarginPct) : null,
    fcfMarginPct: fcfMarginPct != null ? round1(fcfMarginPct) : null,
    revCagr5yPct,
    newsHeadlines,
    userNote: input.userNote?.trim() ?? '',
    secKpiBlock: verifiedSecKpis,
  })

  const owned =
    ownedSet.has(ticker) ||
    (frisch.isin ? ownedSet.has(frisch.isin.toUpperCase()) : false)

  return {
    rank: input.rank,
    ticker,
    companyName,
    brandColor: pickBrandColorForTicker(ticker, index),
    currency: 'USD',
    sector,
    industry,
    currentPrice: round1(currentPrice),
    high52w: round1(high52w),
    drawdownPct: dd.drawdownPct,
    peakDate: dd.peakDate,
    marketCapUsdM: marketCapUsdM != null ? Math.round(marketCapUsdM) : null,
    logoUrl,
    owned,
    userNote: input.userNote?.trim() ?? '',
    moatVisualVariant: 'moat_pillars',
    openingAngle: 'drawdown_shock',
    priceSeries1y: dd.series,
    bearCaseSummary: sanitiereVideoTextEnglisch(qual.bearCaseSummary),
    moatScore,
    moatVerdict,
    moatPillars,
    moatArguments: qual.moatArguments.map((arg) => sanitiereVideoTextEnglisch(arg)).filter(Boolean),
    keyRisk: sanitiereVideoTextEnglisch(qual.keyRisk),
    secEvidenceQuote: sanitiereVideoTextEnglisch(qual.secEvidenceQuote),
    sourceLabel: sanitiereVideoTextEnglisch(qual.sourceLabel, `${ticker} Fundamentals & Recent News`),
    revCagr5yPct,
    roicPct: roicPct != null ? round1(roicPct) : null,
    waccPct,
    grossMarginPct: grossMarginPct != null ? round1(grossMarginPct) : null,
    operatingMarginPct: operatingMarginPct != null ? round1(operatingMarginPct) : null,
    fcfMarginPct: fcfMarginPct != null ? round1(fcfMarginPct) : null,
    netDebtToEbitda: netDebtToEbitda != null ? round1(netDebtToEbitda) : null,
    annualSeries,
    valuation,
    verifiedSecKpis,
  }
}

export async function ladeTop5Daten(
  inputs: Top5StockInput[],
  opts?: { themeNote?: string },
): Promise<Top5ComparisonData> {
  if (inputs.length !== 5) {
    throw new Error('Bitte genau 5 Aktien (#5 bis #1) auswählen.')
  }
  const uniqueTickers = new Set(inputs.map((i) => i.ticker.trim().toUpperCase()).filter(Boolean))
  if (uniqueTickers.size !== 5) {
    throw new Error('Alle 5 Ticker müssen ausgefüllt und unterschiedlich sein.')
  }

  const warnings: string[] = []
  const ownedSet = new Set<string>()
  try {
    const depot = await ladeDepotRadarAktien()
    for (const d of depot) {
      if (d.isin) ownedSet.add(d.isin.toUpperCase())
      if (d.name) ownedSet.add(d.name.toUpperCase())
    }
  } catch {
    /* Optionaler Ownership-Abgleich */
  }

  const sortedInputs = [...inputs].sort((a, b) => b.rank - a.rank) // #5 -> #1
  const loaded: Top5StockData[] = []

  // Concurrency 2, um Yahoo-/SEC-/Gemini-Limits sauber einzuhalten
  for (let i = 0; i < sortedInputs.length; i += 2) {
    const batch = sortedInputs.slice(i, i + 2)
    const results = await Promise.all(
      batch.map((inp, offset) => ladeEinzelAktie(inp, i + offset, ownedSet, warnings)),
    )
    loaded.push(...results)
  }

  const diversified = assignDiverseVariants(loaded)
  return recalculateAndGroundTop5({
    schemaVersion: 1,
    loadedAt: new Date().toISOString(),
    themeNote: opts?.themeNote?.trim() ?? '',
    stocks: diversified,
    warnings,
  })
}
