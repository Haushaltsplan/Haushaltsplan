/**
 * Timeline-Berechnung für „Top 5 Wide-Moat Stocks in the Buy Zone“ (7 Kapitel, ~12 Min.).
 * - Frame 0 startet SOFORT mit `ch01_hook` (KEIN Bumper vor dem Hook — optimal für Autoplay-Retention!).
 * - Kapitel #5..#1 & Comparison bekommen einen kurzen 1,2-Sek.-Bumper (36 Frames).
 * - Mappt alle `beats` per ElevenLabs Word-Timings auf lokale Frames (inkl. Satzanfang-Snapping
 *   und Spoken-Number-Normalisierung).
 * - Blendet `SilentSubscribeBanner` sauber am Ende von `#3` (~50 %) ein + 3s Disclaimer-Outro.
 */
import type { UiSfxKind } from '../../lib/youtube/longform-v2/ui-sfx'
import {
  TOP5_FPS,
  resolveTop5Tempo,
  type Top5ChapterPlan,
  type Top5KapitelId,
  type Top5Rank,
  type Top5VideoPlan,
  type Top5VisualBeat,
  type Top5WordTiming,
} from '../../lib/youtube/top5/top5-types'

export const TOP5_CHAPTER_BUMPER_FRAMES = 36 // 1,2 Sek.
export const TOP5_DISCLAIMER_OUTRO_FRAMES = 3 * TOP5_FPS // 90 Frames = 3 Sek.
const BANNER_DURATION_FRAMES = 150 // 5 Sek.

export type TimedTop5Beat = Top5VisualBeat & {
  localFrom: number
  localTo: number
  sfxType: UiSfxKind | null
}

export type TimedTop5Chapter = {
  id: Top5KapitelId
  nummer: number
  rank: Top5Rank | null
  titel: string
  bumperFrom: number
  bumperDurationInFrames: number
  from: number
  durationInFrames: number
  audioPath: string | null
  tempoApplied?: number
  scriptText: string
  wordTimings: Top5WordTiming[]
  beats: TimedTop5Beat[]
}

export type Top5Timeline = {
  durationInFrames: number
  chapters: TimedTop5Chapter[]
  silentBanner: { from: number; durationInFrames: number; nextChapterLabel?: string }
  disclaimerOutro: { from: number; durationInFrames: number }
}

