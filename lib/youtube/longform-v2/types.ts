/**
 * Zentrale Typen für die 15-Minuten High-End Aktienanalyse-Pipeline (GEMINI.md).
 * 100 % allgemeingültig für jede beliebige S&P 500 / Nasdaq 100 Aktie.
 */

export const HIGHEND_FPS = 30
export const HIGHEND_WIDTH = 1920
export const HIGHEND_HEIGHT = 1080
export const CHAPTER_GAP_MS = 400

export const KAPITEL_IDS = [
  'ch01_reality_check',
  'ch02_business_model',
  'ch03_economic_moat',
  'ch04_cash_machine',
  'ch05_capital_allocation',
  'ch06_valuation_corridor',
  'ch07_risks_scorecard_action',
] as const

export type KapitelId = (typeof KAPITEL_IDS)[number]

export type KapitelSpec = {
  id: KapitelId
  nummer: 1 | 2 | 3 | 4 | 5 | 6 | 7
  titel: string
  zielZeit: string
  zielWoerterMin: number
  zielWoerterMax: number
}

export const KAPITEL_SPECS: readonly KapitelSpec[] = [
  { id: 'ch01_reality_check', nummer: 1, titel: '10-Year Reality Check', zielZeit: '00:00 – 00:38', zielWoerterMin: 70, zielWoerterMax: 90 },
  { id: 'ch02_business_model', nummer: 2, titel: 'Business Model & Growth Engines', zielZeit: '00:38 – 02:10', zielWoerterMin: 195, zielWoerterMax: 225 },
  { id: 'ch03_economic_moat', nummer: 3, titel: '4-Pillar Economic Moat', zielZeit: '02:10 – 03:55', zielWoerterMin: 225, zielWoerterMax: 255 },
  { id: 'ch04_cash_machine', nummer: 4, titel: 'Fundamental Quality & Cash Machine', zielZeit: '03:55 – 05:25', zielWoerterMin: 185, zielWoerterMax: 215 },
  { id: 'ch05_capital_allocation', nummer: 5, titel: 'Capital Allocation, Balance Sheet & Ownership', zielZeit: '05:25 – 06:35', zielWoerterMin: 140, zielWoerterMax: 170 },
  { id: 'ch06_valuation_corridor', nummer: 6, titel: 'Valuation & Historical Fair-Value Corridor', zielZeit: '06:35 – 08:45', zielWoerterMin: 275, zielWoerterMax: 315 },
  { id: 'ch07_risks_scorecard_action', nummer: 7, titel: 'Risks, Quality Scorecard & Buy Zone', zielZeit: '08:45 – 10:50', zielWoerterMin: 250, zielWoerterMax: 290 },
] as const

export type VisualType =
  | 'split_race_10y'
  | 'drawdown_pause'
  | 'value_flow_diagram'
  | 'stacked_segments_geo'
  | 'moat_radar_pillars'
  | 'quote_card'
  | 'bear_vs_bull_split'
  | 'combo_rev_fcf'
  | 'dual_margin_lines'
  | 'roic_wacc_spread'
  | 'metric_spotlight'
  | 'share_count_area'
  | 'balance_sheet_pill'
  | 'ownership_split'
  | 'valuation_corridor'
  | 'bull_bear_split'
  | 'scorecard_action_zone'
  | 'thesis_breaker_card'

export type UiSfxCue = 'soft-pop' | 'whoosh' | 'subtle-tick' | 'none'

export type VisualBeat = {
  id: string
  /** Exakte kurze Phrase aus scriptText, bei der der visuelle Fokus-Wechsel auslöst. */
  anchorPhrase: string
  visualType: VisualType
  /** Konkreter Fokus (z. B. Säulen-ID, Multiple-ID, 'segments'|'geo', 'bull'|'bear', 'scorecard'|'slider', 'ttm'|'estimates'). */
  focusTarget?: string | null
  /** Optionaler Callout-Badge, der zum Beat aufleuchtet. */
  highlightBadge?: string | null
  /** Optionaler dezenter Quellenhinweis im Display-Layer (z. B. "FY25 10-K", "Q3 Earnings Call"). */
  sourceLabel?: string | null
  /** Dimmt nicht-fokussierte Elemente auf 30 % Deckkraft. */
  dimOthers?: boolean
  /** Strukturierte Beat-Director-Felder (Single Source of Truth für Remotion & TTS). */
  display_text?: string
  tts_text?: string
  visual_type?: VisualType
  trigger_word?: string
  highlight_value?: string | null
  source?: string | null
  sfx?: UiSfxCue | null
}

