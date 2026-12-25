/**
 * Deterministische Finanz-Mathematik, Diversitäts-Zuweisung (YPP-Schutz),
 * Faktenblatt-Grounding & Plan-Helfer für „Top 5 Buy Zone“.
 * Keine LLM-Mathematik — alle Kennzahlen werden hier exakt berechnet.
 * Browser- & Remotion-sicher (kein `server-only`, kein `node:*`).
 */
import { BRAND_COLOR_REGISTRY } from '@/lib/youtube/duel/duel-colors'
import {
  TOP5_KAPITEL_SPECS,
  TOP5_MOAT_VISUAL_VARIANTS,
  TOP5_OPENING_ANGLES,
  TOP5_STANDARD_TEMPO,
  type Top5BuyZoneStatus,
  type Top5ChapterPlan,
  type Top5ComparisonData,
  type Top5Fact,
  type Top5MoatVisualVariant,
  type Top5OpeningAngle,
  type Top5PricePoint,
  type Top5StockData,
  type Top5VideoPlan,
} from '@/lib/youtube/top5/top5-types'

const FALLBACK_COLORS = ['#38BDF8', '#10B981', '#F59E0B', '#A78BFA', '#FB7185'] as const

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function quantile(sorted: number[], q: number): number | null {
  if (!sorted.length) return null
  const pos = (sorted.length - 1) * q
  const base = Math.floor(pos)
  const rest = pos - base
  const a = sorted[base] ?? sorted[sorted.length - 1]!
  const b = sorted[base + 1] ?? a
  return round2(a + rest * (b - a))
}

export function pickBrandColorForTicker(ticker: string, fallbackIndex = 0): string {
  const key = ticker.trim().toUpperCase()
  const reg = BRAND_COLOR_REGISTRY[key]
  if (reg?.[0]) return reg[0]
  return FALLBACK_COLORS[Math.abs(fallbackIndex) % FALLBACK_COLORS.length]!
}

/**
 * Berechnet 52W-Hoch, aktuellen Kurs, Drawdown (%) und eine auf max. 60 Punkte
 * ausgedünnte Kurve für den Remotion-Drawdown-Chart.
 */
export function computeDrawdownSeries(points: { date: string; close: number }[]): {
  currentPrice: number
  high52w: number
  drawdownPct: number
  peakDate: string | null
  series: Top5PricePoint[]
} {
  const valid = points.filter((p) => Number.isFinite(p.close) && p.close > 0)
  if (!valid.length) {
    return { currentPrice: 0, high52w: 0, drawdownPct: 0, peakDate: null, series: [] }
  }

  let high = -Infinity
  let peakDate: string | null = null
  for (const p of valid) {
    if (p.close > high) {
      high = p.close
      peakDate = p.date
    }
  }
  const currentPrice = round2(valid[valid.length - 1]!.close)
  const high52w = round2(high)
  const drawdownPct = high52w > 0 ? round1(((currentPrice - high52w) / high52w) * 100) : 0

  // Auf max. 60 Punkte ausdünnen (immer erster & letzter Punkt erhalten)
  const maxPts = 60
  let sampled = valid
  if (valid.length > maxPts) {
    const out: typeof valid = []
    for (let i = 0; i < maxPts; i++) {
      const idx = Math.round((i / (maxPts - 1)) * (valid.length - 1))
      out.push(valid[idx]!)
    }
    sampled = out
  }

  let runningHigh = 0
  const series: Top5PricePoint[] = sampled.map((p) => {
    if (p.close > runningHigh) runningHigh = p.close
    const dd = runningHigh > 0 ? round1(((p.close - runningHigh) / runningHigh) * 100) : 0
    return {
      date: p.date,
      close: round2(p.close),
      drawdownPct: dd,
    }
  })

  return { currentPrice, high52w, drawdownPct, peakDate, series }
}

/**
 * Berechnet deterministisch 10Y-Median, P25/P75-Korridor, Bewertungs-Delta,
 * Implied 5Y CAGR (Base & Bull) und Buy-Zone-Status.
 */
