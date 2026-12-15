/**
 * Satzstart-synchronisierte Szenen-, Phasen- & Highlight-Planung für alle 5 Quarterly-Earnings-Kapitel.
 * Browser- & Remotion-sicher (kein `server-only`, kein `node:*`, nur relative Imports).
 */
import {
  splitEarningsSentencesWithFrames,
  type TimedEarningsBeat,
  type TimedEarningsScriptSentence,
} from '../../../remotion/earnings/earnings-timeline'
import {
  resolveEarningsTempo,
  type EarningsVideoPlan,
} from './earnings-types'

const SHORT_FINANCIAL_ACRONYMS = new Set([
  'eps',
  'fcf',
  'rpo',
  'oci',
  'arr',
  'nii',
  'nim',
  'ffo',
  'euv',
  'tpv',
  'gmv',
  'dau',
  'mau',
  'sbc',
  'crpo',
  'ebitda',
])

const GENERIC_LABEL_STOPWORDS = new Set([
  'total',
  'diluted',
  'adjusted',
  'non-gaap',
  'gaap',
  'quarterly',
  'quarter',
  'income',
  'share',
  'shares',
  'growth',
  'margin',
  'margins',
  'system',
  'systems',
])

function normalizeFocusId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/_zoom$/i, '')
    .replace(/_step_\d+$/i, '')
}

function sentenceContainsNumericValue(sentence: string, actualValue: number | null | undefined, actualDisplay?: string): boolean {
  const low = sentence.toLowerCase()
  if (actualDisplay) {
    const cleaned = actualDisplay.trim().toLowerCase().replace(/^[$€£]\s*/, '')
    if (cleaned.length >= 3 && low.includes(cleaned)) return true
    const bareNum = cleaned.replace(/[a-z%]+$/i, '').trim()
    if (bareNum.length >= 3 && (bareNum.includes('.') || bareNum.length >= 3)) {
      const escaped = bareNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      if (new RegExp(`(^|[^0-9.])${escaped}([^0-9.]|$)`).test(low)) return true
    }
  }
  if (actualValue != null && Number.isFinite(actualValue)) {
    const abs = Math.abs(actualValue)
    const str = String(abs)
    if (abs >= 10 || str.includes('.')) {
      const escaped = str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      if (new RegExp(`(^|[^0-9.])${escaped}([^0-9.]|$)`).test(low)) return true
    }
  }
  return false
}

function matchesMetricOrKpiInSentence(opts: {
  sentence: string
  id: string
  label: string
  actualValue?: number | null
  actualDisplay?: string
  requireSpecific?: boolean
}): boolean {
  const low = opts.sentence.toLowerCase()
  if (sentenceContainsNumericValue(opts.sentence, opts.actualValue, opts.actualDisplay)) {
    return true
  }
  const idLow = opts.id.toLowerCase()
  if (idLow.includes('eps') && /\bearnings\s+per\s+share|\beps\b/i.test(low)) return true
  if (idLow.includes('fcf') && /\bfree\s+cash\s+flow|\bfcf\b/i.test(low)) return true
  if (idLow.includes('rev') && /\bnet\s+sales|\btotal\s+revenue|\btotal\s+net\s+sales\b/i.test(low)) return true
  if (idLow.includes('op_inc') || idLow.includes('operating_income')) {
    if (/\boperating\s+(?:income|profit)\b/i.test(low)) return true
  }
  if (!opts.requireSpecific && idLow.includes('rev') && /\brevenue|\bsales\b/i.test(low)) return true

  const tokens = opts.label
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => (w.length >= 4 || SHORT_FINANCIAL_ACRONYMS.has(w)) && !GENERIC_LABEL_STOPWORDS.has(w))
  return tokens.some((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(low))
}

function earliestFrame(candidates: (number | null | undefined)[]): number | null {
  let best: number | null = null
  for (const c of candidates) {
    if (c == null || !Number.isFinite(c)) continue
    if (best == null || c < best) best = c
  }
  return best
}

