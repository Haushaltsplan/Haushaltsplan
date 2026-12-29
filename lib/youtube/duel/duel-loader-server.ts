/**
 * Server-seitige Daten-Pipeline & Strict Grounding für „Head-to-Head Stock Duels“ (`Ticker A` vs. `Ticker B`).
 * Lädt für beide Unternehmen parallel:
 *  - Vollständige Fundamentaldaten & Konsens-Schätzungen (live via `holeFrischeUnternehmensdaten` oder aus Export-JSON)
 *  - 10Y-Kurshistorien (`ladeChart10k`) & synchronisierten Dual-Backtest (`alignDualBacktestSeries`)
 *  - Gescrapte 10-K/10-Q-Berichte & Earnings-Call-Zusammenfassungen (`ladeFundamentalExportAnreicherung` + Live-SEC-Fallback)
 *  - Verifizierte qualitative Belege (`evidenceQuote`) per Gemini Billing-Key + deterministische Verifikation (`recalculateAndGroundDuel`)
 */
import 'server-only'

import { resolveCoachProviderFromMode, runCoachCompletion } from '@/lib/ki-coach-backend'
import { erfasseGeminiPipelineUsage, pipelineFastModelle } from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'
import { ladeDepotRadarAktien } from '@/lib/portfolio-analyse/depot-gewichte-server'
import { ladeEarningsCallZusammenfassung } from '@/lib/portfolio-analyse/earnings-call-server'
import {
  ladeFundamentalExportAnreicherung,
  type EarningsExportPaket,
  type SecExportPaket,
} from '@/lib/portfolio-analyse/fundamentaldaten-export-anreichern-server'
import { ladeFundamentalNews } from '@/lib/portfolio-analyse/fundamentaldaten-news-server'
import { analyseTickerFuerPosition } from '@/lib/portfolio-analyse/isin-kenntnisse'
import { ladeSecCompanyKpisAusCache } from '@/lib/portfolio-analyse/sec-company-kpis-cloud-server'
import {
  baueSecKpiYoutubeBlock,
  formatSecKpiPromptBlockEn,
} from '@/lib/portfolio-analyse/sec-company-kpis-summary'
import type { FundamentaldatenPaket } from '@/lib/portfolio-analyse/fundamentaldaten-types'
import {
  baueSecBerichtEintrag,
  ladeSecEdgarBerichteHistorie,
  ladeSecEdgarBerichtVolltext,
} from '@/lib/portfolio-analyse/sec-edgar-filings-server'
import { holeFrischeUnternehmensdaten } from '@/lib/youtube/agent/frische-daten-server'
import { resolveDuelBrandColors } from '@/lib/youtube/duel/duel-colors'
import {
  alignDualBacktestSeries,
  computeCagrPct,
  computeReturnAttribution,
  computeValuationVsMedian,
  normalizeDuelDirectives,
  recalculateAndGroundDuel,
} from '@/lib/youtube/duel/duel-math'
import { evaluateComparativeDuelMoat } from '@/lib/youtube/duel/duel-moat-server'
import type {
  DuelAnalysisDirectives,
  DuelAnnualPoint,
  DuelCompanyData,
  DuelComparisonData,
  DuelMoatPillar,
  DuelMoatPillarId,
  DuelSegmentSlice,
} from '@/lib/youtube/duel/duel-types'
import { klingtNachDeutsch } from '@/lib/youtube/longform/longform-en'
import { baueFaktenblatt } from '@/lib/youtube/longform/longform-fakten'
import {
  baueDeterministischeGuardrails,
  bereinigeSecTextFuerForensik,
  extrahiereStrukturAuszug,
} from '@/lib/youtube/longform/longform-forensic-logik'
import { ladeChart10k } from '@/lib/youtube/longform/longform-kurse-server'
import { moatTexteEnglisch } from '@/lib/youtube/longform/longform-moat-en-server'
import { leseLongformExport, type LongformExportEingabe } from '@/lib/youtube/longform/longform-projekt-server'
import { bereinigeFirmenname } from '@/lib/youtube/longform/longform-sync'
import type { LongformFaktenblatt } from '@/lib/youtube/longform/longform-types'
import { findeMoatShortLogo } from '@/lib/youtube/moat-short-logo-server'

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function kmNum(paket: FundamentaldatenPaket, id: string): number | null {
  const v = paket.keyMetrics.find((m) => m.id === id)?.zahl
  return v != null && Number.isFinite(v) ? v : null
}

function seriesPoints(fb: LongformFaktenblatt, reiheId: string, lineIndex = 0) {
  const r = fb.reihen.find((x) => x.id === reiheId)
  const pts = r?.linien[lineIndex]?.punkte ?? []
  return [...pts].sort((a, b) => a.jahr - b.jahr)
}

function cagrFromSeries(
  pts: { jahr: number; wert: number; schaetzung: boolean }[],
  yearsWindow: number,
): number | null {
  const actuals = pts.filter((p) => !p.schaetzung && p.wert > 0)
  if (actuals.length < 3) return null
  const end = actuals[actuals.length - 1]!
  const targetStartYear = end.jahr - yearsWindow
  let start = actuals.find((p) => p.jahr >= targetStartYear)
  if (!start || start.jahr >= end.jahr) start = actuals[0]!
  const span = end.jahr - start.jahr
  if (span < 2) return null
  return computeCagrPct(start.wert, end.wert, span)
}

