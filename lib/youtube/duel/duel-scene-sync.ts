/**
 * Einheitliche, Satzstart-synchronisierte Szenen- & Highlight-Planung für alle Stock-Duel-Kapitel
 * (Kapitel 1, 3, 4, 5, 6, 7 — Kapitel 2 liegt in `duel-ch02-sync.ts`).
 * Kein `server-only`, kein `node:*`, nur relative Imports — sicher für Browser, Remotion & Node-Tests.
 */
import {
  adjustWordTimingsForCuts,
  detectAudioStutterCutsMs,
  splitSentencesWithFrames,
  type TimedDuelBeat,
  type TimedScriptSentence,
} from '../../../remotion/duel/duel-timeline'
import { buildProseCompanyNames, isCompanyLeadInSentence } from './duel-ch02-sync'
import {
  DUEL_FPS,
  resolveDuelTempo,
  type DuelCompanyData,
  type DuelComparisonData,
  type DuelMoatPillar,
  type DuelScoreCategoryId,
  type DuelVideoPlan,
} from './duel-types'

function earliestFrame(candidates: (number | null | undefined)[]): number | null {
  let best: number | null = null
  for (const c of candidates) {
    if (c == null || !Number.isFinite(c)) continue
    if (best == null || c < best) best = c
  }
  return best
}

function sentenceAtFrame<T extends TimedScriptSentence>(sentences: T[], frame: number): T | null {
  for (let i = sentences.length - 1; i >= 0; i--) {
    if (frame >= sentences[i]!.startFrame) return sentences[i]!
  }
  return sentences[0] ?? null
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function mentionsCompany(text: string, names: string[]): boolean {
  if (!names.length) return false
  const pat = names.map(escapeRe).join('|')
  return new RegExp(`\\b(?:${pat})\\b`, 'i').test(text)
}

// ---------------------------------------------------------------------------
// Kapitel 1: 10-Year Reality Check
// ---------------------------------------------------------------------------

export type Ch01ClashMetric = {
  id: string
  label: string
  textA: string
  textB: string
  numA: number
  numB: number
  higherIsBetter: boolean
}

export type Ch01SyncPlan = {
  clashEndFrame: number
  raceStartFrame: number
  raceEndFrame: number
  attrStart: number
  ddStart: number
  openLoopStart: number
  clashMetrics: Ch01ClashMetric[]
}

const CH01_BACKTEST_RE =
  /\b(?:10\s*years?|ten\s*years?|10,000|ten\s+thousand|compounded|backtest|turned\s+\$?10)\b/i

function fmtClashNum(v: number, unit: '%' | 'x'): string {
  const digits = unit === 'x' ? 1 : 1
  return `${v.toFixed(digits)}${unit}`
}

export function selectCh01ClashMetrics(
  cmp: DuelComparisonData,
  hookText: string,
): Ch01ClashMetric[] {
  const a = cmp.companyA
  const b = cmp.companyB
  const excludeGm = Boolean(cmp.directives?.excludeGrossMargin)

  type Candidate = {
    id: string
    label: string
    numA: number | null | undefined
    numB: number | null | undefined
    unit: '%' | 'x'
    higherIsBetter: boolean
    triggerRe?: RegExp
  }

  const allCandidates: Candidate[] = [
    {
      id: 'capex',
      label: 'CAPEX / REVENUE',
      numA: a.growthProfitability.capexPctOfRev,
      numB: b.growthProfitability.capexPctOfRev,
      unit: '%',
      higherIsBetter: false,
      triggerRe: /\b(?:capex|capital\s+expenditure|factory|fabless|fab|foundry)\b/i,
    },
    {
      id: 'forward_pe',
      label: 'FORWARD P/E',
      numA: a.valuation.forwardPe.current,
      numB: b.valuation.forwardPe.current,
      unit: 'x',
      higherIsBetter: false,
      triggerRe: /\b(?:forward|p\/e|multiple|earnings|valuation|cheap|expensive|trading\s+at)\b/i,
    },
    ...(!excludeGm
      ? [
          {
            id: 'gross_margin',
            label: 'GROSS MARGIN',
            numA: a.growthProfitability.grossMarginPct,
            numB: b.growthProfitability.grossMarginPct,
            unit: '%' as const,
            higherIsBetter: true,
            triggerRe: /\b(?:gross\s+margin|pricing\s+power)\b/i,
          },
        ]
      : []),
    {
      id: 'op_margin',
      label: 'OPERATING MARGIN',
      numA: a.growthProfitability.operatingMarginPct,
      numB: b.growthProfitability.operatingMarginPct,
      unit: '%',
      higherIsBetter: true,
      triggerRe: /\b(?:operating\s+margin|ebit|margin|profitability)\b/i,
    },
    {
      id: 'fcf_margin',
      label: 'FCF MARGIN',
      numA: a.growthProfitability.fcfMarginPct,
      numB: b.growthProfitability.fcfMarginPct,
      unit: '%',
      higherIsBetter: true,
      triggerRe: /\b(?:free\s+cash\s+flow|fcf|cash\s+flow)\b/i,
    },
    {
      id: 'roic',
      label: 'ROIC',
      numA: a.capitalBalance.roicPct,
      numB: b.capitalBalance.roicPct,
      unit: '%',
      higherIsBetter: true,
      triggerRe: /\b(?:roic|return\s+on\s+invested|capital\s+efficiency)\b/i,
    },
    {
      id: 'rev_cagr',
      label: '5Y REVENUE CAGR',
      numA: a.growthProfitability.revCagr5yPct,
      numB: b.growthProfitability.revCagr5yPct,
      unit: '%',
      higherIsBetter: true,
      triggerRe: /\b(?:revenue\s+growth|top[- ]line|growing|sales\s+growth)\b/i,
    },
    {
      id: 'net_debt',
      label: 'NET DEBT / EBITDA',
      numA: a.capitalBalance.netDebtToEbitda,
      numB: b.capitalBalance.netDebtToEbitda,
      unit: 'x',
      higherIsBetter: false,
      triggerRe: /\b(?:debt|leverage|balance\s+sheet)\b/i,
    },
    {
      id: 'cagr_10y',
      label: '10Y ANNUAL RETURN',
      numA: a.backtest.cagrPct,
      numB: b.backtest.cagrPct,
      unit: '%',
      higherIsBetter: true,
    },
    {
      id: 'max_dd',
      label: 'MAX 10Y DRAWDOWN',
      numA: a.backtest.maxDrawdown?.pct,
      numB: b.backtest.maxDrawdown?.pct,
      unit: '%',
      higherIsBetter: true,
      triggerRe: /\b(?:drawdown|downturn|wipeout|cycle|cyclical|volatility)\b/i,
    },
  ]

  const valid = allCandidates.filter(
    (c): c is Candidate & { numA: number; numB: number } =>
      c.numA != null && Number.isFinite(c.numA) && c.numB != null && Number.isFinite(c.numB),
  )

  const matched = valid
    .map((c) => {
      const m = c.triggerRe ? c.triggerRe.exec(hookText) : null
      return m ? { c, idx: m.index } : null
    })
    .filter((x): x is { c: Candidate & { numA: number; numB: number }; idx: number } => x != null)
    .sort((x, y) => x.idx - y.idx)
    .map((x) => x.c)

  const defaultOrder = ['forward_pe', 'capex', 'op_margin', 'roic', 'cagr_10y', 'max_dd']
  const picked: (Candidate & { numA: number; numB: number })[] = []
  const seen = new Set<string>()
  const push = (c: Candidate & { numA: number; numB: number }) => {
    if (seen.has(c.id) || picked.length >= 3) return
    seen.add(c.id)
    picked.push(c)
  }

  for (const c of matched) push(c)
  for (const id of defaultOrder) {
    const found = valid.find((c) => c.id === id)
    if (found) push(found)
  }
  for (const c of valid) push(c)

  return picked.map((c) => ({
    id: c.id,
    label: c.label,
    textA: fmtClashNum(c.numA, c.unit),
    textB: fmtClashNum(c.numB, c.unit),
    numA: c.numA,
    numB: c.numB,
    higherIsBetter: c.higherIsBetter,
  }))
}

export function computeCh01SyncPlan(opts: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
  raceEndFrame?: number
}): Ch01SyncPlan {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)
  const ch01 = plan.chapters.find((c) => c.id === 'ch01_reality_check')
  const sentences = ch01 ? splitSentencesWithFrames(ch01, durationInFrames, tempo) : []

  const sent0 = sentences[0]
  const sent0MentionsBacktest = sent0 ? CH01_BACKTEST_RE.test(sent0.text) : false
  const backtestSent = sentences.find((s, idx) => idx >= 1 && CH01_BACKTEST_RE.test(s.text))

  let clashEndFrame = 0
  if (sentences.length >= 2 && sent0 && !sent0MentionsBacktest) {
    const rawClashEnd = backtestSent?.startFrame ?? sentences[1]!.startFrame
    clashEndFrame = Math.max(
      Math.round(3.5 * DUEL_FPS),
      Math.min(Math.round(durationInFrames * 0.48), rawClashEnd),
    )
  }
  const raceStartFrame = clashEndFrame

  const attrBeat = beats.find(
    (x) =>
      x.visualType === 'return_attribution' &&
      !String(x.focusTarget ?? '').includes('open_loop'),
  )
  const ddBeat = beats.find(
    (x) =>
      (x.focusTarget ?? '').includes('drawdown') ||
      /drawdown|peak|trough|drop|slide|fall|wipeout|plunge|crash/i.test(x.anchorPhrase),
  )
  const openLoopBeat = beats.find((x) => (x.focusTarget ?? '').includes('open_loop'))

  const attrSent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.15) &&
      /\b(?:attribution|earnings\s+growth|multiple\s+expansion|multiple\s+compression|decompos|return\s+driver|split\s+between\s+earnings)\b/i.test(
        s.text,
      ),
  )
  const ddSent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.22) &&
      /\b(?:drawdown|peak[-\s]to[-\s]trough|sell[-\s]?off|worst\s+drop|trough|pullback|volatility|stomach|wipeout|plunge|crash)\b/i.test(
        s.text,
      ),
  )
  const openLoopSent = [...sentences]
    .reverse()
    .find((s) => s.startFrame >= Math.round(durationInFrames * 0.65) && s.text.trim().endsWith('?'))

  const attrStart =
    earliestFrame([attrBeat?.localFrom, attrSent?.startFrame]) ??
    Math.max(raceStartFrame + Math.round(5 * DUEL_FPS), Math.round(durationInFrames * 0.44))
  const openLoopStart =
    earliestFrame([openLoopBeat?.localFrom, openLoopSent?.startFrame]) ??
    Math.max(attrStart + 60, durationInFrames - 150)

  let ddStart: number
  if (ddSent && attrSent && ddSent.index === attrSent.index && ch01?.wordTimings?.length) {
    const startIdx = Math.max(0, ddSent.wordIdx ?? 0)
    let wordFrame: number | null = null
    for (let i = startIdx; i < ch01.wordTimings.length; i++) {
      const w = ch01.wordTimings[i]!
      const low = w.text.toLowerCase().trim()
      const norm = low.replace(/[^a-z0-9]/g, '')
      const isTrigger =
        /^(?:drawdown|peak|trough|wipeout|selloff|plunge|crash)$/.test(norm) ||
        low.includes('peak-to-trough')
      if (!isTrigger) continue
      const f = Math.round(((w.startMs / tempo) / 1000) * DUEL_FPS)
      if (f >= ddSent.startFrame + 30 && f < openLoopStart - 15) {
        wordFrame = f
        break
      }
    }
    ddStart =
      wordFrame ?? Math.min(Math.max(attrStart + 30, openLoopStart - 45), ddSent.startFrame + Math.round(6 * DUEL_FPS))
  } else {
    ddStart =
      earliestFrame([ddBeat?.localFrom, ddSent?.startFrame]) ?? Math.round(durationInFrames * 0.65)
  }

  let raceEndFrame: number
  if (opts.raceEndFrame != null) {
    raceEndFrame = opts.raceEndFrame
  } else if (clashEndFrame > 0) {
    const targetEnd = Math.min(
      Math.max(raceStartFrame + Math.round(5 * DUEL_FPS), ddStart - 10),
      Math.min(openLoopStart - 20, raceStartFrame + Math.round(9.5 * DUEL_FPS)),
    )
    raceEndFrame = Math.max(
      raceStartFrame + 90,
      Math.min(Math.max(raceStartFrame + 90, durationInFrames - 30), targetEnd),
    )
  } else {
    raceEndFrame = Math.min(
      Math.round(11 * DUEL_FPS),
      Math.max(Math.round(7 * DUEL_FPS), Math.round(durationInFrames * 0.28)),
    )
  }

  const clashMetrics = selectCh01ClashMetrics(
    plan.comparison,
    `${sent0?.text ?? ''} ${plan.openLoopQuestion ?? ''}`,
  )

  return {
    clashEndFrame,
    raceStartFrame,
    raceEndFrame,
    attrStart,
    ddStart,
    openLoopStart,
    clashMetrics,
  }
}

// ---------------------------------------------------------------------------
// Kapitel 3: Moat & Competitive Edge
// ---------------------------------------------------------------------------

export type Ch03PillarId = DuelMoatPillar['id']

export type Ch03SyncPlan = {
  sentences: (TimedScriptSentence & { tag: Ch03PillarId | 'overlap' | 'quotes' | null })[]
  pillarRevealFrames: Record<Ch03PillarId, number>
  rounds: { id: Ch03PillarId; startFrame: number }[]
  finalRevealFrame: number
  evidenceRevealFrame: number
  isPillarRevealedAt: (id: Ch03PillarId, frame: number) => boolean
  isFinalRevealedAt: (frame: number) => boolean
  activeRoundLabelAt: (frame: number) => string
  activePillarAt: (frame: number, beatFocus: string) => Ch03PillarId | null
  activeCompanyAt: (frame: number, beatFocus: string) => 'a' | 'b' | 'both'
}

const BULLET_STOPWORDS = new Set([
  'with',
  'from',
  'over',
  'more',
  'than',
  'that',
  'this',
  'their',
  'both',
  'very',
  'into',
  'also',
  'years',
  'year',
  'through',
  'across',
  'while',
  'though',
  'although',
  'against',
  'every',
  'about',
  'roughly',
  'nearly',
  'around',
  'under',
  'growth',
  'scale',
  'high',
  'strong',
  'global',
  'percent',
  'million',
  'billion',
  'total',
])

function extractNumericTokens(text: string): string[] {
  return text.toLowerCase().match(/\d+(?:\.\d+)?/g) ?? []
}

function extractContentWords(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z]{4,}/g) ?? []
  return [...new Set(words.filter((w) => !BULLET_STOPWORDS.has(w)))]
}

/**
 * Prüft, ob ein Stichpunkt bereits identisch in der EVIDENCE-Box belegt wird
 * (z. B. "acceptance locations +70%" vs. Quote "...expanded acceptance locations by over 70%").
 */
export function sharesEvidenceFact(bullet: string, evidenceQuote: string): boolean {
  if (!bullet.trim() || !evidenceQuote.trim()) return false
  const quoteWords = new Set(extractContentWords(evidenceQuote))
  const bulletWords = extractContentWords(bullet)
  const wordOverlap = bulletWords.filter((w) => quoteWords.has(w)).length

  const quoteNums = new Set(extractNumericTokens(evidenceQuote))
  const bulletNums = extractNumericTokens(bullet)
  const numOverlap = bulletNums.some((n) => quoteNums.has(n))

  if (numOverlap && wordOverlap >= 1) return true
  if (bulletWords.length >= 2 && wordOverlap / bulletWords.length >= 0.5) return true
  return false
}

const DANGLING_BULLET_TAIL_RE =
  /^(?:two-sided|global|high|strong|deep|core|annual|with|and|or|of|for|across|in|to|by|the|a|an|its|their)$/i

