/**
 * Timeline-Berechnung für den 4-Kapitel Quarterly-Earnings-Modus (6–8 Minuten).
 * - Startet exakt bei Frame 0 mit Kapitel 1.
 * - Mappt VisualBeats über ElevenLabs Word-Timings auf exakte lokale Frames.
 * - Setzt eine stumme, dezente Like/Subscribe-Bauchbinde bei ~45 % der Laufzeit.
 */
import {
  EARNINGS_CHAPTER_GAP_MS,
  EARNINGS_FPS,
  type EarningsChapterPlan,
  type EarningsKapitelId,
  type EarningsVideoPlan,
  type EarningsVisualBeat,
} from '../../lib/youtube/earnings/earnings-types'

export type TimedEarningsBeat = EarningsVisualBeat & {
  localFrom: number
  localTo: number
}

export type TimedEarningsChapter = {
  id: EarningsKapitelId
  nummer: number
  titel: string
  from: number
  durationInFrames: number
  audioPath: string | null
  beats: TimedEarningsBeat[]
}

export const EARNINGS_DISCLAIMER_OUTRO_FRAMES = 3 * EARNINGS_FPS // 90 Frames = 3 Sekunden

export type EarningsTimeline = {
  durationInFrames: number
  chapters: TimedEarningsChapter[]
  silentBanner: { from: number; durationInFrames: number }
  disclaimerOutro: { from: number; durationInFrames: number }
}

const GAP_FRAMES = Math.round((EARNINGS_CHAPTER_GAP_MS / 1000) * EARNINGS_FPS)
const BANNER_DURATION_FRAMES = 150 // 5 Sek.

function normWord(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function estimateChapterMs(ch: EarningsChapterPlan): number {
  if (ch.durationMs && ch.durationMs > 500) return ch.durationMs
  const words = Math.max(10, ch.wordCount || ch.scriptText.split(/\s+/).filter(Boolean).length)
  return Math.round((words / 2.53) * 1000)
}

function findAnchorFrame(
  ch: EarningsChapterPlan,
  anchorPhrase: string,
  totalFrames: number,
  fallbackRatio: number,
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
      const f = Math.round((ch.wordTimings[i]!.startMs / 1000) * EARNINGS_FPS)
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

export function resolveEarningsChapterBeats(ch: EarningsChapterPlan, totalFrames: number): TimedEarningsBeat[] {
  if (!ch.beats.length) return []
  const rawStarts = ch.beats.map((b, i) =>
    i === 0 ? 0 : findAnchorFrame(ch, b.anchorPhrase, totalFrames, i / ch.beats.length),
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

export function computeEarningsTimeline(plan: EarningsVideoPlan): EarningsTimeline {
  const chapters: TimedEarningsChapter[] = []
  let cursor = 0

  for (const ch of plan.chapters) {
    const ms = estimateChapterMs(ch)
    const durFrames = Math.max(EARNINGS_FPS * 3, Math.ceil((ms / 1000) * EARNINGS_FPS))
    const beats = resolveEarningsChapterBeats(ch, durFrames)
    chapters.push({
      id: ch.id,
      nummer: ch.nummer,
      titel: ch.titel,
      from: cursor,
      durationInFrames: durFrames,
      audioPath: ch.audioPath,
      beats,
    })
    cursor += durFrames + GAP_FRAMES
  }

  const outroFrom = Math.max(EARNINGS_FPS * 3, cursor)
  const durationInFrames = outroFrom + EARNINGS_DISCLAIMER_OUTRO_FRAMES
  const bannerFrom = Math.max(EARNINGS_FPS * 10, Math.round(outroFrom * 0.45))

  return {
    durationInFrames,
    chapters,
    silentBanner: { from: bannerFrom, durationInFrames: BANNER_DURATION_FRAMES },
    disclaimerOutro: { from: outroFrom, durationInFrames: EARNINGS_DISCLAIMER_OUTRO_FRAMES },
  }
}

export function activeEarningsBeatAt(
  beats: TimedEarningsBeat[],
  localFrame: number,
): { beat: TimedEarningsBeat | null; index: number } {
  if (!beats.length) return { beat: null, index: -1 }
  for (let i = beats.length - 1; i >= 0; i--) {
    if (localFrame >= beats[i]!.localFrom) return { beat: beats[i]!, index: i }
  }
  return { beat: beats[0]!, index: 0 }
}
