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
  type BeatMissStatus,
  type EarningsExtraction,
  type EarningsMetricRow,
  type EarningsReactionAnalysis,
  type EarningsReactionHypothesis,
  type EarningsVideoPlan,
} from './earnings-types'

/**
 * Einheitliche Source-of-Truth für BEAT / MISS / IN-LINE einer Headline-Metrik
 * (verhindert Abweichungen zwischen Live-Spotlight und Recap-Scorecard).
 */
export function resolveMetricBeatMissStatus(metric: EarningsMetricRow): BeatMissStatus {
  if (metric.status === 'MISS') {
    return 'MISS'
  }
  if (
    metric.deltaDisplay &&
    (/^-\s*[$€£¥]?\s*\d/.test(metric.deltaDisplay.trim()) || /\bmiss(?:ed)?\b/i.test(metric.deltaDisplay))
  ) {
    return 'MISS'
  }
  if (metric.surprisePct != null && Number.isFinite(metric.surprisePct) && metric.surprisePct < -0.5) {
    return 'MISS'
  }
  if (metric.surpriseAbs != null && Number.isFinite(metric.surpriseAbs) && metric.surpriseAbs < -0.005) {
    return 'MISS'
  }
  if (
    metric.actualValue != null &&
    metric.consensusValue != null &&
    Number.isFinite(metric.actualValue) &&
    Number.isFinite(metric.consensusValue)
  ) {
    let act = metric.actualValue
    let con = metric.consensusValue
    if ((metric.unit === 'money_m' || metric.unit === 'money_b' || !metric.normalizedUnit) && act !== 0 && con !== 0) {
      const absA = Math.abs(act)
      const absC = Math.abs(con)
      const ratio = Math.max(absA, absC) / Math.min(absA, absC)
      if (ratio >= 400 && ratio <= 2500) {
        if (absA < absC) act *= 1000
        else con *= 1000
      }
    }
    const absDiff = act - con
    if (metric.unit === 'pct') {
      const diffBps = Math.round(absDiff * 100)
      return diffBps > 15 ? 'BEAT' : diffBps < -15 ? 'MISS' : 'IN-LINE'
    }
    if (con !== 0) {
      const pct = Math.round((absDiff / Math.abs(con)) * 1000) / 10
      return pct > 0.5 ? 'BEAT' : pct < -0.5 ? 'MISS' : 'IN-LINE'
    }
    return absDiff > 0 ? 'BEAT' : absDiff < 0 ? 'MISS' : 'IN-LINE'
  }
  return metric.status
}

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

function resolveEffectiveChapterTempo(
  plan: EarningsVideoPlan,
  ch?: EarningsVideoPlan['chapters'][number] | null,
): 1 | 1.1 | 1.12 {
  return ch?.tempoApplied && ch.tempoApplied > 1 ? 1 : resolveEarningsTempo(plan.wiedergabeTempo)
}

const SPOKEN_NUM_WORD_RE =
  /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion)\b/i

const SPOKEN_UNIT_WORD_RE =
  /\b(?:billion|million|trillion|thousand|percent|percentage|dollars?|euros?|pounds?|yen|point|basis\s+points?|times)\b/i

function sentenceHasNumericEvidence(sentence: string): boolean {
  if (/\d/.test(sentence)) return true
  return SPOKEN_NUM_WORD_RE.test(sentence) && SPOKEN_UNIT_WORD_RE.test(sentence)
}

const REACTION_TEASER_RE =
  /\b(?:why\s+did|why\s+are|what\s+drove|drivers?\s+behind|forces?\s+likely|explain\s+the\s+move|reacted\s+so|after[-\s]?hours\s+(?:traders|buyers|sellers|reaction|rally|surge|drop|sell[-\s]?off))\b/i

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
  reactionDriversFrame: number | null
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

const QUALITY_CARD0_PRIMARY_RE =
  /\b(?:gaap\s+(?:vs\.?|versus|to)\s+non[-\s]?gaap|non[-\s]?gaap\s+(?:vs\.?|versus)\s+gaap|stock[-\s]?based(?:\s+compensation)?|\bsbc\b|restructur\w*|pre[-\s]?tax\s+(?:adjust\w*|charge\w*|add[-\s]?back\w*)|reconcil\w*|add[-\s]?back\w*|bridge)\b/i
const QUALITY_CARD0_RE =
  /\b(?:gaap\s+(?:vs\.?|versus|to)\s+non[-\s]?gaap|non[-\s]?gaap\s+(?:vs\.?|versus)\s+gaap|stock[-\s]?based(?:\s+compensation)?|\bsbc\b|restructur\w*|pre[-\s]?tax\s+(?:adjust\w*|charge\w*|add[-\s]?back\w*)|reconcil\w*|add[-\s]?back\w*|bridge|non[-\s]?gaap|gaap)\b/i
const QUALITY_CARD1_RE =
  /\b(?:constant[-\s]?currency|foreign\s+exchange|\bfx\b|currency\s+(?:swing|impact|distortion|headwind|tailwind|noise|effect)|zero\s+fx|exchange\s+rate)\b/i
