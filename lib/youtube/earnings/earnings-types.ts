/**
 * Zentrale Typen für den eigenständigen „Quarterly Earnings“-Videomodus (6–8 Minuten / 740–900 Wörter, 5 Kapitel).
 * Komplett unabhängig vom 14-Minuten-Deep-Dive und browser-sicher (kein `server-only`).
 */

export const EARNINGS_FPS = 30
export const EARNINGS_WIDTH = 1920
export const EARNINGS_HEIGHT = 1080
export const EARNINGS_CHAPTER_GAP_MS = 400
/** Dauerhafter Standard für Quarterly-Earnings-Exporte (identisch zu Aktienanalyse & StockDuel). Takes bleiben 1.0. */
export const EARNINGS_STANDARD_TEMPO: 1 | 1.1 | 1.12 = 1.1

export function resolveEarningsTempo(tempo?: number | null): 1 | 1.1 | 1.12 {
  if (tempo === 1) return 1
  if (tempo === 1.12) return 1.12
  return EARNINGS_STANDARD_TEMPO
}

export const EARNINGS_WORT_BUDGET = {
  gesamtMin: 740,
  gesamtMax: 900,
  zielMinutenMin: 6.0,
  zielMinutenMax: 8.0,
} as const

export const EARNINGS_KAPITEL_IDS = [
  'ch01_verdict',
  'ch02_growth_kpis',
  'ch03_margins_cash',
  'ch04_call_decoder',
  'ch05_guidance_thesis',
] as const

export type EarningsKapitelId = (typeof EARNINGS_KAPITEL_IDS)[number]

export type EarningsKapitelSpec = {
  id: EarningsKapitelId
  nummer: 1 | 2 | 3 | 4 | 5
  titel: string
  zielZeit: string
  zielWoerterMin: number
  zielWoerterMax: number
}

export const EARNINGS_KAPITEL_SPECS: readonly EarningsKapitelSpec[] = [
  { id: 'ch01_verdict', nummer: 1, titel: 'The Verdict: Beat, Miss & Market Reaction', zielZeit: '00:00 – 01:25', zielWoerterMin: 155, zielWoerterMax: 185 },
  { id: 'ch02_growth_kpis', nummer: 2, titel: 'Growth Engine: Segments & Stock-Moving KPIs', zielZeit: '01:25 – 02:55', zielWoerterMin: 165, zielWoerterMax: 195 },
  { id: 'ch03_margins_cash', nummer: 3, titel: 'Margins, Cash Flow & Forensic Check', zielZeit: '02:55 – 04:15', zielWoerterMin: 150, zielWoerterMax: 180 },
  { id: 'ch04_call_decoder', nummer: 4, titel: 'Earnings Call Decoder: Management vs. Wall Street', zielZeit: '04:15 – 05:35', zielWoerterMin: 140, zielWoerterMax: 170 },
  { id: 'ch05_guidance_thesis', nummer: 5, titel: 'Guidance, Valuation & What To Watch Next', zielZeit: '05:35 – 07:00', zielWoerterMin: 140, zielWoerterMax: 165 },
] as const

export type EarningsVisualType =
  | 'estimate_vs_actual'
  | 'key_kpi_spotlight'
  | 'segment_mix_panel'
  | 'margins_ladder_panel'
  | 'cash_capital_panel'
  | 'margins_cashflow_panel'
  | 'call_decoder'
  | 'guidance_corridor'
  | 'thesis_guardrails'
  | 'guidance_thesis_guardrails'

export type EarningsVisualBeat = {
  id: string
  /** Exakte kurze Phrase aus `scriptText` in chronologischer Reihenfolge. */
  anchorPhrase: string
  visualType: EarningsVisualType
  /** Konkreter Fokus (z. B. Metrik-ID, KPI-ID, Call-Insight-Index, 'margins_panel', 'guidance', 'guardrails'). */
  focusTarget?: string | null
  highlightBadge?: string | null
  dimOthers?: boolean
}

export type EarningsWordTiming = {
  text: string
  startMs: number
  endMs: number
}

export type AccountingBasis = 'GAAP' | 'Non-GAAP' | 'Mixed'
export type BeatMissStatus = 'BEAT' | 'MISS' | 'IN-LINE'
export type SourceDocumentKind = 'screenshot' | 'pdf' | 'excel' | 'pptx' | 'transcript' | 'user_text'
export type GroundingStatus = 'verified' | 'screenshot_visual' | 'unverified'
export type MetricUnit = 'money_m' | 'money_b' | 'eps' | 'pct' | 'other'

