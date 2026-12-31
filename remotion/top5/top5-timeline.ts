/**
 * Timeline-Berechnung für „Top 5 Wide-Moat Stocks in the Buy Zone“ (7 Kapitel, ~12 Min.).
 * - Frame 0 startet SOFORT mit `ch01_hook` (KEIN Bumper vor dem Hook — optimal für Autoplay-Retention!).
 * - Kapitel #5..#1 & Comparison bekommen einen kurzen 1,2-Sek.-Bumper (36 Frames).
 * - Mappt alle `beats` per ElevenLabs Word-Timings auf lokale Frames (inkl. Satzanfang-Snapping
 *   und Spoken-Number-Normalisierung).
 * - Blendet `SilentSubscribeBanner` sauber am Ende von `#3` (~50 %) ein + 3s Disclaimer-Outro.
 */
import type { UiSfxKind } from '../../lib/youtube/longform-v2/ui-sfx'
import { formatiereTop5FuerElevenLabs } from '../../lib/youtube/top5/top5-tts'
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

function tokenizeForMatch(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[/]+/g, ' ')
    .replace(/[^a-z0-9.\s-]+/g, ' ')
    .split(/\s+/)
    .flatMap((tok) => {
      if (!tok) return []
      const clean = tok.replace(/^\.+|\.+$/g, '')
      return clean ? [clean] : []
    })
}

function tokenizeSplitHyphen(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[-/]+/g, ' ')
    .replace(/[^a-z0-9.\s]+/g, ' ')
    .split(/\s+/)
    .flatMap((tok) => {
      if (!tok) return []
      const clean = tok.replace(/^\.+|\.+$/g, '')
      return clean ? [clean] : []
    })
}

function tokenMatches(wtRaw: string, tkRaw: string): boolean {
  const wt = normWord(wtRaw)
  const tk = normWord(tkRaw)
  if (!wt || !tk) return false
  if (wt === tk) return true
  if (wt.length >= 4 && tk.length >= 4 && (wt.startsWith(tk) || tk.startsWith(wt))) return true
  return false
}

function snapToSentenceStart(
  wordTimings: Top5WordTiming[],
  matchedIdx: number,
  tempo: number,
  minFrame: number,
  maxLookbackWords = 6,
  maxLookbackMs = 2400,
): number {
  const safeTempo = tempo > 0 ? tempo : 1
  const matchedMs = wordTimings[matchedIdx]!.startMs
  const matchedFrame = Math.round((matchedMs / safeTempo / 1000) * TOP5_FPS)
  const searchFloor = Math.max(0, matchedIdx - maxLookbackWords)
  for (let i = matchedIdx; i > searchFloor; i--) {
    const prevRaw = wordTimings[i - 1]?.text.trim() ?? ''
    if (/[.!?]$/.test(prevRaw)) {
      const sentenceMs = wordTimings[i]!.startMs
      if (matchedMs - sentenceMs <= maxLookbackMs) {
        const sentenceFrame = Math.round((sentenceMs / safeTempo / 1000) * TOP5_FPS)
        if (sentenceFrame >= minFrame) return Math.max(minFrame, sentenceFrame - 3)
      }
      break
    }
  }
  return Math.max(minFrame, matchedFrame - 3)
}

function findConsecutiveMatch(
  wordTimings: Top5WordTiming[],
  tokens: string[],
  totalFrames: number,
  tempo: number,
  minFrame: number,
): number | null {
  if (!tokens.length) return null
  const sliceToks = tokens.slice(0, 4)
  for (let i = 0; i <= wordTimings.length - sliceToks.length; i++) {
    let matched = true
    for (let j = 0; j < sliceToks.length; j++) {
      if (!tokenMatches(wordTimings[i + j]!.text, sliceToks[j]!)) {
        matched = false
        break
      }
    }
    if (matched) {
      const frame = snapToSentenceStart(wordTimings, i, tempo, minFrame)
      if (frame >= minFrame && frame < totalFrames - 15) return frame
    }
  }
  return null
}

function findFuzzyWindowMatch(
  wordTimings: Top5WordTiming[],
  tokens: string[],
  totalFrames: number,
  tempo: number,
  minFrame: number,
): number | null {
  const meaningful = tokens.filter((t) => normWord(t).length >= 3 || /\d/.test(t)).slice(0, 6)
  if (meaningful.length < 2) return null
  const needed = Math.max(2, Math.ceil(meaningful.length * 0.75))
  const windowSize = meaningful.length + 4
  const safeTempo = tempo > 0 ? tempo : 1

  for (let i = 0; i < wordTimings.length; i++) {
    const startF = Math.round((wordTimings[i]!.startMs / safeTempo / 1000) * TOP5_FPS)
    if (startF < minFrame) continue
    if (startF >= totalFrames - 15) break

    const slice = wordTimings.slice(i, i + windowSize)
    let hits = 0
    let firstMatchOffset = -1
    for (const tk of meaningful) {
      const mIdx = slice.findIndex((w) => tokenMatches(w.text, tk))
      if (mIdx >= 0) {
        hits += 1
        if (firstMatchOffset < 0 || mIdx < firstMatchOffset) firstMatchOffset = mIdx
      }
    }
    if (hits >= needed && firstMatchOffset >= 0) {
      const frame = snapToSentenceStart(wordTimings, i + firstMatchOffset, tempo, minFrame)
      if (frame >= minFrame && frame < totalFrames - 15) return frame
    }
  }
  return null
}