function normWord(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function normalizeSpokenPhrase(s: string): string {
  return s
    .toLowerCase()
    .replace(/\be\s+v\s+to\s+e[- ]?bit[- ]?dah\b/g, 'ev ebitda')
    .replace(/\b(\d+)\s+point\s+(\d+)\s+percent\b/g, '$1.$2%')
    .replace(/\b(\d+)\s+percent\b/g, '$1%')
    .replace(/\bpoint\b/g, '.')
    .replace(/\bpercent\b/g, '%')
    .replace(/[^a-z0-9.%]+/g, ' ')
    .trim()
}

function snapToSentenceStart(
  wordTimings: Top5WordTiming[],
  matchedIdx: number,
  tempo: number,
  minFrame: number,
): number {
  const safeTempo = tempo > 0 ? tempo : 1
  const matchedFrame = Math.round((wordTimings[matchedIdx]!.startMs / safeTempo / 1000) * TOP5_FPS)
  const searchFloor = Math.max(0, matchedIdx - 10)
  for (let i = matchedIdx; i > searchFloor; i--) {
    const prevRaw = wordTimings[i - 1]?.text.trim() ?? ''
    if (/[.!?]$/.test(prevRaw)) {
      const sentenceFrame = Math.round((wordTimings[i]!.startMs / safeTempo / 1000) * TOP5_FPS)
      if (sentenceFrame >= minFrame) return sentenceFrame
      break
    }
  }
  return matchedFrame
}

function findAnchorFrame(
  scriptText: string,
  wordTimings: Top5WordTiming[],
  anchorPhrase: string,
  totalFrames: number,
  tempo: number,
  minFrame: number,
): number | null {
  const q = anchorPhrase.trim()
  if (!q) return null

  const normQ = normalizeSpokenPhrase(q)

  if (wordTimings.length > 0) {
    const rawToks = q.split(/\s+/).map(normWord).filter(Boolean).slice(0, 4)
    if (rawToks.length > 0) {
      for (let i = 0; i <= wordTimings.length - rawToks.length; i++) {
        let matched = true
        for (let j = 0; j < rawToks.length; j++) {
          const wt = normWord(wordTimings[i + j]!.text)
          const tk = rawToks[j]!
          if (wt !== tk && !(wt.length >= 4 && tk.length >= 4 && (wt.startsWith(tk) || tk.startsWith(wt)))) {
            matched = false
            break
          }
        }
        if (matched) {
          const frame = snapToSentenceStart(wordTimings, i, tempo, minFrame)
          if (frame >= minFrame && frame < totalFrames - 15) return frame
        }
      }
    }

    // Zweiter Pass mit Spoken-Number-Normalisierung ("point" -> ".", "percent" -> "%")
    if (normQ.length >= 4) {
      const qToks = normQ.split(/\s+/).map(normWord).filter(Boolean).slice(0, 4)
      if (qToks.length > 0) {
        for (let i = 0; i <= wordTimings.length - qToks.length; i++) {
          let matched = true
          for (let j = 0; j < qToks.length; j++) {
            const wt = normWord(normalizeSpokenPhrase(wordTimings[i + j]!.text))
            const tk = qToks[j]!
            if (!wt || (wt !== tk && !(wt.length >= 4 && tk.length >= 4 && (wt.startsWith(tk) || tk.startsWith(wt))))) {
              matched = false
              break
            }
          }
          if (matched) {
            const frame = snapToSentenceStart(wordTimings, i, tempo, minFrame)
            if (frame >= minFrame && frame < totalFrames - 15) return frame
          }
        }
      }
    }
  }

  const lowScript = scriptText.toLowerCase()
  const idx = lowScript.indexOf(q.toLowerCase())
  if (idx >= 0 && scriptText.length > 0) {
    const frame = Math.round((idx / scriptText.length) * totalFrames)
    if (frame >= minFrame && frame < totalFrames - 15) return frame
  }
  const normScript = normalizeSpokenPhrase(scriptText)
  const normIdx = normQ ? normScript.indexOf(normQ) : -1
  if (normIdx >= 0 && normScript.length > 0) {
    const frame = Math.round((normIdx / normScript.length) * totalFrames)
    if (frame >= minFrame && frame < totalFrames - 15) return frame
  }
  return null
}

function resolveBeats(
  ch: Top5ChapterPlan,
  totalFrames: number,
  tempo: number,
): TimedTop5Beat[] {
  if (!ch.beats.length) return []
  const starts: number[] = []
  for (let i = 0; i < ch.beats.length; i++) {
    if (i === 0) {
      starts.push(0)
      continue
    }
    const prev = starts[i - 1]!
    const b = ch.beats[i]!
    const found = findAnchorFrame(
      ch.scriptText,
      ch.wordTimings,
      b.anchorPhrase,
      totalFrames,
      tempo,
      prev + 30,
    )
    if (found != null) {
      starts.push(Math.min(totalFrames - 15, found))
    } else {
      // Sinnvolle Default-Gewichtung für 4-Beat-Aktienkapitel (Drawdown 20% / Moat 44% / Valuation 26% / Bridge 10%)
      const weights =
        ch.beats.length === 4 ? [0, 0.2, 0.64, 0.9] : ch.beats.map((_, idx) => idx / ch.beats.length)
      const fallback = Math.round((weights[i] ?? i / ch.beats.length) * totalFrames)
      starts.push(Math.max(prev + 20, Math.min(totalFrames - 15, fallback)))
    }
  }

  return ch.beats.map((b, i) => ({
    ...b,
    localFrom: starts[i]!,
    localTo: i < starts.length - 1 ? starts[i + 1]! : totalFrames,
    sfxType: i === 0 ? null : b.visualType === 'valuation_buy_zone' ? 'soft-pop' : 'whoosh',
  }))
}

export function computeTop5Timeline(plan: Top5VideoPlan): Top5Timeline {
  const chapters: TimedTop5Chapter[] = []
  const isSinglePreview = plan.singleChapterPreview === true
  const tempo = resolveTop5Tempo(plan.wiedergabeTempo)
  let cursor = 0

  for (const ch of plan.chapters) {
    // Kein Bumper vor dem Hook (Frame 0 sofort sichtbar für Autoplay-Feed!)
    const bumperDurationInFrames = ch.id === 'ch01_hook' ? 0 : TOP5_CHAPTER_BUMPER_FRAMES
    const bumperFrom = cursor
    const from = bumperFrom + bumperDurationInFrames
    const chTempo = ch.tempoApplied && ch.tempoApplied > 1 ? 1 : tempo

    const words = ch.wordCount || ch.scriptText.split(/\s+/).filter(Boolean).length
    const estMs =
      ch.durationMs && ch.durationMs > 500
        ? ch.durationMs / chTempo
        : isSinglePreview && words === 0
          ? 12_000
          : (Math.max(12, words) / 2.45 / chTempo) * 1000
    const durationInFrames = Math.max(TOP5_FPS * 3, Math.ceil((estMs / 1000) * TOP5_FPS))
    const beats = resolveBeats(ch, durationInFrames, chTempo)

    chapters.push({
      id: ch.id,
      nummer: ch.nummer,
      rank: ch.rank,
      titel: ch.titel,
      bumperFrom,
      bumperDurationInFrames,
      from,
      durationInFrames,
      audioPath: ch.audioPath,
      tempoApplied: ch.tempoApplied,
      scriptText: ch.scriptText,
      wordTimings: ch.wordTimings ?? [],
      beats,
    })
    cursor = from + durationInFrames
  }

  if (isSinglePreview) {
    return {
      durationInFrames: Math.max(TOP5_FPS * 3, cursor),
      chapters,
      silentBanner: { from: 0, durationInFrames: 0 },
      disclaimerOutro: { from: cursor, durationInFrames: 0 },
    }
  }

  const ch3 = chapters.find((c) => c.id === 'ch04_stock3')
  const bannerFrom = ch3
    ? Math.max(ch3.from, ch3.from + ch3.durationInFrames - BANNER_DURATION_FRAMES)
    : Math.max(TOP5_FPS * 10, Math.round(cursor * 0.5))

  const outroFrom = Math.max(TOP5_FPS * 3, cursor)
  return {
    durationInFrames: outroFrom + TOP5_DISCLAIMER_OUTRO_FRAMES,
    chapters,
    silentBanner: {
      from: bannerFrom,
      durationInFrames: BANNER_DURATION_FRAMES,
      nextChapterLabel: 'UP NEXT · #2 & #1 BUY ZONES',
    },
    disclaimerOutro: {
      from: outroFrom,
      durationInFrames: TOP5_DISCLAIMER_OUTRO_FRAMES,
    },
  }
}
