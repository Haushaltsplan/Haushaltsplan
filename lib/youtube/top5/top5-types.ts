/**
 * Zentrale Typen für das „Top 5 Wide-Moat Stocks in the Buy Zone“-Format (~12 Min., 7 Kapitel).
 * - Manuelle Auswahl von 5 Aktien im Countdown `#5 → #1` inkl. optionalem persönlichen Kommentar.
 * - Strikt OHNE Hintergrundmusik (100 % Clean Voice, ElevenLabs `eleven_v4`).
 * - YPP-Schutz: 5 unterschiedliche visuelle Linsen & Eröffnungswinkel gegen repetitiven Listen-Content.
 * Browser- & Remotion-sicher (kein `server-only`, kein `node:*`).
 */

export const TOP5_FPS = 30
export const TOP5_WIDTH = 1920
export const TOP5_HEIGHT = 1080
export const TOP5_STANDARD_TEMPO: 1 | 1.1 | 1.12 = 1.1

export function resolveTop5Tempo(tempo?: number | null): 1 | 1.1 | 1.12 {
  if (tempo === 1) return 1
  if (tempo === 1.12) return 1.12
  return TOP5_STANDARD_TEMPO
}

export const TOP5_WORT_BUDGET = {
  gesamtMin: 1450,
  gesamtMax: 1850,
  zielMinutenMin: 11,
  zielMinutenMax: 13,
} as const

export const TOP5_KAPITEL_IDS = [
  'ch01_hook',
  'ch02_stock5',
  'ch03_stock4',
  'ch04_stock3',
  'ch05_stock2',
  'ch06_stock1',
  'ch07_comparison',
] as const

export type Top5KapitelId = (typeof TOP5_KAPITEL_IDS)[number]
export type Top5Rank = 5 | 4 | 3 | 2 | 1

export type Top5KapitelSpec = {
  id: Top5KapitelId
  nummer: 1 | 2 | 3 | 4 | 5 | 6 | 7
  rank: Top5Rank | null
  titel: string
  zielZeit: string
  zielWoerterMin: number
  zielWoerterMax: number
}

export const TOP5_KAPITEL_SPECS: readonly Top5KapitelSpec[] = [
  { id: 'ch01_hook', nummer: 1, rank: null, titel: '5 Wide-Moat Stocks · Overview', zielZeit: '00:00 – 00:40', zielWoerterMin: 75, zielWoerterMax: 110 },
  { id: 'ch02_stock5', nummer: 2, rank: 5, titel: 'Rank #5', zielZeit: '00:40 – 02:55', zielWoerterMin: 240, zielWoerterMax: 295 },
  { id: 'ch03_stock4', nummer: 3, rank: 4, titel: 'Rank #4', zielZeit: '02:55 – 05:10', zielWoerterMin: 240, zielWoerterMax: 295 },
  { id: 'ch04_stock3', nummer: 4, rank: 3, titel: 'Rank #3', zielZeit: '05:10 – 07:25', zielWoerterMin: 240, zielWoerterMax: 295 },
  { id: 'ch05_stock2', nummer: 5, rank: 2, titel: 'Rank #2', zielZeit: '07:25 – 09:40', zielWoerterMin: 240, zielWoerterMax: 295 },
  { id: 'ch06_stock1', nummer: 6, rank: 1, titel: 'Rank #1 · Top Conviction', zielZeit: '09:40 – 11:55', zielWoerterMin: 245, zielWoerterMax: 300 },
  { id: 'ch07_comparison', nummer: 7, rank: null, titel: 'All 5 Compared & Buy Zones', zielZeit: '11:55 – 12:55', zielWoerterMin: 110, zielWoerterMax: 155 },
] as const

export const TOP5_MOAT_VISUAL_VARIANTS = [
  'roic_wacc',
  'margin_power',
  'fcf_compounding',
  'revenue_scale',
  'moat_pillars',
] as const

export type Top5MoatVisualVariant = (typeof TOP5_MOAT_VISUAL_VARIANTS)[number]

export const TOP5_OPENING_ANGLES = [
  'drawdown_shock',
  'market_fear',
  'metric_contrast',
  'historical_parallel',
  'valuation_gap',
] as const

export type Top5OpeningAngle = (typeof TOP5_OPENING_ANGLES)[number]

export type Top5VisualType =
  | 'hook_grid'
  | 'drawdown_bear_case'
  | 'moat_deep_dive'
  | 'valuation_buy_zone'
  | 'verdict_bridge'
  | 'comparison_matrix'

