/**
 * Timeline-Berechnung für den 7-Kapitel „Head-to-Head Stock Duels“-Modus (13–15 Min.).
 * - Startet exakt bei Frame 0 mit Kapitel 1.
 * - Mappt alle VisualBeats über ElevenLabs Word-Timings auf lokale Frames.
 * - Platziert die stumme Like/Subscribe-Bauchbinde bei ~45 % der Gesamtlaufzeit.
 * - Hängt nach Kapitel 7 ein 3-Sekunden-Disclaimer-Outro (90 Frames) an.
 */
import { formatiereDuelFuerElevenLabs } from '../../lib/youtube/duel/duel-tts'
import { findeAboUebergangFrame } from '../../lib/youtube/longform/longform-storytelling-regeln'
import type { UiSfxKind } from '../../lib/youtube/longform-v2/ui-sfx'
import {
  DUEL_FPS,
  resolveDuelTempo,
  type DuelChapterPlan,
  type DuelKapitelId,
  type DuelVideoPlan,
  type DuelVisualBeat,
  type DuelWordTiming,
} from '../../lib/youtube/duel/duel-types'

export type TimedScriptSentence = {
  index: number
  text: string
  startChar: number
  endChar: number
  startFrame: number
  wordIdx: number | null
}

export type TimedDuelBeat = DuelVisualBeat & {
  localFrom: number
  localTo: number
  /** Optionaler einzelner dezenter UI-SFX-Cue (-26..-20 dB). */
  sfxType: UiSfxKind | null
}

export type TimedDuelAudioSegment = {
  localFrom: number
  durationInFrames: number
  trimBefore?: number
  trimAfter?: number
}

export type TimedDuelChapter = {
  id: DuelKapitelId
  nummer: number
  titel: string
  bumperFrom: number
  bumperDurationInFrames: number
  from: number
  durationInFrames: number
  audioPath: string | null
  audioTrimAfterFrames?: number
  tempoApplied?: number
  audioSegments: TimedDuelAudioSegment[]
  beats: TimedDuelBeat[]
}

export const DUEL_CHAPTER_BUMPER_FRAMES = 33 // 1,1 Sek. Kapitel-Einleitungsfolie für Kap. 2–7 (Kap. 1 startet sofort bei Frame 0)
export const DUEL_DISCLAIMER_OUTRO_FRAMES = 3 * DUEL_FPS // 90 Frames = 3 Sekunden

export type DuelTimeline = {
  durationInFrames: number
  chapters: TimedDuelChapter[]
  silentBanner: { from: number; durationInFrames: number; nextChapterLabel?: string; spokenBridge?: boolean }
  ch06Banner?: { from: number; durationInFrames: number; nextChapterLabel?: string; spokenBridge?: boolean } | null
  disclaimerOutro: { from: number; durationInFrames: number }
}

const BANNER_DURATION_FRAMES = 150 // 5 Sek.