function buildSourceCorpus(opts: {
  vollExport?: Record<string, unknown> | null
  dbEarnings: EarningsExportPaket | null
  dbSec: SecExportPaket | null
  liveSec: SecExportPaket['berichte']
  newsTitles: string[]
}): string {
  const tabs = (opts.vollExport?.tabs ?? {}) as {
    earningsCalls?: EarningsExportPaket | null
    secBerichte?: SecExportPaket | null
  }
  const blocks: string[] = []
  let total = 0
  const maxChars = 32_000
  const push = (txt: string) => {
    if (!txt.trim() || total >= maxChars) return
    const slice = txt.slice(0, maxChars - total)
    blocks.push(slice)
    total += slice.length
  }

  const calls = [...(tabs.earningsCalls?.quartale ?? []), ...(opts.dbEarnings?.quartale ?? [])]
  for (const q of calls.slice(0, 4)) {
    const body = [
      q.zusammenfassung ? bereinigeSecTextFuerForensik(q.zusammenfassung) : '',
      q.transcriptText ? extrahiereStrukturAuszug(q.transcriptText, 4000) : '',
    ]
      .filter(Boolean)
      .join('\n')
    if (body) push(`[EARNINGS CALL ${q.label || `Q${q.quartal} ${q.jahr}`}]\n${body}\n`)
  }

  const secs = [...(tabs.secBerichte?.berichte ?? []), ...(opts.dbSec?.berichte ?? []), ...opts.liveSec]
  for (const b of secs.slice(0, 4)) {
    const body = [
      b.zusammenfassung ? bereinigeSecTextFuerForensik(b.zusammenfassung) : '',
      b.textAuszug ? extrahiereStrukturAuszug(b.textAuszug, 6000) : '',
    ]
      .filter(Boolean)
      .join('\n')
    if (body) push(`[SEC FILING ${b.formular || '10-K/10-Q'} ${b.label || ''}]\n${body}\n`)
  }

  if (opts.newsTitles.length) {
    push(`[RECENT HEADLINES]\n${opts.newsTitles.slice(0, 6).join('\n')}\n`)
  }
  return blocks.join('\n---\n')
}

async function fetchLiveSecQuick(ticker: string): Promise<SecExportPaket['berichte']> {
  try {
    const hist = await ladeSecEdgarBerichteHistorie(ticker, { max: 4 })
    const picks = [
      hist.berichte.find((b) => b.formular === '10-K'),
      hist.berichte.find((b) => b.formular === '10-Q'),
    ].filter((x): x is NonNullable<typeof x> => Boolean(x))
    const out: SecExportPaket['berichte'] = []
    for (const f of picks.slice(0, 2)) {
      const voll = await ladeSecEdgarBerichtVolltext(ticker, f.accession).catch(() => null)
      if (!voll?.text || voll.text.length < 200) continue
      const eintrag = voll.eintrag ?? baueSecBerichtEintrag(f, hist.cik, voll.text, true)
      out.push({
        id: eintrag.id,
        formular: eintrag.formular,
        label: eintrag.label,
        filingDatum: eintrag.filingDatum,
        berichtszeitraum: eintrag.berichtszeitraum,
        url: eintrag.url,
        accession: eintrag.accession,
        zusammenfassung: null,
        textAuszug: extrahiereStrukturAuszug(voll.text, 6500),
      })
    }
    return out
  } catch {
    return []
  }
}

async function loadSingleSide(opts: {
  ticker: string
  exportJson?: unknown
  ownedOverride?: boolean | null
}): Promise<{
  exportEingabe: LongformExportEingabe
  fb: LongformFaktenblatt
  chart: Awaited<ReturnType<typeof ladeChart10k>>
  corpus: string
}> {
  let exportEingabe: LongformExportEingabe
  if (opts.exportJson) {
    const parsed = leseLongformExport(opts.exportJson)
    if (typeof parsed === 'string') {
      throw new Error(`Export für ${opts.ticker}: ${parsed}`)
    }
    exportEingabe = parsed
  } else {
    const frische = await holeFrischeUnternehmensdaten({ ticker: opts.ticker })
    exportEingabe = frische.exportEingabe
  }

  const { paket, isin } = exportEingabe
  const ticker = (paket.symbolYahoo?.split('.')[0] || paket.ticker || opts.ticker).trim().toUpperCase()
  const symYahoo = paket.symbolYahoo || ticker

  const [chart, logoUrl, depotOwned, anreicherung, news, secCompanyKpisRaw] = await Promise.all([
    ladeChart10k(symYahoo, 10, paket.sektor).catch(() => null),
    findeMoatShortLogo({
      ticker,
      firmenname: paket.firmenname,
      isin,
      website: paket.website,
      symbolYahoo: paket.symbolYahoo,
    }).catch(() => null),
    opts.ownedOverride !== undefined
      ? Promise.resolve(opts.ownedOverride)
      : isin
        ? ladeDepotRadarAktien()
            .then((d) => d.some((x) => x.isin.toUpperCase() === isin))
            .catch(() => null)
        : Promise.resolve(null),
    ladeFundamentalExportAnreicherung({ ticker }).catch(() => ({
      earningsCalls: null,
      secBerichte: null,
      moatKi: null,
      aktienanalyse: null,
    })),
    ladeFundamentalNews(ticker, paket.firmenname).catch(() => []),
    ladeSecCompanyKpisAusCache(analyseTickerFuerPosition(isin ?? '', symYahoo)).catch(() => null),
  ])

  const hasSec = Boolean(anreicherung.secBerichte?.berichte?.some((b) => b.zusammenfassung || b.textAuszug))
  const hasCalls = Boolean(anreicherung.earningsCalls?.quartale?.some((q) => q.zusammenfassung || q.transcriptText))
  const [liveSec] = await Promise.all([!hasSec ? fetchLiveSecQuick(ticker) : Promise.resolve([])])

  let dbEarnings = anreicherung.earningsCalls
  if (!hasCalls) {
    await ladeEarningsCallZusammenfassung({ ticker, firmenname: paket.firmenname }).catch(() => null)
    const refetched = await ladeFundamentalExportAnreicherung({ ticker }).catch(() => null)
    if (refetched?.earningsCalls) dbEarnings = refetched.earningsCalls
  }

  const rawFb = baueFaktenblatt({
    paket,
    isin,
    exportDatum: exportEingabe.exportDatum,
    chart,
    moatKi: null,
    logoUrl,
    imDepot: depotOwned,
    secKpis: secCompanyKpisRaw,
  })
  const fb = await moatTexteEnglisch(rawFb)
  const secKpiTxt = formatSecKpiPromptBlockEn(fb.secKpiBlock)
  const corpusBase = buildSourceCorpus({
    vollExport: exportEingabe.vollExport,
    dbEarnings,
    dbSec: anreicherung.secBerichte,
    liveSec,
    newsTitles: news.map((n) => n.titel),
  })
  const corpus = secKpiTxt ? `${corpusBase}\n---\n${secKpiTxt}` : corpusBase

  return { exportEingabe, fb, chart, corpus }
}

