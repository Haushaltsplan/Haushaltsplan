/**
 * Timeline-Berechnung für das 7-Kapitel High-End Format (GEMINI.md).
 * - Startet exakt bei Frame 0 mit Kapitel 1 (kein Intro, kein künstlicher Hook).
 * - Mappt VisualBeats über ElevenLabs Word-Timings auf exakte lokale Frames (8–12s Pacing).
 * - Berechnet den Frame für die stumme, dezente Bauchbinde bei ca. 06:30 (390 Sek.).
 */
import {
  CHAPTER_GAP_MS,
  HIGHEND_FPS,
  type KapitelId,
  type KapitelPlan,
  type VideoPlan,
  type VisualBeat,
} from '../../../lib/youtube/longform-v2/types'
import { bereinigeDisplayText, formatiereFuerElevenLabs } from '../../../lib/youtube/longform-v2/tts-sanitizer'

export type TimedBeat = VisualBeat & {
  /** Lokaler Startframe innerhalb des Kapitels. */
  localFrom: number
  /** Lokaler Endframe innerhalb des Kapitels. */
  localTo: number
}

export type TimedChapter = {
  id: KapitelId
  nummer: number
  titel: string
  from: number
  durationInFrames: number
  audioPath: string | null
  beats: TimedBeat[]
}

export type HighEndTimeline = {
  durationInFrames: number
  chapters: TimedChapter[]
  /** Stumme, dezente Like/Subscribe-Bauchbinde bei ~06:30 (150 Frames = 5 Sek.). */
  silentBanner: { from: number; durationInFrames: number }
}

const GAP_FRAMES = Math.round((CHAPTER_GAP_MS / 1000) * HIGHEND_FPS)
const OUTRO_TAIL_FRAMES = 15
const BANNER_TARGET_SEC = 390 // 06:30
const BANNER_DURATION_FRAMES = 150 // 5 Sekunden

function normWord(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function estimateChapterMs(ch: KapitelPlan): number {
  if (ch.durationMs && ch.durationMs > 500) return ch.durationMs
  const words = Math.max(10, ch.wordCount || ch.scriptText.split(/\s+/).filter(Boolean).length)
  // ~153 WPM ruhiges, autoritäres Sprechtempo
  return Math.round((words / 2.55) * 1000)
}

function matchPhraseInTimings(
  timings: KapitelPlan['wordTimings'],
  phrase: string,
  totalFrames: number,
): number | null {
  const words = bereinigeDisplayText(phrase)
    .split(/\s+/)
    .map(normWord)
    .filter(Boolean)

  if (!words.length || !timings.length) return null
  const first = words[0]!
  const second = words[1]
  for (let i = 0; i < timings.length; i++) {
    const w0 = normWord(timings[i]!.text)
    if (!w0 || (!w0.startsWith(first) && !first.startsWith(w0))) continue
    if (second) {
      const w1 = normWord(timings[i + 1]?.text ?? '')
      if (w1 && !w1.startsWith(second) && !second.startsWith(w1)) continue
    }
    const f = Math.round((timings[i]!.startMs / 1000) * HIGHEND_FPS)
    return Math.max(0, Math.min(totalFrames - 15, f))
  }
  return null
}

function findAnchorFrame(ch: KapitelPlan, anchorPhrase: string, totalFrames: number, fallbackRatio: number): number {
  const cleanAnchor = bereinigeDisplayText(anchorPhrase)
  const direct = matchPhraseInTimings(ch.wordTimings, cleanAnchor, totalFrames)
  if (direct != null) return direct

  // Phonetischer Fallback (z. B. "EV/EBITDA" -> "E V to E-bit-dah", "GAAP" -> "gap")
  const phoneticAnchor = bereinigeDisplayText(formatiereFuerElevenLabs(cleanAnchor, { preserveAudioTags: false }))
  if (phoneticAnchor && phoneticAnchor !== cleanAnchor) {
    const phoneticHit = matchPhraseInTimings(ch.wordTimings, phoneticAnchor, totalFrames)
    if (phoneticHit != null) return phoneticHit
  }

  // Fallback über Text-Position (z. B. in der Draft-Vorschau ohne Audio)
  const lowText = bereinigeDisplayText(ch.scriptText).toLowerCase()
  const idx = cleanAnchor.trim() ? lowText.indexOf(cleanAnchor.trim().toLowerCase()) : -1
  if (idx >= 0 && lowText.length > 0) {
    return Math.max(0, Math.min(totalFrames - 15, Math.round((idx / lowText.length) * totalFrames)))
  }

  return Math.max(0, Math.min(totalFrames - 15, Math.round(fallbackRatio * totalFrames)))
}

export function resolveChapterBeats(ch: KapitelPlan, totalFrames: number): TimedBeat[] {
  if (!ch.beats.length) return []
  const rawStarts = ch.beats.map((b, i) =>
    i === 0 ? 0 : findAnchorFrame(ch, b.anchorPhrase, totalFrames, i / ch.beats.length),
  )

  // Streng monoton halten (mindestens 1,5s pro Beat)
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

export function computeHighEndTimeline(plan: VideoPlan): HighEndTimeline {
  const chapters: TimedChapter[] = []
  let cursor = 0

  for (const ch of plan.chapters) {
    const ms = estimateChapterMs(ch)
    const durFrames = Math.max(HIGHEND_FPS * 3, Math.ceil((ms / 1000) * HIGHEND_FPS))
    const beats = resolveChapterBeats(ch, durFrames)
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

  const durationInFrames = Math.max(HIGHEND_FPS * 10, cursor + OUTRO_TAIL_FRAMES)
  const targetBannerFrame = BANNER_TARGET_SEC * HIGHEND_FPS
  const bannerFrom =
    durationInFrames > targetBannerFrame + BANNER_DURATION_FRAMES + 90
      ? targetBannerFrame
      : Math.max(HIGHEND_FPS * 10, Math.round(durationInFrames * 0.43))

  return {
    durationInFrames,
    chapters,
    silentBanner: { from: bannerFrom, durationInFrames: BANNER_DURATION_FRAMES },
  }
}

export function activeBeatAt(beats: TimedBeat[], localFrame: number): { beat: TimedBeat | null; index: number } {
  if (!beats.length) return { beat: null, index: -1 }
  for (let i = beats.length - 1; i >= 0; i--) {
    if (localFrame >= beats[i]!.localFrom) return { beat: beats[i]!, index: i }
  }
  return { beat: beats[0]!, index: 0 }
}

const CURRENCY_SYM: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  CHF: 'CHF ',
  CAD: 'C$',
  AUD: 'A$',
  HKD: 'HK$',
  DKK: 'DKK ',
  SEK: 'SEK ',
  NOK: 'NOK ',
}

export function currencySymbol(currency?: string | null): string {
  const code = (currency || 'USD').trim().toUpperCase()
  return CURRENCY_SYM[code] ?? `${code} `
}

export function fmtMoneyM(m: number | null | undefined, currency?: string | null): string {
  if (m == null || !Number.isFinite(m)) return '—'
  const sym = currencySymbol(currency)
  const a = Math.abs(m)
  const s = m < 0 ? '-' : ''
  if (a >= 1000) return `${s}${sym}${(a / 1000).toFixed(1)}B`
  return `${s}${sym}${Math.round(a)}M`
}

export function fmtSharePrice(price: number, currency?: string | null, decimals = 2): string {
  const sym = currencySymbol(currency)
  return `${sym}${price.toFixed(decimals)}`
}
