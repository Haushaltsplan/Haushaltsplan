/**
 * Deterministische Scoring-, Credit-Guard-, Template-Matcher- & Defensive-MCP-Parser-Logik.
 * Bewusst ohne `server-only`, damit Unit-Tests und UI sie direkt nutzen können.
 */
import type { VideoWithLatestSnapshot } from '@/lib/youtube/analytics/analytics-types'
import { erkenneMarktTickerUeberFirmennamen } from '@/lib/youtube/vidiq/vidiq-market-universe'
import { tagsZusammen } from '@/lib/youtube/youtube-tags'
import type {
  VidiqAiThumbnailResult,
  VidiqBalanceInfo,
  VidiqBestTimeSlot,
  VidiqBestTimesResult,
  VidiqCallerContext,
  VidiqChannelFitDecision,
  VidiqChannelFitProfile,
  VidiqCompetitorChannel,
  VidiqCreditGuardDecision,
  VidiqFormatChannelStats,
  VidiqFormatCluster,
  VidiqKeywordMetric,
  VidiqOutlierVideo,
  VidiqScoreBreakdown,
  VidiqSocialBuzzSummary,
  VidiqSocialTrendPost,
  VidiqTemplateBlueprint,
  VidiqTemplateKey,
  VidiqThumbnailBenchmark,
  VidiqThumbnailScore,
  VidiqTickerHistoryEntry,
  VidiqTitleCandidate,
  VidiqTitleThumbnailWin,
  VidiqViewForecast,
} from '@/lib/youtube/vidiq/vidiq-types'

// ---------------------------------------------------------------------------
// 1. Credit-Guard (dynamisch auf Basis von vidiq_balance)
// ---------------------------------------------------------------------------

const BACKGROUND_CONTEXTS = new Set<VidiqCallerContext>(['radar', 'outliers', 'competitors'])
const HARD_FLOOR_CREDITS = 15

export function berechneReserveFloor(monthlyLimitHint: number | null | undefined, remainingCredits?: number | null): number {
  if (typeof monthlyLimitHint === 'number' && Number.isFinite(monthlyLimitHint) && monthlyLimitHint > 0) {
    return Math.max(100, Math.round(monthlyLimitHint * 0.2))
  }
  if (typeof remainingCredits === 'number' && Number.isFinite(remainingCredits) && remainingCredits > 0) {
    // Schätze vorsichtiges Minimum ohne bekanntes Monatslimit
    if (remainingCredits >= 4000) return 800
    if (remainingCredits >= 1500) return 300
    return 100
  }
  return 100
}

export function berechneCreditGuardEntscheidung(input: {
  remainingCredits: number | null
  monthlyLimitHint?: number | null
  estimatedCost: number
  callerContext: VidiqCallerContext
}): VidiqCreditGuardDecision {
  const cost = Math.max(0, Math.round(input.estimatedCost))
  const remaining =
    typeof input.remainingCredits === 'number' && Number.isFinite(input.remainingCredits)
      ? Math.max(0, Math.floor(input.remainingCredits))
      : null
  const reserveFloor = berechneReserveFloor(input.monthlyLimitHint, remaining)
  const isBackground = BACKGROUND_CONTEXTS.has(input.callerContext)

  if (remaining === null) {
    // Fail-Open solange noch keine Balance geladen wurde — nur extrem teure Batch-Calls stoppen
    if (cost > 50) {
      return {
        allowed: false,
        reason: `Unbekanntes Credit-Guthaben und hoher geschätzter Verbrauch (${cost} Credits).`,
        remainingCredits: null,
        reserveFloor,
        hardFloor: HARD_FLOOR_CREDITS,
        estimatedCost: cost,
        callerContext: input.callerContext,
      }
    }
    return {
      allowed: true,
      reason: 'Balance noch nicht bekannt — Fail-Open für Einzelabfrage.',
      remainingCredits: null,
      reserveFloor,
      hardFloor: HARD_FLOOR_CREDITS,
      estimatedCost: cost,
      callerContext: input.callerContext,
    }
  }

  const after = remaining - cost
  if (isBackground && after < reserveFloor) {
    return {
      allowed: false,
      reason: `Dynamischer Credit-Guard aktiv: ${remaining} Credits übrig, Reserve für Studio/Packaging ist ${reserveFloor}. Hintergrund-Scan (${input.callerContext}) pausiert.`,
      remainingCredits: remaining,
      reserveFloor,
      hardFloor: HARD_FLOOR_CREDITS,
      estimatedCost: cost,
      callerContext: input.callerContext,
    }
  }

  if (!isBackground && after < HARD_FLOOR_CREDITS) {
    return {
      allowed: false,
      reason: `Credit-Boden erreicht: ${remaining} Credits übrig (geschätzt ${cost}, Mindestrest ${HARD_FLOOR_CREDITS}).`,
      remainingCredits: remaining,
      reserveFloor,
      hardFloor: HARD_FLOOR_CREDITS,
      estimatedCost: cost,
      callerContext: input.callerContext,
    }
  }

  return {
    allowed: true,
    reason: isBackground
      ? `Freigegeben (${remaining} → ca. ${after} Credits, Reserve ${reserveFloor}).`
      : `Freigegeben für ${input.callerContext} (${remaining} → ca. ${after} Credits).`,
    remainingCredits: remaining,
    reserveFloor,
    hardFloor: HARD_FLOOR_CREDITS,
    estimatedCost: cost,
    callerContext: input.callerContext,
  }
}

// ---------------------------------------------------------------------------
// 2. Viral Opportunity Score (deterministisch 0..100)
// ---------------------------------------------------------------------------

export interface ViralScoreInput {
  searchVolume: number | null
  trendDirection?: VidiqKeywordMetric['trendDirection']
  searchDemandGrowthPct?: number | null
  competitionScore: number | null // 0..100 (niedriger = besser)
  maxOutlierMultiplier?: number | null
  isRisingKeyword?: boolean
  socialMentions?: number | null
  hasEarningsSpike?: boolean
  hasUpcomingEarnings?: boolean
  estimatedRpmUsd?: number | null
  daysSinceLastProduced?: number | null
  channelFitDelta?: number | null
  /** @deprecated Wird im marktgetriebenen Score ignoriert (0 Punkte). */
  nachkaufAmpel?: 'gruen' | 'gelb' | 'rot' | 'teuer' | 'grau' | null
  /** @deprecated Wird im marktgetriebenen Score ignoriert (0 Punkte). */
  drawdownPct?: number | null
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n))
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function berechneViralOpportunityScore(input: ViralScoreInput): VidiqScoreBreakdown {
  // 1) Suchvolumen (0..30, logarithmisch auf 100..250.000 monatliche Suchen)
  let searchVolumeScore = 0
  if (typeof input.searchVolume === 'number' && input.searchVolume > 0) {
    const vol = Math.max(100, Math.min(250_000, input.searchVolume))
    const norm = (Math.log10(vol) - 2) / (Math.log10(250_000) - 2) // 0..1
    searchVolumeScore = round2(clamp(norm * 30, 0, 30))
  }

  // 2) Trend-Momentum (0..25) — inklusive searchDemandGrowthPct Boost
  const trendMap: Record<NonNullable<VidiqKeywordMetric['trendDirection']>, number> = {
    breakout: 25,
    rising: 18,
    stable: 9,
    unknown: 6,
    declining: 1,
  }
  let momentumScore = trendMap[input.trendDirection ?? 'unknown'] ?? 6
  if (typeof input.searchDemandGrowthPct === 'number' && Number.isFinite(input.searchDemandGrowthPct) && input.searchDemandGrowthPct > 0) {
    if (input.searchDemandGrowthPct >= 40) momentumScore = 25
    else if (input.searchDemandGrowthPct >= 15) momentumScore = Math.max(momentumScore, 20)
    else if (input.searchDemandGrowthPct >= 5) momentumScore = Math.max(momentumScore, 16)
  }
  momentumScore = round2(clamp(momentumScore, 0, 25))

  // 3) Wettbewerb invertiert (0..20)
  let competitionScore = 10
  if (typeof input.competitionScore === 'number' && Number.isFinite(input.competitionScore)) {
    const comp = clamp(input.competitionScore, 0, 100)
    competitionScore = round2(((100 - comp) / 100) * 20)
  }

  // 4) Outlier-Faktor in der Nische (0..15)
  let outlierScore = 0
  if (typeof input.maxOutlierMultiplier === 'number' && input.maxOutlierMultiplier > 1) {
    // 2x -> ~2.5, 5x -> 10, 7x+ -> 15
    outlierScore = round2(clamp(((input.maxOutlierMultiplier - 1) / 6) * 15, 0, 15))
  }

  // 5) Live Demand & Social Catalyst (0..10) — 100 % marktgetrieben (KEIN Nachkauf-Radar!)
  let catalyst = 0
  if (input.isRisingKeyword) catalyst += 4
  const mentions = typeof input.socialMentions === 'number' && Number.isFinite(input.socialMentions) ? input.socialMentions : 0
  if (mentions >= 3) catalyst += 6
  else if (mentions === 2) catalyst += 4
  else if (mentions === 1) catalyst += 2
  if (input.hasEarningsSpike || input.hasUpcomingEarnings) catalyst += 3
  const fundamentalCatalystScore = round2(clamp(catalyst, 0, 10))

  // 6) RPM-Potenzial (0..5)
  let rpmScore = 3 // Standard für englischsprachigen Finanz-Content
  if (typeof input.estimatedRpmUsd === 'number' && Number.isFinite(input.estimatedRpmUsd) && input.estimatedRpmUsd > 0) {
    rpmScore = round2(clamp((input.estimatedRpmUsd / 20) * 5, 0, 5))
  }

  // 7) Freshness-Penalty (-20..0)
  let freshnessPenalty = 0
  if (typeof input.daysSinceLastProduced === 'number' && Number.isFinite(input.daysSinceLastProduced) && input.daysSinceLastProduced >= 0) {
    if (input.daysSinceLastProduced < 14) freshnessPenalty = -20
    else if (input.daysSinceLastProduced < 30) freshnessPenalty = -15
    else if (input.daysSinceLastProduced < 60) freshnessPenalty = -8
    else if (input.daysSinceLastProduced < 90) freshnessPenalty = -4
  }

  // 8) Adaptives Channel-Fit-Signal (-5..+10, optional)
  const channelFitDelta =
    typeof input.channelFitDelta === 'number' && Number.isFinite(input.channelFitDelta)
      ? round2(clamp(input.channelFitDelta, -5, 10))
      : 0

  const rawTotal =
    searchVolumeScore +
    momentumScore +
    competitionScore +
    outlierScore +
    fundamentalCatalystScore +
    rpmScore +
    freshnessPenalty +
    channelFitDelta
  const total = round2(clamp(rawTotal, 0, 100))

  return {
    searchVolumeScore,
    momentumScore,
    competitionScore,
    outlierScore,
    fundamentalCatalystScore,
    rpmScore,
    freshnessPenalty,
    channelFitDelta,
    total,
  }
}

