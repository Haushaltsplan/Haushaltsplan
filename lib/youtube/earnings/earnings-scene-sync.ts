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
  metricRevealFrames: Record<string, number>
  qualityFlagFrame: number
  verdictSummaryFrame: number
  activeMetricIdAt: (frame: number, beatFocus: string) => string | null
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
  const metrics = plan.extraction.headlineMetrics.slice(0, 3)

  const metricRevealFrames: Record<string, number> = {}
  let cursor = Math.round(durationInFrames * 0.08)

  metrics.forEach((m, idx) => {
    const b = beats.find((x) => (x.focusTarget ?? '').toLowerCase() === m.id.toLowerCase())
    const labelTerms = m.label.toLowerCase().split(/\s+/).filter((w) => w.length >= 3)
    const sent = sentences.find(
      (s) =>
        s.startFrame >= Math.round(durationInFrames * 0.04) &&
        (labelTerms.some((t) => s.text.toLowerCase().includes(t)) ||
          (m.id.toLowerCase().includes('eps') && /\bearnings\s+per\s+share|\beps\b/i.test(s.text)) ||
          (m.id.toLowerCase().includes('rev') && /\brevenue|\bnet\s+sales|\bsales\b/i.test(s.text)) ||
          (m.id.toLowerCase().includes('fcf') && /\bfree\s+cash\s+flow|\bfcf\b/i.test(s.text))),
    )
    const frame =
      earliestFrame([b?.localFrom, sent?.startFrame]) ??
      Math.min(durationInFrames - 60, cursor + idx * Math.round(durationInFrames * 0.16))
    metricRevealFrames[m.id] = Math.max(0, Math.min(durationInFrames - 45, frame))
    cursor = Math.max(cursor, metricRevealFrames[m.id]! + 15)
  })

  const qualBeat = beats.find((x) => (x.focusTarget ?? '').toLowerCase().includes('quality'))
  const qualSent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.35) &&
      /\b(?:constant\s+currency|foreign\s+exchange|\bfx\b|one-time|tax|prepayment|restructuring|non-gaap|adjust)/i.test(
        s.text,
      ),
  )
  const qualityFlagFrame =
    earliestFrame([qualBeat?.localFrom, qualSent?.startFrame]) ?? Math.round(durationInFrames * 0.62)

  const sumBeat = beats.find((x) => (x.focusTarget ?? '').toLowerCase().includes('verdict'))
  const verdictSummaryFrame =
    sumBeat?.localFrom ?? Math.max(qualityFlagFrame + 20, Math.round(durationInFrames * 0.78))

  const activeMetricIdAt = (frame: number, beatFocus: string): string | null => {
    const f = beatFocus.toLowerCase()
    const beatHit = metrics.find((m) => m.id.toLowerCase() === f)
    if (beatHit) return beatHit.id
    const cur = sentenceAtFrame(sentences, frame)
    if (cur) {
      for (const m of metrics) {
        const terms = m.label.toLowerCase().split(/\s+/).filter((w) => w.length >= 4)
        if (terms.some((t) => cur.text.toLowerCase().includes(t))) return m.id
      }
    }
    return null
  }

  return { metricRevealFrames, qualityFlagFrame, verdictSummaryFrame, activeMetricIdAt }
}