export type EarningsFact = {
  id: string
  label: string
  value: number | null
  text: string
}

export type EarningsMetricRow = {
  id: string
  label: string
  unit: MetricUnit
  consensusUnit?: MetricUnit
  actualUnit?: MetricUnit
  priorYearUnit?: MetricUnit
  consensusCurrency?: string | null
  actualCurrency?: string | null
  normalizedUnit?: MetricUnit
  currencyMismatch?: boolean
  normalizationWarning?: string | null
  accountingBasis: AccountingBasis
  consensusValue: number | null
  actualValue: number | null
  priorYearValue: number | null
  /** Deterministisch berechnet */
  surprisePct: number | null
  surpriseAbs: number | null
  surpriseBps: number | null
  yoyPct: number | null
  status: BeatMissStatus
  consensusDisplay: string
  actualDisplay: string
  deltaDisplay: string
  yoyDisplay: string | null
  sourceDoc: SourceDocumentKind
  evidenceQuote: string
  groundingStatus: GroundingStatus
}

export type EarningsFocusKpi = {
  id: string
  name: string
  whyItMovesStock: string
  actualValue: number | null
  priorYearValue: number | null
  consensusValue: number | null
  unit: MetricUnit
  consensusUnit?: MetricUnit
  actualUnit?: MetricUnit
  priorYearUnit?: MetricUnit
  consensusCurrency?: string | null
  actualCurrency?: string | null
  currencyMismatch?: boolean
  normalizationWarning?: string | null
  actualDisplay: string
  yoyPct: number | null
  yoyDisplay: string | null
  surprisePct: number | null
  status: BeatMissStatus | null
  filingNote: string | null
  sourceDoc: SourceDocumentKind
  evidenceQuote: string
  groundingStatus: GroundingStatus
}

export type EarningsMarginLine = {
  id: 'gross_margin' | 'operating_margin' | 'net_margin' | 'fcf_margin'
  label: string
  actualPct: number | null
  priorYearPct: number | null
  /** Deterministisch in Basispunkten (bps): (actualPct - priorYearPct) * 100 */
  diffBps: number | null
  diffBpsDisplay: string | null
  accountingBasis: AccountingBasis
  sourceDoc: SourceDocumentKind
  evidenceQuote: string
  groundingStatus: GroundingStatus
}

export type EarningsMarginCashflow = {
  margins: EarningsMarginLine[]
  capexActualM: number | null
  capexPriorM: number | null
  capexYoYPct: number | null
  fcfActualM: number | null
  fcfPriorM: number | null
  fcfYoYPct: number | null
  oneTimeOrAccountingNote: string | null
  evidenceQuote: string
  sourceDoc: SourceDocumentKind
  groundingStatus: GroundingStatus
}

export type EarningsCallSpeakerRole =
  | 'CEO · PREPARED REMARKS'
  | 'CFO · PREPARED REMARKS'
  | 'MANAGEMENT · Q&A'
  | 'ANALYST Q&A TOPIC'

export type EarningsCallInsight = {
  id: string
  speakerRole: EarningsCallSpeakerRole
  topic: string
  takeaway: string
  verbatimQuote: string
  sourceDoc: SourceDocumentKind
  groundingStatus: GroundingStatus
}

export type GuidanceDirection = 'RAISED' | 'REAFFIRMED' | 'LOWERED' | 'INITIATED' | 'MIXED'
export type GuidanceVerdict = 'BEAT & RAISE' | 'BEAT & MAINTAIN' | 'BEAT & LOWER' | 'MISS'
export type EarningsQualityStatus = 'CLEAN' | 'DISTORTED' | 'MIXED'

export type EarningsQualityVisuals = {
  gaapBridge?: {
    gaapLabel: string
    gaapDisplay: string
    gaapValue: number | null
    nonGaapLabel: string
    nonGaapDisplay: string
    nonGaapValue: number | null
    drivers: { label: string; amountDisplay: string }[]
    bullet: string
  } | null
  fxComparison?: {
    reportedPct: number | null
    reportedDisplay: string
    constantCurrencyPct: number | null
    constantCurrencyDisplay: string
    statusBadge: string
    bullet: string
  } | null
  oneOffComparison?: {
    headlineLabel: string
    headlineDisplay: string
    headlineValue: number | null
    coreLabel: string
    coreDisplay: string
    coreValue: number | null
    statusBadge: string
    bullet: string
  } | null
}