function sentenceAtFrame(sentences: TimedEarningsScriptSentence[], frame: number): TimedEarningsScriptSentence | null {
  for (let i = sentences.length - 1; i >= 0; i--) {
    if (frame >= sentences[i]!.startFrame) return sentences[i]!
  }
  return sentences[0] ?? null
}

// ---------------------------------------------------------------------------
// Kapitel 1: The Verdict: Beat, Miss & Market Reaction
// ---------------------------------------------------------------------------
export type EarningsCh01Sync = {
  scoreboardStartFrame: number
  metricRevealFrames: Record<string, number>
  qualityFlagFrame: number
  verdictSummaryFrame: number
  activeMetricIdAt: (frame: number, beatFocus: string) => string | null
  activeMetricRangeAt: (
    frame: number,
    beatFocus: string,
  ) => { id: string; startFrame: number; endFrame: number; progress: number } | null
}

export function computeEarningsCh01Sync(opts: {
  plan: EarningsVideoPlan
  beats: TimedEarningsBeat[]
  durationInFrames: number
}): EarningsCh01Sync {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveEarningsTempo(plan.wiedergabeTempo)
  const ch = plan.chapters.find((c) => c.id === 'ch01_verdict')
  const sentences = ch ? splitEarningsSentencesWithFrames(ch, durationInFrames, tempo) : []
  const metrics = plan.extraction.headlineMetrics.slice(0, 4)

  const minHookFrames = Math.min(
    Math.max(30, durationInFrames - 90),
    Math.max(45, Math.round(durationInFrames * 0.1)),
  )
  const rawReveals: Record<string, number> = {}
  let cursor = minHookFrames

  metrics.forEach((m, idx) => {
    const idLow = m.id.toLowerCase()
    const b = beats.find((x) => normalizeFocusId(x.focusTarget ?? '') === idLow)
    const sentExactNum = sentences.find(
      (s) =>
        s.startFrame >= minHookFrames &&
        sentenceContainsNumericValue(s.text, m.actualValue, m.actualDisplay),
    )
    const sentTerm = sentences.find(
      (s) =>
        s.startFrame >= minHookFrames &&
        matchesMetricOrKpiInSentence({
          sentence: s.text,
          id: m.id,
          label: m.label,
          actualValue: m.actualValue,
          actualDisplay: m.actualDisplay,
          requireSpecific: true,
        }),
    )
    const beatFrame = b && b.localFrom > 0 ? b.localFrom : null
    const detected = earliestFrame([beatFrame, sentExactNum?.startFrame]) ?? sentTerm?.startFrame
    const fallback = Math.min(durationInFrames - 60, cursor + idx * Math.round(durationInFrames * 0.14))
    const frame = detected != null ? detected : fallback
    rawReveals[m.id] = Math.max(minHookFrames, Math.min(durationInFrames - 55, frame))
    cursor = Math.max(cursor, rawReveals[m.id]! + 15)
  })

  const earliestReveal = Object.values(rawReveals).length
    ? Math.min(...Object.values(rawReveals))
    : Math.round(durationInFrames * 0.14)
  const scoreboardStartFrame = Math.max(
    minHookFrames,
    Math.min(Math.round(durationInFrames * 0.34), earliestReveal),
  )

  const metricRevealFrames: Record<string, number> = {}
  for (const m of metrics) {
    metricRevealFrames[m.id] = Math.max(scoreboardStartFrame, rawReveals[m.id] ?? scoreboardStartFrame)
  }

  const qualBeat = beats.find((x) => normalizeFocusId(x.focusTarget ?? '').includes('quality'))
  const qualSent = sentences.find(
    (s) =>
      s.startFrame >= Math.max(scoreboardStartFrame + 45, Math.round(durationInFrames * 0.38)) &&
      /\b(?:constant\s+currency|foreign\s+exchange|\bfx\b|one-time|tax|prepayment|restructuring|non-gaap|gaap\s+accounting|clean|adjust)/i.test(
        s.text,
      ),
  )
  let qualityFlagFrame = Math.max(
    scoreboardStartFrame + 45,
    earliestFrame([qualBeat?.localFrom, qualSent?.startFrame]) ?? Math.round(durationInFrames * 0.64),
  )

  const sumBeat = beats.find((x) => {
    const f = normalizeFocusId(x.focusTarget ?? '')
    return f.includes('verdict') || f.includes('summary')
  })
  const verdictSummaryFrame = Math.max(
    scoreboardStartFrame + 75,
    sumBeat?.localFrom ?? Math.round(durationInFrames * 0.8),
  )

  if (verdictSummaryFrame - qualityFlagFrame < 50) {
    qualityFlagFrame = Math.max(scoreboardStartFrame + 45, verdictSummaryFrame - 55)
  }

  const activeMetricIdAt = (frame: number, beatFocus: string): string | null => {
    if (frame < scoreboardStartFrame) return null
    const f = normalizeFocusId(beatFocus)
    if (f.includes('quality') || f.includes('verdict') || f.includes('summary') || frame >= verdictSummaryFrame) {
      return null
    }

    const beatHit = metrics.find((m) => m.id.toLowerCase() === f)
    if (beatHit) return beatHit.id

    const cur = sentenceAtFrame(sentences, frame)
    if (cur) {
      if (
        frame >= qualityFlagFrame &&
        /\b(?:constant\s+currency|foreign\s+exchange|\bfx\b|one-time|tax|prepayment|restructuring|non-gaap|adjust)/i.test(
          cur.text,
        )
      ) {
        return null
      }
      for (const m of metrics) {
        if (
          matchesMetricOrKpiInSentence({
            sentence: cur.text,
            id: m.id,
            label: m.label,
            actualValue: m.actualValue,
            actualDisplay: m.actualDisplay,
          })
        ) {
          return m.id
        }
      }
    }

    let latest: { id: string; frame: number } | null = null
    for (const m of metrics) {
      const rf = metricRevealFrames[m.id] ?? 0
      if (rf <= frame && (!latest || rf >= latest.frame)) {
        latest = { id: m.id, frame: rf }
      }
    }
    return latest?.id ?? null
  }

  const orderedMetricWindows = [...metrics]
    .map((m) => ({ id: m.id, startFrame: metricRevealFrames[m.id] ?? scoreboardStartFrame }))
    .sort((a, b) => a.startFrame - b.startFrame)

  const activeMetricRangeAt = (
    frame: number,
    beatFocus: string,
  ): { id: string; startFrame: number; endFrame: number; progress: number } | null => {
    const activeId = activeMetricIdAt(frame, beatFocus)
    if (!activeId) return null
    const idx = orderedMetricWindows.findIndex((w) => w.id === activeId)
    const startFrame = idx >= 0 ? orderedMetricWindows[idx]!.startFrame : scoreboardStartFrame
    const nextStart =
      idx >= 0 && idx < orderedMetricWindows.length - 1
        ? orderedMetricWindows[idx + 1]!.startFrame
        : qualityFlagFrame
    const endFrame = Math.max(startFrame + 24, nextStart)
    const progress = Math.max(0, Math.min(1, (frame - startFrame) / Math.max(1, endFrame - startFrame)))
    return { id: activeId, startFrame, endFrame, progress }
  }

  return {
    scoreboardStartFrame,
    metricRevealFrames,
    qualityFlagFrame,
    verdictSummaryFrame,
    activeMetricIdAt,
    activeMetricRangeAt,
  }
}