type GroundedExtractionResult = {
  brandColorA?: string
  brandColorAltA?: string
  brandColorB?: string
  brandColorAltB?: string
  revenueModelTagA: 'Recurring' | 'Transactional' | 'Hybrid'
  revenueModelTagB: 'Recurring' | 'Transactional' | 'Hybrid'
  filingInsightA: { headline: string; detail: string; evidenceQuote: string; sourceLabel: string } | null
  filingInsightB: { headline: string; detail: string; evidenceQuote: string; sourceLabel: string } | null
  competitiveOverlapNote: string
  moatEdgeSummaryA: string
  moatEvidenceQuoteA: string | null
  moatEvidenceQuoteEnA?: string | null
  moatSourceLabelA: string | null
  moatEdgeSummaryB: string
  moatEvidenceQuoteB: string | null
  moatEvidenceQuoteEnB?: string | null
  moatSourceLabelB: string | null
  anomalyNoteA: string | null
  anomalyQuoteA: string | null
  anomalyQuoteEnA?: string | null
  anomalyNoteB: string | null
  anomalyQuoteB: string | null
  anomalyQuoteEnB?: string | null
  chooseAIf: string
  chooseBIf: string
  thesisHoldsA: string
  exitTriggerA: string
  guardrailQuoteA: string | null
  thesisHoldsB: string
  exitTriggerB: string
  guardrailQuoteB: string | null
  currentCatalystA?: { headline: string; positiveImpact: string; negativeImpact: string; sourceLabel: string } | null
  currentCatalystB?: { headline: string; positiveImpact: string; negativeImpact: string; sourceLabel: string } | null
}

