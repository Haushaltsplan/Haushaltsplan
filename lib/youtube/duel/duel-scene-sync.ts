/**
 * Einheitliche, Satzstart-synchronisierte Szenen- & Highlight-Planung für alle Stock-Duel-Kapitel
 * (Kapitel 1, 3, 4, 5, 6, 7 — Kapitel 2 liegt in `duel-ch02-sync.ts`).
 * Kein `server-only`, kein `node:*`, nur relative Imports — sicher für Browser, Remotion & Node-Tests.
 */
import {
  splitSentencesWithFrames,
  type TimedDuelBeat,
  type TimedScriptSentence,
} from '../../../remotion/duel/duel-timeline'
import { buildProseCompanyNames, isCompanyLeadInSentence } from './duel-ch02-sync'
import {
  DUEL_FPS,
  resolveDuelTempo,
  type DuelMoatPillar,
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

export type Ch01SyncPlan = {
  raceEndFrame: number
  attrStart: number
  ddStart: number
  openLoopStart: number
}

export function computeCh01SyncPlan(opts: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
  raceEndFrame?: number
}): Ch01SyncPlan {
  const { plan, beats, durationInFrames } = opts
  const raceEndFrame =
    opts.raceEndFrame ??
    Math.min(
      Math.round(20 * DUEL_FPS),
      Math.max(Math.round(8 * DUEL_FPS), Math.round(durationInFrames * 0.32)),
    )
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)
  const ch01 = plan.chapters.find((c) => c.id === 'ch01_reality_check')
  const sentences = ch01 ? splitSentencesWithFrames(ch01, durationInFrames, tempo) : []

  const attrBeat = beats.find(
    (x) =>
      x.visualType === 'return_attribution' &&
      !String(x.focusTarget ?? '').includes('open_loop'),
  )
  const ddBeat = beats.find(
    (x) =>
      (x.focusTarget ?? '').includes('drawdown') ||
      /drawdown|peak|trough|drop|slide|fall/i.test(x.anchorPhrase),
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
      /\b(?:drawdown|peak[-\s]to[-\s]trough|sell[-\s]?off|worst\s+drop|trough|pullback|volatility|stomach)\b/i.test(
        s.text,
      ),
  )
  const openLoopSent = [...sentences]
    .reverse()
    .find((s) => s.startFrame >= Math.round(durationInFrames * 0.65) && s.text.trim().endsWith('?'))

  const attrStart =
    earliestFrame([attrBeat?.localFrom, attrSent?.startFrame]) ??
    Math.max(raceEndFrame + 30, Math.round(durationInFrames * 0.44))
  const ddStart =
    earliestFrame([ddBeat?.localFrom, ddSent?.startFrame]) ?? Math.round(durationInFrames * 0.65)
  const openLoopStart =
    earliestFrame([openLoopBeat?.localFrom, openLoopSent?.startFrame]) ??
    Math.max(attrStart + 60, durationInFrames - 150)

  return {
    raceEndFrame,
    attrStart,
    ddStart,
    openLoopStart,
  }
}

// ---------------------------------------------------------------------------
// Kapitel 3: Moat & Competitive Edge
// ---------------------------------------------------------------------------

export type Ch03PillarId = DuelMoatPillar['id']

export type Ch03SyncPlan = {
  sentences: (TimedScriptSentence & { tag: Ch03PillarId | 'overlap' | 'quotes' | null })[]
  activePillarAt: (frame: number, beatFocus: string) => Ch03PillarId | null
  activeCompanyAt: (frame: number, beatFocus: string) => 'a' | 'b' | 'both'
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
  const { plan, durationInFrames } = opts
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)
  const ch03 = plan.chapters.find((c) => c.id === 'ch03_moat_edge')
  const rawSentences = ch03 ? splitSentencesWithFrames(ch03, durationInFrames, tempo) : []
  const sentences = rawSentences.map((s) => ({
    ...s,
    tag: classifyCh03Sentence(s.text),
  }))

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

  return {
    sentences,
    activePillarAt,
    activeCompanyAt,
  }
}

// ---------------------------------------------------------------------------
// Kapitel 4: Growth & Profitability Showdown
// ---------------------------------------------------------------------------

export type Ch04Mode = 'cagr' | 'margins' | 'forensic'

export type Ch04SyncPlan = {
  marginsStart: number
  forensicStart: number
  modeAt: (frame: number) => Ch04Mode
  modeStartFrameAt: (frame: number) => number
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
      /\b(?:earnings\s+quality|forensic|capex|capital\s+expenditure|stock[-\s]based\s+compensation|sbc|dilution|one[-\s]time|accounting|anomal|quality\s+check)\b/i.test(
        s.text,
      ),
  )
  const forensicStart = Math.max(
    marginsStart + 90,
    earliestFrame([forensicBeat?.localFrom, forensicSent?.startFrame]) ??
      Math.max(marginsStart + 120, Math.round(durationInFrames * 0.68)),
  )

  return {
    marginsStart,
    forensicStart,
    modeAt: (frame: number) =>
      frame >= forensicStart ? 'forensic' : frame >= marginsStart ? 'margins' : 'cagr',
    modeStartFrameAt: (frame: number) =>
      frame >= forensicStart ? forensicStart : frame >= marginsStart ? marginsStart : 0,
  }
}

