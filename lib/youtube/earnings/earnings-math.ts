/**
 * Deterministische Finanz-Mathematik & Strict Grounding für Quarterly Earnings.
 * Kein `server-only`, keine Node-Imports — läuft 100 % im Browser (Live-Edit in der Kontroll-Tabelle),
 * auf dem Next.js-Server und in Unit-Tests.
 */
import { waehrungSymbol } from '@/lib/youtube/longform/longform-format'
import { bereinigeFirmenname } from '@/lib/youtube/longform/longform-sync'
import {
  EARNINGS_CHAPTER_GAP_MS,
  type BeatMissStatus,
  type EarningsChapterPlan,
  type EarningsExtraction,
  type EarningsFact,
  type EarningsFocusKpi,
  type EarningsGuidanceData,
  type EarningsMarginLine,
  type EarningsMetricRow,
  type EarningsVideoPlan,
  type GroundingStatus,
  type GuidanceDirection,
  type MetricUnit,
  type SourceDocumentKind,
} from '@/lib/youtube/earnings/earnings-types'

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function normVergleich(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
}

function normAlnum(raw: string): string {
  return normVergleich(raw)
    .replace(/[^a-z0-9äöüß%$€£.,+\- ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Formatiert einen Rohwert anhand von Einheit & Währung lesbar für UI und Remotion.
 */
export function formatMetricValue(value: number | null | undefined, unit: MetricUnit, currency = 'USD'): string {
  if (value == null || !Number.isFinite(value)) return '—'
  const sym = waehrungSymbol(currency)
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''

  switch (unit) {
    case 'money_b': {
      const decimals = abs >= 100 ? 1 : 2
      return `${sign}${sym}${Number(abs.toFixed(decimals))}B`
    }
    case 'money_m': {
      if (abs >= 1000) {
        return `${sign}${sym}${Number((abs / 1000).toFixed(2))}B`
      }
      return `${sign}${sym}${Math.round(abs).toLocaleString('en-US')}M`
    }
    case 'eps':
      return `${sign}${sym}${abs.toFixed(2)}`
    case 'pct':
      return `${round1(value)}%`
    case 'other':
    default:
      return Number.isInteger(value) ? value.toLocaleString('en-US') : String(round2(value))
  }
}

/**
 * Berechnet deterministisch Beat / Miss %, absolute Abweichung, Basispunkte und Status-Badge.
 */
export function computeBeatMiss(
  actual: number | null | undefined,
  consensus: number | null | undefined,
  unit: MetricUnit,
  currency = 'USD',
): {
  surprisePct: number | null
  surpriseAbs: number | null
  surpriseBps: number | null
  status: BeatMissStatus
  displayDelta: string
} {
  if (actual == null || consensus == null || !Number.isFinite(actual) || !Number.isFinite(consensus)) {
    return { surprisePct: null, surpriseAbs: null, surpriseBps: null, status: 'IN-LINE', displayDelta: '—' }
  }

  const absDiff = actual - consensus

  if (unit === 'pct') {
    const diffBps = Math.round(absDiff * 100)
    const status: BeatMissStatus = diffBps > 15 ? 'BEAT' : diffBps < -15 ? 'MISS' : 'IN-LINE'
    const sign = diffBps > 0 ? '+' : ''
    return {
      surprisePct: consensus !== 0 ? round1((absDiff / Math.abs(consensus)) * 100) : null,
      surpriseAbs: round2(absDiff),
      surpriseBps: diffBps,
      status,
      displayDelta: `${sign}${diffBps} bps`,
    }
  }

  const pct = consensus !== 0 ? round1((absDiff / Math.abs(consensus)) * 100) : null
  const status: BeatMissStatus =
    pct != null
      ? pct > 0.5
        ? 'BEAT'
        : pct < -0.5
          ? 'MISS'
          : 'IN-LINE'
      : absDiff > 0
        ? 'BEAT'
        : absDiff < 0
          ? 'MISS'
          : 'IN-LINE'

  if (unit === 'eps') {
    const sign = absDiff > 0 ? '+' : absDiff < 0 ? '-' : ''
    const sym = waehrungSymbol(currency)
    const pctText = pct != null ? ` (${pct > 0 ? '+' : ''}${pct.toFixed(1)}%)` : ''
    return {
      surprisePct: pct,
      surpriseAbs: round2(absDiff),
      surpriseBps: null,
      status,
      displayDelta: `${sign}${sym}${Math.abs(absDiff).toFixed(2)}${pctText}`,
    }
  }

  const sign = pct != null && pct > 0 ? '+' : ''
  return {
    surprisePct: pct,
    surpriseAbs: round2(absDiff),
    surpriseBps: null,
    status,
    displayDelta: pct != null ? `${sign}${pct.toFixed(1)}%` : '—',
  }
}

export function computeYoY(
  actual: number | null | undefined,
  priorYear: number | null | undefined,
  unit: MetricUnit = 'other',
): { yoyPct: number | null; displayYoY: string | null } {
  if (actual == null || priorYear == null || !Number.isFinite(actual) || !Number.isFinite(priorYear)) {
    return { yoyPct: null, displayYoY: null }
  }
  if (unit === 'pct') {
    const bps = Math.round((actual - priorYear) * 100)
    return { yoyPct: round1(actual - priorYear), displayYoY: `${bps > 0 ? '+' : ''}${bps} bps YoY` }
  }
  if (priorYear === 0) return { yoyPct: null, displayYoY: null }
  const pct = round1(((actual - priorYear) / Math.abs(priorYear)) * 100)
  return { yoyPct: pct, displayYoY: `${pct > 0 ? '+' : ''}${pct.toFixed(1)}% YoY` }
}

export function computeMarginBps(
  actualPct: number | null | undefined,
  priorYearPct: number | null | undefined,
): { diffBps: number | null; displayBps: string | null } {
  if (actualPct == null || priorYearPct == null || !Number.isFinite(actualPct) || !Number.isFinite(priorYearPct)) {
    return { diffBps: null, displayBps: null }
  }
  const diffBps = Math.round((actualPct - priorYearPct) * 100)
  const sign = diffBps > 0 ? '+' : ''
  return { diffBps, displayBps: `${sign}${diffBps} bps YoY` }
}

export function computeGuidanceDelta(
  low: number | null | undefined,
  high: number | null | undefined,
  consensus: number | null | undefined,
  currentDirection?: GuidanceDirection,
): {
  midpoint: number | null
  deltaPct: number | null
  deltaDisplay: string | null
  direction: GuidanceDirection
} {
  const validLow = low != null && Number.isFinite(low) ? low : null
  const validHigh = high != null && Number.isFinite(high) ? high : null
  const midpoint =
    validLow != null && validHigh != null
      ? round2((validLow + validHigh) / 2)
      : validLow ?? validHigh ?? null

  if (midpoint == null || consensus == null || !Number.isFinite(consensus) || consensus === 0) {
    return {
      midpoint,
      deltaPct: null,
      deltaDisplay: null,
      direction: currentDirection ?? 'REAFFIRMED',
    }
  }

  const deltaPct = round1(((midpoint - consensus) / Math.abs(consensus)) * 100)
  const sign = deltaPct > 0 ? '+' : ''
  const direction: GuidanceDirection =
    currentDirection === 'INITIATED' || currentDirection === 'MIXED'
      ? currentDirection
      : deltaPct > 0.75
        ? 'RAISED'
        : deltaPct < -0.75
          ? 'LOWERED'
          : 'REAFFIRMED'

  return {
    midpoint,
    deltaPct,
    deltaDisplay: `${sign}${deltaPct.toFixed(1)}% vs. Consensus`,
    direction,
  }
}

/**
 * Strict Grounding: prüft ob `quote` wörtlich im hochgeladenen Textkorpus (PDF / Call-Transkript / Konsens-Text)
 * vorkommt. Screenshot-Belege werden transparent als `'screenshot_visual'` markiert, damit der Nutzer sie
 * im 30-Sekunden-Verifizierungs-Stopp gegen das Bild abhakt.
 */
export function verifyEvidenceQuote(
  quote: string | null | undefined,
  sourceDoc: SourceDocumentKind,
  corpusText: string | null | undefined,
): GroundingStatus {
  const clean = (quote ?? '').trim()
  if (clean.length < 4) return 'unverified'

  if (sourceDoc === 'screenshot') {
    return 'screenshot_visual'
  }

  const src = corpusText ?? ''
  if (!src.trim()) return 'unverified'

  const normQ = normVergleich(clean)
  const normS = normVergleich(src)
  if (normQ.length >= 10 && normS.includes(normQ)) return 'verified'

  const alnumQ = normAlnum(clean)
  const alnumS = normAlnum(src)
  if (alnumQ.length >= 12 && alnumS.includes(alnumQ)) return 'verified'

  // Bei kurzen Zahlen-Zitaten aus Tabellen (z. B. "$4.32 billion" oder "€9.8B") Token-Matching auf mind. 2 Tokens
  const tokens = alnumQ.split(' ').filter((t) => t.length >= 2)
  if (tokens.length >= 2 && tokens.every((tok) => alnumS.includes(tok))) {
    // Prüfen, ob Tokens innerhalb eines 180-Zeichen-Fensters nah beieinander liegen
    const firstIdx = alnumS.indexOf(tokens[0]!)
    if (firstIdx >= 0) {
      let cursor = firstIdx
      let allClose = true
      while (cursor >= 0) {
        const win = alnumS.slice(cursor, cursor + 200)
        if (tokens.every((t) => win.includes(t))) {
          allClose = true
          break
        }
        allClose = false
        cursor = alnumS.indexOf(tokens[0]!, cursor + 1)
      }
      if (allClose) return 'verified'
    }
  }

  return 'unverified'
}

/**
 * Erzeugt das deterministische Fact-Sheet (`facts`) aus den berechneten Kennzahlen für den Skript-Validator.
 */
export function buildEarningsFacts(ex: Omit<EarningsExtraction, 'facts'>): Record<string, EarningsFact> {
  const facts: Record<string, EarningsFact> = {}
  const add = (id: string, label: string, value: number | null, text: string) => {
    facts[id] = { id, label, value, text }
  }

  if (ex.stockReactionPct != null && Number.isFinite(ex.stockReactionPct)) {
    add(
      'ch1.stock_reaction',
      `Stock Reaction (${ex.stockReactionSession})`,
      ex.stockReactionPct,
      `${ex.stockReactionPct > 0 ? '+' : ''}${ex.stockReactionPct.toFixed(1)}%`,
    )
  }

  for (const m of ex.headlineMetrics) {
    add(`ch1.${m.id}_actual`, `${m.label} Actual`, m.actualValue, m.actualDisplay)
    if (m.consensusValue != null) {
      add(`ch1.${m.id}_consensus`, `${m.label} Consensus`, m.consensusValue, m.consensusDisplay)
    }
    if (m.surprisePct != null) {
      add(`ch1.${m.id}_surprise_pct`, `${m.label} Surprise %`, m.surprisePct, m.deltaDisplay)
    }
    if (m.surpriseAbs != null) {
      add(`ch1.${m.id}_surprise_abs`, `${m.label} Surprise Abs`, m.surpriseAbs, m.deltaDisplay)
    }
    if (m.yoyPct != null) {
      add(`ch1.${m.id}_yoy`, `${m.label} YoY %`, m.yoyPct, m.yoyDisplay ?? `${m.yoyPct}%`)
    }
  }

  for (const kpi of ex.focusKpis) {
    add(`ch2.${kpi.id}_actual`, `${kpi.name} Actual`, kpi.actualValue, kpi.actualDisplay)
    if (kpi.yoyPct != null) {
      add(`ch2.${kpi.id}_yoy`, `${kpi.name} YoY`, kpi.yoyPct, kpi.yoyDisplay ?? `${kpi.yoyPct}%`)
    }
    if (kpi.surprisePct != null) {
      add(`ch2.${kpi.id}_surprise`, `${kpi.name} Surprise %`, kpi.surprisePct, `${kpi.surprisePct}%`)
    }
  }

  for (const ml of ex.marginCashflow.margins) {
    if (ml.actualPct != null) {
      add(`ch2.${ml.id}`, ml.label, ml.actualPct, `${ml.actualPct.toFixed(1)}%`)
    }
    if (ml.priorYearPct != null) {
      add(`ch2.${ml.id}_prior`, `${ml.label} Prior Year`, ml.priorYearPct, `${ml.priorYearPct.toFixed(1)}%`)
    }
    if (ml.diffBps != null) {
      add(`ch2.${ml.id}_bps`, `${ml.label} Change (bps)`, ml.diffBps, ml.diffBpsDisplay ?? `${ml.diffBps} bps`)
    }
  }

  if (ex.marginCashflow.capexActualM != null) {
    add(
      'ch2.capex_actual',
      'CapEx Actual',
      ex.marginCashflow.capexActualM,
      formatMetricValue(ex.marginCashflow.capexActualM, 'money_m', ex.currency),
    )
  }
  if (ex.marginCashflow.capexYoYPct != null) {
    add('ch2.capex_yoy', 'CapEx YoY %', ex.marginCashflow.capexYoYPct, `${ex.marginCashflow.capexYoYPct.toFixed(1)}%`)
  }
  if (ex.marginCashflow.fcfActualM != null) {
    add(
      'ch2.fcf_actual',
      'Free Cash Flow Actual',
      ex.marginCashflow.fcfActualM,
      formatMetricValue(ex.marginCashflow.fcfActualM, 'money_m', ex.currency),
    )
  }
  if (ex.marginCashflow.fcfYoYPct != null) {
    add('ch2.fcf_yoy', 'Free Cash Flow YoY %', ex.marginCashflow.fcfYoYPct, `${ex.marginCashflow.fcfYoYPct.toFixed(1)}%`)
  }

  const g = ex.guidance
  if (g.guidanceLow != null) {
    add('ch4.guidance_low', `${g.metricLabel} Guidance Low`, g.guidanceLow, formatMetricValue(g.guidanceLow, g.unit, ex.currency))
  }
  if (g.guidanceHigh != null) {
    add('ch4.guidance_high', `${g.metricLabel} Guidance High`, g.guidanceHigh, formatMetricValue(g.guidanceHigh, g.unit, ex.currency))
  }
  if (g.guidanceMid != null) {
    add('ch4.guidance_mid', `${g.metricLabel} Guidance Mid`, g.guidanceMid, formatMetricValue(g.guidanceMid, g.unit, ex.currency))
  }
  if (g.consensusValue != null) {
    add('ch4.guidance_consensus', `${g.metricLabel} Consensus`, g.consensusValue, g.consensusDisplay)
  }
  if (g.deltaPct != null) {
    add('ch4.guidance_delta', 'Guidance vs Consensus %', g.deltaPct, `${g.deltaPct > 0 ? '+' : ''}${g.deltaPct.toFixed(1)}%`)
  }
  if (g.forwardMultipleValue != null) {
    add(
      'ch4.forward_multiple',
      g.forwardMultipleLabel ?? 'Forward Multiple',
      g.forwardMultipleValue,
      `${round1(g.forwardMultipleValue)}x`,
    )
  }

  return facts
}

/**
 * Re-berechnet alle abgeleiteten Werte (`surprisePct`, `status`, `yoyPct`, `diffBps`, `guidanceDeltaPct`)
 * sowie optional `groundingStatus` streng deterministisch per Code — sowohl nach KI-Extraktion als auch
 * nach manuellen Korrekturen im 30-Sekunden-Verifizierungs-Stopp.
 */
export function recalculateAndGroundExtraction(
  raw: Omit<EarningsExtraction, 'facts'> & { facts?: Record<string, EarningsFact> },
  corpusText?: string | null,
): EarningsExtraction {
  const ccy = (raw.currency || 'USD').trim().toUpperCase()
  const cleanCompany = bereinigeFirmenname(raw.companyName || raw.ticker)

  const ground = (quote: string, sourceDoc: SourceDocumentKind, existing?: GroundingStatus): GroundingStatus => {
    if (corpusText != null) return verifyEvidenceQuote(quote, sourceDoc, corpusText)
    if (sourceDoc === 'screenshot' && quote.trim().length >= 4) return 'screenshot_visual'
    return existing ?? 'unverified'
  }

  const headlineMetrics: EarningsMetricRow[] = raw.headlineMetrics.map((m) => {
    const bm = computeBeatMiss(m.actualValue, m.consensusValue, m.unit, ccy)
    const yoy = computeYoY(m.actualValue, m.priorYearValue, m.unit)
    return {
      ...m,
      surprisePct: bm.surprisePct,
      surpriseAbs: bm.surpriseAbs,
      surpriseBps: bm.surpriseBps,
      status: bm.status,
      deltaDisplay: bm.displayDelta,
      yoyPct: yoy.yoyPct,
      yoyDisplay: yoy.displayYoY,
      actualDisplay: formatMetricValue(m.actualValue, m.unit, ccy),
      consensusDisplay: formatMetricValue(m.consensusValue, m.unit, ccy),
      groundingStatus: ground(m.evidenceQuote, m.sourceDoc, m.groundingStatus),
    }
  })

  const focusKpis: EarningsFocusKpi[] = raw.focusKpis.map((k) => {
    const yoy = computeYoY(k.actualValue, k.priorYearValue, k.unit)
    const hasConsensus = k.consensusValue != null && Number.isFinite(k.consensusValue)
    const bm = hasConsensus ? computeBeatMiss(k.actualValue, k.consensusValue, k.unit, ccy) : null
    return {
      ...k,
      actualDisplay: formatMetricValue(k.actualValue, k.unit, ccy),
      yoyPct: yoy.yoyPct,
      yoyDisplay: yoy.displayYoY,
      surprisePct: bm?.surprisePct ?? null,
      status: bm ? bm.status : null,
      groundingStatus: ground(k.evidenceQuote, k.sourceDoc, k.groundingStatus),
    }
  })

  const margins: EarningsMarginLine[] = raw.marginCashflow.margins.map((ml) => {
    const bps = computeMarginBps(ml.actualPct, ml.priorYearPct)
    return {
      ...ml,
      diffBps: bps.diffBps,
      diffBpsDisplay: bps.displayBps,
      groundingStatus: ground(ml.evidenceQuote, ml.sourceDoc, ml.groundingStatus),
    }
  })

  const capexYoY = computeYoY(raw.marginCashflow.capexActualM, raw.marginCashflow.capexPriorM, 'money_m')
  const fcfYoY = computeYoY(raw.marginCashflow.fcfActualM, raw.marginCashflow.fcfPriorM, 'money_m')

  const marginCashflow = {
    ...raw.marginCashflow,
    margins,
    capexYoYPct: capexYoY.yoyPct,
    fcfYoYPct: fcfYoY.yoyPct,
    groundingStatus: ground(raw.marginCashflow.evidenceQuote, raw.marginCashflow.sourceDoc, raw.marginCashflow.groundingStatus),
  }

  const callInsights = raw.callInsights.map((c) => ({
    ...c,
    groundingStatus: ground(c.verbatimQuote, c.sourceDoc, c.groundingStatus),
  }))

  const gRaw = raw.guidance
  const gCalc = computeGuidanceDelta(gRaw.guidanceLow, gRaw.guidanceHigh, gRaw.consensusValue, gRaw.direction)
  const guidanceDisplay =
    gRaw.guidanceLow != null && gRaw.guidanceHigh != null && gRaw.guidanceLow !== gRaw.guidanceHigh
      ? `${formatMetricValue(gRaw.guidanceLow, gRaw.unit, ccy)} – ${formatMetricValue(gRaw.guidanceHigh, gRaw.unit, ccy)}`
      : formatMetricValue(gCalc.midpoint, gRaw.unit, ccy)

  const guidance: EarningsGuidanceData = {
    ...gRaw,
    guidanceMid: gCalc.midpoint,
    deltaPct: gCalc.deltaPct,
    deltaDisplay: gCalc.deltaDisplay,
    direction: gCalc.direction,
    guidanceDisplay,
    consensusDisplay: formatMetricValue(gRaw.consensusValue, gRaw.unit, ccy),
    groundingStatus: ground(gRaw.evidenceQuote, gRaw.sourceDoc, gRaw.groundingStatus),
  }

  const base: Omit<EarningsExtraction, 'facts'> = {
    ...raw,
    schemaVersion: 1,
    ticker: raw.ticker.trim().toUpperCase(),
    companyName: cleanCompany,
    currency: ccy,
    headlineMetrics,
    focusKpis,
    marginCashflow,
    callInsights,
    guidance,
  }

  return {
    ...base,
    facts: buildEarningsFacts(base),
  }
}

export function berechneEarningsYoutubeChapters(chapters: EarningsChapterPlan[]): { timestamp: string; title: string }[] {
  let cursorMs = 0
  return chapters.map((ch, idx) => {
    const s = idx === 0 ? 0 : Math.floor(cursorMs / 1000)
    const ts = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
    const dur = ch.durationMs ?? Math.round((Math.max(10, ch.wordCount) / 2.53) * 1000)
    cursorMs += dur + EARNINGS_CHAPTER_GAP_MS
    return { timestamp: ts, title: ch.titel }
  })
}

export function aktualisiereEarningsBeschreibung(plan: EarningsVideoPlan): string {
  const chapterLines = plan.youtubeChapters.map((c) => `${c.timestamp} ${c.title}`).join('\n')
  const disclosure =
    plan.owned === true
      ? `Disclosure: I currently own shares of ${plan.companyName} (${plan.ticker}).`
      : plan.owned === false
        ? `Disclosure: I do not currently own shares of ${plan.companyName} (${plan.ticker}).`
        : ''

  return [
    `${plan.companyName} (${plan.ticker}) ${plan.quarterLabel} Earnings Breakdown — ${plan.verdictHeadline}`,
    '',
    'Chapters:',
    chapterLines,
    '',
    'Sources: Company Earnings Release, Investor Presentation, Consensus Estimates & Earnings Call Transcript.',
    disclosure,
    'Disclaimer: This video is for informational and educational purposes only and does not constitute financial advice.',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')
}