async function extractGroundedDuelInsights(opts: {
  fbA: LongformFaktenblatt
  fbB: LongformFaktenblatt
  corpusA: string
  corpusB: string
  directives?: DuelAnalysisDirectives
}): Promise<GroundedExtractionResult | null> {
  const provider = resolveCoachProviderFromMode('gemini')
  if (!provider || provider.provider !== 'gemini') return null

  const directiveLines: string[] = []
  if (opts.directives?.userNotes?.trim()) {
    directiveLines.push(`CREATOR DIRECTIVES (may be in German or English — MUST be followed):\n${opts.directives.userNotes.trim()}`)
  }
  if (opts.directives?.excludeGrossMargin) {
    directiveLines.push(
      'METRIC EXCLUSION RULE: DO NOT reference, mention, or evaluate Gross Margin in any extracted field (filingInsight, moatEdgeSummary, anomalyNote, chooseIf, guardrails).',
    )
  }

  const system = `You are a Forensic Equity Analyst preparing a strictly grounded Head-to-Head Stock Duel (${opts.fbA.ticker} vs. ${opts.fbB.ticker}).
STRICT GROUNDING RULES:
1. NEVER invent numbers, margins, or facts. Only cite facts from the VERIFIED SUMMARIES or verbatim substrings from the SCRAPED SOURCES.
2. Whenever you populate an "evidenceQuote" or "Quote" field, you MUST copy an exact verbatim substring (>= 20 chars) from that company's SCRAPED SOURCES. Prefer English 10-K/10-Q or English transcript excerpts whenever present. If no exact quote exists, return null for that quote field.
3. For moatEvidenceQuoteEnA / moatEvidenceQuoteEnB / anomalyQuoteEnA / anomalyQuoteEnB: if the verbatim quote you picked from SCRAPED SOURCES is in German, provide its clean, faithful ENGLISH translation (without changing numbers); if it is already English, copy it verbatim.
4. All viewer-facing text must be crisp, plain ENGLISH (translate German summaries cleanly without changing numbers).
5. Keep "headline" <= 8 words, "detail" <= 20 words, "chooseIf" <= 16 words, "thesisHolds" / "exitTrigger" <= 12 words, and currentCatalyst positiveImpact / negativeImpact each <= 20 words in plain everyday English (zero jargon).
6. For currentCatalystA / currentCatalystB, capture what is happening RIGHT NOW at each rival (latest Earnings Call / 10-Q / 10-K / strategic bet / risk debate) with concrete positive upside if it works and concrete negative downside if it stalls — strictly grounded in SCRAPED SOURCES.
7. For brandColorA / brandColorB, provide each company's authentic, recognizable corporate brand hex color (#RRGGBB) that reads crisply on a dark #0A0A0C background (avoid near-black). Also provide brandColorAltA / brandColorAltB as a distinct secondary corporate accent (#RRGGBB).`

  const prompt = [
    `COMPANY A: ${opts.fbA.firmenname} (${opts.fbA.ticker}) | Sector: ${opts.fbA.sektor ?? 'N/A'} | Segments: ${(opts.fbA.segmente?.eintraege ?? []).map((s) => `${s.name} ${s.anteilPct}%`).join(', ') || 'N/A'}`,
    `COMPANY A SCRAPED SOURCES:\n${opts.corpusA.slice(0, 14000) || '(no filings/call text available)'}`,
    `COMPANY B: ${opts.fbB.firmenname} (${opts.fbB.ticker}) | Sector: ${opts.fbB.sektor ?? 'N/A'} | Segments: ${(opts.fbB.segmente?.eintraege ?? []).map((s) => `${s.name} ${s.anteilPct}%`).join(', ') || 'N/A'}`,
    `COMPANY B SCRAPED SOURCES:\n${opts.corpusB.slice(0, 14000) || '(no filings/call text available)'}`,
    ...directiveLines,
    `Extract the structured comparison fields as JSON. Identify brandColorA/brandColorAltA and brandColorB/brandColorAltB (#RRGGBB), revenueModelTag (Recurring / Transactional / Hybrid), one grounded filingInsight per company (segment driver/headwind or recurring dynamics), currentCatalystA/currentCatalystB (what is happening right now + plain-English positive vs. negative shareholder impact), competitiveOverlapNote explaining where they directly compete vs. diverge, moat edge summaries with verbatim quotes, any 1-time accounting/CapEx/SBC anomaly note with quote, and crisp chooseIf + measurable thesisHolds + exitTrigger per stock (concrete risk consequence, not vague labels).`,
  ].join('\n\n')

  const schema = {
    type: 'object',
    properties: {
      brandColorA: { type: 'string' },
      brandColorAltA: { type: 'string' },
      brandColorB: { type: 'string' },
      brandColorAltB: { type: 'string' },
      revenueModelTagA: { type: 'string', enum: ['Recurring', 'Transactional', 'Hybrid'] },
      revenueModelTagB: { type: 'string', enum: ['Recurring', 'Transactional', 'Hybrid'] },
      filingInsightA: {
        type: 'object',
        nullable: true,
        properties: {
          headline: { type: 'string' },
          detail: { type: 'string' },
          evidenceQuote: { type: 'string' },
          sourceLabel: { type: 'string' },
        },
        required: ['headline', 'detail', 'evidenceQuote', 'sourceLabel'],
      },
      filingInsightB: {
        type: 'object',
        nullable: true,
        properties: {
          headline: { type: 'string' },
          detail: { type: 'string' },
          evidenceQuote: { type: 'string' },
          sourceLabel: { type: 'string' },
        },
        required: ['headline', 'detail', 'evidenceQuote', 'sourceLabel'],
      },
      competitiveOverlapNote: { type: 'string' },
      moatEdgeSummaryA: { type: 'string' },
      moatEvidenceQuoteA: { type: 'string', nullable: true },
      moatEvidenceQuoteEnA: { type: 'string', nullable: true },
      moatSourceLabelA: { type: 'string', nullable: true },
      moatEdgeSummaryB: { type: 'string' },
      moatEvidenceQuoteB: { type: 'string', nullable: true },
      moatEvidenceQuoteEnB: { type: 'string', nullable: true },
      moatSourceLabelB: { type: 'string', nullable: true },
      anomalyNoteA: { type: 'string', nullable: true },
      anomalyQuoteA: { type: 'string', nullable: true },
      anomalyQuoteEnA: { type: 'string', nullable: true },
      anomalyNoteB: { type: 'string', nullable: true },
      anomalyQuoteB: { type: 'string', nullable: true },
      anomalyQuoteEnB: { type: 'string', nullable: true },
      chooseAIf: { type: 'string' },
      chooseBIf: { type: 'string' },
      thesisHoldsA: { type: 'string' },
      exitTriggerA: { type: 'string' },
      guardrailQuoteA: { type: 'string', nullable: true },
      thesisHoldsB: { type: 'string' },
      exitTriggerB: { type: 'string' },
      guardrailQuoteB: { type: 'string', nullable: true },
      currentCatalystA: {
        type: 'object',
        nullable: true,
        properties: {
          headline: { type: 'string' },
          positiveImpact: { type: 'string' },
          negativeImpact: { type: 'string' },
          sourceLabel: { type: 'string' },
        },
        required: ['headline', 'positiveImpact', 'negativeImpact', 'sourceLabel'],
      },
      currentCatalystB: {
        type: 'object',
        nullable: true,
        properties: {
          headline: { type: 'string' },
          positiveImpact: { type: 'string' },
          negativeImpact: { type: 'string' },
          sourceLabel: { type: 'string' },
        },
        required: ['headline', 'positiveImpact', 'negativeImpact', 'sourceLabel'],
      },
    },
    required: [
      'revenueModelTagA',
      'revenueModelTagB',
      'filingInsightA',
      'filingInsightB',
      'competitiveOverlapNote',
      'moatEdgeSummaryA',
      'moatEdgeSummaryB',
      'chooseAIf',
      'chooseBIf',
      'thesisHoldsA',
      'exitTriggerA',
      'thesisHoldsB',
      'exitTriggerB',
    ],
  }

  const envModels = process.env.DUEL_GEMINI_MODELL?.split(/[,;\s]+/).filter(Boolean) ?? []
  const models = [...new Set([...envModels, ...pipelineFastModelle('LONGFORM_GEMINI_FORENSIC')])]

  const res = await runCoachCompletion(provider.provider, provider.apiKey, system, [{ role: 'user', content: prompt }], {
    geminiModels: models,
    geminiForcePaidApiKey: true,
    geminiServiceTier: 'flex',
    jsonResponse: { schema },
    skipMessageTrim: true,
    thinkingLevel: 'low',
    timeoutMs: 110_000,
    maxOutputTokens: 8_192,
  })
  if (!res.ok || !res.reply) return null
  if (res.usage) {
    erfasseGeminiPipelineUsage({
      schritt: 'Duel Filing-Extraktion',
      modell: res.model ?? models[0]!,
      rolle: 'fast',
      ...res.usage,
    })
  }
  try {
    return parseLlmJsonRobust<GroundedExtractionResult>(res.reply)
  } catch {
    return null
  }
}

