/**
 * Multimodaler Earnings-Extraktor (`server-only`):
 * Liest Spalte 1 (Quartalsschätzungen / Konsens: Bilder, Text, Excel .xlsx, CSV, PDF)
 * und Spalte 2 (Quartalsergebnisse, Präsentation & Earnings Call: PDF, Text, Excel, PPTX, Bilder)
 * plus die frühe After-Hours-Kursreaktion via Gemini (`GEMINI_API_KEY`).
 *
 * - Zero Math: LLM liefert nur Rohzahlen + wörtliche `evidenceQuote`-Belege; alle Beat/Miss-%, YoY-%,
 *   Segment-Anteile, Netto-Cash & Basispunkte berechnet danach deterministisch `recalculateAndGroundExtraction`.
 * - Anti-Halluzinations-Schutz: Strikte Spalten-Trennung, Einheiten-Disziplin, Sektor-Logik,
 *   Accounting-Forensik (FX, Einmaleffekte, GAAP/Non-GAAP, Pull-Forward, SBC vs. Buybacks) und Fallbacks.
 */
import 'server-only'

import {
  brauchtPdfInlineDaten,
  parseEarningsFile,
  type EarningsUploadedFile,
  type ParsedEarningsAttachment,
} from '@/lib/youtube/earnings/earnings-file-parser'
import { detectExcludeGrossMarginFromNotes, recalculateAndGroundExtraction } from '@/lib/youtube/earnings/earnings-math'
import { ladeSecCompanyKpisAusCache } from '@/lib/portfolio-analyse/sec-company-kpis-cloud-server'
import {
  baueSecKpiYoutubeBlock,
  baueVerifizierteSecKpiSummary,
  formatSecKpiPromptBlockEn,
  type SecKpiYoutubeBlock,
} from '@/lib/portfolio-analyse/sec-company-kpis-summary'
import {
  baueGeminiThinkingConfig,
  erfasseGeminiPipelineUsage,
  leseGeminiFlexConfig,
  modellUnterstuetztFlex,
  pipelineFastModelle,
  type GeminiUsageMetadataLike,
} from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import type {
  AccountingBasis,
  EarningsCallSpeakerRole,
  EarningsExtraction,
  EarningsQualityStatus,
  GuidanceDirection,
  MetricUnit,
  PriorQuarterPromiseStatus,
  SourceDocumentKind,
} from '@/lib/youtube/earnings/earnings-types'

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'
const MAX_INLINE_BYTES = 14 * 1024 * 1024
// Strikt unter dem 200k-Token-2x-Langkontext-Tarif bleiben (~155k Zeichen ≈ ~38k Tokens)
const MAX_COL1_CHARS = 35_000
const MAX_COL2_CHARS = 75_000
const MAX_COL3_CHARS = 45_000

function geminiModelle(): string[] {
  return [
    ...new Set([
      ...(process.env.EARNINGS_EXTRACTOR_MODELL?.split(/[,;\s]+/).filter(Boolean) ?? []),
      ...(process.env.EARNINGS_GEMINI_MODELL?.split(/[,;\s]+/).filter(Boolean) ?? []),
      ...pipelineFastModelle(),
    ]),
  ]
}

function capTranscriptPreservingQa(raw: string, maxChars: number): string {
  const clean = raw.replace(/\r\n/g, '\n').trim()
  if (clean.length <= maxChars) return clean
  const head = Math.round(maxChars * 0.45)
  const tail = maxChars - head
  return `${clean.slice(0, head)}\n\n[... middle omitted due to length ...]\n\n${clean.slice(-tail)}`
}

export type EarningsExtractInput = {
  tickerHint?: string
  quarterHint?: string
  accountingBasisHint?: AccountingBasis | 'Auto'
  stockReactionPct?: number | null
  stockReactionSession?: 'After-Hours' | 'Pre-Market' | 'Intraday' | 'Close'
  stockReactionNote?: string
  excludeGrossMargin?: boolean
  customNotes?: string
  // Neues 3-Spalten-Interface
  estimatesFiles?: EarningsUploadedFile[]
  estimatesText?: string
  actualsFiles?: EarningsUploadedFile[]
  actualsText?: string
  priorQuartersFiles?: EarningsUploadedFile[]
  priorQuartersText?: string
  // Abwärtskompatibles Interface (für autonomen Agenten)
  consensusText?: string
  consensusImage?: { mimeType: string; base64: string; name: string } | null
  pdfs?: { name: string; buffer: Buffer }[]
  transcriptText?: string
}