export type EarningsForensicQuality = {
  earningsQuality: {
    status: EarningsQualityStatus
    flagLabel: string | null
    summary: string
    constantCurrencyNote: string | null
    gaapVsNonGaapNote: string | null
    core_eps_yoy_pct?: number | null
    headline_eps_yoy_pct?: number | null
    one_off_label?: string | null
    visuals?: EarningsQualityVisuals | null
    sourceDoc: SourceDocumentKind
    evidenceQuote: string
    groundingStatus: GroundingStatus
  }
  cashConversion: {
    incomeMetricLabel: 'Net Income' | 'Operating Income'
    incomeActualM: number | null
    fcfActualM: number | null
    capexActualM: number | null
    fcfConversionPct: number | null
    capexToFcfPct: number | null
    workingCapitalNote: string | null
    sourceDoc: SourceDocumentKind
    evidenceQuote: string
    groundingStatus: GroundingStatus
  }
  pullForward: {
    detected: boolean
    summary: string
    sourceDoc: SourceDocumentKind
    evidenceQuote: string
    groundingStatus: GroundingStatus
  }
  capitalAllocation: {
    buybacksM: number | null
    sbcM: number | null
    dilutedSharesActualM: number | null
    dilutedSharesPriorM: number | null
    dilutedShareCountYoYPct: number | null
    sbcToBuybacksPct: number | null
    summary: string
    sourceDoc: SourceDocumentKind
    evidenceQuote: string
    groundingStatus: GroundingStatus
  }
}

export type EarningsSegmentRow = {
  id: string
  name: string
  actualValue: number | null
  priorYearValue: number | null
  unit: MetricUnit
  actualUnit?: MetricUnit
  priorYearUnit?: MetricUnit
  actualDisplay: string
  sharePct: number | null
  yoyPct: number | null
  yoyDisplay: string | null
  note: string | null
  sourceDoc: SourceDocumentKind
  evidenceQuote: string
  groundingStatus: GroundingStatus
}

export type EarningsBalanceSheet = {
  cashM: number | null
  debtM: number | null
  netCashM: number | null
  summary: string
  sourceDoc: SourceDocumentKind
  evidenceQuote: string
  groundingStatus: GroundingStatus
}

export type PriorQuarterPromiseStatus = 'DELIVERED' | 'PARTIAL' | 'MISSED' | 'IN_PROGRESS'

export type PriorQuarterPromiseCheck = {
  id: string
  priorQuarterLabel: string
  promise: string
  deliveryStatus: PriorQuarterPromiseStatus
  outcomeDetail: string
  evidenceQuote: string
  sourceDoc: SourceDocumentKind
  groundingStatus: GroundingStatus
}

export type PriorQuarterTrajectoryRow = {
  quarterLabel: string
  revenueDisplay: string | null
  epsDisplay: string | null
  operatingMarginPct: number | null
  keyKpiSummary: string | null
  evidenceQuote: string
  sourceDoc: SourceDocumentKind
  groundingStatus: GroundingStatus
}

export type EarningsPriorQuarterContext = {
  quartersIncluded: string[]
  sequentialTrendSummary: string
  guidanceTrackRecord: string | null
  toneShiftNote: string | null
  promiseVsDelivery: PriorQuarterPromiseCheck[]
  priorQuarterTrajectory: PriorQuarterTrajectoryRow[]
}

export type EarningsGuidanceData = {
  periodLabel: string
  metricLabel: string
  unit: MetricUnit
  consensusUnit?: MetricUnit
  guidanceCurrency?: string | null
  consensusCurrency?: string | null
  currencyMismatch?: boolean
  normalizationWarning?: string | null
  guidanceStatus?: 'NUMERIC_RANGE' | 'QUALITATIVE_ONLY' | 'NOT_PROVIDED'
  guidanceLow: number | null
  guidanceHigh: number | null
  guidanceMid: number | null
  consensusValue: number | null
  /** Deterministisch berechnet aus Midpoint vs. Konsens */
  deltaPct: number | null
  deltaDisplay: string | null
  direction: GuidanceDirection
  /** 3-Ebenen-Klassifizierung: BEAT & RAISE / BEAT & MAINTAIN / BEAT & LOWER / MISS */
  guidanceVerdict?: GuidanceVerdict
  guidanceDisplay: string
  consensusDisplay: string
  summaryNote: string
  evidenceQuote: string
  sourceDoc: SourceDocumentKind
  groundingStatus: GroundingStatus
  /** Optionaler Gesamtjahres-Ausblick vs. Konsens */
  fullYearPeriodLabel?: string | null
  fullYearLow?: number | null
  fullYearHigh?: number | null
  fullYearMid?: number | null
  fullYearConsensus?: number | null
  fullYearDeltaPct?: number | null
  fullYearDeltaDisplay?: string | null
  fullYearDirection?: GuidanceDirection | null
  fullYearDisplay?: string | null
  fullYearConsensusDisplay?: string | null
  fullYearEvidenceQuote?: string | null
  forwardMultipleLabel: string | null
  forwardMultipleValue: number | null
  forwardMultipleNote: string | null
  thesisIntactIf: [string, string]
  warningSignIf: [string, string]
}