function compactBulletText(raw: string): string {
  let t = raw
    .replace(/^\s*(?:[•*·]+\s*|-\s+|\d+[.)]\s+)/, '')
    .replace(/^[“”"'`]+|[“”"'`.,;:]+$/g, '')
    .replace(
      /^(?:both\s+firms?|management|the\s+company|company|it|this)\s+(?:demonstrates?|continues?\s+to|remains?|provides?|creates?|delivers?|captures?)\s+/i,
      '',
    )
    .replace(/\b(\d+(?:\.\d+)?)\s*billion\b/gi, '$1B')
    .replace(/\b(\d+(?:\.\d+)?)\s*million\b/gi, '$1M')
    .replace(/(?<!\d)(\d{1,2}(?:\.\d+)?)\s+(?:embedded|network)\s+tokens\b/gi, '$1B+ network tokens')
    .replace(/\s+/g, ' ')
    .trim()
  if (t.length < 4 || /^%/.test(t)) return ''
  t = `${t[0]!.toUpperCase()}${t.slice(1)}`
  if (t.length <= 56) return t

  const words = t.split(' ')
  const picked: string[] = []
  let curLen = 0
  let nextIdx = 0
  for (; nextIdx < words.length; nextIdx++) {
    const w = words[nextIdx]!
    const addLen = picked.length ? w.length + 1 : w.length
    if (picked.length > 0 && curLen + addLen > 56) break
    picked.push(w)
    curLen += addLen
  }

  // Wenn das letzte Wort ein hängendes Adjektiv/Bindewort ist (z. B. "two-sided"),
  // folgendes Substantiv bis 64 Zeichen ergänzen oder sonst das hängende Wort entfernen.
  while (picked.length > 1 && DANGLING_BULLET_TAIL_RE.test(picked[picked.length - 1]!.replace(/[,;:\-]+$/, ''))) {
    const nextW = words[nextIdx]
    if (nextW && curLen + 1 + nextW.length <= 64) {
      picked.push(nextW)
      curLen += 1 + nextW.length
      nextIdx += 1
    } else {
      picked.pop()
      break
    }
  }

  const clean = picked.join(' ').replace(/[,;:\-]+$/, '').trim().slice(0, 64)
  return clean.length >= 4 && !/^%/.test(clean) ? clean : ''
}

function shortSegLabel(name: string): string {
  if (/^service$/i.test(name.trim())) return 'Service Revenue'
  if (/value[-\s]?added\s+services/i.test(name)) return 'VAS'
  if (/international\s+transaction/i.test(name)) return 'Cross-Border'
  if (/payment\s+network/i.test(name)) return 'Payment Net'
  if (/intelligent\s+cloud/i.test(name)) return 'Cloud'
  if (/productivity/i.test(name)) return 'Productivity'
  if (/personal\s+computing/i.test(name)) return 'Personal PC'
  if (/google\s+services/i.test(name)) return 'Services'
  if (/google\s+cloud/i.test(name)) return 'Cloud'
  const clean = name.replace(/\s*\([^)]*\)/g, '').trim()
  if (clean.length <= 16) return clean
  const sp = clean.slice(0, 17).lastIndexOf(' ')
  return sp >= 6 ? clean.slice(0, sp) : clean.slice(0, 16)
}

function fmtShortCap(marketCapUsdM: number | null | undefined): string {
  if (marketCapUsdM == null || !Number.isFinite(marketCapUsdM) || marketCapUsdM <= 0) return ''
  if (marketCapUsdM >= 1_000_000) return `$${(marketCapUsdM / 1_000_000).toFixed(1)}T`
  if (marketCapUsdM >= 1_000) return `$${Math.round(marketCapUsdM / 1_000)}B`
  return `$${Math.round(marketCapUsdM)}M`
}

function buildPillarKpiPool(
  company: DuelCompanyData,
  pillarId: Ch03PillarId,
  excludeGrossMargin: boolean,
): string[] {
  const gp = company.growthProfitability
  const cb = company.capitalBalance
  const segs = company.businessModel.segments
  const topSeg = segs[0]
  const vasSeg =
    segs.find((s) => /value[-\s]?added|services|cloud|software/i.test(s.name)) ?? segs[1] ?? topSeg
  const out: string[] = []

  if (pillarId === 'pricing_power') {
    if (!excludeGrossMargin && gp.grossMarginPct != null && gp.grossMarginPct >= 55) {
      out.push(`${gp.grossMarginPct.toFixed(1)}% Gross Margin`)
    }
    if (gp.operatingMarginPct != null) out.push(`${gp.operatingMarginPct.toFixed(1)}% Operating Margin`)
    if (vasSeg) {
      const lbl = shortSegLabel(vasSeg.name)
      if (lbl === 'VAS') {
        out.push(`${vasSeg.sharePct.toFixed(1)}% VAS Revenue Mix`)
      } else if (vasSeg.growthPct != null && Math.abs(vasSeg.growthPct) >= 5) {
        out.push(`${vasSeg.growthPct > 0 ? '+' : ''}${vasSeg.growthPct.toFixed(0)}% ${lbl} Growth`)
      } else {
        out.push(`${vasSeg.sharePct.toFixed(1)}% ${lbl} Mix`)
      }
    }
    if (gp.fcfMarginPct != null) out.push(`${gp.fcfMarginPct.toFixed(1)}% FCF Margin`)
    if (gp.netMarginPct != null) out.push(`${gp.netMarginPct.toFixed(1)}% Net Margin`)
  } else if (pillarId === 'barriers_to_replication') {
    if (cb.roicPct != null) {
      out.push(
        cb.valueSpreadPp != null && cb.roicPct >= 15
          ? `${cb.roicPct.toFixed(1)}% ROIC (+${cb.valueSpreadPp.toFixed(0)}pp)`
          : `${cb.roicPct.toFixed(1)}% ROIC`,
      )
    }
    const cap = fmtShortCap(company.marketCapUsdM)
    if (gp.capexPctOfRev != null && gp.capexPctOfRev >= 10) {
      out.push(`${gp.capexPctOfRev.toFixed(1)}% CapEx / Revenue`)
    } else if (cap) {
      out.push(`${cap} Global Scale`)
    }
    out.push('Multi-Decade Rail Network')
  } else if (pillarId === 'switching_costs') {
    if (company.businessModel.revenueModelTag) {
      out.push(`${company.businessModel.revenueModelTag} Revenue Model`)
    }
    if (gp.fcfConversionPct != null) out.push(`${gp.fcfConversionPct.toFixed(0)}% FCF Conversion`)
    if (topSeg) out.push(`${topSeg.sharePct.toFixed(1)}% ${shortSegLabel(topSeg.name)} Core`)
  } else {
    if (topSeg) out.push(`${topSeg.sharePct.toFixed(1)}% ${shortSegLabel(topSeg.name)} Mix`)
    if (gp.fcfMarginPct != null) out.push(`${gp.fcfMarginPct.toFixed(1)}% FCF Margin`)
    if (cb.roicPct != null) out.push(`${cb.roicPct.toFixed(1)}% Capital Return`)
    out.push('Global Scale & Network Reach')
  }

  return out.map(compactBulletText).filter(Boolean)
}

/**
 * Erzeugt maximal 2 kurze, knackige Daten-Bullets (<= 40 Zeichen, kein Fließtext, kein "...")
 * pro Moat-Kriterium und verhindert Dopplungen zur EVIDENCE-Box.
 */
export function buildCompactMoatPillarBullets(opts: {
  company: DuelCompanyData
  pillar: DuelMoatPillar
  evidenceQuote: string
  excludeGrossMargin?: boolean
}): string[] {
  const { company, pillar, evidenceQuote, excludeGrossMargin = false } = opts
  const note = pillar.note?.trim() ?? ''
  const isStructured = /[|•\n]/.test(note)

  const rawParts = isStructured
    ? note.split(/[|•\n]+/)
    : note.split(/[;—–]|,\s+(?:while|though|although|yet|but|and|plus|with|despite)\b/i)

  const cleanNotes = rawParts
    .map((p) => compactBulletText(p))
    .filter(
      (b) =>
        Boolean(b) &&
        !sharesEvidenceFact(b, evidenceQuote) &&
        !(excludeGrossMargin && /\bgross\s+margin\b/i.test(b)),
    )

  const kpiPool = buildPillarKpiPool(company, pillar.id, excludeGrossMargin).filter(
    (b) =>
      !sharesEvidenceFact(b, evidenceQuote) &&
      !(excludeGrossMargin && /\bgross\s+margin\b/i.test(b)),
  )

  const chosen: string[] = []
  const pushUnique = (cand: string | undefined) => {
    if (!cand || chosen.length >= 2) return
    if (chosen.some((existing) => sharesEvidenceFact(cand, existing) || existing.toLowerCase() === cand.toLowerCase())) {
      return
    }
    chosen.push(cand)
  }

  if (isStructured && cleanNotes.length >= 2) {
    pushUnique(cleanNotes[0])
    pushUnique(cleanNotes[1])
  } else {
    // 1. Harte Kennzahl aus KPI-Pool (falls vorhanden), ergänzt um strukturellen Bullet
    pushUnique(kpiPool[0])
    pushUnique(cleanNotes[0])
    pushUnique(kpiPool[1])
    pushUnique(cleanNotes[1])
    pushUnique(kpiPool[2])
  }

  if (!chosen.length && kpiPool[0]) chosen.push(kpiPool[0])
  return chosen.slice(0, 2)
}

function classifyCh03Sentence(text: string): Ch03PillarId | 'overlap' | 'quotes' | null {
  if (/\b(?:pricing\s+power|raise\s+prices|take\s+rate|monetiz|fees?)\b/i.test(text)) {
    return 'pricing_power'
  }
  if (/\b(?:barriers?\s+to\s+replication|replicat|infrastructure|scale\s+wall|entry\s+barrier)\b/i.test(text)) {
    return 'barriers_to_replication'
  }
  if (/\b(?:switching\s+costs?|lock[-\s]?in|embedd|migrati)\b/i.test(text)) {
    return 'switching_costs'
  }
  if (/\b(?:market\s+control|network\s+effects?|duopoly|two[-\s]sided|ecosystem)\b/i.test(text)) {
    return 'market_control'
  }
  if (/\b(?:overlap|collide|separate\s+lanes|differenti)\b/i.test(text)) {
    return 'overlap'
  }
  if (/\b(?:filing|earnings\s+call|10-k|quote|management)\b/i.test(text)) {
    return 'quotes'
  }
  return null
}

function pillarFromFocusTarget(beatFocus: string): Ch03PillarId | null {
  const f = beatFocus.toLowerCase()
  if (f.includes('pricing')) return 'pricing_power'
  if (f.includes('barrier')) return 'barriers_to_replication'
  if (f.includes('switching')) return 'switching_costs'
  if (f.includes('market_control') || f.includes('network')) return 'market_control'
  return null
}

const CH03_EXPLICIT_PILLAR_RE: Record<Ch03PillarId, RegExp> = {
  pricing_power: /\bpricing\s+power\b/i,
  barriers_to_replication: /\bbarriers?\s+to\s+replication\b/i,
  switching_costs: /\bswitching\s+costs?\b/i,
  market_control: /\b(?:market\s+control|network\s+effects?)\b/i,
}

export function computeCh03SyncPlan(opts: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
}): Ch03SyncPlan {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)
  const ch03 = plan.chapters.find((c) => c.id === 'ch03_moat_edge')
  const rawSentences = ch03 ? splitSentencesWithFrames(ch03, durationInFrames, tempo) : []
  const sentences = rawSentences.map((s) => ({
    ...s,
    tag: classifyCh03Sentence(s.text),
  }))

  // 4-Runden-Spannungsbogen: alle Kriterien bleiben bis zu ihrem jeweiligen Einleitungssatz verborgen,
  // und der Gesamt-Score wird erst ganz am Ende bei finalRevealFrame aufgelöst.
  const r1Beat = beats.find((b) => (b.focusTarget ?? '').toLowerCase().includes('pricing'))
  const r1Sent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.05) &&
      s.startFrame <= Math.round(durationInFrames * 0.42) &&
      /\b(?:pricing\s+power|round\s+(?:one|1)|first\s+pillar)\b/i.test(s.text),
  )
  const r1 = Math.max(
    Math.round(durationInFrames * 0.05),
    Math.min(
      Math.round(durationInFrames * 0.42),
      earliestFrame([r1Beat?.localFrom, r1Sent?.startFrame]) ?? Math.round(durationInFrames * 0.16),
    ),
  )

  const r2Min = r1 + 30
  const r2Max = Math.max(r2Min, Math.round(durationInFrames * 0.65))
  const r2Beat = beats.find(
    (b) => b.localFrom >= r2Min && (b.focusTarget ?? '').toLowerCase().includes('barrier'),
  )
  const r2Sent = sentences.find(
    (s) =>
      s.startFrame >= r2Min &&
      s.startFrame <= r2Max &&
      /\b(?:barriers?\s+to\s+replication|round\s+(?:two|2)|second\s+pillar|replicat)\b/i.test(s.text),
  )
  const r2 = Math.max(
    r2Min,
    Math.min(
      r2Max,
      earliestFrame([r2Beat?.localFrom, r2Sent?.startFrame]) ??
        Math.round(r1 + (durationInFrames - r1) * 0.24),
    ),
  )

  // Erkenne vorgezogenes Switching Costs VOR Barriers to Replication (z. B. MU vs. NVDA:
  // "Start with pricing power and switching costs" -> CUDA/JEDEC -> "Yet on barriers to replication")
  const switchingMentionedInR1 = sentences.some(
    (s) =>
      s.startFrame >= r1 &&
      s.startFrame < r2 - 15 &&
      /\b(?:switching\s+costs?|lock[-\s]?in|cuda|software\s+stack|jedec)\b/i.test(s.text),
  )
  const switchingAfterR2Sent = sentences.find(
    (s) =>
      s.startFrame >= r2 + 30 &&
      s.startFrame <= Math.round(durationInFrames * 0.85) &&
      /\b(?:switching\s+costs?|round\s+(?:three|3)|third\s+pillar|lock[-\s]?in)\b/i.test(s.text),
  )
  let r3: number
  const switchingBeforeBarriers = switchingMentionedInR1 && !switchingAfterR2Sent && r2 - r1 >= 150
  if (switchingBeforeBarriers) {
    const swBeatEarly = beats.find(
      (b) =>
        b.localFrom >= r1 + 30 &&
        b.localFrom <= r2 - 45 &&
        (b.focusTarget ?? '').toLowerCase().includes('switching'),
    )
    const swSentEarly = sentences.find(
      (s) =>
        s.startFrame >= r1 + 45 &&
        s.startFrame <= r2 - 45 &&
        /\b(?:switching\s+costs?|lock[-\s]?in|cuda|software\s+stack|jedec)\b/i.test(s.text),
    )
    r3 = Math.max(
      r1 + 45,
      Math.min(
        r2 - 45,
        earliestFrame([swBeatEarly?.localFrom, swSentEarly?.startFrame]) ??
          Math.round(r1 + (r2 - r1) * 0.48),
      ),
    )
  } else {
    const r3Min = r2 + 30
    const r3Max = Math.max(r3Min, Math.round(durationInFrames * 0.80))
    const r3Beat = beats.find(
      (b) => b.localFrom >= r3Min && (b.focusTarget ?? '').toLowerCase().includes('switching'),
    )
    const r3Sent = sentences.find(
      (s) =>
        s.startFrame >= r3Min &&
        s.startFrame <= r3Max &&
        /\b(?:switching\s+costs?|round\s+(?:three|3)|third\s+pillar|lock[-\s]?in)\b/i.test(s.text),
    )
    r3 = Math.max(
      r3Min,
      Math.min(
        r3Max,
        earliestFrame([r3Beat?.localFrom, r3Sent?.startFrame]) ??
          Math.round(r2 + (durationInFrames - r2) * 0.34),
      ),
    )
  }

  const r4Min = Math.max(r2, r3) + 30
  const r4Max = Math.max(r4Min, durationInFrames - 120)
  const r4Beat = beats.find(
    (b) =>
      b.localFrom >= r4Min &&
      ((b.focusTarget ?? '').toLowerCase().includes('market_control') ||
        (b.focusTarget ?? '').toLowerCase().includes('network')),
  )
  const r4Sent = sentences.find(
    (s) =>
      s.startFrame >= r4Min &&
      s.startFrame <= r4Max &&
      /\b(?:market\s+control|network\s+effects?|round\s+(?:four|4)|fourth\s+pillar|final\s+pillar)\b/i.test(
        s.text,
      ),
  )
  const r4 = Math.max(
    r4Min,
    Math.min(
      r4Max,
      earliestFrame([r4Beat?.localFrom, r4Sent?.startFrame]) ??
        Math.round(Math.max(r2, r3) + (durationInFrames - Math.max(r2, r3)) * 0.45),
    ),
  )

  const finalMin = r4 + 45
  const finalMax = Math.max(finalMin, durationInFrames - 60)
  const finalBeat = beats.find(
    (b) =>
      b.localFrom > r4 &&
      /final|verdict|tally|total|winner|summary/i.test(b.focusTarget ?? ''),
  )
  const finalSent = sentences.find(
    (s) =>
      s.startFrame >= Math.max(r4 + 30, Math.round(durationInFrames * 0.68)) &&
      s.startFrame <= Math.max(r4 + 60, durationInFrames - 45) &&
      /\b(?:tally|overall\s+moat|final\s+(?:moat\s+)?score|average\s+(?:moat\s+)?score|adds?\s+up\s+to|edges?\s+out|takes?\s+the\s+moat|wins?\s+the\s+moat|overall\s+score|total\s+score)\b/i.test(
        s.text,
      ),
  )
  const finalRevealFrame = Math.max(
    finalMin,
    Math.min(
      finalMax,
      earliestFrame([finalBeat?.localFrom, finalSent?.startFrame]) ??
        Math.max(r4 + 75, Math.round(durationInFrames * 0.84)),
    ),
  )

  // EVIDENCE-Zitate erst bei Runde 4 (Market Control / Network) oder beim finalen Score-Reveal einblenden,
  // damit während der Runden 1–3 kein thematisch unpassendes Zitat Platz wegnimmt.
  const quotesBeatLate = beats.find(
    (b) =>
      b.localFrom >= r4 &&
      ((b.focusTarget ?? '').toLowerCase().includes('quote') ||
        (b.focusTarget ?? '').toLowerCase().includes('evidence')),
  )
  const quotesCombined = `${plan.comparison.companyA.moat.evidenceQuote} ${plan.comparison.companyB.moat.evidenceQuote}`
  const evidenceMatchesRound4 =
    /\b(?:network|acceptance|tokens?|users?|search|ecosystem|market|scale|participants?|cloud|volume)\b/i.test(
      quotesCombined,
    )
  const evidenceRevealFrame = quotesBeatLate
    ? Math.max(r4, Math.min(finalRevealFrame, quotesBeatLate.localFrom))
    : evidenceMatchesRound4
      ? r4
      : finalRevealFrame

  const pillarRevealFrames: Record<Ch03PillarId, number> = {
    pricing_power: r1,
    barriers_to_replication: r2,
    switching_costs: r3,
    market_control: r4,
  }
  const rounds: { id: Ch03PillarId; startFrame: number }[] = (
    [
      { id: 'pricing_power' as const, startFrame: r1 },
      { id: 'barriers_to_replication' as const, startFrame: r2 },
      { id: 'switching_costs' as const, startFrame: r3 },
      { id: 'market_control' as const, startFrame: r4 },
    ]
  ).sort((x, y) => x.startFrame - y.startFrame)

  const PILLAR_SHORT_ROUND_TITLE: Record<Ch03PillarId, string> = {
    pricing_power: 'PRICING POWER',
    barriers_to_replication: 'BARRIERS',
    switching_costs: 'SWITCHING COSTS',
    market_control: 'MARKET CONTROL',
  }

  const proseNamesA = buildProseCompanyNames(plan.comparison.companyA)
  const proseNamesB = buildProseCompanyNames(plan.comparison.companyB)

  const activePillarAt = (frame: number, beatFocus: string): Ch03PillarId | null => {
    const curSent = sentenceAtFrame(sentences, frame)
    if (curSent) {
      for (const id of [
        'pricing_power',
        'barriers_to_replication',
        'switching_costs',
        'market_control',
      ] as const) {
        if (CH03_EXPLICIT_PILLAR_RE[id].test(curSent.text)) return id
      }
    }

    const fromBeat = pillarFromFocusTarget(beatFocus)
    if (fromBeat) return fromBeat

    if (curSent && (curSent.tag === 'pricing_power' || curSent.tag === 'barriers_to_replication' || curSent.tag === 'switching_costs' || curSent.tag === 'market_control')) {
      return curSent.tag
    }
    return null
  }

  const activeCompanyAt = (frame: number, beatFocus: string): 'a' | 'b' | 'both' => {
    const f = beatFocus.toLowerCase()
    if (f.includes('ticker_a') || f.includes('moat_a') || f.includes('evidence_a') || f.endsWith('_a')) {
      return 'a'
    }
    if (f.includes('ticker_b') || f.includes('moat_b') || f.includes('evidence_b') || f.endsWith('_b')) {
      return 'b'
    }

    const curSent = sentenceAtFrame(sentences, frame)
    if (!curSent) return 'both'
    const hasA = mentionsCompany(curSent.text, proseNamesA)
    const hasB = mentionsCompany(curSent.text, proseNamesB)
    if (hasA && !hasB && (isCompanyLeadInSentence(curSent.text, proseNamesA, proseNamesB) || classifyCh03Sentence(curSent.text) === 'quotes')) {
      return 'a'
    }
    if (hasB && !hasA && (isCompanyLeadInSentence(curSent.text, proseNamesB, proseNamesA) || classifyCh03Sentence(curSent.text) === 'quotes')) {
      return 'b'
    }
    return 'both'
  }

  const activeRoundLabelAt = (frame: number): string => {
    if (frame >= finalRevealFrame) return 'FINAL MOAT VERDICT'
    for (let i = rounds.length - 1; i >= 0; i--) {
      if (frame >= rounds[i]!.startFrame) {
        return `ROUND ${i + 1} / 4 · ${PILLAR_SHORT_ROUND_TITLE[rounds[i]!.id]}`
      }
    }
    return 'INTRO · 4 PILLARS'
  }

  return {
    sentences,
    pillarRevealFrames,
    rounds,
    finalRevealFrame,
    evidenceRevealFrame,
    isPillarRevealedAt: (id, frame) => frame >= pillarRevealFrames[id],
    isFinalRevealedAt: (frame) => frame >= finalRevealFrame,
    activeRoundLabelAt,
    activePillarAt,
    activeCompanyAt,
  }
}