// ---------------------------------------------------------------------------
// Kapitel 5: Capital Efficiency & Balance Sheet
// ---------------------------------------------------------------------------

export type Ch05SyncPlan = {
  balanceStart: number
  showBalanceAt: (frame: number) => boolean
  activeCompanyAt: (frame: number, beatFocus: string) => 'a' | 'b' | 'both'
}

export function computeCh05SyncPlan(opts: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
}): Ch05SyncPlan {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)
  const ch05 = plan.chapters.find((c) => c.id === 'ch05_capital_balance')
  const sentences = ch05 ? splitSentencesWithFrames(ch05, durationInFrames, tempo) : []

  const balanceBeat = beats.find(
    (bt) =>
      bt.visualType === 'balance_capital_split' ||
      (bt.focusTarget ?? '').includes('leverage') ||
      (bt.focusTarget ?? '').includes('balance') ||
      (bt.focusTarget ?? '').includes('allocation'),
  )
  const balanceSent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.22) &&
      s.startFrame <= Math.round(durationInFrames * 0.82) &&
      /\b(?:balance\s+sheet|net\s+debt|leverage|cash\s+cushion|total\s+debt|interest\s+coverage|capital\s+allocation|buyback|share\s+repurchase|dividend|returning\s+cash)\b/i.test(
        s.text,
      ),
  )
  const balanceStart =
    earliestFrame([balanceBeat?.localFrom, balanceSent?.startFrame]) ??
    Math.round(durationInFrames * 0.52)

  const proseNamesA = buildProseCompanyNames(plan.comparison.companyA)
  const proseNamesB = buildProseCompanyNames(plan.comparison.companyB)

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
    showBalanceAt: (frame: number) => frame >= balanceStart,
    activeCompanyAt,
  }
}

// ---------------------------------------------------------------------------
// Kapitel 6: Valuation & 5-Year Return Corridor
// ---------------------------------------------------------------------------

export type Ch06SyncPlan = {
  evStart: number | null
  impliedStart: number
  useEvAt: (frame: number, beatFocus: string) => boolean
  showImpliedAt: (frame: number) => boolean
}

export function computeCh06SyncPlan(opts: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
}): Ch06SyncPlan {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)
  const ch06 = plan.chapters.find((c) => c.id === 'ch06_valuation_corridor')
  const sentences = ch06 ? splitSentencesWithFrames(ch06, durationInFrames, tempo) : []

  const evBeat = beats.find(
    (bt) =>
      (bt.focusTarget ?? '').includes('ev_ebitda') ||
      (bt.focusTarget ?? '').includes('ev'),
  )
  const evSent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.12) &&
      s.startFrame <= Math.round(durationInFrames * 0.80) &&
      /\b(?:ev\s*\/\s*ebitda|ev[-\s]to[-\s]ebitda|enterprise\s+value|ebitda\s+multiple)\b/i.test(
        s.text,
      ),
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
      /\b(?:implied|five[-\s]year\s+(?:return|cagr|total\s+return)|5[-\s]year\s+(?:return|cagr|total\s+return)|exit\s+multiple|base\s+case|bull\s+case|forward\s+return)\b/i.test(
        s.text,
      ),
  )
  const impliedStart =
    earliestFrame([impliedBeat?.localFrom, impliedSent?.startFrame]) ??
    Math.round(durationInFrames * 0.62)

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

  return {
    evStart,
    impliedStart,
    useEvAt,
    showImpliedAt: (frame: number) => frame >= impliedStart,
  }
}

// ---------------------------------------------------------------------------
// Kapitel 7: Dual Scorecard & Final Verdict
// ---------------------------------------------------------------------------

export type Ch07SyncPlan = {
  guardrailsStart: number
  showGuardrailsAt: (frame: number) => boolean
  activeCompanyAt: (frame: number, beatFocus: string) => 'a' | 'b' | 'both'
}

const CH07_DISCLOSURE_RE =
  /\b(?:disclosure|hold\s+shares|not\s+financial\s+advice|research\s+purposes|disclaimer|own\s+shares)\b/i

export function computeCh07SyncPlan(opts: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
}): Ch07SyncPlan {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)
  const ch07 = plan.chapters.find((c) => c.id === 'ch07_scorecard_verdict')
  const sentences = ch07 ? splitSentencesWithFrames(ch07, durationInFrames, tempo) : []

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
  const patA = proseNamesA.map(escapeRe).join('|')
  const patB = proseNamesB.map(escapeRe).join('|')
  const chooseARe = patA ? new RegExp(`\\bchoose\\s+(?:${patA})\\b`, 'i') : null
  const chooseBRe = patB ? new RegExp(`\\bchoose\\s+(?:${patB})\\b`, 'i') : null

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
  }
}