const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    ticker: { type: 'string' },
    companyName: { type: 'string' },
    quarterLabel: { type: 'string' },
    currency: { type: 'string' },
    sector: { type: 'string', nullable: true },
    excludeGrossMargin: { type: 'boolean' },
    hasTranscript: { type: 'boolean' },
    accountingBasisDefault: { type: 'string', enum: ['GAAP', 'Non-GAAP', 'Mixed'] },
    stockReactionPct: { type: 'number', nullable: true },
    stockReactionSession: { type: 'string', enum: ['After-Hours', 'Pre-Market', 'Intraday', 'Close'] },
    stockReactionSummary: { type: 'string' },
    headlineMetrics: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          label: { type: 'string' },
          unit: { type: 'string', enum: ['money_m', 'money_b', 'eps', 'pct', 'other'] },
          consensusUnit: { type: 'string', enum: ['money_m', 'money_b', 'eps', 'pct', 'other'], nullable: true },
          actualUnit: { type: 'string', enum: ['money_m', 'money_b', 'eps', 'pct', 'other'], nullable: true },
          consensusCurrency: { type: 'string', nullable: true },
          actualCurrency: { type: 'string', nullable: true },
          accountingBasis: { type: 'string', enum: ['GAAP', 'Non-GAAP', 'Mixed'] },
          consensusValue: { type: 'number', nullable: true },
          actualValue: { type: 'number', nullable: true },
          priorYearValue: { type: 'number', nullable: true },
          sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'excel', 'pptx', 'transcript', 'user_text'] },
          evidenceQuote: { type: 'string' },
        },
        required: ['id', 'label', 'unit', 'accountingBasis', 'actualValue', 'sourceDoc', 'evidenceQuote'],
      },
    },
    focusKpis: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          whyItMovesStock: { type: 'string' },
          actualValue: { type: 'number', nullable: true },
          priorYearValue: { type: 'number', nullable: true },
          consensusValue: { type: 'number', nullable: true },
          unit: { type: 'string', enum: ['money_m', 'money_b', 'eps', 'pct', 'other'] },
          filingNote: { type: 'string', nullable: true },
          sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'excel', 'pptx', 'transcript', 'user_text'] },
          evidenceQuote: { type: 'string' },
        },
        required: ['id', 'name', 'whyItMovesStock', 'unit', 'sourceDoc', 'evidenceQuote'],
      },
    },
    segments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          actualValue: { type: 'number', nullable: true },
          priorYearValue: { type: 'number', nullable: true },
          unit: { type: 'string', enum: ['money_m', 'money_b', 'eps', 'pct', 'other'] },
          sharePct: { type: 'number', nullable: true },
          note: { type: 'string', nullable: true },
          sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'excel', 'pptx', 'transcript', 'user_text'] },
          evidenceQuote: { type: 'string' },
        },
        required: ['id', 'name', 'unit', 'sourceDoc', 'evidenceQuote'],
      },
    },
    marginCashflow: {
      type: 'object',
      properties: {
        margins: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', enum: ['gross_margin', 'operating_margin', 'net_margin', 'fcf_margin'] },
              label: { type: 'string' },
              actualPct: { type: 'number', nullable: true },
              priorYearPct: { type: 'number', nullable: true },
              accountingBasis: { type: 'string', enum: ['GAAP', 'Non-GAAP', 'Mixed'] },
              sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'excel', 'pptx', 'transcript', 'user_text'] },
              evidenceQuote: { type: 'string' },
            },
            required: ['id', 'label', 'actualPct', 'accountingBasis', 'sourceDoc', 'evidenceQuote'],
          },
        },
        capexActualM: { type: 'number', nullable: true },
        capexPriorM: { type: 'number', nullable: true },
        fcfActualM: { type: 'number', nullable: true },
        fcfPriorM: { type: 'number', nullable: true },
        oneTimeOrAccountingNote: { type: 'string', nullable: true },
        sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'excel', 'pptx', 'transcript', 'user_text'] },
        evidenceQuote: { type: 'string' },
      },
      required: ['margins', 'sourceDoc', 'evidenceQuote'],
    },
    callInsights: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          speakerRole: {
            type: 'string',
            enum: ['CEO · PREPARED REMARKS', 'CFO · PREPARED REMARKS', 'MANAGEMENT · Q&A', 'ANALYST Q&A TOPIC'],
          },
          topic: { type: 'string' },
          takeaway: { type: 'string' },
          verbatimQuote: { type: 'string' },
          sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'excel', 'pptx', 'transcript', 'user_text'] },
        },
        required: ['id', 'speakerRole', 'topic', 'takeaway', 'verbatimQuote', 'sourceDoc'],
      },
    },
    guidance: {
      type: 'object',
      properties: {
        periodLabel: { type: 'string' },
        metricLabel: { type: 'string' },
        unit: { type: 'string', enum: ['money_m', 'money_b', 'eps', 'pct', 'other'] },
        consensusUnit: { type: 'string', enum: ['money_m', 'money_b', 'eps', 'pct', 'other'], nullable: true },
        guidanceCurrency: { type: 'string', nullable: true },
        consensusCurrency: { type: 'string', nullable: true },
        guidanceStatus: { type: 'string', enum: ['NUMERIC_RANGE', 'QUALITATIVE_ONLY', 'NOT_PROVIDED'] },
        guidanceLow: { type: 'number', nullable: true },
        guidanceHigh: { type: 'number', nullable: true },
        consensusValue: { type: 'number', nullable: true },
        direction: { type: 'string', enum: ['RAISED', 'REAFFIRMED', 'LOWERED', 'INITIATED', 'MIXED'] },
        summaryNote: { type: 'string' },
        evidenceQuote: { type: 'string' },
        sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'excel', 'pptx', 'transcript', 'user_text'] },
        fullYearPeriodLabel: { type: 'string', nullable: true },
        fullYearLow: { type: 'number', nullable: true },
        fullYearHigh: { type: 'number', nullable: true },
        fullYearConsensus: { type: 'number', nullable: true },
        fullYearDirection: { type: 'string', enum: ['RAISED', 'REAFFIRMED', 'LOWERED', 'INITIATED', 'MIXED'], nullable: true },
        fullYearEvidenceQuote: { type: 'string', nullable: true },
        forwardMultipleLabel: { type: 'string', nullable: true },
        forwardMultipleValue: { type: 'number', nullable: true },
        forwardMultipleNote: { type: 'string', nullable: true },
        thesisIntactIf: { type: 'array', items: { type: 'string' } },
        warningSignIf: { type: 'array', items: { type: 'string' } },
      },
      required: [
        'periodLabel',
        'metricLabel',
        'unit',
        'guidanceStatus',
        'direction',
        'summaryNote',
        'evidenceQuote',
        'sourceDoc',
        'thesisIntactIf',
        'warningSignIf',
      ],
    },
    forensicQuality: {
      type: 'object',
      properties: {
        earningsQuality: {
          type: 'object',
          properties: {
            status: { type: 'string', enum: ['CLEAN', 'DISTORTED', 'MIXED'] },
            flagLabel: { type: 'string', nullable: true },
            summary: { type: 'string' },
            constantCurrencyNote: { type: 'string', nullable: true },
            gaapVsNonGaapNote: { type: 'string', nullable: true },
            core_eps_yoy_pct: { type: 'number', nullable: true },
            headline_eps_yoy_pct: { type: 'number', nullable: true },
            one_off_label: { type: 'string', nullable: true },
            visuals: {
              type: 'object',
              nullable: true,
              properties: {
                gaapBridge: {
                  type: 'object',
                  nullable: true,
                  properties: {
                    gaapLabel: { type: 'string' },
                    gaapDisplay: { type: 'string' },
                    gaapValue: { type: 'number', nullable: true },
                    nonGaapLabel: { type: 'string' },
                    nonGaapDisplay: { type: 'string' },
                    nonGaapValue: { type: 'number', nullable: true },
                    drivers: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          label: { type: 'string' },
                          amountDisplay: { type: 'string' },
                        },
                        required: ['label', 'amountDisplay'],
                      },
                    },
                    bullet: { type: 'string' },
                  },
                  required: ['gaapLabel', 'gaapDisplay', 'nonGaapLabel', 'nonGaapDisplay', 'drivers', 'bullet'],
                },
                fxComparison: {
                  type: 'object',
                  nullable: true,
                  properties: {
                    reportedPct: { type: 'number', nullable: true },
                    reportedDisplay: { type: 'string' },
                    constantCurrencyPct: { type: 'number', nullable: true },
                    constantCurrencyDisplay: { type: 'string' },
                    statusBadge: { type: 'string' },
                    bullet: { type: 'string' },
                  },
                  required: ['reportedDisplay', 'constantCurrencyDisplay', 'statusBadge', 'bullet'],
                },
                oneOffComparison: {
                  type: 'object',
                  nullable: true,
                  properties: {
                    headlineLabel: { type: 'string' },
                    headlineDisplay: { type: 'string' },
                    headlineValue: { type: 'number', nullable: true },
                    coreLabel: { type: 'string' },
                    coreDisplay: { type: 'string' },
                    coreValue: { type: 'number', nullable: true },
                    statusBadge: { type: 'string' },
                    bullet: { type: 'string' },
                  },
                  required: ['headlineLabel', 'headlineDisplay', 'coreLabel', 'coreDisplay', 'statusBadge', 'bullet'],
                },
              },
            },
            sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'excel', 'pptx', 'transcript', 'user_text'] },
            evidenceQuote: { type: 'string' },
          },
          required: ['status', 'summary', 'sourceDoc', 'evidenceQuote'],
        },
        cashConversion: {
          type: 'object',
          properties: {
            incomeMetricLabel: { type: 'string', enum: ['Net Income', 'Operating Income'] },
            incomeActualM: { type: 'number', nullable: true },
            fcfActualM: { type: 'number', nullable: true },
            capexActualM: { type: 'number', nullable: true },
            workingCapitalNote: { type: 'string', nullable: true },
            sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'excel', 'pptx', 'transcript', 'user_text'] },
            evidenceQuote: { type: 'string' },
          },
          required: ['incomeMetricLabel', 'sourceDoc', 'evidenceQuote'],
        },
        pullForward: {
          type: 'object',
          properties: {
            detected: { type: 'boolean' },
            summary: { type: 'string' },
            sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'excel', 'pptx', 'transcript', 'user_text'] },
            evidenceQuote: { type: 'string' },
          },
          required: ['detected', 'summary', 'sourceDoc', 'evidenceQuote'],
        },
        capitalAllocation: {
          type: 'object',
          properties: {
            buybacksM: { type: 'number', nullable: true },
            sbcM: { type: 'number', nullable: true },
            dilutedSharesActualM: { type: 'number', nullable: true },
            dilutedSharesPriorM: { type: 'number', nullable: true },
            summary: { type: 'string' },
            sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'excel', 'pptx', 'transcript', 'user_text'] },
            evidenceQuote: { type: 'string' },
          },
          required: ['summary', 'sourceDoc', 'evidenceQuote'],
        },
      },
      required: ['earningsQuality', 'cashConversion', 'pullForward', 'capitalAllocation'],
    },
    balanceSheet: {
      type: 'object',
      nullable: true,
      properties: {
        cashM: { type: 'number', nullable: true },
        debtM: { type: 'number', nullable: true },
        summary: { type: 'string' },
        sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'excel', 'pptx', 'transcript', 'user_text'] },
        evidenceQuote: { type: 'string' },
      },
      required: ['summary', 'sourceDoc', 'evidenceQuote'],
    },
    priorQuarterContext: {
      type: 'object',
      nullable: true,
      properties: {
        quartersIncluded: { type: 'array', items: { type: 'string' } },
        sequentialTrendSummary: { type: 'string' },
        guidanceTrackRecord: { type: 'string', nullable: true },
        toneShiftNote: { type: 'string', nullable: true },
        promiseVsDelivery: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              priorQuarterLabel: { type: 'string' },
              promise: { type: 'string' },
              deliveryStatus: { type: 'string', enum: ['DELIVERED', 'PARTIAL', 'MISSED', 'IN_PROGRESS'] },
              outcomeDetail: { type: 'string' },
              evidenceQuote: { type: 'string' },
              sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'excel', 'pptx', 'transcript', 'user_text'] },
            },
            required: ['id', 'priorQuarterLabel', 'promise', 'deliveryStatus', 'outcomeDetail', 'evidenceQuote', 'sourceDoc'],
          },
        },
        priorQuarterTrajectory: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              quarterLabel: { type: 'string' },
              revenueDisplay: { type: 'string', nullable: true },
              epsDisplay: { type: 'string', nullable: true },
              operatingMarginPct: { type: 'number', nullable: true },
              keyKpiSummary: { type: 'string', nullable: true },
              evidenceQuote: { type: 'string' },
              sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'excel', 'pptx', 'transcript', 'user_text'] },
            },
            required: ['quarterLabel', 'evidenceQuote', 'sourceDoc'],
          },
        },
      },
      required: ['quartersIncluded', 'sequentialTrendSummary', 'promiseVsDelivery', 'priorQuarterTrajectory'],
    },
    reactionAnalysis: {
      type: 'object',
      nullable: true,
      properties: {
        marketSignalBadge: { type: 'string' },
        verdictSummary: { type: 'string' },
        hypotheses: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              driverTitle: { type: 'string' },
              impact: { type: 'string', enum: ['BULLISH', 'BEARISH', 'MIXED'] },
              weightLabel: { type: 'string' },
              explanation: { type: 'string' },
              evidenceAnchor: { type: 'string' },
            },
            required: ['id', 'driverTitle', 'impact', 'weightLabel', 'explanation', 'evidenceAnchor'],
          },
        },
        overreactionCheck: { type: 'string' },
      },
      required: ['marketSignalBadge', 'verdictSummary', 'hypotheses', 'overreactionCheck'],
    },
  },
  required: [
    'ticker',
    'companyName',
    'quarterLabel',
    'currency',
    'excludeGrossMargin',
    'hasTranscript',
    'accountingBasisDefault',
    'stockReactionSummary',
    'headlineMetrics',
    'focusKpis',
    'segments',
    'marginCashflow',
    'callInsights',
    'guidance',
    'forensicQuality',
  ],
}