export function computeTop5Valuation(opts: {
  metricLabel: string
  current: number | null
  series: { year: number; value: number }[]
  fcfYieldPct: number | null
  growthCagrPct: number | null
  divYieldPct?: number | null
}): {
  metricLabel: string
  current: number | null
  tenYearMedian: number | null
  p25: number | null
  p75: number | null
  deltaVsMedianPct: number | null
  fcfYieldPct: number | null
  implied5yBaseCagrPct: number | null
  implied5yBullCagrPct: number | null
  buyZoneStatus: Top5BuyZoneStatus
  series: { year: number; value: number }[]
} {
  const cleanSeries = opts.series
    .filter((p) => Number.isFinite(p.year) && Number.isFinite(p.value) && p.value > 0 && p.value < 150)
    .sort((a, b) => a.year - b.year)
  const vals = cleanSeries.map((p) => p.value).sort((a, b) => a - b)

  const tenYearMedian = quantile(vals, 0.5)
  const p25 = quantile(vals, 0.25)
  const p75 = quantile(vals, 0.75)
  const current = opts.current != null && Number.isFinite(opts.current) && opts.current > 0 ? round1(opts.current) : null
  const deltaVsMedianPct =
    current != null && tenYearMedian != null && tenYearMedian > 0
      ? round1(((current - tenYearMedian) / tenYearMedian) * 100)
      : null

  let implied5yBaseCagrPct: number | null = null
  let implied5yBullCagrPct: number | null = null
  const g = opts.growthCagrPct != null && Number.isFinite(opts.growthCagrPct)
    ? Math.max(-5, Math.min(28, opts.growthCagrPct)) / 100
    : null
  const divY = opts.divYieldPct != null && Number.isFinite(opts.divYieldPct)
    ? Math.max(0, Math.min(10, opts.divYieldPct)) / 100
    : 0

  if (current != null && current > 0 && g != null) {
    const baseExit = tenYearMedian != null && tenYearMedian > 0 ? (tenYearMedian + current) / 2 : current
    const bullExit = p75 != null && p75 > baseExit ? (tenYearMedian ?? current) * 1.1 : baseExit * 1.12
    const baseMult = Math.max(0.5, baseExit / current)
    const bullMult = Math.max(0.6, bullExit / current)
    implied5yBaseCagrPct = round1(((1 + g) * Math.pow(baseMult, 1 / 5) - 1 + divY) * 100)
    implied5yBullCagrPct = round1(((1 + g * 1.12) * Math.pow(bullMult, 1 / 5) - 1 + divY) * 100)
  }

  let buyZoneStatus: Top5BuyZoneStatus = 'Watchlist'
  if (
    (deltaVsMedianPct != null && deltaVsMedianPct <= -18 && (implied5yBaseCagrPct ?? 0) >= 12) ||
    (implied5yBaseCagrPct != null && implied5yBaseCagrPct >= 15)
  ) {
    buyZoneStatus = 'Deep Value'
  } else if (
    (deltaVsMedianPct != null && deltaVsMedianPct <= -8) ||
    (implied5yBaseCagrPct != null && implied5yBaseCagrPct >= 11)
  ) {
    buyZoneStatus = 'Buy Zone'
  } else if (deltaVsMedianPct == null || deltaVsMedianPct <= 10) {
    buyZoneStatus = 'Fair Value'
  }

  return {
    metricLabel: opts.metricLabel,
    current,
    tenYearMedian: tenYearMedian != null ? round1(tenYearMedian) : null,
    p25: p25 != null ? round1(p25) : null,
    p75: p75 != null ? round1(p75) : null,
    deltaVsMedianPct,
    fcfYieldPct: opts.fcfYieldPct != null && Number.isFinite(opts.fcfYieldPct) ? round1(opts.fcfYieldPct) : null,
    implied5yBaseCagrPct,
    implied5yBullCagrPct,
    buyZoneStatus,
    series: cleanSeries.slice(-10),
  }
}