export type HookVariant = 'A' | 'B' | 'C'

export type GroundedSourceFact = {
  claim: string
  source: string
  category: 'moat' | 'bear' | 'capital' | 'metric' | 'quote'
}

export type VerifiedQuote = {
  quote: string
  speaker?: string | null
  source: string
}

export type MetricSpotlightData = {
  label: string
  primaryValue: string
  secondaryLabel?: string | null
  secondaryValue?: string | null
  caption: string
  source?: string | null
  tone?: 'accent' | 'green' | 'red'
}

export type DeepResearchBrief = {
  ticker: string
  generatedAt: string
  realWorldMoat: {
    mechanism: string
    vulnerability: string
    source: string
  }
  steelmanBearCase: {
    thesis: string
    keyRisk: string
    source: string
  }
  capitalAllocationProof: {
    summary: string
    disciplineVerdict: 'disciplined' | 'mixed' | 'concerning'
    source: string
  }
  verifiedQuote: VerifiedQuote | null
  metricSpotlight: MetricSpotlightData | null
  thesisBreakers: string[]
  sourceFacts: GroundedSourceFact[]
  usedLlm: boolean
}

export type WordTiming = {
  text: string
  startMs: number
  endMs: number
}

export type FactEntry = {
  id: string
  label: string
  value: number | null
  text: string
  unit: string
}

export type RacePoint = {
  date: string
  stockUsd: number
  spyUsd: number | null
}

export type Chapter1Data = {
  initialInvestmentUsd: number
  startDate: string
  endDate: string
  years: number
  stockEndUsd: number
  spyEndUsd: number | null
  stockTotalReturnPct: number
  spyTotalReturnPct: number | null
  stockCagrPct: number | null
  spyCagrPct: number | null
  outperformanceUsd: number | null
  maxDrawdown: {
    peakDate: string
    troughDate: string
    pct: number
    peakPortfolioUsd?: number | null
    troughPortfolioUsd: number
    peakIndex: number
    troughIndex: number
  } | null
  points: RacePoint[]
}

export type SegmentItem = {
  name: string
  revenueUsdM: number | null
  sharePct: number
  operatingMarginPct: number | null
  growthPct: number | null
}

export type ValueFlowStep = {
  stage: 'customer' | 'engine' | 'profit'
  title: string
  subtitle: string
  metric?: string | null
}

export type Chapter2Data = {
  segments: SegmentItem[]
  geographies: SegmentItem[]
  grossMarginPct: number | null
  operatingMarginPct: number | null
  netMarginPct: number | null
  /** Vom Skript-Generator aus der echten Wertschöpfung abgeleitete Flussdiagramm-Knoten. */
  valueFlow?: ValueFlowStep[]
}

export type MoatPillarId = 'pricing_power' | 'barriers_to_replication' | 'switching_costs' | 'market_control'

export type MoatPillar = {
  id: MoatPillarId
  label: string
  score: number
  reason?: string
  weaknessNote?: string | null
}

export type Chapter3Data = {
  pillars: MoatPillar[]
  averageScore: number
  verdict: 'Wide' | 'Narrow' | 'None'
  weakestPillarId: MoatPillarId
}

export type RevFcfPoint = {
  year: number
  revenueUsdM: number | null
  fcfUsdM: number | null
  isEstimate: boolean
}

export type MarginPoint = {
  year: number
  operatingMarginPct: number | null
  netMarginPct: number | null
  isEstimate: boolean
}

export type RoicPoint = {
  year: number
  roicPct: number
}