type RawGeminiExtraction = {
  ticker: string
  companyName: string
  quarterLabel: string
  currency: string
  sector?: string | null
  excludeGrossMargin?: boolean
  hasTranscript?: boolean
  accountingBasisDefault: AccountingBasis
  stockReactionPct?: number | null
  stockReactionSession?: 'After-Hours' | 'Pre-Market' | 'Intraday' | 'Close'
  stockReactionSummary: string
  headlineMetrics: {
    id: string
    label: string
    unit: MetricUnit
    consensusUnit?: MetricUnit | null
    actualUnit?: MetricUnit | null
    consensusCurrency?: string | null
    actualCurrency?: string | null
    accountingBasis: AccountingBasis
    consensusValue?: number | null
    actualValue: number | null
    priorYearValue?: number | null
    sourceDoc: SourceDocumentKind
    evidenceQuote: string
  }[]
  focusKpis: {
    id: string
    name: string
    whyItMovesStock: string
    actualValue?: number | null
    priorYearValue?: number | null
    consensusValue?: number | null
    unit: MetricUnit
    filingNote?: string | null
    sourceDoc: SourceDocumentKind
    evidenceQuote: string
  }[]
  segments?: {
    id: string
    name: string
    actualValue?: number | null
    priorYearValue?: number | null
    unit: MetricUnit
    sharePct?: number | null
    note?: string | null
    sourceDoc: SourceDocumentKind
    evidenceQuote: string
  }[]
  marginCashflow: {
    margins: {
      id: 'gross_margin' | 'operating_margin' | 'net_margin' | 'fcf_margin'
      label: string
      actualPct: number | null
      priorYearPct?: number | null
      accountingBasis: AccountingBasis
      sourceDoc: SourceDocumentKind
      evidenceQuote: string
    }[]
    capexActualM?: number | null
    capexPriorM?: number | null
    fcfActualM?: number | null
    fcfPriorM?: number | null
    oneTimeOrAccountingNote?: string | null
    sourceDoc: SourceDocumentKind
    evidenceQuote: string
  }
  callInsights: {
    id: string
    speakerRole: EarningsCallSpeakerRole
    topic: string
    takeaway: string
    verbatimQuote: string
    sourceDoc: SourceDocumentKind
  }[]
  guidance: {
    periodLabel: string
    metricLabel: string
    unit: MetricUnit
    consensusUnit?: MetricUnit | null
    guidanceCurrency?: string | null
    consensusCurrency?: string | null
    guidanceStatus?: 'NUMERIC_RANGE' | 'QUALITATIVE_ONLY' | 'NOT_PROVIDED'
    guidanceLow?: number | null
    guidanceHigh?: number | null
    consensusValue?: number | null
    direction: GuidanceDirection
    summaryNote: string
    evidenceQuote: string
    sourceDoc: SourceDocumentKind
    fullYearPeriodLabel?: string | null
    fullYearLow?: number | null
    fullYearHigh?: number | null
    fullYearConsensus?: number | null
    fullYearDirection?: GuidanceDirection | null
    fullYearEvidenceQuote?: string | null
    forwardMultipleLabel?: string | null
    forwardMultipleValue?: number | null
    forwardMultipleNote?: string | null
    thesisIntactIf: string[]
    warningSignIf: string[]
  }
  forensicQuality: {
    earningsQuality: {
      status: EarningsQualityStatus
      flagLabel?: string | null
      summary: string
      constantCurrencyNote?: string | null
      gaapVsNonGaapNote?: string | null
      core_eps_yoy_pct?: number | null
      headline_eps_yoy_pct?: number | null
      one_off_label?: string | null
      visuals?: {
        gaapBridge?: {
          gaapLabel: string
          gaapDisplay: string
          gaapValue?: number | null
          nonGaapLabel: string
          nonGaapDisplay: string
          nonGaapValue?: number | null
          drivers: { label: string; amountDisplay: string }[]
          bullet: string
        } | null
        fxComparison?: {
          reportedPct?: number | null
          reportedDisplay: string
          constantCurrencyPct?: number | null
          constantCurrencyDisplay: string
          statusBadge: string
          bullet: string
        } | null
        oneOffComparison?: {
          headlineLabel: string
          headlineDisplay: string
          headlineValue?: number | null
          coreLabel: string
          coreDisplay: string
          coreValue?: number | null
          statusBadge: string
          bullet: string
        } | null
      } | null
      sourceDoc: SourceDocumentKind
      evidenceQuote: string
    }
    cashConversion: {
      incomeMetricLabel: 'Net Income' | 'Operating Income'
      incomeActualM?: number | null
      fcfActualM?: number | null
      capexActualM?: number | null
      workingCapitalNote?: string | null
      sourceDoc: SourceDocumentKind
      evidenceQuote: string
    }
    pullForward: {
      detected: boolean
      summary: string
      sourceDoc: SourceDocumentKind
      evidenceQuote: string
    }
    capitalAllocation: {
      buybacksM?: number | null
      sbcM?: number | null
      dilutedSharesActualM?: number | null
      dilutedSharesPriorM?: number | null
      summary: string
      sourceDoc: SourceDocumentKind
      evidenceQuote: string
    }
  }
  balanceSheet?: {
    cashM?: number | null
    debtM?: number | null
    summary: string
    sourceDoc: SourceDocumentKind
    evidenceQuote: string
  } | null
  priorQuarterContext?: {
    quartersIncluded: string[]
    sequentialTrendSummary: string
    guidanceTrackRecord?: string | null
    toneShiftNote?: string | null
    promiseVsDelivery: {
      id: string
      priorQuarterLabel: string
      promise: string
      deliveryStatus: PriorQuarterPromiseStatus
      outcomeDetail: string
      evidenceQuote: string
      sourceDoc: SourceDocumentKind
    }[]
    priorQuarterTrajectory: {
      quarterLabel: string
      revenueDisplay?: string | null
      epsDisplay?: string | null
      operatingMarginPct?: number | null
      keyKpiSummary?: string | null
      evidenceQuote: string
      sourceDoc: SourceDocumentKind
    }[]
  } | null
  reactionAnalysis?: {
    marketSignalBadge: string
    verdictSummary: string
    hypotheses: {
      id: string
      driverTitle: string
      impact: 'BULLISH' | 'BEARISH' | 'MIXED'
      weightLabel: string
      explanation: string
      evidenceAnchor: string
    }[]
    overreactionCheck: string
  } | null
}