// ---------------------------------------------------------------------------
// Kapitel 2: Growth Engine: Segments & Stock-Moving KPIs
// ---------------------------------------------------------------------------
export type EarningsCh02Sync = {
  kpiRevealFrames: Record<string, number>
  segmentsStart: number
  pullForwardFrame: number
  activeKpiIdAt: (frame: number, beatFocus: string) => string | null
  activeKpiRangeAt: (
    frame: number,
    beatFocus: string,
  ) => { id: string; startFrame: number; endFrame: number; progress: number } | null
  showSegmentsAt: (frame: number, beatVisualType?: string) => boolean
}

export function computeEarningsCh02Sync(opts: {
  plan: EarningsVideoPlan
  beats: TimedEarningsBeat[]
  durationInFrames: number
}): EarningsCh02Sync {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveEarningsTempo(plan.wiedergabeTempo)
  const ch = plan.chapters.find((c) => c.id === 'ch02_growth_kpis')
  const sentences = ch ? splitEarningsSentencesWithFrames(ch, durationInFrames, tempo) : []
  const kpis = plan.extraction.focusKpis.slice(0, 3)

  const segBeat = beats.find((b) => b.visualType === 'segment_mix_panel')
  const segSent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.42) &&
      /\b(?:segment|mix|division|geography|pull-forward|pull\s+forward|organic|durable|durability|across\s+regions)\b/i.test(
        s.text,
      ),
  )
  const segmentsStart = Math.max(
    Math.round(durationInFrames * 0.44),
    Math.min(
      Math.round(durationInFrames * 0.78),
      earliestFrame([segBeat?.localFrom, segSent?.startFrame]) ?? Math.round(durationInFrames * 0.58),
    ),
  )

  const kpiRevealFrames: Record<string, number> = {}
  kpis.forEach((k, idx) => {
    const b = beats.find((x) => normalizeFocusId(x.focusTarget ?? '') === k.id.toLowerCase())
    const f = b?.localFrom ?? Math.round((idx / Math.max(1, kpis.length)) * segmentsStart * 0.85)
    kpiRevealFrames[k.id] = idx === 0 ? 0 : Math.max(12, Math.min(segmentsStart - 30, f))
  })

  const pfBeat = beats.find((b) => normalizeFocusId(b.focusTarget ?? '').includes('pull_forward'))
  const pfSent = sentences.find(
    (s) =>
      s.startFrame >= segmentsStart &&
      /\b(?:pull-forward|pull\s+forward|tariff|seasonality|calendar|53rd|sustainable|organic)\b/i.test(s.text),
  )
  const pullForwardFrame =
    earliestFrame([pfBeat?.localFrom, pfSent?.startFrame]) ??
    Math.min(durationInFrames - 45, segmentsStart + Math.round((durationInFrames - segmentsStart) * 0.45))

  const activeKpiIdAt = (frame: number, beatFocus: string): string | null => {
    const f = normalizeFocusId(beatFocus)
    const hit = kpis.find((k) => k.id.toLowerCase() === f)
    if (hit) return hit.id
    const cur = sentenceAtFrame(sentences, frame)
    if (cur) {
      for (const k of kpis) {
        if (
          matchesMetricOrKpiInSentence({
            sentence: cur.text,
            id: k.id,
            label: k.name,
            actualValue: k.actualValue,
            actualDisplay: k.actualDisplay,
          })
        ) {
          return k.id
        }
      }
    }
    let latest: { id: string; frame: number } | null = null
    for (const k of kpis) {
      const rf = kpiRevealFrames[k.id] ?? 0
      if (rf <= frame && (!latest || rf >= latest.frame)) {
        latest = { id: k.id, frame: rf }
      }
    }
    return latest?.id ?? null
  }

  const orderedKpis = [...kpis]
    .map((k) => ({ id: k.id, startFrame: kpiRevealFrames[k.id] ?? 0 }))
    .sort((a, b) => a.startFrame - b.startFrame)

  const activeKpiRangeAt = (
    frame: number,
    beatFocus: string,
  ): { id: string; startFrame: number; endFrame: number; progress: number } | null => {
    const activeId = activeKpiIdAt(frame, beatFocus)
    if (!activeId) return null
    const idx = orderedKpis.findIndex((w) => w.id === activeId)
    const startFrame = idx >= 0 ? orderedKpis[idx]!.startFrame : 0
    const nextStart =
      idx >= 0 && idx < orderedKpis.length - 1 ? orderedKpis[idx + 1]!.startFrame : segmentsStart
    const endFrame = Math.max(startFrame + 24, nextStart)
    const progress = Math.max(0, Math.min(1, (frame - startFrame) / Math.max(1, endFrame - startFrame)))
    return { id: activeId, startFrame, endFrame, progress }
  }

  const showSegmentsAt = (frame: number, beatVisualType?: string): boolean => {
    if (beatVisualType === 'segment_mix_panel') return true
    return frame >= segmentsStart
  }

  return { kpiRevealFrames, segmentsStart, pullForwardFrame, activeKpiIdAt, activeKpiRangeAt, showSegmentsAt }
}