export type Ch03RunningScore = {
  scoreA: number
  scoreB: number
  completedRounds: number
  barPctA: number
  leader: 'a' | 'b' | 'tie'
}

const CH03_PILLAR_ORDER: readonly Ch03PillarId[] = [
  'pricing_power',
  'barriers_to_replication',
  'switching_costs',
  'market_control',
]

/** Berechnet den Live-Punktestand & Tug-of-War-Prozentanteil nach jeder abgeschlossenen Runde (0 -> 8 -> 17 -> 26 -> 34/35). */
export function computeCh03RunningScore(
  plan: DuelVideoPlan,
  sync: Ch03SyncPlan,
  frame: number,
): Ch03RunningScore {
  const pillarsA = plan.comparison.companyA.moat.pillars
  const pillarsB = plan.comparison.companyB.moat.pillars
  let scoreA = 0
  let scoreB = 0
  let completedRounds = 0

  for (let i = 0; i < CH03_PILLAR_ORDER.length; i++) {
    const pid = CH03_PILLAR_ORDER[i]!
    if (frame >= sync.pillarRevealFrames[pid]) {
      const pa = pillarsA.find((p) => p.id === pid) ?? pillarsA[i]
      const pb = pillarsB.find((p) => p.id === pid) ?? pillarsB[i]
      scoreA += pa?.score ?? 0
      scoreB += pb?.score ?? 0
      completedRounds += 1
    }
  }

  const diff = scoreA - scoreB
  const leader: 'a' | 'b' | 'tie' = diff > 0 ? 'a' : diff < 0 ? 'b' : 'tie'
  const barPctA =
    completedRounds === 0 || diff === 0 ? 50 : Math.max(26, Math.min(74, 50 + diff * 5.5))

  return {
    scoreA,
    scoreB,
    completedRounds,
    barPctA,
    leader,
  }
}

// ---------------------------------------------------------------------------
// Kapitel 4: Growth & Profitability Showdown
// ---------------------------------------------------------------------------

export type Ch04Mode = 'cagr' | 'margins' | 'forensic'

export type Ch04SyncPlan = {
  marginsStart: number
  forensicStart: number
  // Screen 1 progressive reveals (0 .. marginsStart)
  revCagrStart: number
  epsCagrStart: number
  consensusStart: number
  // Screen 1 per-company reveals
  rev5yA: number
  rev5yB: number
  rev10yA: number
  rev10yB: number
  eps5yA: number
  eps5yB: number
  eps10yA: number
  eps10yB: number
  consensusA: number
  consensusB: number
  // Screen 2 progressive reveals (marginsStart .. forensicStart)
  opNetMarginsStart: number
  fcfMarginsStart: number
  // Screen 2 per-company reveals
  opNetMarginA: number
  opNetMarginB: number
  fcfMarginA: number
  fcfMarginB: number
  fcfConvA: number
  fcfConvB: number
  fcfRightPanelStart: number
  // Screen 3 progressive reveals (forensicStart .. durationInFrames)
  capexStart: number
  sbcStart: number
  capexStartA: number
  capexStartB: number
  capexTradeoffFrame: number | null
  capexTradeoffText: string | null
  sbcStartA: number
  sbcStartB: number
  forensicCheckStartA: number
  forensicCheckStartB: number
  outroTeaserStart: number
  outroTeaserText: string | null
  modeAt: (frame: number) => Ch04Mode
  modeStartFrameAt: (frame: number) => number
}

type Ch04TimedWord = {
  idx: number
  text: string
  norm: string
  frame: number
}

const CONTRAST_PIVOT_RE =
  /^(?:versus|vs|against|compared|outpacing|outclassing|outperforming|whereas|while|whilst|meanwhile|trailing|behind|ahead)$/i

const SUBCLAUSE_OPENER_RE = /^(?:where|with|while|whereas|meanwhile|although)$/i

function normWordToken(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function buildCh04TimedWords(
  ch: Pick<DuelVideoPlan['chapters'][number], 'scriptText' | 'wordTimings'> | undefined,
  durationInFrames: number,
  tempo: 1 | 1.1 | 1.12,
): Ch04TimedWord[] {
  if (!ch) return []
  const maxFrame = Math.max(0, durationInFrames - 1)
  if (ch.wordTimings && ch.wordTimings.length > 0) {
    return ch.wordTimings.map((w, idx) => ({
      idx,
      text: w.text,
      norm: normWordToken(w.text),
      frame: Math.max(0, Math.min(maxFrame, Math.round(((w.startMs / tempo) / 1000) * DUEL_FPS))),
    }))
  }
  const script = ch.scriptText || ''
  if (!script.trim()) return []
  const out: Ch04TimedWord[] = []
  const wordRe = /\S+/g
  let m: RegExpExecArray | null
  let idx = 0
  while ((m = wordRe.exec(script)) !== null) {
    out.push({
      idx: idx++,
      text: m[0]!,
      norm: normWordToken(m[0]!),
      frame: Math.max(0, Math.min(maxFrame, Math.round((m.index / Math.max(1, script.length)) * durationInFrames))),
    })
  }
  return out
}

function buildCompanyWordRoots(co: DuelCompanyData): string[] {
  const names = buildProseCompanyNames(co)
  const roots = new Set<string>()
  for (const name of names) {
    const tokens = name
      .trim()
      .split(/\s+/)
      .filter((t) => t.toLowerCase() !== 'the')
    const first = normWordToken(tokens[0] ?? '')
    if (first.length >= 3) roots.add(first)
    const full = normWordToken(name)
    if (full.length >= 3 && full.length <= 24) roots.add(full)
  }
  if (roots.size === 0) {
    const tk = normWordToken(co.ticker)
    if (tk) roots.add(tk)
  }
  return [...roots]
}

function findCompanyWordHits(
  words: Ch04TimedWord[],
  roots: string[],
  minFrame: number,
  maxFrame: number,
): Ch04TimedWord[] {
  if (!words.length || !roots.length) return []
  const hits: Ch04TimedWord[] = []
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!
    if (w.frame < minFrame - 3 || w.frame > maxFrame) continue
    const next = words[i + 1]
    const pairNorm = next ? w.norm + next.norm : ''
    const matched = roots.some(
      (r) =>
        w.norm === r ||
        w.norm === `${r}s` ||
        (pairNorm.length >= r.length && (pairNorm === r || pairNorm === `${r}s`)),
    )
    if (matched) hits.push(w)
  }
  return hits
}

function backtrackToContrastPivot(words: Ch04TimedWord[], targetIdx: number, minIdx: number): number {
  const floor = Math.max(minIdx + 1, targetIdx - 8)
  for (let i = targetIdx - 1; i >= floor; i--) {
    const w = words[i]
    if (!w) continue
    if (CONTRAST_PIVOT_RE.test(w.norm)) {
      return w.frame
    }
  }
  return words[targetIdx]!.frame
}

function resolveFirstCompanyStart(opts: {
  words: Ch04TimedWord[]
  sentences: TimedScriptSentence[]
  firstHit: Ch04TimedWord
  windowStart: number
  preferSubclauseOpener?: boolean
  epsPreambleSnap?: boolean
}): number {
  const { words, sentences, firstHit, windowStart, preferSubclauseOpener, epsPreambleSnap } = opts
  let sent: TimedScriptSentence | null = null
  for (let i = sentences.length - 1; i >= 0; i--) {
    const s = sentences[i]!
    if (s.startFrame <= firstHit.frame + 3) {
      sent = s
      break
    }
  }

  if (preferSubclauseOpener && sent && firstHit.frame - sent.startFrame > 24) {
    const openerFloor = Math.max(0, firstHit.idx - 4)
    for (let i = firstHit.idx - 1; i >= openerFloor; i--) {
      const w = words[i]
      if (!w || w.frame < windowStart - 3) break
      if (SUBCLAUSE_OPENER_RE.test(w.norm)) return w.frame
    }
    return firstHit.frame
  }

  if (sent && sent.startFrame >= windowStart - 3) {
    if (epsPreambleSnap) {
      // Snap z. B. "That top line edge flowed directly |into 5 year earnings... for MasterCard|" exakt auf "into"
      const sentStartIdx = words.findIndex((w) => w.frame >= sent!.startFrame - 2)
      if (sentStartIdx >= 0 && firstHit.idx - sentStartIdx >= 6) {
        for (let i = sentStartIdx + 3; i < firstHit.idx - 2; i++) {
          const w = words[i]
          if (!w || w.frame < windowStart - 3) continue
          if (w.norm === 'into') {
            const lookAhead = words
              .slice(i + 1, i + 5)
              .map((x) => x.norm)
              .join(' ')
            if (/\b(?:5|five|eps|earnings)\b/.test(lookAhead)) {
              return w.frame
            }
          }
        }
      }
    }
    if (firstHit.frame - sent.startFrame <= Math.round(9 * DUEL_FPS)) {
      return Math.max(windowStart, sent.startFrame)
    }
  }

  return Math.max(windowStart, firstHit.frame)
}

function resolvePairWindowFrames(opts: {
  words: Ch04TimedWord[]
  sentences: TimedScriptSentence[]
  rootsA: string[]
  rootsB: string[]
  windowStart: number
  windowEnd: number
  fallbackA: number
  fallbackB: number
  preferSubclauseOpener?: boolean
  epsPreambleSnap?: boolean
}): { frameA: number; frameB: number } {
  const {
    words,
    sentences,
    rootsA,
    rootsB,
    windowStart,
    windowEnd,
    fallbackA,
    fallbackB,
    preferSubclauseOpener,
    epsPreambleSnap,
  } = opts
  const safeEnd = Math.max(windowStart, windowEnd)
  const hitsA = findCompanyWordHits(words, rootsA, windowStart, safeEnd)
  const hitsB = findCompanyWordHits(words, rootsB, windowStart, safeEnd)

  if (hitsA.length > 0 && hitsB.length > 0) {
    const firstA = hitsA[0]!
    const firstB = hitsB[0]!
    if (firstA.idx <= firstB.idx) {
      const fA = Math.min(
        safeEnd,
        resolveFirstCompanyStart({
          words,
          sentences,
          firstHit: firstA,
          windowStart,
          preferSubclauseOpener,
          epsPreambleSnap,
        }),
      )
      const secondAfterA = hitsB.find((h) => h.idx > firstA.idx) ?? firstB
      const rawB = backtrackToContrastPivot(words, secondAfterA.idx, firstA.idx)
      const fB = Math.min(safeEnd, Math.max(fA + 6, rawB))
      return { frameA: fA, frameB: fB }
    }
    const fB = Math.min(
      safeEnd,
      resolveFirstCompanyStart({
        words,
        sentences,
        firstHit: firstB,
        windowStart,
        preferSubclauseOpener,
        epsPreambleSnap,
      }),
    )
    const secondAfterB = hitsA.find((h) => h.idx > firstB.idx) ?? firstA
    const rawA = backtrackToContrastPivot(words, secondAfterB.idx, firstB.idx)
    const fA = Math.min(safeEnd, Math.max(fB + 6, rawA))
    return { frameA: fA, frameB: fB }
  }

  if (hitsA.length > 0) {
    const fA = Math.min(
      safeEnd,
      resolveFirstCompanyStart({
        words,
        sentences,
        firstHit: hitsA[0]!,
        windowStart,
        preferSubclauseOpener,
        epsPreambleSnap,
      }),
    )
    return { frameA: fA, frameB: Math.min(safeEnd, fA + 20) }
  }

  if (hitsB.length > 0) {
    const fB = Math.min(
      safeEnd,
      resolveFirstCompanyStart({
        words,
        sentences,
        firstHit: hitsB[0]!,
        windowStart,
        preferSubclauseOpener,
        epsPreambleSnap,
      }),
    )
    return { frameA: Math.min(safeEnd, fB + 20), frameB: fB }
  }

  return {
    frameA: Math.max(windowStart, Math.min(safeEnd, fallbackA)),
    frameB: Math.max(windowStart, Math.min(safeEnd, fallbackB)),
  }
}

const FORENSIC_ABBREV_MAP: [RegExp, string][] = [
  [/\bU\.S\./g, 'U\u0000S\u0000'],
  [/\bInc\./g, 'Inc\u0000'],
  [/\bCorp\./g, 'Corp\u0000'],
  [/\be\.g\./gi, 'e\u0000g\u0000'],
  [/\bi\.e\./gi, 'i\u0000e\u0000'],
  [/\bvs\./gi, 'vs\u0000'],
]

/**
 * Zerlegt `oneTimeAnomalyNote` in 2–3 kurze, gut lesbare Bullet-Points für Screen 3,
 * ohne Abkürzungen (`U.S.`, `Inc.`) oder Zahlen (`$1.7B`) auseinanderzureißen.
 */
export function buildForensicCheckBullets(note: string | null | undefined): string[] {
  const raw = (note ?? '').replace(/\s+/g, ' ').trim()
  if (!raw) {
    return [
      'No material GAAP-to-cash distortion flagged in recent filings.',
      'Ongoing CapEx intensity tracks cleanly with cash conversion.',
    ]
  }

  let safe = raw
  for (const [re, token] of FORENSIC_ABBREV_MAP) {
    safe = safe.replace(re, token)
  }

  const restore = (s: string) => s.replace(/\u0000/g, '.').trim()

  const parts = safe
    .split(/(?<=[.!?])\s+(?=[A-Z0-9$€£])|;\s+/)
    .map(restore)
    .filter((p) => p.length > 0)

  if (parts.length === 1 && parts[0]!.length > 125) {
    const single = parts[0]!
    const clauseMatch =
      single.match(/^(.{35,}?)\s+(?:—|–)\s+(.{25,})$/) ??
      single.match(/^(.{35,}?),\s+(?:while|whereas|and)\s+(.{25,})$/i)
    if (clauseMatch) {
      const second = clauseMatch[2]!.trim()
      return [
        clauseMatch[1]!.trim(),
        second.charAt(0).toUpperCase() + second.slice(1),
      ]
    }
  }

  return parts.slice(0, 3)
}

