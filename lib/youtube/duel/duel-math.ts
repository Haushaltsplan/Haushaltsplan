/**
 * Deterministische Mathematik, Strict Grounding & 100-Punkte-Scorecard für „Head-to-Head Stock Duels“.
 * Browser- & Remotion-sicher (kein `server-only`, kein `node:*`).
 *
 * Alle Wachstumsraten (CAGR), Margen, ROIC vs. WACC Value Spreads, Bewertungs-Abweichungen
 * zum 10Y-Median, Implied 5Y CAGR-Spannen und 100-Punkte-Scorecards werden exakt hier berechnet.
 */
import { verifiziereSourceEvidence } from '@/lib/youtube/longform/longform-forensic-logik'
import { bereinigeFirmenname } from '@/lib/youtube/longform/longform-sync'
import { sanitiereYoutubeTags } from '@/lib/youtube/youtube-tags'
import { resolveDuelBrandColors } from '@/lib/youtube/duel/duel-colors'
import {
  DUEL_COLOR_A,
  DUEL_COLOR_B,
  DUEL_KAPITEL_IDS,
  DUEL_KAPITEL_SPECS,
  DUEL_STANDARD_TEMPO,
  resolveDuelTempo,
  type DuelAnalysisDirectives,
  type DuelBacktestPoint,
  type DuelChapterPlan,
  type DuelCompanyData,
  type DuelComparisonData,
  type DuelFact,
  type DuelGroundingStatus,
  type DuelImplied5y,
  type DuelMoatPillar,
  type DuelMoatPillarId,
  type DuelPeerSimilarity,
  type DuelScoreCategory,
  type DuelValuationBand,
  type DuelVideoPlan,
} from '@/lib/youtube/duel/duel-types'

const MOAT_TEN_PRIORITY: readonly DuelMoatPillarId[] = [
  'barriers_to_replication',
  'switching_costs',
  'market_control',
  'pricing_power',
]

function clampMoatScore(s: number): number {
  if (!Number.isFinite(s)) return 6
  return Math.max(1, Math.min(10, Math.round(s)))
}

function capMultipleTens(pillars: DuelMoatPillar[]): DuelMoatPillar[] {
  const out = pillars.map((p) => ({ ...p, score: clampMoatScore(p.score) }))
  const tenIndices = out.map((p, i) => (p.score >= 10 ? i : -1)).filter((i) => i >= 0)
  if (tenIndices.length <= 1) return out

  let keepIdx = tenIndices[0]!
  for (const pid of MOAT_TEN_PRIORITY) {
    const found = tenIndices.find((i) => out[i]!.id === pid)
    if (found !== undefined) {
      keepIdx = found
      break
    }
  }
  for (const idx of tenIndices) {
    if (idx !== keepIdx) out[idx]!.score = 9
  }
  return out
}

/**
 * Deterministische Kalibrierungs-Leitplanken für den vergleichenden Moat-Check:
 * 1. Anti-10/10-Inflation: Maximal EIN Pfeiler pro Unternehmen darf 10/10 erhalten (kein 10.0/10-Durchschnitt).
 * 2. Duopol-Konsistenz: Bei `near_identical_duopoly` (z. B. V vs. MA, SPGI vs. MCO) darf kein Pfeiler
 *    um > 2 Punkte und kein Gesamtschnitt um > 1.25 Punkte auseinanderklaffen.
 */
export function calibrateDuelMoatPillars(opts: {
  pillarsA: DuelMoatPillar[]
  pillarsB: DuelMoatPillar[]
  peerSimilarity?: DuelPeerSimilarity
}): { pillarsA: DuelMoatPillar[]; pillarsB: DuelMoatPillar[] } {
  const a = capMultipleTens(opts.pillarsA)
  const b = capMultipleTens(opts.pillarsB)

  if (opts.peerSimilarity !== 'near_identical_duopoly') {
    return { pillarsA: a, pillarsB: b }
  }

  const len = Math.min(a.length, b.length)
  for (let i = 0; i < len; i++) {
    const sa = a[i]!.score
    const sb = b[i]!.score
    const diff = sa - sb
    if (Math.abs(diff) > 2) {
      const mid = (sa + sb) / 2
      if (diff > 0) {
        a[i]!.score = clampMoatScore(Math.ceil(mid + 1))
        b[i]!.score = clampMoatScore(Math.floor(mid - 1))
      } else {
        a[i]!.score = clampMoatScore(Math.floor(mid - 1))
        b[i]!.score = clampMoatScore(Math.ceil(mid + 1))
      }
    }
  }

  const avg = (arr: DuelMoatPillar[]) =>
    arr.length ? arr.reduce((s, p) => s + p.score, 0) / arr.length : 0

  let guard = 0
  while (len > 0 && Math.abs(avg(a) - avg(b)) > 1.25 && guard < 12) {
    guard += 1
    const aHigher = avg(a) > avg(b)
    let bestIdx = -1
    let bestAbsGap = -1
    for (let i = 0; i < len; i++) {
      const gap = aHigher ? a[i]!.score - b[i]!.score : b[i]!.score - a[i]!.score
      if (gap > bestAbsGap) {
        bestAbsGap = gap
        bestIdx = i
      }
    }
    if (bestIdx < 0 || bestAbsGap <= 0) break
    if (aHigher) {
      if (b[bestIdx]!.score < 10) b[bestIdx]!.score += 1
      else if (a[bestIdx]!.score > 1) a[bestIdx]!.score -= 1
    } else {
      if (a[bestIdx]!.score < 10) a[bestIdx]!.score += 1
      else if (b[bestIdx]!.score > 1) b[bestIdx]!.score -= 1
    }
  }

  return { pillarsA: capMultipleTens(a), pillarsB: capMultipleTens(b) }
}