// ---------------------------------------------------------------------------
// Kapitel 3: Margins, Cash Flow & Forensic Check
// ---------------------------------------------------------------------------
export type EarningsCh03Sync = {
  cashPhaseStart: number
  capitalAllocationFrame: number
  balanceSheetFrame: number
  activeMarginIdAt: (frame: number, beatFocus: string) => string | null
  showCashPhaseAt: (frame: number, beatVisualType?: string) => boolean
}

export function computeEarningsCh03Sync(opts: {
  plan: EarningsVideoPlan
  beats: TimedEarningsBeat[]
  durationInFrames: number
}): EarningsCh03Sync {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveEarningsTempo(plan.wiedergabeTempo)
  const ch = plan.chapters.find((c) => c.id === 'ch03_margins_cash')
  const sentences = ch ? splitEarningsSentencesWithFrames(ch, durationInFrames, tempo) : []
  const visibleMargins = plan.extraction.marginCashflow.margins.filter(
    (m) => !(plan.extraction.excludeGrossMargin && m.id === 'gross_margin'),
  )

  const cashBeat = beats.find((b) => b.visualType === 'cash_capital_panel')
  const cashSent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.35) &&
      /\b(?:cash\s+conversion|free\s+cash\s+flow|working\s+capital|capex|capital\s+expenditure|buyback|repurchase|stock-based|diluted\s+share)\b/i.test(
        s.text,
      ),
  )
  const cashPhaseStart = Math.max(
    Math.round(durationInFrames * 0.36),
    Math.min(
      Math.round(durationInFrames * 0.65),
      earliestFrame([cashBeat?.localFrom, cashSent?.startFrame]) ?? Math.round(durationInFrames * 0.48),
    ),
  )

  const capBeat = beats.find((b) => (b.focusTarget ?? '').toLowerCase().includes('capital_allocation'))
  const capSent = sentences.find(
    (s) =>
      s.startFrame >= cashPhaseStart &&
      /\b(?:buyback|repurchase|stock-based|sbc|diluted\s+share|share\s+count)\b/i.test(s.text),
  )
  const capitalAllocationFrame =
    earliestFrame([capBeat?.localFrom, capSent?.startFrame]) ??
    Math.round(cashPhaseStart + (durationInFrames - cashPhaseStart) * 0.38)

  const bsBeat = beats.find((b) => (b.focusTarget ?? '').toLowerCase().includes('balance_sheet'))
  const bsSent = sentences.find(
    (s) =>
      s.startFrame >= cashPhaseStart &&
      /\b(?:balance\s+sheet|net\s+cash|net\s+debt|total\s+debt|cash\s+and\s+marketable|liquidity)\b/i.test(s.text),
  )
  const balanceSheetFrame =
    earliestFrame([bsBeat?.localFrom, bsSent?.startFrame]) ??
    Math.round(cashPhaseStart + (durationInFrames - cashPhaseStart) * 0.68)

  const activeMarginIdAt = (frame: number, beatFocus: string): string | null => {
    const f = normalizeFocusId(beatFocus)
    const beatHit = visibleMargins.find((m) => m.id.toLowerCase() === f)
    if (beatHit) return beatHit.id
    const cur = sentenceAtFrame(sentences, frame)
    if (cur) {
      const low = cur.text.toLowerCase()
      if (/\bgross\s+margin\b/.test(low) && visibleMargins.some((m) => m.id === 'gross_margin')) return 'gross_margin'
      if (/\boperating\s+margin\b/.test(low) && visibleMargins.some((m) => m.id === 'operating_margin')) return 'operating_margin'
      if (/\bnet\s+margin\b/.test(low) && visibleMargins.some((m) => m.id === 'net_margin')) return 'net_margin'
      if (/\b(?:fcf|free\s+cash\s+flow)\s+margin\b/.test(low) && visibleMargins.some((m) => m.id === 'fcf_margin')) return 'fcf_margin'
    }
    return null
  }

  const showCashPhaseAt = (frame: number, beatVisualType?: string): boolean => {
    if (beatVisualType === 'cash_capital_panel') return true
    return frame >= cashPhaseStart
  }

  return { cashPhaseStart, capitalAllocationFrame, balanceSheetFrame, activeMarginIdAt, showCashPhaseAt }
}

