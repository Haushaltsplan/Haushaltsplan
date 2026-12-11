/**
 * Multimodaler Earnings-Extraktor (`server-only`):
 * Liest Konsens-Screenshot (Bild) / Konsens-Freitext, 1+ Quartals-PDFs (Press Release + Investor Deck)
 * und das komplette Earnings-Call-Transkript inkl. Q&A via Gemini (`GEMINI_API_KEY`).
 *
 * - Autonome KPI-Erkennung: identifiziert selbstständig die 2–3 kursbewegenden Wall-Street-KPIs.
 * - Zero Math: LLM liefert nur Rohzahlen + wörtliche `evidenceQuote`-Belege; alle Beat/Miss-%, YoY-%
 *   und Basispunkte berechnet danach deterministisch `recalculateAndGroundExtraction`.
 */
import 'server-only'

import { recalculateAndGroundExtraction } from '@/lib/youtube/earnings/earnings-math'
import type {
  AccountingBasis,
  EarningsCallSpeakerRole,
  EarningsExtraction,
  EarningsQualityStatus,
  GuidanceDirection,
  MetricUnit,
  SourceDocumentKind,
} from '@/lib/youtube/earnings/earnings-types'

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'
const MAX_INLINE_BYTES = 14 * 1024 * 1024
const MAX_PDF_CHARS = 110_000
const MAX_TRANSCRIPT_CHARS = 135_000

function geminiModelle(): string[] {
  const env = process.env.EARNINGS_GEMINI_MODELL?.split(/[,;\s]+/).filter(Boolean)
    ?? process.env.LONGFORM_GEMINI_SCHREIBEN?.split(/[,;\s]+/).filter(Boolean)
    ?? []
  return [...new Set([...env, 'gemini-4-argon', 'gemini-3.1-pro-preview', 'gemini-2.5-pro'])]
}

async function pdfBufferZuText(buf: Buffer): Promise<string> {
  try {
    const pdfParse = (await import('pdf-parse/lib/pdf-parse.js')).default
    const data = await pdfParse(buf)
    return (data.text || '').replace(/\s+/g, ' ').trim()
  } catch (e) {
    console.warn('[earnings-extractor] pdf-parse Fehler:', e)
    return ''
  }
}

function capTranscriptPreservingQa(raw: string, maxChars: number): string {
  const clean = raw.replace(/\r\n/g, '\n').trim()
  if (clean.length <= maxChars) return clean
  // Bewahrt sowohl Prepared Remarks (Anfang) als auch den Q&A-Teil (Ende)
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
  consensusText?: string
  consensusImage?: { mimeType: string; base64: string; name: string } | null
  pdfs: { name: string; buffer: Buffer }[]
  transcriptText: string
}

const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    ticker: { type: 'string' },
    companyName: { type: 'string' },
    quarterLabel: { type: 'string' },
    currency: { type: 'string' },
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
          sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'transcript', 'user_text'] },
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
          sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'transcript', 'user_text'] },
          evidenceQuote: { type: 'string' },
        },
        required: ['id', 'name', 'whyItMovesStock', 'unit', 'sourceDoc', 'evidenceQuote'],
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
              sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'transcript', 'user_text'] },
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
        sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'transcript', 'user_text'] },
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
          sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'transcript', 'user_text'] },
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
        guidanceLow: { type: 'number', nullable: true },
        guidanceHigh: { type: 'number', nullable: true },
        consensusValue: { type: 'number', nullable: true },
        direction: { type: 'string', enum: ['RAISED', 'REAFFIRMED', 'LOWERED', 'INITIATED', 'MIXED'] },
        summaryNote: { type: 'string' },
        evidenceQuote: { type: 'string' },
        sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'transcript', 'user_text'] },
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
            sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'transcript', 'user_text'] },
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
            sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'transcript', 'user_text'] },
            evidenceQuote: { type: 'string' },
          },
          required: ['incomeMetricLabel', 'sourceDoc', 'evidenceQuote'],
        },
        pullForward: {
          type: 'object',
          properties: {
            detected: { type: 'boolean' },
            summary: { type: 'string' },
            sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'transcript', 'user_text'] },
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
            sourceDoc: { type: 'string', enum: ['screenshot', 'pdf', 'transcript', 'user_text'] },
            evidenceQuote: { type: 'string' },
          },
          required: ['summary', 'sourceDoc', 'evidenceQuote'],
        },
      },
      required: ['earningsQuality', 'cashConversion', 'pullForward', 'capitalAllocation'],
    },
  },
  required: [
    'ticker',
    'companyName',
    'quarterLabel',
    'currency',
    'accountingBasisDefault',
    'stockReactionSummary',
    'headlineMetrics',
    'focusKpis',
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
}

