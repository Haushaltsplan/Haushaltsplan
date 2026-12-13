/**
 * Zentrale Typen für den eigenständigen „Quarterly Earnings“-Videomodus (6–8 Minuten / 900–1.150 Wörter).
 * Komplett unabhängig vom 14-Minuten-Deep-Dive und browser-sicher (kein `server-only`).
 */

export const EARNINGS_FPS = 30
export const EARNINGS_WIDTH = 1920
export const EARNINGS_HEIGHT = 1080
export const EARNINGS_CHAPTER_GAP_MS = 400

export const EARNINGS_WORT_BUDGET = {
  gesamtMin: 950,
  gesamtMax: 1150,
  zielMinutenMin: 6.5,
  zielMinutenMax: 8,
} as const

export const EARNINGS_KAPITEL_IDS = [
  'ch01_verdict',
  'ch02_kpis_margins',
  'ch03_call_decoder',
  'ch04_guidance_thesis',
] as const

export type EarningsKapitelId = (typeof EARNINGS_KAPITEL_IDS)[number]

export type EarningsKapitelSpec = {
  id: EarningsKapitelId
  nummer: 1 | 2 | 3 | 4
  titel: string
  zielZeit: string
  zielWoerterMin: number
  zielWoerterMax: number
}

export const EARNINGS_KAPITEL_SPECS: readonly EarningsKapitelSpec[] = [
  { id: 'ch01_verdict', nummer: 1, titel: 'The Verdict: Beat or Miss?', zielZeit: '00:00 – 01:30', zielWoerterMin: 200, zielWoerterMax: 245 },
  { id: 'ch02_kpis_margins', nummer: 2, titel: 'Behind the Numbers & Key KPIs', zielZeit: '01:30 – 03:45', zielWoerterMin: 300, zielWoerterMax: 360 },
  { id: 'ch03_call_decoder', nummer: 3, titel: 'Earnings Call Decoder', zielZeit: '03:45 – 06:00', zielWoerterMin: 260, zielWoerterMax: 310 },
  { id: 'ch04_guidance_thesis', nummer: 4, titel: 'Guidance & Thesis Check', zielZeit: '06:00 – 07:30', zielWoerterMin: 190, zielWoerterMax: 235 },
] as const

export type EarningsVisualType =
  | 'estimate_vs_actual'
  | 'key_kpi_spotlight'
  | 'margins_cashflow_panel'
  | 'call_decoder'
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
export type SourceDocumentKind = 'screenshot' | 'pdf' | 'transcript' | 'user_text'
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

export type EarningsForensicQuality = {
  earningsQuality: {
    status: EarningsQualityStatus
    flagLabel: string | null
    summary: string
    constantCurrencyNote: string | null
    gaapVsNonGaapNote: string | null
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

export type EarningsGuidanceData = {
  periodLabel: string
  metricLabel: string
  unit: MetricUnit
  consensusUnit?: MetricUnit
  guidanceCurrency?: string | null
  consensusCurrency?: string | null
  currencyMismatch?: boolean
  normalizationWarning?: string | null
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

export type EarningsExtraction = {
  schemaVersion: 1
  ticker: string
  companyName: string
  quarterLabel: string
  currency: string
  accountingBasisDefault: AccountingBasis
  stockReactionPct: number | null
  stockReactionSession: 'After-Hours' | 'Pre-Market' | 'Intraday' | 'Close'
  stockReactionSummary: string
  headlineMetrics: EarningsMetricRow[]
  focusKpis: EarningsFocusKpi[]
  marginCashflow: EarningsMarginCashflow
  callInsights: EarningsCallInsight[]
  guidance: EarningsGuidanceData
  forensicQuality?: EarningsForensicQuality
  extractedAt: string
  warnings: string[]
  facts: Record<string, EarningsFact>
}

export type EarningsChapterPlan = {
  id: EarningsKapitelId
  nummer: 1 | 2 | 3 | 4
  titel: string
  targetWords: [number, number]
  wordCount: number
  scriptText: string
  ttsText: string
  textHash: string | null
  /** Relativer Pfad zur gecachten MP3 (für Remotion CLI) oder blob:-URL (im Browser-Player). */
  audioPath: string | null
  audioStoragePath?: string | null
  audioUrl?: string | null
  durationMs: number | null
  wordTimings: EarningsWordTiming[]
  beats: EarningsVisualBeat[]
  faktIds: string[]
  warnings?: string[]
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
  backgroundMusicSrc?: string | null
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