// ---------------------------------------------------------------------------
// Kapitel 4: Earnings Call Decoder
// ---------------------------------------------------------------------------
export type EarningsCh04Sync = {
  revealFrames: Record<string, number>
  qaSummaryFrame: number
  activeInsightIdAt: (frame: number, beatFocus: string) => string | null
  activeInsightRangeAt: (
    frame: number,
    beatFocus: string,
  ) => { id: string; startFrame: number; endFrame: number; progress: number } | null
}

export function computeEarningsCh04Sync(opts: {
  plan: EarningsVideoPlan
  beats: TimedEarningsBeat[]
  durationInFrames: number
}): EarningsCh04Sync {
  const { plan, beats, durationInFrames } = opts
  const insights = plan.extraction.callInsights.slice(0, 3)
  const revealFrames: Record<string, number> = {}

  insights.forEach((item, idx) => {
    const b = beats.find((x) => normalizeFocusId(x.focusTarget ?? '') === item.id.toLowerCase())
    const fallback = Math.round((idx / Math.max(1, insights.length)) * durationInFrames * 0.72)
    revealFrames[item.id] = idx === 0 ? 0 : (b?.localFrom ?? fallback)
  })

  const sumBeat = beats.find((b) => normalizeFocusId(b.focusTarget ?? '').includes('qa_summary'))
  const maxReveal = Math.max(0, ...Object.values(revealFrames))
  const qaSummaryFrame = Math.max(
    maxReveal + 36,
    sumBeat?.localFrom ?? Math.round(durationInFrames * 0.82),
  )

  const activeInsightIdAt = (frame: number, beatFocus: string): string | null => {
    const f = normalizeFocusId(beatFocus)
    if (f === 'qa_summary' || frame >= qaSummaryFrame) return null
    const hit = insights.find((c) => c.id.toLowerCase() === f)
    if (hit) return hit.id
    let latest: { id: string; frame: number } | null = null
    for (const item of insights) {
      const rf = revealFrames[item.id] ?? 0
      if (rf <= frame && (!latest || rf >= latest.frame)) {
        latest = { id: item.id, frame: rf }
      }
    }
    return latest?.id ?? null
  }

  const orderedInsights = [...insights]
    .map((item) => ({ id: item.id, startFrame: revealFrames[item.id] ?? 0 }))
    .sort((a, b) => a.startFrame - b.startFrame)

  const activeInsightRangeAt = (
    frame: number,
    beatFocus: string,
  ): { id: string; startFrame: number; endFrame: number; progress: number } | null => {
    const activeId = activeInsightIdAt(frame, beatFocus)
    if (!activeId) return null
    const idx = orderedInsights.findIndex((w) => w.id === activeId)
    const startFrame = idx >= 0 ? orderedInsights[idx]!.startFrame : 0
    const nextStart =
      idx >= 0 && idx < orderedInsights.length - 1 ? orderedInsights[idx + 1]!.startFrame : qaSummaryFrame
    const endFrame = Math.max(startFrame + 24, nextStart)
    const progress = Math.max(0, Math.min(1, (frame - startFrame) / Math.max(1, endFrame - startFrame)))
    return { id: activeId, startFrame, endFrame, progress }
  }

  return { revealFrames, qaSummaryFrame, activeInsightIdAt, activeInsightRangeAt }
}