function findSemanticBeatFrame(
  visualType: Top5VisualBeat['visualType'],
  wordTimings: Top5WordTiming[],
  totalFrames: number,
  tempo: number,
  minFrame: number,
): number | null {
  if (!wordTimings.length) return null
  const safeTempo = tempo > 0 ? tempo : 1

  if (visualType === 'moat_deep_dive' || visualType === 'valuation_buy_zone') {
    const floor = Math.max(minFrame, Math.round(totalFrames * (visualType === 'moat_deep_dive' ? 0.12 : 0.58)))
    const ceil = Math.round(totalFrames * (visualType === 'moat_deep_dive' ? 0.45 : 0.9))
    const re =
      visualType === 'moat_deep_dive'
        ? /\b(?:wide|narrow)\s+moat\b|\bmoat\s+(?:rating|score)\b|\b[789]\.\d\b/i
        : /\b(?:on\s+valuation|forward\s+p\s*e|forward\s+earnings|ten\s*[- ]?year\s+median|multiple\s+of|ev\s+to\s+ebitda|trades\s+at)\b/i

    for (let i = 0; i < wordTimings.length; i++) {
      const f = Math.round((wordTimings[i]!.startMs / safeTempo / 1000) * TOP5_FPS)
      if (f < floor) continue
      if (f > ceil) break
      const w3 = wordTimings.slice(i, i + 3).map((w) => w.text).join(' ')
      if (re.test(w3)) {
        return snapToSentenceStart(wordTimings, i, tempo, minFrame, 16, 7000)
      }
    }
    return null
  }

  if (visualType === 'verdict_bridge') {
    const floor = Math.max(minFrame, Math.round(totalFrames * 0.82))
    const ceil = Math.round(totalFrames * 0.97)
    let lastBoundary: number | null = null
    for (let i = 1; i < wordTimings.length; i++) {
      const prevRaw = wordTimings[i - 1]!.text.trim()
      if (!/[.!?]$/.test(prevRaw)) continue
      const f = Math.round((wordTimings[i]!.startMs / safeTempo / 1000) * TOP5_FPS)
      if (f >= floor && f <= ceil) lastBoundary = Math.max(minFrame, f - 3)
    }
    return lastBoundary
  }

  return null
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
  const ttsExpanded = formatiereTop5FuerElevenLabs(q)

  if (wordTimings.length > 0) {
    // Pass 1: exact consecutive match against raw, TTS-expanded, and spoken-normalized tokens
    const rawToks = tokenizeForMatch(q)
    const rawSplitToks = tokenizeSplitHyphen(q)
    const ttsToks = tokenizeForMatch(ttsExpanded)
    const normToks = normQ.length >= 4 ? tokenizeForMatch(normQ) : []

    const direct =
      findConsecutiveMatch(wordTimings, rawToks, totalFrames, tempo, minFrame) ??
      findConsecutiveMatch(wordTimings, rawSplitToks, totalFrames, tempo, minFrame) ??
      findConsecutiveMatch(wordTimings, ttsToks, totalFrames, tempo, minFrame) ??
      findConsecutiveMatch(wordTimings, normToks, totalFrames, tempo, minFrame)
    if (direct != null) return direct

    // Pass 2: fuzzy sliding window (handles numbers/punctuation differences in ElevenLabs alignment)
    const fuzzy =
      findFuzzyWindowMatch(wordTimings, ttsToks, totalFrames, tempo, minFrame) ??
      findFuzzyWindowMatch(wordTimings, rawSplitToks, totalFrames, tempo, minFrame) ??
      findFuzzyWindowMatch(wordTimings, rawToks, totalFrames, tempo, minFrame)
    if (fuzzy != null) return fuzzy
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
    const found =
      findAnchorFrame(
        ch.scriptText,
        ch.wordTimings,
        b.anchorPhrase,
        totalFrames,
        tempo,
        prev + 30,
      ) ??
      findSemanticBeatFrame(b.visualType, ch.wordTimings, totalFrames, tempo, prev + 30)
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