export type Top5BuyZoneStatus = 'Deep Value' | 'Buy Zone' | 'Fair Value' | 'Watchlist'

export type Top5StockInput = {
  rank: Top5Rank
  ticker: string
  isin?: string
  firmenname?: string
  userNote?: string
}

export type Top5PricePoint = {
  date: string
  close: number
  drawdownPct: number
}

export type Top5AnnualMetric = {
  year: number
  revenueUsdM: number | null
  operatingMarginPct: number | null
  fcfMarginPct: number | null
  roicPct: number | null
  isEstimate: boolean
}

export type Top5MoatPillar = {
  id: 'pricing_power' | 'barriers_to_replication' | 'switching_costs' | 'market_control'
  label: string
  score: number
  note: string
}

export type Top5ValuationSummary = {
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
}

export type Top5StockData = {
  rank: Top5Rank
  ticker: string
  companyName: string
  brandColor: string
  currency: string
  sector: string
  industry: string
  currentPrice: number
  high52w: number
  drawdownPct: number
  peakDate: string | null
  marketCapUsdM: number | null
  logoUrl: string | null
  owned: boolean | null
  userNote: string
  moatVisualVariant: Top5MoatVisualVariant
  openingAngle: Top5OpeningAngle
  priceSeries1y: Top5PricePoint[]
  bearCaseSummary: string
  moatScore: number
  moatVerdict: 'Wide' | 'Narrow' | 'None'
  moatPillars: Top5MoatPillar[]
  moatArguments: string[]
  keyRisk: string
  secEvidenceQuote: string
  sourceLabel: string
  revCagr5yPct: number | null
  roicPct: number | null
  waccPct: number
  grossMarginPct: number | null
  operatingMarginPct: number | null
  fcfMarginPct: number | null
  netDebtToEbitda: number | null
  annualSeries: Top5AnnualMetric[]
  valuation: Top5ValuationSummary
  verifiedSecKpis?: import('@/lib/portfolio-analyse/sec-company-kpis-summary').SecKpiYoutubeBlock | null
}

export type Top5Fact = {
  id: string
  label: string
  value: number | null
  text: string
  unit: string
}

export type Top5ComparisonData = {
  schemaVersion: 1
  loadedAt: string
  themeNote: string
  /** Sortiert in Countdown-Reihenfolge: #5, #4, #3, #2, #1 */
  stocks: Top5StockData[]
  maxDrawdownPct: number
  minDrawdownPct: number
  warnings: string[]
  facts: Record<string, Top5Fact>
}

export type Top5WordTiming = {
  text: string
  startMs: number
  endMs: number
}

export type Top5VisualBeat = {
  id: string
  anchorPhrase: string
  visualType: Top5VisualType
  focusTarget?: string | null
  highlightBadge?: string | null
}

export type Top5ChapterPlan = {
  id: Top5KapitelId
  nummer: 1 | 2 | 3 | 4 | 5 | 6 | 7
  rank: Top5Rank | null
  titel: string
  targetWords: [number, number]
  wordCount: number
  scriptText: string
  displayText?: string
  ttsText: string
  textHash: string | null
  audioPath: string | null
  audioStoragePath?: string | null
  tempoApplied?: number
  durationMs: number | null
  wordTimings: Top5WordTiming[]
  beats: Top5VisualBeat[]
  faktIds: string[]
  warnings?: string[]
}

export type Top5VideoPlan = {
  schemaVersion: 1
  mode: 'top5_buy_zone'
  projectId: string
  kanalName: string
  kanalLogoUrl: string | null
  generatedAt: string
  updatedAt: string
  /** Musik ist für dieses Format dauerhaft deaktiviert (100 % Clean Voice). */
  musicEnabled: false
  uiSfxEnabled?: boolean
  uiSfxGainDb?: number
  wiedergabeTempo?: 1 | 1.1 | 1.12
  singleChapterPreview?: boolean
  customAngle?: string
  comparison: Top5ComparisonData
  chapters: Top5ChapterPlan[]
  youtubeChapters: { timestamp: string; title: string }[]
  youtubeMeta: {
    title: string
    titleOptions?: string[]
    description: string
    pinnedComment?: string
    tags: string[]
    privacy: 'private' | 'unlisted' | 'public'
  }
  /** Pre-Voice-Critic Prüfbericht (Agent 3, vor ElevenLabs-Vertonung). */
  criticReport?: import('@/lib/youtube/top5/top5-critic-logik').Top5CriticReport | null
}
