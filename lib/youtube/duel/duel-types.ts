/**
 * Zentrale Typen für den eigenständigen „Head-to-Head Stock Duels“-Videomodus (`Ticker A` vs. `Ticker B`).
 * Ziel-Laufzeit: 12–13 Minuten (striktes Wort-Budget: 1.550–1.750 englische Wörter).
 * Browser- & Remotion-sicher (kein `server-only`, kein `node:*`).
 */
import type { SecKpiYoutubeBlock } from '@/lib/portfolio-analyse/sec-company-kpis-summary'

export const DUEL_FPS = 30
export const DUEL_WIDTH = 1920
export const DUEL_HEIGHT = 1080
export const DUEL_CHAPTER_GAP_MS = 400
/** Dauerhafter Standard für Stock-Duel-Exporte (identisch zu Aktienanalyse). Takes bleiben 1.0. */
export const DUEL_STANDARD_TEMPO: 1 | 1.1 | 1.12 = 1.1

export function resolveDuelTempo(tempo?: number | null): 1 | 1.1 | 1.12 {
  if (tempo === 1) return 1
  if (tempo === 1.12) return 1.12
  return DUEL_STANDARD_TEMPO
}

export const DUEL_COLOR_A = '#38BDF8' // Cyan / Blau für Ticker A
export const DUEL_COLOR_B = '#F59E0B' // Amber / Gold für Ticker B

export const DUEL_WORT_BUDGET = {
  gesamtMin: 1350,
  gesamtMax: 1560,
  zielMinutenMin: 10,
  zielMinutenMax: 12,
} as const

export const DUEL_KAPITEL_IDS = [
  'ch01_reality_check',
  'ch02_business_model',
  'ch03_moat_edge',
  'ch04_growth_profitability',
  'ch05_capital_balance',
  'ch06_valuation_corridor',
  'ch07_scorecard_verdict',
] as const

export type DuelKapitelId = (typeof DUEL_KAPITEL_IDS)[number]

export type DuelKapitelSpec = {
  id: DuelKapitelId
  nummer: 1 | 2 | 3 | 4 | 5 | 6 | 7
  titel: string
  zielZeit: string
  zielWoerterMin: number
  zielWoerterMax: number
}

export const DUEL_KAPITEL_SPECS: readonly DuelKapitelSpec[] = [
  { id: 'ch01_reality_check', nummer: 1, titel: 'The 10-Year Reality Check', zielZeit: '00:00 – 00:38', zielWoerterMin: 75, zielWoerterMax: 95 },
  { id: 'ch02_business_model', nummer: 2, titel: 'How They Make Money', zielZeit: '00:38 – 02:15', zielWoerterMin: 200, zielWoerterMax: 230 },
  { id: 'ch03_moat_edge', nummer: 3, titel: 'Moat & Competitive Edge', zielZeit: '02:15 – 04:05', zielWoerterMin: 225, zielWoerterMax: 255 },
  { id: 'ch04_growth_profitability', nummer: 4, titel: 'Growth & Profitability Showdown', zielZeit: '04:05 – 05:30', zielWoerterMin: 180, zielWoerterMax: 210 },
  { id: 'ch05_capital_balance', nummer: 5, titel: 'Capital Efficiency & Balance Sheet', zielZeit: '05:30 – 06:35', zielWoerterMin: 135, zielWoerterMax: 165 },
  { id: 'ch06_valuation_corridor', nummer: 6, titel: 'Valuation & 5-Year Return Corridor', zielZeit: '06:35 – 08:45', zielWoerterMin: 275, zielWoerterMax: 310 },
  { id: 'ch07_scorecard_verdict', nummer: 7, titel: 'Dual Scorecard & Final Verdict', zielZeit: '08:45 – 10:55', zielWoerterMin: 260, zielWoerterMax: 295 },
] as const

export type DuelVisualType =
  | 'backtest_10y_overlay'
  | 'return_attribution'
  | 'segment_donuts_split'
  | 'filing_insight_footer'
  | 'moat_comparison_cards'
  | 'growth_cagr_parallel'
  | 'margins_fcf_parallel'
  | 'forensic_quality_check'
  | 'roic_wacc_panels'
  | 'balance_capital_split'
  | 'valuation_corridor_stacked'
  | 'implied_cagr_5y'
  | 'dual_scorecard_table'
  | 'investor_fit_guardrails'

export type DuelVisualBeat = {
  id: string
  /** Exakte kurze Phrase aus `scriptText` in chronologischer Reihenfolge. */
  anchorPhrase: string
  visualType: DuelVisualType
  /** Konkreter Fokus (z. B. 'ticker_a', 'ticker_b', 'attribution', 'open_loop', 'filing_insight', 'margins', 'forensic', 'roic', 'balance', 'forward_pe', 'ev_ebitda', 'implied_5y', 'scorecard', 'guardrails'). */
  focusTarget?: string | null
  highlightBadge?: string | null
  dimOthers?: boolean
}

