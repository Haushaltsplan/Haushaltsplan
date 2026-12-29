/**
 * Timeline-Berechnung für das 7-Kapitel High-End Format (Single Source of Truth).
 * - Startet exakt bei Frame 0 mit Kapitel 1 (kein Intro, kein künstlicher Hook).
 * - Löst jeden VisualBeat vorwärts-chronologisch über `trigger_word` (bzw. `anchorPhrase`)
 *   EXAKT aus den post-`atempo` ElevenLabs Word-Timestamps auf — niemals über pauschale Prozentwerte,
 *   sobald `wordTimings` vorhanden sind.
 * - Ordnet jedem Beat einen optionalen dezenten UI-SFX-Cue zu (`soft-pop` / `whoosh` / `subtle-tick`).
 * - Berechnet den Frame für die stumme, dezente Bauchbinde bei ca. 06:30 (390 Sek.).
 */
import {
  CHAPTER_GAP_MS,
  HIGHEND_FPS,
  type KapitelId,
  type KapitelPlan,
  type VideoPlan,
  type VisualBeat,
  type VisualType,
} from '../../../lib/youtube/longform-v2/types'
import { findeAboUebergangFrame } from '../../../lib/youtube/longform/longform-storytelling-regeln'
import { bereinigeDisplayText } from '../../../lib/youtube/longform-v2/display-text'
import { formatiereFuerElevenLabs } from '../../../lib/youtube/longform-v2/tts-formatter'
import type { UiSfxKind } from '../../../lib/youtube/longform-v2/ui-sfx'

export type TimedBeat = VisualBeat & {
  /** Lokaler Startframe innerhalb des Kapitels. */
  localFrom: number
  /** Lokaler Endframe innerhalb des Kapitels. */
  localTo: number
  /** Tatsächlich aufgelöstes Trigger-Wort / Anker-Phrase. */
  triggerWordResolved: string
  /** Woher der Trigger-Frame stammt (Single Source of Truth = 'word_timings'). */
  alignmentSource: 'word_timings' | 'text_offset' | 'fallback'
  /** Optionaler einzelner dezenter UI-SFX-Cue (-26..-20 dB). */
  sfxType: UiSfxKind | null
}

export type TimedChapter = {
  id: KapitelId
  nummer: number
  titel: string
  from: number
  durationInFrames: number
  audioPath: string | null
  wordTimings: KapitelPlan['wordTimings']
  beats: TimedBeat[]
}

export type HighEndTimeline = {
  durationInFrames: number
  chapters: TimedChapter[]
  /** Like-&-Subscribe-Animation synchron zum Moat-Übergang (oder Fallback bei ~06:30). */
  silentBanner: { from: number; durationInFrames: number; nextChapterLabel?: string; spokenBridge?: boolean }
  ch06Banner?: { from: number; durationInFrames: number; nextChapterLabel?: string; spokenBridge?: boolean } | null
}

const GAP_FRAMES = Math.round((CHAPTER_GAP_MS / 1000) * HIGHEND_FPS)
const OUTRO_TAIL_FRAMES = 15
const BANNER_TARGET_SEC = 390 // 06:30
const BANNER_DURATION_FRAMES = 150 // 5 Sekunden
const MIN_BEAT_GAP_TIMED = 18 // 0,6 s bei echten Word-Timestamps
const MIN_BEAT_GAP_EST = 45 // 1,5 s in der Draft-Vorschau ohne Audio

const STOPWORDS = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'over', 'your', 'our', 'are', 'was', 'has', 'have', 'not', 'but', 'its'])
const SHOCK_VISUALS = new Set<VisualType>(['metric_spotlight', 'drawdown_pause', 'quote_card', 'thesis_breaker_card'])
const SHOCK_VALUE_RE = /[%$€£]|(?:\d+(?:\.\d+)?\s*(?:x|pp|b|m)\b)/i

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
  minWordIdx: number,
): { frame: number; wordIdx: number } | null {
  const words = bereinigeDisplayText(phrase)
    .split(/\s+/)
    .map(normWord)
    .filter(Boolean)

  if (!words.length || !timings.length) return null
  const first = words[0]!
  const second = words[1]
  const startScan = Math.max(0, Math.min(timings.length - 1, minWordIdx))

  // 1) Exakte Sequenz (vorwärts ab minWordIdx)
  for (let i = startScan; i < timings.length; i++) {
    const w0 = normWord(timings[i]!.text)
    if (!w0 || (!w0.startsWith(first) && !first.startsWith(w0))) continue
    if (second) {
      const w1 = normWord(timings[i + 1]?.text ?? '')
      if (!w1 || (!w1.startsWith(second) && !second.startsWith(w1))) continue
    }
    const f = Math.round((timings[i]!.startMs / 1000) * HIGHEND_FPS)
    return { frame: Math.max(0, Math.min(totalFrames - 12, f)), wordIdx: i }
  }

  // 2) Fallback: stärkstes einzelnes Nicht-Stopword-Token vorwärts ab minWordIdx
  const keyToken = words.find((w) => w.length >= 3 && !STOPWORDS.has(w))
  if (keyToken) {
    for (let i = startScan; i < timings.length; i++) {
      const wi = normWord(timings[i]!.text)
      if (!wi) continue
      if (wi === keyToken || (wi.length >= 4 && (wi.startsWith(keyToken) || keyToken.startsWith(wi)))) {
        const f = Math.round((timings[i]!.startMs / 1000) * HIGHEND_FPS)
        return { frame: Math.max(0, Math.min(totalFrames - 12, f)), wordIdx: i }
      }
    }
  }

  return null
}