function normWord(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/**
 * Erkennt und beschneidet versehentlichen Audio-Überhang am Kapitelende
 * (z. B. wenn ElevenLabs erste Wörter des nächsten Kapitels wie "Yet, generating toll..." mitgesprochen hat).
 */
export function computeCleanChapterAudioEndMs(ch: DuelChapterPlan): number | null {
  if (!ch.scriptText.trim() || ch.wordTimings.length < 8) return null
  const scriptTokens = ch.scriptText.split(/\s+/).map(normWord).filter(Boolean)
  if (scriptTokens.length < 6) return null
  const lastTwo = scriptTokens.slice(-2)
  const wLen = ch.wordTimings.length
  const searchFloor = Math.max(1, wLen - 14)

  // Wenn die letzten beiden gesprochenen Wörter bereits zum Skriptende passen, nichts abschneiden
  if (normWord(ch.wordTimings[wLen - 1]!.text) === lastTwo[1] && normWord(ch.wordTimings[wLen - 2]!.text) === lastTwo[0]) {
    return null
  }

  for (let i = wLen - 2; i >= searchFloor; i--) {
    const cur = normWord(ch.wordTimings[i]!.text)
    const prev = normWord(ch.wordTimings[i - 1]!.text)
    if (cur === lastTwo[1] && prev === lastTwo[0]) {
      const trailingCount = wLen - 1 - i
      if (trailingCount >= 1 && trailingCount <= 12) {
        return Math.round(ch.wordTimings[i]!.endMs + 140)
      }
      break
    }
  }
  return null
}

export type AudioStutterCutMs = {
  startMs: number
  endMs: number
}

const NON_STUTTER_UNIT_RE =
  /^(?:percent|percentage|point|points|times|million|billion|trillion|thousand|year|years|quarter|quarters|basis|debt|cash|margin|margins|growth)$/i

/**
 * Erkennt TTS-Fehlstarts / Stotterer in Word-Timings (z. B. "Whether MasterCard's super- Whether superior return...")
 * und liefert saubere Schnitt-Intervalle in rohen Audio-Millisekunden, ohne das Kapitel neu vertonen zu müssen.
 */
export function detectAudioStutterCutsMs(
  ch: Pick<DuelChapterPlan, 'scriptText' | 'wordTimings'>,
): AudioStutterCutMs[] {
  const words = ch.wordTimings ?? []
  if (words.length < 3) return []
  const normalizeText = (s: string) =>
    s
      .split(/\s+/)
      .map(normWord)
      .filter(Boolean)
      .join(' ')
  const normScript = normalizeText(ch.scriptText)
  const normTtsScript = normalizeText(formatiereDuelFuerElevenLabs(ch.scriptText))

  const rawCuts: AudioStutterCutMs[] = []
  let i = 0
  while (i < words.length) {
    const wi = words[i]!
    const ni = normWord(wi.text)
    let matchedCut: AudioStutterCutMs | null = null
    let nextIdx = i + 1

    // Case A: Wiederholter Satz-/Klausel-Opener (z. B. "Whether ... super- Whether superior")
    if (ni.length >= 4) {
      const searchEnd = Math.min(words.length - 1, i + 6)
      for (let j = i + 1; j <= searchEnd; j++) {
        const wj = words[j]!
        if (normWord(wj.text) !== ni) continue
        const spanHasHyphen = words
          .slice(i, j)
          .some((w) => /[-–—]$/.test(w.text.trim()))
        const prevWord = words[j - 1]!
        const prevNorm = normWord(prevWord.text)
        const nextAfterJ = words[j + 1] ? normWord(words[j + 1]!.text) : ''
        const isMidWordRestart =
          prevNorm.length >= 3 &&
          nextAfterJ.length > prevNorm.length &&
          nextAfterJ.startsWith(prevNorm)
        const abortedPhrase = words
          .slice(i, j)
          .map((w) => normWord(w.text))
          .filter(Boolean)
          .join(' ')
        const resumedPhrase = words
          .slice(j, Math.min(words.length, j + 3))
          .map((w) => normWord(w.text))
          .filter(Boolean)
          .join(' ')
        const scriptHasAborted =
          abortedPhrase.length > 0 &&
          (normScript.includes(abortedPhrase) || normTtsScript.includes(abortedPhrase))
        const scriptHasResumed =
          resumedPhrase.length > 0 &&
          (normScript.includes(resumedPhrase) || normTtsScript.includes(resumedPhrase))
        const isUnverifiedRepeat =
          !NON_STUTTER_UNIT_RE.test(ni) && !scriptHasAborted && scriptHasResumed

        if (spanHasHyphen || isMidWordRestart || isUnverifiedRepeat) {
          const startMs = Math.max(0, wi.startMs - 15)
          const endMs = Math.max(startMs + 60, wj.startMs - 15)
          const durMs = endMs - startMs
          if (durMs >= 60 && durMs <= 5000) {
            matchedCut = { startMs, endMs }
            nextIdx = j + 1
            break
          }
        }
      }
    }

    // Case B: Abgebrochenes Wort mit Bindestrich direkt vor dem vollständigen Wort ("super- superior")
    if (!matchedCut && /[-–—]$/.test(wi.text.trim()) && ni.length >= 3 && i + 1 < words.length) {
      const next = words[i + 1]!
      const nNext = normWord(next.text)
      if (nNext.length > ni.length && nNext.startsWith(ni)) {
        const startMs = Math.max(0, wi.startMs - 15)
        const endMs = Math.max(startMs + 50, next.startMs - 15)
        const durMs = endMs - startMs
        if (durMs >= 60 && durMs <= 5000) {
          matchedCut = { startMs, endMs }
          nextIdx = i + 2
        }
      }
    }

    if (matchedCut) {
      rawCuts.push(matchedCut)
    }
    i = nextIdx
  }

  if (!rawCuts.length) return []
  rawCuts.sort((a, b) => a.startMs - b.startMs)
  const merged: AudioStutterCutMs[] = [rawCuts[0]!]
  for (let k = 1; k < rawCuts.length; k++) {
    const cur = rawCuts[k]!
    const prev = merged[merged.length - 1]!
    if (cur.startMs <= prev.endMs + 20) {
      prev.endMs = Math.max(prev.endMs, cur.endMs)
    } else {
      merged.push(cur)
    }
  }
  return merged
}

/**
 * Entfernt geschnittene Stotter-Wörter aus Word-Timings und verschiebt alle nachfolgenden Timings
 * um die kumulierte Schnittdauer nach vorne, damit Untertitel/Satz-Sync deckungsgleich bleiben.
 */
export function adjustWordTimingsForCuts(
  wordTimings: DuelWordTiming[],
  cutsMs: AudioStutterCutMs[],
): DuelWordTiming[] {
  if (!cutsMs.length || !wordTimings.length) return wordTimings
  const out: DuelWordTiming[] = []
  for (const w of wordTimings) {
    const mid = (w.startMs + w.endMs) / 2
    const inside = cutsMs.some((c) => mid >= c.startMs && mid <= c.endMs)
    if (inside) continue
    let shift = 0
    for (const c of cutsMs) {
      if (c.endMs <= w.startMs + 15) {
        shift += c.endMs - c.startMs
      }
    }
    out.push({
      text: w.text,
      startMs: Math.max(0, w.startMs - shift),
      endMs: Math.max(0, w.endMs - shift),
    })
  }
  return out
}

/**
 * Baut aus roher Kapitel-Endzeit & Stotter-Schnitten zusammenhängende `<Audio>`-Segmente
 * (rohe Frames für `trimBefore`/`trimAfter`, abgespielte Timeline-Frames für `durationInFrames`).
 */
export function buildChapterAudioSegments(opts: {
  rawEndMs: number
  cutsMs: AudioStutterCutMs[]
  tempo: 1 | 1.1 | 1.12
  audioTrimAfterFrames?: number
}): { segments: TimedDuelAudioSegment[]; totalDurationFrames: number } {
  const { rawEndMs, cutsMs, tempo, audioTrimAfterFrames } = opts
  const validCuts = cutsMs.filter((c) => c.endMs > c.startMs && c.endMs < rawEndMs - 80)
  if (!validCuts.length) {
    const totalDurationFrames = Math.max(
      DUEL_FPS * 3,
      Math.ceil((rawEndMs / tempo / 1000) * DUEL_FPS),
    )
    return {
      segments: [
        {
          localFrom: 0,
          durationInFrames: totalDurationFrames,
          trimBefore: undefined,
          trimAfter: audioTrimAfterFrames,
        },
      ],
      totalDurationFrames,
    }
  }

  const segments: TimedDuelAudioSegment[] = []
  let rawCursorMs = 0
  let localFrom = 0

  const pushSlice = (sliceStartMs: number, sliceEndMs: number, isFirst: boolean, isLast: boolean) => {
    if (sliceEndMs - sliceStartMs < 60) return
    const durFrames = Math.max(
      1,
      Math.round(((sliceEndMs - sliceStartMs) / tempo / 1000) * DUEL_FPS),
    )
    const rawTrimBefore = isFirst
      ? undefined
      : Math.max(1, Math.round((sliceStartMs / 1000) * DUEL_FPS))
    const rawTrimAfter =
      isLast && audioTrimAfterFrames != null
        ? audioTrimAfterFrames
        : Math.max((rawTrimBefore ?? 0) + 1, Math.round((sliceEndMs / 1000) * DUEL_FPS))
    segments.push({
      localFrom,
      durationInFrames: durFrames,
      trimBefore: rawTrimBefore,
      trimAfter: rawTrimAfter,
    })
    localFrom += durFrames
  }

  for (let i = 0; i < validCuts.length; i++) {
    const c = validCuts[i]!
    if (c.startMs > rawCursorMs) {
      pushSlice(rawCursorMs, c.startMs, segments.length === 0, false)
    }
    rawCursorMs = Math.max(rawCursorMs, c.endMs)
  }
  if (rawEndMs > rawCursorMs) {
    pushSlice(rawCursorMs, rawEndMs, segments.length === 0, true)
  }

  if (!segments.length) {
    const totalDurationFrames = Math.max(
      DUEL_FPS * 3,
      Math.ceil((rawEndMs / tempo / 1000) * DUEL_FPS),
    )
    return {
      segments: [
        {
          localFrom: 0,
          durationInFrames: totalDurationFrames,
          trimBefore: undefined,
          trimAfter: audioTrimAfterFrames,
        },
      ],
      totalDurationFrames,
    }
  }

  const totalDurationFrames = Math.max(DUEL_FPS * 3, localFrom)
  return { segments, totalDurationFrames }
}

function estimateChapterMs(
  ch: DuelChapterPlan,
  tempo: 1 | 1.1 | 1.12,
  allowEmptyPreview = false,
): { durationMs: number; rawEndMs: number; rawTrimEndMs: number | null } {
  const words = ch.wordCount || ch.scriptText.split(/\s+/).filter(Boolean).length
  if (allowEmptyPreview && words === 0 && !(ch.durationMs && ch.durationMs > 500)) {
    return { durationMs: 10_000, rawEndMs: Math.round(10_000 * tempo), rawTrimEndMs: null }
  }
  const cleanEndMs = ch.durationMs && ch.durationMs > 500 ? computeCleanChapterAudioEndMs(ch) : null
  const effectiveRawMs =
    cleanEndMs != null && cleanEndMs > 1000 && (!ch.durationMs || cleanEndMs < ch.durationMs)
      ? cleanEndMs
      : ch.durationMs && ch.durationMs > 500
        ? ch.durationMs
        : Math.round((Math.max(10, words) / 2.5) * 1000)

  return {
    durationMs: Math.max(1000, Math.round(effectiveRawMs / tempo)),
    rawEndMs: effectiveRawMs,
    rawTrimEndMs: cleanEndMs,
  }
}

function duelTokensMatch(spoken: string, target: string): boolean {
  const s = normWord(spoken)
  const t = normWord(target)
  if (!s || !t) return false
  if (s === t) return true
  if (s.length >= 3 && t.length >= 3 && (s.startsWith(t) || t.startsWith(s))) return true
  return false
}

function tokenizePhrase(phrase: string): string[] {
  return phrase.split(/\s+/).map(normWord).filter(Boolean)
}

function matchTokensAt(
  wordTimings: DuelWordTiming[],
  startIdx: number,
  toks: string[],
  maxIdx: number,
): boolean {
  if (!toks.length || startIdx < 0 || startIdx > maxIdx) return false
  if (!duelTokensMatch(wordTimings[startIdx]!.text, toks[0]!)) return false
  let cur = startIdx
  for (let j = 1; j < toks.length; j++) {
    const next1 = cur + 1
    const next2 = cur + 2
    if (next1 <= maxIdx && duelTokensMatch(wordTimings[next1]!.text, toks[j]!)) {
      cur = next1
    } else if (next2 <= maxIdx && duelTokensMatch(wordTimings[next2]!.text, toks[j]!)) {
      // Erlaubt maximal 1 übersprungenes Token bei Bindestrich-/Satzzeichen-Splits
      cur = next2
    } else {
      return false
    }
  }
  return true
}

/**
 * Sucht eine Phrase TTS-bewusst in ElevenLabs-Word-Timings (sowohl roh als auch TTS-normalisiert)
 * und verhindert Fehlmatches bei 1–2 Zeichen kurzen Tickern (z. B. "V" vs. "value").
 */
export function findPhraseMatchInWordTimings(opts: {
  wordTimings: DuelWordTiming[]
  phrase: string
  tempo: 1 | 1.1 | 1.12
  minWordIdx?: number
  maxWordIdx?: number
  minFrame?: number
  maxFrame?: number
}): { wordIdx: number; frame: number } | null {
  const {
    wordTimings,
    phrase,
    tempo,
    minWordIdx = 0,
    maxWordIdx = wordTimings.length - 1,
    minFrame = 0,
    maxFrame = Number.MAX_SAFE_INTEGER,
  } = opts

  if (!wordTimings.length || !phrase.trim()) return null
  const lo = Math.max(0, minWordIdx)
  const hi = Math.min(wordTimings.length - 1, maxWordIdx)
  if (lo > hi) return null

  const rawToks = tokenizePhrase(phrase).slice(0, 4)
  const ttsToks = tokenizePhrase(formatiereDuelFuerElevenLabs(phrase)).slice(0, 4)

  const candidates: string[][] = []
  const seen = new Set<string>()
  for (const list of [rawToks, ttsToks]) {
    if (!list.length) continue
    const key = list.join('|')
    if (!seen.has(key)) {
      seen.add(key)
      candidates.push(list)
    }
  }

  for (const toks of candidates) {
    for (let i = lo; i <= hi; i++) {
      if (!matchTokensAt(wordTimings, i, toks, hi)) continue
      const frame = Math.round(((wordTimings[i]!.startMs / tempo) / 1000) * DUEL_FPS)
      if (frame >= minFrame && frame <= maxFrame) {
        return { wordIdx: i, frame }
      }
    }
  }

  // Fallback auf die ersten 2 Tokens, wenn mindestens ein aussagekräftiges Wort (>= 4 Zeichen) dabei ist
  for (const toks of candidates) {
    if (toks.length < 3) continue
    const pair = toks.slice(0, 2)
    if (Math.max(pair[0]!.length, pair[1]!.length) < 4) continue
    for (let i = lo; i <= hi; i++) {
      if (!matchTokensAt(wordTimings, i, pair, hi)) continue
      const frame = Math.round(((wordTimings[i]!.startMs / tempo) / 1000) * DUEL_FPS)
      if (frame >= minFrame && frame <= maxFrame) {
        return { wordIdx: i, frame }
      }
    }
  }

  return null
}

/** Zerlegt das Skript in chronologische Sätze inkl. exakter Frame-Startzeit aus Word-Timings. */
export function splitSentencesWithFrames(
  ch: Pick<DuelChapterPlan, 'scriptText' | 'wordTimings'>,
  durationInFrames: number,
  tempo: 1 | 1.1 | 1.12 = 1,
): TimedScriptSentence[] {
  const script = ch.scriptText || ''
  if (!script.trim()) return []

  const rawSentences: { text: string; startChar: number; endChar: number }[] = []
  let pos = 0
  const sepRe = /(?<=[.!?])\s+/g
  let m: RegExpExecArray | null
  while ((m = sepRe.exec(script)) !== null) {
    const rawSlice = script.slice(pos, m.index)
    const leadingWs = rawSlice.length - rawSlice.trimStart().length
    const text = rawSlice.trim()
    if (text) {
      rawSentences.push({
        text,
        startChar: pos + leadingWs,
        endChar: pos + leadingWs + text.length,
      })
    }
    pos = m.index + m[0]!.length
  }
  if (pos < script.length) {
    const rawSlice = script.slice(pos)
    const leadingWs = rawSlice.length - rawSlice.trimStart().length
    const text = rawSlice.trim()
    if (text) {
      rawSentences.push({
        text,
        startChar: pos + leadingWs,
        endChar: pos + leadingWs + text.length,
      })
    }
  }

  const wordTimings = ch.wordTimings ?? []
  const maxFrame = Math.max(0, durationInFrames - 1)
  const totalWords = wordTimings.length
  let cursorWordIdx = 0
  let prevFrame = 0
  const out: TimedScriptSentence[] = []

  for (let idx = 0; idx < rawSentences.length; idx++) {
    const s = rawSentences[idx]!
    let wordIdx: number | null = null
    let frame: number | null = null

    if (idx === 0) {
      frame = 0
      wordIdx = totalWords > 0 ? 0 : null
      if (totalWords > 0) cursorWordIdx = 1
    } else if (totalWords > 0) {
      const openerWords = s.text.split(/\s+/).slice(0, 5).join(' ')
      const forwardEnd = Math.min(totalWords - 1, cursorWordIdx + 90)
      const match =
        findPhraseMatchInWordTimings({
          wordTimings,
          phrase: openerWords,
          tempo,
          minWordIdx: cursorWordIdx,
          maxWordIdx: forwardEnd,
          minFrame: 0,
          maxFrame,
        }) ??
        findPhraseMatchInWordTimings({
          wordTimings,
          phrase: openerWords,
          tempo,
          minWordIdx: cursorWordIdx,
          maxWordIdx: totalWords - 1,
          minFrame: 0,
          maxFrame,
        })
      if (match) {
        wordIdx = match.wordIdx
        frame = match.frame
        cursorWordIdx = match.wordIdx + 1
      }
    }

    if (frame == null) {
      frame = Math.round((s.startChar / Math.max(1, script.length)) * durationInFrames)
    }
    const clampedFrame = Math.max(prevFrame, Math.min(maxFrame, frame))
    prevFrame = clampedFrame
    out.push({
      index: idx,
      text: s.text,
      startChar: s.startChar,
      endChar: s.endChar,
      startFrame: clampedFrame,
      wordIdx,
    })
  }

  return out
}

function findSentenceContainingAnchor(
  sentences: TimedScriptSentence[],
  anchorPhrase: string,
  targetCharOrWordIdx?: number | null,
  byWordIdx = false,
): TimedScriptSentence | null {
  const q = anchorPhrase.trim().toLowerCase()
  if (!q || !sentences.length) return null
  const matches = sentences.filter((s) => s.text.toLowerCase().includes(q))
  if (!matches.length) return null
  if (matches.length === 1 || targetCharOrWordIdx == null) return matches[0]!

  let best = matches[0]!
  let bestDist = Infinity
  for (const s of matches) {
    const dist = byWordIdx
      ? s.wordIdx != null
        ? Math.abs(targetCharOrWordIdx - s.wordIdx)
        : Infinity
      : Math.abs(targetCharOrWordIdx - s.startChar)
    if (dist < bestDist) {
      bestDist = dist
      best = s
    }
  }
  return best
}

export function resolveDuelChapterBeats(
  ch: DuelChapterPlan,
  totalFrames: number,
  tempo: 1 | 1.1 | 1.12 = 1,
): TimedDuelBeat[] {
  if (!ch.beats.length) return []
  const sentences = splitSentencesWithFrames(ch, totalFrames, tempo)
  const wordTimings = ch.wordTimings ?? []
  const lowText = ch.scriptText.toLowerCase()

  const starts: number[] = []
  let cursorWordIdx = 0

  for (let i = 0; i < ch.beats.length; i++) {
    const b = ch.beats[i]!
    if (i === 0) {
      starts.push(0)
      continue
    }

    const prevBeat = ch.beats[i - 1]!
    const prevStart = starts[i - 1]!
    const isTransition =
      b.visualType !== prevBeat.visualType || (b.focusTarget ?? '') !== (prevBeat.focusTarget ?? '')

    const wtMatch =
      wordTimings.length > 0 && b.anchorPhrase.trim()
        ? (findPhraseMatchInWordTimings({
            wordTimings,
            phrase: b.anchorPhrase,
            tempo,
            minWordIdx: cursorWordIdx,
            maxFrame: totalFrames - 15,
          }) ??
          findPhraseMatchInWordTimings({
            wordTimings,
            phrase: b.anchorPhrase,
            tempo,
            minWordIdx: 0,
            maxFrame: totalFrames - 15,
          }))
        : null

    let rawFrame: number
    if (wtMatch) {
      rawFrame = Math.max(0, Math.min(totalFrames - 15, wtMatch.frame))
      if (isTransition) {
        const sent = findSentenceContainingAnchor(sentences, b.anchorPhrase, wtMatch.wordIdx, true)
        if (
          sent &&
          sent.wordIdx != null &&
          wtMatch.wordIdx > sent.wordIdx &&
          wtMatch.wordIdx - sent.wordIdx <= 18 &&
          sent.wordIdx >= cursorWordIdx &&
          sent.startFrame >= prevStart + 15
        ) {
          rawFrame = sent.startFrame
        }
      }
      cursorWordIdx = Math.max(cursorWordIdx, wtMatch.wordIdx + 1)
    } else {
      const idx = b.anchorPhrase.trim() ? lowText.indexOf(b.anchorPhrase.trim().toLowerCase()) : -1
      if (idx >= 0 && lowText.length > 0) {
        rawFrame = Math.max(0, Math.min(totalFrames - 15, Math.round((idx / lowText.length) * totalFrames)))
        if (isTransition) {
          const sent = findSentenceContainingAnchor(sentences, b.anchorPhrase, idx, false)
          if (
            sent &&
            sent.startFrame < rawFrame &&
            rawFrame - sent.startFrame <= 240 &&
            sent.startFrame >= prevStart + 15
          ) {
            rawFrame = sent.startFrame
          }
        }
      } else {
        rawFrame = Math.max(0, Math.min(totalFrames - 15, Math.round((i / ch.beats.length) * totalFrames)))
      }
    }

    const s = Math.max(prevStart + 18, rawFrame)
    starts.push(Math.min(totalFrames - 15, s))
  }

  const isFirstChapter = ch.nummer === 1
  const shockVisuals = new Set(['forensic_quality_check', 'implied_cagr_5y', 'dual_scorecard_table', 'investor_fit_guardrails'])
  return ch.beats.map((b, i) => {
    const prev = i > 0 ? ch.beats[i - 1]! : null
    let sfxType: UiSfxKind | null = null
    if (!(isFirstChapter && i === 0)) {
      if (prev && prev.visualType !== b.visualType) sfxType = 'whoosh'
      else if (shockVisuals.has(b.visualType) || (b.highlightBadge && /[%$€£]|\/100|\/10/i.test(b.highlightBadge))) sfxType = 'soft-pop'
      else sfxType = 'subtle-tick'
    }
    return {
      ...b,
      localFrom: starts[i]!,
      localTo: i < starts.length - 1 ? starts[i + 1]! : totalFrames,
      sfxType,
    }
  })
}

export function computeDuelTimeline(plan: DuelVideoPlan): DuelTimeline {
  const chapters: TimedDuelChapter[] = []
  let cursor = 0
  const isSinglePreview = plan.singleChapterPreview === true
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)

  for (const ch of plan.chapters) {
    const bumperFrom = cursor
    // Kapitel 1 startet im Vollvideo (oder Ch01-Einzelvorschau) direkt bei Frame 0 ohne toten Bumper für Browse-Autoplay!
    const bumperDurationInFrames =
      ch.nummer === 1 || ch.id === 'ch01_reality_check' ? 0 : DUEL_CHAPTER_BUMPER_FRAMES
    const sceneFrom = bumperFrom + bumperDurationInFrames
    const chTempo: 1 | 1.1 | 1.12 = ch.tempoApplied && ch.tempoApplied > 1 ? 1 : tempo
    const { rawEndMs, rawTrimEndMs } = estimateChapterMs(ch, chTempo, isSinglePreview)
    const audioTrimAfterFrames =
      rawTrimEndMs != null ? Math.max(DUEL_FPS, Math.ceil((rawTrimEndMs / 1000) * DUEL_FPS)) : undefined
    const cutsMs = isSinglePreview ? [] : detectAudioStutterCutsMs(ch)
    const { segments: audioSegments, totalDurationFrames: durFrames } = buildChapterAudioSegments({
      rawEndMs,
      cutsMs,
      tempo: chTempo,
      audioTrimAfterFrames,
    })
    const beatChapter =
      cutsMs.length > 0
        ? { ...ch, wordTimings: adjustWordTimingsForCuts(ch.wordTimings, cutsMs) }
        : ch
    const beats = resolveDuelChapterBeats(beatChapter, durFrames, chTempo)
    chapters.push({
      id: ch.id,
      nummer: ch.nummer,
      titel: ch.titel,
      bumperFrom,
      bumperDurationInFrames,
      from: sceneFrom,
      durationInFrames: durFrames,
      audioPath: ch.audioPath,
      audioTrimAfterFrames,
      tempoApplied: ch.tempoApplied,
      audioSegments,
      beats,
    })
    cursor = sceneFrom + durFrames
  }

  const moatIdx = plan.chapters.findIndex((c) => c.id === 'ch03_moat_edge')
  const moatTimed = moatIdx >= 0 ? chapters[moatIdx] : undefined
  const moatPlan = moatIdx >= 0 ? plan.chapters[moatIdx] : undefined
  const moatWordTimings =
    moatPlan && !isSinglePreview
      ? adjustWordTimingsForCuts(moatPlan.wordTimings, detectAudioStutterCutsMs(moatPlan))
      : moatPlan?.wordTimings ?? []
  const matchedAbo =
    moatTimed && moatPlan
      ? findeAboUebergangFrame({
          scriptText: moatPlan.scriptText,
          wordTimings: moatWordTimings,
          chapterFrom: moatTimed.from,
          chapterDurationInFrames: moatTimed.durationInFrames,
          fps: DUEL_FPS,
          tempo: moatPlan.tempoApplied && moatPlan.tempoApplied > 1 ? 1 : tempo,
          minFrames: BANNER_DURATION_FRAMES,
          maxFrames: 190,
        })
      : null

  if (isSinglePreview) {
    const durationInFrames = Math.max(DUEL_FPS * 3, cursor)
    return {
      durationInFrames,
      chapters,
      silentBanner: matchedAbo
        ? {
            from: matchedAbo.from,
            durationInFrames: matchedAbo.durationInFrames,
            nextChapterLabel: 'UP NEXT · 04 GROWTH & CASH MACHINE',
            spokenBridge: true,
          }
        : { from: 0, durationInFrames: 0 },
      disclaimerOutro: { from: durationInFrames, durationInFrames: 0 },
    }
  }

  const outroFrom = Math.max(DUEL_FPS * 3, cursor)
  const durationInFrames = outroFrom + DUEL_DISCLAIMER_OUTRO_FRAMES
  const isStandaloneCh07 =
    chapters.length === 1 && chapters[0]?.id === 'ch07_scorecard_verdict'
  const bannerFrom = moatTimed
    ? Math.max(moatTimed.from, moatTimed.from + moatTimed.durationInFrames - BANNER_DURATION_FRAMES)
    : Math.max(DUEL_FPS * 10, Math.round(outroFrom * 0.45))

  const valTimed = chapters.find((c) => c.id === 'ch06_valuation_corridor')
  let ch06Banner: DuelTimeline['ch06Banner'] = null
  if (valTimed && moatTimed && valTimed.durationInFrames >= DUEL_FPS * 12) {
    const startCandidate = valTimed.from + DUEL_FPS * 3
    const baseBannerFrom = matchedAbo ? matchedAbo.from : bannerFrom
    const baseBannerDur = matchedAbo ? matchedAbo.durationInFrames : BANNER_DURATION_FRAMES
    const overlapsSilent =
      startCandidate < baseBannerFrom + baseBannerDur + DUEL_FPS * 10 &&
      startCandidate + BANNER_DURATION_FRAMES > baseBannerFrom - DUEL_FPS * 10
    if (!overlapsSilent && startCandidate + BANNER_DURATION_FRAMES <= outroFrom) {
      ch06Banner = {
        from: startCandidate,
        durationInFrames: BANNER_DURATION_FRAMES,
        nextChapterLabel: 'VALUATION & 5-YEAR RETURN CORRIDOR',
        spokenBridge: false,
      }
    }
  }

  return {
    durationInFrames,
    chapters,
    silentBanner: isStandaloneCh07
      ? { from: 0, durationInFrames: 0 }
      : matchedAbo
        ? {
            from: matchedAbo.from,
            durationInFrames: matchedAbo.durationInFrames,
            nextChapterLabel: 'UP NEXT · 04 GROWTH & CASH MACHINE',
            spokenBridge: true,
          }
        : { from: bannerFrom, durationInFrames: BANNER_DURATION_FRAMES },
    ch06Banner: isStandaloneCh07 ? null : ch06Banner,
    disclaimerOutro: { from: outroFrom, durationInFrames: DUEL_DISCLAIMER_OUTRO_FRAMES },
  }
}

export function activeDuelBeatAt(
  beats: TimedDuelBeat[],
  localFrame: number,
): { beat: TimedDuelBeat | null; index: number } {
  if (!beats.length) return { beat: null, index: -1 }
  for (let i = beats.length - 1; i >= 0; i--) {
    if (localFrame >= beats[i]!.localFrom) return { beat: beats[i]!, index: i }
  }
  return { beat: beats[0]!, index: 0 }
}
