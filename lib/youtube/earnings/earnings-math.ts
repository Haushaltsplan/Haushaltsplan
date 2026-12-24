/**
 * Deterministische Finanz-Mathematik & Strict Grounding für Quarterly Earnings.
 * Kein `server-only`, keine Node-Imports — läuft 100 % im Browser (Live-Edit in der Kontroll-Tabelle),
 * auf dem Next.js-Server und in Unit-Tests.
 */
import { BRAND_COLOR_REGISTRY, ensureDarkBgContrast } from '@/lib/youtube/duel/duel-colors'
import { waehrungSymbol } from '@/lib/youtube/longform/longform-format'
import { bereinigeFirmenname } from '@/lib/youtube/longform/longform-sync'
import {
  EARNINGS_KAPITEL_SPECS,
  EARNINGS_STANDARD_TEMPO,
  resolveEarningsTempo,
  type BeatMissStatus,
  type EarningsBalanceSheet,
  type EarningsChapterPlan,
  type EarningsExtraction,
  type EarningsFact,
  type EarningsFocusKpi,
  type EarningsForensicQuality,
  type EarningsGuidanceData,
  type EarningsMarginLine,
  type EarningsMetricRow,
  type EarningsSegmentRow,
  type EarningsVideoPlan,
  type GroundingStatus,
  type GuidanceDirection,
  type GuidanceVerdict,
  type MetricUnit,
  type SourceDocumentKind,
} from '@/lib/youtube/earnings/earnings-types'

const EARNINGS_SECTOR_COLORS: Record<string, string> = {
  technology: '#38BDF8',
  'information technology': '#38BDF8',
  semiconductors: '#38BDF8',
  'communication services': '#60A5FA',
  healthcare: '#F43F5E',
  'health care': '#F43F5E',
  financials: '#3B82F6',
  'financial services': '#3B82F6',
  'consumer discretionary': '#F97316',
  'consumer cyclical': '#F97316',
  'consumer staples': '#22C55E',
  'consumer defensive': '#22C55E',
  industrials: '#F59E0B',
  energy: '#FB7185',
  materials: '#14B8A6',
  utilities: '#EAB308',
  'real estate': '#A855F7',
}

const EARNINGS_HASH_POOL = ['#E9B44C', '#38BDF8', '#34D399', '#A855F7', '#F97316', '#60A5FA'] as const

/**
 * Liefert eine authentische, auf #0A0A0C kontrastgeprüfte Markenfarbe für das Unternehmen.
 */