// ---------------------------------------------------------------------------
// Kapitel 5: Guidance, Valuation & What To Watch Next
// ---------------------------------------------------------------------------
export type EarningsCh05Sync = {
  valuationFrame: number
  guardrailsStart: number
  thesisIntactFrame: number
  warningSignFrame: number
  showGuardrailsAt: (frame: number, beatVisualType?: string, beatFocus?: string) => boolean
}

export function computeEarningsCh05Sync(opts: {
  plan: EarningsVideoPlan
  beats: TimedEarningsBeat[]
  durationInFrames: number
}): EarningsCh05Sync {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveEarningsTempo(plan.wiedergabeTempo)
  const ch = plan.chapters.find((c) => c.id === 'ch05_guidance_thesis')
  const sentences = ch ? splitEarningsSentencesWithFrames(ch, durationInFrames, tempo) : []

  const grBeat = beats.find(
    (b) =>
      b.visualType === 'thesis_guardrails' ||
      ['thesis_intact', 'warning_sign', 'final_disclosure'].includes(normalizeFocusId(b.focusTarget ?? '')),
  )
  const grSent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.36) &&
      /\b(?:thesis\s+intact|warning\s+sign|guardrail|watch\s+next|what\s+to\s+watch|disclosure)\b/i.test(s.text),
  )
  const guardrailsStart = Math.max(
    Math.round(durationInFrames * 0.38),
    Math.min(
      Math.round(durationInFrames * 0.68),
      earliestFrame([grBeat?.localFrom, grSent?.startFrame]) ?? Math.round(durationInFrames * 0.5),
    ),
  )

  const valBeat = beats.find((b) => {
    const f = normalizeFocusId(b.focusTarget ?? '')
    return f.includes('multiple') || f.includes('valuation')
  })
  const valSent = sentences.find(
    (s) =>
      s.startFrame < guardrailsStart &&
      /\b(?:multiple|times\s+forward|p\/e|ev\/ebitda|valuation|priced\s+in)\b/i.test(s.text),
  )
  const valuationFrame = Math.min(
    guardrailsStart,
    Math.max(24, earliestFrame([valBeat?.localFrom, valSent?.startFrame]) ?? Math.round(guardrailsStart * 0.58)),
  )

  const tiBeat = beats.find((b) => normalizeFocusId(b.focusTarget ?? '') === 'thesis_intact')
  const wsBeat = beats.find((b) => normalizeFocusId(b.focusTarget ?? '') === 'warning_sign')
  const thesisIntactFrame = tiBeat?.localFrom ?? guardrailsStart
  const warningSignFrame = wsBeat?.localFrom ?? Math.round(guardrailsStart + (durationInFrames - guardrailsStart) * 0.38)

  const showGuardrailsAt = (frame: number, beatVisualType?: string, beatFocus?: string): boolean => {
    const f = normalizeFocusId(beatFocus ?? '')
    if (beatVisualType === 'thesis_guardrails' || f === 'thesis_intact' || f === 'warning_sign' || f === 'final_disclosure') {
      return true
    }
    return frame >= guardrailsStart
  }

  return { valuationFrame, guardrailsStart, thesisIntactFrame, warningSignFrame, showGuardrailsAt }
}