const EXTRACTOR_SYSTEM = `You are a veteran Institutional Equity Analyst, Certified Public Accountant (CPA), and Forensic Earnings Specialist parsing quarterly earnings data.

NON-NEGOTIABLE ANTI-HALLUCINATION & ACCOUNTING RULES:
1. STRICT 3-COLUMN FIREWALL (ANTI-CONTAMINATION LOCK):
   - COLUMN 1 contains Current-Quarter Wall Street Consensus Estimates (screenshots, Excel sheets, PDFs, text). Extract consensusValue / guidance consensus strictly from Column 1 (or explicit consensus tables).
   - COLUMN 2 contains Current-Quarter Company Actuals, Investor Decks, Press Releases, and Earnings Call Transcripts. ALL current-quarter headlineMetrics, focusKpis, segments, marginCashflow, callInsights, guidance, forensicQuality, and balanceSheet MUST come strictly from Column 2 vs. Column 1!
   - COLUMN 3 contains PRIOR QUARTERS' Historical Reports & Earnings Calls (read-only historical context). NEVER copy prior-quarter figures from Column 3 into current-quarter fields (headlineMetrics, focusKpis, marginCashflow, guidance, etc.)!
   - Populate priorQuarterContext ONLY when Column 3 sources are provided (otherwise return priorQuarterContext: null). From Column 3 vs. Column 2, extract: quartersIncluded, sequentialTrendSummary, guidanceTrackRecord, toneShiftNote, up to 3 promiseVsDelivery items (did management deliver on prior-quarter promises?), and up to 4 priorQuarterTrajectory rows — each backed by a verbatim evidenceQuote.
   - NEVER guess, interpolate, or invent a missing number. If a figure is absent from all sources, set it to null.
2. ZERO MATH:
   - NEVER compute beat/miss %, YoY %, margin bps, segment % shares, FCF conversion, or guidance deltas yourself. Return ONLY raw reported numbers. Deterministic TypeScript code calculates all derived math afterward.
3. TABLE SCALE & UNIT DISCIPLINE (CRITICAL!):
   - Read every table header carefully! Financial statements often say "(in thousands)" or "(in millions, except per share data)".
   - Use "money_b" when extracting in billions (e.g. $45.2B -> 45.2) and "money_m" when extracting in millions (e.g. $906M -> 906, or $906,000 thousand -> 906). Keep actualValue, consensusValue, and priorYearValue in the EXACT same unit!
   - For marginCashflow (capexActualM, capexPriorM, fcfActualM, fcfPriorM), forensicQuality (incomeActualM, fcfActualM, capexActualM, buybacksM, sbcM, dilutedSharesActualM, dilutedSharesPriorM), and balanceSheet (cashM, debtM), ALWAYS convert to MILLIONS (e.g. $2.4B -> 2400; $450,000 thousand -> 450).
   - For margins & percentage KPIs ("pct"), extract raw percentage points (e.g. 51.3 for 51.3%).
   - APPLES-TO-APPLES GAAP vs. NON-GAAP: Always match consensus accounting basis! If Wall Street consensus EPS is Non-GAAP / Adjusted / Core / Diluted Non-GAAP, pair it ONLY with the company's Non-GAAP Diluted EPS (never mix GAAP EPS actual against Non-GAAP EPS consensus). Flag any large GAAP-vs-Non-GAAP spread in forensicQuality.
   - CURRENCY DISCIPLINE: Record consensusCurrency and actualCurrency accurately if EUR/GBP/CHF/CAD/etc. differs from USD (e.g. ADR vs. local reporting).
4. SECTOR & BUSINESS MODEL INTELLIGENCE:
   - Detect the company's sector accurately.
   - For Banks, Insurers, REITs, Brokerages, Asset Managers (or if USER HINTS instruct excluding gross margin): set excludeGrossMargin = true, OMIT "gross_margin" from margins, and instead prioritize sector-native focusKpis (e.g. Net Interest Income, NIM, CET1, Provision for Credit Losses for banks; FFO/AFFO/Occupancy for REITs; TPV/Take Rate/Active Accounts for payments; ARR/cRPO/NRR/Billings for SaaS; Net Bookings/EUV/Data Center for semis; Comps/Traffic/Inventory for retail).
5. SEGMENT / GEOGRAPHY BREAKDOWN (2 to 5 segments):
   - Extract the key revenue segments (or geographic/product lines) with actualValue, priorYearValue, unit, and concise 1-line note from the release/deck/Excel.
6. ALL FORENSIC & ACCOUNTING EDGE CASES (4 MANDATORY CHECKS + BALANCE SHEET):
   - (A) earningsQuality: Check FX tailwind/headwind (Reported vs. Constant Currency growth), unusual tax rate swings, Other Income / mark-to-market equity investment gains/losses, legal/restructuring charges, 53-week calendar quirks, and GAAP vs. Non-GAAP bridge (SBC, amortization, restructuring). Set status "CLEAN", "MIXED", or "DISTORTED" with a concise flagLabel when relevant. Also populate core_eps_yoy_pct (the ex-one-off Core/Underlying EPS YoY % growth, e.g. 33.0 for +33.0% Core EPS), headline_eps_yoy_pct (reported headline GAAP EPS YoY %), one_off_label (e.g. "ex-Ampere"), AND visuals when numbers appear in sources: gaapBridge (GAAP vs. Non-GAAP EPS + top 2 drivers like SBC / Restructuring), fxComparison (reported % vs. constant currency % + statusBadge e.g. "ZERO FX DISTORTION"), and oneOffComparison (headline YoY % vs. core/ex-one-off % + statusBadge). CRITICAL BULLET RULE: gaapBridge.bullet, fxComparison.bullet, and oneOffComparison.bullet MUST each be a complete, punchy sentence of strictly <= 75 characters (ZERO trailing "..." truncation) and strictly about ONLY that card's topic (NEVER put FX text in oneOffComparison.bullet or GAAP text in fxComparison.bullet).
   - (B) cashConversion: Net Income or Operating Income (M) vs. FCF (M) & CapEx (M), plus working capital / deferred revenue / inventory / customer prepayments note.
   - (C) pullForward: Check release/call for customer order pull-forwards, tariff front-running, channel stuffing, or M&A vs. organic distortion.
   - (D) capitalAllocation: Quarterly Share Buybacks ($M), Stock-Based Compensation ($M), and Diluted Share Count (this quarter vs. prior-year quarter in millions).
   - (E) balanceSheet: Total Cash & Marketable Securities (M) and Total Debt (M) with a 1-sentence liquidity/leverage summary.
7. CALL DECODER & NO-TRANSCRIPT FALLBACK:
   - Check whether an actual Earnings Call Transcript (Prepared Remarks / Analyst Q&A) was provided in Column 2 and set hasTranscript accordingly.
   - If hasTranscript = true: extract EXACTLY 3 high-signal insights covering management commentary AND the toughest analyst Q&A pushback, each with a verbatim 10–35 word quote copied word-for-word from the transcript.
   - If hasTranscript = false: NEVER fabricate call quotes! Set hasTranscript = false and extract 3 key strategic management commentary / risk highlights verbatim from the Press Release or Investor Presentation (using sourceDoc "pdf" / "pptx" / "excel" / "user_text").
8. GUIDANCE FALLBACKS & THESIS GUARDRAILS:
   - Extract Next Quarter AND Full Year guidance vs. consensus if numeric ranges exist (guidanceStatus: "NUMERIC_RANGE").
   - If management only gave qualitative commentary ("expects continued growth") -> set guidanceStatus: "QUALITATIVE_ONLY", guidanceLow: null, guidanceHigh: null, and summarize accurately in summaryNote.
   - If management gave no guidance -> set guidanceStatus: "NOT_PROVIDED", guidanceLow: null, guidanceHigh: null.
   - Provide 2 crisp, measurable "thesisIntactIf" and 2 crisp "warningSignIf" conditions (<= 11 words each).
9. STRICT VERBATIM EVIDENCE & ENGLISH OUTPUT:
   - Every metric, KPI, segment, margin, forensic check, balance sheet item, and guidance row MUST have a verbatim evidenceQuote from the uploaded sources (or visible text from a screenshot).
   - Output all labels, notes, takeaways, and guardrails in crisp English.
10. AFTER-HOURS / MARKET REACTION HYPOTHESIS ENGINE (CRITICAL FOR INVESTORS):
   - Synthesize from the actual numbers (beats/misses, stock-moving focus KPIs, margins/CapEx, guidance vs. consensus, valuation expectations) and known stockReactionPct 2 to 3 ranked, fact-anchored hypotheses explaining WHY the market likely reacted that way in after-hours/initial trading.
   - Choose a concise uppercase marketSignalBadge (2–4 words, e.g. "SELL-THE-NEWS", "RELIEF RALLY", "BACKLOG SHOCK", "PRICED FOR PERFECTION", "GUIDANCE RESET", "CAPEX OVERHANG", "BEAT & RALLY").
   - Give each hypothesis a short weightLabel (e.g. "PRIMARY CATALYST", "SECONDARY DRIVER", "MARKET OVERHANG"), an impact ("BULLISH" | "BEARISH" | "MIXED"), an evidenceAnchor citing a verified metric/quote from the sources, and an explanation STRICTLY <= 82 characters (complete crisp sentence, ZERO trailing "...").
   - Never fabricate news events or quotes — frame market-reaction causes strictly as disciplined institutional hypotheses anchored in the reported figures.
   - Write overreactionCheck as ONE concise sentence (<= 85 characters) answering whether the initial move appears justified or potentially overdone based on guidance and valuation.`

function buildAttachmentTextSection(list: ParsedEarningsAttachment[], maxChars: number): string {
  const parts: string[] = []
  for (const item of list) {
    if (!item.text.trim()) continue
    parts.push(`=== FILE (${item.sourceKind.toUpperCase()}): ${item.name} ===\n${item.text}`)
  }
  const combined = parts.join('\n\n')
  if (combined.length <= maxChars) return combined
  return capTranscriptPreservingQa(combined, maxChars)
}