export function computeCh04SyncPlan(opts: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
}): Ch04SyncPlan {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)
  const ch04 = plan.chapters.find((c) => c.id === 'ch04_growth_profitability')
  const sentences = ch04 ? splitSentencesWithFrames(ch04, durationInFrames, tempo) : []
  const words = buildCh04TimedWords(ch04, durationInFrames, tempo)
  const rootsA = buildCompanyWordRoots(plan.comparison.companyA)
  const rootsB = buildCompanyWordRoots(plan.comparison.companyB)

  const marginsBeat = beats.find(
    (bt) =>
      bt.visualType === 'margins_fcf_parallel' ||
      (bt.focusTarget ?? '').includes('margin') ||
      (bt.focusTarget ?? '').includes('fcf'),
  )
  const marginsSent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.16) &&
      s.startFrame <= Math.round(durationInFrames * 0.72) &&
      /\b(?:operating\s+margin|net\s+margin|profitability|free\s+cash\s+flow|fcf\s+margin|fcf\s+conversion|cash\s+conversion|margin\s+profile|margins)\b/i.test(
        s.text,
      ),
  )
  const marginsStart =
    earliestFrame([marginsBeat?.localFrom, marginsSent?.startFrame]) ??
    Math.round(durationInFrames * 0.34)

  const forensicMin = Math.max(marginsStart + 90, Math.round(durationInFrames * 0.45))
  const forensicBeat =
    beats.find(
      (bt) =>
        bt.localFrom >= forensicMin &&
        (bt.visualType === 'forensic_quality_check' ||
          (bt.focusTarget ?? '').includes('capex') ||
          (bt.focusTarget ?? '').includes('sbc') ||
          (bt.focusTarget ?? '').includes('anomaly')),
    ) ??
    beats.find(
      (bt) =>
        bt.visualType === 'forensic_quality_check' ||
        (bt.focusTarget ?? '').includes('capex') ||
        (bt.focusTarget ?? '').includes('sbc') ||
        (bt.focusTarget ?? '').includes('anomaly'),
    )
  const forensicSent = sentences.find(
    (s) =>
      s.startFrame >= forensicMin &&
      s.startFrame <= Math.round(durationInFrames * 0.92) &&
      /\b(?:earnings\s+quality|forensic|capex|capital\s+expenditure|capital\s+intensity|capital[-\s]light|reinvestment\s+intensity|stock[-\s]based\s+compensation|sbc|dilution|one[-\s]time|accounting|anomal|quality\s+check)\b/i.test(
        s.text,
      ),
  )
  const forensicStart = Math.max(
    marginsStart + 90,
    earliestFrame([forensicBeat?.localFrom, forensicSent?.startFrame]) ??
      Math.max(marginsStart + 120, Math.round(durationInFrames * 0.68)),
  )

  // Screen 1: 5Y & 10Y Revenue/EPS Compounding + 2Y Consensus (0 .. marginsStart)
  const revCagrMax = Math.round(marginsStart * 0.45)
  const revCagrSent = sentences.find(
    (s) =>
      s.startFrame <= revCagrMax &&
      /\b(?:(?:5|five|10|ten)[-\s]?year(?:s)?\s+(?:revenue|top[-\s]?line)|over\s+the\s+past\s+(?:5|five|10|ten)\s+years?|compounded\s+revenue|revenue\s+cagr|revenue\s+at\s+\d)\b/i.test(
        s.text,
      ),
  )
  const revCagrFallback = Math.min(Math.max(0, marginsStart - 90), Math.round(marginsStart * 0.12))
  const revCagrStart = Math.max(
    0,
    Math.min(revCagrSent?.startFrame ?? revCagrFallback, Math.max(0, marginsStart - 75)),
  )

  const epsMin = Math.min(Math.max(0, marginsStart - 50), revCagrStart + 30)
  const epsMax = Math.max(epsMin, marginsStart - 25)
  const epsCagrSent = sentences.find(
    (s) =>
      s.startFrame >= epsMin &&
      s.startFrame <= epsMax &&
      /\b(?:eps|earnings\s+per\s+share|(?:5|five|10|ten)[-\s]?year\s+earnings|earnings\s+growth|earnings\s+cagr|bottom[-\s]?line|per[-\s]?share\s+earnings)\b/i.test(
        s.text,
      ),
  )
  const epsFallback = Math.max(epsMin, Math.min(epsMax, Math.round(marginsStart * 0.46)))
  const epsCagrStart = Math.max(epsMin, Math.min(epsMax, epsCagrSent?.startFrame ?? epsFallback))

  const consMin = Math.min(Math.max(0, marginsStart - 25), epsCagrStart + 25)
  const consMax = Math.max(consMin, marginsStart - 15)
  const consensusSent = sentences.find(
    (s) =>
      s.startFrame >= consMin &&
      s.startFrame <= consMax &&
      /\b(?:consensus|(?:2|two)[-\s]?year\s+(?:consensus|forward|expected|projected|growth)|forward\s+growth|looking\s+ahead|street\s+expects|analysts?\s+(?:expect|project|forecast))\b/i.test(
        s.text,
      ),
  )
  const consFallback = Math.max(consMin, Math.min(consMax, Math.round(marginsStart * 0.76)))
  const consensusStart = Math.max(consMin, Math.min(consMax, consensusSent?.startFrame ?? consFallback))

  // Screen 1 per-company word-level timing
  const revEnd = Math.max(revCagrStart, epsCagrStart - 1)
  const rev10ySent = sentences.find(
    (s) =>
      s.startFrame >= revCagrStart + 30 &&
      s.startFrame <= epsCagrStart - 15 &&
      /\b(?:10|ten)[-\s]?year(?:s)?\s+(?:revenue|sales|top[-\s]?line)\b/i.test(s.text),
  )
  const rev5yPair = resolvePairWindowFrames({
    words,
    sentences,
    rootsA,
    rootsB,
    windowStart: revCagrStart,
    windowEnd: rev10ySent ? Math.max(revCagrStart, rev10ySent.startFrame - 1) : revEnd,
    fallbackA: revCagrStart,
    fallbackB: Math.min(revEnd, revCagrStart + 18),
  })
  const rev10yPair = rev10ySent
    ? resolvePairWindowFrames({
        words,
        sentences,
        rootsA,
        rootsB,
        windowStart: rev10ySent.startFrame,
        windowEnd: revEnd,
        fallbackA: rev10ySent.startFrame,
        fallbackB: Math.min(revEnd, rev10ySent.startFrame + 14),
      })
    : {
        frameA: Math.min(revEnd, rev5yPair.frameA + 8),
        frameB: Math.min(revEnd, rev5yPair.frameB + 8),
      }

  const eps10ySent = sentences.find(
    (s) =>
      s.startFrame >= epsCagrStart + 30 &&
      s.startFrame <= consensusStart - 15 &&
      /\b(?:10|ten)[-\s]?year(?:s)?\s+(?:eps|earnings|compounding)\b/i.test(s.text),
  )
  const eps5yEnd = Math.max(epsCagrStart, (eps10ySent?.startFrame ?? consensusStart) - 1)
  const eps5yPair = resolvePairWindowFrames({
    words,
    sentences,
    rootsA,
    rootsB,
    windowStart: epsCagrStart,
    windowEnd: eps5yEnd,
    fallbackA: epsCagrStart,
    fallbackB: Math.min(eps5yEnd, epsCagrStart + 18),
    epsPreambleSnap: true,
  })
  const eps10yEnd = Math.max(epsCagrStart, consensusStart - 1)
  const eps10yPair = eps10ySent
    ? resolvePairWindowFrames({
        words,
        sentences,
        rootsA,
        rootsB,
        windowStart: eps10ySent.startFrame,
        windowEnd: eps10yEnd,
        fallbackA: eps10ySent.startFrame,
        fallbackB: Math.min(eps10yEnd, eps10ySent.startFrame + 16),
      })
    : {
        frameA: Math.min(eps10yEnd, eps5yPair.frameA + 8),
        frameB: Math.min(eps10yEnd, eps5yPair.frameB + 8),
      }

  const consEnd = Math.max(consensusStart, marginsStart - 1)
  const consensusPair = resolvePairWindowFrames({
    words,
    sentences,
    rootsA,
    rootsB,
    windowStart: consensusStart,
    windowEnd: consEnd,
    fallbackA: consensusStart,
    fallbackB: Math.min(consEnd, consensusStart + 18),
  })

  // Screen 2: Margins vs. FCF Conversion + Dynamic Chart Swap (marginsStart .. forensicStart)
  const opNetMarginsStart = marginsStart
  const fcfMin = Math.min(Math.max(marginsStart, forensicStart - 25), marginsStart + 35)
  const fcfMax = Math.max(fcfMin, forensicStart - 25)
  const fcfSent = sentences.find(
    (s) =>
      s.startFrame >= fcfMin &&
      s.startFrame <= fcfMax &&
      /\b(?:free\s+cash\s+flow|\bfcf\b|cash\s+conversion|cash[-\s]?flow\s+(?:margin|conversion|tells))\b/i.test(
        s.text,
      ),
  )
  const fcfFallback = Math.max(
    fcfMin,
    Math.min(fcfMax, marginsStart + Math.round((forensicStart - marginsStart) * 0.54)),
  )
  const fcfMarginsStart = Math.max(fcfMin, Math.min(fcfMax, fcfSent?.startFrame ?? fcfFallback))

  const opMarginEnd = Math.max(marginsStart, fcfMarginsStart - 1)
  const opNetPair = resolvePairWindowFrames({
    words,
    sentences,
    rootsA,
    rootsB,
    windowStart: marginsStart,
    windowEnd: opMarginEnd,
    fallbackA: marginsStart,
    fallbackB: Math.min(opMarginEnd, marginsStart + 18),
  })

  const fcfWindowEnd = Math.max(fcfMarginsStart, forensicStart - 1)
  const fcfWords = words.filter((w) => w.frame >= fcfMarginsStart - 3 && w.frame <= fcfWindowEnd)
  const convAnchor = fcfWords.find((w) => /^conver/.test(w.norm))
  const marginAnchor = fcfWords.find((w) => /^margin/.test(w.norm))
  const fcfHitsA = findCompanyWordHits(words, rootsA, fcfMarginsStart, fcfWindowEnd)
  const fcfHitsB = findCompanyWordHits(words, rootsB, fcfMarginsStart, fcfWindowEnd)
  const allFcfHits = [...fcfHitsA, ...fcfHitsB].sort((x, y) => x.idx - y.idx)

  let fcfConvPair: { frameA: number; frameB: number }
  let fcfMarginPair: { frameA: number; frameB: number }
  if (convAnchor && marginAnchor && allFcfHits.length >= 4) {
    const secondHit = allFcfHits[1]!
    const thirdHit = allFcfHits[2]!
    const splitSent = sentences.find(
      (s) => s.startFrame > secondHit.frame && s.startFrame <= thirdHit.frame,
    )
    let splitFrame = splitSent ? splitSent.startFrame : thirdHit.frame
    if (!splitSent) {
      for (let i = thirdHit.idx - 1; i >= Math.max(secondHit.idx + 1, thirdHit.idx - 4); i--) {
        const w = words[i]
        if (w && /^(?:while|whereas|yet|however|meanwhile|conversely)$/.test(w.norm)) {
          splitFrame = w.frame
          break
        }
      }
    }
    splitFrame = Math.max(fcfMarginsStart + 12, Math.min(fcfWindowEnd - 12, splitFrame))

    const part1Pair = resolvePairWindowFrames({
      words,
      sentences,
      rootsA,
      rootsB,
      windowStart: fcfMarginsStart,
      windowEnd: splitFrame - 1,
      fallbackA: fcfMarginsStart,
      fallbackB: Math.min(splitFrame - 1, fcfMarginsStart + 16),
    })
    const part2Pair = resolvePairWindowFrames({
      words,
      sentences,
      rootsA,
      rootsB,
      windowStart: splitFrame,
      windowEnd: fcfWindowEnd,
      fallbackA: splitFrame,
      fallbackB: Math.min(fcfWindowEnd, splitFrame + 16),
    })

    if (convAnchor.idx < marginAnchor.idx) {
      fcfConvPair = part1Pair
      fcfMarginPair = part2Pair
    } else {
      fcfMarginPair = part1Pair
      fcfConvPair = part2Pair
    }
  } else {
    const singlePair = resolvePairWindowFrames({
      words,
      sentences,
      rootsA,
      rootsB,
      windowStart: fcfMarginsStart,
      windowEnd: fcfWindowEnd,
      fallbackA: fcfMarginsStart,
      fallbackB: Math.min(fcfWindowEnd, fcfMarginsStart + 18),
    })
    fcfMarginPair = singlePair
    fcfConvPair = singlePair
  }
  const fcfRightPanelStart = Math.min(
    fcfConvPair.frameA,
    fcfConvPair.frameB,
    fcfMarginPair.frameA,
    fcfMarginPair.frameB,
  )

  // Screen 3: CapEx -> SBC/Share Count -> Forensic Checks (A then B) -> Ch05 Outro Teaser
  const capexStart = forensicStart
  const sbcMin = Math.min(Math.max(forensicStart, durationInFrames - 120), forensicStart + 35)
  const sbcMax = Math.max(sbcMin, durationInFrames - 120)
  const sbcSent = sentences.find(
    (s) =>
      s.startFrame >= sbcMin &&
      s.startFrame <= sbcMax &&
      /\b(?:stock[-\s]?based\s+compensation|\bsbc\b|share\s+count|dilut(?:ion|ive|ing)|buybacks?\s+shrink|net\s+share)\b/i.test(
        s.text,
      ),
  )
  const sbcFallback = Math.max(
    sbcMin,
    Math.min(sbcMax, forensicStart + Math.round((durationInFrames - forensicStart) * 0.24)),
  )
  const sbcStart = Math.max(sbcMin, Math.min(sbcMax, sbcSent?.startFrame ?? sbcFallback))

  const capexEnd = Math.max(forensicStart, sbcStart - 1)
  const capexHitsA = findCompanyWordHits(words, rootsA, forensicStart, capexEnd)
  const capexHitsB = findCompanyWordHits(words, rootsB, forensicStart, capexEnd)
  const rawCapexPair = resolvePairWindowFrames({
    words,
    sentences,
    rootsA,
    rootsB,
    windowStart: forensicStart,
    windowEnd: capexEnd,
    fallbackA: forensicStart,
    fallbackB: Math.min(capexEnd, forensicStart + 24),
    preferSubclauseOpener: true,
  })
  let capexStartA = rawCapexPair.frameA
  let capexStartB = rawCapexPair.frameB
  // Falls nur eine Firma im CapEx-Fenster vor sbcStart genannt wird und die andere erst ab sbcStart
  // zusammen mit "capex / capital expenditure" auftaucht, darf sie nicht 20s+ zu früh aufpoppen.
  const lateCapexWindowEnd = Math.min(durationInFrames - 30, sbcStart + 180)
  if (capexHitsA.length > 0 && capexHitsB.length === 0) {
    const lateSentB = sentences.find(
      (s) =>
        s.startFrame >= sbcStart - 3 &&
        s.startFrame <= lateCapexWindowEnd &&
        mentionsCompany(s.text, buildProseCompanyNames(plan.comparison.companyB)) &&
        /\b(?:capex|capital\s+expenditure|capital\s+intensity|fabless|spends?\s+just)\b/i.test(s.text),
    )
    if (lateSentB) capexStartB = lateSentB.startFrame
  } else if (capexHitsB.length > 0 && capexHitsA.length === 0) {
    const lateSentA = sentences.find(
      (s) =>
        s.startFrame >= sbcStart - 3 &&
        s.startFrame <= lateCapexWindowEnd &&
        mentionsCompany(s.text, buildProseCompanyNames(plan.comparison.companyA)) &&
        /\b(?:capex|capital\s+expenditure|capital\s+intensity|fabless|spends?\s+just)\b/i.test(s.text),
    )
    if (lateSentA) capexStartA = lateSentA.startFrame
  }

  // CapEx Trade-Off Callout, falls zwischen erstem CapEx-Reveal und SBC-Start >= 8s vergehen
  let capexTradeoffFrame: number | null = null
  let capexTradeoffText: string | null = null
  const firstCapex = Math.min(capexStartA, capexStartB)
  if (sbcStart - firstCapex >= 240) {
    const tradeoffSent = sentences.find(
      (s) =>
        s.startFrame >= firstCapex + 45 &&
        s.startFrame <= sbcStart - 15 &&
        /\b(?:on\s+one\s+hand|on\s+the\s+other\s+hand|depreciation|if\s+demand\s+(?:cools|softens)|fixed\s+(?:cost|depreciation)|trade[-\s]?off)\b/i.test(
          s.text,
        ),
    )
    if (tradeoffSent) {
      capexTradeoffFrame = tradeoffSent.startFrame
      capexTradeoffText = tradeoffSent.text.trim()
    }
  }

  const outroMin = Math.min(
    Math.max(sbcStart + 60, Math.round(durationInFrames * 0.78)),
    Math.max(sbcStart + 60, durationInFrames - 45),
  )
  const outroMax = Math.max(outroMin, durationInFrames - 45)
  const outroBeat = beats.find(
    (bt) =>
      bt.localFrom >= outroMin &&
      bt.localFrom <= outroMax &&
      ((bt.focusTarget ?? '').includes('bridge') || (bt.focusTarget ?? '').includes('outro')),
  )
  const outroSent = sentences.find(
    (s) =>
      s.startFrame >= outroMin &&
      s.startFrame <= outroMax &&
      (/\b(?:balance\s+sheet|capital\s+efficiency|roic|wacc|reinvest(?:ed|ing)|only\s+half|next\s+chapter|capital\s+allocation|how\s+efficiently)\b/i.test(
        s.text,
      ) ||
        s.text.trim().endsWith('?')),
  )
  const outroFallback = Math.max(
    outroMin,
    Math.min(outroMax, Math.max(sbcStart + 90, durationInFrames - Math.round(11 * DUEL_FPS))),
  )
  const outroTeaserStart = Math.max(
    outroMin,
    Math.min(outroMax, earliestFrame([outroBeat?.localFrom, outroSent?.startFrame]) ?? outroFallback),
  )
  const outroSents = outroSent
    ? sentences.filter((s) => s.startFrame >= outroSent.startFrame)
    : outroBeat
      ? sentences.filter((s) => s.startFrame >= outroBeat.localFrom)
      : []
  const joinedOutro = outroSents.map((s) => s.text.trim()).filter(Boolean).join(' ').trim()
  const outroTeaserText = joinedOutro
    ? joinedOutro.length > 200
      ? `${joinedOutro.slice(0, 197).replace(/[\s,;:.]+$/, '')}…`
      : joinedOutro
    : null

  const auditMin = Math.min(Math.max(sbcStart + 30, sbcStart), Math.max(sbcStart, outroTeaserStart - 45))
  const auditMax = Math.max(auditMin, outroTeaserStart - 20)
  const auditIntroSent = sentences.find(
    (s) =>
      s.startFrame >= auditMin &&
      s.startFrame <= Math.max(auditMin, outroTeaserStart - 45) &&
      /\b(?:forensic|recent\s+filings?|one[-\s]?time|accounting|reporting\s+check|anomal|litigation|settlement|restructuring|scrutiny|non[-\s]?recurring|adjustments?)\b/i.test(
        s.text,
      ),
  )
  const auditFallback = Math.max(
    auditMin,
    Math.min(auditMax, sbcStart + Math.round((outroTeaserStart - sbcStart) * 0.28)),
  )
  const forensicAuditStart = Math.max(
    auditMin,
    Math.min(auditMax, auditIntroSent?.startFrame ?? auditFallback),
  )

  const sbcEnd = Math.max(sbcStart, forensicAuditStart - 1)
  const sbcPair = resolvePairWindowFrames({
    words,
    sentences,
    rootsA,
    rootsB,
    windowStart: sbcStart,
    windowEnd: sbcEnd,
    fallbackA: sbcStart,
    fallbackB: Math.min(sbcEnd, sbcStart + 18),
  })

  const proseNamesA = buildProseCompanyNames(plan.comparison.companyA)
  const proseNamesB = buildProseCompanyNames(plan.comparison.companyB)
  const auditSentences = sentences.filter(
    (s) => s.startFrame >= forensicAuditStart && s.startFrame < outroTeaserStart - 20,
  )
  const sentA =
    auditSentences.find((s) => isCompanyLeadInSentence(s.text, proseNamesA, proseNamesB)) ??
    auditSentences.find(
      (s) => mentionsCompany(s.text, proseNamesA) && !mentionsCompany(s.text, proseNamesB),
    ) ??
    auditSentences.find(
      (s) =>
        mentionsCompany(s.text, proseNamesA) &&
        !isCompanyLeadInSentence(s.text, proseNamesB, proseNamesA),
    )
  const sentBSearch = sentA
    ? auditSentences.filter((s) => s.startFrame > sentA.startFrame)
    : auditSentences
  const sentB =
    sentBSearch.find((s) => isCompanyLeadInSentence(s.text, proseNamesB, proseNamesA)) ??
    sentBSearch.find(
      (s) => mentionsCompany(s.text, proseNamesB) && !mentionsCompany(s.text, proseNamesA),
    ) ??
    sentBSearch.find(
      (s) =>
        mentionsCompany(s.text, proseNamesB) &&
        !isCompanyLeadInSentence(s.text, proseNamesA, proseNamesB),
    )
  const forensicCheckStartA = Math.max(
    forensicAuditStart,
    Math.min(auditMax, sentA?.startFrame ?? forensicAuditStart),
  )
  const forensicCheckStartB = Math.max(
    forensicCheckStartA,
    Math.min(
      auditMax,
      sentB?.startFrame ??
        Math.min(
          auditMax,
          forensicCheckStartA + Math.round((outroTeaserStart - forensicCheckStartA) * 0.48),
        ),
    ),
  )

  return {
    marginsStart,
    forensicStart,
    revCagrStart,
    epsCagrStart,
    consensusStart,
    rev5yA: rev5yPair.frameA,
    rev5yB: rev5yPair.frameB,
    rev10yA: rev10yPair.frameA,
    rev10yB: rev10yPair.frameB,
    eps5yA: eps5yPair.frameA,
    eps5yB: eps5yPair.frameB,
    eps10yA: eps10yPair.frameA,
    eps10yB: eps10yPair.frameB,
    consensusA: consensusPair.frameA,
    consensusB: consensusPair.frameB,
    opNetMarginsStart,
    fcfMarginsStart,
    opNetMarginA: opNetPair.frameA,
    opNetMarginB: opNetPair.frameB,
    fcfMarginA: fcfMarginPair.frameA,
    fcfMarginB: fcfMarginPair.frameB,
    fcfConvA: fcfConvPair.frameA,
    fcfConvB: fcfConvPair.frameB,
    fcfRightPanelStart,
    capexStart,
    sbcStart,
    capexStartA,
    capexStartB,
    capexTradeoffFrame,
    capexTradeoffText,
    sbcStartA: sbcPair.frameA,
    sbcStartB: sbcPair.frameB,
    forensicCheckStartA,
    forensicCheckStartB,
    outroTeaserStart,
    outroTeaserText,
    modeAt: (frame: number) =>
      frame >= forensicStart ? 'forensic' : frame >= marginsStart ? 'margins' : 'cagr',
    modeStartFrameAt: (frame: number) =>
      frame >= forensicStart ? forensicStart : frame >= marginsStart ? marginsStart : 0,
  }
}