const GROSS_MARGIN_REGEX = /\b(?:brutto\s*-?\s*marge\w*|gross\s+margins?)\b/i
const OMISSION_CUE_REGEX =
  /\b(?:nicht|kein\w*|ohne|weglass\w*|ausblend\w*|ignorier\w*|raus\w*|entfern\w*|unwichtig|irrelevant|nebens[äa]chlich|ignore|omit|exclude|skip|without|avoid|don'?t|do\s+not)\b/i

export function detectExcludeGrossMarginFromNotes(notes: string | null | undefined): boolean {
  const clean = (notes ?? '').trim()
  if (!clean) return false
  const clauses = clean.split(/[.;!\n]+/)
  return clauses.some((clause) => GROSS_MARGIN_REGEX.test(clause) && OMISSION_CUE_REGEX.test(clause))
}

export function normalizeDuelDirectives(
  input?: DuelAnalysisDirectives | string | null,
): DuelAnalysisDirectives {
  if (typeof input === 'string') {
    const cleaned = input.trim().slice(0, 1500)
    return {
      userNotes: cleaned || undefined,
      excludeGrossMargin: detectExcludeGrossMarginFromNotes(cleaned),
    }
  }
  const cleaned = (input?.userNotes ?? '').trim().slice(0, 1500)
  const excludeGrossMargin =
    typeof input?.excludeGrossMargin === 'boolean'
      ? input.excludeGrossMargin
      : detectExcludeGrossMarginFromNotes(cleaned)
  return {
    userNotes: cleaned || undefined,
    excludeGrossMargin,
  }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0
  return Math.max(0, Math.min(1, v))
}

function linear(val: number, min: number, max: number): number {
  if (max === min) return 0.5
  return clamp01((val - min) / (max - min))
}

function renormScore20(parts: { pos: number | null; weight: number }[]): number {
  let acc = 0
  let wSum = 0
  for (const p of parts) {
    if (p.pos == null || !Number.isFinite(p.pos) || p.weight <= 0) continue
    acc += clamp01(p.pos) * p.weight
    wSum += p.weight
  }
  if (wSum <= 0.05) return 10
  return Math.max(2, Math.min(20, Math.round((acc / wSum) * 20)))
}

export function computeMedian(values: number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
  if (!clean.length) return null
  const mid = Math.floor(clean.length / 2)
  const med = clean.length % 2 === 1 ? clean[mid]! : (clean[mid - 1]! + clean[mid]!) / 2
  return round1(med)
}

export function computePercentile(values: number[], p: number): number | null {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
  if (!clean.length) return null
  if (clean.length === 1) return round1(clean[0]!)
  const idx = clamp01(p / 100) * (clean.length - 1)
  const lo = Math.floor(idx)
  const hi = Math.ceil(idx)
  const frac = idx - lo
  return round1(clean[lo]! + (clean[hi]! - clean[lo]!) * frac)
}

export function computeCagrPct(startVal: number | null | undefined, endVal: number | null | undefined, years: number): number | null {
  if (startVal == null || endVal == null || !Number.isFinite(startVal) || !Number.isFinite(endVal)) return null
  if (startVal <= 0 || endVal <= 0 || !Number.isFinite(years) || years <= 0) return null
  return round1((Math.pow(endVal / startVal, 1 / years) - 1) * 100)
}

export function computeMaxDrawdownFromPoints(
  points: { date: string; usd: number }[],
): { peakDate: string; troughDate: string; pct: number; troughIndex: number } | null {
  if (points.length < 3) return null
  let peakIdx = 0
  let bestPeakIdx = 0
  let bestTroughIdx = 0
  let worstPct = 0
  for (let i = 1; i < points.length; i++) {
    const val = points[i]!.usd
    const peakVal = points[peakIdx]!.usd
    if (val >= peakVal) {
      peakIdx = i
    } else if (peakVal > 0) {
      const dd = (val / peakVal - 1) * 100
      if (dd < worstPct) {
        worstPct = dd
        bestPeakIdx = peakIdx
        bestTroughIdx = i
      }
    }
  }
  if (worstPct >= -5) return null
  return {
    peakDate: points[bestPeakIdx]!.date,
    troughDate: points[bestTroughIdx]!.date,
    pct: round1(worstPct),
    troughIndex: bestTroughIdx,
  }
}

export type RawBacktestPoint = {
  d: string
  aktie: number
  kursOhneDiv?: number | null
  spy?: number | null
}

/**
 * Synchronisiert zwei 10Y-Kursreihen auf das gemeinsame Fenster `[maxStart, minEnd]`,
 * normiert beide Kurven + SPY auf exakt $10,000 am Startdatum und berechnet Endwerte,
 * Total Return, CAGR und Max Drawdown deterministisch.
 */
export function alignDualBacktestSeries(opts: {
  pointsA: RawBacktestPoint[]
  pointsB: RawBacktestPoint[]
  initialUsd?: number
}): {
  startDate: string
  endDate: string
  years: number
  points: DuelBacktestPoint[]
  summaryA: { endUsd: number; totalReturnPct: number; cagrPct: number; priceOnlyCagrPct: number | null; maxDrawdown: ReturnType<typeof computeMaxDrawdownFromPoints> }
  summaryB: { endUsd: number; totalReturnPct: number; cagrPct: number; priceOnlyCagrPct: number | null; maxDrawdown: ReturnType<typeof computeMaxDrawdownFromPoints> }
  spyEndUsd: number | null
  spyCagrPct: number | null
} {
  const initialUsd = opts.initialUsd ?? 10_000
  const aSorted = [...opts.pointsA].filter((p) => p.aktie > 0).sort((x, y) => x.d.localeCompare(y.d))
  const bSorted = [...opts.pointsB].filter((p) => p.aktie > 0).sort((x, y) => x.d.localeCompare(y.d))
  if (aSorted.length < 2 || bSorted.length < 2) {
    throw new Error('Mindestens zwei Kurspunkte pro Aktie für den 10-Jahres-Backtest erforderlich.')
  }

  const maxStart = aSorted[0]!.d > bSorted[0]!.d ? aSorted[0]!.d : bSorted[0]!.d
  const minEnd = aSorted[aSorted.length - 1]!.d < bSorted[bSorted.length - 1]!.d ? aSorted[aSorted.length - 1]!.d : bSorted[bSorted.length - 1]!.d

  const lookupNearest = (arr: RawBacktestPoint[], date: string): RawBacktestPoint => {
    let best = arr[0]!
    for (const p of arr) {
      if (p.d <= date) best = p
      else break
    }
    return best
  }

  const masterDates = [...new Set([...aSorted, ...bSorted].map((p) => p.d))]
    .filter((d) => d >= maxStart && d <= minEnd)
    .sort()

  const baseA = lookupNearest(aSorted, masterDates[0] ?? maxStart)
  const baseB = lookupNearest(bSorted, masterDates[0] ?? maxStart)
  const baseSpy = baseA.spy ?? baseB.spy ?? null

  const points: DuelBacktestPoint[] = masterDates.map((d) => {
    const pa = lookupNearest(aSorted, d)
    const pb = lookupNearest(bSorted, d)
    const spyRaw = pa.spy ?? pb.spy ?? null
    return {
      date: d,
      stockAUsd: Math.round((pa.aktie / baseA.aktie) * initialUsd),
      stockBUsd: Math.round((pb.aktie / baseB.aktie) * initialUsd),
      spyUsd: spyRaw != null && baseSpy && baseSpy > 0 ? Math.round((spyRaw / baseSpy) * initialUsd) : null,
    }
  })

  const startDate = points[0]!.date
  const endDate = points[points.length - 1]!.date
  const years = Math.max(0.5, round1((Date.parse(endDate) - Date.parse(startDate)) / (365.25 * 86_400_000)))

  const lastPt = points[points.length - 1]!
  const endA = lastPt.stockAUsd
  const endB = lastPt.stockBUsd
  const lastRawA = lookupNearest(aSorted, endDate)
  const lastRawB = lookupNearest(bSorted, endDate)

  const priceOnlyA =
    baseA.kursOhneDiv && lastRawA.kursOhneDiv && baseA.kursOhneDiv > 0
      ? computeCagrPct(baseA.kursOhneDiv, lastRawA.kursOhneDiv, years)
      : null
  const priceOnlyB =
    baseB.kursOhneDiv && lastRawB.kursOhneDiv && baseB.kursOhneDiv > 0
      ? computeCagrPct(baseB.kursOhneDiv, lastRawB.kursOhneDiv, years)
      : null

  return {
    startDate,
    endDate,
    years,
    points,
    summaryA: {
      endUsd: endA,
      totalReturnPct: round1((endA / initialUsd - 1) * 100),
      cagrPct: computeCagrPct(initialUsd, endA, years) ?? 0,
      priceOnlyCagrPct: priceOnlyA,
      maxDrawdown: computeMaxDrawdownFromPoints(points.map((p) => ({ date: p.date, usd: p.stockAUsd }))),
    },
    summaryB: {
      endUsd: endB,
      totalReturnPct: round1((endB / initialUsd - 1) * 100),
      cagrPct: computeCagrPct(initialUsd, endB, years) ?? 0,
      priceOnlyCagrPct: priceOnlyB,
      maxDrawdown: computeMaxDrawdownFromPoints(points.map((p) => ({ date: p.date, usd: p.stockBUsd }))),
    },
    spyEndUsd: lastPt.spyUsd,
    spyCagrPct: lastPt.spyUsd != null ? computeCagrPct(initialUsd, lastPt.spyUsd, years) : null,
  }
}

/**
 * Zerlegt die 10J-Gesamtrendite (CAGR) deterministisch in:
 *  - Dividend Contribution (pp)
 *  - Fundamental Earnings Growth (EPS/Net Income CAGR)
 *  - Multiple Expansion / Compression (Restgröße in pp)
 */
export function computeReturnAttribution(opts: {
  totalCagrPct: number
  priceOnlyCagrPct: number | null
  earningsCagr10yPct: number | null
}): {
  dividendContributionPp: number | null
  earningsCagr10yPct: number | null
  multipleExpansionPp: number | null
} {
  const dividendContributionPp =
    opts.priceOnlyCagrPct != null && Number.isFinite(opts.priceOnlyCagrPct)
      ? round1(Math.max(0, opts.totalCagrPct - opts.priceOnlyCagrPct))
      : null

  const earningsCagr10yPct =
    opts.earningsCagr10yPct != null && Number.isFinite(opts.earningsCagr10yPct)
      ? round1(opts.earningsCagr10yPct)
      : null

  const divOffset = dividendContributionPp ?? 0
  const multipleExpansionPp =
    earningsCagr10yPct != null ? round1(opts.totalCagrPct - earningsCagr10yPct - divOffset) : null

  return { dividendContributionPp, earningsCagr10yPct, multipleExpansionPp }
}

/**
 * Berechnet 10Y-Median, P25, P75 und prozentuale Abweichung vom 10Y-Median.
 */
export function computeValuationVsMedian(opts: {
  id: 'forward_pe' | 'ev_ebitda'
  label: string
  current: number | null
  series: { year: number; value: number }[]
  minValid?: number
  maxValid?: number
}): DuelValuationBand {
  const minV = opts.minValid ?? 1
  const maxV = opts.maxValid ?? 150
  const cleanSeries = opts.series
    .filter((p) => Number.isFinite(p.value) && p.value >= minV && p.value <= maxV)
    .sort((a, b) => a.year - b.year)
    .slice(-10)

  const vals = cleanSeries.map((p) => p.value)
  const tenYearMedian = computeMedian(vals)
  const p25 = computePercentile(vals, 25)
  const p75 = computePercentile(vals, 75)
  const current =
    opts.current != null && Number.isFinite(opts.current) && opts.current >= minV && opts.current <= maxV
      ? round1(opts.current)
      : cleanSeries.length
        ? round1(cleanSeries[cleanSeries.length - 1]!.value)
        : null

  const deltaVsMedianPct =
    current != null && tenYearMedian != null && tenYearMedian > 0
      ? round1(((current - tenYearMedian) / tenYearMedian) * 100)
      : null

  const isDiscounted = deltaVsMedianPct != null ? deltaVsMedianPct < 0 : null

  return {
    id: opts.id,
    label: opts.label,
    current,
    tenYearMedian,
    p25,
    p75,
    deltaVsMedianPct,
    isDiscounted,
    series: cleanSeries,
  }
}

/**
 * Deterministische Implied-5Y-CAGR-Spanne (Base Case & Bull Case) auf Basis des
 * 10Y-Medians und des Konsens- bzw. historischen Gewinnwachstums.
 */
export function computeDuelImplied5yCagr(opts: {
  currentMultiple: number | null
  tenYearMedian: number | null
  multipleBasisLabel: string
  consensusGrowthCagrPct: number | null
  growthSource: string
  divYieldPct: number | null
}): DuelImplied5y | null {
  if (opts.currentMultiple == null || !Number.isFinite(opts.currentMultiple) || opts.currentMultiple <= 2) {
    return null
  }
  if (opts.consensusGrowthCagrPct == null || !Number.isFinite(opts.consensusGrowthCagrPct)) {
    return null
  }

  const current = round1(opts.currentMultiple)
  const median = opts.tenYearMedian != null && opts.tenYearMedian > 2 ? opts.tenYearMedian : current
  const floor = opts.multipleBasisLabel.includes('EV/EBITDA') ? 6 : 8
  const clampedGrowth = round1(Math.max(-5, Math.min(25, opts.consensusGrowthCagrPct)))
  const div = opts.divYieldPct != null && Number.isFinite(opts.divYieldPct) && opts.divYieldPct > 0 && opts.divYieldPct < 12
    ? round1(opts.divYieldPct)
    : 0

  const baseExitMultiple = round1(Math.max(floor, Math.min(current, median * 0.95)))
  const bullExitMultiple = round1(
    Math.max(baseExitMultiple + 2, Math.min(Math.max(current * 1.05, median * 1.05), baseExitMultiple * 1.28)),
  )

  const baseGrowth = Math.max(-5, clampedGrowth * 0.85)
  const bullGrowth = clampedGrowth

  const baseCagrPct = round1(((1 + baseGrowth / 100) * Math.pow(baseExitMultiple / current, 1 / 5) - 1) * 100 + div)
  const bullCagrPct = round1(((1 + bullGrowth / 100) * Math.pow(bullExitMultiple / current, 1 / 5) - 1) * 100 + div)

  return {
    baseCagrPct,
    bullCagrPct,
    baseExitMultiple,
    bullExitMultiple,
    currentMultiple: current,
    multipleBasisLabel: opts.multipleBasisLabel,
    growthCagrPct: clampedGrowth,
    growthSource: opts.growthSource,
    divYieldPct: div,
  }
}

/**
 * Deterministische 100-Punkte-Scorecard (5 Kategorien à max. 20 Punkte = 100 Punkte).
 * Fehlende Teilmetriken werden auf vorhandene Gewichte renormiert, niemals als 0 gestraft.
 */
export function computeDuel100Scorecard(
  company: DuelCompanyData,
  directives?: DuelAnalysisDirectives,
): {
  total: number
  categories: DuelScoreCategory[]
} {
  const gp = company.growthProfitability
  const cb = company.capitalBalance
  const val = company.valuation
  const excludeGrossMargin = Boolean(directives?.excludeGrossMargin)

  // 1. Economic Moat & Pricing Power (0–20)
  const moatScore = renormScore20(
    excludeGrossMargin
      ? [{ pos: linear(company.moat.averageScore, 3, 9.5), weight: 1 }]
      : [
          { pos: linear(company.moat.averageScore, 3, 9.5), weight: 0.65 },
          { pos: gp.grossMarginPct != null ? linear(gp.grossMarginPct, 25, 75) : null, weight: 0.35 },
        ],
  )

  // 2. Growth Durability (0–20)
  const revG = gp.revCagr5yPct ?? gp.revCagr10yPct
  const epsG = gp.epsCagr5yPct ?? gp.epsCagr10yPct
  const growthScore = renormScore20([
    { pos: revG != null ? linear(revG, 0, 18) : null, weight: 0.35 },
    { pos: epsG != null ? linear(epsG, 0, 22) : null, weight: 0.35 },
    { pos: gp.consensusGrowth2yPct != null ? linear(gp.consensusGrowth2yPct, 0, 20) : null, weight: 0.3 },
  ])

  // 3. Profitability & Cash Conversion (0–20)
  const sbcPenaltyPos = gp.sbcPctOfRev != null ? linear(-gp.sbcPctOfRev, -8, -0.5) : null
  const profScore = renormScore20([
    { pos: gp.operatingMarginPct != null ? linear(gp.operatingMarginPct, 8, 42) : null, weight: 0.45 },
    { pos: gp.fcfConversionPct != null ? linear(Math.min(gp.fcfConversionPct, 145), 55, 125) : null, weight: 0.35 },
    { pos: sbcPenaltyPos, weight: 0.2 },
  ])

  // 4. Capital Efficiency & Balance Sheet (0–20)
  const spread = cb.valueSpreadPp ?? (cb.roicPct != null ? cb.roicPct - cb.waccPct : null)
  const ndPos =
    cb.netDebtUsdM <= 0
      ? 1
      : cb.netDebtToEbitda != null
        ? linear(-cb.netDebtToEbitda, -3.5, 0.5)
        : null
  const sharePos = gp.shareCountCagrPct != null ? linear(-gp.shareCountCagrPct, -3.5, 2.5) : null
  const capScore = renormScore20([
    { pos: spread != null ? linear(spread, -2, 22) : null, weight: 0.5 },
    { pos: ndPos, weight: 0.3 },
    { pos: sharePos, weight: 0.2 },
  ])

  // 5. Valuation & 5Y Return Corridor (0–20)
  const peDiscPos = val.forwardPe.deltaVsMedianPct != null ? linear(-val.forwardPe.deltaVsMedianPct, -35, 25) : null
  const evDiscPos = val.evEbitda.deltaVsMedianPct != null ? linear(-val.evEbitda.deltaVsMedianPct, -35, 25) : null
  const impMid = val.implied5y ? (val.implied5y.baseCagrPct + val.implied5y.bullCagrPct) / 2 : null
  const impPos = impMid != null ? linear(impMid, 3, 18) : null
  const valScore = renormScore20([
    { pos: peDiscPos, weight: 0.3 },
    { pos: evDiscPos, weight: 0.2 },
    { pos: impPos, weight: 0.5 },
  ])

  const categories: DuelScoreCategory[] = [
    {
      id: 'moat',
      label: 'Economic Moat & Pricing Power',
      score: moatScore,
      maxScore: 20,
      metricSummary: excludeGrossMargin
        ? `Moat ${company.moat.averageScore.toFixed(1)}/10`
        : `Moat ${company.moat.averageScore.toFixed(1)}/10 · GM ${gp.grossMarginPct != null ? `${gp.grossMarginPct.toFixed(1)}%` : 'N/A'}`,
    },
    {
      id: 'growth',
      label: 'Growth Durability',
      score: growthScore,
      maxScore: 20,
      metricSummary: `Rev ${revG != null ? `${revG.toFixed(1)}%` : 'N/A'} · EPS ${epsG != null ? `${epsG.toFixed(1)}%` : 'N/A'}`,
    },
    {
      id: 'profitability',
      label: 'Profitability & Cash Conversion',
      score: profScore,
      maxScore: 20,
      metricSummary: `OpM ${gp.operatingMarginPct != null ? `${gp.operatingMarginPct.toFixed(1)}%` : 'N/A'} · FCF Conv ${gp.fcfConversionPct != null ? `${gp.fcfConversionPct.toFixed(0)}%` : 'N/A'}`,
    },
    {
      id: 'capital',
      label: 'Capital Efficiency & Balance Sheet',
      score: capScore,
      maxScore: 20,
      metricSummary: `Spread ${spread != null ? `${spread > 0 ? '+' : ''}${spread.toFixed(1)}pp` : 'N/A'} · ND/EBITDA ${cb.netDebtToEbitda != null ? `${cb.netDebtToEbitda.toFixed(1)}x` : 'N/A'}`,
    },
    {
      id: 'valuation',
      label: 'Valuation & 5Y Return Corridor',
      score: valScore,
      maxScore: 20,
      metricSummary: val.implied5y
        ? `${val.implied5y.baseCagrPct.toFixed(1)}%–${val.implied5y.bullCagrPct.toFixed(1)}% 5Y CAGR`
        : val.forwardPe.current != null
          ? `${val.forwardPe.current.toFixed(1)}x Fwd P/E`
          : 'N/A',
    },
  ]

  const total = categories.reduce((s, c) => s + c.score, 0)
  return { total, categories }
}

/**
 * Strict Grounding Check für qualitative Zitate aus gescrapten 10-Q/10-K-Filings & Earnings Calls.
 */
export function verifyDuelEvidenceQuote(
  quote: string | null | undefined,
  sourceCorpus: string | null | undefined,
  isDeterministicFallback = false,
): DuelGroundingStatus {
  const clean = (quote ?? '').trim()
  if (isDeterministicFallback || clean === 'Deterministic financial KPI check' || clean === 'Deterministic company KPI thresholds') {
    return 'deterministic_kpi'
  }
  if (!clean || !sourceCorpus?.trim()) return 'unverified'
  return verifiziereSourceEvidence(clean, sourceCorpus) ? 'verified' : 'unverified'
}

function fmtUsdShort(n: number): string {
  return `$${Math.round(n).toLocaleString('en-US')}`
}

function fmtCleanNum(n: number, digits = 1): string {
  return n.toFixed(digits).replace(/\.0+$/, '')
}

function fmtMoneyM(n: number | null, currency = 'USD'): string {
  if (n == null || !Number.isFinite(n)) return 'N/A'
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$'
  const abs = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (abs >= 1_000_000) return `${sign}${sym}${(abs / 1_000_000).toFixed(2)}T`
  if (abs >= 1_000) return `${sign}${sym}${(abs / 1_000).toFixed(1)}B`
  return `${sign}${sym}${Math.round(abs)}M`
}

function buildCompanyFacts(
  prefix: 'a' | 'b',
  c: DuelCompanyData,
  years: number,
  directives?: DuelAnalysisDirectives,
): Record<string, DuelFact> {
  const facts: Record<string, DuelFact> = {}
  const put = (key: string, label: string, value: number | null, text: string, unit: string) => {
    facts[`${prefix}.${key}`] = { id: `${prefix}.${key}`, label: `${c.ticker} ${label}`, value, text, unit }
  }

  put('price', 'Current price', c.currentPrice, `$${c.currentPrice.toFixed(2)}`, 'usd')
  if (c.marketCapUsdM != null) put('market_cap', 'Market cap', c.marketCapUsdM, fmtMoneyM(c.marketCapUsdM, 'USD'), 'money')
  put('years', 'Backtest years', years, `${fmtCleanNum(years)} years`, 'years')
  put('end_usd', '10Y $10,000 ending value', c.backtest.endUsd, fmtUsdShort(c.backtest.endUsd), 'usd')
  put('total_return', '10Y total return', c.backtest.totalReturnPct, `${c.backtest.totalReturnPct.toFixed(1)}%`, 'pct')
  put('cagr_10y', '10Y CAGR', c.backtest.cagrPct, `${c.backtest.cagrPct.toFixed(1)}%`, 'pct')
  if (c.backtest.earningsCagr10yPct != null) {
    put('attr_earnings', 'Earnings growth contribution', c.backtest.earningsCagr10yPct, `${c.backtest.earningsCagr10yPct.toFixed(1)}%`, 'pct')
  }
  if (c.backtest.multipleExpansionPp != null) {
    put(
      'attr_multiple',
      'Multiple expansion contribution',
      c.backtest.multipleExpansionPp,
      `${c.backtest.multipleExpansionPp > 0 ? '+' : ''}${c.backtest.multipleExpansionPp.toFixed(1)} pp`,
      'pp',
    )
  }
  if (c.backtest.dividendContributionPp != null) {
    put('attr_dividend', 'Dividend contribution', c.backtest.dividendContributionPp, `+${c.backtest.dividendContributionPp.toFixed(1)} pp`, 'pp')
  }
  if (c.backtest.maxDrawdown) {
    put('max_dd', 'Max drawdown', c.backtest.maxDrawdown.pct, `${c.backtest.maxDrawdown.pct.toFixed(1)}%`, 'pct')
  }

  c.businessModel.segments.forEach((s, i) => {
    put(`seg.${i}.share`, `Segment ${s.name} share`, s.sharePct, `${s.sharePct.toFixed(1)}%`, 'pct')
    if (s.growthPct != null) {
      put(`seg.${i}.growth`, `Segment ${s.name} growth`, s.growthPct, `${s.growthPct > 0 ? '+' : ''}${s.growthPct.toFixed(1)}%`, 'pct')
    }
    if (s.operatingMarginPct != null) {
      put(`seg.${i}.op_margin`, `Segment ${s.name} operating margin`, s.operatingMarginPct, `${s.operatingMarginPct.toFixed(1)}%`, 'pct')
    }
  })

  put('moat.score', 'Moat average score', c.moat.averageScore, `${fmtCleanNum(c.moat.averageScore)} out of 10`, 'score')
  for (const p of c.moat.pillars) {
    put(`moat.${p.id}`, p.label, p.score, `${p.score} out of 10`, 'score')
  }

  const gp = c.growthProfitability
  if (gp.revCagr5yPct != null) put('rev_cagr_5y', '5Y Revenue CAGR', gp.revCagr5yPct, `${gp.revCagr5yPct.toFixed(1)}%`, 'pct')
  if (gp.revCagr10yPct != null) put('rev_cagr_10y', '10Y Revenue CAGR', gp.revCagr10yPct, `${gp.revCagr10yPct.toFixed(1)}%`, 'pct')
  if (gp.epsCagr5yPct != null) put('eps_cagr_5y', '5Y EPS CAGR', gp.epsCagr5yPct, `${gp.epsCagr5yPct.toFixed(1)}%`, 'pct')
  if (gp.epsCagr10yPct != null) put('eps_cagr_10y', '10Y EPS CAGR', gp.epsCagr10yPct, `${gp.epsCagr10yPct.toFixed(1)}%`, 'pct')
  if (gp.consensusGrowth2yPct != null) put('consensus_growth', '2Y Consensus growth', gp.consensusGrowth2yPct, `${gp.consensusGrowth2yPct.toFixed(1)}%`, 'pct')
  if (!directives?.excludeGrossMargin && gp.grossMarginPct != null) {
    put('gross_margin', 'Gross margin', gp.grossMarginPct, `${gp.grossMarginPct.toFixed(1)}%`, 'pct')
  }
  if (gp.operatingMarginPct != null) put('op_margin', 'Operating margin', gp.operatingMarginPct, `${gp.operatingMarginPct.toFixed(1)}%`, 'pct')
  if (gp.netMarginPct != null) put('net_margin', 'Net margin', gp.netMarginPct, `${gp.netMarginPct.toFixed(1)}%`, 'pct')
  if (gp.fcfMarginPct != null) put('fcf_margin', 'FCF margin', gp.fcfMarginPct, `${gp.fcfMarginPct.toFixed(1)}%`, 'pct')
  if (gp.fcfConversionPct != null) put('fcf_conversion', 'FCF conversion', gp.fcfConversionPct, `${gp.fcfConversionPct.toFixed(0)}%`, 'pct')
  if (gp.capexPctOfRev != null) put('capex_pct_rev', 'CapEx % of revenue', gp.capexPctOfRev, `${gp.capexPctOfRev.toFixed(1)}%`, 'pct')
  if (gp.capexYoYPct != null) put('capex_yoy', 'CapEx YoY change', gp.capexYoYPct, `${gp.capexYoYPct > 0 ? '+' : ''}${gp.capexYoYPct.toFixed(1)}%`, 'pct')
  if (gp.sbcPctOfRev != null) put('sbc_pct_rev', 'SBC % of revenue', gp.sbcPctOfRev, `${gp.sbcPctOfRev.toFixed(1)}%`, 'pct')
  if (gp.shareCountCagrPct != null) {
    put('share_cagr', 'Share count CAGR', gp.shareCountCagrPct, `${gp.shareCountCagrPct > 0 ? '+' : ''}${gp.shareCountCagrPct.toFixed(1)}%`, 'pct')
  }

  const cb = c.capitalBalance
  if (cb.roicPct != null) put('roic', 'ROIC', cb.roicPct, `${cb.roicPct.toFixed(1)}%`, 'pct')
  put('wacc', 'WACC', cb.waccPct, `${cb.waccPct.toFixed(1)}%`, 'pct')
  if (cb.valueSpreadPp != null) {
    put('value_spread', 'ROIC vs WACC spread', cb.valueSpreadPp, `${cb.valueSpreadPp > 0 ? '+' : ''}${cb.valueSpreadPp.toFixed(1)} pp`, 'pp')
  }
  put('total_debt', 'Total debt', cb.totalDebtUsdM, fmtMoneyM(cb.totalDebtUsdM, c.currency), 'money')
  put('cash', 'Cash & equivalents', cb.cashUsdM, fmtMoneyM(cb.cashUsdM, c.currency), 'money')
  put('net_debt', 'Net debt', cb.netDebtUsdM, fmtMoneyM(cb.netDebtUsdM, c.currency), 'money')
  if (cb.netDebtToEbitda != null) put('net_debt_ebitda', 'Net Debt / EBITDA', cb.netDebtToEbitda, `${cb.netDebtToEbitda.toFixed(1)}x`, 'x')
  if (cb.interestCoverage != null) put('interest_coverage', 'Interest coverage', cb.interestCoverage, `${cb.interestCoverage.toFixed(1)}x`, 'x')
  if (cb.buybacksTtmM != null) put('buybacks', 'Buybacks TTM', cb.buybacksTtmM, fmtMoneyM(cb.buybacksTtmM, c.currency), 'money')
  if (cb.dividendsPaidTtmM != null) put('dividends_paid', 'Dividends paid TTM', cb.dividendsPaidTtmM, fmtMoneyM(cb.dividendsPaidTtmM, c.currency), 'money')
  if (cb.dividendYieldPct != null) put('div_yield', 'Dividend yield', cb.dividendYieldPct, `${cb.dividendYieldPct.toFixed(2)}%`, 'pct')
  if (cb.capexTtmM != null) put('capex_ttm', 'CapEx TTM', cb.capexTtmM, fmtMoneyM(cb.capexTtmM, c.currency), 'money')

  const fpe = c.valuation.forwardPe
  if (fpe.current != null) put('fwd_pe', 'Forward P/E', fpe.current, `${fpe.current.toFixed(1)}x`, 'x')
  if (fpe.tenYearMedian != null) put('fwd_pe_10y_med', 'Forward P/E 10Y median', fpe.tenYearMedian, `${fpe.tenYearMedian.toFixed(1)}x`, 'x')
  if (fpe.deltaVsMedianPct != null) {
    put('fwd_pe_delta', 'Forward P/E vs 10Y median', fpe.deltaVsMedianPct, `${fpe.deltaVsMedianPct > 0 ? '+' : ''}${fpe.deltaVsMedianPct.toFixed(1)}%`, 'pct')
  }

  const eve = c.valuation.evEbitda
  if (eve.current != null) put('ev_ebitda', 'EV/EBITDA', eve.current, `${eve.current.toFixed(1)}x`, 'x')
  if (eve.tenYearMedian != null) put('ev_ebitda_10y_med', 'EV/EBITDA 10Y median', eve.tenYearMedian, `${eve.tenYearMedian.toFixed(1)}x`, 'x')
  if (eve.deltaVsMedianPct != null) {
    put('ev_ebitda_delta', 'EV/EBITDA vs 10Y median', eve.deltaVsMedianPct, `${eve.deltaVsMedianPct > 0 ? '+' : ''}${eve.deltaVsMedianPct.toFixed(1)}%`, 'pct')
  }

  if (c.valuation.implied5y) {
    const i5 = c.valuation.implied5y
    put('implied_5y_base', 'Implied 5Y CAGR Base', i5.baseCagrPct, `${i5.baseCagrPct.toFixed(1)}%`, 'pct')
    put('implied_5y_bull', 'Implied 5Y CAGR Bull', i5.bullCagrPct, `${i5.bullCagrPct.toFixed(1)}%`, 'pct')
    put('implied_exit_low', 'Base Exit Multiple', i5.baseExitMultiple, `${i5.baseExitMultiple.toFixed(1)}x`, 'x')
    put('implied_exit_high', 'Bull Exit Multiple', i5.bullExitMultiple, `${i5.bullExitMultiple.toFixed(1)}x`, 'x')
  }

  put('scorecard.total', 'Total Scorecard (out of 100)', c.scorecard100.total, `${c.scorecard100.total} out of 100`, 'score')
  for (const cat of c.scorecard100.categories) {
    put(`scorecard.${cat.id}`, `${cat.label} (out of 20)`, cat.score, `${cat.score} out of 20`, 'score')
  }

  return facts
}

function recalculateCompany(
  raw: DuelCompanyData,
  sourceCorpus?: string | null,
  directives?: DuelAnalysisDirectives,
): DuelCompanyData {
  const c = structuredClone(raw)

  // 1. Return Attribution
  const attr = computeReturnAttribution({
    totalCagrPct: c.backtest.cagrPct,
    priceOnlyCagrPct: c.backtest.priceOnlyCagrPct,
    earningsCagr10yPct: c.backtest.earningsCagr10yPct,
  })
  c.backtest.dividendContributionPp = attr.dividendContributionPp
  c.backtest.earningsCagr10yPct = attr.earningsCagr10yPct
  c.backtest.multipleExpansionPp = attr.multipleExpansionPp

  // 2. Moat Average & Verdict
  if (c.moat.pillars.length) {
    const avg = round1(c.moat.pillars.reduce((s, p) => s + p.score, 0) / c.moat.pillars.length)
    c.moat.averageScore = avg
    c.moat.verdict = avg >= 7 ? 'Wide' : avg >= 5 ? 'Narrow' : 'None'
  }

  // 3. Value Spread & Net Debt
  c.capitalBalance.netDebtUsdM = Math.round(c.capitalBalance.totalDebtUsdM - c.capitalBalance.cashUsdM)
  if (c.capitalBalance.ebitdaTtmUsdM && c.capitalBalance.ebitdaTtmUsdM > 0) {
    c.capitalBalance.netDebtToEbitda = round1(c.capitalBalance.netDebtUsdM / c.capitalBalance.ebitdaTtmUsdM)
  }
  c.capitalBalance.valueSpreadPp =
    c.capitalBalance.roicPct != null ? round1(c.capitalBalance.roicPct - c.capitalBalance.waccPct) : null

  // 4. Valuation Bands vs 10Y Median
  c.valuation.forwardPe = computeValuationVsMedian({
    id: 'forward_pe',
    label: 'Forward P/E',
    current: c.valuation.forwardPe.current,
    series: c.valuation.forwardPe.series,
    minValid: 3,
    maxValid: 140,
  })
  c.valuation.evEbitda = computeValuationVsMedian({
    id: 'ev_ebitda',
    label: 'EV / EBITDA',
    current: c.valuation.evEbitda.current,
    series: c.valuation.evEbitda.series,
    minValid: 2,
    maxValid: 90,
  })

  // 5. Implied 5Y CAGR Span
  const anchorBand = c.valuation.forwardPe.current != null ? c.valuation.forwardPe : c.valuation.evEbitda
  const growthChoice =
    c.growthProfitability.consensusGrowth2yPct ??
    c.growthProfitability.epsCagr5yPct ??
    c.growthProfitability.revCagr5yPct ??
    c.growthProfitability.epsCagr10yPct ??
    c.growthProfitability.revCagr10yPct

  c.valuation.implied5y = computeDuelImplied5yCagr({
    currentMultiple: anchorBand.current,
    tenYearMedian: anchorBand.tenYearMedian,
    multipleBasisLabel: anchorBand.label,
    consensusGrowthCagrPct: growthChoice,
    growthSource:
      c.growthProfitability.consensusGrowth2yPct != null
        ? '2Y Consensus CAGR'
        : c.growthProfitability.epsCagr5yPct != null
          ? '5Y EPS CAGR'
          : '5Y Revenue CAGR',
    divYieldPct: c.capitalBalance.dividendYieldPct,
  })

  // 6. Strict Grounding Checks
  if (sourceCorpus !== undefined) {
    c.businessModel.filingInsight.groundingStatus = verifyDuelEvidenceQuote(
      c.businessModel.filingInsight.evidenceQuote,
      sourceCorpus,
    )
    c.moat.groundingStatus = verifyDuelEvidenceQuote(c.moat.evidenceQuote, sourceCorpus)
    if (c.growthProfitability.anomalyEvidenceQuote) {
      c.growthProfitability.anomalyGroundingStatus = verifyDuelEvidenceQuote(
        c.growthProfitability.anomalyEvidenceQuote,
        sourceCorpus,
      )
    }
    c.guardrail.groundingStatus = verifyDuelEvidenceQuote(c.guardrail.evidenceQuote, sourceCorpus)
  }

  // 7. 100-Point Scorecard
  c.scorecard100 = computeDuel100Scorecard(c, directives)
  return c
}

/**
 * Re-berechnet alle abgeleiteten Vergleichs-Werte, 100-Punkte-Scorecards, Grounding-Status
 * und das zentrale Fakten-Wörterbuch nach dem Laden oder manuellen Editieren.
 */
export function recalculateAndGroundDuel(
  raw: DuelComparisonData,
  corpusA?: string | null,
  corpusB?: string | null,
): DuelComparisonData {
  const directives = normalizeDuelDirectives(raw.directives)
  const companyA = recalculateCompany(raw.companyA, corpusA, directives)
  const companyB = recalculateCompany(raw.companyB, corpusB, directives)

  const delta = companyA.scorecard100.total - companyB.scorecard100.total
  const winnerTicker =
    delta > 0 ? companyA.ticker : delta < 0 ? companyB.ticker : 'TIE'

  const facts: Record<string, DuelFact> = {
    ...buildCompanyFacts('a', companyA, raw.years, directives),
    ...buildCompanyFacts('b', companyB, raw.years, directives),
  }

  facts['cmp.initial_investment'] = {
    id: 'cmp.initial_investment',
    label: 'Initial 10Y backtest investment',
    value: 10_000,
    text: '$10,000',
    unit: 'usd',
  }
  if (raw.spyEndUsd != null) {
    facts['cmp.spy_end'] = {
      id: 'cmp.spy_end',
      label: 'S&P 500 $10,000 ending value',
      value: raw.spyEndUsd,
      text: fmtUsdShort(raw.spyEndUsd),
      unit: 'usd',
    }
  }
  if (raw.spyCagrPct != null) {
    facts['cmp.spy_cagr'] = {
      id: 'cmp.spy_cagr',
      label: 'S&P 500 10Y CAGR',
      value: raw.spyCagrPct,
      text: `${raw.spyCagrPct.toFixed(1)}%`,
      unit: 'pct',
    }
  }
  const endGapUsd = Math.abs(companyA.backtest.endUsd - companyB.backtest.endUsd)
  facts['cmp.backtest_gap_usd'] = {
    id: 'cmp.backtest_gap_usd',
    label: '10Y $10,000 ending gap',
    value: endGapUsd,
    text: fmtUsdShort(endGapUsd),
    unit: 'usd',
  }
  facts['cmp.scorecard_delta'] = {
    id: 'cmp.scorecard_delta',
    label: '100-Point Scorecard Spread',
    value: Math.abs(delta),
    text: `${Math.abs(delta)} points`,
    unit: 'score',
  }

  const warnings: string[] = []
  for (const co of [companyA, companyB]) {
    if (co.businessModel.filingInsight.groundingStatus === 'unverified') {
      warnings.push(`${co.ticker}: Kap. 2 Filing Insight Zitat nicht wörtlich im Corpus gefunden — bitte prüfen.`)
    }
    if (co.moat.groundingStatus === 'unverified') {
      warnings.push(`${co.ticker}: Kap. 3 Moat Evidence Quote nicht wörtlich im Corpus gefunden — bitte prüfen.`)
    }
  }

  return {
    ...raw,
    companyA,
    companyB,
    scorecardDeltaAminusB: delta,
    winnerTicker,
    directives,
    warnings,
    facts,
  }
}

function formatTs(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

const DUEL_CHAPTER_BUMPER_MS = 1500

export function berechneDuelYoutubeChapters(
  chapters: DuelChapterPlan[],
  wiedergabeTempo?: 1 | 1.1 | 1.12,
): { timestamp: string; title: string }[] {
  const tempo = resolveDuelTempo(wiedergabeTempo)
  let cursorMs = 0
  return chapters.map((ch, idx) => {
    const ts = idx === 0 ? '00:00' : formatTs(cursorMs / 1000)
    const rawMs = ch.durationMs && ch.durationMs > 500
      ? ch.durationMs
      : Math.round(((ch.wordCount || ch.scriptText.split(/\s+/).filter(Boolean).length) / 2.53) * 1000)
    const durMs = Math.max(1000, Math.round(rawMs / tempo))
    cursorMs += DUEL_CHAPTER_BUMPER_MS + durMs
    return { timestamp: ts, title: ch.titel }
  })
}

export function aktualisiereDuelBeschreibung(plan: DuelVideoPlan): string {
  const chapters = plan.youtubeChapters.length
    ? plan.youtubeChapters
    : berechneDuelYoutubeChapters(plan.chapters, plan.wiedergabeTempo)
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB

  const chapterLines = chapters.map((c) => `${c.timestamp} ${c.title}`).join('\n')
  return [
    `${a.companyName} (${a.ticker}) vs. ${b.companyName} (${b.ticker}) — Head-to-Head Stock Duel.`,
    ``,
    `100-Point Scorecard: ${a.ticker} ${a.scorecard100.total}/100 vs. ${b.ticker} ${b.scorecard100.total}/100`,
    `10Y $10,000 Outcome: ${a.ticker} ${fmtUsdShort(a.backtest.endUsd)} (${a.backtest.cagrPct.toFixed(1)}% CAGR) vs. ${b.ticker} ${fmtUsdShort(b.backtest.endUsd)} (${b.backtest.cagrPct.toFixed(1)}% CAGR)`,
    ``,
    `Chapters:`,
    chapterLines,
    ``,
    `Sources: SEC 10-K / 10-Q filings, Earnings Call transcripts, and historical market data.`,
    `Disclaimer: Independent research for educational purposes only — not financial advice.`,
  ].join('\n')
}

export function baueLeerenDuelPlan(opts: {
  projectId: string
  comparison: DuelComparisonData
  customAngle?: string
  openLoopQuestion?: string
  kanalName?: string
  kanalLogoUrl?: string | null
  backgroundMusicSrc?: string | null
}): DuelVideoPlan {
  const cmp = opts.comparison
  const now = new Date().toISOString()
  const { colorA, colorB } = resolveDuelBrandColors({
    tickerA: cmp.companyA.ticker,
    tickerB: cmp.companyB.ticker,
    companyNameA: cmp.companyA.companyName,
    companyNameB: cmp.companyB.companyName,
    sectorA: cmp.companyA.sector,
    sectorB: cmp.companyB.sector,
    suggestedA: cmp.companyA.brandColor,
    suggestedB: cmp.companyB.brandColor,
  })
  const chapters: DuelChapterPlan[] = DUEL_KAPITEL_SPECS.map((spec) => ({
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

  const plan: DuelVideoPlan = {
    schemaVersion: 1,
    mode: 'stock_duel',
    projectId: opts.projectId,
    tickerA: cmp.companyA.ticker,
    tickerB: cmp.companyB.ticker,
    companyAName: cmp.companyA.companyName,
    companyBName: cmp.companyB.companyName,
    colorA: colorA || DUEL_COLOR_A,
    colorB: colorB || DUEL_COLOR_B,
    kanalName: opts.kanalName ?? 'DailyMoat',
    kanalLogoUrl: opts.kanalLogoUrl ?? 'youtube-longform/dailymoat.jpg',
    generatedAt: now,
    updatedAt: now,
    backgroundMusicSrc: null,
    openLoopQuestion: opts.openLoopQuestion,
    customAngle: opts.customAngle ?? cmp.directives?.userNotes,
    approvedChapters: [],
    activeChapterId: 'ch01_reality_check',
    musicEnabled: false,
    musicVolume: 0,
    wiedergabeTempo: DUEL_STANDARD_TEMPO,
    comparison: cmp,
    chapters,
    youtubeChapters: berechneDuelYoutubeChapters(chapters, DUEL_STANDARD_TEMPO),
    youtubeMeta: {
      title: `${cmp.companyA.companyName} (${cmp.companyA.ticker}) vs ${cmp.companyB.companyName} (${cmp.companyB.ticker}): Which Stock Wins Today?`,
      titleOptions: [
        `${cmp.companyA.companyName} (${cmp.companyA.ticker}) vs ${cmp.companyB.companyName} (${cmp.companyB.ticker}): Which Stock Wins Today?`,
        `${cmp.companyA.ticker} vs ${cmp.companyB.ticker}: 10-Year Returns, Moat & 5-Year Valuation`,
        `${cmp.companyA.ticker} vs ${cmp.companyB.ticker}: 100-Point Scorecard Showdown`,
      ],
      description: '',
      pinnedComment: `${cmp.companyA.ticker} vs. ${cmp.companyB.ticker} — which business fits your portfolio over the next 5 years?`,
      tags: sanitiereYoutubeTags([
        `${cmp.companyA.ticker} vs ${cmp.companyB.ticker}`,
        `${bereinigeFirmenname(cmp.companyA.companyName) || cmp.companyA.ticker} vs ${bereinigeFirmenname(cmp.companyB.companyName) || cmp.companyB.ticker}`,
        'stock duel',
        'fundamental investing',
      ]),
      privacy: 'private',
    },
  }
  plan.youtubeMeta.description = aktualisiereDuelBeschreibung(plan)
  return plan
}

export { DUEL_KAPITEL_IDS }