export async function extractQuarterlyEarnings(input: EarningsExtractInput): Promise<EarningsExtraction> {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || '').trim()
  if (!apiKey) throw new Error('GEMINI_API_KEY fehlt in .env.local.')

  const col1Files: EarningsUploadedFile[] = [...(input.estimatesFiles ?? [])]
  if (input.consensusImage?.base64) {
    const rawB64 = input.consensusImage.base64.replace(/^data:[^;]+;base64,/, '')
    col1Files.push({
      name: input.consensusImage.name || 'consensus-screenshot.png',
      mimeType: input.consensusImage.mimeType || 'image/png',
      buffer: Buffer.from(rawB64, 'base64'),
    })
  }

  const col2Files: EarningsUploadedFile[] = [...(input.actualsFiles ?? [])]
  for (const pdf of input.pdfs ?? []) {
    col2Files.push({
      name: pdf.name || 'earnings.pdf',
      mimeType: 'application/pdf',
      buffer: pdf.buffer,
    })
  }

  const parsedCol1: ParsedEarningsAttachment[] = []
  for (const f of col1Files) {
    parsedCol1.push(await parseEarningsFile(f, 'estimates'))
  }
  const parsedCol2: ParsedEarningsAttachment[] = []
  for (const f of col2Files) {
    parsedCol2.push(await parseEarningsFile(f, 'actuals'))
  }
  const parsedCol3: ParsedEarningsAttachment[] = []
  for (const f of input.priorQuartersFiles ?? []) {
    parsedCol3.push(await parseEarningsFile(f, 'prior_quarters'))
  }

  const parserWarnings = [
    ...parsedCol1.map((p) => p.warning).filter((w): w is string => Boolean(w)),
    ...parsedCol2.map((p) => p.warning).filter((w): w is string => Boolean(w)),
    ...parsedCol3.map((p) => p.warning).filter((w): w is string => Boolean(w)),
  ]

  let secKpiBaseline: SecKpiYoutubeBlock | null = null
  const hintTicker = input.tickerHint?.trim().toUpperCase()
  if (hintTicker) {
    const rawKpis = await ladeSecCompanyKpisAusCache(hintTicker).catch(() => null)
    secKpiBaseline = baueSecKpiYoutubeBlock(baueVerifizierteSecKpiSummary(rawKpis))
  }

  const col1FreeText = (input.estimatesText ?? input.consensusText ?? '').trim()
  const col2FreeText = (input.actualsText ?? input.transcriptText ?? '').trim()
  const col3FreeText = (input.priorQuartersText ?? '').trim()

  const col1FileText = buildAttachmentTextSection(parsedCol1, MAX_COL1_CHARS)
  const col2FileText = buildAttachmentTextSection(parsedCol2, MAX_COL2_CHARS)
  const col3FileText = buildAttachmentTextSection(parsedCol3, MAX_COL3_CHARS)

  const hasAnyCol1 = Boolean(col1FreeText || col1FileText || parsedCol1.some((p) => p.inlineData))
  const hasAnyCol2 = Boolean(col2FreeText || col2FileText || parsedCol2.some((p) => p.inlineData))
  const hasAnyCol3 = Boolean(col3FreeText || col3FileText || parsedCol3.some((p) => p.inlineData))

  if (!hasAnyCol1 && !hasAnyCol2) {
    throw new Error('Bitte mindestens Quartalsschätzungen (Spalte 1) oder Quartalsergebnisse/Call (Spalte 2) bereitstellen.')
  }

  // Getrennte Korpora für Firewall: Aktuelles Quartal (Spalte 1+2) vs. inkl. Vorquartale (Spalte 3)
  const currentCorpusText = [
    col1FreeText,
    ...parsedCol1.map((p) => p.text),
    col2FreeText,
    ...parsedCol2.map((p) => p.text),
  ]
    .filter(Boolean)
    .join('\n\n')

  const fullCorpusText = [
    currentCorpusText,
    col3FreeText,
    ...parsedCol3.map((p) => p.text),
  ]
    .filter(Boolean)
    .join('\n\n')

  const parts: Record<string, unknown>[] = []
  let inlineBytes = 0
  for (const att of [...parsedCol1, ...parsedCol2, ...parsedCol3]) {
    if (!brauchtPdfInlineDaten(att) || !att.inlineData) continue
    if (inlineBytes + att.inlineData.byteLength <= MAX_INLINE_BYTES) {
      const colLabel =
        att.column === 'estimates'
          ? 'COLUMN 1 ESTIMATE'
          : att.column === 'actuals'
            ? 'COLUMN 2 ACTUALS'
            : 'COLUMN 3 PRIOR-QUARTER CONTEXT'
      parts.push({
        text: `[Attached ${colLabel} File: "${att.name}"]`,
      })
      parts.push({
        inlineData: { mimeType: att.inlineData.mimeType, data: att.inlineData.data },
      })
      inlineBytes += att.inlineData.byteLength
    } else {
      parserWarnings.push(`Datei "${att.name}" übersteigt das Inline-Limit (14 MB) — es wird nur der extrahierte Text genutzt.`)
    }
  }

  const excludeGmHint =
    input.excludeGrossMargin === true || detectExcludeGrossMarginFromNotes(input.customNotes)

  const promptBlocks: string[] = [
    `USER HINTS & MARKET REACTION:
- Ticker hint: ${input.tickerHint?.trim() || '(infer from documents)'}
- Quarter hint: ${input.quarterHint?.trim() || '(infer from documents)'}
- Accounting basis preference: ${input.accountingBasisHint || 'Auto'}
- Exclude Gross Margin directive: ${excludeGmHint ? 'YES — omit gross_margin and focus on sector-appropriate margins/KPIs' : 'Auto (exclude automatically if Bank/Insurance/REIT)'}
- Known stock reaction (first minutes): ${input.stockReactionPct != null ? `${input.stockReactionPct > 0 ? '+' : ''}${input.stockReactionPct}% (${input.stockReactionSession || 'After-Hours'})` : '(extract if mentioned, else null)'}
- Stock reaction context note: ${input.stockReactionNote?.trim() || '(none)'}
- Analyst / Creator custom notes: ${input.customNotes?.trim() || '(none)'}`,
  ]

  const col1Images = parsedCol1.filter((p) => p.sourceKind === 'screenshot' && p.inlineData).map((p) => p.name)
  const col1Section: string[] = []
  if (col1Images.length) {
    col1Section.push(`Attached Consensus Screenshots (${col1Images.length}): ${col1Images.join(', ')} — inspect every estimate, EPS, revenue, segment estimate, and forward consensus visible in the image(s).`)
  }
  if (col1FileText) col1Section.push(col1FileText)
  if (col1FreeText) col1Section.push(`Pasted Consensus Text:\n${col1FreeText}`)
  if (col1Section.length) {
    parts.push({ text: `=== COLUMN 1: QUARTERLY ESTIMATES / WALL STREET CONSENSUS ===\n${col1Section.join('\n\n')}` })
  }

  const col2Images = parsedCol2.filter((p) => p.sourceKind === 'screenshot' && p.inlineData).map((p) => p.name)
  const col2Section: string[] = []
  if (col2Images.length) {
    col2Section.push(`Attached Results / Slide Screenshots (${col2Images.length}): ${col2Images.join(', ')}`)
  }
  if (col2FileText) col2Section.push(col2FileText)
  if (col2FreeText) {
    col2Section.push(`Pasted Results / Earnings Call Text:\n${capTranscriptPreservingQa(col2FreeText, MAX_COL2_CHARS)}`)
  }
  if (col2Section.length) {
    parts.push({ text: `=== COLUMN 2: QUARTERLY RESULTS, PRESENTATION & EARNINGS CALL ===\n${col2Section.join('\n\n')}` })
  }

  const col3Images = parsedCol3.filter((p) => p.sourceKind === 'screenshot' && p.inlineData).map((p) => p.name)
  const col3Section: string[] = []
  if (col3Images.length) {
    col3Section.push(`Attached Prior-Quarter Screenshots (${col3Images.length}): ${col3Images.join(', ')}`)
  }
  if (col3FileText) col3Section.push(col3FileText)
  if (col3FreeText) {
    col3Section.push(`Pasted Prior-Quarter Reports / Transcripts:\n${capTranscriptPreservingQa(col3FreeText, MAX_COL3_CHARS)}`)
  }
  if (col3Section.length) {
    parts.push({
      text: `=== COLUMN 3: PRIOR QUARTERS CONTEXT (HISTORICAL REPORTS & CALLS — READ-ONLY CONTEXT, NEVER USE FOR CURRENT-QUARTER ACTUALS!) ===\n${col3Section.join('\n\n')}`,
    })
  }
  const secBaselineTxt = formatSecKpiPromptBlockEn(secKpiBaseline, {
    maxSegments: 4,
    maxKpis: 4,
    historicalBaselineOnly: true,
  })
  if (secBaselineTxt) {
    parts.push({ text: `=== ${secBaselineTxt} ===` })
  }

  promptBlocks.push(
    `EXTRACTION CHECKLIST:
1. headlineMetrics: 2 to 4 core consensus vs. actual comparison rows (Revenue, EPS, Free Cash Flow / Operating Income if available) with apples-to-apples GAAP/Non-GAAP matching.
2. focusKpis: 2 to 3 autonomously identified stock-moving operational KPIs (with actual, priorYear, consensus if known, whyItMovesStock, filingNote, evidenceQuote).
3. segments: 2 to 5 business/product/geographic revenue segments (actualValue, priorYearValue, unit, sharePct if given, note, evidenceQuote).
4. marginCashflow: Gross Margin (unless excludeGrossMargin), Operating Margin, Net Margin, FCF Margin (actualPct & priorYearPct), plus CapEx & FCF in millions and oneTimeOrAccountingNote.
5. callInsights: EXACTLY 3 high-signal insights (if transcript present: CEO/CFO remarks + toughest Analyst Q&A with verbatimQuote; if no transcript: set hasTranscript=false and extract 3 strategic release/deck quotes).
6. guidance: Next Quarter + Full Year guidance vs consensus (set guidanceStatus accurately: NUMERIC_RANGE vs QUALITATIVE_ONLY vs NOT_PROVIDED), optional forward multiple, and 2+2 crisp Thesis Guardrails.
7. forensicQuality & balanceSheet: All 4 forensic checks (earningsQuality, cashConversion, pullForward, capitalAllocation) + cashM & debtM in millions — each backed by a verbatim evidenceQuote.
8. priorQuarterContext: ${hasAnyCol3 ? 'COLUMN 3 SOURCES PROVIDED — extract quartersIncluded, sequentialTrendSummary, guidanceTrackRecord, toneShiftNote, up to 3 promiseVsDelivery checks, and up to 4 priorQuarterTrajectory rows strictly from Column 3 vs Column 2.' : 'NO Column 3 sources provided — return priorQuarterContext: null.'}
9. reactionAnalysis: Provide marketSignalBadge, verdictSummary, 2–3 ranked hypotheses explaining WHY after-hours/initial trading reacted this way (anchored in verified numbers/quotes, each explanation <= 82 chars), and a 1-sentence overreactionCheck (<= 85 chars).`,
  )

  parts.push({ text: promptBlocks.join('\n\n') })

  let raw: RawGeminiExtraction | null = null
  let lastError = 'Unbekannter Gemini-Fehler'
  const flexCfg = leseGeminiFlexConfig()
  const standardTimeoutMs = 75_000

  for (const modell of geminiModelle()) {
    const url = `${GEMINI_BASE}/${encodeURIComponent(modell)}:generateContent?key=${encodeURIComponent(apiKey)}`
    const baseGenConfig: Record<string, unknown> = {
      maxOutputTokens: 16_384,
      thinkingConfig: baueGeminiThinkingConfig(modell, 'low'),
      responseMimeType: 'application/json',
      responseSchema: EXTRACTION_SCHEMA,
    }
    const buildPayload = (useFlex: boolean, includeThinking: boolean): Record<string, unknown> => ({
      systemInstruction: { parts: [{ text: EXTRACTOR_SYSTEM }] },
      contents: [{ role: 'user', parts }],
      generationConfig: includeThinking
        ? baseGenConfig
        : Object.fromEntries(Object.entries(baseGenConfig).filter(([k]) => k !== 'thinkingConfig')),
      ...(useFlex ? { service_tier: 'flex' } : {}),
    })
    const runAttempt = (useFlex: boolean, includeThinking: boolean, timeoutMs: number) =>
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildPayload(useFlex, includeThinking)),
        signal: AbortSignal.timeout(timeoutMs),
      })

    let useFlex = !flexCfg.flexDeaktiviert && modellUnterstuetztFlex(modell)
    let includeThinking = true
    let res: Response | null = null

    try {
      res = await runAttempt(useFlex, includeThinking, useFlex ? flexCfg.flexTimeoutMs : standardTimeoutMs)
    } catch (e) {
      if (useFlex) {
        console.warn(`[earnings-extractor] ${modell} Flex-Timeout — sofortiger Fallback auf Standard-Tier.`)
        useFlex = false
        try {
          res = await runAttempt(false, includeThinking, standardTimeoutMs)
        } catch (e2) {
          lastError = e2 instanceof Error ? e2.message : String(e2)
          continue
        }
      } else {
        lastError = e instanceof Error ? e.message : String(e)
        continue
      }
    }

    if (res && !res.ok) {
      let errText = await res.text()
      if (res.status === 400 && includeThinking && /thinking/i.test(errText)) {
        includeThinking = false
        try {
          res = await runAttempt(useFlex, false, useFlex ? flexCfg.flexTimeoutMs : standardTimeoutMs)
          if (!res.ok) errText = await res.text()
        } catch (e2) {
          lastError = e2 instanceof Error ? e2.message : String(e2)
          continue
        }
      }
      if (
        res &&
        !res.ok &&
        useFlex &&
        ((res.status === 400 && /service_tier|flex/i.test(errText)) ||
          res.status === 429 ||
          res.status === 503 ||
          res.status === 504)
      ) {
        console.warn(`[earnings-extractor] ${modell} Flex HTTP ${res.status} — sofortiger Fallback auf Standard-Tier.`)
        useFlex = false
        try {
          res = await runAttempt(false, includeThinking, standardTimeoutMs)
          if (!res.ok) errText = await res.text()
        } catch (e2) {
          lastError = e2 instanceof Error ? e2.message : String(e2)
          continue
        }
      }
      if (res && !res.ok) {
        lastError = `${modell} HTTP ${res.status}: ${errText.slice(0, 260)}`
        if (res.status === 404 || res.status === 429 || res.status >= 500) continue
        throw new Error(lastError)
      }
    }

    if (!res) continue
    try {
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]
        usageMetadata?: GeminiUsageMetadataLike
      }
      const txt = data.candidates?.[0]?.content?.parts
        ?.filter((p) => !p.thought)
        .map((p) => p.text ?? '')
        .join('')
        .trim()
      if (txt) {
        erfasseGeminiPipelineUsage({
          schritt: 'Quarterly-Earnings Extraktion',
          modell,
          rolle: 'fast',
          usageMetadata: data.usageMetadata,
          serviceTier: useFlex ? 'flex' : 'standard',
        })
      }
      if (!txt) {
        lastError = `${modell} lieferte leere Antwort.`
        continue
      }
      raw = parseLlmJsonRobust<RawGeminiExtraction>(txt)
      break
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e)
    }
  }

  if (!raw) {
    throw new Error(`Earnings-Extraktion fehlgeschlagen: ${lastError}`)
  }

  const combinedNotes = [input.customNotes?.trim(), input.stockReactionNote?.trim()].filter(Boolean).join(' | ')
  const normalized: Omit<EarningsExtraction, 'facts'> = {
    schemaVersion: 1,
    ticker: (raw.ticker || input.tickerHint || 'TICKER').trim().toUpperCase(),
    companyName: (raw.companyName || raw.ticker || input.tickerHint || 'Company').trim(),
    quarterLabel: (raw.quarterLabel || input.quarterHint || 'Latest Quarter').trim(),
    currency: (raw.currency || 'USD').trim().toUpperCase(),
    sector: raw.sector?.trim() || null,
    excludeGrossMargin: Boolean(input.excludeGrossMargin || raw.excludeGrossMargin),
    hasTranscript: raw.hasTranscript ?? true,
    accountingBasisDefault: raw.accountingBasisDefault || 'Non-GAAP',
    stockReactionPct: input.stockReactionPct != null ? input.stockReactionPct : (raw.stockReactionPct ?? null),
    stockReactionSession: input.stockReactionSession ?? raw.stockReactionSession ?? 'After-Hours',
    stockReactionSummary: raw.stockReactionSummary?.trim() || 'Market reacted to headline results and forward commentary.',
    stockReactionNote: input.stockReactionNote?.trim() || null,
    directives:
      combinedNotes || input.excludeGrossMargin != null
        ? {
            userNotes: combinedNotes || undefined,
            excludeGrossMargin: input.excludeGrossMargin,
          }
        : undefined,
    headlineMetrics: (raw.headlineMetrics ?? []).slice(0, 4).map((m, idx) => ({
      id: m.id?.trim() || `metric_${idx + 1}`,
      label: m.label.trim(),
      unit: m.unit,
      consensusUnit: m.consensusUnit ?? m.unit,
      actualUnit: m.actualUnit ?? m.unit,
      consensusCurrency: m.consensusCurrency?.trim().toUpperCase() || null,
      actualCurrency: m.actualCurrency?.trim().toUpperCase() || null,
      accountingBasis: m.accountingBasis || 'Non-GAAP',
      consensusValue: m.consensusValue ?? null,
      actualValue: m.actualValue ?? null,
      priorYearValue: m.priorYearValue ?? null,
      surprisePct: null,
      surpriseAbs: null,
      surpriseBps: null,
      yoyPct: null,
      status: 'IN-LINE',
      consensusDisplay: '—',
      actualDisplay: '—',
      deltaDisplay: '—',
      yoyDisplay: null,
      sourceDoc: m.sourceDoc || 'pdf',
      evidenceQuote: (m.evidenceQuote ?? '').trim(),
      groundingStatus: 'unverified',
    })),
    focusKpis: (raw.focusKpis ?? []).slice(0, 3).map((k, idx) => ({
      id: k.id?.trim() || `kpi_${idx + 1}`,
      name: k.name.trim(),
      whyItMovesStock: k.whyItMovesStock.trim(),
      actualValue: k.actualValue ?? null,
      priorYearValue: k.priorYearValue ?? null,
      consensusValue: k.consensusValue ?? null,
      unit: k.unit,
      actualDisplay: '—',
      yoyPct: null,
      yoyDisplay: null,
      surprisePct: null,
      status: null,
      filingNote: k.filingNote?.trim() || null,
      sourceDoc: k.sourceDoc || 'pdf',
      evidenceQuote: (k.evidenceQuote ?? '').trim(),
      groundingStatus: 'unverified',
    })),
    segments: (raw.segments ?? []).slice(0, 5).map((s, idx) => ({
      id: s.id?.trim() || `seg_${idx + 1}`,
      name: s.name.trim(),
      actualValue: s.actualValue ?? null,
      priorYearValue: s.priorYearValue ?? null,
      unit: s.unit,
      actualDisplay: '—',
      sharePct: s.sharePct ?? null,
      yoyPct: null,
      yoyDisplay: null,
      note: s.note?.trim() || null,
      sourceDoc: s.sourceDoc || 'pdf',
      evidenceQuote: (s.evidenceQuote ?? '').trim(),
      groundingStatus: 'unverified',
    })),
    marginCashflow: {
      margins: (raw.marginCashflow?.margins ?? []).slice(0, 4).map((ml) => ({
        id: ml.id,
        label: ml.label.trim(),
        actualPct: ml.actualPct ?? null,
        priorYearPct: ml.priorYearPct ?? null,
        diffBps: null,
        diffBpsDisplay: null,
        accountingBasis: ml.accountingBasis || 'GAAP',
        sourceDoc: ml.sourceDoc || 'pdf',
        evidenceQuote: (ml.evidenceQuote ?? '').trim(),
        groundingStatus: 'unverified',
      })),
      capexActualM: raw.marginCashflow?.capexActualM ?? null,
      capexPriorM: raw.marginCashflow?.capexPriorM ?? null,
      capexYoYPct: null,
      fcfActualM: raw.marginCashflow?.fcfActualM ?? null,
      fcfPriorM: raw.marginCashflow?.fcfPriorM ?? null,
      fcfYoYPct: null,
      oneTimeOrAccountingNote: raw.marginCashflow?.oneTimeOrAccountingNote?.trim() || null,
      evidenceQuote: (raw.marginCashflow?.evidenceQuote ?? '').trim(),
      sourceDoc: raw.marginCashflow?.sourceDoc || 'pdf',
      groundingStatus: 'unverified',
    },
    callInsights: (raw.callInsights ?? []).slice(0, 3).map((c, idx) => ({
      id: c.id?.trim() || `call_${idx + 1}`,
      speakerRole: c.speakerRole,
      topic: c.topic.trim(),
      takeaway: c.takeaway.trim(),
      verbatimQuote: c.verbatimQuote.trim(),
      sourceDoc: c.sourceDoc || (raw.hasTranscript === false ? 'pdf' : 'transcript'),
      groundingStatus: 'unverified',
    })),
    guidance: {
      periodLabel: raw.guidance?.periodLabel?.trim() || 'Next Quarter',
      metricLabel: raw.guidance?.metricLabel?.trim() || 'Revenue',
      unit: raw.guidance?.unit || 'money_b',
      consensusUnit: raw.guidance?.consensusUnit ?? raw.guidance?.unit ?? 'money_b',
      guidanceCurrency: raw.guidance?.guidanceCurrency?.trim().toUpperCase() || null,
      consensusCurrency: raw.guidance?.consensusCurrency?.trim().toUpperCase() || null,
      guidanceStatus: raw.guidance?.guidanceStatus,
      guidanceLow: raw.guidance?.guidanceLow ?? null,
      guidanceHigh: raw.guidance?.guidanceHigh ?? null,
      guidanceMid: null,
      consensusValue: raw.guidance?.consensusValue ?? null,
      deltaPct: null,
      deltaDisplay: null,
      direction: raw.guidance?.direction || 'REAFFIRMED',
      guidanceDisplay: '—',
      consensusDisplay: '—',
      summaryNote: raw.guidance?.summaryNote?.trim() || '',
      evidenceQuote: (raw.guidance?.evidenceQuote ?? '').trim(),
      sourceDoc: raw.guidance?.sourceDoc || 'pdf',
      groundingStatus: 'unverified',
      fullYearPeriodLabel: raw.guidance?.fullYearPeriodLabel?.trim() || null,
      fullYearLow: raw.guidance?.fullYearLow ?? null,
      fullYearHigh: raw.guidance?.fullYearHigh ?? null,
      fullYearConsensus: raw.guidance?.fullYearConsensus ?? null,
      fullYearDirection: raw.guidance?.fullYearDirection ?? null,
      fullYearEvidenceQuote: raw.guidance?.fullYearEvidenceQuote?.trim() || null,
      forwardMultipleLabel: raw.guidance?.forwardMultipleLabel?.trim() || null,
      forwardMultipleValue: raw.guidance?.forwardMultipleValue ?? null,
      forwardMultipleNote: raw.guidance?.forwardMultipleNote?.trim() || null,
      thesisIntactIf: [
        raw.guidance?.thesisIntactIf?.[0]?.trim() || 'Core KPI growth stays above consensus trajectory',
        raw.guidance?.thesisIntactIf?.[1]?.trim() || 'Operating margins hold or expand YoY',
      ],
      warningSignIf: [
        raw.guidance?.warningSignIf?.[0]?.trim() || 'Sequential deceleration in primary growth driver',
        raw.guidance?.warningSignIf?.[1]?.trim() || 'Margin compression or guidance cut below consensus',
      ],
    },
    forensicQuality: raw.forensicQuality
      ? {
          earningsQuality: {
            status: raw.forensicQuality.earningsQuality?.status || 'CLEAN',
            flagLabel: raw.forensicQuality.earningsQuality?.flagLabel?.trim() || null,
            summary: raw.forensicQuality.earningsQuality?.summary?.trim() || 'Operationally clean quarter with no material distortions.',
            constantCurrencyNote: raw.forensicQuality.earningsQuality?.constantCurrencyNote?.trim() || null,
            gaapVsNonGaapNote: raw.forensicQuality.earningsQuality?.gaapVsNonGaapNote?.trim() || null,
            core_eps_yoy_pct: raw.forensicQuality.earningsQuality?.core_eps_yoy_pct ?? null,
            headline_eps_yoy_pct: raw.forensicQuality.earningsQuality?.headline_eps_yoy_pct ?? null,
            one_off_label: raw.forensicQuality.earningsQuality?.one_off_label?.trim() || null,
            visuals: raw.forensicQuality.earningsQuality?.visuals
              ? {
                  gaapBridge: raw.forensicQuality.earningsQuality.visuals.gaapBridge
                    ? {
                        gaapLabel: raw.forensicQuality.earningsQuality.visuals.gaapBridge.gaapLabel,
                        gaapDisplay: raw.forensicQuality.earningsQuality.visuals.gaapBridge.gaapDisplay,
                        gaapValue: raw.forensicQuality.earningsQuality.visuals.gaapBridge.gaapValue ?? null,
                        nonGaapLabel: raw.forensicQuality.earningsQuality.visuals.gaapBridge.nonGaapLabel,
                        nonGaapDisplay: raw.forensicQuality.earningsQuality.visuals.gaapBridge.nonGaapDisplay,
                        nonGaapValue: raw.forensicQuality.earningsQuality.visuals.gaapBridge.nonGaapValue ?? null,
                        drivers: (raw.forensicQuality.earningsQuality.visuals.gaapBridge.drivers ?? []).slice(0, 3),
                        bullet: raw.forensicQuality.earningsQuality.visuals.gaapBridge.bullet,
                      }
                    : null,
                  fxComparison: raw.forensicQuality.earningsQuality.visuals.fxComparison
                    ? {
                        reportedPct: raw.forensicQuality.earningsQuality.visuals.fxComparison.reportedPct ?? null,
                        reportedDisplay: raw.forensicQuality.earningsQuality.visuals.fxComparison.reportedDisplay,
                        constantCurrencyPct: raw.forensicQuality.earningsQuality.visuals.fxComparison.constantCurrencyPct ?? null,
                        constantCurrencyDisplay: raw.forensicQuality.earningsQuality.visuals.fxComparison.constantCurrencyDisplay,
                        statusBadge: raw.forensicQuality.earningsQuality.visuals.fxComparison.statusBadge,
                        bullet: raw.forensicQuality.earningsQuality.visuals.fxComparison.bullet,
                      }
                    : null,
                  oneOffComparison: raw.forensicQuality.earningsQuality.visuals.oneOffComparison
                    ? {
                        headlineLabel: raw.forensicQuality.earningsQuality.visuals.oneOffComparison.headlineLabel,
                        headlineDisplay: raw.forensicQuality.earningsQuality.visuals.oneOffComparison.headlineDisplay,
                        headlineValue: raw.forensicQuality.earningsQuality.visuals.oneOffComparison.headlineValue ?? null,
                        coreLabel: raw.forensicQuality.earningsQuality.visuals.oneOffComparison.coreLabel,
                        coreDisplay: raw.forensicQuality.earningsQuality.visuals.oneOffComparison.coreDisplay,
                        coreValue: raw.forensicQuality.earningsQuality.visuals.oneOffComparison.coreValue ?? null,
                        statusBadge: raw.forensicQuality.earningsQuality.visuals.oneOffComparison.statusBadge,
                        bullet: raw.forensicQuality.earningsQuality.visuals.oneOffComparison.bullet,
                      }
                    : null,
                }
              : null,
            sourceDoc: raw.forensicQuality.earningsQuality?.sourceDoc || 'pdf',
            evidenceQuote: (raw.forensicQuality.earningsQuality?.evidenceQuote ?? '').trim(),
            groundingStatus: 'unverified',
          },
          cashConversion: {
            incomeMetricLabel: raw.forensicQuality.cashConversion?.incomeMetricLabel || 'Net Income',
            incomeActualM: raw.forensicQuality.cashConversion?.incomeActualM ?? null,
            fcfActualM: raw.forensicQuality.cashConversion?.fcfActualM ?? raw.marginCashflow?.fcfActualM ?? null,
            capexActualM: raw.forensicQuality.cashConversion?.capexActualM ?? raw.marginCashflow?.capexActualM ?? null,
            fcfConversionPct: null,
            capexToFcfPct: null,
            workingCapitalNote: raw.forensicQuality.cashConversion?.workingCapitalNote?.trim() || null,
            sourceDoc: raw.forensicQuality.cashConversion?.sourceDoc || 'pdf',
            evidenceQuote: (raw.forensicQuality.cashConversion?.evidenceQuote ?? '').trim(),
            groundingStatus: 'unverified',
          },
          pullForward: {
            detected: Boolean(raw.forensicQuality.pullForward?.detected),
            summary: raw.forensicQuality.pullForward?.summary?.trim() || 'No pull-forward orders or calendar distortion flagged.',
            sourceDoc: raw.forensicQuality.pullForward?.sourceDoc || 'transcript',
            evidenceQuote: (raw.forensicQuality.pullForward?.evidenceQuote ?? '').trim(),
            groundingStatus: 'unverified',
          },
          capitalAllocation: {
            buybacksM: raw.forensicQuality.capitalAllocation?.buybacksM ?? null,
            sbcM: raw.forensicQuality.capitalAllocation?.sbcM ?? null,
            dilutedSharesActualM: raw.forensicQuality.capitalAllocation?.dilutedSharesActualM ?? null,
            dilutedSharesPriorM: raw.forensicQuality.capitalAllocation?.dilutedSharesPriorM ?? null,
            dilutedShareCountYoYPct: null,
            sbcToBuybacksPct: null,
            summary: raw.forensicQuality.capitalAllocation?.summary?.trim() || 'No material capital allocation changes highlighted.',
            sourceDoc: raw.forensicQuality.capitalAllocation?.sourceDoc || 'pdf',
            evidenceQuote: (raw.forensicQuality.capitalAllocation?.evidenceQuote ?? '').trim(),
            groundingStatus: 'unverified',
          },
        }
      : undefined,
    balanceSheet: raw.balanceSheet
      ? {
          cashM: raw.balanceSheet.cashM ?? null,
          debtM: raw.balanceSheet.debtM ?? null,
          netCashM: null,
          summary: raw.balanceSheet.summary.trim(),
          sourceDoc: raw.balanceSheet.sourceDoc || 'pdf',
          evidenceQuote: (raw.balanceSheet.evidenceQuote ?? '').trim(),
          groundingStatus: 'unverified',
        }
      : undefined,
    priorQuarterContext:
      hasAnyCol3 && raw.priorQuarterContext
        ? {
            quartersIncluded: (raw.priorQuarterContext.quartersIncluded ?? []).map((q) => q.trim()).filter(Boolean),
            sequentialTrendSummary: (raw.priorQuarterContext.sequentialTrendSummary ?? '').trim(),
            guidanceTrackRecord: raw.priorQuarterContext.guidanceTrackRecord?.trim() || null,
            toneShiftNote: raw.priorQuarterContext.toneShiftNote?.trim() || null,
            promiseVsDelivery: (raw.priorQuarterContext.promiseVsDelivery ?? []).slice(0, 3).map((p, idx) => ({
              id: p.id?.trim() || `promise_${idx + 1}`,
              priorQuarterLabel: p.priorQuarterLabel.trim(),
              promise: p.promise.trim(),
              deliveryStatus: p.deliveryStatus || 'IN_PROGRESS',
              outcomeDetail: p.outcomeDetail.trim(),
              evidenceQuote: (p.evidenceQuote ?? '').trim(),
              sourceDoc: p.sourceDoc || 'pdf',
              groundingStatus: 'unverified',
            })),
            priorQuarterTrajectory: (raw.priorQuarterContext.priorQuarterTrajectory ?? []).slice(0, 4).map((t) => ({
              quarterLabel: t.quarterLabel.trim(),
              revenueDisplay: t.revenueDisplay?.trim() || null,
              epsDisplay: t.epsDisplay?.trim() || null,
              operatingMarginPct: t.operatingMarginPct ?? null,
              keyKpiSummary: t.keyKpiSummary?.trim() || null,
              evidenceQuote: (t.evidenceQuote ?? '').trim(),
              sourceDoc: t.sourceDoc || 'pdf',
              groundingStatus: 'unverified',
            })),
          }
        : null,
    reactionAnalysis: raw.reactionAnalysis
      ? {
          marketSignalBadge: (raw.reactionAnalysis.marketSignalBadge ?? '').trim().toUpperCase() || 'MARKET REACTION',
          verdictSummary: (raw.reactionAnalysis.verdictSummary ?? '').trim(),
          hypotheses: (raw.reactionAnalysis.hypotheses ?? []).slice(0, 3).map((h, idx) => ({
            id: h.id?.trim() || `rx_${idx + 1}`,
            driverTitle: (h.driverTitle ?? '').trim(),
            impact: h.impact === 'BULLISH' || h.impact === 'BEARISH' ? h.impact : 'MIXED',
            weightLabel: (h.weightLabel ?? '').trim().toUpperCase() || (idx === 0 ? 'PRIMARY CATALYST' : idx === 1 ? 'SECONDARY DRIVER' : 'MARKET OVERHANG'),
            explanation: (h.explanation ?? '').trim(),
            evidenceAnchor: (h.evidenceAnchor ?? '').trim(),
          })),
          overreactionCheck: (raw.reactionAnalysis.overreactionCheck ?? '').trim(),
        }
      : null,
    extractedAt: new Date().toISOString(),
    warnings: [],
    secKpiBaseline,
  }

  const grounded = recalculateAndGroundExtraction(normalized, currentCorpusText, fullCorpusText)

  const warnings: string[] = [...parserWarnings]
  for (const m of grounded.headlineMetrics) {
    if (m.groundingStatus === 'unverified') warnings.push(`Headline "${m.label}": Zitat nicht wörtlich im Textkorpus gefunden — bitte kurz prüfen.`)
  }
  for (const k of grounded.focusKpis) {
    if (k.groundingStatus === 'unverified') warnings.push(`Focus KPI "${k.name}": Beleg-Zitat bitte im Fakten-Check verifizieren.`)
  }
  for (const s of grounded.segments ?? []) {
    if (s.groundingStatus === 'unverified') warnings.push(`Segment "${s.name}": Beleg-Zitat bitte im Fakten-Check prüfen.`)
  }
  for (const c of grounded.callInsights) {
    if (c.groundingStatus === 'unverified') warnings.push(`Call-Zitat "${c.topic}": Zitat weicht leicht vom Quellenkorpus ab — bitte prüfen.`)
  }
  if (grounded.forensicQuality) {
    const fq = grounded.forensicQuality
    if (fq.earningsQuality.groundingStatus === 'unverified') warnings.push('Forensic Check (Earnings Quality): Beleg-Zitat bitte prüfen.')
    if (fq.cashConversion.groundingStatus === 'unverified') warnings.push('Forensic Check (Cash Conversion): Beleg-Zitat bitte prüfen.')
    if (fq.pullForward.groundingStatus === 'unverified') warnings.push('Forensic Check (Pull-Forward): Beleg-Zitat bitte prüfen.')
    if (fq.capitalAllocation.groundingStatus === 'unverified') warnings.push('Forensic Check (Capital Allocation): Beleg-Zitat bitte prüfen.')
  }
  if (grounded.balanceSheet && grounded.balanceSheet.groundingStatus === 'unverified') {
    warnings.push('Bilanz (Cash vs. Debt): Beleg-Zitat bitte prüfen.')
  }
  if (grounded.priorQuarterContext) {
    for (const p of grounded.priorQuarterContext.promiseVsDelivery) {
      if (p.groundingStatus === 'unverified') {
        warnings.push(`Vorquartal (${p.priorQuarterLabel}): Beleg-Zitat „${p.promise.slice(0, 40)}“ bitte prüfen.`)
      }
    }
    for (const t of grounded.priorQuarterContext.priorQuarterTrajectory) {
      if (t.groundingStatus === 'unverified') {
        warnings.push(`Vorquartals-Verlauf (${t.quarterLabel}): Beleg-Zitat bitte prüfen.`)
      }
    }
  }
  grounded.warnings = [...new Set([...grounded.warnings, ...warnings])]

  return grounded
}