// ---------------------------------------------------------------------------
// Kapitel 5: Capital Efficiency & Balance Sheet
// ---------------------------------------------------------------------------

export type Ch05Phase = 'roic' | 'balance' | 'allocation'

export type Ch05SyncPlan = {
  balanceStart: number
  allocationStart: number
  finalSummaryStart: number
  finalSummaryText: string | null
  phaseAt: (frame: number) => Ch05Phase
  showBalanceAt: (frame: number) => boolean
  activeCompanyAt: (frame: number, beatFocus: string) => 'a' | 'b' | 'both'
  // Phase 1: ROIC vs. WACC je Firma
  roicStartA: number
  waccStartA: number
  spreadStartA: number
  roicStartB: number
  waccStartB: number
  spreadStartB: number
  goodwillCalloutFrame: number | null
  goodwillTarget: 'a' | 'b' | null
  // Phase 2: Balance Sheet Fortress je Firma
  debtStartA: number
  leverageStartA: number
  coverageStartA: number
  debtStartB: number
  leverageStartB: number
  coverageStartB: number
  // Phase 3: Capital Allocation & Buybacks je Firma
  allocCapexStartA: number
  allocDivStartA: number
  allocBuybackStartA: number
  allocCapexStartB: number
  allocDivStartB: number
  allocBuybackStartB: number
  slowedValuationNoteTarget: 'a' | 'b' | null
}

function splitPhaseIntoCompanyBlocks(opts: {
  words: Ch04TimedWord[]
  sentences: TimedScriptSentence[]
  proseNamesA: string[]
  proseNamesB: string[]
  rootsA: string[]
  rootsB: string[]
  phaseStart: number
  phaseEnd: number
}): { blockA: [number, number]; blockB: [number, number]; firstCompany: 'a' | 'b' } {
  const { words, sentences, proseNamesA, proseNamesB, rootsA, rootsB, phaseStart, phaseEnd } = opts
  const safeEnd = Math.max(phaseStart + 30, phaseEnd)
  const phaseSents = sentences.filter((s) => s.startFrame >= phaseStart - 3 && s.startFrame <= safeEnd)

  const leadSentA = phaseSents.find(
    (s) =>
      isCompanyLeadInSentence(s.text, proseNamesA, proseNamesB) ||
      (mentionsCompany(s.text, proseNamesA) && !mentionsCompany(s.text, proseNamesB)),
  )
  const leadSentB = phaseSents.find(
    (s) =>
      isCompanyLeadInSentence(s.text, proseNamesB, proseNamesA) ||
      (mentionsCompany(s.text, proseNamesB) && !mentionsCompany(s.text, proseNamesA)),
  )

  let startA: number
  let startB: number
  let firstCompany: 'a' | 'b' = 'a'

  if (leadSentA && leadSentB && leadSentA.index !== leadSentB.index) {
    if (leadSentA.startFrame <= leadSentB.startFrame) {
      firstCompany = 'a'
      startA = Math.max(phaseStart, leadSentA.startFrame)
      startB = Math.max(startA + 24, Math.min(safeEnd - 24, leadSentB.startFrame))
    } else {
      firstCompany = 'b'
      startB = Math.max(phaseStart, leadSentB.startFrame)
      startA = Math.max(startB + 24, Math.min(safeEnd - 24, leadSentA.startFrame))
    }
  } else {
    const hitsA = findCompanyWordHits(words, rootsA, phaseStart, safeEnd)
    const hitsB = findCompanyWordHits(words, rootsB, phaseStart, safeEnd)

    // Überspringe gemeinsame Intro-Erwähnung (wenn A & B im ersten Satz gemeinsam genannt werden)
    const firstHitA = hitsA.find((ha) => {
      const siblingB = hitsB.find((hb) => Math.abs(hb.idx - ha.idx) <= 6)
      return !siblingB || hitsA.length === 1
    }) ?? hitsA[0]
    const firstHitB = hitsB.find((hb) => {
      const siblingA = hitsA.find((ha) => Math.abs(ha.idx - hb.idx) <= 6)
      return !siblingA || hitsB.length === 1
    }) ?? hitsB[0]

    if (firstHitA && firstHitB) {
      if (firstHitA.idx <= firstHitB.idx) {
        firstCompany = 'a'
        startA = resolveFirstCompanyStart({
          words,
          sentences,
          firstHit: firstHitA,
          windowStart: phaseStart,
        })
        const secondB = hitsB.find((h) => h.idx > firstHitA.idx && h.frame >= startA + 18) ?? firstHitB
        startB = Math.max(
          startA + 24,
          Math.min(safeEnd - 24, backtrackToContrastPivot(words, secondB.idx, firstHitA.idx)),
        )
      } else {
        firstCompany = 'b'
        startB = resolveFirstCompanyStart({
          words,
          sentences,
          firstHit: firstHitB,
          windowStart: phaseStart,
        })
        const secondA = hitsA.find((h) => h.idx > firstHitB.idx && h.frame >= startB + 18) ?? firstHitA
        startA = Math.max(
          startB + 24,
          Math.min(safeEnd - 24, backtrackToContrastPivot(words, secondA.idx, firstHitB.idx)),
        )
      }
    } else if (leadSentA || firstHitA) {
      firstCompany = 'a'
      startA = leadSentA ? Math.max(phaseStart, leadSentA.startFrame) : firstHitA!.frame
      startB = Math.max(startA + 24, Math.min(safeEnd - 24, Math.round((startA + safeEnd) / 2)))
    } else if (leadSentB || firstHitB) {
      firstCompany = 'b'
      startB = leadSentB ? Math.max(phaseStart, leadSentB.startFrame) : firstHitB!.frame
      startA = Math.max(startB + 24, Math.min(safeEnd - 24, Math.round((startB + safeEnd) / 2)))
    } else {
      firstCompany = 'a'
      const mid = Math.round((phaseStart + safeEnd) / 2)
      startA = phaseStart
      startB = Math.max(phaseStart + 24, mid)
    }
  }

  if (firstCompany === 'a') {
    const endA = Math.max(startA + 24, startB - 1)
    return { blockA: [startA, endA], blockB: [startB, safeEnd], firstCompany }
  }
  const endB = Math.max(startB + 24, startA - 1)
  return { blockA: [startA, safeEnd], blockB: [startB, endB], firstCompany }
}

function findWordCueInBlock(
  words: Ch04TimedWord[],
  minFrame: number,
  maxFrame: number,
  re: RegExp,
  fallbackFrame: number,
): number {
  const lo = Math.min(minFrame, maxFrame)
  const hi = Math.max(minFrame, maxFrame)
  const hit = words.find((w) => w.frame >= lo - 2 && w.frame <= hi && re.test(w.norm))
  return Math.max(lo, Math.min(hi, hit?.frame ?? fallbackFrame))
}