/**
 * YPP-Schutz gegen „Repetitious Content“:
 * Weist jeder der 5 Aktien eine EINDEUTIGE visuelle Moat-Linse (`moatVisualVariant`)
 * und einen EINDEUTIGEN Eröffnungswinkel (`openingAngle`) zu.
 */
export function assignDiverseVariants(stocks: Top5StockData[]): Top5StockData[] {
  const usedVisuals = new Set<Top5MoatVisualVariant>()
  const preferredOrder = (s: Top5StockData): Top5MoatVisualVariant[] => {
    const score: Record<Top5MoatVisualVariant, number> = {
      roic_wacc: s.roicPct != null ? 10 + (s.roicPct - s.waccPct) : 0,
      margin_power: s.operatingMarginPct != null ? 8 + s.operatingMarginPct * 0.4 : 0,
      fcf_compounding: s.fcfMarginPct != null ? 7 + s.fcfMarginPct * 0.4 : 0,
      revenue_scale: s.revCagr5yPct != null ? 6 + s.revCagr5yPct * 0.5 : 0,
      moat_pillars: s.moatPillars.length >= 4 ? 12 : 4,
    }
    return [...TOP5_MOAT_VISUAL_VARIANTS].sort((a, b) => score[b] - score[a])
  }

  const ordered = [...stocks].sort((a, b) => b.rank - a.rank) // #5 -> #1
  return ordered.map((s, idx) => {
    const prefs = preferredOrder(s)
    const chosenVisual =
      prefs.find((v) => !usedVisuals.has(v)) ??
      TOP5_MOAT_VISUAL_VARIANTS[idx % TOP5_MOAT_VISUAL_VARIANTS.length]!
    usedVisuals.add(chosenVisual)
    const chosenAngle: Top5OpeningAngle =
      TOP5_OPENING_ANGLES[idx % TOP5_OPENING_ANGLES.length]!
    return {
      ...s,
      moatVisualVariant: chosenVisual,
      openingAngle: chosenAngle,
    }
  })
}

export function fmtPriceForFact(n: number, currency: string): string {
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$'
  return `${sym}${n.toFixed(n >= 100 ? 0 : 2)}`
}