// ---------------------------------------------------------------------------
// 3. Template-Routing & Outlier-Format-Klassifikation
// ---------------------------------------------------------------------------

export function waehleEmpfohlenesTemplate(input: {
  hasUpcomingEarnings?: boolean
  isEarningsKeyword?: boolean
  hasRivalPair?: boolean
  isDuelKeyword?: boolean
  isTop5Basket?: boolean
}): VidiqTemplateKey {
  if (input.isTop5Basket) return 'top5'
  if (input.hasUpcomingEarnings || input.isEarningsKeyword) return 'quarterly_earnings'
  if (input.hasRivalPair || input.isDuelKeyword) return 'aktienduell'
  return 'aktienanalyse'
}

export function klassifiziereOutlierFormat(title: string): {
  formatCluster: VidiqFormatCluster
  matchesExistingTemplate: string | null
} {
  const t = title.toLowerCase()

  if (/\b(vs\.?|versus|better buy|head to head|which stock)\b/i.test(t)) {
    return { formatCluster: 'aktienduell', matchesExistingTemplate: 'aktienduell' }
  }
  if (/\b(earnings|q[1-4]\s*20\d{2}|quarterly results|guidance|earnings call)\b/i.test(t)) {
    return { formatCluster: 'quarterly_earnings', matchesExistingTemplate: 'quarterly_earnings' }
  }
  if (/\b(top\s*5|5\s+stocks|five stocks|buy zone|5\s+best|best\s+5)\b/i.test(t)) {
    return { formatCluster: 'top5', matchesExistingTemplate: 'top5' }
  }
  if (/\b(\$?10,?000|\$?10k|invested.*years ago|if you bought|1,?000 invested)\b/i.test(t)) {
    return { formatCluster: 'ten_k_backtest', matchesExistingTemplate: null }
  }
  if (/\b(wall street is wrong|everyone is wrong|nobody is talking|hidden risk|contrarian|misunderstood|panic)\b/i.test(t)) {
    return { formatCluster: 'wall_street_wrong', matchesExistingTemplate: null }
  }
  if (/\b(monopoly|secret monopoly|quietly owns|wide moat empire|unstoppable moat|bottleneck)\b/i.test(t)) {
    return { formatCluster: 'hidden_monopoly', matchesExistingTemplate: null }
  }
  if (/\b(dividend snowball|passive income|dividend growth|retire on dividends|monthly dividends)\b/i.test(t)) {
    return { formatCluster: 'dividend_snowball', matchesExistingTemplate: null }
  }
  if (/\b(bull vs\.? bear|bull case|bear case|should you buy or sell|time to sell)\b/i.test(t)) {
    return { formatCluster: 'bull_vs_bear', matchesExistingTemplate: null }
  }
  if (/\b(crash|down \d+%|dropped \d+%|sell-?off|fallen angel|buying the dip|beaten down)\b/i.test(t)) {
    return { formatCluster: 'crash_opportunity', matchesExistingTemplate: null }
  }
  if (/\b(portfolio|my stocks|rating your|what i'?m buying|full portfolio)\b/i.test(t)) {
    return { formatCluster: 'portfolio_audit', matchesExistingTemplate: null }
  }
  if (/\b(stock analysis|deep dive|intrinsic value|fair value|should you buy|full analysis|valuation)\b/i.test(t)) {
    return { formatCluster: 'aktienanalyse', matchesExistingTemplate: 'aktienanalyse' }
  }
  return { formatCluster: 'other', matchesExistingTemplate: null }
}

const BLUEPRINT_KATALOG: Record<
  Exclude<VidiqFormatCluster, 'aktienanalyse' | 'aktienduell' | 'quarterly_earnings' | 'top5' | 'other'>,
  {
    name: string
    hookPattern: string
    targetLengthMinutes: number
    estimatedRpmUsd: number
    dataRequirements: string[]
    chapterOutline: string[]
    remotionVisualIdeas: string[]
  }
> = {
  ten_k_backtest: {
    name: '$10,000 Invested — Decade Reality Check',
    hookPattern: 'If you put $10,000 into [TICKER] 10 years ago vs. the S&P 500 — here is what actually happened (including drawdowns).',
    targetLengthMinutes: 10,
    estimatedRpmUsd: 16,
    dataRequirements: ['10Y Yahoo adjclose', 'SPY benchmark', 'Max drawdown periods', 'Dividend reinvestment totals'],
    chapterOutline: [
      '00:00 The $10k Final Score & Surprise Drawdown',
      '01:30 Year-by-Year Wealth Race vs. S&P 500',
      '04:00 The 2 Turning Points That Drove 80% of Returns',
      '06:30 Valuation Today vs. Then (Can It Repeat?)',
      '08:30 Next-10Y Base/Bull/Bear Scenarios',
    ],
    remotionVisualIdeas: ['Animated split-line wealth race', 'Pain-index drawdown underwater chart', 'Interactive decade milestone pop-ups'],
  },
  wall_street_wrong: {
    name: 'Why Wall Street Is Wrong About [TICKER]',
    hookPattern: 'Analyst consensus says [BEAR/BULL VIEW] — the filings reveal a completely different story.',
    targetLengthMinutes: 11,
    estimatedRpmUsd: 18,
    dataRequirements: ['Analyst price targets & ratings', 'SEC 10-K/10-Q segments', 'Margin & FCF trend', 'Short interest / valuation corridor'],
    chapterOutline: [
      '00:00 The Consensus Narrative vs. Hard Filing Data',
      '02:00 What the Headlines Are Missing',
      '04:30 Unit Economics & Segment Proof',
      '07:00 Valuation Implied Expectations (Reverse DCF)',
      '09:30 Verdict: Opportunity or Value Trap?',
    ],
    remotionVisualIdeas: ['Split-screen myth vs. filing stamp card', 'Reverse-DCF slider gauge', 'Red-flag forensic checklist'],
  },
  hidden_monopoly: {
    name: 'The Quiet Monopoly Behind [INDUSTRY]',
    hookPattern: 'You use this company every day without knowing its name — and it controls [X]% of a critical bottleneck.',
    targetLengthMinutes: 13,
    estimatedRpmUsd: 19,
    dataRequirements: ['Market share evidence', 'ROIC vs. WACC', 'Gross margin stability', 'Switching cost / moat breakdown'],
    chapterOutline: [
      '00:00 The Invisible Bottleneck',
      '02:00 Value Chain Map (Where the Tollbooth Sits)',
      '05:00 Moat Proof: ROIC vs. WACC & Pricing Power',
      '08:00 Threats That Could Break the Monopoly',
      '10:30 Valuation Corridor & Fair Buy Zone',
    ],
    remotionVisualIdeas: ['Animated industry tollbooth flowchart', '10Y ROIC-spread moat bar chart', 'Margin fortress timeline'],
  },
  dividend_snowball: {
    name: 'The Dividend Snowball Stress Test',
    hookPattern: 'How fast does [TICKER] turn $25,000 into real passive income — and is the payout truly safe?',
    targetLengthMinutes: 10,
    estimatedRpmUsd: 17,
    dataRequirements: ['Dividend yield & 10Y growth', 'FCF payout ratio', 'Net debt / EBITDA', 'Buyback yield'],
    chapterOutline: [
      '00:00 Income Illusion vs. Real Yield-on-Cost',
      '02:00 10-Year Dividend & Buyback Track Record',
      '04:30 FCF Coverage & Balance Sheet Stress Test',
      '07:00 15-Year Snowball Compounding Simulation',
      '08:45 Entry Price & Margin of Safety',
    ],
    remotionVisualIdeas: ['Compounding snowball curve (Base vs. Reinvest)', 'FCF payout safety meter', 'Total shareholder yield stacked bars'],
  },
  bull_vs_bear: {
    name: 'Bull vs. Bear Steelman Tribunal',
    hookPattern: 'Two brutally honest cases for [TICKER]: the strongest bull argument vs. the strongest bear argument — scored by numbers.',
    targetLengthMinutes: 12,
    estimatedRpmUsd: 17,
    dataRequirements: ['Fundamental factsheet', 'Bear case risks from filings', 'Valuation multiples', 'Implied 5Y CAGR'],
    chapterOutline: [
      '00:00 The Core Debate in 45 Seconds',
      '01:30 The Steelman Bull Case (3 Proofs)',
      '04:30 The Steelman Bear Case (3 Risks)',
      '07:30 Numbers Judge Each Argument',
      '10:00 Final Asymmetric Risk/Reward Verdict',
    ],
    remotionVisualIdeas: ['Courtroom-style green/red split cards', 'Scoreboard tally advancing per proof', 'Asymmetry payoff matrix'],
  },
  crash_opportunity: {
    name: 'Down [X]% — Trap or Generational Dip?',
    hookPattern: '[TICKER] just dropped [X]% from its high. Using 5 hard quality checks, let us separate panic from structural damage.',
    targetLengthMinutes: 11,
    estimatedRpmUsd: 18,
    dataRequirements: ['Drawdown from 52W/ATH', 'Historical P/E & EV/EBITDA median', 'ROIC & margin trajectory', 'Insider buys / buybacks'],
    chapterOutline: [
      '00:00 Why the Stock Fell & Market Reaction',
      '02:00 Check 1–2: Structural vs. Temporary Pain',
      '05:00 Check 3–4: Balance Sheet & Cash Flow Floor',
      '07:30 Check 5: Insider Activity & Buyback Signal',
      '09:15 Buy Zone Verdict vs. Wait-and-See',
    ],
    remotionVisualIdeas: ['ATH drawdown ruler animation', 'Historical valuation band zoom', '5-point green/amber/red diagnostic grid'],
  },
  portfolio_audit: {
    name: 'Quality Portfolio Stress Test',
    hookPattern: 'Auditing a real [N]-stock compounder portfolio for hidden overlaps, valuation risk, and weakest links.',
    targetLengthMinutes: 14,
    estimatedRpmUsd: 20,
    dataRequirements: ['Portfolio weights', 'Sector exposure', 'Weighted P/E & ROIC', 'Valuation & risk signals'],
    chapterOutline: [
      '00:00 Portfolio Snapshot & Biggest Surprise',
      '02:00 Sector & Currency Concentration Check',
      '05:00 The 2 Biggest Overvaluation Risks',
      '08:00 The 3 Highest-Conviction Compounders',
      '11:30 Rebalancing Plan',
    ],
    remotionVisualIdeas: ['Animated portfolio donut & risk heatmap', 'Weighted valuation vs. S&P 500 bar', 'Tier-list sorting board'],
  },
}

export function baueDeterministischeTemplateBlueprints(
  outliers: VidiqOutlierVideo[],
): Omit<VidiqTemplateBlueprint, 'id' | 'status' | 'createdAt' | 'updatedAt'>[] {
  const buckets = new Map<string, VidiqOutlierVideo[]>()
  for (const o of outliers) {
    if (o.matchesExistingTemplate) continue
    if (o.formatCluster === 'other') continue
    if (!(o.formatCluster in BLUEPRINT_KATALOG)) continue
    const list = buckets.get(o.formatCluster) ?? []
    list.push(o)
    buckets.set(o.formatCluster, list)
  }

  const out: Omit<VidiqTemplateBlueprint, 'id' | 'status' | 'createdAt' | 'updatedAt'>[] = []
  for (const [cluster, videos] of buckets.entries()) {
    const spec = BLUEPRINT_KATALOG[cluster as keyof typeof BLUEPRINT_KATALOG]
    const mults = videos
      .map((v) => v.outlierMultiplier)
      .filter((m): m is number => typeof m === 'number' && Number.isFinite(m) && m > 0)
    const avgMult = mults.length ? round2(mults.reduce((a, b) => a + b, 0) / mults.length) : 1
    out.push({
      blueprintKey: cluster,
      name: spec.name,
      hookPattern: spec.hookPattern,
      targetLengthMinutes: spec.targetLengthMinutes,
      evidenceCount: videos.length,
      avgOutlierMultiplier: avgMult,
      estimatedRpmUsd: spec.estimatedRpmUsd,
      exampleVideoIds: videos.slice(0, 8).map((v) => v.videoId),
      dataRequirements: spec.dataRequirements,
      chapterOutline: spec.chapterOutline,
      remotionVisualIdeas: spec.remotionVisualIdeas,
    })
  }
  return out.sort((a, b) => b.avgOutlierMultiplier * Math.log2(b.evidenceCount + 1) - a.avgOutlierMultiplier * Math.log2(a.evidenceCount + 1))
}

// ---------------------------------------------------------------------------
// 4. Ticker-Extraktion mit strenger Stoppwort-Filterung
// ---------------------------------------------------------------------------

const TICKER_STOPPWOERTER = new Set([
  'THE', 'AND', 'FOR', 'NOT', 'BUT', 'YOU', 'ARE', 'ALL', 'ANY', 'CAN', 'HAS', 'HAD', 'WAS', 'OUT',
  'BUY', 'SELL', 'NOW', 'TOP', 'BEST', 'BIG', 'NEW', 'OLD', 'ONE', 'TWO', 'HOW', 'WHY', 'WHO', 'WHAT',
  'WHEN', 'THIS', 'THAT', 'WITH', 'FROM', 'YOUR', 'WILL', 'JUST', 'MORE', 'MOST', 'NEXT', 'LAST',
  'HIGH', 'LOW', 'DIP', 'CRASH', 'BOOM', 'BULL', 'BEAR', 'HOLD', 'WATCH', 'LIST', 'FREE', 'REAL',
  'CEO', 'CFO', 'COO', 'USA', 'USD', 'EUR', 'GBP', 'ETF', 'IPO', 'ATH', 'ROI', 'ROE', 'EPS', 'FCF',
  'DCF', 'SEC', 'FED', 'CPI', 'GDP', 'AI', 'IT', 'EV', 'PE', 'PS', 'VS', 'Q1', 'Q2', 'Q3', 'Q4',
  'YOY', 'QOQ', 'TTM', 'CAGR', 'ROIC', 'WACC', 'MOAT', 'DIV', 'STOCK', 'STOCKS', 'VALUE', 'CASH',
  'DEBT', 'RATE', 'RATES', 'YEAR', 'YEARS', 'TIME', 'GAME', 'HUGE', 'DOWN', 'UP', 'RISK', 'SAFE',
  'DEEP', 'DIVE', 'FULL', 'NEWS', 'HERE', 'STOP', 'WAIT', 'EVER', 'MUST', 'ZONE', 'FAST', 'ONLY',
  'LOOK', 'MAKE', 'MADE', 'OPEN', 'TEST', 'BEAT', 'MISS', 'CALL', 'PUTS', 'ZERO', 'WALL', 'GOLD',
])

export function extrahiereTickerAusText(text: string, knownTickers: string[] = []): string[] {
  const found = new Set<string>()
  const knownSet = new Set(
    knownTickers
      .map((t) => t.trim().toUpperCase().split('.')[0])
      .filter((t) => t.length >= 1 && t.length <= 6),
  )

  // 1) Explizite $TICKER-Mentions
  for (const m of text.matchAll(/\$([A-Z]{1,5})(?:\.[A-Z]{1,2})?\b/g)) {
    const t = m[1].toUpperCase()
    if (!TICKER_STOPPWOERTER.has(t)) found.add(t)
  }

  // 2) Bekannte Ticker als eigenständiges Wort (case-insensitive für bekannte Namen/Symbole >= 2 Zeichen)
  const upperText = text.toUpperCase()
  for (const kt of knownSet) {
    if (kt.length < 2 || TICKER_STOPPWOERTER.has(kt)) continue
    const re = new RegExp(`\\b${kt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)
    if (re.test(upperText)) found.add(kt)
  }

  // 3) In Klammern stehende Großbuchstaben-Ticker wie "Microsoft (MSFT)"
  for (const m of text.matchAll(/\(([A-Z]{1,5})(?:\.[A-Z]{1,2})?\)/g)) {
    const t = m[1].toUpperCase()
    if (!TICKER_STOPPWOERTER.has(t)) found.add(t)
  }

  // 4) Eindeutige Firmennamen/Aliase aus dem breiten Markt-Universum
  for (const mt of erkenneMarktTickerUeberFirmennamen(text)) {
    found.add(mt)
  }

  return [...found].slice(0, 8)
}

// ---------------------------------------------------------------------------
// 5. Defensive Parser für vidIQ-MCP-Antworten
// ---------------------------------------------------------------------------

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function asNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string') {
    const cleaned = v.replace(/[$,%\s,]/g, '')
    if (!cleaned) return null
    const n = Number(cleaned)
    return Number.isFinite(n) ? n : null
  }
  return null
}

function asString(v: unknown): string | null {
  if (typeof v === 'string') {
    const t = v.trim()
    return t || null
  }
  return null
}

function findArray(raw: unknown, keys: string[]): unknown[] {
  if (Array.isArray(raw)) return raw
  const rec = asRecord(raw)
  if (!rec) return []
  for (const k of keys) {
    const v = rec[k]
    if (Array.isArray(v)) return v
    const inner = asRecord(v)
    if (inner) {
      for (const ik of keys) {
        if (Array.isArray(inner[ik])) return inner[ik] as unknown[]
      }
    }
  }
  // Fallback: erstes Array in Werten
  for (const v of Object.values(rec)) {
    if (Array.isArray(v) && v.length > 0 && typeof v[0] === 'object') return v
  }
  return []
}

/**
 * Extrahiert strukturiertes JSON aus einer MCP `tools/call`-Antwort (`structuredContent`,
 * `content[{ type: 'text', text }]` oder direktem JSON-Objekt).
 */
export function extrahiereJsonAusMcpContent(result: unknown): unknown {
  const rec = asRecord(result)
  if (!rec) return result
  if (rec.structuredContent !== undefined && rec.structuredContent !== null) {
    return rec.structuredContent
  }
  if (Array.isArray(rec.content)) {
    const textParts = rec.content
      .map((item) => {
        const ir = asRecord(item)
        if (!ir) return ''
        if (ir.type === 'text' && typeof ir.text === 'string') return ir.text
        return ''
      })
      .filter(Boolean)
    const combined = textParts.join('\n').trim()
    if (!combined) return result
    // Direktes JSON versuchen
    try {
      return JSON.parse(combined)
    } catch {
      // Markdown-Codeblock ```json ... ```
      const fence = combined.match(/```(?:json)?\s*([\s\S]*?)```/i)
      if (fence?.[1]) {
        try {
          return JSON.parse(fence[1].trim())
        } catch {
          /* ignore */
        }
      }
      // JSON-Objekt/Array aus Mischtext ausschneiden
      const firstObj = combined.indexOf('{')
      const lastObj = combined.lastIndexOf('}')
      if (firstObj !== -1 && lastObj > firstObj) {
        try {
          return JSON.parse(combined.slice(firstObj, lastObj + 1))
        } catch {
          /* ignore */
        }
      }
      const firstArr = combined.indexOf('[')
      const lastArr = combined.lastIndexOf(']')
      if (firstArr !== -1 && lastArr > firstArr) {
        try {
          return JSON.parse(combined.slice(firstArr, lastArr + 1))
        } catch {
          /* ignore */
        }
      }
      return { text: combined }
    }
  }
  return result
}

export function parseVidiqBalance(raw: unknown): VidiqBalanceInfo {
  const rawRec = asRecord(raw)
  const widgetData = asRecord(asRecord(rawRec?._meta)?.widgetData)
  const data = extrahiereJsonAusMcpContent(raw)
  const rec = asRecord(data) ?? {}
  const nested = asRecord(rec.balance) ?? asRecord(rec.credits) ?? asRecord(rec.data) ?? rec

  let remaining =
    asNumber(nested.totalCredits) ??
    asNumber(widgetData?.totalCredits) ??
    asNumber(nested.renewableCredits) ??
    asNumber(widgetData?.renewableCredits) ??
    asNumber(nested.remaining) ??
    asNumber(nested.remaining_credits) ??
    asNumber(nested.remainingCredits) ??
    asNumber(nested.balance) ??
    asNumber(nested.credits_remaining) ??
    asNumber(nested.available) ??
    asNumber(rec.remaining_credits) ??
    asNumber(rec.balance)

  const monthlyLimit =
    asNumber(nested.maxRenewableCredits) ??
    asNumber(widgetData?.maxRenewableCredits) ??
    asNumber(nested.limit) ??
    asNumber(nested.monthly_limit) ??
    asNumber(nested.monthlyLimit) ??
    asNumber(nested.total) ??
    asNumber(nested.quota) ??
    asNumber(rec.monthly_limit)

  const renewableRemaining =
    asNumber(nested.renewableCredits) ?? asNumber(widgetData?.renewableCredits)

  let usedCredits =
    asNumber(nested.used) ??
    asNumber(nested.used_credits) ??
    asNumber(nested.usedCredits) ??
    asNumber(rec.used_credits)

  if (usedCredits === null && monthlyLimit !== null && renewableRemaining !== null) {
    usedCredits = Math.max(0, Math.floor(monthlyLimit - renewableRemaining))
  }

  if (remaining === null && typeof rec.text === 'string') {
    const m = rec.text.match(/(\d[\d,]*)\s*(?:credits?|remaining)/i)
    if (m?.[1]) remaining = asNumber(m[1])
  }

  return {
    remainingCredits: remaining !== null ? Math.max(0, Math.floor(remaining)) : null,
    monthlyLimit: monthlyLimit !== null ? Math.max(0, Math.floor(monthlyLimit)) : null,
    usedCredits: usedCredits !== null ? Math.max(0, Math.floor(usedCredits)) : null,
    planName:
      asString(widgetData?.planName) ??
      asString(nested.planName) ??
      asString(nested.plan) ??
      asString(nested.plan_name) ??
      asString(rec.plan) ??
      null,
    resetsAt:
      asString(nested.renewableResetsAt) ??
      asString(widgetData?.renewableResetsAt) ??
      asString(nested.resets_at) ??
      asString(nested.reset_at) ??
      asString(nested.resetsAt) ??
      null,
    raw: data,
    fetchedAt: new Date().toISOString(),
  }
}

function normalisiereTrend(raw: unknown): VidiqKeywordMetric['trendDirection'] {
  const s = String(raw ?? '').toLowerCase()
  if (/breakout|explod|surge|viral|spike/.test(s)) return 'breakout'
  if (/rising|up|grow|increas/.test(s)) return 'rising'
  if (/declin|down|fall|drop/.test(s)) return 'declining'
  if (/stable|flat|steady/.test(s)) return 'stable'
  return 'unknown'
}

function unwrapWidgetOrData(raw: unknown): unknown {
  const rawRec = asRecord(raw)
  const widget = asRecord(asRecord(rawRec?._meta)?.widgetData)
  if (widget && Object.keys(widget).length > 0) return widget
  return extrahiereJsonAusMcpContent(raw)
}

function growthPctToTrend(growthPct: number | null): VidiqKeywordMetric['trendDirection'] {
  if (growthPct === null || !Number.isFinite(growthPct)) return 'unknown'
  if (growthPct >= 25) return 'breakout'
  if (growthPct >= 5) return 'rising'
  if (growthPct <= -15) return 'declining'
  return 'stable'
}

export function parseVidiqKeywords(raw: unknown, fallbackSeed = ''): VidiqKeywordMetric[] {
  const data = unwrapWidgetOrData(raw)
  const rec = asRecord(data)
  const items = findArray(data, ['keywords', 'related_keywords', 'relatedKeywords', 'questions', 'results', 'items', 'data', 'suggestions'])
  const out: VidiqKeywordMetric[] = []
  const seen = new Set<string>()

  const pushEntry = (item: unknown) => {
    const r = asRecord(item)
    if (!r) {
      const s = asString(item)
      if (s && !seen.has(s.toLowerCase())) {
        seen.add(s.toLowerCase())
        out.push({
          keyword: s,
          searchVolume: null,
          competitionScore: null,
          overallScore: null,
          trendDirection: 'unknown',
          relatedKeywords: [],
        })
      }
      return
    }
    const kw = asString(r.keyword) ?? asString(r.term) ?? asString(r.query) ?? asString(r.name) ?? fallbackSeed
    if (!kw || seen.has(kw.toLowerCase())) return
    seen.add(kw.toLowerCase())
    const relatedRaw = r.related ?? r.related_keywords ?? r.relatedKeywords
    const relatedKeywords = Array.isArray(relatedRaw)
      ? relatedRaw.map((x) => (typeof x === 'string' ? x : asString(asRecord(x)?.keyword) ?? '')).filter(Boolean).slice(0, 12)
      : []

    // Wichtig: Im echten vidIQ-Schema ist `volume` ein 0..100 Score, NICHT das monatliche Suchvolumen!
    const monthlySearch =
      asNumber(r.estimatedMonthlySearch) ??
      asNumber(r.baselineMonthlySearches30d) ??
      asNumber(r.search_volume) ??
      asNumber(r.searchVolume) ??
      asNumber(r.monthly_volume) ??
      asNumber(r.estimated_monthly_search)

    const growthPct = asNumber(r.searchDemandGrowthPct) ?? asNumber(r.growthPct) ?? asNumber(r.growth_pct)
    const explicitTrend = normalisiereTrend(r.trend ?? r.trend_direction ?? r.trendDirection)
    const trendDirection = explicitTrend !== 'unknown' ? explicitTrend : growthPctToTrend(growthPct)

    out.push({
      keyword: kw,
      searchVolume: monthlySearch !== null ? Math.max(0, Math.round(monthlySearch)) : null,
      competitionScore:
        asNumber(r.competition) ??
        asNumber(r.competition_score) ??
        asNumber(r.competitionScore) ??
        asNumber(r.comp_score),
      overallScore:
        asNumber(r.overall) ??
        asNumber(r.overall_score) ??
        asNumber(r.overallScore) ??
        asNumber(r.score),
      trendDirection,
      searchDemandGrowthPct: growthPct !== null ? Math.round(growthPct * 10) / 10 : null,
      relatedKeywords,
      estimatedCpmUsd: asNumber(r.cpm) ?? asNumber(r.estimated_cpm) ?? asNumber(r.rpm),
    })
  }

  // Live-Schema: `seedKeyword` zuerst aufnehmen
  if (rec?.seedKeyword && typeof rec.seedKeyword === 'object') {
    pushEntry(rec.seedKeyword)
  } else if (
    rec &&
    (rec.estimatedMonthlySearch !== undefined ||
      rec.search_volume !== undefined ||
      rec.competition !== undefined ||
      rec.competition_score !== undefined)
  ) {
    pushEntry(rec)
  }
  for (const it of items) pushEntry(it)
  return out
}

export function parseVidiqOutliers(
  raw: unknown,
  knownTickers: string[] = [],
): VidiqOutlierVideo[] {
  const data = unwrapWidgetOrData(raw)
  const items = findArray(data, ['videos', 'outliers', 'results', 'items', 'data'])
  const now = new Date().toISOString()
  const out: VidiqOutlierVideo[] = []
  const seen = new Set<string>()

  for (const it of items) {
    const r = asRecord(it)
    if (!r) continue
    const videoId =
      asString(r.video_id) ??
      asString(r.videoId) ??
      asString(r.id) ??
      (asString(r.url)?.match(/[?&]v=([a-zA-Z0-9_-]{6,})/)?.[1] ?? null)
    const title = asString(r.videoTitle) ?? asString(r.title) ?? ''
    if (!videoId || !title || seen.has(videoId)) continue
    seen.add(videoId)

    const views = Math.max(0, Math.round(asNumber(r.viewCount) ?? asNumber(r.views) ?? asNumber(r.view_count) ?? 0))
    const avg = asNumber(r.channel_avg_views) ?? asNumber(r.channelAvgViews) ?? asNumber(r.avg_views) ?? asNumber(r.baseline_views)
    let mult =
      asNumber(r.breakoutScore) ??
      asNumber(r.outlier_score) ??
      asNumber(r.outlier_multiplier) ??
      asNumber(r.outlierMultiplier) ??
      asNumber(r.multiplier) ??
      asNumber(r.ratio)
    if ((mult === null || mult <= 0) && avg && avg > 0 && views > 0) {
      mult = round2(views / avg)
    }

    const rawPub = r.videoPublishedAt ?? r.published_at ?? r.publishedAt
    let publishedAt: string | null = null
    if (typeof rawPub === 'number' && Number.isFinite(rawPub) && rawPub > 0) {
      const ms = rawPub > 1e12 ? rawPub : rawPub * 1000
      publishedAt = new Date(ms).toISOString()
    } else {
      publishedAt = asString(rawPub)
    }

    const cls = klassifiziereOutlierFormat(title)
    out.push({
      videoId,
      channelId: asString(r.channel_id) ?? asString(r.channelId) ?? null,
      channelTitle: asString(r.channel_title) ?? asString(r.channelTitle) ?? asString(r.channel_name) ?? '',
      title,
      thumbnailUrl:
        asString(r.videoThumbnail) ??
        asString(r.thumbnail_url) ??
        asString(r.thumbnailUrl) ??
        asString(r.thumbnail) ??
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      publishedAt,
      views,
      channelAvgViews: avg !== null && avg > 0 ? Math.round(avg) : null,
      outlierMultiplier: mult !== null && mult > 0 ? round2(mult) : null,
      detectedTickers: extrahiereTickerAusText(title, knownTickers),
      formatCluster: cls.formatCluster,
      matchesExistingTemplate: cls.matchesExistingTemplate,
      transcriptSummary: null,
      commentPainPoints: [],
      changeHistory: [],
      rawJson: r,
      firstSeenAt: now,
      updatedAt: now,
    })
  }
  return out
}

export function parseVidiqTitleCandidates(raw: unknown): VidiqTitleCandidate[] {
  const data = extrahiereJsonAusMcpContent(raw)
  const items = findArray(data, ['titles', 'suggestions', 'ideas', 'results', 'items', 'data'])
  const out: VidiqTitleCandidate[] = []
  const seen = new Set<string>()
  for (const it of items) {
    if (typeof it === 'string') {
      const t = it.trim().slice(0, 100)
      if (t && !seen.has(t.toLowerCase())) {
        seen.add(t.toLowerCase())
        out.push({ title: t, score: null, source: 'vidiq_generated' })
      }
      continue
    }
    const r = asRecord(it)
    if (!r) continue
    const t = (asString(r.title) ?? asString(r.text) ?? asString(r.name) ?? '').slice(0, 100)
    if (!t || seen.has(t.toLowerCase())) continue
    seen.add(t.toLowerCase())
    out.push({
      title: t,
      score: asNumber(r.score) ?? asNumber(r.title_score) ?? asNumber(r.overall_score),
      source: 'vidiq_generated',
      verdict: asString(r.verdict) ?? asString(r.rating) ?? undefined,
      reasons: Array.isArray(r.reasons) ? r.reasons.map(String).slice(0, 4) : undefined,
    })
  }
  return out
}

export function parseVidiqTitleScore(raw: unknown): { score: number | null; verdict?: string; reasons: string[] } {
  const data = extrahiereJsonAusMcpContent(raw)
  const rec = asRecord(data) ?? {}
  const score =
    asNumber(rec.score) ??
    asNumber(rec.title_score) ??
    asNumber(rec.titleScore) ??
    asNumber(rec.overall_score) ??
    asNumber(asRecord(rec.result)?.score) ??
    null
  const reasonsRaw = rec.reasons ?? rec.feedback ?? rec.suggestions ?? rec.tips
  const reasons = Array.isArray(reasonsRaw)
    ? reasonsRaw.map((x) => (typeof x === 'string' ? x : asString(asRecord(x)?.message) ?? asString(asRecord(x)?.text) ?? '')).filter(Boolean).slice(0, 5)
    : []
  return {
    score: score !== null ? clamp(round2(score), 0, 100) : null,
    verdict: asString(rec.verdict) ?? asString(rec.rating) ?? undefined,
    reasons,
  }
}

export function parseVidiqThumbnails(raw: unknown): VidiqThumbnailBenchmark[] {
  const data = extrahiereJsonAusMcpContent(raw)
  const items = findArray(data, ['thumbnails', 'videos', 'results', 'items', 'data'])
  const out: VidiqThumbnailBenchmark[] = []
  const seen = new Set<string>()
  for (const it of items) {
    const r = asRecord(it)
    if (!r) continue
    const videoId = asString(r.video_id) ?? asString(r.videoId) ?? asString(r.id) ?? ''
    const url =
      asString(r.thumbnail_url) ??
      asString(r.thumbnailUrl) ??
      asString(r.image_url) ??
      asString(r.url) ??
      (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null)
    if (!url || seen.has(url)) continue
    seen.add(url)
    out.push({
      videoId: videoId || url.slice(-16),
      title: asString(r.title) ?? '',
      thumbnailUrl: url,
      channelTitle: asString(r.channel_title) ?? asString(r.channelTitle) ?? undefined,
      views: asNumber(r.views) ?? asNumber(r.view_count),
      outlierMultiplier: asNumber(r.outlier_score) ?? asNumber(r.outlier_multiplier) ?? asNumber(r.multiplier),
    })
  }
  return out.slice(0, 12)
}

export function parseVidiqThumbnailScore(raw: unknown): VidiqThumbnailScore {
  const data = extrahiereJsonAusMcpContent(raw)
  const rec = asRecord(data) ?? {}
  const score = asNumber(rec.score) ?? asNumber(rec.overall_score) ?? asNumber(rec.thumbnail_score) ?? null
  const strengths = Array.isArray(rec.strengths) ? rec.strengths.map(String).slice(0, 5) : []
  const improvements = Array.isArray(rec.improvements ?? rec.suggestions ?? rec.recommendations)
    ? ((rec.improvements ?? rec.suggestions ?? rec.recommendations) as unknown[]).map(String).slice(0, 5)
    : []
  return {
    score: score !== null ? clamp(round2(score), 0, 100) : null,
    summary: asString(rec.summary) ?? asString(rec.feedback) ?? asString(rec.text) ?? '',
    strengths,
    improvements,
    raw: data,
  }
}

export function parseVidiqCommentInsights(raw: unknown): string[] {
  const data = extrahiereJsonAusMcpContent(raw)
  const rec = asRecord(data)
  const listCandidates = [
    ...findArray(data, ['questions', 'themes', 'insights', 'pain_points', 'topics', 'comments', 'results', 'items']),
  ]
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of listCandidates) {
    let text = ''
    if (typeof item === 'string') text = item.trim()
    else {
      const r = asRecord(item)
      text =
        asString(r?.question) ??
        asString(r?.theme) ??
        asString(r?.summary) ??
        asString(r?.insight) ??
        asString(r?.text) ??
        asString(r?.comment) ??
        ''
    }
    const clean = text.replace(/\s+/g, ' ').trim().slice(0, 220)
    if (clean.length < 8 || seen.has(clean.toLowerCase())) continue
    seen.add(clean.toLowerCase())
    out.push(clean)
    if (out.length >= 10) break
  }
  if (!out.length && typeof rec?.text === 'string') {
    for (const line of rec.text.split(/\r?\n/)) {
      const clean = line.replace(/^[-*•\d.)\s]+/, '').trim().slice(0, 220)
      if (clean.length >= 12 && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase())
        out.push(clean)
        if (out.length >= 8) break
      }
    }
  }
  return out
}

export function parseVidiqChannels(raw: unknown): VidiqCompetitorChannel[] {
  const data = extrahiereJsonAusMcpContent(raw)
  const items = findArray(data, ['channels', 'competitors', 'results', 'items', 'data'])
  const now = new Date().toISOString()
  const out: VidiqCompetitorChannel[] = []
  const seen = new Set<string>()
  for (const it of items) {
    const r = asRecord(it)
    if (!r) continue
    const channelId = asString(r.channel_id) ?? asString(r.channelId) ?? asString(r.id) ?? ''
    if (!channelId || seen.has(channelId)) continue
    seen.add(channelId)
    out.push({
      channelId,
      channelTitle: asString(r.channel_title) ?? asString(r.channelTitle) ?? asString(r.title) ?? asString(r.name) ?? channelId,
      channelHandle: asString(r.handle) ?? asString(r.custom_url) ?? asString(r.channel_handle) ?? null,
      subscriberCount: asNumber(r.subscribers) ?? asNumber(r.subscriber_count) ?? asNumber(r.subscriberCount),
      avgViews: asNumber(r.avg_views) ?? asNumber(r.avgViews) ?? asNumber(r.average_views),
      nicheTag: asString(r.niche) ?? asString(r.category) ?? null,
      active: true,
      lastScannedAt: null,
      metaJson: r,
      createdAt: now,
    })
  }
  return out
}

// ---------------------------------------------------------------------------
// 6. Parser für Power-Tools (View Forecast, Best Time, Social Buzz, Wins)
// ---------------------------------------------------------------------------

const DAY_EN_TO_DE: Record<string, string> = {
  monday: 'Montag',
  mon: 'Montag',
  montag: 'Montag',
  tuesday: 'Dienstag',
  tue: 'Dienstag',
  dienstag: 'Dienstag',
  wednesday: 'Mittwoch',
  wed: 'Mittwoch',
  mittwoch: 'Mittwoch',
  thursday: 'Donnerstag',
  thu: 'Donnerstag',
  donnerstag: 'Donnerstag',
  friday: 'Freitag',
  fri: 'Freitag',
  freitag: 'Freitag',
  saturday: 'Samstag',
  sat: 'Samstag',
  samstag: 'Samstag',
  sunday: 'Sonntag',
  sun: 'Sonntag',
  sonntag: 'Sonntag',
}

function dayToDe(raw: string): string {
  const k = raw.trim().toLowerCase()
  return DAY_EN_TO_DE[k] ?? raw.trim()
}

function padHour(h: number): string {
  const clamped = Math.max(0, Math.min(23, Math.floor(h)))
  return `${String(clamped).padStart(2, '0')}:00`
}

function parseCompactCount(val: string | undefined): number | null {
  if (!val) return null
  const clean = val.replace(/,/g, '').trim().toUpperCase()
  const mult = clean.endsWith('M') ? 1_000_000 : clean.endsWith('K') ? 1_000 : 1
  const num = Number(clean.replace(/[KM]$/, ''))
  return Number.isFinite(num) ? Math.round(num * mult) : null
}

export function parseVidiqViewForecast(raw: unknown): VidiqViewForecast {
  const outer = asRecord(unwrapWidgetOrData(raw)) ?? {}
  // Async `vidiq_job_poll` legt das Ergebnis unter `result` ab
  const rec = asRecord(outer.result) ?? outer
  const nested =
    asRecord(rec.forecast) ??
    asRecord(rec.prediction) ??
    asRecord(rec.views) ??
    asRecord(rec.estimate) ??
    rec

  let medianViews =
    asNumber(nested.median_views) ??
    asNumber(nested.medianViews) ??
    asNumber(nested.median) ??
    asNumber(nested.expected_views) ??
    asNumber(nested.expectedViews) ??
    asNumber(nested.predicted_views) ??
    asNumber(nested.predictedViews) ??
    asNumber(rec.medianViews) ??
    null

  let lowViews =
    asNumber(nested.low_views) ??
    asNumber(nested.lowViews) ??
    asNumber(nested.low) ??
    asNumber(nested.min) ??
    asNumber(nested.p10) ??
    asNumber(nested.p25) ??
    null

  let highViews =
    asNumber(nested.high_views) ??
    asNumber(nested.highViews) ??
    asNumber(nested.high) ??
    asNumber(nested.max) ??
    asNumber(nested.p90) ??
    asNumber(nested.p75) ??
    null

  const summary =
    asString(rec.summary) ?? asString(nested.summary) ?? asString(rec.explanation) ?? asString(rec.text) ?? ''

  // Fallback-Extraktion aus echtem vidIQ-Markdown-Summary
  if (medianViews === null && summary) {
    const m = summary.match(/about\s+([\d,.]+[KkMm]?)\s+views/i)
    medianViews = parseCompactCount(m?.[1])
  }
  if ((lowViews === null || highViews === null) && summary) {
    const rm = summary.match(/range\s+([\d,.]+[KkMm]?)\s+to\s+([\d,.]+[KkMm]?)/i)
    if (rm) {
      if (lowViews === null) lowViews = parseCompactCount(rm[1])
      if (highViews === null) highViews = parseCompactCount(rm[2])
    }
  }

  const recommendationsRaw =
    rec.recommendations ??
    rec.suggestions ??
    rec.improvements ??
    rec.tips ??
    rec.actions ??
    nested.recommendations ??
    []

  const recommendations: string[] = []
  if (Array.isArray(recommendationsRaw)) {
    for (const item of recommendationsRaw) {
      if (typeof item === 'string' && item.trim()) {
        recommendations.push(item.trim().slice(0, 240))
      } else {
        const ir = asRecord(item)
        const txt =
          asString(ir?.suggestion) ??
          asString(ir?.recommendation) ??
          asString(ir?.action) ??
          asString(ir?.message) ??
          asString(ir?.title) ??
          asString(ir?.text)
        if (txt) recommendations.push(txt.slice(0, 240))
      }
      if (recommendations.length >= 6) break
    }
  }

  if (recommendations.length === 0 && summary) {
    const fixSection = summary.match(/fix first:\*\*\s*([\s\S]*?)(?:\n\n|\*\*working|$)/i)?.[1]
    if (fixSection) {
      for (const line of fixSection.split(/\r?\n/)) {
        const cleaned = line.replace(/^\d+\.\s*/, '').replace(/\*\*/g, '').trim()
        if (cleaned.length >= 10) recommendations.push(cleaned.slice(0, 240))
        if (recommendations.length >= 4) break
      }
    }
  }

  return {
    medianViews: medianViews !== null ? Math.max(0, Math.round(medianViews)) : null,
    lowViews: lowViews !== null ? Math.max(0, Math.round(lowViews)) : null,
    highViews: highViews !== null ? Math.max(0, Math.round(highViews)) : null,
    confidence: asString(rec.confidence) ?? asString(nested.confidence) ?? asString(rec.rating) ?? null,
    summary,
    recommendations,
    raw: rec,
  }
}

export function parseVidiqBestTimes(raw: unknown, timezoneOffsetMinutes = 60): VidiqBestTimesResult {
  const data = unwrapWidgetOrData(raw)
  const rec = asRecord(data) ?? {}
  const topSlots: VidiqBestTimeSlot[] = []
  const recommendedByDay: Record<string, string> = {}
  let summary = asString(rec.summary) ?? asString(rec.recommendation) ?? asString(rec.text) ?? ''

  // Live-Schema: `formats: [{ format: 'long', basis, topHours: [{ day, time }], bestDays, heatmap }]`
  const formatsArr = Array.isArray(rec.formats) ? rec.formats : []
  const longFmt =
    formatsArr.map(asRecord).find((f) => f && String(f.format ?? '').toLowerCase() === 'long') ??
    asRecord(formatsArr[0])

  if (longFmt) {
    if (!summary && asString(longFmt.basis)) summary = asString(longFmt.basis) ?? ''
    const topHours = Array.isArray(longFmt.topHours) ? longFmt.topHours : []
    for (let i = 0; i < topHours.length; i++) {
      const th = asRecord(topHours[i])
      if (!th) continue
      const dayRaw = asString(th.day) ?? ''
      const timeStr = asString(th.time) ?? ''
      const m = timeStr.match(/(\d{1,2}):(\d{2})/)
      if (!dayRaw || !m) continue
      const hourNum = Number(m[1])
      const wochentagDe = dayToDe(dayRaw)
      const timeLabel = `${String(hourNum).padStart(2, '0')}:${m[2]}`
      topSlots.push({ day: dayRaw, wochentagDe, hour: hourNum, timeLabel, score: topHours.length - i })
      if (!recommendedByDay[wochentagDe]) {
        recommendedByDay[wochentagDe] = timeLabel
      }
    }
  }

  // Fallback auf ältere/flachere Formate
  if (topSlots.length === 0) {
    const slotsRaw = findArray(data, [
      'recommended',
      'best_times',
      'bestTimes',
      'top_slots',
      'topSlots',
      'slots',
      'recommendations',
      'days',
    ])
    for (const item of slotsRaw) {
      const r = asRecord(item)
      if (!r) continue
      const dayRaw = asString(r.day) ?? asString(r.day_of_week) ?? asString(r.dayOfWeek) ?? asString(r.weekday) ?? ''
      if (!dayRaw) continue
      const wochentagDe = dayToDe(dayRaw)
      let hourNum =
        asNumber(r.hour) ??
        asNumber(r.hour_of_day) ??
        asNumber(r.hourOfDay) ??
        asNumber(r.local_hour) ??
        null
      if (hourNum === null) {
        const timeStr = asString(r.time) ?? asString(r.label) ?? ''
        const m = timeStr.match(/(\d{1,2}):\d{2}/)
        if (m?.[1]) hourNum = Number(m[1])
      }
      if (hourNum === null || !Number.isFinite(hourNum)) continue
      const score = asNumber(r.score) ?? asNumber(r.multiplier) ?? asNumber(r.performance) ?? asNumber(r.avg_views) ?? null
      const timeLabel = padHour(hourNum)
      topSlots.push({ day: dayRaw, wochentagDe, hour: Math.floor(hourNum), timeLabel, score })
      if (!recommendedByDay[wochentagDe]) recommendedByDay[wochentagDe] = timeLabel
    }
    topSlots.sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
  }

  const byDayObj = asRecord(rec.best_by_day ?? rec.byDay ?? rec.recommendedByDay)
  if (byDayObj) {
    for (const [dayKey, val] of Object.entries(byDayObj)) {
      const de = dayToDe(dayKey)
      if (typeof val === 'number') {
        recommendedByDay[de] = padHour(val)
      } else if (typeof val === 'string' && /\d{1,2}:\d{2}/.test(val)) {
        recommendedByDay[de] = val.slice(0, 5)
      } else if (asRecord(val)) {
        const h = asNumber(asRecord(val)?.hour)
        if (h !== null) recommendedByDay[de] = padHour(h)
      }
    }
  }

  return {
    timezoneOffsetMinutes,
    topSlots: topSlots.slice(0, 14),
    recommendedByDay,
    summary,
    raw: data,
  }
}

export function parseVidiqSocialPosts(
  raw: unknown,
  platform: 'reddit' | 'x',
  knownTickers: string[] = [],
): VidiqSocialTrendPost[] {
  const data = unwrapWidgetOrData(raw)
  const items = findArray(data, ['posts', 'tweets', 'results', 'items', 'data'])
  const out: VidiqSocialTrendPost[] = []
  const seen = new Set<string>()

  for (const it of items) {
    const r = asRecord(it)
    if (!r) continue
    const id = asString(r.id) ?? asString(r.post_id) ?? asString(r.tweet_id) ?? asString(r.url) ?? ''
    const title = (asString(r.title) ?? asString(r.text) ?? asString(r.content) ?? asString(r.body) ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 260)
    const bodySnippet = (asString(r.text) ?? asString(r.body) ?? '').slice(0, 400)
    if (!title || (id && seen.has(id))) continue
    if (id) seen.add(id)

    const communityOrAuthor =
      platform === 'reddit'
        ? asString(r.subreddit) ?? asString(r.author) ?? 'reddit'
        : asString(r.handle) ?? asString(r.username) ?? asString(r.author) ?? 'x'

    const scoreOrViews = Math.max(
      0,
      Math.round(
        platform === 'reddit'
          ? asNumber(r.score) ?? asNumber(r.upvotes) ?? asNumber(r.ups) ?? 0
          : asNumber(r.views) ?? asNumber(r.view_count) ?? asNumber(r.likes) ?? 0,
      ),
    )

    const commentsOrReplies = Math.max(
      0,
      Math.round(
        asNumber(r.num_comments) ??
          asNumber(r.comment_count) ??
          asNumber(r.commentCount) ??
          asNumber(r.reply_count) ??
          asNumber(r.replyCount) ??
          asNumber(r.comments) ??
          0,
      ),
    )

    const rawUrl = asString(r.url) ?? asString(r.permalink) ?? null
    const url =
      rawUrl && rawUrl.startsWith('/') && platform === 'reddit'
        ? `https://www.reddit.com${rawUrl}`
        : rawUrl

    out.push({
      platform,
      id: id || `${platform}-${out.length}`,
      title,
      url,
      communityOrAuthor,
      scoreOrViews,
      commentsOrReplies,
      detectedTickers: extrahiereTickerAusText(`${title} ${bodySnippet}`, knownTickers),
      publishedAt: asString(r.created_at) ?? asString(r.published_at) ?? asString(r.createdAt) ?? null,
    })
  }
  return out
}

export function berechneSocialBuzzByTicker(posts: VidiqSocialTrendPost[]): VidiqSocialBuzzSummary {
  const tickerCounts: Record<string, { mentions: number; engagement: number; sampleTitle: string }> = {}
  for (const p of posts) {
    const engagement = p.scoreOrViews + p.commentsOrReplies * 5
    for (const tk of p.detectedTickers) {
      const existing = tickerCounts[tk]
      if (!existing) {
        tickerCounts[tk] = { mentions: 1, engagement, sampleTitle: p.title }
      } else {
        existing.mentions += 1
        existing.engagement += engagement
      }
    }
  }
  return { posts, tickerCounts }
}

export function parseVidiqTitleThumbnailWins(raw: unknown): VidiqTitleThumbnailWin[] {
  const data = unwrapWidgetOrData(raw)
  const items = findArray(data, ['changes', 'wins', 'videos', 'results', 'items', 'data'])
  const out: VidiqTitleThumbnailWin[] = []
  const seen = new Set<string>()

  for (const it of items) {
    const r = asRecord(it)
    if (!r) continue
    const videoId = asString(r.video_id) ?? asString(r.videoId) ?? asString(r.id) ?? ''
    const title = asString(r.new_title) ?? asString(r.newTitle) ?? asString(r.videoTitle) ?? asString(r.title) ?? ''
    if (!videoId || !title || seen.has(videoId)) continue
    seen.add(videoId)

    const vphBefore = asNumber(r.vph_before) ?? asNumber(r.vphBefore) ?? null
    const vphAfter = asNumber(r.vph_after) ?? asNumber(r.vphAfter) ?? asNumber(r.vph) ?? null
    let viewsRatio = asNumber(r.views_ratio) ?? asNumber(r.viewsRatio) ?? asNumber(r.lift) ?? asNumber(r.ratio) ?? null
    if (viewsRatio === null && vphBefore && vphBefore > 0 && vphAfter && vphAfter > 0) {
      viewsRatio = round2(vphAfter / vphBefore)
    }

    out.push({
      videoId,
      title,
      oldTitle: asString(r.old_title) ?? asString(r.oldTitle) ?? asString(r.previous_title) ?? null,
      channelTitle: asString(r.channel_title) ?? asString(r.channelTitle) ?? asString(r.channel_name) ?? '',
      thumbnailUrl:
        asString(r.new_thumbnail_url) ??
        asString(r.newThumbnailUrl) ??
        asString(r.thumbnail_url) ??
        asString(r.thumbnailUrl) ??
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      viewsRatio: viewsRatio !== null ? round2(viewsRatio) : null,
      vphBefore: vphBefore !== null ? round2(vphBefore) : null,
      vphAfter: vphAfter !== null ? round2(vphAfter) : null,
      changeType: asString(r.change_type) ?? asString(r.changeType) ?? null,
      takeaway: asString(r.junkReason) ?? asString(r.takeaway) ?? null,
    })
  }
  return out
}

// ---------------------------------------------------------------------------
// 8. Earnings-Attention-Score (15 Stamm-Aktien) & Smart Pinned Comment
// ---------------------------------------------------------------------------

export function berechneEarningsAttentionScore(input: {
  earningsSearchVolume: number | null
  growthPct: number | null
  competitionScore: number | null
  matchingOutlierCount: number
  maxOutlierBreakout?: number | null
  questionCount: number
}): number {
  let volScore = 0
  if (typeof input.earningsSearchVolume === 'number' && input.earningsSearchVolume > 0) {
    const v = clamp(input.earningsSearchVolume, 100, 150_000)
    volScore = ((Math.log10(v) - 2) / (Math.log10(150_000) - 2)) * 35
  }
  let growthScore = 6
  if (typeof input.growthPct === 'number' && Number.isFinite(input.growthPct)) {
    growthScore = clamp(8 + input.growthPct * 0.25, 0, 20)
  }
  let compScore = 10
  if (typeof input.competitionScore === 'number' && Number.isFinite(input.competitionScore)) {
    compScore = ((100 - clamp(input.competitionScore, 0, 100)) / 100) * 20
  }
  let outlierScore = 0
  if (input.matchingOutlierCount > 0) {
    const mult = Math.max(1, input.maxOutlierBreakout ?? 2)
    outlierScore = clamp(input.matchingOutlierCount * 4 + (mult - 1) * 2, 0, 15)
  }
  const questionScore = clamp(input.questionCount * 2, 0, 10)
  return round2(clamp(volScore + growthScore + compScore + outlierScore + questionScore, 0, 100))
}

export function baueSmartPinnedComment(input: {
  ticker: string
  tickerB?: string | null
  companyName?: string
  template?: string
  topQuestion?: string | null
}): string {
  const t = input.ticker.trim().toUpperCase()
  const tb = input.tickerB?.trim().toUpperCase()
  const name = input.companyName?.trim() || t
  if (input.topQuestion && input.topQuestion.trim().length >= 12) {
    return `Biggest viewer question on $${t}: "${input.topQuestion.trim().slice(0, 140)}" — Where do you stand? Drop your thesis or buy zone below!`
  }
  if (input.template === 'aktienduell' && tb) {
    return `If you could only hold ONE of $${t} or $${tb} for the next 10 years, which one wins — and at what valuation would you add? Let me know below!`
  }
  if (input.template === 'quarterly_earnings') {
    return `What was your biggest takeaway from ${name}'s ($${t}) earnings — justified reaction or overreaction? Comment your view below!`
  }
  return `Are you buying, holding, or waiting for a pullback on ${name} ($${t})? Drop your fair-value target below — I read every comment!`
}

// ---------------------------------------------------------------------------
// 7. Adaptives Channel-Fit-Signal (eigene YouTube Analytics, 0 Extra-Credits)
// ---------------------------------------------------------------------------

function calcMedian(nums: number[]): number {
  const valid = nums.filter((n) => Number.isFinite(n)).sort((a, b) => a - b)
  if (!valid.length) return 0
  const mid = Math.floor(valid.length / 2)
  return valid.length % 2 === 0 ? (valid[mid - 1] + valid[mid]) / 2 : valid[mid]
}

function browseSuggestedSharePct(
  trafficSources: Array<{ sourceType?: string; sharePct?: number }> | undefined,
): number {
  if (!Array.isArray(trafficSources) || trafficSources.length === 0) return 0
  let sum = 0
  for (const s of trafficSources) {
    const t = String(s.sourceType ?? '').toUpperCase()
    if (
      t === 'SUBSCRIBER' ||
      t === 'RELATED_VIDEO' ||
      t === 'BROWSE_FEATURES' ||
      t === 'SUGGESTED'
    ) {
      sum += typeof s.sharePct === 'number' && Number.isFinite(s.sharePct) ? s.sharePct : 0
    }
  }
  return round2(clamp(sum, 0, 100))
}

function mapVideoToTemplateKey(item: VideoWithLatestSnapshot): VidiqTemplateKey | null {
  const title = item.video.title.toLowerCase()
  if (/\b(top\s*5|5\s+stocks|five stocks|buy zone)\b/i.test(title)) return 'top5'
  if (item.video.videoType === 'deep_dive') return 'aktienanalyse'
  if (item.video.videoType === 'duel') return 'aktienduell'
  if (item.video.videoType === 'earnings') return 'quarterly_earnings'
  return null
}

function relativeLiftRatio(value: number, baseline: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(baseline) || baseline <= 0) return 0
  return clamp((value - baseline) / baseline, -0.6, 0.8)
}

export function baueKanalFitProfilAusAnalytics(
  items: VideoWithLatestSnapshot[],
  knownTickers: string[] = [],
  nowMs = Date.now(),
): VidiqChannelFitProfile {
  const qualified = items.filter((it) => it.latestSnapshot?.analysisStatus === 'qualified')

  const viewsList = qualified.map((it) => it.latestSnapshot!.views)
  const watchList = qualified.map((it) => it.latestSnapshot!.averageViewPercentage)
  const subList = qualified.map((it) => it.latestSnapshot!.subConversionRate)
  const browseList = qualified.map((it) => browseSuggestedSharePct(it.latestSnapshot!.trafficSources))

  const channelMedianViews = round2(calcMedian(viewsList))
  const channelMedianAvgViewPct = round2(calcMedian(watchList))
  const channelMedianSubConversionRate = round2(calcMedian(subList))
  const channelMedianBrowseSuggestedPct = round2(calcMedian(browseList))

  const buckets = new Map<VidiqTemplateKey, VideoWithLatestSnapshot[]>()
  for (const it of qualified) {
    const tpl = mapVideoToTemplateKey(it)
    if (!tpl) continue
    const arr = buckets.get(tpl) ?? []
    arr.push(it)
    buckets.set(tpl, arr)
  }

  const byFormat: Record<string, VidiqFormatChannelStats> = {}
  const templates: VidiqTemplateKey[] = ['aktienanalyse', 'aktienduell', 'quarterly_earnings', 'top5']
  for (const tpl of templates) {
    const list = buckets.get(tpl) ?? []
    const sampleSize = list.length
    const medianViews = round2(calcMedian(list.map((x) => x.latestSnapshot!.views)))
    const medianAvgViewPct = round2(calcMedian(list.map((x) => x.latestSnapshot!.averageViewPercentage)))
    const medianSubConversionRate = round2(calcMedian(list.map((x) => x.latestSnapshot!.subConversionRate)))
    const medianBrowseSuggestedPct = round2(
      calcMedian(list.map((x) => browseSuggestedSharePct(x.latestSnapshot!.trafficSources))),
    )
    const watchtimeLiftPct =
      channelMedianAvgViewPct > 0
        ? round2(((medianAvgViewPct - channelMedianAvgViewPct) / channelMedianAvgViewPct) * 100)
        : 0

    // Hartes Mindest-Stichproben-Gate: unter 3 qualifizierten Videos -> Gewicht 0 (Explore-Modus!)
    let formatDelta = 0
    const isQualifiedSample = sampleSize >= 3
    if (isQualifiedSample) {
      const watchLift = relativeLiftRatio(medianAvgViewPct, channelMedianAvgViewPct)
      const subLift = relativeLiftRatio(medianSubConversionRate, channelMedianSubConversionRate)
      const browseLift = relativeLiftRatio(medianBrowseSuggestedPct, channelMedianBrowseSuggestedPct)
      const combined = watchLift * 0.5 + subLift * 0.3 + browseLift * 0.2
      formatDelta = round2(clamp(combined * 16, -5, 8))
    }

    byFormat[tpl] = {
      template: tpl,
      sampleSize,
      qualified: isQualifiedSample,
      medianViews,
      medianAvgViewPct,
      medianSubConversionRate,
      medianBrowseSuggestedPct,
      formatDelta,
      watchtimeLiftPct,
    }
  }

  const tickerHistory: Record<string, VidiqTickerHistoryEntry> = {}
  for (const it of qualified) {
    const snap = it.latestSnapshot!
    const text = `${it.video.title} ${(it.video.tags ?? []).join(' ')}`
    const tickers = extrahiereTickerAusText(text, knownTickers)
    const pubMs = Date.parse(it.video.publishedAt)
    const daysAgo = Number.isFinite(pubMs) ? Math.max(0, Math.round((nowMs - pubMs) / (24 * 3600 * 1000))) : 999
    const isTopPerformer =
      qualified.length >= 3 &&
      channelMedianViews > 0 &&
      snap.views >= channelMedianViews * 1.25 &&
      snap.averageViewPercentage >= channelMedianAvgViewPct * 0.95

    for (const tk of tickers) {
      const prev = tickerHistory[tk]
      if (!prev || daysAgo < prev.daysAgo) {
        tickerHistory[tk] = {
          ticker: tk,
          lastVideoId: it.video.videoId,
          lastTitle: it.video.title,
          daysAgo,
          views: snap.views,
          avgViewPct: snap.averageViewPercentage,
          isTopPerformer,
        }
      }
    }
  }

  return {
    totalVideos: items.length,
    qualifiedVideos: qualified.length,
    channelMedianViews,
    channelMedianAvgViewPct,
    channelMedianSubConversionRate,
    channelMedianBrowseSuggestedPct,
    byFormat,
    tickerHistory,
  }
}

export function berechneChannelFitDelta(
  profile: VidiqChannelFitProfile | null | undefined,
  input: { template: VidiqTemplateKey; ticker: string; tickerB?: string | null },
): VidiqChannelFitDecision {
  if (!profile || profile.qualifiedVideos === 0) {
    return {
      totalDelta: 0,
      formatDelta: 0,
      sequelBonus: 0,
      mode: 'explore',
      sampleSize: 0,
      reason: 'Zu wenig Kanaldaten (<3 qualifizierte Videos) — rein marktgetrieben.',
    }
  }

  const fmt = profile.byFormat[input.template]
  const sampleSize = fmt?.sampleSize ?? 0
  const formatDelta = fmt?.qualified ? fmt.formatDelta : 0

  const baseA = input.ticker.trim().toUpperCase().split('.')[0]
  const baseB = input.tickerB ? input.tickerB.trim().toUpperCase().split('.')[0] : null
  const histA = profile.tickerHistory[baseA]
  const histB = baseB ? profile.tickerHistory[baseB] : undefined
  const sequelHit = [histA, histB].find((h) => h && h.isTopPerformer && h.daysAgo >= 90) ?? null
  const sequelBonus = sequelHit ? 6 : 0

  const totalDelta = round2(clamp(formatDelta + sequelBonus, -5, 10))
  const parts: string[] = []
  let mode: VidiqChannelFitDecision['mode'] = 'explore'

  if (fmt?.qualified) {
    mode = 'active'
    const sign = formatDelta >= 0 ? '+' : ''
    const liftSign = fmt.watchtimeLiftPct >= 0 ? '+' : ''
    parts.push(`Format ${input.template} (${sampleSize} Videos, Watchtime ${liftSign}${fmt.watchtimeLiftPct}% vs. Schnitt → ${sign}${formatDelta} Pkt).`)
  } else {
    parts.push(`Explore-Modus für ${input.template} (${sampleSize}/3 qualifizierte Videos — kein Format-Bias).`)
  }

  if (sequelHit) {
    mode = 'active'
    parts.push(`Sequel-Bonus +6: ${sequelHit.ticker} war vor ${sequelHit.daysAgo} Tagen ein Top-Performer (${sequelHit.views} Views).`)
  }

  return {
    totalDelta,
    formatDelta,
    sequelBonus,
    mode,
    sampleSize,
    reason: parts.join(' '),
  }
}

// ---------------------------------------------------------------------------
// 9. Deterministische Batch-Deduplizierung (verhindert Postgres ON CONFLICT Fehler)
// ---------------------------------------------------------------------------

/**
 * Dedupliziert beliebige Batch-Items anhand eines Schlüssels (leere Keys werden verworfen).
 * Der erste Eintrag je Key bleibt erhalten.
 */
export function dedupliziereNachSchluessel<T>(items: T[], getKey: (item: T) => string): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const item of items) {
    const key = getKey(item).trim()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

/**
 * Dedupliziert Outlier-Videos streng nach `videoId` und führt bei Kollisionen
 * (z. B. aus mehreren parallelen `vidiq_outliers` / `vidiq_trending_videos` Queries)
 * die jeweils stärkeren Kennzahlen und Ticker-Treffer deterministisch zusammen.
 */
export function dedupliziereVidiqOutliers(outliers: VidiqOutlierVideo[]): VidiqOutlierVideo[] {
  const map = new Map<string, VidiqOutlierVideo>()
  for (const o of outliers) {
    const id = o.videoId.trim()
    if (!id) continue
    const prev = map.get(id)
    if (!prev) {
      map.set(id, {
        ...o,
        videoId: id,
        detectedTickers: [...new Set(o.detectedTickers.map((t) => t.trim().toUpperCase()).filter(Boolean))],
      })
      continue
    }
    const bestMult =
      prev.outlierMultiplier !== null && o.outlierMultiplier !== null
        ? Math.max(prev.outlierMultiplier, o.outlierMultiplier)
        : (prev.outlierMultiplier ?? o.outlierMultiplier)
    const mergedTickers = [
      ...new Set([
        ...prev.detectedTickers.map((t) => t.trim().toUpperCase()).filter(Boolean),
        ...o.detectedTickers.map((t) => t.trim().toUpperCase()).filter(Boolean),
      ]),
    ]
    map.set(id, {
      ...prev,
      channelId: prev.channelId || o.channelId,
      channelTitle: prev.channelTitle || o.channelTitle,
      title: prev.title || o.title,
      thumbnailUrl: prev.thumbnailUrl || o.thumbnailUrl,
      publishedAt: prev.publishedAt || o.publishedAt,
      views: Math.max(prev.views, o.views),
      channelAvgViews: prev.channelAvgViews ?? o.channelAvgViews,
      outlierMultiplier: bestMult,
      detectedTickers: mergedTickers,
      formatCluster: prev.formatCluster !== 'other' ? prev.formatCluster : o.formatCluster,
      matchesExistingTemplate: prev.matchesExistingTemplate ?? o.matchesExistingTemplate,
    })
  }
  return [...map.values()]
}

// ---------------------------------------------------------------------------
// 10. Defensive Parser für vidIQ KI-Thumbnail-Generierung / Refinement
// ---------------------------------------------------------------------------

/**
 * Extrahiert `imageUrl`, optionalen `score` (0..100) und `feedback` aus einer
 * `vidiq_generate_thumbnail`- oder `vidiq_refine_thumbnail`-Antwort (auch aus `vidiq_job_poll`).
 */
export function parseVidiqGeneratedThumbnail(raw: unknown): VidiqAiThumbnailResult | null {
  const rawRec = asRecord(raw)
  const metaWidget = asRecord(asRecord(rawRec?._meta)?.widgetData)
  const data = extrahiereJsonAusMcpContent(raw)
  const dataRec = asRecord(data)
  const candidates = [
    asRecord(dataRec?.result),
    asRecord(dataRec?.thumbnail),
    asRecord(dataRec?.data),
    dataRec,
    asRecord(metaWidget?.result),
    asRecord(metaWidget?.thumbnail),
    metaWidget,
    asRecord(rawRec?.result),
    rawRec,
  ].filter((c): c is Record<string, unknown> => Boolean(c))

  let imageUrl: string | null = null
  let score: number | null = null
  let feedback = ''

  for (const c of candidates) {
    if (!imageUrl) {
      for (const k of ['imageUrl', 'image_url', 'thumbnailUrl', 'thumbnail_url', 'url']) {
        const val = c[k]
        if (typeof val === 'string' && /^https:\/\//i.test(val.trim())) {
          imageUrl = val.trim()
          break
        }
      }
    }
    if (score === null) {
      const sc = asNumber(c.score) ?? asNumber(c.selfScore) ?? asNumber(c.self_score)
      if (sc !== null && sc >= 0 && sc <= 100) score = Math.round(sc)
    }
    if (!feedback) {
      const fb =
        asString(c.feedback) ??
        asString(c.summary) ??
        asString(c.message) ??
        asString(c.critique)
      if (fb) feedback = fb.slice(0, 600)
    }
  }

  if (!imageUrl) return null
  return { imageUrl, score, feedback }
}

// ---------------------------------------------------------------------------
// 11. YouTube-Autocomplete-Parser & Optimaler 500-Zeichen-SEO-Tag-Packer
// ---------------------------------------------------------------------------

/**
 * Extrahiert YouTube-Autocomplete-Suchphrasen aus `vidiq_channel_analytics_extended`
 * (`report: 'search_suggestions'`).
 */
export function parseVidiqSearchSuggestions(raw: unknown): string[] {
  const data = unwrapWidgetOrData(raw)
  const out: string[] = []
  const seen = new Set<string>()
  const push = (val: unknown) => {
    const s =
      typeof val === 'string'
        ? val.trim()
        : asString(asRecord(val)?.query) ??
          asString(asRecord(val)?.keyword) ??
          asString(asRecord(val)?.suggestion) ??
          asString(asRecord(val)?.text) ??
          asString(asRecord(val)?.question)
    if (!s) return
    const cleaned = s.replace(/\s+/g, ' ').trim()
    if (cleaned.length < 2 || cleaned.length > 65) return
    const key = cleaned.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    out.push(cleaned)
  }

  const arr = findArray(data, ['suggestions', 'questions', 'keywords', 'queries', 'results', 'items', 'data'])
  for (const item of arr) push(item)

  const rec = asRecord(data)
  if (rec) {
    for (const key of ['suggestions', 'questions', 'expanded', 'related']) {
      if (Array.isArray(rec[key])) {
        for (const item of rec[key] as unknown[]) push(item)
      }
    }
  }
  return out.slice(0, 30)
}

const FINANCE_TAG_RE =
  /\b(stock|stocks|share|shares|invest|investing|valuation|moat|earnings|dividend|buy|sell|forecast|analysis|price|target|roic|wacc|dcf|guidance|revenue|margin|growth|market|etf|portfolio|compounder|fundamental|fair value|intrinsic|vs|versus|q[1-4]|20\d{2})\b/i

function scoreKeywordOpportunity(k: VidiqKeywordMetric): number {
  const overall = (k.overallScore ?? 0) * 1.5
  const vol = Math.log10(Math.max(10, k.searchVolume ?? 10)) * 12
  const lowComp = (100 - clamp(k.competitionScore ?? 55, 0, 100)) * 0.4
  const trendBonus = k.trendDirection === 'breakout' ? 20 : k.trendDirection === 'rising' ? 12 : 0
  return overall + vol + lowComp + trendBonus
}

/**
 * Baut optimal gepackte YouTube SEO-Tags (bis 500 Zeichen / 30 Tags) in strenger Prioritätsreihenfolge:
 * 1) Kern-Anker (Primary Keyword, Ticker, Firmennamen, Duell-/Format-Phrasen)
 * 2) vidIQ-Keywords sortiert nach Opportunity-Score (Volumen + niedriger Wettbewerb + Trend)
 * 3) Live YouTube-Autocomplete-Suchphrasen
 * 4) Generische `baseTags` nur als Nachrücker für verbleibenden Platz
 */
export function baueOptimierteVidiqSeoTags(input: {
  ticker: string
  tickerB?: string | null
  companyName?: string
  companyNameB?: string | null
  contextType: string
  primaryKeyword: string
  keywords: VidiqKeywordMetric[]
  autocompleteSuggestions?: string[]
  baseTags?: string[]
}): string[] {
  const t = input.ticker.trim().toUpperCase()
  const tBase = t.split('.')[0]
  const tb = input.tickerB?.trim().toUpperCase() || null
  const tbBase = tb ? tb.split('.')[0] : null
  const nameA = (input.companyName || '').replace(/\b(Inc\.?|Corp\.?|Corporation|Ltd\.?|PLC|S\.A\.?|N\.V\.?|AG|SE)\b/gi, '').trim()
  const nameB = (input.companyNameB || '').replace(/\b(Inc\.?|Corp\.?|Corporation|Ltd\.?|PLC|S\.A\.?|N\.V\.?|AG|SE)\b/gi, '').trim()

  const anchorTerms = [
    tBase.toLowerCase(),
    ...(tbBase ? [tbBase.toLowerCase()] : []),
    ...(nameA && nameA.length >= 2 ? [nameA.toLowerCase()] : []),
    ...(nameB && nameB.length >= 2 ? [nameB.toLowerCase()] : []),
  ]

  const isRelevantTag = (raw: string): boolean => {
    const s = raw.trim()
    if (s.length < 2 || s.length > 60) return false
    const lower = s.toLowerCase()
    if (anchorTerms.some((a) => a && lower.includes(a))) return true
    return FINANCE_TAG_RE.test(lower)
  }

  // Tier 1: Exakte Kern-Anker
  const tier1: string[] = []
  if (input.primaryKeyword.trim()) tier1.push(input.primaryKeyword.trim())
  if (input.contextType === 'aktienduell' && tbBase) {
    tier1.push(`${tBase} vs ${tbBase}`, `${tBase} vs ${tbBase} stock`)
    if (nameA && nameB && nameA.toUpperCase() !== tBase && nameB.toUpperCase() !== tbBase) {
      tier1.push(`${nameA} vs ${nameB}`, `${nameA} vs ${nameB} stock`)
    }
    tier1.push(`${tBase} stock`, `${tbBase} stock`)
    if (nameA && nameA.toUpperCase() !== tBase) tier1.push(`${nameA} stock`)
    if (nameB && nameB.toUpperCase() !== tbBase) tier1.push(`${nameB} stock`)
    tier1.push('which stock is a better buy')
  } else if (input.contextType === 'quarterly_earnings') {
    if (nameA && nameA.toUpperCase() !== tBase) tier1.push(`${nameA} earnings`, `${nameA} stock`)
    tier1.push(`${tBase} earnings`, `${tBase} stock`)
    if (nameA && nameA.toUpperCase() !== tBase) tier1.push(`${nameA} stock analysis`)
    tier1.push('earnings analysis')
  } else if (input.contextType === 'top5') {
    tier1.push('best stocks to buy now', 'top 5 stocks to buy', 'wide moat stocks', 'quality investing')
    if (tBase && tBase !== 'STOCK' && tBase !== 'TOP 5') tier1.push(`${tBase} stock`)
  } else {
    if (nameA && nameA.toUpperCase() !== tBase) tier1.push(`${nameA} stock analysis`, `${nameA} stock`)
    tier1.push(`${tBase} stock analysis`, `${tBase} stock`)
    if (nameA && nameA.toUpperCase() !== tBase) tier1.push(`${nameA} valuation`)
    tier1.push(`${tBase} valuation`)
  }

  // Tier 2: vidIQ Keywords sortiert nach Opportunity-Score
  const rankedKws = [...input.keywords].sort((a, b) => scoreKeywordOpportunity(b) - scoreKeywordOpportunity(a))
  const tier2: string[] = []
  for (const k of rankedKws) {
    if (isRelevantTag(k.keyword)) tier2.push(k.keyword)
  }
  for (const k of rankedKws) {
    for (const rel of k.relatedKeywords) {
      if (isRelevantTag(rel)) tier2.push(rel)
    }
  }

  // Tier 3: Live YouTube-Autocomplete Suggestions
  const tier3 = (input.autocompleteSuggestions ?? []).filter(isRelevantTag)

  // Tier 4: Bisherige / generische Base-Tags nur als Nachrücker
  const tier4 = (input.baseTags ?? []).filter((bt) => bt.trim().length >= 2 && bt.trim().length <= 60)

  // WICHTIG: als 2. Argument an `tagsZusammen` übergeben, damit exakt Tier 1 -> 2 -> 3 -> 4 priorisiert wird!
  return tagsZusammen([], [...tier1, ...tier2, ...tier3, ...tier4])
}