// ---------------------------------------------------------------------------
// Kapitel 2: Growth Engine: Segments & Stock-Moving KPIs
// ---------------------------------------------------------------------------
export type EarningsCh02Sync = {
  kpiRevealFrames: Record<string, number>
  segmentsStart: number
  pullForwardFrame: number
  activeKpiIdAt: (frame: number, beatFocus: string) => string | null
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
    const b = beats.find((x) => (x.focusTarget ?? '').toLowerCase() === k.id.toLowerCase())
    const f = b?.localFrom ?? Math.round((idx / Math.max(1, kpis.length)) * segmentsStart * 0.85)
    kpiRevealFrames[k.id] = idx === 0 ? 0 : Math.max(12, Math.min(segmentsStart - 30, f))
  })

  const pfBeat = beats.find((b) => (b.focusTarget ?? '').toLowerCase().includes('pull_forward'))
  const pfSent = sentences.find(
    (s) =>
      s.startFrame >= segmentsStart &&
      /\b(?:pull-forward|pull\s+forward|tariff|seasonality|calendar|53rd|sustainable|organic)\b/i.test(s.text),
  )
  const pullForwardFrame =
    earliestFrame([pfBeat?.localFrom, pfSent?.startFrame]) ??
    Math.min(durationInFrames - 45, segmentsStart + Math.round((durationInFrames - segmentsStart) * 0.45))

  const activeKpiIdAt = (frame: number, beatFocus: string): string | null => {
    const f = beatFocus.toLowerCase()
    const hit = kpis.find((k) => k.id.toLowerCase() === f)
    if (hit) return hit.id
    const cur = sentenceAtFrame(sentences, frame)
    if (cur) {
      for (const k of kpis) {
        const terms = k.name.toLowerCase().split(/\s+/).filter((w) => w.length >= 4)
        if (terms.some((t) => cur.text.toLowerCase().includes(t))) return k.id
      }
    }
    return null
  }

  const showSegmentsAt = (frame: number, beatVisualType?: string): boolean => {
    if (beatVisualType === 'segment_mix_panel') return true
    return frame >= segmentsStart
  }

  return { kpiRevealFrames, segmentsStart, pullForwardFrame, activeKpiIdAt, showSegmentsAt }
}

// ---------------------------------------------------------------------------
// Kapitel 3: Margins, Cash Flow & Forensic Check
// ---------------------------------------------------------------------------
export type EarningsCh03Sync = {
  cashPhaseStart: number
  capitalAllocationFrame: number
  balanceSheetFrame: number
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

  const showCashPhaseAt = (frame: number, beatVisualType?: string): boolean => {
    if (beatVisualType === 'cash_capital_panel') return true
    return frame >= cashPhaseStart
  }

  return { cashPhaseStart, capitalAllocationFrame, balanceSheetFrame, showCashPhaseAt }
}

// ---------------------------------------------------------------------------
// Kapitel 4: Earnings Call Decoder
// ---------------------------------------------------------------------------
export type EarningsCh04Sync = {
  revealFrames: Record<string, number>
  activeInsightIdAt: (frame: number, beatFocus: string) => string | null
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
    const b = beats.find((x) => (x.focusTarget ?? '').toLowerCase() === item.id.toLowerCase())
    const fallback = Math.round((idx / Math.max(1, insights.length)) * durationInFrames * 0.72)
    revealFrames[item.id] = idx === 0 ? 0 : (b?.localFrom ?? fallback)
  })

  const activeInsightIdAt = (_frame: number, beatFocus: string): string | null => {
    const f = beatFocus.toLowerCase()
    const hit = insights.find((c) => c.id.toLowerCase() === f)
    return hit ? hit.id : null
  }

  return { revealFrames, activeInsightIdAt }
}

// ---------------------------------------------------------------------------
// Kapitel 5: Guidance, Valuation & What To Watch Next
// ---------------------------------------------------------------------------
export type EarningsCh05Sync = {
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
      ['thesis_intact', 'warning_sign', 'final_disclosure'].includes((b.focusTarget ?? '').toLowerCase()),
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

  const tiBeat = beats.find((b) => (b.focusTarget ?? '').toLowerCase() === 'thesis_intact')
  const wsBeat = beats.find((b) => (b.focusTarget ?? '').toLowerCase() === 'warning_sign')
  const thesisIntactFrame = tiBeat?.localFrom ?? guardrailsStart
  const warningSignFrame = wsBeat?.localFrom ?? Math.round(guardrailsStart + (durationInFrames - guardrailsStart) * 0.38)

  const showGuardrailsAt = (frame: number, beatVisualType?: string, beatFocus?: string): boolean => {
    const f = (beatFocus ?? '').toLowerCase()
    if (beatVisualType === 'thesis_guardrails' || f === 'thesis_intact' || f === 'warning_sign' || f === 'final_disclosure') {
      return true
    }
    return frame >= guardrailsStart
  }

  return { guardrailsStart, thesisIntactFrame, warningSignFrame, showGuardrailsAt }
}