const EXTRACTOR_SYSTEM = `You are an institutional equity research parser extracting structured quarterly earnings data.

CRITICAL RULES — ZERO MATH / STRICT GROUNDING:
1. NEVER compute beat/miss %, YoY %, margin bps, conversion ratios, or guidance deltas yourself. Only extract RAW numbers exactly as reported (e.g. actualValue, consensusValue, priorYearValue, actualPct, priorYearPct, guidanceLow, guidanceHigh, buybacksM, sbcM, dilutedSharesActualM, dilutedSharesPriorM).
2. UNIT CONSISTENCY:
   - Use "money_b" when values are in billions (e.g. $45.2B -> 45.2), "money_m" when in millions (e.g. $906M -> 906). Keep actualValue, consensusValue, and priorYearValue in the EXACT same unit!
   - For margins & percentage KPIs ("pct"), use raw percentage numbers (e.g. 51.3 for 51.3%).
   - For CapEx, FCF, Net/Operating Income, Buybacks, and SBC in marginCashflow & forensicQuality (capexActualM, fcfActualM, incomeActualM, buybacksM, sbcM), ALWAYS convert to MILLIONS (e.g. $2.4B -> 2400), and dilutedSharesActualM / dilutedSharesPriorM in MILLIONS of shares.
   - Match GAAP vs Non-GAAP apples-to-apples (if consensus is Non-GAAP EPS, compare against Non-GAAP actual EPS).
3. AUTONOMOUS FOCUS KPI IDENTIFICATION (2 to 3 KPIs):
   - Do NOT expect the user to specify KPIs. Inspect the company, Press Release, Investor Deck, and especially what analysts probe repeatedly in the Earnings Call Q&A!
   - Identify the 2–3 operational KPIs that actually move THIS company's stock (e.g. Net Bookings / EUV Systems for ASML, Cloud Revenue Growth for Alphabet/Microsoft, cRPO / Net New ARR for SaaS, Same-Store Sales for retail, FCF / Operating Margin if core driver).
   - Provide a concise 1-sentence "whyItMovesStock" explanation and optional "filingNote" (e.g. accounting shift, backlog seasonality, CapEx jump, FX impact).
4. FOUR MANDATORY FORENSIC EARNINGS-QUALITY CHECKS (strictly grounded with verbatim evidenceQuote):
   - (A) One-Time Items & GAAP-vs-Non-GAAP Bridge ("earningsQuality"): Check Other Income/Expense, unusual tax rates, legal/restructuring charges, and Reported vs. Constant Currency FX impact. Set status "CLEAN", "MIXED", or "DISTORTED" with a concise flagLabel (e.g. "FX TAILWIND +200 BPS" or "TAX RATE ONE-OFF") when distorted/mixed.
   - (B) Cash Conversion & CapEx ("cashConversion"): Extract quarterly Net Income or Operating Income in millions alongside FCF & CapEx in millions plus any working-capital drag/boost note.
   - (C) Pull-Forward & Seasonality ("pullForward"): Check transcript & release for customer order pull-forwards, tariff front-running, or calendar/53rd-week effects inflating the quarter.
   - (D) Quarterly Capital Allocation ("capitalAllocation"): Extract quarterly share buybacks ($M), Stock-Based Compensation ($M), and diluted share count (this quarter vs prior-year quarter in millions).
5. STRICT VERBATIM EVIDENCE QUOTES:
   - Every metric, KPI, margin line, forensic check, guidance item, and Call Decoder insight MUST include a short, verbatim "evidenceQuote" (or "verbatimQuote") copied word-for-word from the uploaded PDF text, transcript, consensus text, or visible in the consensus screenshot.
   - For Call Decoder: extract EXACTLY 3 high-signal takeaways covering management remarks AND critical analyst Q&A topics (demand, pricing power, competition, risks/CapEx). Each "verbatimQuote" must be an exact short quote (10–35 words) verbatim from the transcript!
6. GUIDANCE (NEXT QUARTER + FULL YEAR) & THESIS GUARDRAILS:
   - Extract Next Quarter guidance vs consensus AND Full Year guidance vs consensus (if provided in PDF/transcript/screenshot).
   - Provide exactly 2 crisp, measurable "thesisIntactIf" conditions (<= 11 words each) and 2 crisp "warningSignIf" conditions (<= 11 words each), grounded in the company's key KPIs and guidance.
7. ENGLISH ONLY: All labels, notes, takeaways, and guardrails must be crisp English.`

