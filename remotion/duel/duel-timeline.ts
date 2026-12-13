/**
 * Timeline-Berechnung für den 7-Kapitel „Head-to-Head Stock Duels“-Modus (13–15 Min.).
 * - Startet exakt bei Frame 0 mit Kapitel 1.
 * - Mappt alle VisualBeats über ElevenLabs Word-Timings auf lokale Frames.
 * - Platziert die stumme Like/Subscribe-Bauchbinde bei ~45 % der Gesamtlaufzeit.
 * - Hängt nach Kapitel 7 ein 3-Sekunden-Disclaimer-Outro (90 Frames) an.
 */
import {
  DUEL_CHAPTER_GAP_MS,
  DUEL_FPS,
  resolveDuelTempo,
  type DuelChapterPlan,
  type DuelKapitelId,
  type DuelVideoPlan,
  type DuelVisualBeat,
} from '../../lib/youtube/duel/duel-types'

export type TimedDuelBeat = DuelVisualBeat & {
  localFrom: number
  localTo: number
}

export type TimedDuelChapter = {
  id: DuelKapitelId
  nummer: number
  titel: string
  from: number
  durationInFrames: number
  audioPath: string | null
  audioTrimAfterFrames?: number
  beats: TimedDuelBeat[]
}

export const DUEL_DISCLAIMER_OUTRO_FRAMES = 3 * DUEL_FPS // 90 Frames = 3 Sekunden

export type DuelTimeline = {
  durationInFrames: number
  chapters: TimedDuelChapter[]
  silentBanner: { from: number; durationInFrames: number }
  disclaimerOutro: { from: number; durationInFrames: number }
}

const GAP_FRAMES = Math.round((DUEL_CHAPTER_GAP_MS / 1000) * DUEL_FPS)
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

function estimateChapterMs(
  ch: DuelChapterPlan,
  tempo: 1 | 1.1,
  allowEmptyPreview = false,
): { durationMs: number; rawTrimEndMs: number | null } {
  const words = ch.wordCount || ch.scriptText.split(/\s+/).filter(Boolean).length
  if (allowEmptyPreview && words === 0 && !(ch.durationMs && ch.durationMs > 500)) {
    return { durationMs: 10_000, rawTrimEndMs: null }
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
    rawTrimEndMs: cleanEndMs,
  }
}

function findAnchorFrame(
  ch: DuelChapterPlan,
  anchorPhrase: string,
  totalFrames: number,
  fallbackRatio: number,
  tempo: 1 | 1.1,
): number {
  const words = anchorPhrase.split(/\s+/).map(normWord).filter(Boolean)

  if (words.length && ch.wordTimings.length) {
    const first = words[0]!
    const second = words[1]
    for (let i = 0; i < ch.wordTimings.length; i++) {
      const w0 = normWord(ch.wordTimings[i]!.text)
      if (!w0 || (!w0.startsWith(first) && !first.startsWith(w0))) continue
      if (second) {
        const w1 = normWord(ch.wordTimings[i + 1]?.text ?? '')
        if (w1 && !w1.startsWith(second) && !second.startsWith(w1)) continue
      }
      const f = Math.round(((ch.wordTimings[i]!.startMs / tempo) / 1000) * DUEL_FPS)
      return Math.max(0, Math.min(totalFrames - 15, f))
    }
  }

  const lowText = ch.scriptText.toLowerCase()
  const idx = anchorPhrase.trim() ? lowText.indexOf(anchorPhrase.trim().toLowerCase()) : -1
  if (idx >= 0 && lowText.length > 0) {
    return Math.max(0, Math.min(totalFrames - 15, Math.round((idx / lowText.length) * totalFrames)))
  }

  return Math.max(0, Math.min(totalFrames - 15, Math.round(fallbackRatio * totalFrames)))
}

export function resolveDuelChapterBeats(
  ch: DuelChapterPlan,
  totalFrames: number,
  tempo: 1 | 1.1 = 1,
): TimedDuelBeat[] {
  if (!ch.beats.length) return []
  const rawStarts = ch.beats.map((b, i) =>
    i === 0 ? 0 : findAnchorFrame(ch, b.anchorPhrase, totalFrames, i / ch.beats.length, tempo),
  )

  const starts: number[] = []
  for (let i = 0; i < rawStarts.length; i++) {
    const prev = starts[i - 1] ?? -45
    const s = i === 0 ? 0 : Math.max(prev + 45, rawStarts[i]!)
    starts.push(Math.min(totalFrames - 15, s))
  }

  return ch.beats.map((b, i) => ({
    ...b,
    localFrom: starts[i]!,
    localTo: i < starts.length - 1 ? starts[i + 1]! : totalFrames,
  }))
}

export function computeDuelTimeline(plan: DuelVideoPlan): DuelTimeline {
  const chapters: TimedDuelChapter[] = []
  let cursor = 0
  const isSinglePreview = plan.singleChapterPreview === true
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)

  for (const ch of plan.chapters) {
    const { durationMs: ms, rawTrimEndMs } = estimateChapterMs(ch, tempo, isSinglePreview)
    const durFrames = Math.max(DUEL_FPS * 3, Math.ceil((ms / 1000) * DUEL_FPS))
    const audioTrimAfterFrames =
      rawTrimEndMs != null ? Math.max(DUEL_FPS, Math.ceil((rawTrimEndMs / 1000) * DUEL_FPS)) : undefined
    const beats = resolveDuelChapterBeats(ch, durFrames, tempo)
    chapters.push({
      id: ch.id,
      nummer: ch.nummer,
      titel: ch.titel,
      from: cursor,
      durationInFrames: durFrames,
      audioPath: ch.audioPath,
      audioTrimAfterFrames,
      beats,
    })
    cursor += durFrames + (isSinglePreview ? 0 : GAP_FRAMES)
  }

  if (isSinglePreview) {
    const durationInFrames = Math.max(DUEL_FPS * 3, cursor)
    return {
      durationInFrames,
      chapters,
      silentBanner: { from: 0, durationInFrames: 0 },
      disclaimerOutro: { from: durationInFrames, durationInFrames: 0 },
    }
  }

  const outroFrom = Math.max(DUEL_FPS * 3, cursor)
  const durationInFrames = outroFrom + DUEL_DISCLAIMER_OUTRO_FRAMES
  const bannerFrom = Math.max(DUEL_FPS * 10, Math.round(outroFrom * 0.45))

  return {
    durationInFrames,
    chapters,
    silentBanner: { from: bannerFrom, durationInFrames: BANNER_DURATION_FRAMES },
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