export function resolveEarningsBrandColor(ticker: string, sector?: string | null): string {
  const t = (ticker || '').trim().toUpperCase()
  const curated =
    BRAND_COLOR_REGISTRY[t] ??
    BRAND_COLOR_REGISTRY[t.replace('.', '-')] ??
    BRAND_COLOR_REGISTRY[t.replace('-', '.')] ??
    BRAND_COLOR_REGISTRY[t.split('.')[0] ?? '']
  if (curated?.[0]) return ensureDarkBgContrast(curated[0])

  const secKey = (sector ?? '').trim().toLowerCase()
  if (secKey && EARNINGS_SECTOR_COLORS[secKey]) {
    return ensureDarkBgContrast(EARNINGS_SECTOR_COLORS[secKey]!)
  }

  let h = 2166136261
  for (let i = 0; i < t.length; i++) {
    h ^= t.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ensureDarkBgContrast(EARNINGS_HASH_POOL[Math.abs(h) % EARNINGS_HASH_POOL.length]!)
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

const CURRENCY_ALIASES: Record<string, string> = {
  $: 'USD',
  US$: 'USD',
  USD: 'USD',
  '€': 'EUR',
  EUR: 'EUR',
  '£': 'GBP',
  GBP: 'GBP',
  '¥': 'JPY',
  JPY: 'JPY',
  CHF: 'CHF',
  C$: 'CAD',
  CAD: 'CAD',
  A$: 'AUD',
  AUD: 'AUD',
  HK$: 'HKD',
  HKD: 'HKD',
  DKK: 'DKK',
  SEK: 'SEK',
  NOK: 'NOK',
}

/** Normiert Währungszeichen/-kürzel auf einen einheitlichen 3-Buchstaben-ISO-Code. */
export function normalizeCurrencyCode(raw?: string | null, fallback = 'USD'): string {
  const clean = (raw ?? '').trim().toUpperCase()
  if (!clean) return fallback.trim().toUpperCase() || 'USD'
  if (CURRENCY_ALIASES[clean]) return CURRENCY_ALIASES[clean]!
  return clean.slice(0, 4)
}

function isMonetaryUnit(unit: MetricUnit): boolean {
  return unit === 'money_m' || unit === 'money_b'
}

function toMillions(value: number | null | undefined, unit: MetricUnit): number | null {
  if (value == null || !Number.isFinite(value)) return null
  return unit === 'money_b' ? round2(value * 1000) : round2(value)
}

export type NormalizedMoneyResult = {
  currencyMismatch: boolean
  currency: string
  unit: MetricUnit
  actualValue: number | null
  consensusValue: number | null
  priorYearValue: number | null
  warning: string | null
}

/**
 * Zwingende Einheiten- & Währungs-Normalisierung vor jeder Beat/Miss-Berechnung:
 * - Prüft Währungsgleichheit (z. B. EUR vs. USD -> blockiert irreführende Beat/Miss-Rechnung).
 * - Konvertiert monetäre Werte (`money_m` / `money_b`) strikt auf USD/EUR/... Millionen (`money_m`).
 * - Erkennt klassische 1000x-Fehlzuordnungen (z. B. 9.26 vs. 9020 bei gleicher Einheit).
 */
export function normalizeMoneyPairToMillions(opts: {
  label?: string
  actualValue: number | null | undefined
  consensusValue: number | null | undefined
  priorYearValue?: number | null | undefined
  actualUnit: MetricUnit
  consensusUnit?: MetricUnit
  priorYearUnit?: MetricUnit
  actualCurrency?: string | null
  consensusCurrency?: string | null
  fallbackCurrency: string
}): NormalizedMoneyResult {
  const baseCcy = normalizeCurrencyCode(opts.fallbackCurrency, 'USD')
  const actCcy = opts.actualCurrency ? normalizeCurrencyCode(opts.actualCurrency, baseCcy) : baseCcy
  const conCcy = opts.consensusCurrency ? normalizeCurrencyCode(opts.consensusCurrency, baseCcy) : baseCcy

  const hasBothVals =
    opts.actualValue != null &&
    Number.isFinite(opts.actualValue) &&
    opts.consensusValue != null &&
    Number.isFinite(opts.consensusValue)

  if (opts.actualCurrency && opts.consensusCurrency && actCcy !== conCcy && hasBothVals) {
    return {
      currencyMismatch: true,
      currency: actCcy,
      unit: isMonetaryUnit(opts.actualUnit) ? 'money_m' : opts.actualUnit,
      actualValue: opts.actualValue ?? null,
      consensusValue: opts.consensusValue ?? null,
      priorYearValue: opts.priorYearValue ?? null,
      warning: `${opts.label || 'Metric'}: Währungskonflikt (${conCcy} Consensus vs. ${actCcy} Actual) — Beat/Miss bis zur Angleichung blockiert.`,
    }
  }

  const resolvedCcy = opts.actualCurrency ? actCcy : conCcy
  const cUnit = opts.consensusUnit ?? opts.actualUnit
  const pUnit = opts.priorYearUnit ?? opts.actualUnit

  if (!isMonetaryUnit(opts.actualUnit) && !isMonetaryUnit(cUnit)) {
    return {
      currencyMismatch: false,
      currency: resolvedCcy,
      unit: opts.actualUnit,
      actualValue: opts.actualValue ?? null,
      consensusValue: opts.consensusValue ?? null,
      priorYearValue: opts.priorYearValue ?? null,
      warning: null,
    }
  }

  let actM = toMillions(opts.actualValue, isMonetaryUnit(opts.actualUnit) ? opts.actualUnit : 'money_m')
  let conM = toMillions(opts.consensusValue, isMonetaryUnit(cUnit) ? cUnit : 'money_m')
  let priorM = toMillions(opts.priorYearValue, isMonetaryUnit(pUnit) ? pUnit : 'money_m')
  let warning: string | null = null

  if (cUnit !== opts.actualUnit && actM != null && conM != null) {
    warning = `${opts.label || 'Metric'}: Einheiten (${cUnit} vs. ${opts.actualUnit}) automatisch auf ${resolvedCcy} Millionen normalisiert.`
  }

  // 1000x-Skalen-Plausibilitätsprüfung (auch bei negativen Cashflows z. B. -$24.42B vs -$18,000M!)
  if (actM != null && conM != null && actM !== 0 && conM !== 0) {
    const absAct = Math.abs(actM)
    const absCon = Math.abs(conM)
    const ratio = Math.max(absAct, absCon) / Math.min(absAct, absCon)
    if (ratio >= 400 && ratio <= 2500) {
      if (opts.actualUnit === 'money_b' && cUnit === 'money_b') {
        // Beide waren als Milliarden getaggt, der größere Betrag lag aber faktisch in Millionen vor
        if (absAct > absCon) actM = round2(actM / 1000)
        else conM = round2(conM / 1000)
      } else {
        // Beide waren als Millionen getaggt, der kleinere Betrag lag aber faktisch in Milliarden vor
        if (absAct < absCon) actM = round2(actM * 1000)
        else conM = round2(conM * 1000)
      }
      warning = `${opts.label || 'Metric'}: 1000x-Einheitenabweichung erkannt und auf ${resolvedCcy} Millionen normalisiert.`
    }
  }

  if (priorM != null && actM != null && priorM !== 0 && actM !== 0) {
    const absAct = Math.abs(actM)
    const absPrior = Math.abs(priorM)
    const pRatio = Math.max(absAct, absPrior) / Math.min(absAct, absPrior)
    if (pRatio >= 400 && pRatio <= 2500 && absPrior < absAct) {
      priorM = round2(priorM * 1000)
    }
  }

  return {
    currencyMismatch: false,
    currency: resolvedCcy,
    unit: 'money_m',
    actualValue: actM,
    consensusValue: conM,
    priorYearValue: priorM,
    warning,
  }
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
  if (priorYear < 0 && actual > 0) {
    return { yoyPct: null, displayYoY: 'Turned profitable' }
  }
  if (priorYear > 0 && actual < 0) {
    return { yoyPct: null, displayYoY: 'Swung to loss' }
  }
  if (priorYear < 0 && actual < 0) {
    return {
      yoyPct: null,
      displayYoY: actual > priorYear ? 'Loss narrowed YoY' : actual < priorYear ? 'Loss widened YoY' : 'Flat loss YoY',
    }
  }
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
 * 3-Ebenen-Guidance-Klassifizierung:
 * `BEAT & RAISE` | `BEAT & MAINTAIN` | `BEAT & LOWER` | `MISS`
 */
export function classifyGuidanceVerdict(opts: {
  headlineMetrics: EarningsMetricRow[]
  nextQuarterDirection: GuidanceDirection
  nextQuarterDeltaPct: number | null
  fullYearDirection?: GuidanceDirection | null
  fullYearDeltaPct?: number | null
}): GuidanceVerdict {
  const beats = opts.headlineMetrics.filter((m) => m.status === 'BEAT').length
  const misses = opts.headlineMetrics.filter((m) => m.status === 'MISS').length
  if (misses > beats || (beats === 0 && misses > 0)) {
    return 'MISS'
  }

  const nqLowered =
    opts.nextQuarterDirection === 'LOWERED' ||
    (opts.nextQuarterDeltaPct != null && opts.nextQuarterDeltaPct < -0.75)
  const fyLowered =
    opts.fullYearDirection === 'LOWERED' ||
    (opts.fullYearDeltaPct != null && opts.fullYearDeltaPct < -0.75)
  if (nqLowered || fyLowered) {
    return 'BEAT & LOWER'
  }

  const nqRaised =
    opts.nextQuarterDirection === 'RAISED' ||
    (opts.nextQuarterDeltaPct != null && opts.nextQuarterDeltaPct > 0.75)
  const fyRaised =
    opts.fullYearDirection === 'RAISED' ||
    (opts.fullYearDeltaPct != null && opts.fullYearDeltaPct > 0.75)
  if (nqRaised || fyRaised) {
    return 'BEAT & RAISE'
  }

  return 'BEAT & MAINTAIN'
}

export function getGuidanceBannerPresentation(
  verdict: GuidanceVerdict,
  nextQuarterDirection: GuidanceDirection,
  fullYearDirection?: GuidanceDirection | null,
): { tone: 'green' | 'amber' | 'red'; badge: string; detail: string } {
  if (verdict === 'BEAT & RAISE') {
    return { tone: 'green', badge: 'BEAT & RAISE', detail: 'Beat + Outlook Raised Above Consensus' }
  }
  if (verdict === 'BEAT & LOWER') {
    return { tone: 'red', badge: 'GUIDANCE CUT', detail: 'Beat & Lower vs. Consensus Outlook' }
  }
  if (verdict === 'MISS') {
    const cut = nextQuarterDirection === 'LOWERED' || fullYearDirection === 'LOWERED'
    return {
      tone: 'red',
      badge: cut ? 'MISS · GUIDANCE CUT' : 'MISS',
      detail: 'Below Consensus Expectations',
    }
  }
  const mixed =
    nextQuarterDirection === 'MIXED' ||
    fullYearDirection === 'MIXED' ||
    (fullYearDirection != null && fullYearDirection !== nextQuarterDirection)
  return {
    tone: 'amber',
    badge: mixed ? 'MIXED GUIDANCE' : 'BEAT & MAINTAIN',
    detail: mixed ? 'Beat + Mixed Next-Quarter / Full-Year Signals' : 'Beat + In-Line Forward Outlook',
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
 * Erkennt aus Nutzer-Hinweisen oder Sektor, ob Bruttomargen bewusst weggelassen werden sollen
 * (z. B. Banken, Versicherungen, REITs, Zahlungsnetzwerke oder explizite Anweisung).
 */
export function detectExcludeGrossMarginFromNotes(notes?: string | null, sector?: string | null): boolean {
  const n = (notes ?? '').toLowerCase()
  if (
    /\b(?:ohne|kein[e]?|nicht\s+auf|weg\s*lassen|weglassen|ignore|exclude|skip|omit)\b[\s\S]{0,40}\b(?:brutto\s*marge|gross\s*margin|gm)\b/i.test(
      n,
    ) ||
    /\b(?:brutto\s*marge|gross\s*margin)\b[\s\S]{0,40}\b(?:weg\s*lassen|weglassen|ignorieren|nicht|ausschließen|ausblenden|exclude|omit|skip)\b/i.test(
      n,
    )
  ) {
    return true
  }
  const sec = (sector ?? '').toLowerCase()
  return /\b(?:bank|banking|insurance|reit|financials?|financial\s*services|brokerage|asset\s*management)\b/i.test(sec)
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
    if (kpi.consensusValue != null) {
      add(`ch2.${kpi.id}_consensus`, `${kpi.name} Consensus`, kpi.consensusValue, formatMetricValue(kpi.consensusValue, kpi.unit, ex.currency))
    }
    if (kpi.yoyPct != null) {
      add(`ch2.${kpi.id}_yoy`, `${kpi.name} YoY`, kpi.yoyPct, kpi.yoyDisplay ?? `${kpi.yoyPct}%`)
    }
    if (kpi.surprisePct != null) {
      add(`ch2.${kpi.id}_surprise`, `${kpi.name} Surprise %`, kpi.surprisePct, `${kpi.surprisePct}%`)
    }
  }

  for (const seg of ex.segments ?? []) {
    add(`ch2.seg.${seg.id}_actual`, `${seg.name} Actual`, seg.actualValue, seg.actualDisplay)
    if (seg.sharePct != null) {
      add(`ch2.seg.${seg.id}_share`, `${seg.name} Mix %`, seg.sharePct, `${seg.sharePct.toFixed(1)}%`)
    }
    if (seg.yoyPct != null) {
      add(`ch2.seg.${seg.id}_yoy`, `${seg.name} YoY %`, seg.yoyPct, seg.yoyDisplay ?? `${seg.yoyPct}%`)
    }
  }

  for (const ml of ex.marginCashflow.margins) {
    if (ex.excludeGrossMargin && ml.id === 'gross_margin') continue
    if (ml.actualPct != null) {
      add(`ch3.${ml.id}`, ml.label, ml.actualPct, `${ml.actualPct.toFixed(1)}%`)
    }
    if (ml.priorYearPct != null) {
      add(`ch3.${ml.id}_prior`, `${ml.label} Prior Year`, ml.priorYearPct, `${ml.priorYearPct.toFixed(1)}%`)
    }
    if (ml.diffBps != null) {
      add(`ch3.${ml.id}_bps`, `${ml.label} Change (bps)`, ml.diffBps, ml.diffBpsDisplay ?? `${ml.diffBps} bps`)
    }
  }

  if (ex.marginCashflow.capexActualM != null) {
    add(
      'ch3.capex_actual',
      'CapEx Actual',
      ex.marginCashflow.capexActualM,
      formatMetricValue(ex.marginCashflow.capexActualM, 'money_m', ex.currency),
    )
  }
  if (ex.marginCashflow.capexYoYPct != null) {
    add('ch3.capex_yoy', 'CapEx YoY %', ex.marginCashflow.capexYoYPct, `${ex.marginCashflow.capexYoYPct.toFixed(1)}%`)
  }
  if (ex.marginCashflow.fcfActualM != null) {
    add(
      'ch3.fcf_actual',
      'Free Cash Flow Actual',
      ex.marginCashflow.fcfActualM,
      formatMetricValue(ex.marginCashflow.fcfActualM, 'money_m', ex.currency),
    )
  }
  if (ex.marginCashflow.fcfYoYPct != null) {
    add('ch3.fcf_yoy', 'Free Cash Flow YoY %', ex.marginCashflow.fcfYoYPct, `${ex.marginCashflow.fcfYoYPct.toFixed(1)}%`)
  }

  const fq = ex.forensicQuality
  if (fq) {
    if (fq.earningsQuality.core_eps_yoy_pct != null && Number.isFinite(fq.earningsQuality.core_eps_yoy_pct)) {
      add(
        'ch1.core_eps_yoy_pct',
        'Core EPS YoY % (ex-One-Off)',
        fq.earningsQuality.core_eps_yoy_pct,
        `${fq.earningsQuality.core_eps_yoy_pct > 0 ? '+' : ''}${fq.earningsQuality.core_eps_yoy_pct.toFixed(1)}%`,
      )
    }
    if (fq.earningsQuality.headline_eps_yoy_pct != null && Number.isFinite(fq.earningsQuality.headline_eps_yoy_pct)) {
      add(
        'ch1.headline_eps_yoy_pct',
        'Headline EPS YoY %',
        fq.earningsQuality.headline_eps_yoy_pct,
        `${fq.earningsQuality.headline_eps_yoy_pct > 0 ? '+' : ''}${fq.earningsQuality.headline_eps_yoy_pct.toFixed(1)}%`,
      )
    }
    if (fq.cashConversion.fcfConversionPct != null) {
      add('ch3.fcf_conversion_pct', 'FCF Conversion %', fq.cashConversion.fcfConversionPct, `${fq.cashConversion.fcfConversionPct.toFixed(1)}%`)
    }
    if (fq.cashConversion.incomeActualM != null) {
      add('ch3.income_actual_m', fq.cashConversion.incomeMetricLabel, fq.cashConversion.incomeActualM, formatMetricValue(fq.cashConversion.incomeActualM, 'money_m', ex.currency))
    }
    if (fq.cashConversion.capexToFcfPct != null) {
      add('ch3.capex_to_fcf_pct', 'CapEx % of FCF', fq.cashConversion.capexToFcfPct, `${fq.cashConversion.capexToFcfPct.toFixed(1)}%`)
    }
    if (fq.capitalAllocation.buybacksM != null) {
      add('ch3.buybacks_m', 'Quarterly Buybacks', fq.capitalAllocation.buybacksM, formatMetricValue(fq.capitalAllocation.buybacksM, 'money_m', ex.currency))
    }
    if (fq.capitalAllocation.sbcM != null) {
      add('ch3.sbc_m', 'Quarterly SBC', fq.capitalAllocation.sbcM, formatMetricValue(fq.capitalAllocation.sbcM, 'money_m', ex.currency))
    }
    if (fq.capitalAllocation.sbcToBuybacksPct != null) {
      add('ch3.sbc_to_buybacks_pct', 'SBC as % of Buybacks', fq.capitalAllocation.sbcToBuybacksPct, `${fq.capitalAllocation.sbcToBuybacksPct.toFixed(1)}%`)
    }
    if (fq.capitalAllocation.dilutedSharesActualM != null) {
      add('ch3.diluted_shares_m', 'Diluted Shares (M)', fq.capitalAllocation.dilutedSharesActualM, `${round1(fq.capitalAllocation.dilutedSharesActualM)}M`)
    }
    if (fq.capitalAllocation.dilutedShareCountYoYPct != null) {
      add('ch3.diluted_shares_yoy', 'Diluted Share Count YoY %', fq.capitalAllocation.dilutedShareCountYoYPct, `${fq.capitalAllocation.dilutedShareCountYoYPct > 0 ? '+' : ''}${fq.capitalAllocation.dilutedShareCountYoYPct.toFixed(1)}%`)
    }
  }

  const bs = ex.balanceSheet
  if (bs) {
    if (bs.cashM != null) {
      add('ch3.cash_m', 'Cash & Marketable Securities', bs.cashM, formatMetricValue(bs.cashM, 'money_m', ex.currency))
    }
    if (bs.debtM != null) {
      add('ch3.debt_m', 'Total Debt', bs.debtM, formatMetricValue(bs.debtM, 'money_m', ex.currency))
    }
    if (bs.netCashM != null) {
      add('ch3.net_cash_m', bs.netCashM >= 0 ? 'Net Cash' : 'Net Debt', bs.netCashM, formatMetricValue(bs.netCashM, 'money_m', ex.currency))
    }
  }

  const g = ex.guidance
  if (g.guidanceLow != null) {
    add('ch5.guidance_low', `${g.metricLabel} Guidance Low`, g.guidanceLow, formatMetricValue(g.guidanceLow, g.unit, ex.currency))
  }
  if (g.guidanceHigh != null) {
    add('ch5.guidance_high', `${g.metricLabel} Guidance High`, g.guidanceHigh, formatMetricValue(g.guidanceHigh, g.unit, ex.currency))
  }
  if (g.guidanceMid != null) {
    add('ch5.guidance_mid', `${g.metricLabel} Guidance Mid`, g.guidanceMid, formatMetricValue(g.guidanceMid, g.unit, ex.currency))
  }
  if (g.consensusValue != null) {
    add('ch5.guidance_consensus', `${g.metricLabel} Consensus`, g.consensusValue, g.consensusDisplay)
  }
  if (g.deltaPct != null) {
    add('ch5.guidance_delta', 'Guidance vs Consensus %', g.deltaPct, `${g.deltaPct > 0 ? '+' : ''}${g.deltaPct.toFixed(1)}%`)
  }
  if (g.forwardMultipleValue != null) {
    add(
      'ch5.forward_multiple',
      g.forwardMultipleLabel ?? 'Forward Multiple',
      g.forwardMultipleValue,
      `${round1(g.forwardMultipleValue)}x`,
    )
  }
  if (g.fullYearLow != null) {
    add('ch5.fy_guidance_low', `${g.fullYearPeriodLabel ?? 'Full Year'} Guidance Low`, g.fullYearLow, formatMetricValue(g.fullYearLow, g.unit, ex.currency))
  }
  if (g.fullYearHigh != null) {
    add('ch5.fy_guidance_high', `${g.fullYearPeriodLabel ?? 'Full Year'} Guidance High`, g.fullYearHigh, formatMetricValue(g.fullYearHigh, g.unit, ex.currency))
  }
  if (g.fullYearMid != null) {
    add('ch5.fy_guidance_mid', `${g.fullYearPeriodLabel ?? 'Full Year'} Guidance Mid`, g.fullYearMid, formatMetricValue(g.fullYearMid, g.unit, ex.currency))
  }
  if (g.fullYearConsensus != null) {
    add('ch5.fy_guidance_consensus', `${g.fullYearPeriodLabel ?? 'Full Year'} Consensus`, g.fullYearConsensus, g.fullYearConsensusDisplay ?? formatMetricValue(g.fullYearConsensus, g.unit, ex.currency))
  }
  if (g.fullYearDeltaPct != null) {
    add('ch5.fy_guidance_delta', 'Full Year Guidance vs Consensus %', g.fullYearDeltaPct, `${g.fullYearDeltaPct > 0 ? '+' : ''}${g.fullYearDeltaPct.toFixed(1)}%`)
  }

  const pqc = ex.priorQuarterContext
  if (pqc?.priorQuarterTrajectory?.length) {
    pqc.priorQuarterTrajectory.forEach((row, idx) => {
      const qPrefix = `prior.q${idx + 1}`
      if (row.revenueDisplay?.trim()) {
        add(`${qPrefix}.revenue`, `${row.quarterLabel} Revenue`, null, row.revenueDisplay.trim())
      }
      if (row.epsDisplay?.trim()) {
        add(`${qPrefix}.eps`, `${row.quarterLabel} EPS`, null, row.epsDisplay.trim())
      }
      if (row.operatingMarginPct != null && Number.isFinite(row.operatingMarginPct)) {
        add(`${qPrefix}.op_margin`, `${row.quarterLabel} Operating Margin`, row.operatingMarginPct, `${row.operatingMarginPct.toFixed(1)}%`)
      }
      if (row.keyKpiSummary?.trim()) {
        add(`${qPrefix}.kpi`, `${row.quarterLabel} Key KPI`, null, row.keyKpiSummary.trim())
      }
    })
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
  priorCorpusText?: string | null,
): EarningsExtraction {
  const ccy = normalizeCurrencyCode(raw.currency, 'USD')
  const cleanCompany = bereinigeFirmenname(raw.companyName || raw.ticker)
  const normWarnings: string[] = []

  const ground = (quote: string, sourceDoc: SourceDocumentKind, existing?: GroundingStatus): GroundingStatus => {
    if (corpusText != null) return verifyEvidenceQuote(quote, sourceDoc, corpusText)
    if (sourceDoc === 'screenshot' && quote.trim().length >= 4) return 'screenshot_visual'
    return existing ?? 'unverified'
  }

  const headlineMetrics: EarningsMetricRow[] = raw.headlineMetrics.map((m) => {
    const norm = normalizeMoneyPairToMillions({
      label: m.label,
      actualValue: m.actualValue,
      consensusValue: m.consensusValue,
      priorYearValue: m.priorYearValue,
      actualUnit: m.actualUnit ?? m.unit,
      consensusUnit: m.consensusUnit ?? m.unit,
      priorYearUnit: m.priorYearUnit ?? m.actualUnit ?? m.unit,
      actualCurrency: m.actualCurrency,
      consensusCurrency: m.consensusCurrency,
      fallbackCurrency: ccy,
    })
    if (norm.warning) normWarnings.push(norm.warning)

    if (norm.currencyMismatch) {
      const actCcy = normalizeCurrencyCode(m.actualCurrency, ccy)
      const conCcy = normalizeCurrencyCode(m.consensusCurrency, ccy)
      return {
        ...m,
        currencyMismatch: true,
        normalizationWarning: norm.warning,
        surprisePct: null,
        surpriseAbs: null,
        surpriseBps: null,
        yoyPct: null,
        status: 'IN-LINE',
        deltaDisplay: 'FX MISMATCH',
        yoyDisplay: null,
        actualDisplay: formatMetricValue(m.actualValue, m.actualUnit ?? m.unit, actCcy),
        consensusDisplay: formatMetricValue(m.consensusValue, m.consensusUnit ?? m.unit, conCcy),
        groundingStatus: ground(m.evidenceQuote, m.sourceDoc, m.groundingStatus),
      }
    }

    const bm = computeBeatMiss(norm.actualValue, norm.consensusValue, norm.unit, norm.currency)
    const yoy = computeYoY(norm.actualValue, norm.priorYearValue, norm.unit)
    return {
      ...m,
      unit: norm.unit,
      normalizedUnit: norm.unit,
      consensusUnit: norm.unit,
      actualUnit: norm.unit,
      priorYearUnit: norm.unit,
      actualValue: norm.actualValue,
      consensusValue: norm.consensusValue,
      priorYearValue: norm.priorYearValue,
      currencyMismatch: false,
      normalizationWarning: norm.warning,
      surprisePct: bm.surprisePct,
      surpriseAbs: bm.surpriseAbs,
      surpriseBps: bm.surpriseBps,
      status: bm.status,
      deltaDisplay: bm.displayDelta,
      yoyPct: yoy.yoyPct,
      yoyDisplay: yoy.displayYoY,
      actualDisplay: formatMetricValue(norm.actualValue, norm.unit, norm.currency),
      consensusDisplay: formatMetricValue(norm.consensusValue, norm.unit, norm.currency),
      groundingStatus: ground(m.evidenceQuote, m.sourceDoc, m.groundingStatus),
    }
  })

  const focusKpis: EarningsFocusKpi[] = raw.focusKpis.map((k) => {
    const norm = normalizeMoneyPairToMillions({
      label: k.name,
      actualValue: k.actualValue,
      consensusValue: k.consensusValue,
      priorYearValue: k.priorYearValue,
      actualUnit: k.actualUnit ?? k.unit,
      consensusUnit: k.consensusUnit ?? k.unit,
      priorYearUnit: k.priorYearUnit ?? k.actualUnit ?? k.unit,
      actualCurrency: k.actualCurrency,
      consensusCurrency: k.consensusCurrency,
      fallbackCurrency: ccy,
    })
    if (norm.warning) normWarnings.push(norm.warning)

    if (norm.currencyMismatch) {
      return {
        ...k,
        currencyMismatch: true,
        normalizationWarning: norm.warning,
        actualDisplay: formatMetricValue(k.actualValue, k.actualUnit ?? k.unit, normalizeCurrencyCode(k.actualCurrency, ccy)),
        yoyPct: null,
        yoyDisplay: null,
        surprisePct: null,
        status: null,
        groundingStatus: ground(k.evidenceQuote, k.sourceDoc, k.groundingStatus),
      }
    }

    const yoy = computeYoY(norm.actualValue, norm.priorYearValue, norm.unit)
    const hasConsensus = norm.consensusValue != null && Number.isFinite(norm.consensusValue)
    const bm = hasConsensus ? computeBeatMiss(norm.actualValue, norm.consensusValue, norm.unit, norm.currency) : null
    return {
      ...k,
      unit: norm.unit,
      consensusUnit: norm.unit,
      actualUnit: norm.unit,
      priorYearUnit: norm.unit,
      actualValue: norm.actualValue,
      consensusValue: norm.consensusValue,
      priorYearValue: norm.priorYearValue,
      currencyMismatch: false,
      normalizationWarning: norm.warning,
      actualDisplay: formatMetricValue(norm.actualValue, norm.unit, norm.currency),
      yoyPct: yoy.yoyPct,
      yoyDisplay: yoy.displayYoY,
      surprisePct: bm?.surprisePct ?? null,
      status: bm ? bm.status : null,
      groundingStatus: ground(k.evidenceQuote, k.sourceDoc, k.groundingStatus),
    }
  })

  const excludeGrossMargin =
    raw.directives?.excludeGrossMargin === true ||
    raw.excludeGrossMargin === true ||
    (raw.directives?.excludeGrossMargin !== false &&
      detectExcludeGrossMarginFromNotes(raw.directives?.userNotes, raw.sector))

  const margins: EarningsMarginLine[] = raw.marginCashflow.margins
    .filter((ml) => !(excludeGrossMargin && ml.id === 'gross_margin'))
    .map((ml) => {
      const bps = computeMarginBps(ml.actualPct, ml.priorYearPct)
      return {
        ...ml,
        diffBps: bps.diffBps,
        diffBpsDisplay: bps.displayBps,
        groundingStatus: ground(ml.evidenceQuote, ml.sourceDoc, ml.groundingStatus),
      }
    })

  const revRow = headlineMetrics.find((m) => m.id.toLowerCase().includes('rev') || /sales|revenue/i.test(m.label)) ?? headlineMetrics[0]
  const revActualM =
    revRow?.actualValue != null && (revRow.unit === 'money_m' || revRow.unit === 'money_b')
      ? revRow.unit === 'money_b'
        ? revRow.actualValue * 1000
        : revRow.actualValue
      : null

  const segments: EarningsSegmentRow[] = (raw.segments ?? []).map((seg) => {
    const norm = normalizeMoneyPairToMillions({
      label: seg.name,
      actualValue: seg.actualValue,
      consensusValue: null,
      priorYearValue: seg.priorYearValue,
      actualUnit: seg.actualUnit ?? seg.unit,
      priorYearUnit: seg.priorYearUnit ?? seg.actualUnit ?? seg.unit,
      fallbackCurrency: ccy,
    })
    const yoy = computeYoY(norm.actualValue, norm.priorYearValue, norm.unit)
    let sharePct = seg.sharePct != null && Number.isFinite(seg.sharePct) ? round1(seg.sharePct) : null
    if (
      sharePct == null &&
      norm.unit === 'money_m' &&
      norm.actualValue != null &&
      revActualM != null &&
      revActualM > 0
    ) {
      const pct = (norm.actualValue / revActualM) * 100
      if (pct >= 0 && pct <= 105) sharePct = round1(pct)
    }
    return {
      ...seg,
      unit: norm.unit,
      actualUnit: norm.unit,
      priorYearUnit: norm.unit,
      actualValue: norm.actualValue,
      priorYearValue: norm.priorYearValue,
      actualDisplay: formatMetricValue(norm.actualValue, norm.unit, norm.currency),
      sharePct,
      yoyPct: yoy.yoyPct,
      yoyDisplay: yoy.displayYoY,
      groundingStatus: ground(seg.evidenceQuote, seg.sourceDoc, seg.groundingStatus),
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
  const gNormLow = normalizeMoneyPairToMillions({
    label: `${gRaw.periodLabel} ${gRaw.metricLabel}`,
    actualValue: gRaw.guidanceLow,
    consensusValue: gRaw.consensusValue,
    actualUnit: gRaw.unit,
    consensusUnit: gRaw.consensusUnit ?? gRaw.unit,
    actualCurrency: gRaw.guidanceCurrency,
    consensusCurrency: gRaw.consensusCurrency,
    fallbackCurrency: ccy,
  })
  const gNormHigh = normalizeMoneyPairToMillions({
    label: `${gRaw.periodLabel} ${gRaw.metricLabel}`,
    actualValue: gRaw.guidanceHigh,
    consensusValue: gRaw.consensusValue,
    actualUnit: gRaw.unit,
    consensusUnit: gRaw.consensusUnit ?? gRaw.unit,
    actualCurrency: gRaw.guidanceCurrency,
    consensusCurrency: gRaw.consensusCurrency,
    fallbackCurrency: ccy,
  })
  const gMismatch = gNormLow.currencyMismatch || gNormHigh.currencyMismatch
  const gNormWarn = gNormLow.warning ?? gNormHigh.warning
  if (gNormWarn) normWarnings.push(gNormWarn)

  const gUnit = gMismatch ? gRaw.unit : gNormLow.unit
  const gLow = gMismatch ? (gRaw.guidanceLow ?? null) : gNormLow.actualValue
  const gHigh = gMismatch ? (gRaw.guidanceHigh ?? null) : gNormHigh.actualValue
  const gCon = gMismatch ? (gRaw.consensusValue ?? null) : (gNormLow.consensusValue ?? gNormHigh.consensusValue)

  const gCalc = gMismatch
    ? { midpoint: null, deltaPct: null, deltaDisplay: 'FX MISMATCH', direction: gRaw.direction }
    : computeGuidanceDelta(gLow, gHigh, gCon, gRaw.direction)
  const guidanceDisplay =
    gLow != null && gHigh != null && gLow !== gHigh
      ? `${formatMetricValue(gLow, gUnit, gNormLow.currency)} – ${formatMetricValue(gHigh, gUnit, gNormLow.currency)}`
      : formatMetricValue(gCalc.midpoint, gUnit, gNormLow.currency)

  const hasFy = gRaw.fullYearLow != null || gRaw.fullYearHigh != null || gRaw.fullYearConsensus != null
  const fyNormLow = hasFy
    ? normalizeMoneyPairToMillions({
        label: `${gRaw.fullYearPeriodLabel ?? 'Full Year'} ${gRaw.metricLabel}`,
        actualValue: gRaw.fullYearLow,
        consensusValue: gRaw.fullYearConsensus,
        actualUnit: gRaw.unit,
        consensusUnit: gRaw.consensusUnit ?? gRaw.unit,
        actualCurrency: gRaw.guidanceCurrency,
        consensusCurrency: gRaw.consensusCurrency,
        fallbackCurrency: ccy,
      })
    : null
  const fyNormHigh = hasFy
    ? normalizeMoneyPairToMillions({
        label: `${gRaw.fullYearPeriodLabel ?? 'Full Year'} ${gRaw.metricLabel}`,
        actualValue: gRaw.fullYearHigh,
        consensusValue: gRaw.fullYearConsensus,
        actualUnit: gRaw.unit,
        consensusUnit: gRaw.consensusUnit ?? gRaw.unit,
        actualCurrency: gRaw.guidanceCurrency,
        consensusCurrency: gRaw.consensusCurrency,
        fallbackCurrency: ccy,
      })
    : null
  const fyLow = fyNormLow ? fyNormLow.actualValue : null
  const fyHigh = fyNormHigh ? fyNormHigh.actualValue : null
  const fyCon = fyNormLow ? (fyNormLow.consensusValue ?? fyNormHigh?.consensusValue ?? null) : null
  const fyCalc = hasFy && !gMismatch
    ? computeGuidanceDelta(fyLow, fyHigh, fyCon, gRaw.fullYearDirection ?? undefined)
    : null
  const fullYearDisplay = hasFy
    ? fyLow != null && fyHigh != null && fyLow !== fyHigh
      ? `${formatMetricValue(fyLow, gUnit, gNormLow.currency)} – ${formatMetricValue(fyHigh, gUnit, gNormLow.currency)}`
      : formatMetricValue(fyCalc?.midpoint ?? null, gUnit, gNormLow.currency)
    : null

  const guidanceVerdict = classifyGuidanceVerdict({
    headlineMetrics,
    nextQuarterDirection: gCalc.direction,
    nextQuarterDeltaPct: gCalc.deltaPct,
    fullYearDirection: fyCalc?.direction ?? gRaw.fullYearDirection ?? null,
    fullYearDeltaPct: fyCalc?.deltaPct ?? null,
  })

  const guidanceStatus: EarningsGuidanceData['guidanceStatus'] =
    gLow != null || gHigh != null
      ? 'NUMERIC_RANGE'
      : gRaw.summaryNote?.trim()
        ? 'QUALITATIVE_ONLY'
        : 'NOT_PROVIDED'

  const guidance: EarningsGuidanceData = {
    ...gRaw,
    unit: gUnit,
    consensusUnit: gUnit,
    guidanceStatus,
    guidanceLow: gLow,
    guidanceHigh: gHigh,
    consensusValue: gCon,
    currencyMismatch: gMismatch,
    normalizationWarning: gNormWarn,
    guidanceMid: gCalc.midpoint,
    deltaPct: gCalc.deltaPct,
    deltaDisplay: gCalc.deltaDisplay,
    direction: gCalc.direction,
    guidanceVerdict,
    guidanceDisplay,
    consensusDisplay: formatMetricValue(
      gCon,
      gMismatch ? (gRaw.consensusUnit ?? gRaw.unit) : gUnit,
      gMismatch ? normalizeCurrencyCode(gRaw.consensusCurrency, ccy) : gNormLow.currency,
    ),
    fullYearLow: fyLow,
    fullYearHigh: fyHigh,
    fullYearConsensus: fyCon,
    fullYearMid: fyCalc?.midpoint ?? null,
    fullYearDeltaPct: fyCalc?.deltaPct ?? null,
    fullYearDeltaDisplay: fyCalc?.deltaDisplay ?? null,
    fullYearDirection: fyCalc?.direction ?? gRaw.fullYearDirection ?? null,
    fullYearDisplay,
    fullYearConsensusDisplay: fyCon != null ? formatMetricValue(fyCon, gUnit, gNormLow.currency) : null,
    groundingStatus: ground(gRaw.evidenceQuote, gRaw.sourceDoc, gRaw.groundingStatus),
  }

  let balanceSheet: EarningsBalanceSheet | undefined = raw.balanceSheet
  if (balanceSheet) {
    const cashM = balanceSheet.cashM != null && Number.isFinite(balanceSheet.cashM) ? round2(balanceSheet.cashM) : null
    const debtM = balanceSheet.debtM != null && Number.isFinite(balanceSheet.debtM) ? round2(balanceSheet.debtM) : null
    const netCashM = cashM != null && debtM != null ? round2(cashM - debtM) : balanceSheet.netCashM ?? null
    balanceSheet = {
      ...balanceSheet,
      cashM,
      debtM,
      netCashM,
      groundingStatus: ground(balanceSheet.evidenceQuote, balanceSheet.sourceDoc, balanceSheet.groundingStatus),
    }
  }

  let forensicQuality: EarningsForensicQuality | undefined = raw.forensicQuality
  if (forensicQuality) {
    const cc = forensicQuality.cashConversion
    const fcfM = cc.fcfActualM ?? marginCashflow.fcfActualM ?? null
    const capexM = cc.capexActualM ?? marginCashflow.capexActualM ?? null
    const incM = cc.incomeActualM ?? null
    const fcfConversionPct =
      fcfM != null && incM != null && Number.isFinite(fcfM) && Number.isFinite(incM) && incM !== 0
        ? round1((fcfM / Math.abs(incM)) * 100)
        : null
    const capexToFcfPct =
      capexM != null && fcfM != null && Number.isFinite(capexM) && Number.isFinite(fcfM) && fcfM > 0
        ? round1((Math.abs(capexM) / fcfM) * 100)
        : null

    const ca = forensicQuality.capitalAllocation
    const shareYoY = computeYoY(ca.dilutedSharesActualM, ca.dilutedSharesPriorM, 'other')
    const sbcToBuybacksPct =
      ca.sbcM != null && ca.buybacksM != null && Number.isFinite(ca.sbcM) && Number.isFinite(ca.buybacksM) && ca.buybacksM > 0
        ? round1((ca.sbcM / ca.buybacksM) * 100)
        : null

    forensicQuality = {
      earningsQuality: {
        ...forensicQuality.earningsQuality,
        groundingStatus: ground(
          forensicQuality.earningsQuality.evidenceQuote,
          forensicQuality.earningsQuality.sourceDoc,
          forensicQuality.earningsQuality.groundingStatus,
        ),
      },
      cashConversion: {
        ...cc,
        fcfActualM: fcfM,
        capexActualM: capexM,
        fcfConversionPct,
        capexToFcfPct,
        groundingStatus: ground(cc.evidenceQuote, cc.sourceDoc, cc.groundingStatus),
      },
      pullForward: {
        ...forensicQuality.pullForward,
        groundingStatus: ground(
          forensicQuality.pullForward.evidenceQuote,
          forensicQuality.pullForward.sourceDoc,
          forensicQuality.pullForward.groundingStatus,
        ),
      },
      capitalAllocation: {
        ...ca,
        dilutedShareCountYoYPct: shareYoY.yoyPct,
        sbcToBuybacksPct,
        groundingStatus: ground(ca.evidenceQuote, ca.sourceDoc, ca.groundingStatus),
      },
    }
  }

  const mergedWarnings = [...new Set([...(raw.warnings ?? []).filter((w) => !w.includes('Währungskonflikt') && !w.includes('normalisiert')), ...normWarnings])]

  const priorCorpus = priorCorpusText ?? corpusText
  const groundPrior = (quote: string, sourceDoc: SourceDocumentKind, existing?: GroundingStatus): GroundingStatus => {
    if (priorCorpus != null) return verifyEvidenceQuote(quote, sourceDoc, priorCorpus)
    if (sourceDoc === 'screenshot' && quote.trim().length >= 4) return 'screenshot_visual'
    return existing ?? 'unverified'
  }

  const priorQuarterContext = raw.priorQuarterContext
    ? {
        ...raw.priorQuarterContext,
        promiseVsDelivery: (raw.priorQuarterContext.promiseVsDelivery ?? []).map((p) => ({
          ...p,
          groundingStatus: groundPrior(p.evidenceQuote, p.sourceDoc, p.groundingStatus),
        })),
        priorQuarterTrajectory: (raw.priorQuarterContext.priorQuarterTrajectory ?? []).map((t) => ({
          ...t,
          groundingStatus: groundPrior(t.evidenceQuote, t.sourceDoc, t.groundingStatus),
        })),
      }
    : raw.priorQuarterContext ?? null

  const base: Omit<EarningsExtraction, 'facts'> = {
    ...raw,
    schemaVersion: 1,
    ticker: raw.ticker.trim().toUpperCase(),
    companyName: cleanCompany,
    currency: ccy,
    excludeGrossMargin,
    headlineMetrics,
    focusKpis,
    segments,
    marginCashflow,
    callInsights,
    guidance,
    priorQuarterContext,
    ...(raw.reactionAnalysis ? { reactionAnalysis: raw.reactionAnalysis } : {}),
    warnings: mergedWarnings,
    ...(forensicQuality ? { forensicQuality } : {}),
    ...(balanceSheet ? { balanceSheet } : {}),
  }

  return {
    ...base,
    facts: buildEarningsFacts(base),
  }
}

const BUMPER_DURATION_MS = 1500 // 45 Frames @ 30fps

export function berechneEarningsYoutubeChapters(
  chapters: EarningsChapterPlan[],
  wiedergabeTempo?: 1 | 1.1 | 1.12,
): { timestamp: string; title: string }[] {
  const tempo = resolveEarningsTempo(wiedergabeTempo)
  let cursorMs = 0
  return chapters.map((ch, idx) => {
    const s = idx === 0 ? 0 : Math.floor(cursorMs / 1000)
    const ts = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
    const rawDur = ch.durationMs ?? Math.round((Math.max(10, ch.wordCount) / 2.07) * 1000)
    const playedDur = Math.max(3000, Math.round(rawDur / tempo))
    const bumperMs = ch.id === 'ch01_verdict' ? 0 : BUMPER_DURATION_MS
    cursorMs += bumperMs + playedDur
    return { timestamp: ts, title: ch.titel }
  })
}

export function baueLeerenEarningsPlan(opts: {
  projectId: string
  extraction: EarningsExtraction
  owned?: boolean | null
  logoUrl?: string | null
  kanalName?: string
  kanalLogoUrl?: string | null
  customAngle?: string
}): EarningsVideoPlan {
  const ex = opts.extraction
  const now = new Date().toISOString()
  const accentColor = resolveEarningsBrandColor(ex.ticker, ex.sector)
  const verdictHeadline = `${ex.ticker} ${ex.quarterLabel}: ${ex.guidance.guidanceVerdict ?? 'Results Breakdown'}`

  const chapters: EarningsChapterPlan[] = EARNINGS_KAPITEL_SPECS.map((spec) => ({
    id: spec.id,
    nummer: spec.nummer,
    titel: spec.titel,
    targetWords: [spec.zielWoerterMin, spec.zielWoerterMax],
    wordCount: 0,
    scriptText: '',
    ttsText: '',
    textHash: null,
    audioPath: null,
    durationMs: null,
    wordTimings: [],
    beats: [],
    faktIds: [],
  }))

  const plan: EarningsVideoPlan = {
    schemaVersion: 1,
    mode: 'quarterly_earnings',
    projectId: opts.projectId,
    ticker: ex.ticker,
    companyName: ex.companyName,
    quarterLabel: ex.quarterLabel,
    logoUrl: opts.logoUrl ?? null,
    kanalName: opts.kanalName ?? 'DailyMoat',
    kanalLogoUrl: opts.kanalLogoUrl ?? 'youtube-longform/dailymoat.jpg',
    accentColor,
    generatedAt: now,
    updatedAt: now,
    owned: opts.owned ?? null,
    verdictHeadline,
    wiedergabeTempo: EARNINGS_STANDARD_TEMPO,
    activeChapterId: 'ch01_verdict',
    approvedChapters: [],
    customAngle: opts.customAngle?.trim() || ex.directives?.userNotes || undefined,
    musicEnabled: false,
    musicVolume: 0,
    backgroundMusicSrc: null,
    extraction: ex,
    chapters,
    youtubeChapters: [],
    youtubeMeta: {
      title: `${ex.companyName} (${ex.ticker}) ${ex.quarterLabel} Earnings Breakdown`,
      titleOptions: [],
      description: '',
      pinnedComment: '',
      tags: [
        `${ex.companyName} earnings`,
        `${ex.ticker} ${ex.quarterLabel}`,
        `${ex.ticker} stock analysis`,
        `${ex.companyName} stock`,
        'quarterly earnings',
        'earnings call breakdown',
        'fundamental investing',
      ],
      privacy: 'private',
    },
  }
  plan.youtubeChapters = berechneEarningsYoutubeChapters(plan.chapters, plan.wiedergabeTempo)
  plan.youtubeMeta.description = aktualisiereEarningsBeschreibung(plan)
  return plan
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
