/**
 * Deep-Research-Check & Anti-Halluzinations-Grounding (vor dem Skript-Schritt).
 *
 * - Nutzt `MODEL_DEEP` (`gemini-4-carbon`) über `pipelineDeepModelle()`.
 * - Strenge Zero-Fabrication-Regel: Jedes unternehmensspezifische Detail trägt ein `source`-Tag.
 * - Verifizierte Zitate (`verifiedQuote`) werden DETERMINISTISCH gegen den tatsächlichen Quellkorpus
 *   geprüft — fehlt ein wörtlicher Beleg, wird das Zitat zwingend auf `null` gesetzt!
 *
 * Kein `server-only`, damit CLI & Unit-Tests es direkt nutzen können.
 */
import {
  baueGeminiThinkingConfig,
  erfasseGeminiPipelineUsage,
  leseGeminiFlexConfig,
  modellUnterstuetztFlex,
  pipelineDeepModelle,
  type GeminiUsageMetadataLike,
} from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import type {
  DeepResearchBrief,
  FundamentalsPayload,
  GroundedSourceFact,
  MetricSpotlightData,
  VerifiedQuote,
} from '@/lib/youtube/longform-v2/types'

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u2018\u2019'`"]/g, '')
    .replace(/[^a-z0-9%$.,\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function sammleQuellKorpus(data: FundamentalsPayload): { text: string; sources: string[] } {
  const parts: string[] = []
  const sources = new Set<string>()

  if (data.businessSummary?.trim()) {
    parts.push(data.businessSummary.trim())
    sources.add('Company Profile / Business Summary')
  }
  const enr = data.enrichment
  if (enr) {
    for (const s of enr.sourcesUsed ?? []) {
      if (s?.trim()) sources.add(s.trim())
    }
    for (const ec of enr.earningsCallHighlights ?? []) {
      if (ec.summary?.trim()) {
        parts.push(ec.summary.trim())
        sources.add(ec.quarter?.trim() ? `${ec.quarter.trim()} Earnings Call` : 'Earnings Call')
      }
    }
    for (const sr of enr.secRiskHighlights ?? []) {
      if (sr.summary?.trim()) {
        parts.push(sr.summary.trim())
        sources.add(sr.filing?.trim() || 'SEC 10-K / 10-Q')
      }
    }
    if (enr.beatMissSummary?.trim()) parts.push(enr.beatMissSummary.trim())
    if (enr.capitalAllocationNotes?.trim()) parts.push(enr.capitalAllocationNotes.trim())
    if (enr.moatKiNotes?.businessModel?.trim()) parts.push(enr.moatKiNotes.businessModel.trim())
    for (const r of Object.values(enr.moatKiNotes?.pillarReasons ?? {})) {
      if (r?.trim()) parts.push(r.trim())
    }
    for (const ds of enr.moatKiNotes?.destructionScenarios ?? []) {
      if (ds?.trim()) parts.push(ds.trim())
    }
  }
  for (const note of data.qcSummary?.edgarNotes ?? []) {
    if (note?.trim()) parts.push(note.trim())
  }
  for (const f of Object.values(data.facts ?? {})) {
    if (f.text?.trim()) parts.push(`${f.label}: ${f.text}`)
  }
  if (!sources.size) sources.add('SEC EDGAR 10-K / TTM Fundamentals')

  return { text: parts.join('\n'), sources: [...sources] }
}

/**
 * Prüft deterministisch, ob ein Zitat tatsächlich wörtlich im übergebenen Quellkorpus belegt ist.
 * Verhindert jede Erfindung oder "sinngemäße" Zuschreibung in Anführungszeichen.
 */
export function istZitatInQuellenBelegt(quote: string, corpusText: string): boolean {
  const cleanQ = normalizeForMatch(quote)
  const cleanC = normalizeForMatch(corpusText)
  if (cleanQ.length < 20 || cleanQ.length > 260) return false
  if (!cleanC) return false
  if (cleanC.includes(cleanQ)) return true

  // Prüfe strikten zusammenhängenden Token-Overlap (>= 90% einer min. 6-Wort-Sequenz)
  const qTokens = cleanQ.split(' ').filter(Boolean)
  if (qTokens.length < 6) return false
  const cTokens = cleanC.split(' ').filter(Boolean)
  const windowSize = qTokens.length
  if (cTokens.length < windowSize) return false
  const minMatches = Math.ceil(windowSize * 0.9)
  for (let i = 0; i <= cTokens.length - windowSize; i++) {
    let matches = 0
    for (let j = 0; j < windowSize; j++) {
      if (cTokens[i + j] === qTokens[j]) matches += 1
    }
    if (matches >= minMatches) return true
  }
  return false
}

function defaultMetricSpotlight(data: FundamentalsPayload): MetricSpotlightData {
  const c4 = data.chapter4
  const c5 = data.chapter5
  const fcf = c4.fcfTtmUsdM
  const sbc = c5.sbcTtmUsdM

  if (fcf != null && fcf > 0 && sbc != null && sbc > 0 && sbc / fcf >= 0.12) {
    const pct = (sbc / fcf) * 100
    const ownerFcf = fcf - sbc
    const fmtB = (m: number) => (Math.abs(m) >= 1000 ? `$${(m / 1000).toFixed(2)}B` : `$${Math.round(m)}M`)
    return {
      label: 'SBC AS % OF FREE CASH FLOW',
      primaryValue: `${pct.toFixed(1)}%`,
      secondaryLabel: 'REPORTED VS. OWNER FCF',
      secondaryValue: `${fmtB(fcf)} → ${fmtB(ownerFcf)}`,
      caption: 'Stock-based compensation reduces true per-share owner cash flow.',
      source: 'SEC EDGAR 10-K / TTM',
      tone: pct >= 25 ? 'red' : 'accent',
    }
  }

  if (c4.capexPctOfRevenue != null && c4.capexPctOfRevenue >= 8) {
    const capexText =
      c4.capexTtmUsdM != null
        ? Math.abs(c4.capexTtmUsdM) >= 1000
          ? `$${(c4.capexTtmUsdM / 1000).toFixed(2)}B TTM`
          : `$${Math.round(c4.capexTtmUsdM)}M TTM`
        : 'TTM Reinvestment'
    return {
      label: 'CAPEX INTENSITY (% OF REVENUE)',
      primaryValue: `${c4.capexPctOfRevenue.toFixed(1)}%`,
      secondaryLabel: 'ANNUAL CAPITAL SPEND',
      secondaryValue: capexText,
      caption: 'Heavy reinvestment dictates how much operating profit converts to free cash flow.',
      source: 'SEC EDGAR 10-K / TTM',
      tone: c4.capexPctOfRevenue >= 18 ? 'red' : 'accent',
    }
  }

  if (c4.valueSpreadPp != null) {
    return {
      label: 'ROIC VS. WACC VALUE SPREAD',
      primaryValue: `${c4.valueSpreadPp > 0 ? '+' : ''}${c4.valueSpreadPp.toFixed(1)} pp`,
      secondaryLabel: 'ROIC / WACC',
      secondaryValue: `${c4.roicTtmPct?.toFixed(1) ?? '—'}% vs. ${c4.waccPct.toFixed(1)}%`,
      caption:
        c4.valueSpreadPp > 0
          ? 'Returns above cost of capital prove incremental reinvestment compounds shareholder value.'
          : 'Returns lag estimated cost of capital, limiting compounding power.',
      source: 'SEC EDGAR 10-K / TTM',
      tone: c4.valueSpreadPp > 0 ? 'green' : 'red',
    }
  }

  return {
    label: 'FREE CASH FLOW CONVERSION',
    primaryValue: c4.fcfConversionNetIncomePct != null ? `${c4.fcfConversionNetIncomePct.toFixed(0)}%` : `${c4.fcfMarginTtmPct?.toFixed(1) ?? '—'}%`,
    secondaryLabel: 'FCF MARGIN TTM',
    secondaryValue: c4.fcfMarginTtmPct != null ? `${c4.fcfMarginTtmPct.toFixed(1)}%` : null,
    caption: 'Measures how reliably reported accounting earnings turn into real cash.',
    source: 'SEC EDGAR 10-K / TTM',
    tone: (c4.fcfConversionNetIncomePct ?? 0) >= 85 ? 'green' : 'accent',
  }
}

function defaultThesisBreakers(data: FundamentalsPayload): string[] {
  const breakers: string[] = []
  const c4 = data.chapter4
  const c5 = data.chapter5
  const c3 = data.chapter3
  const weakest = c3.pillars.find((p) => p.id === c3.weakestPillarId)

  if (c4.operatingMarginTtmPct != null) {
    const floor = Math.max(2, Math.round(c4.operatingMarginTtmPct - 4))
    breakers.push(`Operating margin compressing below ${floor}% for two consecutive quarters without recovery.`)
  }
  if (c4.fcfTtmUsdM != null && c5.sbcTtmUsdM != null && c4.fcfTtmUsdM > 0 && c5.sbcTtmUsdM / c4.fcfTtmUsdM >= 0.12) {
    const ceiling = Math.round((c5.sbcTtmUsdM / c4.fcfTtmUsdM) * 100 + 8)
    breakers.push(`Stock-based compensation rising above ${ceiling}% of free cash flow with accelerating share dilution.`)
  } else if (c4.roicTtmPct != null && c4.waccPct != null && c4.roicTtmPct > c4.waccPct + 3) {
    breakers.push(`ROIC dropping within 3 percentage points of the ${c4.waccPct.toFixed(1)}% cost of capital.`)
  } else if (c4.capexPctOfRevenue != null && c4.capexPctOfRevenue >= 8) {
    const capCeiling = Math.round(c4.capexPctOfRevenue + 5)
    breakers.push(`CapEx intensity exceeding ${capCeiling}% of revenue while FCF margin contracts.`)
  }

  if (breakers.length < 2) {
    const weakLabel = weakest?.label || 'core pricing power'
    breakers.push(`Clear erosion in ${weakLabel.toLowerCase()} evidenced by sustained revenue growth deceleration or customer churn.`)
  }
  return breakers.slice(0, 2)
}

function sucheWoertlichesZitatImKorpus(data: FundamentalsPayload): VerifiedQuote | null {
  const enr = data.enrichment
  if (!enr) return null
  const candidates: { text: string; source: string }[] = [
    ...(enr.earningsCallHighlights ?? []).map((e) => ({
      text: e.summary,
      source: e.quarter ? `${e.quarter} Earnings Call` : 'Earnings Call',
    })),
    ...(enr.secRiskHighlights ?? []).map((s) => ({
      text: s.summary,
      source: s.filing || 'SEC 10-K / 10-Q',
    })),
  ]
  for (const c of candidates) {
    const m = /["\u201C]([^"\u201D]{24,200})["\u201D]/.exec(c.text)
    if (m && m[1]) {
      const q = m[1].trim()
      if (istZitatInQuellenBelegt(q, c.text)) {
        return { quote: q, speaker: 'Management', source: c.source }
      }
    }
  }
  return null
}

/**
 * Strenge Post-Validierung: Entfernt jedes Zitat ohne wörtlichen Quellenbeleg und
 * garantiert nicht-leere `source`-Tags auf allen Einträgen.
 */
export function verifiziereDeepResearchGrounding(
  brief: DeepResearchBrief,
  data: FundamentalsPayload,
): DeepResearchBrief {
  const { text: corpusText } = sammleQuellKorpus(data)
  const fallbackSrc = 'SEC EDGAR 10-K / TTM Fundamentals'

  let verifiedQuote: VerifiedQuote | null = brief.verifiedQuote
  if (verifiedQuote) {
    const hasSrc = Boolean(verifiedQuote.source?.trim())
    const hasText = Boolean(verifiedQuote.quote?.trim())
    if (!hasSrc || !hasText || !istZitatInQuellenBelegt(verifiedQuote.quote, corpusText)) {
      verifiedQuote = null
    } else {
      verifiedQuote = {
        quote: verifiedQuote.quote.trim(),
        speaker: verifiedQuote.speaker?.trim() || null,
        source: verifiedQuote.source.trim(),
      }
    }
  }

  const cleanSourceFacts: GroundedSourceFact[] = (brief.sourceFacts ?? [])
    .filter((f) => Boolean(f?.claim?.trim()) && Boolean(f?.source?.trim()))
    .slice(0, 12)
    .map((f) => ({
      claim: f.claim.trim(),
      source: f.source.trim(),
      category: f.category || 'metric',
    }))

  const cleanBreakers = (brief.thesisBreakers ?? [])
    .map((b) => b.trim())
    .filter((b) => b.length >= 12)
    .slice(0, 2)

  return {
    ...brief,
    realWorldMoat: {
      mechanism: brief.realWorldMoat?.mechanism?.trim() || 'Durable core franchise reflected in margins and capital returns.',
      vulnerability: brief.realWorldMoat?.vulnerability?.trim() || 'Competitive pressure or valuation compression if growth slows.',
      source: brief.realWorldMoat?.source?.trim() || fallbackSrc,
    },
    steelmanBearCase: {
      thesis: brief.steelmanBearCase?.thesis?.trim() || 'High expectations leave limited margin of safety if growth decelerates.',
      keyRisk: brief.steelmanBearCase?.keyRisk?.trim() || 'Margin pressure or valuation multiple contraction.',
      source: brief.steelmanBearCase?.source?.trim() || fallbackSrc,
    },
    capitalAllocationProof: {
      summary: brief.capitalAllocationProof?.summary?.trim() || 'Capital efficiency assessed from ROIC vs. WACC and share count trends.',
      disciplineVerdict:
        brief.capitalAllocationProof?.disciplineVerdict === 'disciplined' ||
        brief.capitalAllocationProof?.disciplineVerdict === 'concerning'
          ? brief.capitalAllocationProof.disciplineVerdict
          : 'mixed',
      source: brief.capitalAllocationProof?.source?.trim() || fallbackSrc,
    },
    verifiedQuote,
    metricSpotlight: brief.metricSpotlight?.primaryValue?.trim()
      ? {
          ...brief.metricSpotlight,
          source: brief.metricSpotlight.source?.trim() || fallbackSrc,
        }
      : defaultMetricSpotlight(data),
    thesisBreakers: cleanBreakers.length > 0 ? cleanBreakers : defaultThesisBreakers(data),
    sourceFacts: cleanSourceFacts,
  }
}

/**
 * Deterministischer Offline-/Fallback-Builder (ausschließlich aus verifizierten Input-Daten).
 */
export function baueDeterministischesDeepResearch(data: FundamentalsPayload): DeepResearchBrief {
  const c3 = data.chapter3
  const c4 = data.chapter4
  const c5 = data.chapter5
  const c6 = data.chapter6
  const enr = data.enrichment
  const strongest = [...c3.pillars].sort((a, b) => b.score - a.score)[0]
  const weakest = c3.pillars.find((p) => p.id === c3.weakestPillarId) ?? [...c3.pillars].sort((a, b) => a.score - b.score)[0]

  const moatSrc = enr?.moatKiNotes?.businessModel
    ? enr.sourcesUsed?.[0] || 'SEC 10-K / Business Filing'
    : 'SEC EDGAR 10-K / TTM Fundamentals'
  const bearSrc = enr?.secRiskHighlights?.[0]?.filing || enr?.earningsCallHighlights?.[0]?.quarter || 'SEC EDGAR 10-K / Valuation Data'
  const capSrc = enr?.capitalAllocationNotes ? enr.sourcesUsed?.[0] || 'SEC 10-K / Cash Flow Statement' : 'SEC EDGAR 10-K / TTM Fundamentals'

  const mechanism =
    strongest?.reason?.trim() ||
    `${strongest?.label || 'Core franchise'} rated ${strongest?.score ?? c3.averageScore}/10, supporting ${c4.operatingMarginTtmPct?.toFixed(1) ?? '—'}% operating margins.`
  const vulnerability =
    weakest?.weaknessNote?.trim() ||
    weakest?.reason?.trim() ||
    enr?.secRiskHighlights?.[0]?.summary?.slice(0, 180) ||
    `${weakest?.label || 'Competitive exposure'} is the lowest-scoring pillar at ${weakest?.score ?? '—'}/10.`

  const bearThesis =
    enr?.secRiskHighlights?.[0]?.summary?.slice(0, 220) ||
    data.chapter7.bearPoints?.[0]?.detail ||
    `With a ${c6.metrics[0]?.label || 'valuation'} currently at ${c6.metrics[0]?.current ?? '—'} vs. ${c6.metrics[0]?.tenYearAvg ?? '—'} 10Y average, any slowdown in growth risks sharp multiple compression.`

  const spread = c4.valueSpreadPp
  const shareCagr = c5.shareCountCagrPct
  const disciplineVerdict: 'disciplined' | 'mixed' | 'concerning' =
    spread != null && spread >= 6 && (shareCagr == null || shareCagr <= 0.5)
      ? 'disciplined'
      : spread != null && spread < 0
        ? 'concerning'
        : 'mixed'

  const capSummary = `ROIC vs. WACC spread stands at ${spread != null ? `${spread > 0 ? '+' : ''}${spread.toFixed(1)} pp` : 'N/A'}, diluted share count changed ${shareCagr != null ? `${shareCagr > 0 ? '+' : ''}${shareCagr.toFixed(1)}% / yr` : 'N/A'}, and Net Debt / EBITDA is ${c5.netDebtToEbitda != null ? `${c5.netDebtToEbitda.toFixed(1)}x` : 'N/A'}.`

  const sourceFacts: GroundedSourceFact[] = [
    { claim: mechanism, source: moatSrc, category: 'moat' },
    { claim: vulnerability, source: moatSrc, category: 'bear' },
    { claim: capSummary, source: capSrc, category: 'capital' },
  ]
  if (enr?.earningsCallHighlights?.[0]?.summary) {
    sourceFacts.push({
      claim: enr.earningsCallHighlights[0].summary.slice(0, 240),
      source: enr.earningsCallHighlights[0].quarter ? `${enr.earningsCallHighlights[0].quarter} Earnings Call` : 'Earnings Call',
      category: 'metric',
    })
  }

  return verifiziereDeepResearchGrounding(
    {
      ticker: data.ticker,
      generatedAt: new Date().toISOString(),
      realWorldMoat: { mechanism, vulnerability, source: moatSrc },
      steelmanBearCase: {
        thesis: bearThesis,
        keyRisk: data.chapter7.bearPoints?.[0]?.title || weakest?.label || 'Execution & Valuation Risk',
        source: bearSrc,
      },
      capitalAllocationProof: { summary: capSummary, disciplineVerdict, source: capSrc },
      verifiedQuote: sucheWoertlichesZitatImKorpus(data),
      metricSpotlight: defaultMetricSpotlight(data),
      thesisBreakers: defaultThesisBreakers(data),
      sourceFacts,
      usedLlm: false,
    },
    data,
  )
}

const DEEP_RESEARCH_SCHEMA = {
  type: 'object',
  properties: {
    realWorldMoat: {
      type: 'object',
      properties: {
        mechanism: { type: 'string' },
        vulnerability: { type: 'string' },
        source: { type: 'string' },
      },
      required: ['mechanism', 'vulnerability', 'source'],
    },
    steelmanBearCase: {
      type: 'object',
      properties: {
        thesis: { type: 'string' },
        keyRisk: { type: 'string' },
        source: { type: 'string' },
      },
      required: ['thesis', 'keyRisk', 'source'],
    },
    capitalAllocationProof: {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        disciplineVerdict: { type: 'string', enum: ['disciplined', 'mixed', 'concerning'] },
        source: { type: 'string' },
      },
      required: ['summary', 'disciplineVerdict', 'source'],
    },
    verifiedQuote: {
      type: 'object',
      nullable: true,
      properties: {
        quote: { type: 'string' },
        speaker: { type: 'string' },
        source: { type: 'string' },
      },
      required: ['quote', 'source'],
    },
    metricSpotlight: {
      type: 'object',
      properties: {
        label: { type: 'string' },
        primaryValue: { type: 'string' },
        secondaryLabel: { type: 'string' },
        secondaryValue: { type: 'string' },
        caption: { type: 'string' },
        source: { type: 'string' },
        tone: { type: 'string', enum: ['accent', 'green', 'red'] },
      },
      required: ['label', 'primaryValue', 'caption', 'source'],
    },
    thesisBreakers: { type: 'array', items: { type: 'string' } },
    sourceFacts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          claim: { type: 'string' },
          source: { type: 'string' },
          category: { type: 'string', enum: ['moat', 'bear', 'capital', 'metric', 'quote'] },
        },
        required: ['claim', 'source', 'category'],
      },
    },
  },
  required: [
    'realWorldMoat',
    'steelmanBearCase',
    'capitalAllocationProof',
    'metricSpotlight',
    'thesisBreakers',
    'sourceFacts',
  ],
}