export type DuelWordTiming = {
  text: string
  startMs: number
  endMs: number
}

export type DuelFact = {
  id: string
  label: string
  value: number | null
  text: string
  unit: string
}

export type DuelGroundingStatus = 'verified' | 'deterministic_kpi' | 'unverified'

export type DuelGroundedQuote = {
  headline: string
  detail: string
  evidenceQuote: string
  sourceLabel: string
  groundingStatus: DuelGroundingStatus
}

export type DuelMoatPillarId =
  | 'pricing_power'
  | 'barriers_to_replication'
  | 'switching_costs'
  | 'market_control'

export type DuelMoatPillar = {
  id: DuelMoatPillarId
  label: string
  score: number
  note: string
}

export type DuelSegmentSlice = {
  name: string
  sharePct: number
  revenueUsdM: number | null
  growthPct: number | null
  operatingMarginPct: number | null
}

export type DuelAnnualPoint = {
  year: number
  revenueUsdM: number | null
  operatingMarginPct: number | null
  netMarginPct: number | null
  fcfUsdM: number | null
  fcfMarginPct: number | null
  roicPct: number | null
  isEstimate: boolean
}

export type DuelValuationBand = {
  id: 'forward_pe' | 'ev_ebitda'
  label: string
  current: number | null
  tenYearMedian: number | null
  p25: number | null
  p75: number | null
  deltaVsMedianPct: number | null
  isDiscounted: boolean | null
  series: { year: number; value: number }[]
}

export type DuelImplied5y = {
  baseCagrPct: number
  bullCagrPct: number
  baseExitMultiple: number
  bullExitMultiple: number
  currentMultiple: number
  multipleBasisLabel: string
  growthCagrPct: number
  growthSource: string
  divYieldPct: number
}

export type DuelScoreCategoryId = 'moat' | 'growth' | 'profitability' | 'capital' | 'valuation'

export type DuelScoreCategory = {
  id: DuelScoreCategoryId
  label: string
  score: number
  maxScore: 20
  metricSummary: string
}

export type DuelBacktestSummary = {
  endUsd: number
  totalReturnPct: number
  cagrPct: number
  priceOnlyCagrPct: number | null
  dividendContributionPp: number | null
  earningsCagr10yPct: number | null
  multipleExpansionPp: number | null
  maxDrawdown: {
    peakDate: string
    troughDate: string
    pct: number
    troughIndex: number
  } | null
}

export type DuelPeerSimilarity =
  | 'near_identical_duopoly'
  | 'direct_peers'
  | 'adjacent_competitors'
  | 'different_models'

export type DuelAnalysisDirectives = {
  userNotes?: string
  excludeGrossMargin?: boolean
}

export type DuelCompanyData = {
  ticker: string
  companyName: string
  brandColor?: string
  currency: string
  sector: string
  industry: string
  currentPrice: number
  marketCapUsdM: number | null
  logoUrl: string | null
  owned: boolean | null
  backtest: DuelBacktestSummary
  businessModel: {
    revenueModelTag: 'Recurring' | 'Transactional' | 'Hybrid'
    summary: string
    segments: DuelSegmentSlice[]
    filingInsight: DuelGroundedQuote
  }
  moat: {
    averageScore: number
    verdict: 'Wide' | 'Narrow' | 'None'
    pillars: DuelMoatPillar[]
    edgeSummary: string
    evidenceQuote: string
    sourceLabel: string
    groundingStatus: DuelGroundingStatus
  }
  growthProfitability: {
    revCagr5yPct: number | null
    revCagr10yPct: number | null
    epsCagr5yPct: number | null
    epsCagr10yPct: number | null
    consensusGrowth2yPct: number | null
    grossMarginPct: number | null
    operatingMarginPct: number | null
    netMarginPct: number | null
    fcfMarginPct: number | null
    fcfConversionPct: number | null
    capexPctOfRev: number | null
    capexYoYPct: number | null
    sbcPctOfRev: number | null
    shareCountCagrPct: number | null
    oneTimeAnomalyNote: string | null
    anomalyEvidenceQuote: string | null
    anomalySourceLabel: string | null
    anomalyGroundingStatus: DuelGroundingStatus
    series: DuelAnnualPoint[]
  }
  capitalBalance: {
    roicPct: number | null
    waccPct: number
    valueSpreadPp: number | null
    roicSeries: { year: number; roicPct: number }[]
    netDebtUsdM: number
    totalDebtUsdM: number
    cashUsdM: number
    ebitdaTtmUsdM: number | null
    netDebtToEbitda: number | null
    interestCoverage: number | null
    buybacksTtmM: number | null
    dividendsPaidTtmM: number | null
    dividendYieldPct: number | null
    capexTtmM: number | null
    capitalAllocationSummary: string
  }
  valuation: {
    forwardPe: DuelValuationBand
    evEbitda: DuelValuationBand
    implied5y: DuelImplied5y | null
  }
  scorecard100: {
    total: number
    categories: DuelScoreCategory[]
  }
  guardrail: {
    chooseIf: string
    thesisHoldsIf: string
    exitTriggerIf: string
    evidenceQuote: string
    sourceLabel: string
    groundingStatus: DuelGroundingStatus
  }
  verifiedSecKpis?: SecKpiYoutubeBlock | null
  currentCatalyst?: {
    headline: string
    positiveImpact: string
    negativeImpact: string
    sourceLabel: string
  } | null
}