/** Baut deterministische Fakten-IDs (`S5_PRICE`, `S5_DD`, ..., `S1_CAGR`) für Grounding & Validierung. */
export function recalculateAndGroundTop5(data: Omit<Top5ComparisonData, 'facts' | 'maxDrawdownPct' | 'minDrawdownPct'>): Top5ComparisonData {
  const stocks = [...data.stocks].sort((a, b) => b.rank - a.rank)
  const facts: Record<string, Top5Fact> = {}
  const addFact = (id: string, label: string, value: number | null, text: string, unit: string) => {
    facts[id] = { id, label, value, text, unit }
  }

  let maxDrawdownPct = 0 // stärkster Minuswert z. B. -31.2
  let minDrawdownPct = -Infinity // schwächster Minuswert z. B. -9.5

  for (const s of stocks) {
    const p = `S${s.rank}`
    if (s.drawdownPct < maxDrawdownPct) maxDrawdownPct = s.drawdownPct
    if (s.drawdownPct > minDrawdownPct) minDrawdownPct = s.drawdownPct

    addFact(`${p}_PRICE`, `${s.ticker} Price`, s.currentPrice, fmtPriceForFact(s.currentPrice, s.currency), s.currency)
    addFact(`${p}_HIGH`, `${s.ticker} 52W High`, s.high52w, fmtPriceForFact(s.high52w, s.currency), s.currency)
    addFact(`${p}_DD`, `${s.ticker} Drawdown`, s.drawdownPct, `${s.drawdownPct.toFixed(1)}%`, '%')
    addFact(`${p}_MOAT`, `${s.ticker} Moat Score`, s.moatScore, `${s.moatScore.toFixed(1)}/10 (${s.moatVerdict})`, 'score')
    if (s.roicPct != null) {
      addFact(`${p}_ROIC`, `${s.ticker} ROIC`, s.roicPct, `${s.roicPct.toFixed(1)}%`, '%')
      addFact(`${p}_WACC`, `${s.ticker} WACC`, s.waccPct, `${s.waccPct.toFixed(1)}%`, '%')
    }
    if (s.grossMarginPct != null) addFact(`${p}_GM`, `${s.ticker} Gross Margin`, s.grossMarginPct, `${s.grossMarginPct.toFixed(1)}%`, '%')
    if (s.operatingMarginPct != null) addFact(`${p}_OPM`, `${s.ticker} Operating Margin`, s.operatingMarginPct, `${s.operatingMarginPct.toFixed(1)}%`, '%')
    if (s.fcfMarginPct != null) addFact(`${p}_FCFM`, `${s.ticker} FCF Margin`, s.fcfMarginPct, `${s.fcfMarginPct.toFixed(1)}%`, '%')
    if (s.revCagr5yPct != null) addFact(`${p}_REVCAGR`, `${s.ticker} 5Y Rev CAGR`, s.revCagr5yPct, `${s.revCagr5yPct.toFixed(1)}%`, '%')
    if (s.valuation.current != null) addFact(`${p}_MULT`, `${s.ticker} ${s.valuation.metricLabel}`, s.valuation.current, `${s.valuation.current.toFixed(1)}x`, 'x')
    if (s.valuation.tenYearMedian != null) addFact(`${p}_MEDIAN`, `${s.ticker} 10Y Median`, s.valuation.tenYearMedian, `${s.valuation.tenYearMedian.toFixed(1)}x`, 'x')
    if (s.valuation.deltaVsMedianPct != null) addFact(`${p}_DELTA`, `${s.ticker} vs 10Y Median`, s.valuation.deltaVsMedianPct, `${s.valuation.deltaVsMedianPct > 0 ? '+' : ''}${s.valuation.deltaVsMedianPct.toFixed(1)}%`, '%')
    if (s.valuation.fcfYieldPct != null) addFact(`${p}_FCFY`, `${s.ticker} FCF Yield`, s.valuation.fcfYieldPct, `${s.valuation.fcfYieldPct.toFixed(1)}%`, '%')
    if (s.valuation.implied5yBaseCagrPct != null) addFact(`${p}_CAGR`, `${s.ticker} Implied 5Y CAGR`, s.valuation.implied5yBaseCagrPct, `${s.valuation.implied5yBaseCagrPct.toFixed(1)}%`, '%')
  }

  return {
    ...data,
    stocks,
    maxDrawdownPct: round1(maxDrawdownPct),
    minDrawdownPct: minDrawdownPct === -Infinity ? 0 : round1(minDrawdownPct),
    facts,
  }
}

export function baueTop5DisclosureText(stocks: Top5StockData[]): string {
  const held = stocks.filter((s) => s.owned === true).map((s) => s.ticker)
  const notHeld = stocks.filter((s) => s.owned === false).map((s) => s.ticker)
  const parts: string[] = []
  if (held.length > 0) parts.push(`I hold positions in ${held.join(', ')}`)
  if (notHeld.length > 0) parts.push(`I do not hold positions in ${notHeld.join(', ')}`)
  if (parts.length === 0) return 'Disclosure: Portfolio holdings may change at any time.'
  return `Disclosure: At the time of recording, ${parts.join('; ')}.`
}

export function aktualisiereTop5Beschreibung(plan: Top5VideoPlan): string {
  const stocks = plan.comparison.stocks
  const minAbs = Math.abs(Math.round(plan.comparison.minDrawdownPct))
  const maxAbs = Math.abs(Math.round(plan.comparison.maxDrawdownPct))
  const chaptersBlock = plan.youtubeChapters.length > 0
    ? ['Chapters:', ...plan.youtubeChapters.map((c) => `${c.timestamp} ${c.title}`)].join('\n')
    : ''
  const summaryLine = `A fundamental audit of 5 wide-moat quality stocks currently down ${minAbs}%–${maxAbs}% from their highs: ${stocks.map((s) => s.ticker).join(', ')}. Each company is evaluated through drawdown context, the market's bear case, long-term competitive moat arguments, and a 10-year valuation corridor.`
  const disclosure = baueTop5DisclosureText(stocks)
  const disclaimer = 'Disclaimer: This video is for educational and informational purposes only and does not constitute financial or investment advice. Always do your own due diligence.'
  const tagsLine = stocks.map((s) => `#${s.ticker.replace(/[^A-Za-z0-9]/g, '')}`).join(' ') + ' #StockAnalysis #WideMoat #Investing'

  return [summaryLine, chaptersBlock, disclosure, disclaimer, tagsLine].filter(Boolean).join('\n\n')
}