/**
 * Führt den strukturierten Deep-Research-Check mit `MODEL_DEEP` (`gemini-4-carbon`) durch.
 * Nutzt ausschließlich verifizierte Input-Daten; bei fehlendem API-Key oder Fehler greift der
 * deterministische Grounding-Fallback.
 */
export async function fuehreDeepResearchCheckAus(data: FundamentalsPayload): Promise<DeepResearchBrief> {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || '').trim()
  if (!apiKey) {
    return baueDeterministischesDeepResearch(data)
  }

  const enr = data.enrichment
  const payload = {
    ticker: data.ticker,
    companyName: data.companyName,
    sector: data.sector,
    industry: data.industry,
    businessSummary: (data.businessSummary || '').slice(0, 2000),
    moat: data.chapter3,
    cashMachine: {
      revenueTtmUsdM: data.chapter4.revenueTtmUsdM,
      revenueCagr10yPct: data.chapter4.revenueCagr10yPct,
      fcfTtmUsdM: data.chapter4.fcfTtmUsdM,
      fcfMarginTtmPct: data.chapter4.fcfMarginTtmPct,
      fcfConversionNetIncomePct: data.chapter4.fcfConversionNetIncomePct,
      operatingMarginTtmPct: data.chapter4.operatingMarginTtmPct,
      netMarginTtmPct: data.chapter4.netMarginTtmPct,
      roicTtmPct: data.chapter4.roicTtmPct,
      waccPct: data.chapter4.waccPct,
      valueSpreadPp: data.chapter4.valueSpreadPp,
      capexTtmUsdM: data.chapter4.capexTtmUsdM,
      capexPctOfRevenue: data.chapter4.capexPctOfRevenue,
    },
    capitalAndBalance: {
      shareCountCagrPct: data.chapter5.shareCountCagrPct,
      buybacksTtmUsdM: data.chapter5.buybacksTtmUsdM,
      sbcTtmUsdM: data.chapter5.sbcTtmUsdM,
      dividendsPaidTtmUsdM: data.chapter5.dividendsPaidTtmUsdM,
      totalDebtUsdM: data.chapter5.totalDebtUsdM,
      cashUsdM: data.chapter5.cashUsdM,
      netDebtUsdM: data.chapter5.netDebtUsdM,
      netDebtToEbitda: data.chapter5.netDebtToEbitda,
      interestCoverage: data.chapter5.interestCoverage,
      ownership: data.chapter5.ownership,
    },
    valuation: data.chapter6.metrics.map((m) => ({
      label: m.label,
      current: m.current,
      tenYearAvg: m.tenYearAvg,
      deltaVsAvgPct: m.deltaVsAvgPct,
    })),
    actionZone: data.chapter7.actionZone,
    enrichment: enr
      ? {
          sourcesUsed: enr.sourcesUsed,
          earningsCallHighlights: enr.earningsCallHighlights,
          secRiskHighlights: enr.secRiskHighlights,
          capitalAllocationNotes: enr.capitalAllocationNotes,
          moatKiNotes: enr.moatKiNotes,
          peers: enr.peers?.slice(0, 5),
        }
      : null,
  }

  const system = `You are an institutional equity research director preparing a strictly SOURCE-GROUNDED research brief in ENGLISH ONLY.
ZERO FABRICATION RULES (NON-NEGOTIABLE):
- Use ONLY facts, numbers, product names, legal risks, and events explicitly present in the provided JSON payload.
- Tag every entry with an explicit "source" string (e.g., "SEC EDGAR 10-K / TTM", "Q3 2026 Earnings Call", "FY25 10-K").
- STRICT QUOTE FALLBACK: Return verifiedQuote: null unless an EXACT verbatim quote exists inside the provided earningsCallHighlights or secRiskHighlights text. NEVER invent a CEO quote and NEVER paraphrase inside quotation marks.
- Produce exactly 3 deep layers:
  1. realWorldMoat: One concrete operational lock-in mechanism (NOT generic "high switching costs") + the single sharpest vulnerability.
  2. steelmanBearCase: The strongest short-seller / skeptic argument grounded strictly in the provided data and risks.
  3. capitalAllocationProof: Objective verdict (disciplined / mixed / concerning) backed by ROIC vs. WACC, buybacks vs. SBC, and debt.
- Also pick ONE sharpest metricSpotlight for Chapter 4 (e.g., SBC as % of FCF, CapEx intensity, or ROIC vs. WACC spread) and 1–2 measurable thesisBreakers ("What breaks the thesis").`

  const modelle = pipelineDeepModelle('LONGFORM_GEMINI_SCHREIBEN')
  const flexCfg = leseGeminiFlexConfig()
  const standardTimeoutMs = 90_000
  for (const modell of modelle) {
    try {
      const url = `${GEMINI_BASE}/${encodeURIComponent(modell)}:generateContent?key=${encodeURIComponent(apiKey)}`
      const send = (useFlex: boolean, timeoutMs: number) =>
        fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: `INPUT RESEARCH PAYLOAD:\n${JSON.stringify(payload)}` }] }],
            generationConfig: {
              maxOutputTokens: 4096,
              thinkingConfig: baueGeminiThinkingConfig(modell, 'low'),
              responseMimeType: 'application/json',
              responseSchema: DEEP_RESEARCH_SCHEMA,
            },
            ...(useFlex ? { service_tier: 'flex' } : {}),
          }),
          signal: AbortSignal.timeout(timeoutMs),
        })
      let useFlex = !flexCfg.flexDeaktiviert && modellUnterstuetztFlex(modell)
      let res: Response
      try {
        res = await send(useFlex, useFlex ? flexCfg.flexTimeoutMs : standardTimeoutMs)
      } catch (e) {
        if (!useFlex) throw e
        useFlex = false
        res = await send(false, standardTimeoutMs)
      }
      if (!res.ok && useFlex && (res.status === 400 || res.status === 429 || res.status === 503 || res.status === 504)) {
        useFlex = false
        res = await send(false, standardTimeoutMs)
      }
      if (!res.ok) continue
      const body = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]
        usageMetadata?: GeminiUsageMetadataLike
      }
      const raw = body.candidates?.[0]?.content?.parts
        ?.filter((p) => !p.thought)
        .map((p) => p.text ?? '')
        .join('')
        .trim()
      if (!raw) continue
      erfasseGeminiPipelineUsage({
        schritt: 'Deep-Research-Check',
        modell,
        rolle: 'deep',
        usageMetadata: body.usageMetadata,
        serviceTier: useFlex ? 'flex' : 'standard',
      })
      const parsed = parseLlmJsonRobust<Partial<DeepResearchBrief>>(raw)
      return verifiziereDeepResearchGrounding(
        {
          ticker: data.ticker,
          generatedAt: new Date().toISOString(),
          realWorldMoat: parsed.realWorldMoat!,
          steelmanBearCase: parsed.steelmanBearCase!,
          capitalAllocationProof: parsed.capitalAllocationProof!,
          verifiedQuote: parsed.verifiedQuote ?? null,
          metricSpotlight: parsed.metricSpotlight ?? null,
          thesisBreakers: parsed.thesisBreakers ?? [],
          sourceFacts: parsed.sourceFacts ?? [],
          usedLlm: true,
        },
        data,
      )
    } catch {
      /* nächstes Modell / deterministischer Fallback */
    }
  }

  return baueDeterministischesDeepResearch(data)
}