export type DuelBacktestPoint = {
  date: string
  stockAUsd: number
  stockBUsd: number
  spyUsd: number | null
}

export type DuelComparisonData = {
  schemaVersion: 1
  loadedAt: string
  years: number
  startDate: string
  endDate: string
  backtestPoints: DuelBacktestPoint[]
  spyEndUsd: number | null
  spyCagrPct: number | null
  companyA: DuelCompanyData
  companyB: DuelCompanyData
  competitiveOverlapNote: string
  scorecardDeltaAminusB: number
  winnerTicker: string | 'TIE'
  directives?: DuelAnalysisDirectives
  moatCalibrationNote?: string
  warnings: string[]
  facts: Record<string, DuelFact>
}

export type DuelChapterPlan = {
  id: DuelKapitelId
  nummer: 1 | 2 | 3 | 4 | 5 | 6 | 7
  titel: string
  targetWords: [number, number]
  wordCount: number
  scriptText: string
  /** Bereinigter Anzeigetext ohne Audio-Tags / SSML (Remotion, Captions & Beat-Matching). */
  displayText?: string
  ttsText: string
  textHash: string | null
  /** Relativer Pfad zur gecachten MP3 (z. B. audio/ch01-<hash>.mp3) oder blob:-URL im Browser. */
  audioPath: string | null
  /** Dauerhafter Supabase-Storage-Pfad (damit Stimmen nach Reload/Redeploy erhalten bleiben). */
  audioStoragePath?: string | null
  /** Wenn Audio bereits per FFmpeg `atempo` beschleunigt wurde, spielt Remotion mit 1.0x ab. */
  tempoApplied?: number
  durationMs: number | null
  wordTimings: DuelWordTiming[]
  beats: DuelVisualBeat[]
  faktIds: string[]
  warnings?: string[]
}

export type DuelMusicTrackEntry = {
  trackId: string
  stimmung: 'spannung' | 'treibend' | 'nachdenklich' | 'warm' | 'ernst'
  pfad: string
  url?: string
}

export type DuelVideoPlan = {
  schemaVersion: 1
  mode: 'stock_duel'
  projectId: string
  tickerA: string
  tickerB: string
  companyAName: string
  companyBName: string
  colorA: string
  colorB: string
  kanalName: string
  kanalLogoUrl: string | null
  generatedAt: string
  updatedAt: string
  backgroundMusicSrc?: string | null
  /** Per-Kapitel-Musikbetten aus der geteilten ElevenLabs-Bibliothek (wie bei Aktienanalyse). */
  musicTracks?: Partial<Record<DuelKapitelId, DuelMusicTrackEntry>>
  openLoopQuestion?: string
  customAngle?: string
  approvedChapters?: DuelKapitelId[]
  activeChapterId?: DuelKapitelId
  musicEnabled?: boolean
  musicVolume?: number
  /** Rotierender Hook-Typ (A/B/C) gegen sich wiederholende Video-Einstiege. */
  hookVariant?: 'A' | 'B' | 'C'
  /** Optionale dezente UI-Soundeffekte (-26..-20 dB) auf Szenenwechseln (KEINE Musik). */
  uiSfxEnabled?: boolean
  uiSfxGainDb?: number
  /** Export-/Vorschau-Tempo: 1 = normal, 1.1 = etwas knapper (Stimme+Bild). ElevenLabs-Takes bleiben 1.0. */
  wiedergabeTempo?: 1 | 1.1 | 1.12
  singleChapterPreview?: boolean
  /** Template-Version für Analytics-A/B-Tracking (z. B. `duel_v3_hook_depth_visual`). */
  templateVersion?: string
  /** Kennzeichnet, ob ein aktiver Midroll-/Valuation-CTA im Video gerendert wird. */
  hasMidrollCta?: boolean
  comparison: DuelComparisonData
  chapters: DuelChapterPlan[]
  youtubeChapters: { timestamp: string; title: string }[]
  youtubeMeta: {
    title: string
    titleOptions?: string[]
    description: string
    pinnedComment?: string
    tags: string[]
    privacy: 'private' | 'unlisted' | 'public'
  }
}