export type Chapter4Data = {
  revenueTtmUsdM: number | null
  revenueCagr10yPct: number | null
  fcfTtmUsdM: number | null
  fcfCagr10yPct: number | null
  fcfConversionNetIncomePct: number | null
  fcfMarginTtmPct: number | null
  operatingMarginTtmPct: number | null
  netMarginTtmPct: number | null
  roicTtmPct: number | null
  waccPct: number
  valueSpreadPp: number | null
  capexTtmUsdM: number | null
  capexPctOfRevenue: number | null
  seriesRevFcf: RevFcfPoint[]
  seriesMargins: MarginPoint[]
  seriesRoic: RoicPoint[]
}

export type Chapter5Data = {
  shareCountSeries: { year: number; sharesM: number }[]
  shareCountCagrPct: number | null
  buybacksTtmUsdM: number | null
  sbcTtmUsdM: number | null
  dividendsPaidTtmUsdM: number | null
  totalDebtUsdM: number
  cashUsdM: number
  netDebtUsdM: number
  ebitdaTtmUsdM: number | null
  netDebtToEbitda: number | null
  netDebtStatus: 'green' | 'yellow' | 'red'
  interestCoverage: number | null
  ownership: {
    institutionalPct: number | null
    insiderPct: number | null
    topInstitutions: { name: string; pct: number | null }[]
  }
}

export type ValuationMetricSeries = {
  id: 'forward_pe' | 'ev_ebitda' | 'fcf_yield' | 'ev_sales'
  label: string
  unit: 'x' | 'pct'
  current: number | null
  tenYearAvg: number | null
  p25: number | null
  p75: number | null
  deltaVsAvgPct: number | null
  higherIsCheaper: boolean
  isCheaperThanAvg: boolean | null
  series: { year: number; value: number }[]
}

export type Chapter6Data = {
  isUnprofitableGrowth: boolean
  metrics: ValuationMetricSeries[]
}

export type ScorecardCategory = {
  id: 'dividend_yield' | 'dividend_growth' | 'earnings_growth' | 'competitive_moat'
  label: string
  score: number
  metricText: string
}

export type ActionZoneData = {
  verdict: 'BUY' | 'HOLD – WAIT FOR PULLBACK' | 'PASS'
  currentPrice: number
  fairValueMid: number
  targetZoneLow: number
  targetZoneHigh: number
  anchorMetricLabel: string
  currentMultiple: number | null
  tenYearAvgMultiple: number | null
  targetMultipleLow: number | null
  targetMultipleHigh: number | null
  sliderMin: number
  sliderMax: number
}

export type BullBearItem = {
  title: string
  detail: string
}

export type Chapter7Data = {
  scorecard: {
    total: number
    maxTotal: number
    categories: ScorecardCategory[]
  }
  actionZone: ActionZoneData
  bullPoints?: BullBearItem[]
  bearPoints?: BullBearItem[]
}

export type PeerSnapshot = {
  ticker: string
  name: string
  forwardPe?: number | null
  evEbitda?: number | null
  operatingMarginPct?: number | null
  revenueGrowthPct?: number | null
}

export type AppEnrichmentContext = {
  sourcesUsed: string[]
  peers: PeerSnapshot[]
  earningsCallHighlights: { quarter: string; summary: string }[]
  secRiskHighlights: { filing: string; summary: string }[]
  beatMissSummary: string | null
  capitalAllocationNotes: string | null
  moatKiNotes: {
    businessModel?: string
    pillarReasons?: Partial<Record<MoatPillarId, string>>
    destructionScenarios?: string[]
  } | null
  secCompanyKpis?: import('@/lib/portfolio-analyse/sec-company-kpis-summary').SecKpiYoutubeBlock | null
}

export type FundamentalsPayload = {
  schemaVersion: 2
  generatedAt: string
  ticker: string
  companyName: string
  sector: string
  industry: string
  businessSummary: string
  website: string
  currency: string
  marketCapUsd: number | null
  currentPrice: number
  cik: string
  qcSummary: {
    nYears: number
    dataFeedErrors: number
    accountingShifts: number
    oneTimeEffects: number
    excludedCagrYears: number[]
    correctionsApplied: string[]
    edgarNotes: string[]
  }
  chapter1: Chapter1Data
  chapter2: Chapter2Data
  chapter3: Chapter3Data
  chapter4: Chapter4Data
  chapter5: Chapter5Data
  chapter6: Chapter6Data
  chapter7: Chapter7Data
  /** Optionale Tiefen-Anreicherung aus App-Export & Supabase-Caches (Peers, Earnings Calls, SEC-Summaries, Moat-KI, Segmente). */
  enrichment?: AppEnrichmentContext
  facts: Record<string, FactEntry>
}