export function computeCh05SyncPlan(opts: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
}): Ch05SyncPlan {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)
  const rawCh05 = plan.chapters.find((c) => c.id === 'ch05_capital_balance')
  const cuts = rawCh05 ? detectAudioStutterCutsMs(rawCh05) : []
  const ch05 =
    rawCh05 && cuts.length > 0
      ? { ...rawCh05, wordTimings: adjustWordTimingsForCuts(rawCh05.wordTimings, cuts) }
      : rawCh05
  const sentences = ch05 ? splitSentencesWithFrames(ch05, durationInFrames, tempo) : []
  const words = buildCh04TimedWords(ch05, durationInFrames, tempo)
  const proseNamesA = buildProseCompanyNames(plan.comparison.companyA)
  const proseNamesB = buildProseCompanyNames(plan.comparison.companyB)
  const rootsA = buildCompanyWordRoots(plan.comparison.companyA)
  const rootsB = buildCompanyWordRoots(plan.comparison.companyB)

  // Phase 2: Balance Sheet Fortress
  const balanceBeat = beats.find(
    (bt) =>
      bt.visualType === 'balance_capital_split' ||
      (bt.focusTarget ?? '').includes('leverage') ||
      (bt.focusTarget ?? '').includes('balance') ||
      (bt.focusTarget ?? '').includes('debt'),
  )
  const balancePrimarySent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.20) &&
      s.startFrame <= Math.round(durationInFrames * 0.78) &&
      !/\b(?:goodwill|denominator|roic|wacc|value\s+spread)\b/i.test(s.text) &&
      /\b(?:balance\s+sheet|debt\s+side|on\s+the\s+debt|debt\s+profile|net\s+debt|leverage|cash\s+cushion|total\s+debt|interest\s+coverage)\b/i.test(
        s.text,
      ),
  )
  const balanceSecondarySent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.22) &&
      s.startFrame <= Math.round(durationInFrames * 0.82) &&
      /\b(?:capital\s+allocation|buyback|share\s+repurchase|dividend|returning\s+cash)\b/i.test(
        s.text,
      ),
  )
  const balanceStart =
    earliestFrame([
      balanceBeat?.localFrom,
      balancePrimarySent?.startFrame ?? balanceSecondarySent?.startFrame,
    ]) ?? Math.round(durationInFrames * 0.36)

  // Phase 3: Capital Allocation & Buyback Speed
  const allocMin = Math.max(balanceStart + 60, Math.round(durationInFrames * 0.45))
  const allocMax = Math.max(allocMin, Math.round(durationInFrames * 0.88))
  const allocBeat = beats.find(
    (bt) =>
      bt.localFrom >= allocMin &&
      bt.localFrom <= allocMax &&
      ((bt.focusTarget ?? '').includes('alloc') ||
        (bt.focusTarget ?? '').includes('buyback') ||
        (bt.focusTarget ?? '').includes('dividend')),
  )
  const allocSent = sentences.find(
    (s) =>
      s.startFrame >= allocMin &&
      s.startFrame <= allocMax &&
      /\b(?:capital\s+allocation|strategic\s+trade[-\s]?off|trade[-\s]?off|buyback|share\s+repurchase|share\s+count|dividend|returning\s+cash|capex|capital\s+expenditure|deploys?\s+(?:cash|capital))\b/i.test(
        s.text,
      ),
  )
  const allocFallback = Math.max(
    allocMin,
    Math.min(
      Math.max(allocMin, durationInFrames - 90),
      balanceStart + Math.round((durationInFrames - balanceStart) * 0.44),
    ),
  )
  const allocationStart = Math.max(
    balanceStart + 60,
    Math.min(
      Math.max(balanceStart + 60, durationInFrames - 60),
      earliestFrame([allocBeat?.localFrom, allocSent?.startFrame]) ?? allocFallback,
    ),
  )

  // Final Summary / Chapter 6 Transition
  const finalMin = Math.min(
    Math.max(allocationStart + 60, Math.round(durationInFrames * 0.80)),
    Math.max(allocationStart + 60, durationInFrames - 40),
  )
  const finalMax = Math.max(finalMin, durationInFrames - 25)
  const finalSent = sentences.find(
    (s) =>
      s.startFrame >= finalMin &&
      s.startFrame <= finalMax &&
      (/\b(?:whether|valuation|implied|5[-\s]?year|five[-\s]?year|price\s+tag|multiple|superior\s+return|next\s+chapter|worth\s+paying|justify|question|compounding\s+equation|overpay|what\s+the\s+market\s+(?:actually\s+)?charges|startling\s+gap|pricing\s+gap)\b/i.test(
        s.text,
      ) ||
        s.text.trim().endsWith('?')),
  )
  const finalFallback = Math.max(
    finalMin,
    Math.min(finalMax, Math.max(allocationStart + 60, durationInFrames - Math.round(11 * DUEL_FPS))),
  )
  const finalSummaryStart = Math.max(
    finalMin,
    Math.min(finalMax, finalSent?.startFrame ?? finalFallback),
  )
  const finalJoined = finalSent
    ? sentences
        .filter((s) => s.startFrame >= finalSent.startFrame)
        .map((s) => s.text.trim())
        .filter(Boolean)
        .join(' ')
        .trim()
    : ''
  const finalSummaryText = finalJoined
    ? finalJoined.length > 195
      ? `${finalJoined.slice(0, 192).replace(/[\s,;:.]+$/, '')}…`
      : finalJoined
    : null

  // Phase 1: ROIC vs WACC Blöcke & Sub-Cues
  const p1Blocks = splitPhaseIntoCompanyBlocks({
    words,
    sentences,
    proseNamesA,
    proseNamesB,
    rootsA,
    rootsB,
    phaseStart: 0,
    phaseEnd: Math.max(60, balanceStart - 1),
  })
  const resolveRoicCues = (range: [number, number]) => {
    const [bStart, bEnd] = range
    const roicStart = bStart
    const lo = Math.min(roicStart + 10, Math.max(roicStart + 10, bEnd - 6))
    const hi = Math.max(lo, bEnd - 5)
    const waccHit = words.find((w) => w.frame >= lo - 2 && w.frame <= hi && /^(?:wacc|hurdle|cost)$/.test(w.norm))
    const spreadHit = words.find((w) => w.frame >= lo - 2 && w.frame <= hi && /^(?:spread|excess|percentage)$/.test(w.norm))
    // Falls "spread" vor "cost of capital" gesprochen wird (z. B. "yielding a massive +129.5 pp spread above its cost of capital"),
    // löse WACC direkt knapp vor dem Spread aus, damit das Badge exakt auf "spread" erscheint.
    if (spreadHit && (!waccHit || spreadHit.frame < waccHit.frame)) {
      const spreadStart = Math.max(roicStart + 14, Math.min(hi, spreadHit.frame))
      const waccStart = Math.max(roicStart + 6, spreadStart - 8)
      return { roicStart, waccStart, spreadStart }
    }
    const waccFallback = Math.min(Math.max(roicStart + 20, bEnd - 15), roicStart + Math.round(4 * DUEL_FPS))
    const waccStart = waccHit
      ? Math.max(roicStart + 10, Math.min(hi, waccHit.frame))
      : findWordCueInBlock(
          words,
          roicStart + 20,
          Math.max(roicStart + 20, bEnd - 12),
          /^(?:wacc|hurdle|cost)$/,
          waccFallback,
        )
    const spreadMin = Math.min(Math.max(waccStart + 15, waccStart), Math.max(waccStart, bEnd - 6))
    const spreadFallback = Math.min(Math.max(spreadMin, bEnd - 6), waccStart + Math.round(2 * DUEL_FPS))
    const spreadStart = findWordCueInBlock(
      words,
      spreadMin,
      Math.max(spreadMin, bEnd - 5),
      /^(?:spread|value|excess|points?|pp|above)$/,
      spreadFallback,
    )
    return { roicStart, waccStart, spreadStart }
  }
  const roicCuesA = resolveRoicCues(p1Blocks.blockA)
  const roicCuesB = resolveRoicCues(p1Blocks.blockB)

  const gwWord = words.find(
    (w) =>
      w.frame < balanceStart &&
      /^(?:goodwill|denominator|intangible|intangibles)$/.test(w.norm),
  )
  let goodwillCalloutFrame: number | null = null
  let goodwillTarget: 'a' | 'b' | null = null
  if (gwWord) {
    const gwSent = sentences.find(
      (s, i) =>
        s.startFrame <= gwWord.frame + 3 &&
        (i === sentences.length - 1 || sentences[i + 1]!.startFrame > gwWord.frame + 3),
    )
    goodwillCalloutFrame =
      gwSent && gwWord.frame - gwSent.startFrame <= Math.round(5 * DUEL_FPS)
        ? Math.max(0, gwSent.startFrame)
        : gwWord.frame
    goodwillTarget =
      gwWord.frame >= p1Blocks.blockB[0] && gwWord.frame <= p1Blocks.blockB[1]
        ? 'b'
        : gwWord.frame >= p1Blocks.blockA[0] && gwWord.frame <= p1Blocks.blockA[1]
          ? 'a'
          : p1Blocks.firstCompany === 'a'
            ? 'b'
            : 'a'
  }

  // Phase 2: Balance Sheet Blöcke & Sub-Cues
  const p2Blocks = splitPhaseIntoCompanyBlocks({
    words,
    sentences,
    proseNamesA,
    proseNamesB,
    rootsA,
    rootsB,
    phaseStart: balanceStart,
    phaseEnd: Math.max(balanceStart + 60, allocationStart - 1),
  })
  const resolveBalanceCues = (range: [number, number]) => {
    const [bStart, bEnd] = range
    const debtStart = bStart
    const span = Math.max(30, bEnd - debtStart)
    const levMin = Math.min(bEnd - 15, debtStart + 24)
    const leverageStart = findWordCueInBlock(
      words,
      levMin,
      Math.max(levMin, bEnd - 10),
      /^(?:ebitda|leverage|turns?|ratio|cushion)$/,
      Math.min(Math.max(levMin, bEnd - 10), debtStart + Math.round(span * 0.50)),
    )
    const covMin = Math.min(Math.max(leverageStart + 15, bEnd - 8), leverageStart + 18)
    const coverageStart = findWordCueInBlock(
      words,
      covMin,
      Math.max(covMin, bEnd - 5),
      /^(?:interest|coverage|cover|times)$/,
      Math.min(Math.max(covMin, bEnd - 5), leverageStart + Math.round((bEnd - leverageStart) * 0.45)),
    )
    return { debtStart, leverageStart, coverageStart }
  }
  const balCuesA = resolveBalanceCues(p2Blocks.blockA)
  const balCuesB = resolveBalanceCues(p2Blocks.blockB)

  // Phase 3: Capital Allocation Blöcke & Sub-Cues
  const p3End = Math.max(allocationStart + 60, finalSummaryStart - 1)
  const p3Blocks = splitPhaseIntoCompanyBlocks({
    words,
    sentences,
    proseNamesA,
    proseNamesB,
    rootsA,
    rootsB,
    phaseStart: allocationStart,
    phaseEnd: p3End,
  })
  const resolveAllocCues = (range: [number, number]) => {
    const [bStart, bEnd] = range
    const span = Math.max(36, bEnd - bStart)
    const divHit = words.find(
      (w) => w.frame >= bStart - 2 && w.frame <= bEnd && /^(?:dividend|dividends|yield|payout)$/.test(w.norm),
    )
    const buyHit = words.find(
      (w) =>
        w.frame >= bStart - 2 &&
        w.frame <= bEnd &&
        /^(?:buyback|buybacks|repurchase|repurchases|retired|retires|share|shares|shrink|shrinks|reduction|dilution|flat)$/.test(
          w.norm,
        ),
    )
    // Falls das Skript direkt mit Share Count / Buybacks startet (ohne Dividende vorher zu nennen),
    // schalte Annual Share Count Δ sofort auf das gesprochene Wort frei statt es 8s zu verzögern.
    if (buyHit && (!divHit || buyHit.frame < divHit.frame)) {
      const buybackStart = Math.max(bStart + 4, Math.min(bEnd - 5, buyHit.frame))
      const capexStart = Math.min(bEnd - 4, buybackStart + 18)
      const divStart = divHit
        ? Math.max(bStart + 10, Math.min(bEnd - 4, divHit.frame))
        : Math.min(bEnd - 4, buybackStart + 32)
      return { capexStart, divStart, buybackStart }
    }
    const capexStart = findWordCueInBlock(
      words,
      bStart,
      Math.max(bStart, bEnd - 24),
      /^(?:capex|capital|expenditures?|spends?|invests?)$/,
      bStart,
    )
    const divMin = Math.min(Math.max(capexStart + 18, bEnd - 16), capexStart + 20)
    const divStart = findWordCueInBlock(
      words,
      divMin,
      Math.max(divMin, bEnd - 14),
      /^(?:dividend|dividends|yield|payout)$/,
      Math.min(Math.max(divMin, bEnd - 14), capexStart + Math.round(span * 0.34)),
    )
    const buyMin = Math.min(Math.max(divStart + 18, bEnd - 6), divStart + 18)
    const buybackStart = findWordCueInBlock(
      words,
      buyMin,
      Math.max(buyMin, bEnd - 5),
      /^(?:buyback|buybacks|repurchase|repurchases|retired|retires|share|shares|shrink|reduction)$/,
      Math.min(Math.max(buyMin, bEnd - 5), divStart + Math.round((bEnd - divStart) * 0.45)),
    )
    return { capexStart, divStart, buybackStart }
  }
  const allocCuesA = resolveAllocCues(p3Blocks.blockA)
  const allocCuesB = resolveAllocCues(p3Blocks.blockB)

  const blockHasSlowedValuation = (range: [number, number]) =>
    sentences
      .filter((s) => s.startFrame >= range[0] - 3 && s.startFrame <= range[1])
      .some((s) => /\b(?:valuation|richer|expensive|multiple|slowed|paced\s+by)\b/i.test(s.text))
  const slowedValuationNoteTarget: 'a' | 'b' | null = blockHasSlowedValuation(p3Blocks.blockA)
    ? 'a'
    : blockHasSlowedValuation(p3Blocks.blockB)
      ? 'b'
      : null

  const activeCompanyAt = (frame: number, beatFocus: string): 'a' | 'b' | 'both' => {
    const f = beatFocus.toLowerCase()
    if (f.includes('roic_a') || f.includes('ticker_a')) return 'a'
    if (f.includes('roic_b') || f.includes('ticker_b')) return 'b'

    const curSent = sentenceAtFrame(sentences, frame)
    if (!curSent) return 'both'
    const hasA = mentionsCompany(curSent.text, proseNamesA)
    const hasB = mentionsCompany(curSent.text, proseNamesB)
    if (hasA && !hasB && isCompanyLeadInSentence(curSent.text, proseNamesA, proseNamesB)) return 'a'
    if (hasB && !hasA && isCompanyLeadInSentence(curSent.text, proseNamesB, proseNamesA)) return 'b'
    return 'both'
  }

  return {
    balanceStart,
    allocationStart,
    finalSummaryStart,
    finalSummaryText,
    phaseAt: (frame: number) =>
      frame >= allocationStart ? 'allocation' : frame >= balanceStart ? 'balance' : 'roic',
    showBalanceAt: (frame: number) => frame >= balanceStart,
    activeCompanyAt,
    roicStartA: roicCuesA.roicStart,
    waccStartA: roicCuesA.waccStart,
    spreadStartA: roicCuesA.spreadStart,
    roicStartB: roicCuesB.roicStart,
    waccStartB: roicCuesB.waccStart,
    spreadStartB: roicCuesB.spreadStart,
    goodwillCalloutFrame,
    goodwillTarget,
    debtStartA: balCuesA.debtStart,
    leverageStartA: balCuesA.leverageStart,
    coverageStartA: balCuesA.coverageStart,
    debtStartB: balCuesB.debtStart,
    leverageStartB: balCuesB.leverageStart,
    coverageStartB: balCuesB.coverageStart,
    allocCapexStartA: allocCuesA.capexStart,
    allocDivStartA: allocCuesA.divStart,
    allocBuybackStartA: allocCuesA.buybackStart,
    allocCapexStartB: allocCuesB.capexStart,
    allocDivStartB: allocCuesB.divStart,
    allocBuybackStartB: allocCuesB.buybackStart,
    slowedValuationNoteTarget,
  }
}

// ---------------------------------------------------------------------------
// Kapitel 6: Valuation & 5-Year Return Corridor
// ---------------------------------------------------------------------------

export type Ch06ValuationBeat = {
  startFrame: number
  company: 'a' | 'b' | 'both'
  kicker: string
  headline: string
}

export type Ch06SyncPlan = {
  evStart: number | null
  impliedStart: number
  useEvAt: (frame: number, beatFocus: string) => boolean
  showImpliedAt: (frame: number) => boolean
  // Phase A: Forward P/E per-company reveals
  peStartA: number
  peCurA: number
  peBadgeA: number
  peStartB: number
  peCurB: number
  peBadgeB: number
  // Phase B: EV/EBITDA per-company reveals
  evStartA: number
  evCurA: number
  evBadgeA: number
  evStartB: number
  evCurB: number
  evBadgeB: number
  // Phase C: Trade-off overview -> Implied 5Y -> Base/Bull -> Ch07 Outro
  tradeoffCompareStart: number
  impliedStartA: number
  impliedBullStartA: number
  impliedStartB: number
  impliedBullStartB: number
  overviewOutroStart: number
  /** Voice-synchronisierte Story-Beats für die untere Bühne vor `impliedStart` (beseitigt Leer-Raum). */
  valuationBeats: Ch06ValuationBeat[]
}