export function baueLeerenTop5Plan(
  comparison: Top5ComparisonData,
  projectId: string,
): Top5VideoPlan {
  const now = new Date().toISOString()
  const stocks = [...comparison.stocks].sort((a, b) => b.rank - a.rank)

  const chapters: Top5ChapterPlan[] = TOP5_KAPITEL_SPECS.map((spec) => {
    const stock = spec.rank != null ? stocks.find((s) => s.rank === spec.rank) : undefined
    const titel = stock ? `#${stock.rank} · ${stock.companyName} (${stock.ticker})` : spec.titel
    const beats =
      spec.id === 'ch01_hook'
        ? [{ id: `${spec.id}-b1`, anchorPhrase: '', visualType: 'hook_grid' as const, focusTarget: 'overview' }]
        : spec.id === 'ch07_comparison'
          ? [{ id: `${spec.id}-b1`, anchorPhrase: '', visualType: 'comparison_matrix' as const, focusTarget: 'all' }]
          : [
              { id: `${spec.id}-b1`, anchorPhrase: '', visualType: 'drawdown_bear_case' as const, focusTarget: 'drawdown' },
              { id: `${spec.id}-b2`, anchorPhrase: '', visualType: 'moat_deep_dive' as const, focusTarget: stock?.moatVisualVariant ?? 'moat_pillars' },
              { id: `${spec.id}-b3`, anchorPhrase: '', visualType: 'valuation_buy_zone' as const, focusTarget: 'valuation' },
              { id: `${spec.id}-b4`, anchorPhrase: '', visualType: 'verdict_bridge' as const, focusTarget: 'verdict' },
            ]

    return {
      id: spec.id,
      nummer: spec.nummer,
      rank: spec.rank,
      titel,
      targetWords: [spec.zielWoerterMin, spec.zielWoerterMax],
      wordCount: 0,
      scriptText: '',
      ttsText: '',
      textHash: null,
      audioPath: null,
      durationMs: null,
      wordTimings: [],
      beats,
      faktIds: stock
        ? [`S${stock.rank}_PRICE`, `S${stock.rank}_DD`, `S${stock.rank}_MOAT`, `S${stock.rank}_MULT`, `S${stock.rank}_CAGR`]
        : [],
    }
  })

  const minAbs = Math.abs(Math.round(comparison.minDrawdownPct))
  const maxAbs = Math.abs(Math.round(comparison.maxDrawdownPct))
  const plan: Top5VideoPlan = {
    schemaVersion: 1,
    mode: 'top5_buy_zone',
    projectId,
    kanalName: 'DailyMoat',
    kanalLogoUrl: null,
    generatedAt: now,
    updatedAt: now,
    musicEnabled: false,
    uiSfxEnabled: false,
    uiSfxGainDb: -24,
    wiedergabeTempo: TOP5_STANDARD_TEMPO,
    comparison,
    chapters,
    youtubeChapters: [],
    youtubeMeta: {
      title: `5 Wide-Moat Stocks in the Buy Zone Right Now (Down ${minAbs}%–${maxAbs}%)`,
      description: '',
      tags: [
        'wide moat stocks',
        'undervalued stocks',
        'stock analysis',
        'buy zone stocks',
        'quality investing',
        'fundamental analysis',
        ...stocks.map((s) => `${s.ticker} stock`),
      ],
      privacy: 'private',
    },
  }
  plan.youtubeMeta.description = aktualisiereTop5Beschreibung(plan)
  return plan
}