const QUALITY_CARD2_RE =
  /\b(?:core\s+(?:eps|earnings)|headline\s+(?:eps|yoy|earnings)|one[-\s]?off|one[-\s]?time|ex[-\s](?!fx\b|currency\b)[a-z][a-z0-9-]{1,18}|excluding\s+(?:the\s+)?(?:one[-\s]?off|one[-\s]?time|gain|charge|sale|benefit|[a-z]+\s+gain)|prepayment|tax\s+(?:benefit|rate|windfall)|ampere|unusual\s+(?:gain|item|charge))\b/i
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
  const ch = plan.chapters.find((c) => c.id === 'ch01_verdict')
  const tempo = resolveEffectiveChapterTempo(plan, ch)
  const isSinglePreview = plan.singleChapterPreview === true
  const adjustedWordTimings =
    ch && ch.wordTimings.length > 0 && !isSinglePreview
      ? adjustEarningsWordTimingsForCuts(ch.wordTimings, detectEarningsAudioStutterCutsMs(ch))
      : ch?.wordTimings ?? []
  const effectiveCh = ch ? { ...ch, wordTimings: adjustedWordTimings } : null
  const sentences = effectiveCh ? splitEarningsSentencesWithFrames(effectiveCh, durationInFrames, tempo) : []
  const metrics = plan.extraction.headlineMetrics.slice(0, 4)

  // 1. Breaking-Earnings Hook Window (~8–22s am Anfang, nie über ~34% bei normalen Kapiteln)
  const hookMin = Math.min(Math.max(30, Math.round(durationInFrames * 0.1)), 240)
  const hookMax = Math.min(Math.max(hookMin + 60, Math.round(durationInFrames * 0.34)), 660)

  const transitionBeat = beats.find((b, idx) => {
    if (idx === 0) return false
    const f = normalizeFocusId(b.focusTarget ?? '')
    return Boolean(
      f &&
        f !== 'reaction_hero' &&
        f !== 'reaction_drivers' &&
        !f.includes('quality') &&
        !f.includes('verdict') &&
        !f.includes('summary'),
    )
  })

  const rxDriverBeat = beats.find((b) => normalizeFocusId(b.focusTarget ?? '') === 'reaction_drivers')
  const rxDriverSent = sentences.find(
    (s) =>
      s.startFrame >= 36 &&
      s.startFrame < hookMax - 36 &&
      /\b(?:why\s+did|why\s+are|why\s+(?:the\s+market|traders)|reacted\s+so|what\s+drove|drivers?\s+behind|forces?\s+likely|two\s+forces|three\s+forces|explain\s+the\s+move|after[-\s]?hours\s+(?:traders|buyers|sellers|reaction)|market\s+reacted)\b/i.test(
        s.text,
      ),
  )

  const firstWalkthroughSent = sentences.find((s) => {
    if (s.startFrame < hookMin) return false
    const hasEvidence =
      sentenceHasNumericEvidence(s.text) ||
      metrics.some((m) => sentenceContainsNumericValue(s.text, m.actualValue, m.actualDisplay, m.unit))
    if (!hasEvidence) return false
    if (
      REACTION_TEASER_RE.test(s.text) &&
      !metrics.some((m) => sentenceContainsNumericValue(s.text, m.actualValue, m.actualDisplay, m.unit))
    ) {
      return false
    }
    return metrics.some((m) => scoreMetricMentionInText(s.text, m) >= 6)
  })

  const transitionBeatFrame =
    transitionBeat && transitionBeat.localFrom >= Math.round(durationInFrames * 0.08) && transitionBeat.localFrom <= Math.round(durationInFrames * 0.34)
      ? transitionBeat.localFrom
      : null

  const validTransitionBeatFrame =
    rxDriverSent && firstWalkthroughSent && transitionBeatFrame != null && transitionBeatFrame < firstWalkthroughSent.startFrame - 24
      ? null
      : transitionBeatFrame

  const rawHookEnd = earliestFrame([validTransitionBeatFrame, firstWalkthroughSent?.startFrame]) ?? Math.round(durationInFrames * 0.18)
  const rxFloor = rxDriverSent ? Math.min(hookMax, rxDriverSent.startFrame + 90) : hookMin
  const scoreboardStartFrame = Math.min(
    Math.max(30, durationInFrames - 120),
    Math.max(hookMin, Math.min(hookMax, Math.max(rxFloor, rawHookEnd))),
  )

  // 1B. After-Hours Reaction Drivers Sub-Act (zwischen Breaking Hook und Scoreboard-Start)
  let reactionDriversFrame: number | null = null
  const candidateRxFrame =
    (rxDriverBeat && rxDriverBeat.localFrom >= 36 && rxDriverBeat.localFrom < scoreboardStartFrame - 36
      ? rxDriverBeat.localFrom
      : null) ??
    (rxDriverSent && rxDriverSent.startFrame < scoreboardStartFrame - 36 ? rxDriverSent.startFrame : null) ??
    null
  if (candidateRxFrame != null) {
    reactionDriversFrame = candidateRxFrame
  } else if (scoreboardStartFrame >= 165) {
    reactionDriversFrame = Math.round(scoreboardStartFrame * 0.46)
  }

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
      .map((s, sIdx) => {
        const baseScore = scoreMetricMentionInText(s.text, m)
        if (baseScore <= 0) return { s, sIdx, score: 0 }
        const hasMetricNum = sentenceContainsNumericValue(s.text, m.actualValue, m.actualDisplay, m.unit)
        const hasAnyNum = sentenceHasNumericEvidence(s.text)
        let score = baseScore
        if (hasMetricNum) {
          score += 10
        } else if (
          hasAnyNum &&
          /\b(?:beat|beats|beating|miss|missed|missing|consensus|estimate|estimates|expectation|expectations|hit|reached|landed|climbed|rose|fell|came\s+in|printed|clearing|versus)\b/i.test(
            s.text,
          )
        ) {
          score += 4
        }
        if (REACTION_TEASER_RE.test(s.text) && !hasMetricNum) {
          score -= 8
        }
        return { s, sIdx, score }
      })
      .filter((x) => x.s.startFrame >= scoreboardStartFrame && x.s.startFrame < maxMetricSearchFrame && x.score > 0)

    const bestStrong = metricSentences.find((x) => x.score >= 10) ?? metricSentences.find((x) => x.score >= 6)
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
  const validQualityBeatFrame = (b: TimedEarningsBeat | undefined): number | null =>
    b && b.localFrom >= qualityFlagFrame && b.localFrom < verdictSummaryFrame ? b.localFrom : null

  const qualBeat0 = beats.find((x) => {
    const f = normalizeFocusId(x.focusTarget ?? '')
    return f.includes('gaap') || f.includes('bridge')
  })
  const qualBeat1 = beats.find((x) => {
    const f = normalizeFocusId(x.focusTarget ?? '')
    return f.includes('fx') || f.includes('currency')
  })
  const qualBeat2 = beats.find((x) => {
    const f = normalizeFocusId(x.focusTarget ?? '')
    return f.includes('oneoff') || f.includes('one_off') || f.includes('core')
  })

  const qualitySents = sentences.filter((s) => s.startFrame >= qualityFlagFrame && s.startFrame < verdictSummaryFrame)
  const qSent0 =
    qualitySents.find((s) => QUALITY_CARD0_PRIMARY_RE.test(s.text)) ??
    qualitySents.find(
      (s) =>
        QUALITY_CARD0_RE.test(s.text) &&
        !QUALITY_CARD1_RE.test(s.text) &&
        !/\b(?:core\s+(?:eps|earnings)|one[-\s]?off|one[-\s]?time)\b/i.test(s.text),
    )
  const qSent1 = qualitySents.find((s) => QUALITY_CARD1_RE.test(s.text))
  const qSent2 = qualitySents.find(
    (s) =>
      QUALITY_CARD2_RE.test(s.text) &&
      (!QUALITY_CARD1_RE.test(s.text) || /\b(?:core\s+(?:eps|earnings)|headline\s+eps|one[-\s]?off|one[-\s]?time)\b/i.test(s.text)) &&
      (!qSent1 || s.index !== qSent1.index || /\b(?:core\s+(?:eps|earnings)|one[-\s]?off|one[-\s]?time)\b/i.test(s.text)),
  )

  const wordHitInQualitySent = (sent: TimedEarningsScriptSentence | undefined, phrases: string[]): number | null => {
    if (!sent || adjustedWordTimings.length === 0 || sent.wordIdx == null) return null
    const sIdx = sentences.indexOf(sent)
    const nextSent = sIdx >= 0 ? sentences[sIdx + 1] : undefined
    const maxW = nextSent?.wordIdx != null ? Math.max(sent.wordIdx, nextSent.wordIdx - 1) : adjustedWordTimings.length - 1
    let best: number | null = null
    for (const p of phrases) {
      const hit = findEarningsPhraseMatchInWordTimings({
        wordTimings: adjustedWordTimings,
        phrase: p,
        tempo,
        minWordIdx: sent.wordIdx,
        maxWordIdx: maxW,
        minFrame: qualityFlagFrame,
        maxFrame: verdictSummaryFrame - 12,
      })
      if (hit && (best == null || hit.frame < best)) best = hit.frame
    }
    return best
  }

  let q1SentFrame = qSent1?.startFrame ?? null
  if (qSent1 && qSent0 && qSent1.index === qSent0.index) {
    q1SentFrame = wordHitInQualitySent(qSent1, ['constant currency', 'foreign exchange', 'FX']) ?? q1SentFrame
  }
  let q2SentFrame = qSent2?.startFrame ?? null
  if (qSent2 && ((qSent1 && qSent2.index === qSent1.index) || (qSent0 && qSent2.index === qSent0.index))) {
    q2SentFrame = wordHitInQualitySent(qSent2, ['core EPS', 'headline EPS', 'one-off', 'one-time', 'excluding']) ?? q2SentFrame
  }

  const rawQ0 = Math.max(
    qualityFlagFrame,
    qSent0?.startFrame ?? validQualityBeatFrame(qualBeat0) ?? qualityFlagFrame,
  )
  const rawQ1 = Math.max(
    qualityFlagFrame,
    q1SentFrame ?? validQualityBeatFrame(qualBeat1) ?? Math.round(qualityFlagFrame + qSpan * 0.34),
  )
  const rawQ2 = Math.max(
    qualityFlagFrame,
    q2SentFrame ?? validQualityBeatFrame(qualBeat2) ?? Math.round(qualityFlagFrame + qSpan * 0.68),
  )

  const orderedQCards = (
    [
      { cardIdx: 0 as const, startFrame: rawQ0 },
      { cardIdx: 1 as const, startFrame: rawQ1 },
      { cardIdx: 2 as const, startFrame: rawQ2 },
    ] as { cardIdx: 0 | 1 | 2; startFrame: number }[]
  ).sort((a, b) => (a.startFrame !== b.startFrame ? a.startFrame - b.startFrame : a.cardIdx - b.cardIdx))

  const resolvedQCards: { cardIdx: 0 | 1 | 2; startFrame: number }[] = []
  let prevQFrame = qualityFlagFrame - 15
  for (let i = 0; i < orderedQCards.length; i++) {
    const item = orderedQCards[i]!
    const f = i === 0 ? qualityFlagFrame : Math.max(prevQFrame + 15, Math.min(verdictSummaryFrame - 12, item.startFrame))
    resolvedQCards.push({ cardIdx: item.cardIdx, startFrame: f })
    prevQFrame = f
  }

  const qualityCardFrames: [number, number, number] = [
    resolvedQCards.find((x) => x.cardIdx === 0)?.startFrame ?? qualityFlagFrame,
    resolvedQCards.find((x) => x.cardIdx === 1)?.startFrame ?? Math.round(qualityFlagFrame + qSpan * 0.34),
    resolvedQCards.find((x) => x.cardIdx === 2)?.startFrame ?? Math.round(qualityFlagFrame + qSpan * 0.68),
  ]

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
    for (let i = resolvedQCards.length - 1; i >= 0; i--) {
      if (frame >= resolvedQCards[i]!.startFrame) return resolvedQCards[i]!.cardIdx
    }
    return resolvedQCards[0]?.cardIdx ?? 0
  }

  return {
    reactionDriversFrame,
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

export function deriveCh01ReactionAnalysis(ex: EarningsExtraction): EarningsReactionAnalysis {
  if (ex.reactionAnalysis && ex.reactionAnalysis.hypotheses?.length > 0) {
    return {
      marketSignalBadge: (ex.reactionAnalysis.marketSignalBadge || 'MARKET REACTION').trim().toUpperCase(),
      verdictSummary: fitCleanBullet(
        ex.reactionAnalysis.verdictSummary,
        ex.stockReactionSummary || 'Post-earnings reaction driven by print surprise and outlook.',
        { maxLen: 92 },
      ),
      hypotheses: ex.reactionAnalysis.hypotheses.slice(0, 3).map((h, idx) => ({
        id: h.id || `rx_${idx + 1}`,
        driverTitle: h.driverTitle.trim() || `Driver ${idx + 1}`,
        impact: h.impact === 'BULLISH' || h.impact === 'BEARISH' ? h.impact : 'MIXED',
        weightLabel:
          h.weightLabel?.trim().toUpperCase() ||
          (idx === 0 ? 'PRIMARY CATALYST' : idx === 1 ? 'SECONDARY DRIVER' : 'MARKET OVERHANG'),
        explanation: fitCleanBullet(h.explanation, h.driverTitle, { maxLen: 82 }),
        evidenceAnchor: fitCleanBullet(h.evidenceAnchor, ex.quarterLabel, { maxLen: 40 }),
      })),
      overreactionCheck: fitCleanBullet(
        ex.reactionAnalysis.overreactionCheck,
        'Forward guidance and valuation determine whether the initial move holds.',
        { maxLen: 85 },
      ),
    }
  }

  const pct = ex.stockReactionPct
  const up = pct != null && pct > 0.2
  const down = pct != null && pct < -0.2
  const gDir = ex.guidance.direction
  const gVerdict = ex.guidance.guidanceVerdict
  const metrics = ex.headlineMetrics.slice(0, 4)
  const topBeat = [...metrics]
    .filter((m) => resolveMetricBeatMissStatus(m) === 'BEAT')
    .sort((a, b) => Math.abs(b.surprisePct ?? 0) - Math.abs(a.surprisePct ?? 0))[0]
  const topMiss = [...metrics]
    .filter((m) => resolveMetricBeatMissStatus(m) === 'MISS')
    .sort((a, b) => Math.abs(b.surprisePct ?? 0) - Math.abs(a.surprisePct ?? 0))[0]
  const topKpi = ex.focusKpis[0]

  const marketSignalBadge = up
    ? topMiss
      ? 'RELIEF RALLY'
      : gVerdict === 'BEAT & RAISE' || gDir === 'RAISED'
        ? 'BEAT & RALLY'
        : 'BULLISH REACTION'
    : down
      ? topBeat && (gDir === 'LOWERED' || gVerdict === 'BEAT & LOWER')
        ? 'GUIDANCE RESET'
        : topBeat
          ? 'SELL-THE-NEWS'
          : 'EXPECTATION RESET'
      : 'BALANCED PRINT'

  const hypotheses: EarningsReactionHypothesis[] = []

  if (up && topKpi) {
    hypotheses.push({
      id: 'rx_kpi',
      driverTitle: topKpi.name,
      impact: 'BULLISH',
      weightLabel: 'PRIMARY CATALYST',
      explanation: fitCleanBullet(
        topKpi.whyItMovesStock,
        `${topKpi.name} beat models and boosted forward visibility.`,
        { maxLen: 82 },
      ),
      evidenceAnchor: topKpi.yoyDisplay || topKpi.actualDisplay,
    })
  } else if (down && (gDir === 'LOWERED' || gVerdict === 'BEAT & LOWER')) {
    hypotheses.push({
      id: 'rx_guidance',
      driverTitle: 'Forward Guidance Caution',
      impact: 'BEARISH',
      weightLabel: 'PRIMARY CATALYST',
      explanation: fitCleanBullet(
        ex.guidance.summaryNote,
        `Outlook came in ${ex.guidance.deltaDisplay || 'below consensus'}.`,
        { maxLen: 82 },
      ),
      evidenceAnchor: ex.guidance.deltaDisplay || ex.guidance.guidanceDisplay,
    })
  } else if (topBeat && up) {
    hypotheses.push({
      id: 'rx_beat',
      driverTitle: `${topBeat.label} Upside`,
      impact: 'BULLISH',
      weightLabel: 'PRIMARY CATALYST',
      explanation: fitCleanBullet(
        `${topBeat.label} beat estimates by ${topBeat.deltaDisplay}.`,
        `${topBeat.label} beat Wall Street consensus.`,
        { maxLen: 82 },
      ),
      evidenceAnchor: `${topBeat.actualDisplay} vs ${topBeat.consensusDisplay}`,
    })
  } else if (topMiss && down) {
    hypotheses.push({
      id: 'rx_miss',
      driverTitle: `${topMiss.label} Shortfall`,
      impact: 'BEARISH',
      weightLabel: 'PRIMARY CATALYST',
      explanation: fitCleanBullet(
        `${topMiss.label} missed estimates by ${topMiss.deltaDisplay}.`,
        `${topMiss.label} trailed Wall Street consensus.`,
        { maxLen: 82 },
      ),
      evidenceAnchor: `${topMiss.actualDisplay} vs ${topMiss.consensusDisplay}`,
    })
  } else {
    hypotheses.push({
      id: 'rx_headline',
      driverTitle: `${ex.quarterLabel} Headline Print`,
      impact: up ? 'BULLISH' : down ? 'BEARISH' : 'MIXED',
      weightLabel: 'PRIMARY CATALYST',
      explanation: fitCleanBullet(
        ex.stockReactionSummary,
        'Initial reaction weighed headline numbers against expectations.',
        { maxLen: 82 },
      ),
      evidenceAnchor: pct != null ? `${pct > 0 ? '+' : ''}${pct.toFixed(1)}% move` : ex.quarterLabel,
    })
  }

  // Hypothesis 2: Guidance or KPI complement
  if (hypotheses[0]?.id !== 'rx_guidance' && ex.guidance.periodLabel) {
    const gImpact: 'BULLISH' | 'BEARISH' | 'MIXED' =
      gDir === 'RAISED' ? 'BULLISH' : gDir === 'LOWERED' ? 'BEARISH' : 'MIXED'
    hypotheses.push({
      id: 'rx_guidance_2',
      driverTitle: `${ex.guidance.periodLabel} ${ex.guidance.metricLabel} Outlook`,
      impact: gImpact,
      weightLabel: 'SECONDARY DRIVER',
      explanation: fitCleanBullet(
        ex.guidance.summaryNote,
        `Management ${gDir.toLowerCase()} guidance versus consensus.`,
        { maxLen: 82 },
      ),
      evidenceAnchor: ex.guidance.deltaDisplay || ex.guidance.direction,
    })
  } else if (hypotheses[0]?.id !== 'rx_kpi' && topKpi) {
    hypotheses.push({
      id: 'rx_kpi_2',
      driverTitle: topKpi.name,
      impact: topKpi.status === 'MISS' ? 'BEARISH' : topKpi.status === 'BEAT' ? 'BULLISH' : 'MIXED',
      weightLabel: 'SECONDARY DRIVER',
      explanation: fitCleanBullet(
        topKpi.filingNote || topKpi.whyItMovesStock,
        `${topKpi.name} printed ${topKpi.actualDisplay}.`,
        { maxLen: 82 },
      ),
      evidenceAnchor: topKpi.yoyDisplay || topKpi.actualDisplay,
    })
  }

  // Hypothesis 3: Overhang / Watch Item (Miss, Cash/CapEx, or Valuation)
  if (topMiss && hypotheses.every((h) => h.id !== 'rx_miss')) {
    hypotheses.push({
      id: 'rx_overhang_miss',
      driverTitle: `${topMiss.label} Overhang`,
      impact: 'BEARISH',
      weightLabel: 'MARKET OVERHANG',
      explanation: fitCleanBullet(
        `Investors still watch ${topMiss.label} at ${topMiss.actualDisplay} vs ${topMiss.consensusDisplay}.`,
        `${topMiss.label} lagged consensus expectations.`,
        { maxLen: 82 },
      ),
      evidenceAnchor: topMiss.deltaDisplay,
    })
  } else if (ex.guidance.forwardMultipleValue != null) {
    hypotheses.push({
      id: 'rx_overhang_val',
      driverTitle: 'Valuation Expectations Bar',
      impact: ex.guidance.forwardMultipleValue >= 32 ? 'MIXED' : 'BULLISH',
      weightLabel: 'MARKET OVERHANG',
      explanation: fitCleanBullet(
        ex.guidance.forwardMultipleNote,
        `Trading at ${ex.guidance.forwardMultipleValue.toFixed(1)}x forward earnings leaves little room for error.`,
        { maxLen: 82 },
      ),
      evidenceAnchor: `${ex.guidance.forwardMultipleValue.toFixed(1)}x ${ex.guidance.forwardMultipleLabel || 'Fwd P/E'}`,
    })
  }

  const overreactionCheck = up && (gDir === 'RAISED' || gVerdict === 'BEAT & RAISE')
    ? 'Reaction looks grounded while forward guidance backs the thesis.'
    : down && topBeat && gDir !== 'LOWERED'
      ? 'Sell-off may overshoot if core demand holds next quarter.'
      : down && gDir === 'LOWERED'
        ? 'Caution appears warranted until guidance stabilizes again.'
        : 'Move reflects expectations resetting to updated forward numbers.'

  return {
    marketSignalBadge,
    verdictSummary: fitCleanBullet(
      ex.stockReactionSummary,
      'After-hours traders repriced expectations on print quality and guidance.',
      { maxLen: 92 },
    ),
    hypotheses: hypotheses.slice(0, 3),
    overreactionCheck,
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
    const negOrMiss = metrics.filter((m) => (m.actualValue != null && m.actualValue < 0) || resolveMetricBeatMissStatus(m) === 'MISS')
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
    const beatsList = metrics.filter((m) => resolveMetricBeatMissStatus(m) === 'BEAT')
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
  const chosenStatus = chosen ? resolveMetricBeatMissStatus(chosen) : 'IN-LINE'
  const metricTone: 'green' | 'red' | 'neutral' =
    chosenStatus === 'BEAT' && !(chosen?.actualValue != null && chosen.actualValue < 0)
      ? 'green'
      : chosenStatus === 'MISS' || (chosen?.actualValue != null && chosen.actualValue < 0)
        ? 'red'
        : 'neutral'

  return {
    eyebrow,
    metricLabel: (chosen?.label ?? 'HEADLINE METRIC').toUpperCase(),
    metricDisplay: chosen?.actualDisplay ?? 'N/A',
    metricBadge: chosen ? `${chosenStatus} · ${chosen.deltaDisplay}` : 'REPORTED',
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

function normalizeCompactMillionsInLabel(text: string): string {
  return text
    .replace(
      /([$€£¥])\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(?:million|M)\b/gi,
      (full, sym: string, num: string) => {
        const n = Number(num.replace(/,/g, ''))
        if (!Number.isFinite(n) || Math.abs(n) < 1000) return full
        return `${sym}${(Math.round((n / 1000) * 100) / 100).toFixed(2)}B`
      },
    )
    .replace(
      /(?<![A-Za-z$€£¥])((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)[-\s]+million\b/gi,
      (full, num: string) => {
        const n = Number(num.replace(/,/g, ''))
        if (!Number.isFinite(n) || Math.abs(n) < 1000) return full
        return `${(Math.round((n / 1000) * 100) / 100).toFixed(2)} billion`
      },
    )
}

function clampAtWordBoundary(text: string, maxLen: number): string {
  const clean = text.replace(/(\.\.\.|…)+/g, '').replace(/\s+/g, ' ').trim()
  if (clean.length <= maxLen) return clean
  const head = clean.slice(0, maxLen)
  const lastPeriod = head.lastIndexOf('.')
  if (lastPeriod >= Math.floor(maxLen * 0.55)) {
    return head.slice(0, lastPeriod + 1).trim()
  }
  const lastSpace = head.lastIndexOf(' ')
  const cut = lastSpace >= Math.floor(maxLen * 0.55) ? head.slice(0, lastSpace).trim() : head.trim()
  return /[.!?]$/.test(cut) ? cut : `${cut.replace(/[,;:\-]+$/, '')}.`
}

export function fitCleanBullet(
  raw: string | null | undefined,
  fallback: string,
  opts?: { maxLen?: number; excludeRe?: RegExp; requireRe?: RegExp },
): string {
  const maxLen = opts?.maxLen ?? 75
  const clean = normalizeCompactMillionsInLabel((raw ?? '').replace(/\s+/g, ' ').trim())
  if (clean) {
    const clauses = clean
      .split(/(?<=[.!?])\s+|\s*[;|]\s*/)
      .map((s) => s.trim())
      .filter(Boolean)
    for (const clause of clauses) {
      if (clause.includes('...') || clause.includes('…')) continue
      if (opts?.excludeRe && opts.excludeRe.test(clause)) continue
      if (opts?.requireRe && !opts.requireRe.test(clause)) continue
      if (clause.length <= maxLen) {
        return clause
      }
      const commaHead = clause.split(/\s*,\s+/)[0]?.trim()
      if (
        commaHead &&
        commaHead.length >= 22 &&
        commaHead.length <= maxLen - 1 &&
        !commaHead.includes('...') &&
        !commaHead.includes('…') &&
        (!opts?.excludeRe || !opts.excludeRe.test(commaHead)) &&
        (!opts?.requireRe || opts.requireRe.test(commaHead))
      ) {
        return /[.!?]$/.test(commaHead) ? commaHead : `${commaHead}.`
      }
    }
  }
  const safeFallback = normalizeCompactMillionsInLabel(fallback.replace(/(\.\.\.|…)+/g, '').trim())
  return clampAtWordBoundary(safeFallback, maxLen)
}

function formatPctOneDecimal(v: number): string {
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`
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
  const numPattern = '[$€£]?\\s*(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?\\s*(?:billion|million|[BM])?'
  const m1 = text.match(
    new RegExp(
      `(${numPattern})\\s+(?:in\\s+|of\\s+)?${keywordRe.source}`,
      'i',
    ),
  )
  const m2 = text.match(
    new RegExp(
      `${keywordRe.source}[^0-9$€£\\n.;!?]{0,18}(${numPattern})`,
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
  const preTaxCombined =
    parseAdjustmentDriverText(
      eq?.gaapVsNonGaapNote?.trim() || combinedText,
      /(?:pre[-\s]?tax\s+(?:adjustments?|charges?|add[-\s]?backs?)|total\s+(?:adjustments?|add[-\s]?backs?))/i,
      'Pre-Tax Adj',
      ccySym,
    ) ??
    parseAdjustmentDriverText(
      combinedText,
      /(?:pre[-\s]?tax\s+(?:adjustments?|charges?|add[-\s]?backs?)|total\s+(?:adjustments?|add[-\s]?backs?))/i,
      'Pre-Tax Adj',
      ccySym,
    )

  const buildStructuredBridgeBullet = (
    gDisp: string,
    nDisp: string,
    gVal: number | null,
    nVal: number | null,
    drivers: { label: string; amountDisplay: string }[],
  ): string => {
    const hasSpread = gVal != null && nVal != null && Math.abs(nVal - gVal) > 0.01
    if (!hasSpread) return 'Clean GAAP print with zero restructuring add-backs.'
    if (preTaxCombined) {
      const cand1 = `${gDisp} GAAP vs. ${nDisp} Non-GAAP EPS (+${preTaxCombined.amountDisplay} pre-tax adjustments).`
      if (cand1.length <= 75) return cand1
      const cand2 = `${gDisp} GAAP vs. ${nDisp} Non-GAAP (+${preTaxCombined.amountDisplay} pre-tax adjustments).`
      if (cand2.length <= 75) return cand2
      const cand3 = `${gDisp} GAAP vs. ${nDisp} Non-GAAP (+${preTaxCombined.amountDisplay} pre-tax adj.).`
      if (cand3.length <= 75) return cand3
    }
    if (drivers.length > 0) {
      const drvCand = `${gDisp} GAAP vs. ${nDisp} Non-GAAP (${drivers.map((d) => `${d.amountDisplay} ${d.label}`).join(', ')}).`
      if (drvCand.length <= 75) return drvCand
      const spreadCand = `Spread driven by ${drivers.map((d) => `${d.amountDisplay} ${d.label}`).join(' & ')}.`
      if (spreadCand.length <= 75) return spreadCand
      const singleCand = `${gDisp} GAAP vs. ${nDisp} Non-GAAP (${drivers[0]!.amountDisplay} ${drivers[0]!.label}).`
      if (singleCand.length <= 75) return singleCand
    }
    return `${gDisp} GAAP vs. ${nDisp} Non-GAAP EPS.`
  }

  if (visuals?.gaapBridge) {
    const visDrivers = visuals.gaapBridge.drivers.slice(0, 3)
    const structuredBullet = buildStructuredBridgeBullet(
      visuals.gaapBridge.gaapDisplay,
      visuals.gaapBridge.nonGaapDisplay,
      visuals.gaapBridge.gaapValue,
      visuals.gaapBridge.nonGaapValue,
      visDrivers,
    )
    gaapBridge = {
      title: 'GAAP VS. NON-GAAP BRIDGE',
      gaapLabel: visuals.gaapBridge.gaapLabel || 'GAAP EPS',
      gaapDisplay: visuals.gaapBridge.gaapDisplay,
      gaapValue: visuals.gaapBridge.gaapValue,
      nonGaapLabel: visuals.gaapBridge.nonGaapLabel || 'Non-GAAP EPS',
      nonGaapDisplay: visuals.gaapBridge.nonGaapDisplay,
      nonGaapValue: visuals.gaapBridge.nonGaapValue,
      drivers: visDrivers,
      bullet: fitCleanBullet(visuals.gaapBridge.bullet, structuredBullet, {
        maxLen: 75,
        excludeRe: /\b(?:constant[-\s]?currency|foreign\s+exchange|\bfx\b)\b/i,
      }),
    }
  } else {
    const gaapSrc = eq?.gaapVsNonGaapNote?.trim() || combinedText
    const gaapMatch =
      gaapSrc.match(/([-+]?[$€£]\s*\d+(?:\.\d+)?)(?!\s*(?:million|billion|[MB]))\s+(?:in\s+)?(?<!non[-\s])GAAP(?:\s+diluted)?(?:\s+EPS)?\b/i) ??
      gaapSrc.match(/(?<!non[-\s])\bGAAP(?:\s+diluted)?(?:\s+EPS|\s+earnings\s+per\s+share)?\s*(?:of|was|at|is|:|=)?\s*([-+]?[$€£]\s*\d+(?:\.\d+)?)(?!\s*(?:million|billion|[MB]))/i) ??
      combinedText.match(/([-+]?[$€£]\s*\d+(?:\.\d+)?)(?!\s*(?:million|billion|[MB]))\s+(?:in\s+)?(?<!non[-\s])GAAP(?:\s+diluted)?(?:\s+EPS)?\b/i) ??
      combinedText.match(/(?<!non[-\s])\bGAAP(?:\s+diluted)?(?:\s+EPS|\s+earnings\s+per\s+share)?\s*(?:of|was|at|is|:|=)?\s*([-+]?[$€£]\s*\d+(?:\.\d+)?)(?!\s*(?:million|billion|[MB]))/i)
    const nonGaapMatch =
      gaapSrc.match(/([-+]?[$€£]\s*\d+(?:\.\d+)?)(?!\s*(?:million|billion|[MB]))\s+(?:in\s+)?Non[-\s]?GAAP(?:\s+diluted)?(?:\s+EPS)?\b/i) ??
      gaapSrc.match(/\bNon[-\s]?GAAP(?:\s+diluted)?(?:\s+EPS|\s+earnings\s+per\s+share)?\s*(?:of|was|at|is|:|=)?\s*([-+]?[$€£]\s*\d+(?:\.\d+)?)(?!\s*(?:million|billion|[MB]))/i) ??
      combinedText.match(/([-+]?[$€£]\s*\d+(?:\.\d+)?)(?!\s*(?:million|billion|[MB]))\s+(?:in\s+)?Non[-\s]?GAAP(?:\s+diluted)?(?:\s+EPS)?\b/i) ??
      combinedText.match(/\bNon[-\s]?GAAP(?:\s+diluted)?(?:\s+EPS|\s+earnings\s+per\s+share)?\s*(?:of|was|at|is|:|=)?\s*([-+]?[$€£]\s*\d+(?:\.\d+)?)(?!\s*(?:million|billion|[MB]))/i)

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
    const gDisp = gaapRaw ?? epsMetric?.actualDisplay ?? 'GAAP'
    const nDisp = nonGaapRaw ?? gDisp
    const bridgeFallback = buildStructuredBridgeBullet(gDisp, nDisp, gaapVal, nonGaapVal, drivers)

    gaapBridge = {
      title: 'GAAP VS. NON-GAAP BRIDGE',
      gaapLabel: 'GAAP EPS',
      gaapDisplay: gDisp,
      gaapValue: gaapVal,
      nonGaapLabel: hasSpread ? 'Non-GAAP EPS' : 'Reported Basis',
      nonGaapDisplay: nDisp,
      nonGaapValue: nonGaapVal ?? gaapVal,
      drivers: drivers.slice(0, 2),
      bullet: fitCleanBullet(
        hasSpread && bridgeFallback.length <= 75 && ((eq?.gaapVsNonGaapNote?.length ?? 0) > 75 || preTaxCombined != null)
          ? bridgeFallback
          : eq?.gaapVsNonGaapNote,
        bridgeFallback,
        { maxLen: 75, excludeRe: /\b(?:constant[-\s]?currency|foreign\s+exchange|\bfx\b)\b/i },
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
      bullet: fitCleanBullet(visuals.fxComparison.bullet, 'Growth matches on reported & constant-FX basis.', {
        excludeRe: /\b(?:non[-\s]?gaap|restructuring|\bsbc\b|ex[-\s][a-z]+)\b/i,
      }),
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

    const fxFallback =
      diff != null && Math.abs(diff) <= 0.25
        ? 'Reported growth matches constant-currency demand.'
        : 'Currency translation added a minor topline swing.'

    fxComparison = {
      title: 'REPORTED VS. CONSTANT FX',
      reportedPct: repVal,
      reportedDisplay: repVal != null ? formatPctBadgeNum(repVal) : 'N/A',
      constantCurrencyPct: ccVal,
      constantCurrencyDisplay: ccVal != null ? formatPctBadgeNum(ccVal) : 'N/A',
      statusBadge,
      badgeTone,
      bullet: fitCleanBullet(
        diff != null && Math.abs(diff) <= 0.25 ? fxFallback : eq?.constantCurrencyNote,
        fxFallback,
        { excludeRe: /\b(?:non[-\s]?gaap|restructuring|\bsbc\b)\b/i },
      ),
    }
  }

  // 3. Headline vs Core / One-Off Check (strikt auf headline_eps_yoy_pct vs core_eps_yoy_pct gebunden)
  const FX_EXCLUDE_RE = /\b(?:constant[-\s]?currency|foreign\s+exchange|\bfx\b|fx\s+added)\b/i
  const EPS_RELEVANT_RE = /\b(?:eps|earnings\s+per\s+share|core\s+earnings|one[-\s]?off|one[-\s]?time|ex[-\s][a-z]|excluding|stripping|without|non[-\s]?gaap|gaap)\b/i
  const NEG_VERB_RE = /\b(?:fell|dropped|declined|down|slipped|shrank|contracted|decreased|dipped|minus|negative|decline|drop)\b/i
  const epsMetricsList = ex.headlineMetrics.filter((m) => m.unit === 'eps' || m.id.toLowerCase().includes('eps'))
  const gaapEpsMetric = epsMetricsList.find((m) => m.accountingBasis === 'GAAP')
  const epsMetricForCard3 = gaapEpsMetric ?? epsMetricsList[0]
  const nonGaapEpsWithPosYoy = epsMetricsList.find((m) => m.accountingBasis === 'Non-GAAP' && m.yoyPct != null && m.yoyPct > 0)

  const summaryFirst = [eq?.summary, eq?.gaapVsNonGaapNote].filter(Boolean).join(' ').trim()
  const factsArr = Array.isArray(ex.facts) ? ex.facts : Object.values(ex.facts ?? {})
  const factsText = factsArr
    .filter((f) => EPS_RELEVANT_RE.test(`${f?.label ?? ''} ${f?.text ?? ''}`))
    .map((f) => `${f.label}: ${f.text}`)
    .join('. ')

  const extractOneOffPair = (src: string) => {
    const sents = src
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && EPS_RELEVANT_RE.test(s))

    let hVal: number | null = null
    let cVal: number | null = null
    let exQualifier = ''

    const applySignedNum = (rawNum: string, contextBefore: string): number | null => {
      const n = Number(rawNum)
      if (!Number.isFinite(n)) return null
      if (!rawNum.startsWith('+') && !rawNum.startsWith('-') && n > 0 && NEG_VERB_RE.test(contextBefore)) {
        return -n
      }
      return n
    }

    for (const s of sents) {
      const exMatch = s.match(/\b(ex[-\s][A-Za-z][A-Za-z0-9-]{1,18})\b/i)
      if (!exQualifier && exMatch) exQualifier = ` ${exMatch[1]}`

      const clauses = s.split(/\s*(?:;|,\s*(?:while|whereas|yet|but|versus|vs\.?))\s*/i).filter(Boolean)
      for (const cl of clauses) {
        if (hVal == null) {
          const hm1 = cl.match(
            /([-+]?\d+(?:\.\d+)?)\s*(?:%|percent)\s+(?:in\s+)?(?:headline(?:\s+eps|\s+yoy)?|(?<!non[-\s]?)\bgaap(?:\s+diluted)?\s+eps|reported(?:\s+diluted)?\s+eps)\b/i,
          )
          const hm2 = cl.match(
            /(?:headline(?:\s+eps|\s+yoy)?|(?<!non[-\s]?)\bgaap(?:\s+diluted)?(?:\s+eps|\s+earnings\s+per\s+share)|reported(?:\s+diluted)?\s+eps)([^.;!?]{0,48}?)([-+]?\d+(?:\.\d+)?)\s*(?:%|percent)/i,
          )
          if (hm1) {
            const idx = hm1.index ?? 0
            hVal = applySignedNum(hm1[1]!, cl.slice(Math.max(0, idx - 28), idx))
          } else if (hm2) {
            const idx = hm2.index ?? 0
            hVal = applySignedNum(hm2[2]!, `${cl.slice(Math.max(0, idx - 18), idx)} ${hm2[1]!}`)
          }
        }
        if (cVal == null) {
          const cm1 = cl.match(
            /([-+]?\d+(?:\.\d+)?)\s*(?:%|percent)\s+(?:in\s+)?(?:core(?:\s+eps|\s+earnings)?|underlying(?:\s+eps)?|ex[-\s][A-Za-z0-9-]+)\b/i,
          )
          const cm2 = cl.match(
            /(?:core(?:\s+eps|\s+earnings)?|underlying(?:\s+eps|\s+earnings)?|adjusted(?:\s+eps|\s+earnings)?|non[-\s]?gaap(?:\s+diluted)?(?:\s+eps|\s+earnings\s+per\s+share)?|(?:ex|excluding|without|stripping(?:\s+out)?)[-\s][A-Za-z0-9-]{2,24})([^.;!?]{0,54}?)([-+]?\d+(?:\.\d+)?)\s*(?:%|percent)/i,
          )
          if (cm1) {
            const idx = cm1.index ?? 0
            cVal = applySignedNum(cm1[1]!, cl.slice(Math.max(0, idx - 28), idx))
          } else if (cm2) {
            const idx = cm2.index ?? 0
            cVal = applySignedNum(cm2[2]!, `${cl.slice(Math.max(0, idx - 18), idx)} ${cm2[1]!}`)
          }
        }
      }
    }
    return { hVal, cVal, exQualifier }
  }

  const fromSum = summaryFirst ? extractOneOffPair(summaryFirst) : { hVal: null, cVal: null, exQualifier: '' }
  const needsScriptScan =
    fromSum.hVal == null ||
    fromSum.cVal == null ||
    Math.abs(fromSum.hVal - fromSum.cVal) < 0.05
  const fromScript = needsScriptScan ? extractOneOffPair(ch1Script) : { hVal: null, cVal: null, exQualifier: '' }
  const fromFacts =
    (fromSum.hVal ?? fromScript.hVal) == null || (fromSum.cVal ?? fromScript.cVal) == null
      ? extractOneOffPair(factsText)
      : { hVal: null, cVal: null, exQualifier: '' }

  const parsedHeadline =
    fromSum.hVal != null && (fromScript.hVal == null || fromSum.hVal !== (fromSum.cVal ?? fromScript.cVal))
      ? fromSum.hVal
      : fromScript.hVal ?? fromFacts.hVal ?? fromSum.hVal
  const parsedCore = fromSum.cVal ?? fromScript.cVal ?? fromFacts.cVal
  const exQualifier =
    (eq?.one_off_label ? ` ${eq.one_off_label}` : '') ||
    fromSum.exQualifier ||
    fromScript.exQualifier ||
    fromFacts.exQualifier

  let oneOffComparison: Ch01QualityCardsData['oneOffComparison']
  const explicitCorePct = eq?.core_eps_yoy_pct ?? visuals?.oneOffComparison?.coreValue ?? null
  let explicitHeadlinePct = eq?.headline_eps_yoy_pct ?? visuals?.oneOffComparison?.headlineValue ?? null

  // Schutz: Wenn visuals.oneOffComparison fälschlich denselben positiven Core-Wert in headlineValue hat,
  // während ein echter negativer Headline-GAAP-Wert existiert, echten Headline-Wert bevorzugen.
  if (
    explicitHeadlinePct != null &&
    explicitCorePct != null &&
    Math.abs(explicitHeadlinePct - explicitCorePct) < 0.05 &&
    parsedHeadline != null &&
    Math.abs(parsedHeadline - explicitCorePct) > 1
  ) {
    explicitHeadlinePct = parsedHeadline
  }

  const resolvedCoreVal =
    explicitCorePct ??
    parsedCore ??
    (parsedHeadline != null && parsedHeadline < 0 ? nonGaapEpsWithPosYoy?.yoyPct : null) ??
    null
  const fallbackEpsYoy =
    gaapEpsMetric?.yoyPct ??
    (resolvedCoreVal == null || epsMetricForCard3?.yoyPct !== resolvedCoreVal ? epsMetricForCard3?.yoyPct : null) ??
    null
  const resolvedHeadlineVal = explicitHeadlinePct ?? parsedHeadline ?? fallbackEpsYoy

  if (visuals?.oneOffComparison || explicitCorePct != null || parsedCore != null || resolvedCoreVal != null) {
    const hVal = resolvedHeadlineVal
    const cVal = resolvedCoreVal ?? fallbackEpsYoy ?? hVal

    const hasDivergence = hVal != null && cVal != null && Math.abs(cVal - hVal) > 1.5
    const fallbackBullet =
      hVal != null && cVal != null && hVal < 0 && cVal > 0
        ? `One-off charge hid ${formatPctOneDecimal(cVal)} core EPS growth.`
        : cVal != null
          ? `Core EPS grew ${formatPctOneDecimal(cVal)} YoY excluding one-offs.`
          : 'Core earnings track cleanly without one-off noise.'

    oneOffComparison = {
      title: 'HEADLINE VS. CORE EARNINGS',
      headlineLabel: visuals?.oneOffComparison?.headlineLabel || 'HEADLINE EPS YOY',
      headlineDisplay:
        hVal != null
          ? formatPctOneDecimal(hVal)
          : visuals?.oneOffComparison?.headlineDisplay || 'N/A',
      headlineValue: hVal,
      coreLabel: 'CORE EPS (EX-ONE-OFF)',
      coreDisplay:
        cVal != null
          ? formatPctOneDecimal(cVal)
          : visuals?.oneOffComparison?.coreDisplay || 'N/A',
      coreValue: cVal,
      statusBadge:
        visuals?.oneOffComparison?.statusBadge ||
        (hasDivergence || exQualifier ? 'ONE-OFF DISTORTION' : 'CLEAN CORE PRINT'),
      badgeTone: eq?.status === 'CLEAN' ? 'green' : hVal != null && cVal != null && cVal > hVal ? 'amber' : 'red',
      bullet: fitCleanBullet(
        visuals?.oneOffComparison?.bullet || eq?.summary,
        fallbackBullet,
        { excludeRe: FX_EXCLUDE_RE },
      ),
    }
  } else {
    const hVal = epsMetricForCard3?.yoyPct ?? null
    const cVal = hVal
    const fallbackBullet =
      cVal != null
        ? `Core EPS rose ${formatPctOneDecimal(cVal)} YoY with clean quality.`
        : 'Core earnings match reported operating momentum.'

    const cleanFlagBadge = (() => {
      const rawFlag = (eq?.flagLabel ?? '').replace(/\s+/g, ' ').trim().toUpperCase()
      if (!rawFlag) return eq?.status === 'CLEAN' ? 'CLEAN CORE PRINT' : 'CLEAN CORE EPS'
      if (rawFlag.length <= 28) return rawFlag
      const cut = rawFlag.slice(0, 28)
      const sp = cut.lastIndexOf(' ')
      return (sp >= 12 ? cut.slice(0, sp) : cut).replace(/[&·,\-]+$/, '').trim()
    })()

    oneOffComparison = {
      title: 'HEADLINE VS. CORE EARNINGS',
      headlineLabel: 'HEADLINE EPS YOY',
      headlineDisplay: hVal != null ? formatPctOneDecimal(hVal) : (epsMetricForCard3?.actualDisplay ?? 'N/A'),
      headlineValue: hVal,
      coreLabel: 'CORE EPS (EX-ONE-OFF)',
      coreDisplay: cVal != null ? formatPctOneDecimal(cVal) : (epsMetricForCard3?.actualDisplay ?? 'N/A'),
      coreValue: cVal,
      statusBadge: cleanFlagBadge,
      badgeTone: eq?.status === 'CLEAN' ? 'green' : eq?.status === 'DISTORTED' ? 'red' : 'amber',
      bullet: fitCleanBullet(eq?.summary, fallbackBullet, { excludeRe: FX_EXCLUDE_RE }),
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

// Helper für konsistente Stutter-Cut-Bereinigung in allen Kapiteln
function getChapterSentences(opts: {
  plan: EarningsVideoPlan
  chapterId: EarningsVideoPlan['chapters'][number]['id']
  durationInFrames: number
}) {
  const ch = opts.plan.chapters.find((c) => c.id === opts.chapterId)
  const tempo = resolveEffectiveChapterTempo(opts.plan, ch)
  const isSinglePreview = opts.plan.singleChapterPreview === true
  const adjustedWordTimings =
    ch && ch.wordTimings.length > 0 && !isSinglePreview
      ? adjustEarningsWordTimingsForCuts(ch.wordTimings, detectEarningsAudioStutterCutsMs(ch))
      : ch?.wordTimings ?? []
  const effectiveCh = ch ? { ...ch, wordTimings: adjustedWordTimings } : null
  const sentences = effectiveCh ? splitEarningsSentencesWithFrames(effectiveCh, opts.durationInFrames, tempo) : []
  return { tempo, adjustedWordTimings, sentences }
}

function significantTokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => (w.length >= 4 || SHORT_FINANCIAL_ACRONYMS.has(w)) && !GENERIC_LABEL_STOPWORDS.has(w))
}

function findFirstPhraseFrame(opts: {
  adjustedWordTimings: ReturnType<typeof adjustEarningsWordTimingsForCuts>
  sentences: TimedEarningsScriptSentence[]
  phrases: string[]
  tempo: 1 | 1.1 | 1.12
  minFrame: number
  maxFrame: number
  sentIdx?: number
}): number | null {
  const { adjustedWordTimings, sentences, phrases, tempo, minFrame, maxFrame, sentIdx } = opts
  if (adjustedWordTimings.length === 0) return null
  const sent = sentIdx != null ? sentences[sentIdx] : undefined
  const nextSent = sentIdx != null ? sentences[sentIdx + 1] : undefined
  const minWordIdx = sent?.wordIdx ?? undefined
  const maxWordIdx =
    sent?.wordIdx != null && nextSent?.wordIdx != null
      ? Math.max(sent.wordIdx, nextSent.wordIdx - 1)
      : undefined

  let best: number | null = null
  for (const p of phrases) {
    if (!p || p.trim().length < 2) continue
    const hit = findEarningsPhraseMatchInWordTimings({
      wordTimings: adjustedWordTimings,
      phrase: p,
      tempo,
      minWordIdx,
      maxWordIdx,
      minFrame,
      maxFrame,
    })
    if (hit && (best == null || hit.frame < best)) {
      best = hit.frame
    }
  }
  return best
}

// ---------------------------------------------------------------------------
// Kapitel 2: Growth Engine: Segments & Stock-Moving KPIs
// ---------------------------------------------------------------------------
export type EarningsCh02Sync = {
  orderedKpiIds: string[]
  kpiRevealFrames: Record<string, number>
  segmentsStart: number
  segmentRevealFrames: Record<string, number>
  pullForwardFrame: number
  activeKpiIdAt: (frame: number, beatFocus: string) => string | null
  activeKpiRangeAt: (
    frame: number,
    beatFocus: string,
  ) => { id: string; startFrame: number; endFrame: number; progress: number } | null
  activeSegmentIndexAt: (frame: number, beatFocus?: string) => number
  showSegmentsAt: (frame: number, beatVisualType?: string) => boolean
}

export function computeEarningsCh02Sync(opts: {
  plan: EarningsVideoPlan
  beats: TimedEarningsBeat[]
  durationInFrames: number
}): EarningsCh02Sync {
  const { plan, beats, durationInFrames } = opts
  const { tempo, adjustedWordTimings, sentences } = getChapterSentences({
    plan,
    chapterId: 'ch02_growth_kpis',
    durationInFrames,
  })
  const kpis = plan.extraction.focusKpis.slice(0, 4)
  const segments = (plan.extraction.segments ?? []).slice(0, 6)

  const segBeat = beats.find((b) => b.visualType === 'segment_mix_panel')
  const kpiTokens = new Set(kpis.flatMap((k) => significantTokens(k.name)))
  const segTokens = segments
    .flatMap((seg) => significantTokens(seg.name))
    .filter((t) => !kpiTokens.has(t))
    .slice(0, 8)
  const segSentExplicit = sentences.find((s) => {
    if (s.startFrame < Math.round(durationInFrames * 0.28)) return false
    return /\b(?:revenue\s+mix|segment\s+mix|segment\s+breakdown|look\s+at\s+the\s+(?:revenue\s+)?mix|by\s+segment|across\s+segments|geograph\w*|region\w*|division\w*|product\s+line)\b/i.test(
      s.text,
    )
  })
  const segSentTokenFallback = segSentExplicit
    ? undefined
    : sentences.find((s) => {
        if (s.startFrame < Math.round(durationInFrames * 0.45)) return false
        const low = s.text.toLowerCase()
        return segTokens.some((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(low))
      })
  const segSent = segSentExplicit ?? segSentTokenFallback
  const segmentsStart = Math.max(
    Math.round(durationInFrames * 0.30),
    Math.min(
      Math.round(durationInFrames * 0.82),
      segSent?.startFrame ?? segBeat?.localFrom ?? Math.round(durationInFrames * 0.54),
    ),
  )

  const maxKpiFrame = Math.max(30, segmentsStart - 18)
  const rawKpiFrames: Record<string, number> = {}
  kpis.forEach((k, idx) => {
    const b = beats.find((x) => normalizeFocusId(x.focusTarget ?? '') === k.id.toLowerCase())
    const kpiSents = sentences
      .map((s, sIdx) => {
        const hit = matchesMetricOrKpiInSentence({
          sentence: s.text,
          id: k.id,
          label: k.name,
          actualValue: k.actualValue,
          actualDisplay: k.actualDisplay,
        })
        const strongNum = sentenceContainsNumericValue(s.text, k.actualValue, k.actualDisplay) ? 2 : 0
        const nameLow = k.name.toLowerCase().trim()
        const exactName = nameLow.length >= 3 && s.text.toLowerCase().includes(nameLow) ? 4 : 0
        return { s, sIdx, score: (hit ? 3 : 0) + strongNum + exactName }
      })
      .filter((x) => x.s.startFrame < maxKpiFrame && x.score > 0)

    const bestSent =
      kpiSents.find((x) => x.score >= 5) ??
      kpiSents.reduce<(typeof kpiSents)[number] | null>((best, cur) => (!best || cur.score > best.score ? cur : best), null)

    let exactFrame: number | null = bestSent ? bestSent.s.startFrame : null
    if (bestSent) {
      const otherInSameSent = kpis.some(
        (other) =>
          other.id !== k.id &&
          matchesMetricOrKpiInSentence({
            sentence: bestSent.s.text,
            id: other.id,
            label: other.name,
            actualValue: other.actualValue,
            actualDisplay: other.actualDisplay,
          }),
      )
      if (otherInSameSent) {
        const hitFrame = findFirstPhraseFrame({
          adjustedWordTimings,
          sentences,
          phrases: [k.name, ...significantTokens(k.name), k.actualDisplay],
          tempo,
          minFrame: 0,
          maxFrame: maxKpiFrame,
          sentIdx: bestSent.sIdx,
        })
        if (hitFrame != null) exactFrame = hitFrame
      }
    }

    const spreadFallback = Math.round((idx / Math.max(1, kpis.length)) * maxKpiFrame * 0.88)
    rawKpiFrames[k.id] = Math.max(0, Math.min(maxKpiFrame, exactFrame ?? b?.localFrom ?? spreadFallback))
  })

  const sortedKpis = kpis
    .map((k, origIdx) => ({ id: k.id, origIdx, frame: rawKpiFrames[k.id] ?? 0 }))
    .sort((a, b) => (a.frame !== b.frame ? a.frame - b.frame : a.origIdx - b.origIdx))

  const kpiRevealFrames: Record<string, number> = {}
  const orderedKpiIds: string[] = []
  let prevKpiF = -18
  for (let i = 0; i < sortedKpis.length; i++) {
    const item = sortedKpis[i]!
    const f = i === 0 ? 0 : Math.max(prevKpiF + 18, Math.min(maxKpiFrame, item.frame))
    kpiRevealFrames[item.id] = f
    orderedKpiIds.push(item.id)
    prevKpiF = f
  }

  const pfBeat = beats.find((b) => normalizeFocusId(b.focusTarget ?? '').includes('pull_forward'))
  const pfSent = sentences.find(
    (s) =>
      s.startFrame >= segmentsStart &&
      /\b(?:pull-forward|pull\s+forward|pulled\s+[^.]{0,30}forward|analytical\s+trade[-\s]?off|dragged\s+[^.]{0,25}alongside|tariff|seasonality|calendar|53rd|durable|durability|sustainable|organic)\b/i.test(
        s.text,
      ),
  )
  const pullForwardFrame =
    pfSent?.startFrame ??
    (pfBeat && pfBeat.localFrom >= segmentsStart ? pfBeat.localFrom : null) ??
    Math.min(durationInFrames - 45, segmentsStart + Math.round((durationInFrames - segmentsStart) * 0.45))

  const segSpanEnd = Math.max(segmentsStart + 36, pullForwardFrame - 8)
  const segmentRevealFrames: Record<string, number> = {}
  const matchedSegHits = new Set<string>()
  const rawSegFrames: Record<string, number> = {}
  segments.forEach((seg, idx) => {
    const toks = significantTokens(seg.name)
    const segHitSent = sentences.find(
      (s) =>
        s.startFrame >= segmentsStart &&
        s.startFrame < pullForwardFrame &&
        (s.text.toLowerCase().includes(seg.name.toLowerCase()) ||
          toks.some((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(s.text))),
    )
    const wordHit = findFirstPhraseFrame({
      adjustedWordTimings,
      sentences,
      phrases: [seg.name, ...toks],
      tempo,
      minFrame: segmentsStart,
      maxFrame: segSpanEnd,
      sentIdx: segHitSent ? sentences.indexOf(segHitSent) : undefined,
    })
    if (wordHit != null || segHitSent) {
      matchedSegHits.add(seg.id)
      rawSegFrames[seg.id] = Math.max(segmentsStart, Math.min(segSpanEnd, wordHit ?? segHitSent!.startFrame))
    } else {
      rawSegFrames[seg.id] = segmentsStart + Math.round((idx / Math.max(1, segments.length)) * Math.max(24, segSpanEnd - segmentsStart) * 0.82)
    }
  })
  const hasAnySegMatch = matchedSegHits.size > 0
  segments.forEach((seg, idx) => {
    if (hasAnySegMatch && !matchedSegHits.has(seg.id)) {
      segmentRevealFrames[seg.id] = Number.POSITIVE_INFINITY
    } else {
      segmentRevealFrames[seg.id] = idx === 0 && !hasAnySegMatch ? segmentsStart : rawSegFrames[seg.id] ?? segmentsStart
    }
  })

  const orderedKpis = orderedKpiIds.map((id) => ({ id, startFrame: kpiRevealFrames[id] ?? 0 }))

  const activeKpiIdAt = (frame: number, beatFocus: string): string | null => {
    if (sentences.length === 0) {
      const f = normalizeFocusId(beatFocus)
      const hit = kpis.find((k) => k.id.toLowerCase() === f)
      if (hit) return hit.id
    }
    for (let i = orderedKpis.length - 1; i >= 0; i--) {
      if (frame >= orderedKpis[i]!.startFrame) return orderedKpis[i]!.id
    }
    return orderedKpis[0]?.id ?? null
  }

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

  const activeSegmentIndexAt = (frame: number, beatFocus?: string): number => {
    if (segments.length === 0) return -1
    if (beatFocus) {
      const bf = normalizeFocusId(beatFocus)
      const beatIdx = segments.findIndex((s) => s.id.toLowerCase() === bf)
      if (beatIdx >= 0 && sentences.length === 0) return beatIdx
    }
    let activeIdx = -1
    let latestF = -1
    segments.forEach((seg, idx) => {
      const rf = segmentRevealFrames[seg.id] ?? segmentsStart
      if (!Number.isFinite(rf)) return
      if (frame >= rf && rf >= latestF) {
        latestF = rf
        activeIdx = idx
      }
    })
    if (activeIdx >= 0) return activeIdx
    const firstMatchedIdx = segments.findIndex((seg) => Number.isFinite(segmentRevealFrames[seg.id] ?? segmentsStart))
    return firstMatchedIdx >= 0 ? firstMatchedIdx : 0
  }

  const showSegmentsAt = (frame: number, beatVisualType?: string): boolean => {
    if (sentences.length === 0 && beatVisualType === 'segment_mix_panel') return true
    return frame >= segmentsStart
  }

  return {
    orderedKpiIds,
    kpiRevealFrames,
    segmentsStart,
    segmentRevealFrames,
    pullForwardFrame,
    activeKpiIdAt,
    activeKpiRangeAt,
    activeSegmentIndexAt,
    showSegmentsAt,
  }
}

// ---------------------------------------------------------------------------
// Kapitel 3: Margins, Cash Flow & Forensic Check
// ---------------------------------------------------------------------------
export type EarningsCh03Sync = {
  orderedMarginIds: string[]
  marginRevealFrames: Record<string, number>
  accountingNoteFrame: number
  accountingNoteEndFrame: number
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
  const { tempo, adjustedWordTimings, sentences } = getChapterSentences({
    plan,
    chapterId: 'ch03_margins_cash',
    durationInFrames,
  })
  const visibleMargins = plan.extraction.marginCashflow.margins.filter(
    (m) => !(plan.extraction.excludeGrossMargin && m.id === 'gross_margin'),
  )

  const cashBeat = beats.find((b) => b.visualType === 'cash_capital_panel')
  const cashSent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.30) &&
      /\b(?:cash\s+flow|cash\s+conversion|free\s+cash\s+flow|\bfcf\b|operating\s+cash\s+flow|working\s+capital|capex|capital\s+expenditure|buyback|repurchase|stock-based|diluted\s+share)\b/i.test(
        s.text,
      ),
  )
  const cashPhaseStart = Math.max(
    Math.round(durationInFrames * 0.30),
    Math.min(
      Math.round(durationInFrames * 0.66),
      cashSent?.startFrame ?? cashBeat?.localFrom ?? Math.round(durationInFrames * 0.46),
    ),
  )

  // Margen 1:1 synchronisieren (nur wirklich erwähnte Margen übernehmen den aktiven Fokus)
  const maxMarginFrame = Math.max(30, cashPhaseStart - 18)
  const rawMarginFrames: Record<string, number> = {}
  const matchedMarginIds = new Set<string>()
  visibleMargins.forEach((m, idx) => {
    const idLow = m.id.toLowerCase()
    const toks = significantTokens(m.label)
    const mSentIdx = sentences.findIndex((s) => {
      if (s.startFrame >= cashPhaseStart) return false
      const low = s.text.toLowerCase()
      if (idLow === 'gross_margin' && /\bgross\s+(?:margin|profit)\b/.test(low)) return true
      if (idLow === 'operating_margin' && /\boperating\s+margin\b/.test(low)) return true
      if (idLow === 'net_margin' && /\bnet\s+margin\b/.test(low)) return true
      if (idLow === 'fcf_margin' && /\b(?:fcf|free\s+cash\s+flow)\s+margin\b/.test(low)) return true
      return low.includes(m.label.toLowerCase()) || toks.some((t) => new RegExp(`\\b${t}\\b`, 'i').test(low))
    })
    const mSent = mSentIdx >= 0 ? sentences[mSentIdx] : undefined
    const wordHit = mSent
      ? findFirstPhraseFrame({
          adjustedWordTimings,
          sentences,
          phrases: [m.label, m.label.replace(/\bnon-gaap|gaap\b/gi, '').trim(), ...toks],
          tempo,
          minFrame: 0,
          maxFrame: maxMarginFrame,
          sentIdx: mSentIdx,
        })
      : null
    const beatHit = beats.find((b) => normalizeFocusId(b.focusTarget ?? '') === idLow)
    if (mSent) {
      matchedMarginIds.add(m.id)
      rawMarginFrames[m.id] = Math.max(0, Math.min(maxMarginFrame, wordHit ?? mSent.startFrame))
    } else if (beatHit && beatHit.localFrom < cashPhaseStart && sentences.length === 0) {
      matchedMarginIds.add(m.id)
      rawMarginFrames[m.id] = Math.max(0, Math.min(maxMarginFrame, beatHit.localFrom))
    } else {
      const fallback = Math.round((idx / Math.max(1, visibleMargins.length)) * maxMarginFrame * 0.8)
      rawMarginFrames[m.id] = Math.max(0, Math.min(maxMarginFrame, fallback))
    }
  })

  const hasAnyMarginMatch = matchedMarginIds.size > 0
  const sortedMargins = visibleMargins
    .map((m, origIdx) => ({ id: m.id, origIdx, frame: rawMarginFrames[m.id] ?? 0, matched: matchedMarginIds.has(m.id) }))
    .sort((a, b) => (a.frame !== b.frame ? a.frame - b.frame : a.origIdx - b.origIdx))

  const marginRevealFrames: Record<string, number> = {}
  const orderedMarginIds: string[] = []
  let prevMarginF = -14
  for (let i = 0; i < sortedMargins.length; i++) {
    const item = sortedMargins[i]!
    const f = i === 0 ? 0 : Math.max(prevMarginF + 14, Math.min(maxMarginFrame, item.frame))
    marginRevealFrames[item.id] = hasAnyMarginMatch && !item.matched ? Number.POSITIVE_INFINITY : f
    orderedMarginIds.push(item.id)
    if (!hasAnyMarginMatch || item.matched) prevMarginF = f
  }

  const accBeat = beats.find((b) => normalizeFocusId(b.focusTarget ?? '').includes('accounting'))
  const accSent = sentences.find(
    (s) =>
      s.startFrame < cashPhaseStart &&
      /\b(?:one-time|one-off|accounting|depreciation|restructur|headwind|tailwind|bridge|basis\s+points|leverage|compression)\b/i.test(
        s.text,
      ),
  )
  const accountingNoteFrame = Math.min(
    maxMarginFrame,
    Math.max(12, accSent?.startFrame ?? accBeat?.localFrom ?? Math.round(cashPhaseStart * 0.55)),
  )
  const nextMarginAfterAcc = orderedMarginIds
    .map((id) => marginRevealFrames[id] ?? Number.POSITIVE_INFINITY)
    .filter((f) => Number.isFinite(f) && f > accountingNoteFrame + 12)
    .sort((a, b) => a - b)[0]
  const accountingNoteEndFrame = Math.max(
    accountingNoteFrame + 24,
    Math.min(cashPhaseStart, nextMarginAfterAcc ?? cashPhaseStart),
  )

  const capBeat = beats.find((b) => (b.focusTarget ?? '').toLowerCase().includes('capital_allocation'))
  const capSent = sentences.find(
    (s) =>
      s.startFrame >= cashPhaseStart &&
      /\b(?:buyback|repurchase|stock-based|\bsbc\b|dividend|diluted\s+share|share\s+count|dilution)\b/i.test(s.text),
  )
  const capitalAllocationFrame =
    capSent?.startFrame ??
    (capBeat && capBeat.localFrom >= cashPhaseStart ? capBeat.localFrom : null) ??
    Math.round(cashPhaseStart + (durationInFrames - cashPhaseStart) * 0.36)

  const bsBeat = beats.find((b) => (b.focusTarget ?? '').toLowerCase().includes('balance_sheet'))
  const bsSent = sentences.find(
    (s) =>
      s.startFrame >= cashPhaseStart &&
      /\b(?:balance\s+sheet|net\s+cash|net\s+debt|total\s+debt|cash\s+and\s+marketable|liquidity|leverage)\b/i.test(
        s.text,
      ),
  )
  const balanceSheetFrame = Math.max(
    capitalAllocationFrame + 24,
    bsSent?.startFrame ??
      (bsBeat && bsBeat.localFrom >= cashPhaseStart ? bsBeat.localFrom : null) ??
      Math.round(cashPhaseStart + (durationInFrames - cashPhaseStart) * 0.68),
  )

  const activeMarginIdAt = (frame: number, beatFocus: string): string | null => {
    if (frame >= cashPhaseStart) return null
    if (sentences.length === 0) {
      const f = normalizeFocusId(beatFocus)
      const beatHit = visibleMargins.find((m) => m.id.toLowerCase() === f)
      if (beatHit) return beatHit.id
    }
    const playableIds = orderedMarginIds.filter((id) => Number.isFinite(marginRevealFrames[id] ?? 0))
    for (let i = playableIds.length - 1; i >= 0; i--) {
      const id = playableIds[i]!
      if (frame >= (marginRevealFrames[id] ?? 0)) return id
    }
    return playableIds[0] ?? orderedMarginIds[0] ?? null
  }

  const showCashPhaseAt = (frame: number, beatVisualType?: string): boolean => {
    if (sentences.length === 0 && beatVisualType === 'cash_capital_panel') return true
    return frame >= cashPhaseStart
  }

  return {
    orderedMarginIds,
    marginRevealFrames,
    accountingNoteFrame,
    accountingNoteEndFrame,
    cashPhaseStart,
    capitalAllocationFrame,
    balanceSheetFrame,
    activeMarginIdAt,
    showCashPhaseAt,
  }
}

// ---------------------------------------------------------------------------
// Kapitel 4: Earnings Call Decoder
// ---------------------------------------------------------------------------
export type EarningsCh04Sync = {
  hasIntroContextAct: boolean
  firstInsightFrame: number
  orderedInsightIds: string[]
  revealFrames: Record<string, number>
  qaSummaryFrame: number
  activeInsightIdAt: (frame: number, beatFocus: string) => string | null
  activeInsightRangeAt: (
    frame: number,
    beatFocus: string,
  ) => { id: string; startFrame: number; endFrame: number; progress: number } | null
}

function collapseSpacedAcronyms(text: string): string {
  return text
    .toLowerCase()
    .replace(/\b(?:([a-z])\s+){2,4}([a-z])\b/g, (full) => full.replace(/\s+/g, ''))
}

function isCh04LeadInSentence(text: string): boolean {
  const wc = text.split(/\s+/).filter(Boolean).length
  if (wc > 18) return false
  return /\b(?:analyst\w*|wall\s+street|question\w*|press\w*|pushed\s+back|anomaly|cfo|ceo|management|leadership|defend\w*|explain\w*|why\s+did|culprit\s+was)\b/i.test(
    text,
  )
}

export function computeEarningsCh04Sync(opts: {
  plan: EarningsVideoPlan
  beats: TimedEarningsBeat[]
  durationInFrames: number
}): EarningsCh04Sync {
  const { plan, beats, durationInFrames } = opts
  const { tempo, adjustedWordTimings, sentences } = getChapterSentences({
    plan,
    chapterId: 'ch04_call_decoder',
    durationInFrames,
  })
  const insights = plan.extraction.callInsights.slice(0, 3)

  const sumBeat = beats.find((b) => normalizeFocusId(b.focusTarget ?? '').includes('qa_summary'))
  const sumSent = [...sentences]
    .reverse()
    .find(
      (s) =>
        s.startFrame >= Math.round(durationInFrames * 0.72) &&
        /\b(?:overall|bottom\s+line|takeaway|sets?\s+(?:up|the\s+stage)|brings?\s+us\s+to|next\s+chapter|forward\s+outlook|changes?\s+entirely|regulatory\s+friction|if\s+funding|pivot\s+to\s+guidance|valuation\s+next)\b/i.test(
          s.text,
        ),
    )

  const summaryFloor = Math.round(durationInFrames * 0.72)
  const rawSummaryFrame = sumSent?.startFrame ?? sumBeat?.localFrom ?? Math.round(durationInFrames * 0.86)
  const initialSummaryCap = Math.max(summaryFloor, Math.min(durationInFrames - 45, rawSummaryFrame))

  const rawReveals: Record<string, number> = {}
  const scoredByInsight: Record<string, Map<number, number>> = {}
  insights.forEach((item, idx) => {
    const toks = [
      ...significantTokens(item.topic),
      ...significantTokens(item.takeaway).slice(0, 5),
      ...significantTokens(item.verbatimQuote).slice(0, 4),
    ]
    const uniqueToks = [...new Set(toks)]
    const scoreMap = new Map<number, number>()
    const scoredSents = sentences
      .map((s, sIdx) => {
        if (s.startFrame >= initialSummaryCap) return { s, sIdx, score: 0 }
        const low = collapseSpacedAcronyms(s.text)
        let score = 0
        if (low.includes(item.topic.toLowerCase())) score += 6
        for (const t of uniqueToks) {
          if (new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(low)) score += 2
        }
        if (item.speakerRole.includes('CFO') && /\bcfo\b/i.test(low)) score += 2
        if (item.speakerRole.includes('CEO') && /\bceo\b/i.test(low)) score += 2
        if (item.speakerRole.includes('Q&A') && /\banalyst|question|q&a|pushback|wall\s+street|why\s+did\b/i.test(low)) score += 2
        scoreMap.set(sIdx, score)
        return { s, sIdx, score }
      })
      .filter((x) => x.score > 0)
    scoredByInsight[item.id] = scoreMap

    const bestSent =
      scoredSents.find((x) => x.score >= 6) ??
      scoredSents.reduce<(typeof scoredSents)[number] | null>((best, cur) => (!best || cur.score > best.score ? cur : best), null)

    let exactF = bestSent?.s.startFrame ?? null
    if (bestSent) {
      const hitF = findFirstPhraseFrame({
        adjustedWordTimings,
        sentences,
        phrases: [item.topic, ...uniqueToks.slice(0, 4)],
        tempo,
        minFrame: 0,
        maxFrame: initialSummaryCap - 20,
        sentIdx: bestSent.sIdx,
      })
      if (hitF != null && idx > 0) exactF = Math.min(exactF ?? hitF, hitF)

      // Speaker-/Analyst-Lead-In-Snap für Insight #2 und #3 (inkl. mehrteiliger Kurz-Fragen / "U.S." Splits)
      if (idx > 0 && bestSent.sIdx > 0) {
        const prevInsight = insights[idx - 1]!
        const prevInsightFrame = rawReveals[prevInsight.id] ?? 0
        for (let step = 1; step <= 3 && bestSent.sIdx - step >= 0; step++) {
          const candIdx = bestSent.sIdx - step
          const candSent = sentences[candIdx]!
          if (candSent.startFrame < prevInsightFrame + 30) break
          const candScoreForPrev = scoredByInsight[prevInsight.id]?.get(candIdx) ?? 0
          if (candScoreForPrev >= 6) break
          const candLow = collapseSpacedAcronyms(candSent.text)
          const sharesInsightTok = uniqueToks.some((t) =>
            new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(candLow),
          )
          const isShortQ = candSent.text.trim().endsWith('?') && candSent.text.split(/\s+/).filter(Boolean).length <= 18
          if (isCh04LeadInSentence(candSent.text) || (isShortQ && sharesInsightTok)) {
            exactF = candSent.startFrame
          } else {
            break
          }
        }
      }
    }

    const b = beats.find((x) => normalizeFocusId(x.focusTarget ?? '') === item.id.toLowerCase())
    const fallback = Math.round((idx / Math.max(1, insights.length)) * initialSummaryCap * 0.85)
    rawReveals[item.id] = Math.max(0, Math.min(initialSummaryCap - 20, exactF ?? b?.localFrom ?? fallback))
  })

  const sortedInsights = insights
    .map((item, origIdx) => ({ id: item.id, origIdx, frame: rawReveals[item.id] ?? 0 }))
    .sort((a, b) => (a.frame !== b.frame ? a.frame - b.frame : a.origIdx - b.origIdx))

  const pqc = plan.extraction.priorQuarterContext
  const hasPriorContext = Boolean(pqc && (pqc.toneShiftNote?.trim() || (pqc.promiseVsDelivery?.length ?? 0) > 0))
  const firstSortedFrame = sortedInsights[0]?.frame ?? 0
  const hasIntroContextAct = hasPriorContext && firstSortedFrame >= 105
  const firstInsightFrame = hasIntroContextAct ? firstSortedFrame : 0

  const revealFrames: Record<string, number> = {}
  const orderedInsightIds: string[] = []
  let prevInsightF = firstInsightFrame - 24
  for (let i = 0; i < sortedInsights.length; i++) {
    const item = sortedInsights[i]!
    const f = i === 0 ? firstInsightFrame : Math.max(prevInsightF + 24, Math.min(initialSummaryCap - 18, item.frame))
    revealFrames[item.id] = f
    orderedInsightIds.push(item.id)
    prevInsightF = f
  }

  const maxReveal = Math.max(0, ...Object.values(revealFrames))
  const minTailForLastInsight = maxReveal + Math.min(240, Math.round(Math.max(0, durationInFrames - maxReveal) * 0.55))
  const qaSummaryFrame = sumSent
    ? Math.min(durationInFrames - 45, Math.max(maxReveal + 36, sumSent.startFrame))
    : Math.min(durationInFrames - 45, Math.max(minTailForLastInsight, initialSummaryCap))

  const activeInsightIdAt = (frame: number, beatFocus: string): string | null => {
    if (frame < firstInsightFrame || frame >= qaSummaryFrame) return null
    if (sentences.length === 0) {
      const f = normalizeFocusId(beatFocus)
      if (f === 'qa_summary') return null
      const hit = insights.find((c) => c.id.toLowerCase() === f)
      if (hit) return hit.id
    }
    for (let i = orderedInsightIds.length - 1; i >= 0; i--) {
      const id = orderedInsightIds[i]!
      if (frame >= (revealFrames[id] ?? 0)) return id
    }
    return orderedInsightIds[0] ?? null
  }

  const orderedInsights = orderedInsightIds.map((id) => ({ id, startFrame: revealFrames[id] ?? 0 }))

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

  return {
    hasIntroContextAct,
    firstInsightFrame,
    orderedInsightIds,
    revealFrames,
    qaSummaryFrame,
    activeInsightIdAt,
    activeInsightRangeAt,
  }
}

// ---------------------------------------------------------------------------
// Kapitel 5: Guidance, Valuation & What To Watch Next
// ---------------------------------------------------------------------------
export type EarningsCh05Sync = {
  guidanceNqFrame: number
  guidanceFyFrame: number
  credibilityFrame: number | null
  valuationFrame: number
  guardrailsStart: number
  thesisIntactFrame: number
  warningSignFrame: number
  disclosureFrame: number
  showGuardrailsAt: (frame: number, beatVisualType?: string, beatFocus?: string) => boolean
}

export function computeEarningsCh05Sync(opts: {
  plan: EarningsVideoPlan
  beats: TimedEarningsBeat[]
  durationInFrames: number
}): EarningsCh05Sync {
  const { plan, beats, durationInFrames } = opts
  const { tempo, adjustedWordTimings, sentences } = getChapterSentences({
    plan,
    chapterId: 'ch05_guidance_thesis',
    durationInFrames,
  })

  const grBeat = beats.find(
    (b) =>
      b.visualType === 'thesis_guardrails' ||
      ['thesis_intact', 'warning_sign', 'final_disclosure'].includes(normalizeFocusId(b.focusTarget ?? '')),
  )
  const grSent = sentences.find(
    (s) =>
      s.startFrame >= Math.round(durationInFrames * 0.36) &&
      /\b(?:thesis\s+(?:holds|intact|stands|remains|works|breaks)|warning\s+sign|narrative\s+(?:holds|fractures|breaks)|guardrail|bull\s+case|watch\s+next|what\s+to\s+watch|break\s+the\s+thesis|monitor)\b/i.test(
        s.text,
      ),
  )
  const guardrailsStart = Math.max(
    Math.round(durationInFrames * 0.38),
    Math.min(
      Math.round(durationInFrames * 0.78),
      grSent?.startFrame ?? grBeat?.localFrom ?? Math.round(durationInFrames * 0.5),
    ),
  )

  const guidanceNqFrame = 0

  const fyBeat = beats.find((b) => normalizeFocusId(b.focusTarget ?? '') === 'guidance_fy')
  const fySent = sentences.find(
    (s) =>
      s.startFrame < guardrailsStart &&
      /\b(?:full[-\s]?year|fiscal\s+\d{4}|fy\s*\d{2,4}|annual\s+(?:outlook|guidance))\b/i.test(s.text),
  )
  const guidanceFyFrame = Math.min(
    guardrailsStart - 16,
    Math.max(12, fySent?.startFrame ?? fyBeat?.localFrom ?? Math.round(guardrailsStart * 0.32)),
  )

  const credSent = sentences.find(
    (s) =>
      s.startFrame < guardrailsStart &&
      /\b(?:sandbag\w*|last\s+quarter|prior\s+quarter|track\s+record|guiding\s+(?:first|second|third|fourth|q[1-4]))\b/i.test(
        s.text,
      ),
  )
  const credibilityFrame = credSent ? credSent.startFrame : null

  const valBeat = beats.find((b) => {
    const f = normalizeFocusId(b.focusTarget ?? '')
    return f.includes('multiple') || f.includes('valuation')
  })
  const valSentIdx = sentences.findIndex(
    (s) =>
      s.startFrame < guardrailsStart &&
      /\b(?:multiple|times\s+forward|p\/e|ev\/ebitda|valuation|priced\s+(?:in|for)|forward\s+earnings|after[-\s]?hours|validate\w*|overreaction|market\s+(?:believes|pricing|reaction)|proves?\s+wall\s+street)\b/i.test(
        s.text,
      ),
  )
  const valSent = valSentIdx >= 0 ? sentences[valSentIdx] : undefined
  const valWordHit = valSent
    ? findFirstPhraseFrame({
        adjustedWordTimings,
        sentences,
        phrases: ['valuation', 'multiple', 'forward', 'priced', 'validate', 'after-hours'],
        tempo,
        minFrame: 18,
        maxFrame: guardrailsStart,
        sentIdx: valSentIdx,
      })
    : null
  const valuationFrame = Math.min(
    guardrailsStart,
    Math.max(24, valWordHit ?? valSent?.startFrame ?? valBeat?.localFrom ?? Math.round(guardrailsStart * 0.56)),
  )

  const tiBeat = beats.find((b) => normalizeFocusId(b.focusTarget ?? '') === 'thesis_intact')
  const tiSent = sentences.find(
    (s) =>
      s.startFrame >= guardrailsStart &&
      /\b(?:thesis\s+(?:holds|intact|stands|remains|works)|bull|upside|stays?\s+intact|green\s+light|keep\s+watching)\b/i.test(
        s.text,
      ),
  )
  const thesisIntactFrame = Math.max(
    guardrailsStart,
    tiSent?.startFrame ?? tiBeat?.localFrom ?? guardrailsStart,
  )

  const wsBeat = beats.find((b) => normalizeFocusId(b.focusTarget ?? '') === 'warning_sign')
  const wsSent = sentences.find(
    (s) =>
      s.startFrame >= guardrailsStart &&
      /\b(?:warning\s+sign|narrative\s+(?:fractures|breaks)|breaks?\s+if|fractures?\s+if|red\s+flag|bear|risk|break\s+the\s+thesis|watch\s+out|slip)\b/i.test(
        s.text,
      ),
  )
  const warningSignFrame = Math.min(
    durationInFrames - 24,
    Math.max(
      guardrailsStart + 16,
      wsSent?.startFrame ?? wsBeat?.localFrom ?? Math.round(guardrailsStart + (durationInFrames - guardrailsStart) * 0.38),
    ),
  )

  const discBeat = beats.find((b) => normalizeFocusId(b.focusTarget ?? '') === 'final_disclosure')
  const discSent = [...sentences]
    .reverse()
    .find((s) => /\b(?:not\s+financial\s+advice|disclosure|own|position|educational|research)\b/i.test(s.text))
  const disclosureFrame = Math.min(
    durationInFrames - 18,
    Math.max(guardrailsStart + 24, discSent?.startFrame ?? discBeat?.localFrom ?? Math.round(durationInFrames * 0.86)),
  )

  const showGuardrailsAt = (frame: number, beatVisualType?: string, beatFocus?: string): boolean => {
    const f = normalizeFocusId(beatFocus ?? '')
    if (
      sentences.length === 0 &&
      (beatVisualType === 'thesis_guardrails' || f === 'thesis_intact' || f === 'warning_sign' || f === 'final_disclosure')
    ) {
      return true
    }
    return frame >= guardrailsStart
  }

  return {
    guidanceNqFrame,
    guidanceFyFrame,
    credibilityFrame,
    valuationFrame,
    guardrailsStart,
    thesisIntactFrame,
    warningSignFrame,
    disclosureFrame,
    showGuardrailsAt,
  }
}