export function computeCh06SyncPlan(opts: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
}): Ch06SyncPlan {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)
  const rawCh06 = plan.chapters.find((c) => c.id === 'ch06_valuation_corridor')
  const cuts = rawCh06 ? detectAudioStutterCutsMs(rawCh06) : []
  const ch06 =
    rawCh06 && cuts.length > 0
      ? { ...rawCh06, wordTimings: adjustWordTimingsForCuts(rawCh06.wordTimings, cuts) }
      : rawCh06
  const sentences = ch06 ? splitSentencesWithFrames(ch06, durationInFrames, tempo) : []
  const words = buildCh04TimedWords(ch06, durationInFrames, tempo)
  const proseNamesA = buildProseCompanyNames(plan.comparison.companyA)
  const proseNamesB = buildProseCompanyNames(plan.comparison.companyB)
  const rootsA = buildCompanyWordRoots(plan.comparison.companyA)
  const rootsB = buildCompanyWordRoots(plan.comparison.companyB)

  const evBeat = beats.find(
    (bt) =>
      bt.localFrom >= Math.round(durationInFrames * 0.22) &&
      ((bt.focusTarget ?? '').includes('ev_ebitda') || (bt.focusTarget ?? '').includes('ev')),
  )
  // Kombisätze ("4x forward P/E and 3.3x EV/EBITDA") dürfen das ganze Kapitel NICHT zu früh auf EV/EBITDA umschalten.
  const evSent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.12) &&
      s.startFrame <= Math.round(durationInFrames * 0.80) &&
      /\b(?:ev\s*\/\s*ebitda|ev[-\s]to[-\s]ebitda|enterprise\s+value|ebitda\s+multiple)\b/i.test(
        s.text,
      ) &&
      !/\b(?:forward\s+p(?:\s*\/\s*|\s+to\s+)e|forward\s+earnings)\b/i.test(s.text),
  )
  const evStart = earliestFrame([evBeat?.localFrom, evSent?.startFrame])

  const impliedBeat = beats.find(
    (bt) =>
      bt.visualType === 'implied_cagr_5y' || (bt.focusTarget ?? '').includes('implied'),
  )
  const impliedSent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.35) &&
      s.startFrame <= Math.round(durationInFrames * 0.88) &&
      /\b(?:implied|five[-\s]year\s+(?:return|cagr|total\s+return)|5[-\s]year\s+(?:return|cagr|total\s+return)|translat(?:e|ing)\s+these|exit\s+multiple|base\s+case|bull\s+case|forward\s+return)\b/i.test(
        s.text,
      ),
  )
  const impliedStart =
    earliestFrame([impliedBeat?.localFrom, impliedSent?.startFrame]) ??
    Math.round(durationInFrames * 0.62)

  // Trade-off-Vergleich (On one hand / Yet the catch...) zwischen EV/EBITDA und Implied 5Y
  const tradeoffMin = Math.max((evStart ?? 0) + 45, Math.round(durationInFrames * 0.40))
  const tradeoffMax = Math.max(tradeoffMin, impliedStart - 15)
  const tradeoffSent = sentences.find(
    (s) =>
      s.startFrame >= tradeoffMin &&
      s.startFrame <= tradeoffMax &&
      /\b(?:on\s+one\s+hand|trade[-\s]?off|yet\s+the\s+catch|deeper\s+(?:percentage\s+)?discount|comparing\s+both|side\s+by\s+side)\b/i.test(
        s.text,
      ),
  )
  const tradeoffCompareStart = tradeoffSent?.startFrame ?? impliedStart

  const resolveMultipleCues = (range: [number, number]) => {
    const [bStart, bEnd] = range
    const medAt = bStart
    const curMin = Math.min(Math.max(medAt + 14, bEnd - 16), medAt + 18)
    const curFallback = Math.min(Math.max(curMin, bEnd - 14), medAt + 24)
    const curAt = findWordCueInBlock(
      words,
      curMin,
      Math.max(curMin, bEnd - 10),
      /^(?:multiple|current|currently|now|stands|trades|commands|around|at|times)$/,
      curFallback,
    )
    const badgeMin = Math.min(Math.max(curAt + 12, bEnd - 6), curAt + 15)
    const badgeFallback = Math.min(Math.max(badgeMin, bEnd - 6), curAt + 24)
    const badgeAt = findWordCueInBlock(
      words,
      badgeMin,
      Math.max(badgeMin, bEnd - 5),
      /^(?:discount|premium|below|above|beneath|representing|sitting|cheaper|richer|aligned)$/,
      badgeFallback,
    )
    return { medAt, curAt, badgeAt }
  }

  // Phase A: Forward P/E (0 .. (evStart ?? tradeoffCompareStart) - 1)
  const peWindowEnd = Math.max(60, (evStart ?? tradeoffCompareStart) - 1)
  const peBlocks = splitPhaseIntoCompanyBlocks({
    words,
    sentences,
    proseNamesA,
    proseNamesB,
    rootsA,
    rootsB,
    phaseStart: 0,
    phaseEnd: peWindowEnd,
  })
  const peCuesA = resolveMultipleCues(peBlocks.blockA)
  const peCuesB = resolveMultipleCues(peBlocks.blockB)

  // Phase B: EV/EBITDA (evStart .. tradeoffCompareStart - 1)
  const evWindowStart = evStart ?? Math.round(peWindowEnd * 0.5)
  const evWindowEnd = Math.max(evWindowStart + 45, tradeoffCompareStart - 1)
  const evBlocks = splitPhaseIntoCompanyBlocks({
    words,
    sentences,
    proseNamesA,
    proseNamesB,
    rootsA,
    rootsB,
    phaseStart: evWindowStart,
    phaseEnd: evWindowEnd,
  })
  const evCuesA = resolveMultipleCues(evBlocks.blockA)
  const evCuesB = resolveMultipleCues(evBlocks.blockB)

  // Phase C: Implied 5Y Container -> Company A/B Base & Bull -> Ch07 Overview Outro
  const outroMin = Math.min(
    Math.max(impliedStart + 60, Math.round(durationInFrames * 0.84)),
    Math.max(impliedStart + 60, durationInFrames - 40),
  )
  const outroMax = Math.max(outroMin, durationInFrames - 25)
  const outroSent = sentences.find(
    (s) =>
      s.startFrame >= outroMin &&
      s.startFrame <= outroMax &&
      /\b(?:final\s+scorecard|all\s+five\s+categories|five\s+categories|bringing\s+(?:it|all)|next\s+chapter|final\s+verdict|valuation\s+math\s+favor|puts?\s+(?:the\s+)?final)\b/i.test(
        s.text,
      ),
  )
  const outroFallback = Math.max(
    outroMin,
    Math.min(outroMax, Math.max(impliedStart + 60, durationInFrames - Math.round(11 * DUEL_FPS))),
  )
  const overviewOutroStart = Math.max(
    outroMin,
    Math.min(outroMax, outroSent?.startFrame ?? outroFallback),
  )

  const impliedBlocks = splitPhaseIntoCompanyBlocks({
    words,
    sentences,
    proseNamesA,
    proseNamesB,
    rootsA,
    rootsB,
    phaseStart: impliedStart,
    phaseEnd: Math.max(impliedStart + 45, overviewOutroStart - 1),
  })
  const resolveImpliedCues = (range: [number, number]) => {
    const [bStart, bEnd] = range
    const bullMin = Math.min(Math.max(bStart + 20, bEnd - 10), bStart + 24)
    const bullFallback = Math.min(
      Math.max(bullMin, bEnd - 8),
      bStart + Math.round((bEnd - bStart) * 0.48),
    )
    const bullStart = findWordCueInBlock(
      words,
      bullMin,
      Math.max(bullMin, bEnd - 6),
      /^(?:bull|expanding|expands|stretches|upside|reaches)$/,
      bullFallback,
    )
    return { baseStart: bStart, bullStart }
  }
  const impCuesA = resolveImpliedCues(impliedBlocks.blockA)
  const impCuesB = resolveImpliedCues(impliedBlocks.blockB)

  const useEvAt = (frame: number, beatFocus: string): boolean => {
    const f = beatFocus.toLowerCase()
    if (evStart != null && frame >= evStart) {
      const laterForwardBeat = beats.find(
        (b) =>
          b.localFrom > evStart + 15 &&
          frame >= b.localFrom &&
          frame < b.localTo &&
          (b.focusTarget ?? '').toLowerCase().includes('forward_pe'),
      )
      if (laterForwardBeat) return false
      return true
    }
    return f.includes('ev_ebitda')
  }

  // Deterministische Story-Beats für den unteren Bereich vor `impliedStart` (verhindert 60–86s leeren Raum)
  const valuationBeats: Ch06ValuationBeat[] = []
  let runningCo: 'a' | 'b' | 'both' = 'both'
  const preImpliedSents = sentences.filter((s) => s.startFrame < Math.max(0, impliedStart - 15))
  for (const s of preImpliedSents) {
    const txt = s.text.trim()
    if (txt.length < 18) continue
    const hasA = mentionsCompany(txt, proseNamesA)
    const hasB = mentionsCompany(txt, proseNamesB)
    let co: 'a' | 'b' | 'both' = runningCo
    if (hasA && !hasB) co = 'a'
    else if (hasB && !hasA) co = 'b'
    else if (hasA && hasB) co = 'both'
    runningCo = co

    let kicker = 'VALUATION PUZZLE'
    if (/\b(?:remember|cycle|peak[-\s]cycle|glut|free\s+lunch|how\s+memory|inventory)\b/i.test(txt)) {
      kicker = 'CYCLE REALITY CHECK'
    } else if (/\b(?:historical|median|zero[-\s]rate|distorted|do\s+not\s+expect|law[-\s]of[-\s]large|hyper[-\s]growth)\b/i.test(txt)) {
      kicker = 'HISTORICAL CONTEXT'
    } else if (/\b(?:must\s+absorb|to\s+work|merely\s+need|sustain|upgrade\s+cycle|operationally)\b/i.test(txt)) {
      kicker = 'WHAT MUST GO RIGHT'
    } else if (/\b(?:trades?\s+at|sits?\s+at|commands?|multiple|forward\s+p|ev\s*\/\s*ebitda|discount|premium)\b/i.test(txt)) {
      kicker = 'MULTIPLE CHECK'
    }

    // Sehr kurze Übergangssätze (< 48 Zeichen) an vorherigen Beat nur nicht doppeln, sondern bei > 90f Abstand als Beat behalten
    const prev = valuationBeats[valuationBeats.length - 1]
    if (prev && s.startFrame - prev.startFrame < 90 && txt.length < 52) continue
    valuationBeats.push({
      startFrame: s.startFrame,
      company: co,
      kicker,
      headline: txt,
    })
  }

  return {
    evStart,
    impliedStart,
    useEvAt,
    showImpliedAt: (frame: number) => frame >= impliedStart,
    peStartA: peCuesA.medAt,
    peCurA: peCuesA.curAt,
    peBadgeA: peCuesA.badgeAt,
    peStartB: peCuesB.medAt,
    peCurB: peCuesB.curAt,
    peBadgeB: peCuesB.badgeAt,
    evStartA: evCuesA.medAt,
    evCurA: evCuesA.curAt,
    evBadgeA: evCuesA.badgeAt,
    evStartB: evCuesB.medAt,
    evCurB: evCuesB.curAt,
    evBadgeB: evCuesB.badgeAt,
    tradeoffCompareStart,
    impliedStartA: impCuesA.baseStart,
    impliedBullStartA: impCuesA.bullStart,
    impliedStartB: impCuesB.baseStart,
    impliedBullStartB: impCuesB.bullStart,
    overviewOutroStart,
    valuationBeats,
  }
}

// ---------------------------------------------------------------------------
// Kapitel 7: Dual Scorecard & Final Verdict
// ---------------------------------------------------------------------------

export type Ch07CategoryReveal = {
  id: DuelScoreCategoryId
  revealA: number
  revealB: number
}

export type Ch07SyncPlan = {
  guardrailsStart: number
  showGuardrailsAt: (frame: number) => boolean
  activeCompanyAt: (frame: number, beatFocus: string) => 'a' | 'b' | 'both'
  categoryReveals: Ch07CategoryReveal[]
  totalRevealStart: number
  fitStartA: number
  holdsIfStartA: number
  exitTriggerStartA: number
  fitStartB: number
  holdsIfStartB: number
  exitTriggerStartB: number
  disclosureStart: number | null
  /** Optionaler 2. Akt (Core Risk & Vulnerability Spotlight) zwischen früher Scorecard und Choose-If-Guardrails. */
  riskSpotlightStart: number | null
  riskSpotlightA: number | null
  riskSpotlightB: number | null
  riskTextA: string | null
  riskTextB: string | null
}

const CH07_DISCLOSURE_RE =
  /\b(?:disclosure|hold(?:s)?\s+(?:no\s+)?(?:direct\s+)?shares|not\s+financial\s+advice|research\s+purposes|disclaimer|own(?:s)?\s+(?:no\s+)?shares|personal\s+buy\s+or\s+sell|buy\s+or\s+sell\s+recommendation|investment\s+advice)\b/i

const CH07_CATEGORY_SPECS: { id: DuelScoreCategoryId; re: RegExp }[] = [
  {
    id: 'moat',
    re: /\b(?:moat|competitive\s+advantage|pricing\s+power|switching\s+costs?|barriers?|category\s+one|first\s+category)\b/i,
  },
  {
    id: 'growth',
    re: /\b(?:growth|revenue\s+and\s+eps|compounding|cagr|expansion|consensus|category\s+two|second\s+category)\b/i,
  },
  {
    id: 'profitability',
    re: /\b(?:profitability|margin|margins|free\s+cash\s+flow|\bfcf\b|cash\s+conversion|earnings\s+quality|category\s+three|third\s+category)\b/i,
  },
  {
    id: 'capital',
    re: /\b(?:capital\s+efficiency|balance\s+sheet|roic|wacc|leverage|buybacks?|share\s+reduction|category\s+four|fourth\s+category)\b/i,
  },
  {
    id: 'valuation',
    re: /\b(?:valuation|multiple|forward\s+p\/?e|ev\s*\/?\s*ebitda|implied\s+return|entry\s+price|category\s+five|fifth\s+category|last\s+category)\b/i,
  },
]