export async function extractQuarterlyEarnings(input: EarningsExtractInput): Promise<EarningsExtraction> {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || '').trim()
  if (!apiKey) throw new Error('GEMINI_API_KEY fehlt in .env.local.')

  const pdfTexts: { name: string; text: string }[] = []
  for (const pdf of input.pdfs) {
    const txt = await pdfBufferZuText(pdf.buffer)
    pdfTexts.push({ name: pdf.name, text: txt })
  }

  const combinedPdfText = pdfTexts
    .map((p) => (p.text ? `=== PDF: ${p.name} ===\n${p.text}` : ''))
    .filter(Boolean)
    .join('\n\n')

  const transcriptClean = (input.transcriptText || '').trim()
  const consensusClean = (input.consensusText || '').trim()

  if (!input.consensusImage && !consensusClean && !combinedPdfText && !transcriptClean) {
    throw new Error('Bitte mindestens Konsens-Daten, ein Earnings-PDF oder das Call-Transkript bereitstellen.')
  }

  // Vollständiger Korpus für deterministisches Verifizieren der wörtlichen Zitate
  const fullCorpusText = [consensusClean, combinedPdfText, transcriptClean].filter(Boolean).join('\n\n')

  const parts: Record<string, unknown>[] = []
  let inlineBytes = 0

  if (input.consensusImage?.base64) {
    const rawB64 = input.consensusImage.base64.replace(/^data:[^;]+;base64,/, '')
    const approxBytes = Math.ceil((rawB64.length * 3) / 4)
    if (approxBytes <= MAX_INLINE_BYTES) {
      parts.push({ inlineData: { mimeType: input.consensusImage.mimeType, data: rawB64 } })
      inlineBytes += approxBytes
    }
  }

  for (const pdf of input.pdfs) {
    if (inlineBytes + pdf.buffer.byteLength <= MAX_INLINE_BYTES) {
      parts.push({ inlineData: { mimeType: 'application/pdf', data: pdf.buffer.toString('base64') } })
      inlineBytes += pdf.buffer.byteLength
    }
  }

  const promptBlocks: string[] = [
    `USER HINTS:
- Ticker hint: ${input.tickerHint?.trim() || '(infer from documents)'}
- Quarter hint: ${input.quarterHint?.trim() || '(infer from documents)'}
- Accounting basis preference: ${input.accountingBasisHint || 'Auto'}
- Known stock reaction: ${input.stockReactionPct != null ? `${input.stockReactionPct}% (${input.stockReactionSession || 'After-Hours'})` : '(extract if mentioned, else null)'}`,
  ]

  if (input.consensusImage) {
    promptBlocks.push(`CONSENSUS SCREENSHOT ATTACHED: "${input.consensusImage.name}" — read consensus estimates, actuals, segment estimates, or next-quarter consensus directly from the image.`)
  }
  if (consensusClean) {
    promptBlocks.push(`CONSENSUS & MARKET REACTION FREE TEXT:\n${consensusClean}`)
  }
  if (combinedPdfText) {
    promptBlocks.push(`EXTRACTED PDF TEXT (Press Release / Investor Presentation):\n${combinedPdfText.slice(0, MAX_PDF_CHARS)}`)
  }
  if (transcriptClean) {
    promptBlocks.push(`EARNINGS CALL TRANSCRIPT (Prepared Remarks + Analyst Q&A):\n${capTranscriptPreservingQa(transcriptClean, MAX_TRANSCRIPT_CHARS)}`)
  }

  promptBlocks.push(
    `Extract:
1. headlineMetrics: up to 3 core headline comparison rows (Revenue, EPS, Free Cash Flow — or whichever are available with consensus/actuals).
2. focusKpis: 2 to 3 autonomously identified stock-moving operational KPIs (with actual, priorYear, consensus if known, whyItMovesStock, filingNote, evidenceQuote).
3. marginCashflow: Gross Margin, Operating Margin, Net Margin (and/or FCF Margin) with actualPct & priorYearPct, plus CapEx & FCF in millions and any oneTimeOrAccountingNote (GAAP vs Non-GAAP gap, restructuring, CapEx spike).
4. callInsights: EXACTLY 3 high-signal Earnings Call insights (management + critical Analyst Q&A) with verbatimQuote copied verbatim from the transcript.
5. guidance: Next quarter guidance AND full-year guidance (fullYearLow/High/Consensus/Direction if provided) vs consensus, optional forward multiple, and 2+2 crisp Thesis Guardrails (thesisIntactIf / warningSignIf).
6. forensicQuality: All 4 mandatory forensic checks (earningsQuality: one-time items, unusual tax/other income, GAAP vs Non-GAAP, Reported vs Constant Currency FX; cashConversion: Net/Operating Income vs FCF & CapEx + working capital; pullForward: pull-forward orders / calendar / seasonality; capitalAllocation: quarterly Buybacks $M, SBC $M, Diluted Share Count actual vs prior year in M) — each backed by a verbatim evidenceQuote.`,
  )

  parts.push({ text: promptBlocks.join('\n\n') })

  let raw: RawGeminiExtraction | null = null
  let lastError = 'Unbekannter Gemini-Fehler'
  for (const modell of geminiModelle()) {
    const url = `${GEMINI_BASE}/${encodeURIComponent(modell)}:generateContent?key=${encodeURIComponent(apiKey)}`
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: EXTRACTOR_SYSTEM }] },
          contents: [{ role: 'user', parts }],
          generationConfig: {
            temperature: 0.15,
            maxOutputTokens: 12_000,
            responseMimeType: 'application/json',
            responseSchema: EXTRACTION_SCHEMA,
          },
        }),
        signal: AbortSignal.timeout(150_000),
      })
      if (!res.ok) {
        const txt = await res.text()
        lastError = `${modell} HTTP ${res.status}: ${txt.slice(0, 260)}`
        if (res.status === 404 || res.status === 429 || res.status >= 500) continue
        throw new Error(lastError)
      }
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
      const txt = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim()
      if (!txt) {
        lastError = `${modell} lieferte leere Antwort.`
        continue
      }
      raw = JSON.parse(txt) as RawGeminiExtraction
      break
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e)
    }
  }

  if (!raw) {
    throw new Error(`Earnings-Extraktion fehlgeschlagen: ${lastError}`)
  }

  const normalized: Omit<EarningsExtraction, 'facts'> = {
    schemaVersion: 1,
    ticker: (raw.ticker || input.tickerHint || 'TICKER').trim().toUpperCase(),
    companyName: (raw.companyName || raw.ticker || input.tickerHint || 'Company').trim(),
    quarterLabel: (raw.quarterLabel || input.quarterHint || 'Latest Quarter').trim(),
    currency: (raw.currency || 'USD').trim().toUpperCase(),
    accountingBasisDefault: raw.accountingBasisDefault || 'Non-GAAP',
    stockReactionPct: input.stockReactionPct != null ? input.stockReactionPct : (raw.stockReactionPct ?? null),
    stockReactionSession: input.stockReactionSession ?? raw.stockReactionSession ?? 'After-Hours',
    stockReactionSummary: raw.stockReactionSummary?.trim() || 'Market reacted to headline results and forward commentary.',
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
      sourceDoc: c.sourceDoc || 'transcript',
      groundingStatus: 'unverified',
    })),
    guidance: {
      periodLabel: raw.guidance?.periodLabel?.trim() || 'Next Quarter',
      metricLabel: raw.guidance?.metricLabel?.trim() || 'Revenue',
      unit: raw.guidance?.unit || 'money_b',
      consensusUnit: raw.guidance?.consensusUnit ?? raw.guidance?.unit ?? 'money_b',
      guidanceCurrency: raw.guidance?.guidanceCurrency?.trim().toUpperCase() || null,
      consensusCurrency: raw.guidance?.consensusCurrency?.trim().toUpperCase() || null,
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
    extractedAt: new Date().toISOString(),
    warnings: [],
  }

  const grounded = recalculateAndGroundExtraction(normalized, fullCorpusText)

  // Transparente Hinweise zu unbestätigten Zitaten ergänzen
  const warnings: string[] = []
  for (const m of grounded.headlineMetrics) {
    if (m.groundingStatus === 'unverified') warnings.push(`Headline "${m.label}": Zitat nicht wörtlich im Textkorpus gefunden — bitte kurz prüfen.`)
  }
  for (const k of grounded.focusKpis) {
    if (k.groundingStatus === 'unverified') warnings.push(`Focus KPI "${k.name}": Beleg-Zitat bitte im 30s-Check verifizieren.`)
  }
  for (const c of grounded.callInsights) {
    if (c.groundingStatus === 'unverified') warnings.push(`Call-Zitat "${c.topic}": Zitat weicht leicht vom Transkript ab — bitte prüfen.`)
  }
  if (grounded.forensicQuality) {
    const fq = grounded.forensicQuality
    if (fq.earningsQuality.groundingStatus === 'unverified') warnings.push('Forensic Check (Earnings Quality): Beleg-Zitat bitte im 30s-Check prüfen.')
    if (fq.cashConversion.groundingStatus === 'unverified') warnings.push('Forensic Check (Cash Conversion): Beleg-Zitat bitte im 30s-Check prüfen.')
    if (fq.pullForward.groundingStatus === 'unverified') warnings.push('Forensic Check (Pull-Forward): Beleg-Zitat bitte im 30s-Check prüfen.')
    if (fq.capitalAllocation.groundingStatus === 'unverified') warnings.push('Forensic Check (Capital Allocation): Beleg-Zitat bitte im 30s-Check prüfen.')
  }
  grounded.warnings = [...new Set([...grounded.warnings, ...warnings])]

  return grounded
}