function findAnchorFrame(
  ch: KapitelPlan,
  trigger: string,
  totalFrames: number,
  fallbackRatio: number,
  minWordIdx: number,
): { frame: number; wordIdx: number; source: 'word_timings' | 'text_offset' | 'fallback' } {
  const cleanAnchor = bereinigeDisplayText(trigger)

  if (ch.wordTimings.length > 0 && cleanAnchor) {
    const direct = matchPhraseInTimings(ch.wordTimings, cleanAnchor, totalFrames, minWordIdx)
    if (direct) return { frame: direct.frame, wordIdx: direct.wordIdx, source: 'word_timings' }

    // Phonetischer Match (z. B. "EV/EBITDA" -> "E V to E-bit-dah", "GAAP" -> "gap")
    const phoneticAnchor = bereinigeDisplayText(formatiereFuerElevenLabs(cleanAnchor, { preserveAudioTags: false }))
    if (phoneticAnchor && phoneticAnchor !== cleanAnchor) {
      const phoneticHit = matchPhraseInTimings(ch.wordTimings, phoneticAnchor, totalFrames, minWordIdx)
      if (phoneticHit) return { frame: phoneticHit.frame, wordIdx: phoneticHit.wordIdx, source: 'word_timings' }
    }
  }

  // Fallback über Text-Position (z. B. Draft-Vorschau ohne Audio-Timestamps)
  const lowText = bereinigeDisplayText(ch.displayText ?? ch.scriptText).toLowerCase()
  const idx = cleanAnchor.trim() ? lowText.indexOf(cleanAnchor.trim().toLowerCase()) : -1
  if (idx >= 0 && lowText.length > 0) {
    return {
      frame: Math.max(0, Math.min(totalFrames - 12, Math.round((idx / lowText.length) * totalFrames))),
      wordIdx: minWordIdx,
      source: 'text_offset',
    }
  }

  return {
    frame: Math.max(0, Math.min(totalFrames - 12, Math.round(fallbackRatio * totalFrames))),
    wordIdx: minWordIdx,
    source: 'fallback',
  }
}

function waehleUiSfxFuerBeat(beat: VisualBeat, prev: VisualBeat | null, index: number, isFirstChapter: boolean): UiSfxKind | null {
  if (beat.sfx === 'none') return null
  if (beat.sfx === 'soft-pop' || beat.sfx === 'whoosh' || beat.sfx === 'subtle-tick') return beat.sfx
  const vt = beat.visual_type ?? beat.visualType
  const hv = beat.highlight_value ?? beat.highlightBadge ?? ''
  if (index === 0 && isFirstChapter && !SHOCK_VISUALS.has(vt)) return null
  if (SHOCK_VISUALS.has(vt) || SHOCK_VALUE_RE.test(hv)) return 'soft-pop'
  if (prev && vt !== (prev.visual_type ?? prev.visualType)) return 'whoosh'
  if (prev && (beat.focusTarget ?? '') !== (prev.focusTarget ?? '')) return 'subtle-tick'
  return null
}