export type EarningsReactionHypothesis = {
  id: string
  driverTitle: string
  impact: 'BULLISH' | 'BEARISH' | 'MIXED'
  weightLabel: string
  explanation: string
  evidenceAnchor: string
}

export type EarningsReactionAnalysis = {
  marketSignalBadge: string
  verdictSummary: string
  hypotheses: EarningsReactionHypothesis[]
  overreactionCheck: string
}

export type EarningsExtraction = {
  schemaVersion: 1
  ticker: string
  companyName: string
  quarterLabel: string
  currency: string
  sector?: string | null
  excludeGrossMargin?: boolean
  hasTranscript?: boolean
  accountingBasisDefault: AccountingBasis
  stockReactionPct: number | null
  stockReactionSession: 'After-Hours' | 'Pre-Market' | 'Intraday' | 'Close'
  stockReactionSummary: string
  stockReactionNote?: string | null
  headlineMetrics: EarningsMetricRow[]
  focusKpis: EarningsFocusKpi[]
  segments?: EarningsSegmentRow[]
  marginCashflow: EarningsMarginCashflow
  callInsights: EarningsCallInsight[]
  guidance: EarningsGuidanceData
  forensicQuality?: EarningsForensicQuality
  balanceSheet?: EarningsBalanceSheet
  priorQuarterContext?: EarningsPriorQuarterContext | null
  reactionAnalysis?: EarningsReactionAnalysis | null
  directives?: {
    userNotes?: string
    excludeGrossMargin?: boolean
  }
  extractedAt: string
  warnings: string[]
  facts: Record<string, EarningsFact>
  /** Qualitaetsgepruefte historische SEC-10-K/10-Q Baseline (nicht aktuelle Quartalswerte). */
  secKpiBaseline?: import('@/lib/portfolio-analyse/sec-company-kpis-summary').SecKpiYoutubeBlock | null
}

export type EarningsChapterPlan = {
  id: EarningsKapitelId
  nummer: 1 | 2 | 3 | 4 | 5
  titel: string
  targetWords: [number, number]
  wordCount: number
  scriptText: string
  /** Bereinigter Anzeigetext ohne Audio-Tags / SSML (Remotion, Captions & Beat-Matching). */
  displayText?: string
  ttsText: string
  textHash: string | null
  /** Relativer Pfad zur gecachten MP3 (für Remotion CLI) oder blob:-URL (im Browser-Player). */
  audioPath: string | null
  audioStoragePath?: string | null
  audioUrl?: string | null
  /** Wenn Audio bereits per FFmpeg `atempo` beschleunigt wurde, spielt Remotion mit 1.0x ab. */
  tempoApplied?: number
  durationMs: number | null
  wordTimings: EarningsWordTiming[]
  beats: EarningsVisualBeat[]
  faktIds: string[]
  warnings?: string[]
}

export type EarningsMusicTrackEntry = {
  trackId: string
  stimmung: string
  pfad: string
  url?: string
}

export type EarningsVideoPlan = {
  schemaVersion: 1
  mode: 'quarterly_earnings'
  projectId: string
  ticker: string
  companyName: string
  quarterLabel: string
  logoUrl: string | null
  kanalName: string
  kanalLogoUrl: string | null
  accentColor: string
  generatedAt: string
  updatedAt: string
  owned: boolean | null
  verdictHeadline: string
  /** Rotierender Hook-Typ (A/B/C) gegen sich wiederholende Video-Einstiege. */
  hookVariant?: 'A' | 'B' | 'C'
  /** Optionale dezente UI-Soundeffekte (-26..-20 dB) auf Szenenwechseln (KEINE Musik). */
  uiSfxEnabled?: boolean
  uiSfxGainDb?: number
  wiedergabeTempo?: 1 | 1.1 | 1.12
  activeChapterId?: EarningsKapitelId
  approvedChapters?: EarningsKapitelId[]
  customAngle?: string
  musicEnabled?: boolean
  musicVolume?: number
  backgroundMusicSrc?: string | null
  musicTracks?: Partial<Record<EarningsKapitelId, EarningsMusicTrackEntry>>
  singleChapterPreview?: boolean
  extraction: EarningsExtraction
  chapters: EarningsChapterPlan[]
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