export type KapitelPlan = {
  id: KapitelId
  nummer: 1 | 2 | 3 | 4 | 5 | 6 | 7
  titel: string
  targetWords: [number, number]
  wordCount: number
  /** Bereinigter Display-Skripttext ohne `[...]`-Tags oder phonetische Hilfen (für Remotion & Captions). */
  scriptText: string
  displayText?: string
  /** Automatisch durch ElevenLabs-v4-Normalizer aufbereiteter Sprechtext inkl. Audio-Tags. */
  ttsText: string
  /** SHA-256 Hash über ttsText + Modell + Voice-ID + Voice-Settings + Tempo. */
  textHash: string | null
  /** Relativer Pfad zur gecachten MP3 (z. B. audio/ch01-<hash>.mp3) oder HTTP-URL beim Remotion-Render. */
  audioPath: string | null
  /** Relativer Pfad zur post-atempo Single-Source-of-Truth Alignment-JSON (z. B. audio/ch01-<hash>.alignment.json). */
  alignmentPath?: string | null
  durationMs: number | null
  /** Wenn Audio bereits per FFmpeg `atempo` vor den Timestamps beschleunigt wurde (z. B. 1.12). */
  tempoApplied?: number
  wordTimings: WordTiming[]
  beats: VisualBeat[]
  faktIds: string[]
  warnings?: string[]
}

export type VideoPlan = {
  schemaVersion: 2
  ticker: string
  companyName: string
  logoUrl: string | null
  kanalName: string
  kanalLogoUrl: string | null
  accentColor: string
  generatedAt: string
  updatedAt: string
  owned: boolean | null
  openLoopQuestion: string
  fundamentalsPath: string
  /** Optionales ruhiges Instrumental-Bett (Relativpfad in public/, z. B. youtube-music/long/long-nachdenklich-1.mp3). */
  backgroundMusicSrc?: string | null
  /** Rotierender Hook-Typ (A = Risk/Pain, B = Valuation Paradox, C = Industry Disruption) aus video_history.json. */
  hookVariant?: HookVariant
  /** Verifizierter Deep-Research-Brief mit Quell-Tags (Zero Fabrication). */
  deepResearch?: DeepResearchBrief | null
  /** Verifiziertes wörtliches Zitat inkl. Quelle (nur wenn belegt, sonst null). */
  verifiedQuote?: VerifiedQuote | null
  /** Hervorgehobene Einzelkennzahl für das 5–8s MetricSpotlight in Kap. 4 (oder Hook Typ B). */
  metricSpotlight?: MetricSpotlightData | null
  /** 1–2 messbare Kennzahlen, die die Investment-These widerlegen ("What breaks the thesis"). */
  thesisBreakers?: string[]
  /** Optionale sehr dezente UI-Soundeffekte (-26 bis -20 dB) bei Szenenwechseln & Schockzahlen (Standard: true). */
  uiSfxEnabled?: boolean
  /** Zielpegel für UI-Soundeffekte in dB (geklemmt auf -26..-20 dB, Standard: -23 dB). */
  uiSfxGainDb?: number
  /** Optionale untere Caption-Leiste in der reservierten 132px-Safe-Zone (Standard: false). */
  showCaptions?: boolean
  /** Template-Version für Analytics-A/B-Tracking (z. B. `dd_v3_hook_depth_visual`). */
  templateVersion?: string
  /** Kennzeichnet, ob ein aktiver Midroll-/Valuation-CTA im Video gerendert wird. */
  hasMidrollCta?: boolean
  data: FundamentalsPayload
  chapters: KapitelPlan[]
  youtubeChapters: { timestamp: string; title: string }[]
  youtubeMeta: {
    title: string
    description: string
    tags: string[]
    privacy: 'private' | 'unlisted' | 'public'
  }
}
