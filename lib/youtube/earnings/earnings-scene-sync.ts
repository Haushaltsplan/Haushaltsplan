/**
 * Satzstart-synchronisierte Szenen-, Phasen- & Highlight-Planung für alle 5 Quarterly-Earnings-Kapitel.
 * Browser- & Remotion-sicher (kein `server-only`, kein `node:*`, nur relative Imports).
 */
import {
  adjustEarningsWordTimingsForCuts,
  detectEarningsAudioStutterCutsMs,
  findEarningsPhraseMatchInWordTimings,
  splitEarningsSentencesWithFrames,
  type TimedEarningsBeat,
  type TimedEarningsScriptSentence,
} from '../../../remotion/earnings/earnings-timeline'
import {
  resolveEarningsTempo,
  type EarningsExtraction,
  type EarningsMetricRow,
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

function sentenceContainsNumericValue(
  sentence: string,
  actualValue: number | null | undefined,
  actualDisplay?: string,
  unit?: string,
): boolean {
  const low = sentence.toLowerCase().replace(/,/g, '')
  if (actualDisplay) {
    const cleaned = actualDisplay.trim().toLowerCase().replace(/^[-+]?[$€£]\s*/, '').replace(/,/g, '')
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
    // Auch Milliarden-Entsprechung abgleichen, falls Rohwert in Millionen (z. B. -24420M <-> 24.42 billion)
    if ((unit === 'money_m' || abs >= 1000) && abs >= 1000) {
      for (const bStr of [String(Math.round((abs / 1000) * 100) / 100), (abs / 1000).toFixed(2), (abs / 1000).toFixed(1)]) {
        if (bStr.length >= 3) {
          const escB = bStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          if (new RegExp(`(^|[^0-9.])${escB}([^0-9.]|$)`).test(low)) return true
        }
      }
    }
  }
  return false
}

function scoreMetricMentionInText(sentence: string, m: EarningsMetricRow): number {
  const low = sentence.toLowerCase()
  const idLow = m.id.toLowerCase()
  const lblLow = m.label.toLowerCase().trim()
  let score = 0

  if (sentenceContainsNumericValue(sentence, m.actualValue, m.actualDisplay, m.unit)) {
    score += 6
  }
  if (lblLow.length >= 4 && low.includes(lblLow)) {
    score += 8
  } else {
    const bareLabel = lblLow.replace(/\b(?:non-gaap|gaap|adjusted|core)\s+/gi, '').trim()
    if (bareLabel.length >= 4 && low.includes(bareLabel)) {
      score += 7
    }
  }

  if (idLow.includes('fcf') || lblLow.includes('free cash flow')) {
    if (/\bfree\s+cash\s+flow\b/.test(low)) score = Math.max(score, 8)
    else if (/\bfcf\b/.test(low)) score = Math.max(score, 6)
  }
  if (idLow.includes('eps') || lblLow.includes('eps') || lblLow.includes('earnings per share')) {
    if (/\bdiluted\s+(?:earnings\s+per\s+share|eps)\b/.test(low)) score = Math.max(score, 8)
    else if (/\bearnings\s+per\s+share|\beps\b/.test(low)) score = Math.max(score, 7)
  }
  if (idLow.includes('op_inc') || idLow.includes('operating_income') || lblLow.includes('operating income')) {
    if (/\boperating\s+(?:income|profit)\b/.test(low)) score = Math.max(score, 8)
  }
  if (idLow.includes('rev') || lblLow.includes('revenue') || lblLow.includes('sales')) {
    if (/\b(?:total\s+revenue|total\s+net\s+sales|net\s+sales)\b/.test(low)) score = Math.max(score, 8)
    else if (/\b(?:revenue|sales)\b/.test(low)) score = Math.max(score, 2)
  }

  if (score === 0) {
    const tokens = lblLow
      .split(/[^a-z0-9]+/)
      .filter((w) => (w.length >= 4 || SHORT_FINANCIAL_ACRONYMS.has(w)) && !GENERIC_LABEL_STOPWORDS.has(w))
    if (tokens.some((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(low))) {
      score = 2
    }
  }

  return score
}

function metricPhraseCandidates(m: EarningsMetricRow): string[] {
  const out: string[] = []
  const lbl = m.label.trim()
  if (lbl) out.push(lbl)
  const bare = lbl.replace(/\b(?:non-gaap|gaap|adjusted|core)\s+/gi, '').trim()
  if (bare && bare.toLowerCase() !== lbl.toLowerCase()) out.push(bare)
  const idLow = m.id.toLowerCase()
  if (idLow.includes('fcf') || lbl.toLowerCase().includes('free cash flow')) out.push('free cash flow', 'FCF')
  if (idLow.includes('rev')) out.push('total revenue', 'total net sales', 'net sales', 'revenue')
  if (idLow.includes('op_inc') || idLow.includes('operating_income')) out.push('operating income', 'operating profit')
  if (idLow.includes('eps')) out.push('diluted EPS', 'earnings per share', 'EPS')
  if (m.actualDisplay) out.push(m.actualDisplay)
  return [...new Set(out.filter(Boolean))]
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
  orderedMetricIds: string[]
  metricRevealFrames: Record<string, number>
  qualityFlagFrame: number
  qualityCardFrames: [number, number, number]
  verdictSummaryFrame: number
  activeMetricIdAt: (frame: number, beatFocus: string) => string | null
  activeMetricRangeAt: (
    frame: number,
    beatFocus: string,
  ) => { id: string; startFrame: number; endFrame: number; progress: number } | null
  activeQualityCardAt: (frame: number) => 0 | 1 | 2
}

const QUALITY_CARD0_RE = /\b(?:non[-\s]?gaap|gaap|stock[-\s]?based|sbc|restructur|bridge|reconcil)/i
const QUALITY_CARD1_RE = /\b(?:constant\s+currency|foreign\s+exchange|\bfx\b|currency\s+(?:swing|impact|distortion|headwind|tailwind)|zero\s+fx)/i
const QUALITY_CARD2_RE = /\b(?:core\s+eps|headline\s+eps|one[-\s]?off|one[-\s]?time|ex[-\s][a-z]+|prepayment|tax\s+(?:benefit|rate)|distort|clean\s+core|unusual|stress-test)/i
const QUALITY_ANY_RE = new RegExp(
  `${QUALITY_CARD0_RE.source}|${QUALITY_CARD1_RE.source}|${QUALITY_CARD2_RE.source}`,
  'i',
)

export function computeEarningsCh01Sync(opts: {
  plan: EarningsVideoPlan
  beats: TimedEarningsBeat[]
  durationInFrames: number
}): EarningsCh01Sync {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveEarningsTempo(plan.wiedergabeTempo)
  const ch = plan.chapters.find((c) => c.id === 'ch01_verdict')
  const isSinglePreview = plan.singleChapterPreview === true
  const adjustedWordTimings =
    ch && ch.wordTimings.length > 0 && !isSinglePreview
      ? adjustEarningsWordTimingsForCuts(ch.wordTimings, detectEarningsAudioStutterCutsMs(ch))
      : ch?.wordTimings ?? []
  const effectiveCh = ch ? { ...ch, wordTimings: adjustedWordTimings } : null
  const sentences = effectiveCh ? splitEarningsSentencesWithFrames(effectiveCh, durationInFrames, tempo) : []
  const metrics = plan.extraction.headlineMetrics.slice(0, 4)

  // 1. Breaking-Earnings Hook Window (~8–13s am Anfang, nie über ~28% bei normalen Kapiteln)
  const hookMin = Math.min(Math.max(30, Math.round(durationInFrames * 0.1)), 240)
  const hookMax = Math.min(Math.max(hookMin + 30, Math.round(durationInFrames * 0.28)), 405)

  const transitionBeat = beats.find((b, idx) => {
    if (idx === 0) return false
    const f = normalizeFocusId(b.focusTarget ?? '')
    return Boolean(f && f !== 'reaction_hero' && !f.includes('quality') && !f.includes('verdict') && !f.includes('summary'))
  })

  const firstWalkthroughSent = sentences.find((s) => {
    if (s.startFrame < hookMin) return false
    return metrics.some((m) => scoreMetricMentionInText(s.text, m) >= 6)
  })

  const transitionBeatFrame =
    transitionBeat && transitionBeat.localFrom >= Math.round(durationInFrames * 0.08) && transitionBeat.localFrom <= Math.round(durationInFrames * 0.34)
      ? transitionBeat.localFrom
      : null

  const rawHookEnd = earliestFrame([transitionBeatFrame, firstWalkthroughSent?.startFrame]) ?? Math.round(durationInFrames * 0.18)
  const scoreboardStartFrame = Math.min(
    Math.max(30, durationInFrames - 120),
    Math.max(hookMin, Math.min(hookMax, rawHookEnd)),
  )

  // 2. Final Recap Window (~letzte 10 Sekunden, möglichst exakt auf abschließender Leitfrage)
  const sumBeat = beats.find((x) => {
    const f = normalizeFocusId(x.focusTarget ?? '')
    return f.includes('verdict') || f.includes('summary')
  })
  const closingQuestionSent = [...sentences]
    .reverse()
    .find((s) => s.text.trim().endsWith('?') && s.startFrame >= Math.max(scoreboardStartFrame + 90, Math.round(durationInFrames * 0.7)))

  const targetTailFrame = Math.max(
    scoreboardStartFrame + 90,
    durationInFrames - Math.min(315, Math.max(150, Math.round(durationInFrames * 0.2))),
  )
  const verdictSummaryFrame = Math.max(
    scoreboardStartFrame + 90,
    Math.min(
      durationInFrames - 60,
      closingQuestionSent?.startFrame ?? sumBeat?.localFrom ?? targetTailFrame,
    ),
  )

  // 3. Strenger 1:1 Voiceover-Sync für jede Hauptkennzahl (Wort-/Satz-Timestamps vor Beat-Schätzung)
  const rawReveals: Record<string, number> = {}
  const maxMetricSearchFrame = Math.max(scoreboardStartFrame + 40, verdictSummaryFrame - 65)

  metrics.forEach((m, idx) => {
    const idLow = m.id.toLowerCase()
    const beatMatch = beats.find((x) => normalizeFocusId(x.focusTarget ?? '') === idLow)

    const metricSentences = sentences
      .map((s, sIdx) => ({ s, sIdx, score: scoreMetricMentionInText(s.text, m) }))
      .filter((x) => x.s.startFrame >= scoreboardStartFrame && x.s.startFrame < maxMetricSearchFrame && x.score > 0)

    const bestStrong = metricSentences.find((x) => x.score >= 6)
    const bestAny = metricSentences.reduce<(typeof metricSentences)[number] | null>(
      (best, cur) => (!best || cur.score > best.score ? cur : best),
      null,
    )
    const chosenSentObj = bestStrong ?? bestAny ?? null

    let exactFrame: number | null = chosenSentObj ? chosenSentObj.s.startFrame : null

    if (chosenSentObj && adjustedWordTimings.length > 0 && chosenSentObj.s.wordIdx != null) {
      const nextSent = sentences[chosenSentObj.sIdx + 1]
      const spanEndWordIdx =
        nextSent?.wordIdx != null ? Math.max(chosenSentObj.s.wordIdx, nextSent.wordIdx - 1) : adjustedWordTimings.length - 1

      // Prüfen, ob derselbe Satz noch weitere Kennzahlen prominent nennt (Multi-Metric-Satz)
      const compScores = metrics.filter((other) => other.id !== m.id && scoreMetricMentionInText(chosenSentObj.s.text, other) >= 6)

      if (compScores.length > 0) {
        const phrases = metricPhraseCandidates(m)
        let bestWordHit: number | null = null
        for (const p of phrases) {
          const hit = findEarningsPhraseMatchInWordTimings({
            wordTimings: adjustedWordTimings,
            phrase: p,
            tempo,
            minWordIdx: chosenSentObj.s.wordIdx,
            maxWordIdx: spanEndWordIdx,
            minFrame: scoreboardStartFrame,
            maxFrame: maxMetricSearchFrame,
          })
          if (hit && (bestWordHit == null || hit.frame < bestWordHit)) {
            bestWordHit = hit.frame
          }
        }
        if (bestWordHit != null) {
          exactFrame = bestWordHit
        }
      }
    }

    const beatFallback = beatMatch && beatMatch.localFrom >= scoreboardStartFrame ? beatMatch.localFrom : null
    const spreadFallback =
      scoreboardStartFrame +
      Math.round((idx / Math.max(1, metrics.length)) * Math.max(60, (maxMetricSearchFrame - scoreboardStartFrame) * 0.72))

    rawReveals[m.id] = Math.max(
      scoreboardStartFrame,
      Math.min(maxMetricSearchFrame, exactFrame ?? beatFallback ?? spreadFallback),
    )
  })

  // Chronologische Reihenfolge exakt nach Sprachauftritt stabilisieren (ohne Überlappungen)
  const sortedReveals = metrics
    .map((m, idx) => ({ id: m.id, origIdx: idx, frame: rawReveals[m.id] ?? scoreboardStartFrame }))
    .sort((a, b) => (a.frame !== b.frame ? a.frame - b.frame : a.origIdx - b.origIdx))

  const metricRevealFrames: Record<string, number> = {}
  const orderedMetricIds: string[] = []
  let prevMetricFrame = scoreboardStartFrame - 24
  for (let i = 0; i < sortedReveals.length; i++) {
    const item = sortedReveals[i]!
    const f = i === 0 ? scoreboardStartFrame : Math.max(prevMetricFrame + 18, Math.min(maxMetricSearchFrame, item.frame))
    metricRevealFrames[item.id] = f
    orderedMetricIds.push(item.id)
    prevMetricFrame = f
  }

  const lastMetricReveal = orderedMetricIds.length
    ? metricRevealFrames[orderedMetricIds[orderedMetricIds.length - 1]!] ?? scoreboardStartFrame
    : scoreboardStartFrame

  // 4. Earnings Quality Check Stage + 3 sequenzielle Karten-Zeitstempel
  const qualFloor = Math.max(scoreboardStartFrame + 45, lastMetricReveal + 24)
  const qualBeat = beats.find((x) => normalizeFocusId(x.focusTarget ?? '').includes('quality'))
  const qualSent = sentences.find((s) => s.startFrame >= qualFloor && s.startFrame < verdictSummaryFrame - 35 && QUALITY_ANY_RE.test(s.text))

  const detectedQualFrame = earliestFrame([
    qualBeat && qualBeat.localFrom >= qualFloor ? qualBeat.localFrom : null,
    qualSent?.startFrame,
  ])
  let qualityFlagFrame = Math.max(
    qualFloor,
    detectedQualFrame ?? Math.round(lastMetricReveal + (verdictSummaryFrame - lastMetricReveal) * 0.35),
  )
  if (verdictSummaryFrame - qualityFlagFrame < 54) {
    qualityFlagFrame = Math.max(scoreboardStartFrame + 45, verdictSummaryFrame - 54)
  }

  const qSpan = Math.max(45, verdictSummaryFrame - qualityFlagFrame)
  const qSent0 = sentences.find((s) => s.startFrame >= qualityFlagFrame && s.startFrame < verdictSummaryFrame && QUALITY_CARD0_RE.test(s.text))
  const qSent1 = sentences.find(
    (s) => s.startFrame >= qualityFlagFrame + 15 && s.startFrame < verdictSummaryFrame && QUALITY_CARD1_RE.test(s.text),
  )
  const qSent2 = sentences.find(
    (s) => s.startFrame >= qualityFlagFrame + 30 && s.startFrame < verdictSummaryFrame && QUALITY_CARD2_RE.test(s.text),
  )

  const c0 = qualityFlagFrame
  const rawC1 = qSent1?.startFrame ?? Math.round(qualityFlagFrame + qSpan * 0.34)
  const c1 = Math.max(c0 + 18, Math.min(verdictSummaryFrame - 30, rawC1))
  const rawC2 = qSent2?.startFrame ?? Math.round(qualityFlagFrame + qSpan * 0.68)
  const c2 = Math.max(c1 + 18, Math.min(verdictSummaryFrame - 15, rawC2))
  // Falls Card 0 ausdrücklich nach Card 1 im Skript steht, bleiben c0/c1/c2 trotzdem sauber geordnet;
  // c0 markiert immer den Start der Quality-Bühne.
  void qSent0
  const qualityCardFrames: [number, number, number] = [c0, c1, c2]

  const orderedMetricWindows = orderedMetricIds.map((id) => ({
    id,
    startFrame: metricRevealFrames[id] ?? scoreboardStartFrame,
  }))

  const activeMetricIdAt = (frame: number, beatFocus: string): string | null => {
    if (frame < scoreboardStartFrame || frame >= qualityFlagFrame || frame >= verdictSummaryFrame) return null

    if (sentences.length === 0) {
      const f = normalizeFocusId(beatFocus)
      const beatHit = metrics.find((m) => m.id.toLowerCase() === f)
      if (beatHit) return beatHit.id
    }

    for (let i = orderedMetricWindows.length - 1; i >= 0; i--) {
      if (frame >= orderedMetricWindows[i]!.startFrame) {
        return orderedMetricWindows[i]!.id
      }
    }
    return orderedMetricWindows[0]?.id ?? null
  }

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

  const activeQualityCardAt = (frame: number): 0 | 1 | 2 => {
    if (frame < qualityCardFrames[1]) return 0
    if (frame < qualityCardFrames[2]) return 1
    return 2
  }

  return {
    scoreboardStartFrame,
    orderedMetricIds,
    metricRevealFrames,
    qualityFlagFrame,
    qualityCardFrames,
    verdictSummaryFrame,
    activeMetricIdAt,
    activeMetricRangeAt,
    activeQualityCardAt,
  }
}

export type Ch01HookContrast = {
  eyebrow: string
  metricLabel: string
  metricDisplay: string
  metricBadge: string
  metricTone: 'green' | 'red' | 'neutral'
  reactionLabel: string
  reactionDisplay: string
  reactionTone: 'green' | 'red' | 'neutral'
}

export function deriveCh01HookContrast(ex: EarningsExtraction): Ch01HookContrast {
  const metrics = ex.headlineMetrics.slice(0, 4)
  const reaction = ex.stockReactionPct
  const reactionUp = reaction != null && reaction > 0.2
  const reactionDown = reaction != null && reaction < -0.2
  const sessionUpper = ex.stockReactionSession.toUpperCase()
  const reactionDisplay = reaction != null ? `${reaction > 0 ? '+' : ''}${reaction.toFixed(1)}%` : 'OPENING PRINT'
  const reactionLabel = reactionUp
    ? `${sessionUpper} STOCK SURGE`
    : reactionDown
      ? `${sessionUpper} STOCK DROP`
      : `${sessionUpper} REACTION`
  const reactionTone: 'green' | 'red' | 'neutral' = reactionUp ? 'green' : reactionDown ? 'red' : 'neutral'

  let chosen: EarningsMetricRow | undefined
  let eyebrow = 'HEADLINE CATALYST · MARKET VS. PRINT'

  if (reactionUp) {
    const negOrMiss = metrics.filter((m) => (m.actualValue != null && m.actualValue < 0) || m.status === 'MISS')
    if (negOrMiss.length > 0) {
      chosen =
        negOrMiss.find((m) => m.actualValue != null && m.actualValue < 0) ??
        [...negOrMiss].sort((a, b) => Math.abs(b.surprisePct ?? 0) - Math.abs(a.surprisePct ?? 0))[0]
      eyebrow = 'THE PARADOX · MARKET VS. PRINT'
    } else {
      chosen = [...metrics].sort((a, b) => Math.abs(b.surprisePct ?? 0) - Math.abs(a.surprisePct ?? 0))[0]
      eyebrow = 'THE CATALYST · MARKET VS. PRINT'
    }
  } else if (reactionDown) {
    const beatsList = metrics.filter((m) => m.status === 'BEAT')
    if (beatsList.length > 0) {
      chosen = [...beatsList].sort((a, b) => Math.abs(b.surprisePct ?? 0) - Math.abs(a.surprisePct ?? 0))[0]
      eyebrow = 'THE PARADOX · SELL THE NEWS'
    } else {
      chosen = [...metrics].sort((a, b) => Math.abs(b.surprisePct ?? 0) - Math.abs(a.surprisePct ?? 0))[0]
      eyebrow = 'PRESSURE POINT · MARKET VS. PRINT'
    }
  } else {
    chosen = [...metrics].sort((a, b) => Math.abs(b.surprisePct ?? 0) - Math.abs(a.surprisePct ?? 0))[0]
  }

  chosen = chosen ?? metrics[0]
  const metricTone: 'green' | 'red' | 'neutral' =
    chosen?.status === 'BEAT' && !(chosen.actualValue != null && chosen.actualValue < 0)
      ? 'green'
      : chosen?.status === 'MISS' || (chosen?.actualValue != null && chosen.actualValue < 0)
        ? 'red'
        : 'neutral'

  return {
    eyebrow,
    metricLabel: (chosen?.label ?? 'HEADLINE METRIC').toUpperCase(),
    metricDisplay: chosen?.actualDisplay ?? 'N/A',
    metricBadge: chosen ? `${chosen.status} · ${chosen.deltaDisplay}` : 'REPORTED',
    metricTone,
    reactionLabel,
    reactionDisplay,
    reactionTone,
  }
}

export type Ch01QualityCardsData = {
  gaapBridge: {
    title: string
    gaapLabel: string
    gaapDisplay: string
    gaapValue: number | null
    nonGaapLabel: string
    nonGaapDisplay: string
    nonGaapValue: number | null
    drivers: { label: string; amountDisplay: string }[]
    bullet: string
  }
  fxComparison: {
    title: string
    reportedPct: number | null
    reportedDisplay: string
    constantCurrencyPct: number | null
    constantCurrencyDisplay: string
    statusBadge: string
    badgeTone: 'green' | 'amber' | 'red' | 'neutral'
    bullet: string
  }
  oneOffComparison: {
    title: string
    headlineLabel: string
    headlineDisplay: string
    headlineValue: number | null
    coreLabel: string
    coreDisplay: string
    coreValue: number | null
    statusBadge: string
    badgeTone: 'green' | 'amber' | 'red' | 'neutral'
    bullet: string
  }
}

function clampQualityBullet(raw: string | null | undefined, maxLen = 72): string {
  const clean = (raw ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  const firstClause = clean.split(/(?<=[.!?])\s+/)[0] ?? clean
  if (firstClause.length <= maxLen) return firstClause
  return `${firstClause.slice(0, maxLen - 1).trim()}…`
}

function compactMoneyMToDisplay(amountM: number | null | undefined, currencySymbol = '$'): string | null {
  if (amountM == null || !Number.isFinite(amountM)) return null
  const abs = Math.abs(amountM)
  const sign = amountM < 0 ? '-' : ''
  if (abs >= 1000) return `${sign}${currencySymbol}${(abs / 1000).toFixed(2)}B`
  return `${sign}${currencySymbol}${Math.round(abs)}M`
}

function formatPctBadgeNum(v: number): string {
  const rounded = Math.abs(v % 1) < 0.05 ? Math.round(v).toString() : v.toFixed(1)
  return `${v > 0 ? '+' : ''}${rounded}%`
}

function parseAdjustmentDriverText(
  text: string,
  keywordRe: RegExp,
  label: string,
  defaultCcy: string,
): { label: string; amountDisplay: string } | null {
  const m1 = text.match(
    new RegExp(
      `([$€£]?\\s*\\d+(?:[.,]\\d+)?\\s*(?:billion|million|[BM])?)\\s+(?:in\\s+|of\\s+)?${keywordRe.source}`,
      'i',
    ),
  )
  const m2 = text.match(
    new RegExp(
      `${keywordRe.source}[^0-9$€£\\n]{0,18}([$€£]?\\s*\\d+(?:[.,]\\d+)?\\s*(?:billion|million|[BM]))`,
      'i',
    ),
  )
  const raw = (m1?.[1] ?? m2?.[1] ?? '').trim()
  if (!raw) return null
  const ccy = raw.match(/^[$€£]/)?.[0] ?? defaultCcy
  const numMatch = raw.replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*(billion|million|[BM])?/i)
  if (!numMatch) return null
  const num = Number(numMatch[1])
  if (!Number.isFinite(num) || num <= 0) return null
  const unit = (numMatch[2] ?? '').toLowerCase()
  let disp: string
  if (unit.startsWith('b')) {
    disp = `${ccy}${num.toFixed(2).replace(/\.00$/, '')}B`
  } else if (unit.startsWith('m')) {
    disp = num >= 1000 ? `${ccy}${(num / 1000).toFixed(2)}B` : `${ccy}${Math.round(num)}M`
  } else {
    disp = `${ccy}${num}`
  }
  return { label, amountDisplay: disp }
}

export function deriveCh01QualityCards(plan: EarningsVideoPlan): Ch01QualityCardsData {
  const ex = plan.extraction
  const eq = ex.forensicQuality?.earningsQuality
  const capAlloc = ex.forensicQuality?.capitalAllocation
  const ch1Script = plan.chapters.find((c) => c.id === 'ch01_verdict')?.scriptText ?? ''
  const combinedText = [eq?.gaapVsNonGaapNote, eq?.constantCurrencyNote, eq?.summary, ch1Script]
    .filter(Boolean)
    .join(' ')
  const ccySym = ex.currency === 'EUR' ? '€' : ex.currency === 'GBP' ? '£' : '$'

  const visuals = eq?.visuals

  // 1. GAAP vs Non-GAAP Bridge
  let gaapBridge: Ch01QualityCardsData['gaapBridge']
  if (visuals?.gaapBridge) {
    gaapBridge = {
      title: 'GAAP VS. NON-GAAP BRIDGE',
      gaapLabel: visuals.gaapBridge.gaapLabel || 'GAAP EPS',
      gaapDisplay: visuals.gaapBridge.gaapDisplay,
      gaapValue: visuals.gaapBridge.gaapValue,
      nonGaapLabel: visuals.gaapBridge.nonGaapLabel || 'Non-GAAP EPS',
      nonGaapDisplay: visuals.gaapBridge.nonGaapDisplay,
      nonGaapValue: visuals.gaapBridge.nonGaapValue,
      drivers: visuals.gaapBridge.drivers.slice(0, 3),
      bullet: clampQualityBullet(visuals.gaapBridge.bullet),
    }
  } else {
    const gaapSrc = eq?.gaapVsNonGaapNote?.trim() || combinedText
    const gaapMatch =
      gaapSrc.match(/\bGAAP(?:\s+diluted)?(?:\s+EPS|\s+earnings\s+per\s+share)?[^0-9$€£.;!?-]{1,22}([-+]?[$€£]\s*\d+(?:\.\d+)?)/i) ??
      gaapSrc.match(/([-+]?[$€£]\s*\d+(?:\.\d+)?)\s+GAAP(?:\s+EPS)?/i) ??
      combinedText.match(/\bGAAP(?:\s+diluted)?(?:\s+EPS|\s+earnings\s+per\s+share)?[^0-9$€£.;!?-]{1,22}([-+]?[$€£]\s*\d+(?:\.\d+)?)/i)
    const nonGaapMatch =
      gaapSrc.match(/\bNon[-\s]?GAAP(?:\s+diluted)?(?:\s+EPS|\s+earnings\s+per\s+share)?[^0-9$€£.;!?-]{1,22}([-+]?[$€£]\s*\d+(?:\.\d+)?)/i) ??
      gaapSrc.match(/([-+]?[$€£]\s*\d+(?:\.\d+)?)\s+Non[-\s]?GAAP(?:\s+EPS)?/i) ??
      combinedText.match(/\bNon[-\s]?GAAP(?:\s+diluted)?(?:\s+EPS|\s+earnings\s+per\s+share)?[^0-9$€£.;!?-]{1,22}([-+]?[$€£]\s*\d+(?:\.\d+)?)/i)

    const epsMetric = ex.headlineMetrics.find((m) => m.unit === 'eps' || m.id.toLowerCase().includes('eps'))
    const gaapRaw = gaapMatch?.[1]?.replace(/\s+/g, '') ?? (epsMetric?.accountingBasis === 'GAAP' ? epsMetric.actualDisplay : null)
    const nonGaapRaw = nonGaapMatch?.[1]?.replace(/\s+/g, '') ?? (epsMetric?.accountingBasis === 'Non-GAAP' ? epsMetric.actualDisplay : gaapRaw)
    const toNum = (s: string | null) => {
      if (!s) return null
      const n = Number(s.replace(/[^0-9.-]/g, ''))
      return Number.isFinite(n) ? n : null
    }
    const gaapVal = toNum(gaapRaw)
    const nonGaapVal = toNum(nonGaapRaw)

    const drivers: { label: string; amountDisplay: string }[] = []
    const sbcDrv = parseAdjustmentDriverText(gaapSrc, /(?:stock[-\s]?based\s+compensation|\bSBC\b)/i, 'SBC', ccySym)
      ?? parseAdjustmentDriverText(combinedText, /(?:stock[-\s]?based\s+compensation|\bSBC\b)/i, 'SBC', ccySym)
    if (sbcDrv) drivers.push(sbcDrv)
    else if (capAlloc?.sbcM != null && capAlloc.sbcM > 0) {
      const disp = compactMoneyMToDisplay(capAlloc.sbcM, ccySym)
      if (disp) drivers.push({ label: 'SBC', amountDisplay: disp })
    }
    const restDrv = parseAdjustmentDriverText(gaapSrc, /restructuring(?:\s+(?:costs|charges))?/i, 'Restructuring', ccySym)
      ?? parseAdjustmentDriverText(combinedText, /restructuring(?:\s+(?:costs|charges))?/i, 'Restructuring', ccySym)
    if (restDrv) drivers.push(restDrv)
    const amortDrv = parseAdjustmentDriverText(gaapSrc, /amortization/i, 'Amortization', ccySym)
      ?? parseAdjustmentDriverText(combinedText, /amortization/i, 'Amortization', ccySym)
    if (amortDrv && drivers.length < 3) drivers.push(amortDrv)

    const hasSpread = gaapVal != null && nonGaapVal != null && Math.abs(nonGaapVal - gaapVal) > 0.01
    gaapBridge = {
      title: 'GAAP VS. NON-GAAP BRIDGE',
      gaapLabel: 'GAAP EPS',
      gaapDisplay: gaapRaw ?? epsMetric?.actualDisplay ?? 'GAAP',
      gaapValue: gaapVal,
      nonGaapLabel: hasSpread ? 'Non-GAAP EPS' : 'Reported Basis',
      nonGaapDisplay: nonGaapRaw ?? gaapRaw ?? epsMetric?.actualDisplay ?? 'GAAP',
      nonGaapValue: nonGaapVal ?? gaapVal,
      drivers: drivers.slice(0, 2),
      bullet: clampQualityBullet(
        eq?.gaapVsNonGaapNote ||
          (hasSpread && drivers.length > 0
            ? `Spread driven by ${drivers.map((d) => `${d.amountDisplay} ${d.label}`).join(' & ')}.`
            : 'Clean accounting print without restructuring add-backs.'),
      ),
    }
  }

  // 2. Reported vs Constant Currency
  let fxComparison: Ch01QualityCardsData['fxComparison']
  if (visuals?.fxComparison) {
    const rep = visuals.fxComparison.reportedPct
    const cc = visuals.fxComparison.constantCurrencyPct
    const diff = rep != null && cc != null ? Math.abs(rep - cc) : null
    const tone: 'green' | 'amber' | 'red' | 'neutral' =
      diff == null ? 'neutral' : diff <= 0.25 ? 'green' : 'amber'
    fxComparison = {
      title: 'REPORTED VS. CONSTANT FX',
      reportedPct: rep,
      reportedDisplay: visuals.fxComparison.reportedDisplay,
      constantCurrencyPct: cc,
      constantCurrencyDisplay: visuals.fxComparison.constantCurrencyDisplay,
      statusBadge: visuals.fxComparison.statusBadge,
      badgeTone: tone,
      bullet: clampQualityBullet(visuals.fxComparison.bullet),
    }
  } else {
    const fxNote = eq?.constantCurrencyNote?.trim() ?? ''
    const extractFxPair = (src: string) => {
      const repM =
        src.match(/([-+]?\d+(?:\.\d+)?)\s*(?:%|percent)\s+(?:in\s+)?reported\b/i) ??
        src.match(/\breported[^0-9+-.;!?]{0,16}([-+]?\d+(?:\.\d+)?)\s*(?:%|percent)/i)
      const ccM =
        src.match(/([-+]?\d+(?:\.\d+)?)\s*(?:%|percent)\s+(?:in\s+)?constant[-\s]?currency\b/i) ??
        src.match(/constant[-\s]?currency[^0-9+-.;!?]{0,20}([-+]?\d+(?:\.\d+)?)\s*(?:%|percent)/i)
      return { repM, ccM }
    }
    const noteFx = fxNote ? extractFxPair(fxNote) : { repM: null, ccM: null }
    const scriptFx = !noteFx.repM || !noteFx.ccM ? extractFxPair(ch1Script) : { repM: null, ccM: null }
    const repM = noteFx.repM ?? scriptFx.repM
    const ccM = noteFx.ccM ?? scriptFx.ccM

    const revMetric = ex.headlineMetrics.find((m) => m.id.toLowerCase().includes('rev') || m.label.toLowerCase().includes('sales'))
    const repVal = repM ? Number(repM[1]) : revMetric?.yoyPct ?? null
    const ccVal = ccM ? Number(ccM[1]) : repVal
    const diff = repVal != null && ccVal != null ? repVal - ccVal : null

    let statusBadge = 'FX IMPACT MINIMAL'
    let badgeTone: 'green' | 'amber' | 'red' | 'neutral' = 'green'
    if (diff != null) {
      if (Math.abs(diff) <= 0.25) {
        statusBadge = 'ZERO FX DISTORTION'
        badgeTone = 'green'
      } else if (diff > 0) {
        statusBadge = `FX TAILWIND (+${diff.toFixed(1)}PP)`
        badgeTone = 'amber'
      } else {
        statusBadge = `FX HEADWIND (${diff.toFixed(1)}PP)`
        badgeTone = 'amber'
      }
    }

    fxComparison = {
      title: 'REPORTED VS. CONSTANT FX',
      reportedPct: repVal,
      reportedDisplay: repVal != null ? formatPctBadgeNum(repVal) : 'N/A',
      constantCurrencyPct: ccVal,
      constantCurrencyDisplay: ccVal != null ? formatPctBadgeNum(ccVal) : 'N/A',
      statusBadge,
      badgeTone,
      bullet: clampQualityBullet(
        diff != null && Math.abs(diff) <= 0.25
          ? 'Headline revenue growth matches underlying demand.'
          : eq?.constantCurrencyNote || 'Organic demand aligns closely with reported sales.',
      ),
    }
  }

  // 3. Headline vs Core / One-Off Check
  let oneOffComparison: Ch01QualityCardsData['oneOffComparison']
  if (visuals?.oneOffComparison) {
    const v = visuals.oneOffComparison
    oneOffComparison = {
      title: 'HEADLINE VS. CORE EARNINGS',
      headlineLabel: v.headlineLabel,
      headlineDisplay: v.headlineDisplay,
      headlineValue: v.headlineValue,
      coreLabel: v.coreLabel,
      coreDisplay: v.coreDisplay,
      coreValue: v.coreValue,
      statusBadge: v.statusBadge,
      badgeTone: eq?.status === 'CLEAN' ? 'green' : v.coreValue != null && v.headlineValue != null && v.coreValue > v.headlineValue ? 'amber' : 'red',
      bullet: clampQualityBullet(v.bullet),
    }
  } else {
    const summaryFirst = [eq?.summary, eq?.gaapVsNonGaapNote].filter(Boolean).join(' ').trim()
    const extractOneOffPair = (src: string) => {
      const headM =
        src.match(/([-+]?\d+(?:\.\d+)?)\s*(?:%|percent)\s+headline\b/i) ??
        src.match(/(?:headline(?:\s+eps)?|headline\s+yoy)[^0-9+-.;!?]{0,24}([-+]?\d+(?:\.\d+)?)\s*(?:%|percent)/i)
      const coreM =
        src.match(/([-+]?\d+(?:\.\d+)?)\s*(?:%|percent)\s+core\b/i) ??
        src.match(/(?:core(?:\s+eps)?|underlying(?:\s+eps)?)[^0-9+-.;!?]{0,32}([-+]?\d+(?:\.\d+)?)\s*(?:%|percent)/i)
      const exQualMatch = src.match(/\b(ex[-\s][A-Za-z][A-Za-z0-9-]{1,18})\b/i)
      return { headM, coreM, exQualifier: exQualMatch ? ` ${exQualMatch[1]}` : '' }
    }
    const fromSum = summaryFirst ? extractOneOffPair(summaryFirst) : { headM: null, coreM: null, exQualifier: '' }
    const fromScript = !fromSum.headM || !fromSum.coreM ? extractOneOffPair(ch1Script) : { headM: null, coreM: null, exQualifier: '' }
    const headM = fromSum.headM ?? fromScript.headM
    const coreM = fromSum.coreM ?? fromScript.coreM
    const exQualifier = fromSum.exQualifier || fromScript.exQualifier

    if (headM && coreM) {
      const hVal = Number(headM[1])
      const cVal = Number(coreM[1])
      oneOffComparison = {
        title: 'HEADLINE VS. CORE EARNINGS',
        headlineLabel: 'Headline YoY',
        headlineDisplay: formatPctBadgeNum(hVal),
        headlineValue: hVal,
        coreLabel: `Core EPS${exQualifier}`,
        coreDisplay: formatPctBadgeNum(cVal),
        coreValue: cVal,
        statusBadge: exQualifier ? `ONE-OFF DISTORTION` : 'CORE ADJUSTED',
        badgeTone: hVal < 0 && cVal > 0 ? 'amber' : 'neutral',
        bullet: clampQualityBullet(
          hVal < 0 && cVal > 0
            ? `One-off item masked ${formatPctBadgeNum(cVal)} core earnings growth.`
            : eq?.summary,
        ),
      }
    } else {
      const epsMetric = ex.headlineMetrics.find((m) => m.unit === 'eps' || m.id.toLowerCase().includes('eps'))
      const fcfMetric = ex.headlineMetrics.find((m) => m.id.toLowerCase().includes('fcf') || m.label.toLowerCase().includes('free cash'))
      const fcfConv = ex.forensicQuality?.cashConversion?.fcfConversionPct
      const hVal = epsMetric?.yoyPct ?? null
      const cVal = fcfMetric?.yoyPct ?? fcfConv ?? hVal

      oneOffComparison = {
        title: 'EARNINGS & CASH QUALITY',
        headlineLabel: epsMetric ? `${epsMetric.label} YoY` : 'Headline EPS YoY',
        headlineDisplay: hVal != null ? formatPctBadgeNum(hVal) : (epsMetric?.actualDisplay ?? 'N/A'),
        headlineValue: hVal,
        coreLabel: fcfMetric?.yoyPct != null ? 'FCF Growth YoY' : 'FCF Conversion',
        coreDisplay:
          fcfMetric?.yoyPct != null
            ? formatPctBadgeNum(fcfMetric.yoyPct)
            : fcfConv != null
              ? `${fcfConv.toFixed(0)}%`
              : 'CLEAN',
        coreValue: cVal,
        statusBadge: eq?.flagLabel ? eq.flagLabel.slice(0, 22) : eq?.status === 'CLEAN' ? 'CLEAN CORE PRINT' : 'WATCH CASH MIX',
        badgeTone: eq?.status === 'CLEAN' ? 'green' : eq?.status === 'DISTORTED' ? 'red' : 'amber',
        bullet: clampQualityBullet(eq?.summary || 'Core earnings match reported operating momentum.'),
      }
    }
  }

  return { gaapBridge, fxComparison, oneOffComparison }
}

export function extractCh01GuidingQuestion(plan: EarningsVideoPlan): string {
  const ch = plan.chapters.find((c) => c.id === 'ch01_verdict')
  const script = ch?.scriptText?.trim() ?? ''
  const questions = script.match(/[^.!?]+\?/g)
  if (questions && questions.length > 0) {
    const rawLast = questions[questions.length - 1]!.trim()
    const colonIdx = rawLast.lastIndexOf(':')
    let candidate = rawLast
    if (colonIdx > 0) {
      const afterColon = rawLast.slice(colonIdx + 1).trim()
      if (afterColon.split(/\s+/).length >= 5) {
        candidate = afterColon
      }
    }
    const clean = candidate.replace(/\s+/g, ' ').trim()
    return clean.charAt(0).toUpperCase() + clean.slice(1)
  }
  const topKpi = plan.extraction.focusKpis[0]?.name ?? 'core operating momentum'
  return `Can ${plan.companyName} sustain ${topKpi} without sacrificing cash discipline?`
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