export function resolveChapterBeats(ch: KapitelPlan, totalFrames: number): TimedBeat[] {
  if (!ch.beats.length) return []
  const hasRealTimings = ch.wordTimings.length > 0
  const minGap = hasRealTimings ? MIN_BEAT_GAP_TIMED : MIN_BEAT_GAP_EST

  let wordCursor = 0
  const raw: { frame: number; source: 'word_timings' | 'text_offset' | 'fallback'; trigger: string }[] = []

  for (let i = 0; i < ch.beats.length; i++) {
    const b = ch.beats[i]!
    const trigger = (b.trigger_word || b.anchorPhrase || '').trim()
    if (i === 0) {
      raw.push({
        frame: 0,
        source: hasRealTimings ? 'word_timings' : 'text_offset',
        trigger,
      })
      continue
    }
    const found = findAnchorFrame(ch, trigger, totalFrames, i / ch.beats.length, wordCursor)
    if (found.source === 'word_timings') {
      wordCursor = Math.min(ch.wordTimings.length - 1, found.wordIdx + 1)
    }
    raw.push({ frame: found.frame, source: found.source, trigger })
  }

  // Streng monoton halten (bei echten Timestamps enger 0,6s-Mindestabstand)
  const starts: number[] = []
  for (let i = 0; i < raw.length; i++) {
    const prev = starts[i - 1] ?? -minGap
    const s = i === 0 ? 0 : Math.max(prev + minGap, raw[i]!.frame)
    starts.push(Math.min(totalFrames - 12, s))
  }

  const isFirstChapter = ch.nummer === 1
  return ch.beats.map((b, i) => ({
    ...b,
    visualType: b.visual_type ?? b.visualType,
    highlightBadge: b.highlight_value ?? b.highlightBadge ?? null,
    sourceLabel: b.source ?? b.sourceLabel ?? null,
    localFrom: starts[i]!,
    localTo: i < starts.length - 1 ? starts[i + 1]! : totalFrames,
    triggerWordResolved: raw[i]!.trigger,
    alignmentSource: raw[i]!.source,
    sfxType: waehleUiSfxFuerBeat(b, i > 0 ? ch.beats[i - 1]! : null, i, isFirstChapter),
  }))
}

export function pruefeMaxStaticGap(
  beats: TimedBeat[],
  maxGapSeconds = 6,
  fps = HIGHEND_FPS,
): { maxGapSeconds: number; violations: { beatId: string; durationSec: number }[] } {
  let maxSec = 0
  const violations: { beatId: string; durationSec: number }[] = []
  for (const b of beats) {
    const sec = Math.max(0, (b.localTo - b.localFrom) / fps)
    if (sec > maxSec) maxSec = sec
    if (sec > maxGapSeconds) {
      violations.push({ beatId: b.id, durationSec: Math.round(sec * 10) / 10 })
    }
  }
  return { maxGapSeconds: Math.round(maxSec * 10) / 10, violations }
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
      wordTimings: ch.wordTimings,
      beats,
    })
    cursor += durFrames + GAP_FRAMES
  }

  const durationInFrames = Math.max(HIGHEND_FPS * 10, cursor + OUTRO_TAIL_FRAMES)
  const moatIdx = plan.chapters.findIndex((c) => c.id === 'ch03_economic_moat')
  const moatTimed = moatIdx >= 0 ? chapters[moatIdx] : undefined
  const moatPlan = moatIdx >= 0 ? plan.chapters[moatIdx] : undefined
  const matchedAbo =
    moatTimed && moatPlan
      ? findeAboUebergangFrame({
          scriptText: moatPlan.scriptText,
          wordTimings: moatPlan.wordTimings,
          chapterFrom: moatTimed.from,
          chapterDurationInFrames: moatTimed.durationInFrames,
          fps: HIGHEND_FPS,
          minFrames: BANNER_DURATION_FRAMES,
          maxFrames: 190,
        })
      : null

  const targetBannerFrame = BANNER_TARGET_SEC * HIGHEND_FPS
  const bannerFrom =
    durationInFrames > targetBannerFrame + BANNER_DURATION_FRAMES + 90
      ? targetBannerFrame
      : Math.max(HIGHEND_FPS * 10, Math.round(durationInFrames * 0.43))

  const valTimed = chapters.find((c) => c.id === 'ch06_valuation_corridor')
  const baseBannerFrom = matchedAbo ? matchedAbo.from : bannerFrom
  const baseBannerDur = matchedAbo ? matchedAbo.durationInFrames : BANNER_DURATION_FRAMES
  let ch06Banner: HighEndTimeline['ch06Banner'] = null
  if (valTimed && moatTimed && valTimed.durationInFrames >= HIGHEND_FPS * 12) {
    const startCandidate = valTimed.from + HIGHEND_FPS * 3
    const overlaps =
      startCandidate < baseBannerFrom + baseBannerDur + HIGHEND_FPS * 10 &&
      startCandidate + BANNER_DURATION_FRAMES > baseBannerFrom - HIGHEND_FPS * 10
    if (!overlaps && startCandidate + BANNER_DURATION_FRAMES <= durationInFrames) {
      ch06Banner = {
        from: startCandidate,
        durationInFrames: BANNER_DURATION_FRAMES,
        nextChapterLabel: 'VALUATION & BUY ZONE · SUBSCRIBE',
        spokenBridge: false,
      }
    }
  }

  return {
    durationInFrames,
    chapters,
    silentBanner: matchedAbo
      ? {
          from: matchedAbo.from,
          durationInFrames: matchedAbo.durationInFrames,
          nextChapterLabel: 'UP NEXT · 04 THE CASH MACHINE',
          spokenBridge: true,
        }
      : { from: bannerFrom, durationInFrames: BANNER_DURATION_FRAMES },
    ch06Banner,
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