export function computeCh07SyncPlan(opts: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
}): Ch07SyncPlan {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)
  const rawCh07 = plan.chapters.find((c) => c.id === 'ch07_scorecard_verdict')
  const cuts = rawCh07 ? detectAudioStutterCutsMs(rawCh07) : []
  const ch07 =
    rawCh07 && cuts.length > 0
      ? { ...rawCh07, wordTimings: adjustWordTimingsForCuts(rawCh07.wordTimings, cuts) }
      : rawCh07
  const sentences = ch07 ? splitSentencesWithFrames(ch07, durationInFrames, tempo) : []
  const words = buildCh04TimedWords(ch07, durationInFrames, tempo)

  const guardrailsBeat = beats.find(
    (bt) =>
      bt.visualType === 'investor_fit_guardrails' ||
      (bt.focusTarget ?? '').includes('choose') ||
      (bt.focusTarget ?? '').includes('guardrail'),
  )
  const guardrailsSent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.25) &&
      s.startFrame <= Math.round(durationInFrames * 0.85) &&
      /\b(?:investor\s+fit|choose\s+|who\s+should|which\s+stock\s+fits|final\s+verdict|guardrail|thesis\s+holds|exit\s+trigger|belongs\s+in\s+your\s+portfolio)\b/i.test(
        s.text,
      ),
  )
  const guardrailsStart =
    earliestFrame([guardrailsBeat?.localFrom, guardrailsSent?.startFrame]) ??
    Math.round(durationInFrames * 0.48)

  const proseNamesA = buildProseCompanyNames(plan.comparison.companyA)
  const proseNamesB = buildProseCompanyNames(plan.comparison.companyB)
  const rootsA = buildCompanyWordRoots(plan.comparison.companyA)
  const rootsB = buildCompanyWordRoots(plan.comparison.companyB)
  const patA = proseNamesA.map(escapeRe).join('|')
  const patB = proseNamesB.map(escapeRe).join('|')
  const chooseARe = patA ? new RegExp(`\\bchoose\\s+(?:${patA})\\b`, 'i') : null
  const chooseBRe = patB ? new RegExp(`\\bchoose\\s+(?:${patB})\\b`, 'i') : null

  // Teil A: Kategorie-für-Kategorie & Firma-für-Firma im Scorecard-Fenster [0 .. partAEnd]
  // Prüfe vorab auf optionalen 2. Akt ("Core Risk & Vulnerability Spotlight") bei früher Gesamt-Zusammenfassung + langem Risiko-Block
  const earlyScoreSent = sentences.find(
    (s) =>
      s.startFrame <= Math.round(guardrailsStart * 0.35) &&
      /\b(?:pulls?\s+ahead|edges?\s+out|\d{2}\s+(?:to|over)\s+\d{2}|out\s+of\s+100)\b/i.test(s.text),
  )
  const riskTransitionSent =
    earlyScoreSent && guardrailsStart - earlyScoreSent.startFrame >= 540
      ? sentences.find(
          (s) =>
            s.startFrame > earlyScoreSent.startFrame &&
            s.startFrame <= guardrailsStart - 300 &&
            /\b(?:vulnerabilit|core\s+risk|live\s+bet|spending\s+fatigue|digestion\s+pause|fixed\s+fab|crushes?\s+margins?|top\s+risk)\b/i.test(
              s.text,
            ),
        )
      : undefined

  const riskSpotlightStart = riskTransitionSent ? riskTransitionSent.startFrame : null
  const partAEnd = riskSpotlightStart != null ? Math.max(120, riskSpotlightStart - 1) : guardrailsStart

  let riskSpotlightA: number | null = null
  let riskSpotlightB: number | null = null
  let riskTextA: string | null = null
  let riskTextB: string | null = null
  if (riskSpotlightStart != null) {
    const rBlocks = splitPhaseIntoCompanyBlocks({
      words,
      sentences,
      proseNamesA,
      proseNamesB,
      rootsA,
      rootsB,
      phaseStart: riskSpotlightStart,
      phaseEnd: Math.max(riskSpotlightStart + 60, guardrailsStart - 1),
    })
    riskSpotlightA = rBlocks.blockA[0]
    riskSpotlightB = rBlocks.blockB[0]
    const joinBlockText = (range: [number, number]) =>
      sentences
        .filter((s) => s.startFrame >= range[0] - 3 && s.startFrame <= range[1])
        .map((s) => s.text.trim())
        .filter(Boolean)
        .join(' ')
        .trim() || null
    riskTextA = joinBlockText(rBlocks.blockA)
    riskTextB = joinBlockText(rBlocks.blockB)
  }

  const totalMin = Math.round(partAEnd * 0.55)
  const totalMax = Math.max(totalMin, partAEnd - 18)
  const totalSent = sentences.find(
    (s) =>
      s.startFrame >= totalMin &&
      s.startFrame <= totalMax &&
      /\b(?:total|overall|final\s+score|adds?\s+up|tall(?:y|ies)|out\s+of\s+100|edges?\s+out|takes?\s+the\s+(?:crown|win|lead|verdict)|wins?\s+the\s+(?:duel|scorecard)|final\s+scorecard)\b/i.test(
        s.text,
      ),
  )
  const totalFallback = Math.max(
    Math.round(partAEnd * 0.65),
    partAEnd - Math.round(7 * DUEL_FPS),
  )
  const totalRevealRaw = Math.max(
    60,
    Math.min(partAEnd - 15, totalSent?.startFrame ?? totalFallback),
  )
  const hasIntroSent =
    sentences.length >= 3 &&
    /\b(?:bring|all\s+five|100[-\s]?point|final\s+scorecard|tally|categories)\b/i.test(
      sentences[0]!.text,
    )
  const catFloorStart =
    hasIntroSent && sentences[1] && sentences[1]!.startFrame < totalRevealRaw - 60
      ? sentences[1]!.startFrame
      : Math.min(Math.round(totalRevealRaw * 0.1), 90)
  const catCeiling = Math.max(catFloorStart + 60, partAEnd - 36)

  const matchedCatFrames: (number | null)[] = []
  let catCursor = catFloorStart
  for (const spec of CH07_CATEGORY_SPECS) {
    const found = sentences.find(
      (s) => s.startFrame >= catCursor - 18 && s.startFrame < catCeiling && spec.re.test(s.text),
    )
    if (found) {
      const f = Math.max(catCursor, found.startFrame)
      matchedCatFrames.push(f)
      catCursor = Math.min(catCeiling, f + 14)
    } else {
      matchedCatFrames.push(null)
    }
  }

  // Lückenlose monotone Kategorie-Fenster zwischen catFloorStart und catCeiling (nie nach totalRevealStart abdriften)
  const catStarts: number[] = new Array(CH07_CATEGORY_SPECS.length).fill(catFloorStart)
  const catEndTarget = Math.min(catCeiling, Math.max(totalRevealRaw - 12, catFloorStart + 60))
  for (let i = 0; i < CH07_CATEGORY_SPECS.length; i++) {
    if (matchedCatFrames[i] != null) {
      catStarts[i] = Math.max(
        i === 0 ? catFloorStart : catStarts[i - 1]! + 14,
        Math.min(catCeiling, matchedCatFrames[i]!),
      )
    } else {
      let prevIdx = i - 1
      while (prevIdx >= 0 && matchedCatFrames[prevIdx] == null) prevIdx--
      let nextIdx = i + 1
      while (nextIdx < CH07_CATEGORY_SPECS.length && matchedCatFrames[nextIdx] == null) nextIdx++
      const prevVal = prevIdx >= 0 ? catStarts[prevIdx]! : catFloorStart
      const nextVal = nextIdx < CH07_CATEGORY_SPECS.length ? matchedCatFrames[nextIdx]! : catEndTarget
      const steps = nextIdx - Math.max(-1, prevIdx)
      const pos = i - Math.max(-1, prevIdx)
      const interp = Math.round(prevVal + ((nextVal - prevVal) * pos) / Math.max(1, steps))
      catStarts[i] = Math.max(
        i === 0 ? catFloorStart : catStarts[i - 1]! + 14,
        Math.min(catCeiling, interp),
      )
    }
  }

  const maxAllowedCatReveal = Math.max(catFloorStart + 24, partAEnd - 24)
  const categoryReveals: Ch07CategoryReveal[] = CH07_CATEGORY_SPECS.map((spec, idx) => {
    const wStart = Math.min(maxAllowedCatReveal - 4, catStarts[idx]!)
    const wEnd =
      idx < CH07_CATEGORY_SPECS.length - 1
        ? Math.max(wStart + 10, Math.min(maxAllowedCatReveal, catStarts[idx + 1]! - 1))
        : Math.max(wStart + 10, Math.min(maxAllowedCatReveal, Math.max(totalRevealRaw - 1, wStart + 18)))
    const pair = resolvePairWindowFrames({
      words,
      sentences,
      rootsA,
      rootsB,
      windowStart: wStart,
      windowEnd: wEnd,
      fallbackA: wStart,
      fallbackB: Math.min(wEnd, wStart + 12),
    })
    const catA = plan.comparison.companyA.scorecard100.categories.find((c) => c.id === spec.id)
    const catB = plan.comparison.companyB.scorecard100.categories.find((c) => c.id === spec.id)
    const windowText = sentences
      .filter((s) => s.startFrame >= wStart - 3 && s.startFrame <= wEnd)
      .map((s) => s.text)
      .join(' ')
    const hasKnownUnequalScore = catA != null && catB != null && catA.score !== catB.score
    const hasTieWord =
      !/\b(?:break(?:s|ing)?\s+the\s+tie|tie[-\s]?breaker|no\s+tie)\b/i.test(windowText) &&
      /\b(?:tie|tied|deadlock|deadlocked|apiece|even|identical|both\s+(?:earn|score|finish|land))\b/i.test(
        windowText,
      )
    const isTieRow =
      (catA != null && catB != null && catA.score === catB.score) ||
      (!hasKnownUnequalScore && hasTieWord)
    if (isTieRow) {
      const simFrame = Math.min(maxAllowedCatReveal, Math.min(pair.frameA, pair.frameB))
      return {
        id: spec.id,
        revealA: simFrame,
        revealB: simFrame,
      }
    }
    return {
      id: spec.id,
      revealA: Math.min(maxAllowedCatReveal, pair.frameA),
      revealB: Math.min(maxAllowedCatReveal, pair.frameB),
    }
  })

  const maxCatReveal = categoryReveals.reduce(
    (mx, r) => Math.max(mx, r.revealA, r.revealB),
    catFloorStart,
  )
  // Garantiert: ? / 100 bleibt verborgen, bis alle 5 Kategorie-Zeilen enthüllt sind
  const totalRevealStart = Math.min(
    partAEnd - 12,
    Math.max(totalRevealRaw, maxCatReveal + 10),
  )

  // Teil B: Investor Fit & Guardrails [guardrailsStart .. durationInFrames]
  const discSent = sentences.find(
    (s) => s.startFrame >= guardrailsStart + 30 && CH07_DISCLOSURE_RE.test(s.text),
  )
  const disclosureStart = discSent?.startFrame ?? null
  const partBEnd = Math.max(guardrailsStart + 60, (disclosureStart ?? durationInFrames) - 1)

  // Bevorzugt explizite "Choose <Company>"-Sätze, sonst allgemeines Phase-Splitting
  const chooseSentA = chooseARe
    ? sentences.find(
        (s) => s.startFrame >= guardrailsStart && s.startFrame <= partBEnd && chooseARe.test(s.text) && !chooseBRe?.test(s.text),
      )
    : undefined
  const chooseSentB = chooseBRe
    ? sentences.find(
        (s) => s.startFrame >= guardrailsStart && s.startFrame <= partBEnd && chooseBRe.test(s.text) && !chooseARe?.test(s.text),
      )
    : undefined

  let blockA: [number, number]
  let blockB: [number, number]
  if (chooseSentA && chooseSentB && chooseSentA.index !== chooseSentB.index) {
    if (chooseSentA.startFrame <= chooseSentB.startFrame) {
      blockA = [chooseSentA.startFrame, Math.max(chooseSentA.startFrame + 30, chooseSentB.startFrame - 1)]
      blockB = [chooseSentB.startFrame, partBEnd]
    } else {
      blockB = [chooseSentB.startFrame, Math.max(chooseSentB.startFrame + 30, chooseSentA.startFrame - 1)]
      blockA = [chooseSentA.startFrame, partBEnd]
    }
  } else {
    const splitB = splitPhaseIntoCompanyBlocks({
      words,
      sentences,
      proseNamesA,
      proseNamesB,
      rootsA,
      rootsB,
      phaseStart: guardrailsStart,
      phaseEnd: partBEnd,
    })
    blockA = splitB.blockA
    blockB = splitB.blockB
  }

  const resolveGuardrailCues = (range: [number, number]) => {
    const [bStart, bEnd] = range
    const fitStart = bStart
    const span = Math.max(36, bEnd - bStart)
    const holdsMin = Math.min(Math.max(fitStart + 20, bEnd - 18), fitStart + 24)
    const holdsIfStart = findWordCueInBlock(
      words,
      holdsMin,
      Math.max(holdsMin, bEnd - 16),
      /^(?:guardrail|guardrails|holds?|valid|intact|thesis|stays?|long|remains?|defend|above|exceeds?)$/,
      Math.min(Math.max(holdsMin, bEnd - 16), fitStart + Math.round(span * 0.36)),
    )
    const exitMin = Math.min(Math.max(holdsIfStart + 18, bEnd - 8), holdsIfStart + 20)
    const exitTriggerStart = findWordCueInBlock(
      words,
      exitMin,
      Math.max(exitMin, bEnd - 6),
      /^(?:exit|trigger|break|breaks|review|sell|warning|risk|below|falls?|drops?|slips?|under|aside|compress|slows?|erodes?)$/,
      Math.min(Math.max(exitMin, bEnd - 6), holdsIfStart + Math.round((bEnd - holdsIfStart) * 0.48)),
    )
    return { fitStart, holdsIfStart, exitTriggerStart }
  }
  const guardA = resolveGuardrailCues(blockA)
  const guardB = resolveGuardrailCues(blockB)

  const activeCompanyAt = (frame: number, beatFocus: string): 'a' | 'b' | 'both' => {
    const curSent = sentenceAtFrame(sentences, frame)
    if (curSent && CH07_DISCLOSURE_RE.test(curSent.text)) {
      return 'both'
    }

    if (frame >= guardrailsStart && curSent) {
      const hasA = mentionsCompany(curSent.text, proseNamesA)
      const hasB = mentionsCompany(curSent.text, proseNamesB)
      if (chooseARe?.test(curSent.text) && !chooseBRe?.test(curSent.text)) return 'a'
      if (chooseBRe?.test(curSent.text) && !chooseARe?.test(curSent.text)) return 'b'
      if (hasA && !hasB && isCompanyLeadInSentence(curSent.text, proseNamesA, proseNamesB)) return 'a'
      if (hasB && !hasA && isCompanyLeadInSentence(curSent.text, proseNamesB, proseNamesA)) return 'b'
    }

    const f = beatFocus.toLowerCase()
    if (f.includes('choose_a') || f.includes('ticker_a')) return 'a'
    if (f.includes('choose_b') || f.includes('ticker_b')) return 'b'
    return 'both'
  }

  return {
    guardrailsStart,
    showGuardrailsAt: (frame: number) => frame >= guardrailsStart,
    activeCompanyAt,
    categoryReveals,
    totalRevealStart,
    fitStartA: guardA.fitStart,
    holdsIfStartA: guardA.holdsIfStart,
    exitTriggerStartA: guardA.exitTriggerStart,
    fitStartB: guardB.fitStart,
    holdsIfStartB: guardB.holdsIfStart,
    exitTriggerStartB: guardB.exitTriggerStart,
    disclosureStart,
    riskSpotlightStart,
    riskSpotlightA,
    riskSpotlightB,
    riskTextA,
    riskTextB,
  }
}

export type Ch07KpiBadge = {
  value: string
  label: string
}

/**
 * Zerlegt `thesisHoldsIf` oder `exitTriggerIf` in 1–3 knackige, mobil lesbare Bullet-Points.
 */
export function buildGuardrailBullets(text: string | null | undefined): string[] {
  const raw = (text ?? '').replace(/\s+/g, ' ').trim()
  if (!raw) return []

  let safe = raw
  for (const [re, token] of FORENSIC_ABBREV_MAP) {
    safe = safe.replace(re, token)
  }
  const restore = (s: string) =>
    s
      .replace(/\u0000/g, '.')
      .replace(/\.+$/, '')
      .trim()

  const primary = safe
    .split(/\s*[;|]\s*|\s+\+\s+|(?<=[.!?])\s+(?=[A-Z0-9$€£])/)
    .map(restore)
    .filter((p) => p.length > 0)

  const out: string[] = []
  for (const seg of primary) {
    if (seg.length >= 26) {
      const conjMatch =
        seg.match(/^(.{10,}?)(?:,\s+(?:while|whereas|and|or)\s+|\s+(?:and|or)\s+)(.{10,})$/i)
      if (conjMatch) {
        const left = restore(conjMatch[1]!)
        const right = restore(conjMatch[2]!)
        if (left.length >= 10 && right.length >= 10) {
          out.push(left.charAt(0).toUpperCase() + left.slice(1))
          out.push(right.charAt(0).toUpperCase() + right.slice(1))
          continue
        }
      }
    }
    out.push(seg.charAt(0).toUpperCase() + seg.slice(1))
  }

  return out.slice(0, 3)
}

function compactSegTitle(name: string): string {
  const cleaned = name
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\bValue[- ]Added Services\b/i, 'VAS')
    .replace(/\bInternational transaction\b/i, 'Cross-Border')
    .trim()
  return cleaned.length > 22 ? cleaned.split(/\s+/).slice(0, 2).join(' ') : cleaned
}

/**
 * Liefert dynamisch 2 verifizierte High-Impact KPI-Badges pro Unternehmen für die Ch07-Entscheidungskarten.
 */
export function buildCh07CompanyKpiBadges(
  co: DuelCompanyData,
  rival: DuelCompanyData,
): Ch07KpiBadge[] {
  const out: Ch07KpiBadge[] = []
  const seenLabels = new Set<string>()
  const pushUnique = (value: string, label: string) => {
    const key = label.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (!value || !label || seenLabels.has(key)) return
    seenLabels.add(key)
    out.push({ value, label })
  }

  const chooseIf = co.guardrail?.chooseIf ?? ''
  const insightText = `${co.businessModel.filingInsight?.headline ?? ''} ${co.businessModel.filingInsight?.detail ?? ''}`

  // 1. Transaktions- / Mengen-Skala aus verifiziertem Text (z. B. "69B quarterly transactions")
  const txMatch =
    `${chooseIf} ${insightText}`.match(
      /(\d+(?:\.\d+)?)\s*(B|billion|M|million|T|trillion)\+?\s+(quarterly\s+|annual\s+)?transactions?\b/i,
    )
  if (txMatch) {
    const unit = txMatch[2]!.toUpperCase().startsWith('B')
      ? 'B'
      : txMatch[2]!.toUpperCase().startsWith('T')
        ? 'T'
        : 'M'
    const freq = txMatch[3] ? `${txMatch[3].trim().replace(/^./, (c) => c.toUpperCase())} ` : ''
    pushUnique(`${txMatch[1]}${unit}`, `${freq}Transactions`)
  }

  // 2. Wachstumsstarker Fokus-Segment-Anteil (z. B. "40.6% VAS Revenue Mix") oder hohes Segment-Wachstum
  const vasOrGrowthSeg = co.businessModel.segments.find(
    (s) =>
      /vas|value[- ]added|services|cloud|software/i.test(s.name) && s.sharePct >= 15,
  )
  const insightGrowth = insightText.match(/(\d+(?:\.\d+)?)\s*%[^.]{0,30}\bgrowth\b|\bgrew\s+(\d+(?:\.\d+)?)\s*%/i)
  if (vasOrGrowthSeg) {
    if (
      /vas|services/i.test(vasOrGrowthSeg.name) &&
      insightGrowth &&
      co.businessModel.segments.length >= 3
    ) {
      const gVal = insightGrowth[1] ?? insightGrowth[2]
      if (gVal) pushUnique(`${gVal}%`, `${compactSegTitle(vasOrGrowthSeg.name)} Growth`)
    }
    pushUnique(
      `${vasOrGrowthSeg.sharePct.toFixed(1)}%`,
      `${compactSegTitle(vasOrGrowthSeg.name)} Revenue Mix`,
    )
  }

  // 3. Qualitativer Fokus aus chooseIf (z. B. "Affluent Cross-Border Focus")
  if (/cross[-\s]?border/i.test(chooseIf) && out.length < 2) {
    pushUnique(
      /affluent/i.test(chooseIf) ? 'Affluent' : 'Global',
      'Cross-Border Focus',
    )
  }

  // 4. Deterministische KPI-Fallbacks nach Stärke gegenüber dem Rivalen
  const cb = co.capitalBalance
  const gp = co.growthProfitability
  const rCb = rival.capitalBalance
  const rGp = rival.growthProfitability

  if (
    gp.shareCountCagrPct != null &&
    gp.shareCountCagrPct <= -1.0 &&
    (rGp.shareCountCagrPct == null || gp.shareCountCagrPct <= rGp.shareCountCagrPct)
  ) {
    pushUnique(`${gp.shareCountCagrPct.toFixed(1)}%/yr`, 'Annual Share Count Δ')
  }
  if (cb.roicPct != null && (rCb.roicPct == null || cb.roicPct >= rCb.roicPct)) {
    pushUnique(`${cb.roicPct.toFixed(1)}%`, 'Return on Capital (ROIC)')
  }
  if (
    gp.operatingMarginPct != null &&
    (rGp.operatingMarginPct == null || gp.operatingMarginPct >= rGp.operatingMarginPct)
  ) {
    pushUnique(`${gp.operatingMarginPct.toFixed(1)}%`, 'Operating Margin')
  }
  if (co.valuation.implied5y != null) {
    pushUnique(
      `${co.valuation.implied5y.baseCagrPct.toFixed(1)}%`,
      'Base 5Y Implied CAGR',
    )
  }
  if (gp.revCagr5yPct != null) {
    pushUnique(`${gp.revCagr5yPct.toFixed(1)}%`, '5Y Revenue CAGR')
  }
  if (co.businessModel.segments[0]) {
    pushUnique(
      `${co.businessModel.segments[0].sharePct.toFixed(1)}%`,
      `${compactSegTitle(co.businessModel.segments[0].name)} Mix`,
    )
  }

  return out.slice(0, 2)
}

/**
 * Erzeugt eine einheitliche Portfolio-Disclosure-Zeile aus `ownedA`/`ownedB` und optionalem Skript-Kontext.
 */
export function resolvePortfolioDisclosureLine(opts: {
  tickerA: string
  tickerB: string
  ownedA: boolean | null
  ownedB: boolean | null
  ch07ScriptText?: string
}): string {
  let { ownedA, ownedB } = opts
  const script = opts.ch07ScriptText ?? ''

  if (ownedA == null || ownedB == null) {
    if (/\bhold(?:s)?\s+(?:long\s+)?(?:shares|positions?)\s+in\s+both\b|\bboth\s+in\s+my\s+(?:personal\s+)?portfolio\b/i.test(script)) {
      ownedA = ownedA ?? true
      ownedB = ownedB ?? true
    } else if (/\bno\s+(?:direct\s+)?(?:shares|positions?)\s+in\s+either\b|\bneither\b/i.test(script)) {
      ownedA = ownedA ?? false
      ownedB = ownedB ?? false
    }
  }

  const tail = 'For informational purposes only, not financial advice.'
  if (ownedA === true && ownedB === true) {
    return `Author holds long positions in both $${opts.tickerA} and $${opts.tickerB} · ${tail}`
  }
  if (ownedA === true) {
    return `Author holds a long position in $${opts.tickerA} (no position in $${opts.tickerB}) · ${tail}`
  }
  if (ownedB === true) {
    return `Author holds a long position in $${opts.tickerB} (no position in $${opts.tickerA}) · ${tail}`
  }
  if (ownedA === false && ownedB === false) {
    return `Author holds no direct positions in $${opts.tickerA} or $${opts.tickerB} · ${tail}`
  }
  return `Independent equity research on $${opts.tickerA} vs. $${opts.tickerB} · ${tail}`
}