function buildCompanyData(opts: {
  paket: FundamentaldatenPaket
  fb: LongformFaktenblatt
  brandColor?: string
  backtestSummary: {
    endUsd: number
    totalReturnPct: number
    cagrPct: number
    priceOnlyCagrPct: number | null
    maxDrawdown: { peakDate: string; troughDate: string; pct: number; troughIndex: number } | null
  }
  revenueModelTag: 'Recurring' | 'Transactional' | 'Hybrid'
  filingInsight: { headline: string; detail: string; evidenceQuote: string; sourceLabel: string } | null
  moatEdgeSummary: string
  moatEvidenceQuote: string | null
  moatSourceLabel: string | null
  anomalyNote: string | null
  anomalyQuote: string | null
  corpus?: string
  chooseIf: string
  thesisHoldsIf: string
  exitTriggerIf: string
  guardrailQuote: string | null
  currentCatalyst?: DuelCompanyData['currentCatalyst']
  verifiedSecKpis?: ReturnType<typeof baueSecKpiYoutubeBlock>
}): DuelCompanyData {
  const { paket, fb } = opts
  const revPts = seriesPoints(fb, 'umsatz')
  const epsPts = seriesPoints(fb, 'gewinn')
  const fcfPts = seriesPoints(fb, 'fcf')
  const capexPts = seriesPoints(fb, 'capex')
  const roicPts = seriesPoints(fb, 'roic')
  const aktienPts = seriesPoints(fb, 'aktien')

  const margeReihe = fb.reihen.find((r) => r.id === 'marge')
  const grossLine = margeReihe?.linien.find((l) => l.id === 'brutto')
  const opLine = margeReihe?.linien.find((l) => l.id === 'ebit')
  const netLine = margeReihe?.linien.find((l) => l.id === 'netto')

  const lastActual = (pts: { jahr: number; wert: number; schaetzung: boolean }[]) => {
    const a = pts.filter((p) => !p.schaetzung)
    return a[a.length - 1]?.wert ?? null
  }

  const revCagr5y = cagrFromSeries(revPts, 5)
  const revCagr10y = cagrFromSeries(revPts, 10)
  const epsCagr5y = cagrFromSeries(epsPts, 5)
  const epsCagr10y = cagrFromSeries(epsPts, 10)
  const consensus2y = kmNum(paket, 'fwd_eps_cagr_2y') ?? kmNum(paket, 'fwd_rev_cagr_2y')

  const revTtm = lastActual(revPts)
  const netIncTtm = lastActual(epsPts)
  const fcfTtm = lastActual(fcfPts)
  const capexTtm = lastActual(capexPts)

  const grossMargin = kmNum(paket, 'ltm_brutto') ?? (grossLine ? lastActual(grossLine.punkte) : null)
  const opMargin = kmNum(paket, 'ltm_op_marge') ?? (opLine ? lastActual(opLine.punkte) : null)
  const netMargin = kmNum(paket, 'ltm_netto_marge') ?? (netLine ? lastActual(netLine.punkte) : null)
  const fcfMargin = revTtm && revTtm > 0 && fcfTtm != null ? round1((fcfTtm / revTtm) * 100) : kmNum(paket, 'fcf_marge')
  const fcfConversion =
    kmNum(paket, 'fcf_conversion') ??
    (netIncTtm && netIncTtm > 0 && fcfTtm != null ? round1((fcfTtm / netIncTtm) * 100) : null)

  const capexPctOfRev = revTtm && revTtm > 0 && capexTtm != null ? round1((Math.abs(capexTtm) / revTtm) * 100) : null
  let capexYoYPct: number | null = null
  const capAct = capexPts.filter((p) => !p.schaetzung && p.wert > 0)
  if (capAct.length >= 2) {
    const p1 = capAct[capAct.length - 2]!.wert
    const p2 = capAct[capAct.length - 1]!.wert
    if (p1 > 0) capexYoYPct = round1(((p2 - p1) / p1) * 100)
  }

  const shareCountCagrPct = cagrFromSeries(aktienPts, 5) ?? kmNum(paket, 'aktien_verwaesserung')
  const sbcPctOfRev = kmNum(paket, 'sbc_pct_rev')

  // Annual aligned series for Ch. 4
  const allYears = [...new Set([...revPts, ...fcfPts].map((p) => p.jahr))].sort((a, b) => a - b).slice(-12)
  const series: DuelAnnualPoint[] = allYears.map((yr) => {
    const rp = revPts.find((p) => p.jahr === yr)
    const fp = fcfPts.find((p) => p.jahr === yr)
    const op = opLine?.punkte.find((p) => p.jahr === yr)
    const np = netLine?.punkte.find((p) => p.jahr === yr)
    const rcp = roicPts.find((p) => p.jahr === yr)
    const fcfM = rp?.wert && rp.wert > 0 && fp?.wert != null ? round1((fp.wert / rp.wert) * 100) : null
    return {
      year: yr,
      revenueUsdM: rp?.wert ?? null,
      operatingMarginPct: op?.wert ?? null,
      netMarginPct: np?.wert ?? null,
      fcfUsdM: fp?.wert ?? null,
      fcfMarginPct: fcfM,
      roicPct: rcp?.wert ?? null,
      isEstimate: Boolean(rp?.schaetzung || fp?.schaetzung),
    }
  })

  // Debt & Cash
  const debtPts = seriesPoints(fb, 'schulden', 0)
  const cashPts = seriesPoints(fb, 'schulden', 1)
  const totalDebtUsdM = Math.round(lastActual(debtPts) ?? kmNum(paket, 'gesamtverschuldung') ?? 0)
  const cashUsdM = Math.round(lastActual(cashPts) ?? kmNum(paket, 'bargeld') ?? 0)
  const netDebtUsdM = totalDebtUsdM - cashUsdM

  const roicPct = kmNum(paket, 'ltm_roic') ?? kmNum(paket, 'roic') ?? lastActual(roicPts)
  const waccPct = fb.reihen.find((r) => r.id === 'roic')?.wacc ?? kmNum(paket, 'wacc') ?? 8.5

  // Segments (nur strukturell belegte YoY-Wachstumsraten aus SEC-Daten)
  const segments: DuelSegmentSlice[] = (fb.segmente?.eintraege ?? []).slice(0, 5).map((s) => ({
    name: s.name,
    sharePct: s.anteilPct,
    revenueUsdM: revTtm != null ? Math.round((revTtm * s.anteilPct) / 100) : null,
    growthPct: s.wachstumPct,
    operatingMarginPct: s.margePct,
  }))

  // Moat pillars
  const pillarIds: DuelMoatPillarId[] = ['pricing_power', 'barriers_to_replication', 'switching_costs', 'market_control']
  const defaultLabels: Record<DuelMoatPillarId, string> = {
    pricing_power: 'Pricing Power',
    barriers_to_replication: 'Barriers to Replication',
    switching_costs: 'Switching Costs',
    market_control: 'Market Control / Network',
  }
  const pillars: DuelMoatPillar[] = pillarIds.map((pid, idx) => {
    const found = fb.moat?.pfeiler[idx]
    return {
      id: pid,
      label: defaultLabels[pid],
      score: found?.score ?? 7,
      note: found?.begruendung || `${fb.firmenname} competitive moat pillar.`,
    }
  })
  const avgMoat = pillars.length ? round1(pillars.reduce((s, p) => s + p.score, 0) / pillars.length) : 7

  // Valuation series
  const kgvPts = seriesPoints(fb, 'kgv').filter((p) => !p.schaetzung).map((p) => ({ year: p.jahr, value: p.wert }))
  const evPts = seriesPoints(fb, 'ev_ebitda').filter((p) => !p.schaetzung).map((p) => ({ year: p.jahr, value: p.wert }))
  const curFwdPe = kmNum(paket, 'ntm_pe') ?? kmNum(paket, 'ltm_pe') ?? seriesPoints(fb, 'kgv').find((p) => p.schaetzung)?.wert ?? null
  const curEvEbitda = kmNum(paket, 'ntm_ev_ebitda') ?? seriesPoints(fb, 'ev_ebitda').find((p) => p.schaetzung)?.wert ?? null

  const attr = computeReturnAttribution({
    totalCagrPct: opts.backtestSummary.cagrPct,
    priceOnlyCagrPct: opts.backtestSummary.priceOnlyCagrPct,
    earningsCagr10yPct: epsCagr10y ?? epsCagr5y,
  })

  const detGuardrail = baueDeterministischeGuardrails(fb)
  const topSegLabel = segments[0] ? `${segments[0].name} (${segments[0].sharePct.toFixed(0)}%)` : 'core operations'

  const currentPrice = kmNum(paket, 'kurs') ?? 100
  const mcapM = kmNum(paket, 'boersenwert')

  return {
    ticker: fb.ticker,
    companyName: bereinigeFirmenname(fb.firmenname),
    brandColor: opts.brandColor,
    currency: (fb.waehrung || 'USD').toUpperCase(),
    sector: fb.sektor || 'Technology',
    industry: fb.branche || 'Software & Services',
    currentPrice,
    marketCapUsdM: mcapM != null ? Math.round(mcapM) : null,
    logoUrl: fb.logoUrl,
    owned: fb.imDepot,
    backtest: {
      endUsd: opts.backtestSummary.endUsd,
      totalReturnPct: opts.backtestSummary.totalReturnPct,
      cagrPct: opts.backtestSummary.cagrPct,
      priceOnlyCagrPct: opts.backtestSummary.priceOnlyCagrPct,
      dividendContributionPp: attr.dividendContributionPp,
      earningsCagr10yPct: attr.earningsCagr10yPct,
      multipleExpansionPp: attr.multipleExpansionPp,
      maxDrawdown: opts.backtestSummary.maxDrawdown,
    },
    businessModel: {
      revenueModelTag: opts.revenueModelTag,
      summary: fb.moat?.geschaeftsmodell || fb.beschreibung?.slice(0, 260) || `${fb.firmenname} core business model.`,
      segments,
      filingInsight: opts.filingInsight
        ? { ...opts.filingInsight, groundingStatus: 'unverified' }
        : {
            headline: `${topSegLabel} drives revenue mix`,
            detail: `Primary operating segment contributes ${segments[0]?.sharePct.toFixed(1) ?? 'majority'}% of consolidated sales.`,
            evidenceQuote: 'Deterministic financial KPI check',
            sourceLabel: 'SEC Segment Breakdown',
            groundingStatus: 'deterministic_kpi',
          },
    },
    moat: {
      averageScore: avgMoat,
      verdict: avgMoat >= 7 ? 'Wide' : avgMoat >= 5 ? 'Narrow' : 'None',
      pillars,
      edgeSummary: opts.moatEdgeSummary || fb.moat?.geschaeftsmodell || `${fb.firmenname} competitive moat.`,
      evidenceQuote: opts.moatEvidenceQuote ?? 'Deterministic financial KPI check',
      sourceLabel: opts.moatSourceLabel ?? 'SEC / Moat Evaluation',
      groundingStatus: opts.moatEvidenceQuote ? 'unverified' : 'deterministic_kpi',
    },
    growthProfitability: {
      revCagr5yPct: revCagr5y,
      revCagr10yPct: revCagr10y,
      epsCagr5yPct: epsCagr5y,
      epsCagr10yPct: epsCagr10y,
      consensusGrowth2yPct: consensus2y,
      grossMarginPct: grossMargin,
      operatingMarginPct: opMargin,
      netMarginPct: netMargin,
      fcfMarginPct: fcfMargin,
      fcfConversionPct: fcfConversion,
      capexPctOfRev,
      capexYoYPct,
      sbcPctOfRev,
      shareCountCagrPct,
      oneTimeAnomalyNote: opts.anomalyNote,
      anomalyEvidenceQuote: opts.anomalyQuote,
      anomalySourceLabel: opts.anomalyQuote ? '10-K / Earnings Call' : null,
      anomalyGroundingStatus: opts.anomalyQuote ? 'unverified' : 'deterministic_kpi',
      series,
    },
    capitalBalance: {
      roicPct,
      waccPct,
      valueSpreadPp: roicPct != null ? round1(roicPct - waccPct) : null,
      roicSeries: roicPts.filter((p) => !p.schaetzung).slice(-8).map((p) => ({ year: p.jahr, roicPct: p.wert })),
      netDebtUsdM,
      totalDebtUsdM,
      cashUsdM,
      ebitdaTtmUsdM: kmNum(paket, 'ebitda'),
      netDebtToEbitda: kmNum(paket, 'net_debt_ebitda'),
      interestCoverage: kmNum(paket, 'interest_coverage'),
      buybacksTtmM: kmNum(paket, 'buybacks_ttm'),
      dividendsPaidTtmM: kmNum(paket, 'dividends_paid_ttm'),
      dividendYieldPct: kmNum(paket, 'div_yield'),
      capexTtmM: capexTtm != null ? Math.round(Math.abs(capexTtm)) : null,
      capitalAllocationSummary:
        shareCountCagrPct != null && shareCountCagrPct < 0
          ? `Net share repurchases shrinking share count by ${Math.abs(shareCountCagrPct).toFixed(1)}% annually alongside disciplined reinvestment.`
          : `Reinvesting capital into core capacity while balancing debt and shareholder returns.`,
    },
    valuation: {
      forwardPe: computeValuationVsMedian({ id: 'forward_pe', label: 'Forward P/E', current: curFwdPe, series: kgvPts }),
      evEbitda: computeValuationVsMedian({ id: 'ev_ebitda', label: 'EV / EBITDA', current: curEvEbitda, series: evPts }),
      implied5y: null,
    },
    scorecard100: { total: 50, categories: [] },
    guardrail: {
      chooseIf: opts.chooseIf || `You prioritize ${fb.ticker}'s ${roicPct != null ? `${roicPct.toFixed(0)}% ROIC` : 'margin'} profile and compounding durability.`,
      thesisHoldsIf: opts.thesisHoldsIf || detGuardrail.holdsIf[0]!,
      exitTriggerIf: opts.exitTriggerIf || detGuardrail.exitIf[0]!,
      evidenceQuote: opts.guardrailQuote ?? 'Deterministic company KPI thresholds',
      sourceLabel: opts.guardrailQuote ? '10-K / Earnings Call' : 'Financial KPIs',
      groundingStatus: opts.guardrailQuote ? 'unverified' : 'deterministic_kpi',
    },
    verifiedSecKpis: opts.verifiedSecKpis ?? fb.secKpiBlock ?? null,
    currentCatalyst: opts.currentCatalyst ?? null,
  }
}

/**
 * Lädt beide Duel-Aktien parallel, führt alle deterministischen Rechnungen und
 * Strict-Grounding-Prüfungen aus und gibt das fertige `DuelComparisonData` zurück.
 */
export async function loadDuelComparisonData(opts: {
  tickerA: string
  tickerB: string
  exportJsonA?: unknown
  exportJsonB?: unknown
  ownedA?: boolean | null
  ownedB?: boolean | null
  directives?: DuelAnalysisDirectives
  userNotes?: string
  excludeGrossMargin?: boolean
}): Promise<DuelComparisonData> {
  const tickerA = opts.tickerA.trim().toUpperCase()
  const tickerB = opts.tickerB.trim().toUpperCase()
  if (!tickerA || !tickerB) throw new Error('Bitte Ticker A und Ticker B angeben.')
  if (tickerA === tickerB) throw new Error('Ticker A und Ticker B müssen unterschiedlich sein.')

  const directives = normalizeDuelDirectives(
    opts.directives ?? { userNotes: opts.userNotes, excludeGrossMargin: opts.excludeGrossMargin },
  )

  const [sideA, sideB] = await Promise.all([
    loadSingleSide({ ticker: tickerA, exportJson: opts.exportJsonA, ownedOverride: opts.ownedA }),
    loadSingleSide({ ticker: tickerB, exportJson: opts.exportJsonB, ownedOverride: opts.ownedB }),
  ])

  if (!sideA.chart?.punkte.length || !sideB.chart?.punkte.length) {
    throw new Error('Für mindestens eine der beiden Aktien konnte keine 10-Jahres-Kurshistorie geladen werden.')
  }

  const aligned = alignDualBacktestSeries({
    pointsA: sideA.chart.punkte,
    pointsB: sideB.chart.punkte,
  })

  const extracted = await extractGroundedDuelInsights({
    fbA: sideA.fb,
    fbB: sideB.fb,
    corpusA: sideA.corpus,
    corpusB: sideB.corpus,
    directives,
  })

  const { colorA, colorB } = resolveDuelBrandColors({
    tickerA: sideA.fb.ticker,
    tickerB: sideB.fb.ticker,
    companyNameA: sideA.fb.firmenname,
    companyNameB: sideB.fb.firmenname,
    sectorA: sideA.fb.sektor ?? undefined,
    sectorB: sideB.fb.sektor ?? undefined,
    suggestedA: extracted?.brandColorA,
    suggestedAltA: extracted?.brandColorAltA,
    suggestedB: extracted?.brandColorB,
    suggestedAltB: extracted?.brandColorAltB,
  })

  const companyA = buildCompanyData({
    paket: sideA.exportEingabe.paket,
    fb: sideA.fb,
    brandColor: colorA,
    backtestSummary: aligned.summaryA,
    revenueModelTag: extracted?.revenueModelTagA ?? 'Hybrid',
    filingInsight: extracted?.filingInsightA ?? null,
    moatEdgeSummary: extracted?.moatEdgeSummaryA ?? `${sideA.fb.firmenname} core competitive advantage.`,
    moatEvidenceQuote: extracted?.moatEvidenceQuoteA ?? null,
    moatSourceLabel: extracted?.moatSourceLabelA ?? null,
    anomalyNote: extracted?.anomalyNoteA ?? null,
    anomalyQuote: extracted?.anomalyQuoteA ?? null,
    corpus: sideA.corpus,
    chooseIf: extracted?.chooseAIf ?? '',
    thesisHoldsIf: extracted?.thesisHoldsA ?? '',
    exitTriggerIf: extracted?.exitTriggerA ?? '',
    guardrailQuote: extracted?.guardrailQuoteA ?? null,
    currentCatalyst: extracted?.currentCatalystA ?? null,
    verifiedSecKpis: sideA.fb.secKpiBlock ?? null,
  })

  const companyB = buildCompanyData({
    paket: sideB.exportEingabe.paket,
    fb: sideB.fb,
    brandColor: colorB,
    backtestSummary: aligned.summaryB,
    revenueModelTag: extracted?.revenueModelTagB ?? 'Hybrid',
    filingInsight: extracted?.filingInsightB ?? null,
    moatEdgeSummary: extracted?.moatEdgeSummaryB ?? `${sideB.fb.firmenname} core competitive advantage.`,
    moatEvidenceQuote: extracted?.moatEvidenceQuoteB ?? null,
    moatSourceLabel: extracted?.moatSourceLabelB ?? null,
    anomalyNote: extracted?.anomalyNoteB ?? null,
    anomalyQuote: extracted?.anomalyQuoteB ?? null,
    corpus: sideB.corpus,
    chooseIf: extracted?.chooseBIf ?? '',
    thesisHoldsIf: extracted?.thesisHoldsB ?? '',
    exitTriggerIf: extracted?.exitTriggerB ?? '',
    guardrailQuote: extracted?.guardrailQuoteB ?? null,
    currentCatalyst: extracted?.currentCatalystB ?? null,
    verifiedSecKpis: sideB.fb.secKpiBlock ?? null,
  })

  // Vergleichende, kalibrierte Head-to-Head-Moat-Bewertung (immer frisch, auf identischem Maßstab)
  let moatCalibrationNote: string | undefined
  let comparativeMoatError: string | null = null
  try {
    const moatCmp = await evaluateComparativeDuelMoat({
      companyA,
      companyB,
      directives,
      corpusA: sideA.corpus,
      corpusB: sideB.corpus,
    })
    companyA.moat.pillars = moatCmp.pillarsA
    companyB.moat.pillars = moatCmp.pillarsB
    moatCalibrationNote = moatCmp.calibrationNote
  } catch (e) {
    comparativeMoatError = e instanceof Error ? e.message : String(e)
  }

  const raw: DuelComparisonData = {
    schemaVersion: 1,
    loadedAt: new Date().toISOString(),
    years: aligned.years,
    startDate: aligned.startDate,
    endDate: aligned.endDate,
    backtestPoints: aligned.points,
    spyEndUsd: aligned.spyEndUsd,
    spyCagrPct: aligned.spyCagrPct,
    companyA,
    companyB,
    competitiveOverlapNote:
      extracted?.competitiveOverlapNote ||
      `${companyA.companyName} and ${companyB.companyName} compete in overlapping end markets while monetizing distinct core ecosystems.`,
    scorecardDeltaAminusB: 0,
    winnerTicker: 'TIE',
    directives,
    moatCalibrationNote,
    warnings: [],
    facts: {},
  }

  const grounded = recalculateAndGroundDuel(raw, sideA.corpus, sideB.corpus)

  // Wenn das verifizierte Zitat aus einem deutschen Summary stammt, für die englische Video-UI sauber übersetzen (Grounding-Status bleibt erhalten)
  const swapEnglishQuote = (current: string | null | undefined, enCandidate: string | null | undefined): string | null => {
    const cur = (current ?? '').trim()
    const en = (enCandidate ?? '').trim()
    if (!cur || !en) return current ?? null
    const looksGerman = klingtNachDeutsch(cur) || /[äöüÄÖÜß]/.test(cur)
    const enLooksGerman = klingtNachDeutsch(en) || /[äöüÄÖÜß]/.test(en)
    return looksGerman && !enLooksGerman ? en : cur
  }
  grounded.companyA.moat.evidenceQuote =
    swapEnglishQuote(grounded.companyA.moat.evidenceQuote, extracted?.moatEvidenceQuoteEnA) ??
    grounded.companyA.moat.evidenceQuote
  grounded.companyB.moat.evidenceQuote =
    swapEnglishQuote(grounded.companyB.moat.evidenceQuote, extracted?.moatEvidenceQuoteEnB) ??
    grounded.companyB.moat.evidenceQuote
  grounded.companyA.growthProfitability.anomalyEvidenceQuote = swapEnglishQuote(
    grounded.companyA.growthProfitability.anomalyEvidenceQuote,
    extracted?.anomalyQuoteEnA,
  )
  grounded.companyB.growthProfitability.anomalyEvidenceQuote = swapEnglishQuote(
    grounded.companyB.growthProfitability.anomalyEvidenceQuote,
    extracted?.anomalyQuoteEnB,
  )

  if (comparativeMoatError) {
    grounded.warnings = [
      `Vergleichende Moat-Kalibrierung fehlgeschlagen (${comparativeMoatError}) — bitte in Schritt 2 „Moat neu kalibrieren“ prüfen.`,
      ...grounded.warnings,
    ]
  }
  return grounded
}
