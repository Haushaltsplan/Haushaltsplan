/**
 * Deterministische Speech-to-Visual Sync-Engine für das „Top 5 Buy Zone“-Format.
 * Browser- & Remotion-sicher (kein `server-only`, kein `node:*`).
 *
 * Mappt gesprochene Word-Timings & Skript-Cues exakt auf feingranulare Sub-Acts
 * (~6–12 Sek. visuelle Taktung, keine langen Standbilder!):
 * - Hook: Drawdown-Range-Meter -> Per-Stock Spoken Spotlights -> #1 Mystery Vault
 * - Stock Scene: Drawdown Hero -> Bear Case (1-by-1) -> Moat Lens -> SEC Segments / KPIs / Arg Spotlight
 *   -> Crimson Risk Interlude -> Valuation Reset -> Buy Zone Verdict -> Summary -> Next Bridge
 * - Comparison Matrix: Labeled Group/Crown Highlights -> Live Disclosure -> Watchlist CTA
 */
import {
  TOP5_FPS,
  type Top5Rank,
  type Top5StockData,
  type Top5WordTiming,
} from '@/lib/youtube/top5/top5-types'
import type { TimedTop5Beat } from '@/remotion/top5/top5-timeline'

export function normToken(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const STOP_WORDS = new Set([
  'and',
  'the',
  'for',
  'with',
  'from',
  'other',
  'others',
  'total',
  'revenue',
  'revenues',
  'segment',
  'segments',
  'operations',
  'services',
  'service',
  'inc',
  'corp',
  'corporation',
  'ltd',
  'plc',
  'group',
  'holdings',
  'company',
  'technologies',
  'technology',
  'solutions',
  'products',
  'systems',
  'ancillary',
  'primarily',
  'management',
])

export function companyMatchPatterns(stock: Pick<Top5StockData, 'ticker' | 'companyName'>): RegExp[] {
  const pats: RegExp[] = []
  const t = stock.ticker.trim().toLowerCase()
  const baseTicker = t.split(/[.-]/)[0] ?? t
  if (baseTicker.length >= 2) {
    pats.push(new RegExp(`\\b${escapeRegex(baseTicker)}\\b`, 'i'))
  }
  const cleanName = stock.companyName.trim().toLowerCase()
  const firstWord = cleanName.split(/[\s,.-]+/).find((w) => w.length >= 3 && !STOP_WORDS.has(w))
  if (firstWord) {
    pats.push(new RegExp(`\\b${escapeRegex(firstWord)}\\b`, 'i'))
  }
  if (baseTicker === 'googl' || baseTicker === 'goog' || cleanName.includes('alphabet')) {
    pats.push(/\b(?:alphabet|google)\b/i)
  }
  if (baseTicker === 'tpl' || cleanName.includes('texas pacific')) {
    pats.push(/\btexas\s+pacific\b/i)
  }
  if (baseTicker === 'spgi' || cleanName.includes('s&p')) {
    pats.push(/\bs\s*p\s*global\b/i)
  }
  return pats
}

function snapCueToSentenceStart(
  wordTimings: Top5WordTiming[],
  wordIdx: number,
  tempo: number,
  minFrame: number,
  maxLookbackWords = 14,
  maxLookbackMs = 5500,
): number {
  const safeTempo = tempo > 0 ? tempo : 1
  const matchedMs = wordTimings[wordIdx]!.startMs
  const matchedFrame = Math.round((matchedMs / safeTempo / 1000) * TOP5_FPS)
  const floorIdx = Math.max(0, wordIdx - maxLookbackWords)
  for (let i = wordIdx; i > floorIdx; i--) {
    const prevRaw = wordTimings[i - 1]?.text.trim() ?? ''
    if (/[.!?]$/.test(prevRaw)) {
      const sentenceMs = wordTimings[i]!.startMs
      if (matchedMs - sentenceMs <= maxLookbackMs) {
        const sf = Math.round((sentenceMs / safeTempo / 1000) * TOP5_FPS)
        if (sf >= minFrame) return sf
      }
      break
    }
  }
  return Math.max(minFrame, matchedFrame)
}

/**
 * Sucht in `wordTimings` (1-, 2- und 3-Wort-Fenster) nach dem ersten Treffer
 * eines Regex-Patterns im angegebenen Frame-Korridor. Fällt bei fehlenden Timings
 * proportional auf `scriptText` zurück.
 */
export function findCueFrame(opts: {
  scriptText: string
  wordTimings: Top5WordTiming[]
  patterns: RegExp[]
  totalFrames: number
  tempo: number
  minFrame?: number
  maxFrame?: number
  snapToSentence?: boolean
  leadFrames?: number
  maxLookbackWords?: number
  maxLookbackMs?: number
}): number | null {
  const minF = Math.max(0, opts.minFrame ?? 0)
  const maxF = Math.min(Math.max(1, opts.totalFrames - 1), opts.maxFrame ?? opts.totalFrames - 1)
  const lead = opts.leadFrames ?? 3
  if (!opts.patterns.length || minF > maxF) return null

  const words = opts.wordTimings ?? []
  if (words.length > 0) {
    const safeTempo = opts.tempo > 0 ? opts.tempo : 1
    for (let i = 0; i < words.length; i++) {
      const f = Math.round((words[i]!.startMs / safeTempo / 1000) * TOP5_FPS)
      if (f < minF) continue
      if (f > maxF) break

      const raw1 = words[i]!.text
      const w1 = normToken(raw1)
      const end1 = /[.!?]$/.test(raw1.trim())
      const has2 = !end1 && i + 1 < words.length
      const raw2 = has2 ? `${raw1} ${words[i + 1]!.text}` : ''
      const w2 = has2 ? `${w1} ${normToken(words[i + 1]!.text)}` : ''
      const end2 = has2 && /[.!?]$/.test(words[i + 1]!.text.trim())
      const has3 = has2 && !end2 && i + 2 < words.length
      const raw3 = has3 ? `${raw2} ${words[i + 2]!.text}` : ''
      const w3 = has3 ? `${w2} ${normToken(words[i + 2]!.text)}` : ''

      for (const pat of opts.patterns) {
        if (
          pat.test(w1) ||
          pat.test(raw1) ||
          (has2 && (pat.test(w2) || pat.test(raw2))) ||
          (has3 && (pat.test(w3) || pat.test(raw3)))
        ) {
          const base = opts.snapToSentence
            ? snapCueToSentenceStart(
                words,
                i,
                safeTempo,
                minF,
                opts.maxLookbackWords ?? 14,
                opts.maxLookbackMs ?? 5500,
              )
            : f
          return Math.max(minF, base - lead)
        }
      }
    }
  }

  const text = opts.scriptText || ''
  if (text.length > 0) {
    let bestIdx = -1
    for (const pat of opts.patterns) {
      const m = pat.exec(text)
      if (m && m.index >= 0) {
        const f = Math.round((m.index / text.length) * opts.totalFrames)
        if (f >= minF && f <= maxF && (bestIdx < 0 || f < bestIdx)) {
          bestIdx = f
        }
      }
    }
    if (bestIdx >= 0) return Math.max(minF, bestIdx - lead)
  }

  return null
}

function matchDriverSwitchFrames(opts: {
  drivers: string[]
  scriptText: string
  wordTimings: Top5WordTiming[]
  totalFrames: number
  tempo: number
  spanStart: number
  spanEnd: number
}): number[] {
  const count = opts.drivers.length
  if (count === 0) return []
  const span = Math.max(24, opts.spanEnd - opts.spanStart)
  const fallbackStep = Math.max(18, Math.round(span / count))
  const out: number[] = []
  let floor = opts.spanStart

  for (let i = 0; i < count; i++) {
    if (i === 0) {
      out.push(opts.spanStart)
      floor = opts.spanStart + 18
      continue
    }
    const keywords = opts.drivers[i]!
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 5 && !STOP_WORDS.has(w))
      .slice(0, 4)
    const maxF = Math.max(floor, opts.spanEnd - 18 * (count - i))
    const found =
      keywords.length > 0
        ? findCueFrame({
            scriptText: opts.scriptText,
            wordTimings: opts.wordTimings,
            patterns: keywords.map((w) => new RegExp(`\\b${escapeRegex(w)}`, 'i')),
            totalFrames: opts.totalFrames,
            tempo: opts.tempo,
            minFrame: floor,
            maxFrame: maxF,
            leadFrames: 3,
          })
        : null
    const chosen = found ?? Math.max(floor, opts.spanStart + i * fallbackStep)
    out.push(Math.min(maxF, chosen))
    floor = out[out.length - 1]! + 18
  }
  return out
}

/**
 * Zerlegt einen kurzen Bear-Case- oder Risiko-Absatz deterministisch in 2–3 prägnante,
 * scannbare Bullet-Zeilen ohne Textwand.
 */
export function condenseBulletsFromText(
  text: string,
  maxBullets = 3,
  maxChars = 76,
): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (!cleaned) return []

  const clampLine = (s: string) => {
    const t = s.replace(/^[,;:\s-]+|[,;:\s-]+$/g, '').trim()
    if (!t) return ''
    const capped = t.charAt(0).toUpperCase() + t.slice(1)
    if (capped.length <= maxChars) return capped
    const slice = capped.slice(0, maxChars - 1)
    const lastSpace = slice.lastIndexOf(' ')
    return `${(lastSpace > maxChars * 0.6 ? slice.slice(0, lastSpace) : slice).trim()}…`
  }

  const parts = cleaned
    .split(/(?<=[.!?])\s+|;\s+|,\s+(?=(?:and|while|plus|alongside|amid|over|whether|because|or)\b)/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12)

  let bullets = parts.map(clampLine).filter(Boolean)
  if (bullets.length < 2 && cleaned.includes(',')) {
    bullets = cleaned
      .split(/,\s+/)
      .map(clampLine)
      .filter((s) => s.length >= 14)
  }
  if (bullets.length === 0) {
    bullets = [clampLine(cleaned)].filter(Boolean)
  }
  return bullets.slice(0, maxBullets)
}

export type Top5HookSync = {
  rangeEndFrame: number
  cardSpotlights: Array<{ rank: Top5Rank; from: number; to: number }>
  mysteryFrom: number
}

/**
 * Synchronisiert die 5 Hook-Karten (#5..#2 + Mystery #1) exakt auf das gesprochene Intro.
 */
export function computeTop5HookSync(opts: {
  scriptText: string
  wordTimings: Top5WordTiming[]
  stocks: Top5StockData[]
  durationInFrames: number
  tempo: number
}): Top5HookSync {
  const total = Math.max(TOP5_FPS * 3, opts.durationInFrames)
  const openStocks = [...opts.stocks].filter((s) => s.rank !== 1).sort((a, b) => b.rank - a.rank)

  const hits: Array<{ rank: Top5Rank; frame: number }> = []
  for (const s of openStocks) {
    const f = findCueFrame({
      scriptText: opts.scriptText,
      wordTimings: opts.wordTimings,
      patterns: companyMatchPatterns(s),
      totalFrames: total,
      tempo: opts.tempo,
      minFrame: Math.round(total * 0.12),
      maxFrame: Math.round(total * 0.92),
    })
    if (f != null) hits.push({ rank: s.rank, frame: f })
  }

  const mysteryCue = findCueFrame({
    scriptText: opts.scriptText,
    wordTimings: opts.wordTimings,
    patterns: [
      /\bone\s+(?:extraordinary|mystery|hidden|final|remaining|top)\b/i,
      /\broyalty\s+powerhouse\b/i,
      /\bpowerhouse\b/i,
      /\bholding\s+our\s+top\b/i,
      /\btop[- ]ranked\b/i,
      /\bnumber[- ]?one\b/i,
      /\btop\s+spot\b/i,
      /\bnearly\s+in\s+half\b/i,
      /\brevealing\b/i,
      /\bmystery\b/i,
      /\b#1\b/i,
    ],
    totalFrames: total,
    tempo: opts.tempo,
    minFrame: Math.round(total * 0.45),
    maxFrame: Math.round(total * 0.96),
    leadFrames: 3,
  })

  if (hits.length === 0) {
    const start = Math.round(total * 0.24)
    const end = Math.round(total * 0.78)
    const step = Math.max(20, Math.round((end - start) / Math.max(1, openStocks.length)))
    const cardSpotlights = openStocks.map((s, i) => ({
      rank: s.rank,
      from: start + i * step,
      to: start + (i + 1) * step,
    }))
    return {
      rangeEndFrame: start,
      cardSpotlights,
      mysteryFrom: mysteryCue ?? Math.round(total * 0.78),
    }
  }

  hits.sort((a, b) => a.frame - b.frame)
  const mysteryFrom = mysteryCue ?? Math.min(total - 24, (hits[hits.length - 1]?.frame ?? Math.round(total * 0.7)) + 48)
  const cardSpotlights = hits.map((h, i) => {
    const nextStart = i < hits.length - 1 ? hits[i + 1]!.frame : mysteryFrom
    const to = Math.max(h.frame + 18, Math.min(total, nextStart))
    return { rank: h.rank, from: h.frame, to }
  })
  const firstSpot = cardSpotlights[0]?.from ?? Math.round(total * 0.28)
  const rangeEndFrame = Math.max(Math.round(total * 0.14), firstSpot - 3)

  return { rangeEndFrame, cardSpotlights, mysteryFrom }
}

export type Top5SegmentSpotlightWindow = {
  startFrame: number
  endFrame: number
  items: Array<{ index: number; from: number; to: number }>
}

export type Top5OpKpiWindow = {
  startFrame: number
  endFrame: number
}

export type Top5StockSubAct =
  | 'drawdown_hero'
  | 'bear_case'
  | 'moat_lens'
  | 'segments'
  | 'op_kpis'
  | 'moat_arguments'
  | 'risk_interlude'
  | 'valuation_reset'
  | 'buy_zone_verdict'
  | 'summary_verdict'
  | 'next_bridge'

export type Top5StockSceneSync = {
  drawdownFrom: number
  drawdownTo: number
  bearCaseFocusFrame: number
  bearDriverSwitchFrames: number[]
  bearDrivers: string[]
  moatFrom: number
  moatTo: number
  moatUnlockFrame: number
  lensHeroEndFrame: number
  riskCueFrame: number
  riskDrivers: string[]
  segmentSpotlight: Top5SegmentSpotlightWindow | null
  opKpiSpotlight: Top5OpKpiWindow | null
  argSwitchFrames: number[]
  valuationFrom: number
  valuationTo: number
  fwdPeCueFrame: number
  medianCueFrame: number
  buyZoneStageFrame: number
  buyZoneUnlockFrame: number
  verdictFrom: number
  verdictTo: number
  bridgeCueFrame: number
}

/**
 * Berechnet alle phasen- und sprachsynchronen Sub-Acts für ein Aktienkapitel (#5..#1).
 * Garantiert Anti-Spoiler & hohe visuelle Taktung:
 * - `moatUnlockFrame` liegt STRIKT innerhalb von Beat 2 (`moat_deep_dive`).
 * - `buyZoneUnlockFrame` liegt STRIKT innerhalb von Beat 3 (`valuation_buy_zone`).
 */
export function computeTop5StockSceneSync(opts: {
  scriptText: string
  wordTimings: Top5WordTiming[]
  stock: Top5StockData
  beats: TimedTop5Beat[]
  durationInFrames: number
  tempo: number
}): Top5StockSceneSync {
  const total = Math.max(TOP5_FPS * 3, opts.durationInFrames)
  const b1 = opts.beats.find((b) => b.visualType === 'drawdown_bear_case')
  const b2 = opts.beats.find((b) => b.visualType === 'moat_deep_dive')
  const b3 = opts.beats.find((b) => b.visualType === 'valuation_buy_zone')
  const b4 = opts.beats.find((b) => b.visualType === 'verdict_bridge')

  const drawdownFrom = b1?.localFrom ?? 0
  const drawdownTo = b1?.localTo ?? Math.round(total * 0.22)
  const moatFrom = b2?.localFrom ?? drawdownTo
  const moatTo = b2?.localTo ?? Math.round(total * 0.68)
  const valuationFrom = b3?.localFrom ?? moatTo
  const valuationTo = b3?.localTo ?? Math.round(total * 0.9)
  const verdictFrom = b4?.localFrom ?? valuationTo
  const verdictTo = b4?.localTo ?? total

  const b1Dur = Math.max(30, drawdownTo - drawdownFrom)
  const bearCue = findCueFrame({
    scriptText: opts.scriptText,
    wordTimings: opts.wordTimings,
    patterns: [
      /\bbears?\s+(?:worry|argue|fear|point|question)\b/i,
      /\b(?:caution|cautious|worry|worries|worrying|scrutiny|skepticism|concerns?|anxiety|sensitivity|headwinds?|pressures?|restrictions?|stems?\s+from|centers?\s+on|reflects?\s+investor|participants?\s+weigh|investors?\s+have\s+grown)\b/i,
      /\bhesitation\b/i,
      /\btriggered\b/i,
      /\bdebate\b/i,
    ],
    totalFrames: total,
    tempo: opts.tempo,
    minFrame: drawdownFrom + Math.round(b1Dur * 0.22),
    maxFrame: drawdownFrom + Math.round(b1Dur * 0.8),
    snapToSentence: true,
    leadFrames: 3,
    maxLookbackWords: 12,
    maxLookbackMs: 4500,
  })
  const bearCaseFocusFrame = bearCue ?? drawdownFrom + Math.round(b1Dur * 0.42)
  const bearDrivers = condenseBulletsFromText(opts.stock.bearCaseSummary, 3, 82)
  const bearDriverSwitchFrames = matchDriverSwitchFrames({
    drivers: bearDrivers,
    scriptText: opts.scriptText,
    wordTimings: opts.wordTimings,
    totalFrames: total,
    tempo: opts.tempo,
    spanStart: bearCaseFocusFrame,
    spanEnd: drawdownTo,
  })

  const b2Dur = Math.max(60, moatTo - moatFrom)
  const moatCue = findCueFrame({
    scriptText: opts.scriptText,
    wordTimings: opts.wordTimings,
    patterns: [
      /\bmoat\b/i,
      /\bwide\b/i,
      /\bnarrow\b/i,
      /\bmonopoly\b/i,
      /\bout\s+of\s+10\b/i,
      /\bscore\b/i,
    ],
    totalFrames: total,
    tempo: opts.tempo,
    minFrame: moatFrom,
    maxFrame: moatFrom + Math.round(b2Dur * 0.25),
    leadFrames: 3,
  })
  const moatUnlockFrame = Math.max(
    moatFrom,
    Math.min(moatFrom + Math.round(b2Dur * 0.25), moatCue ?? moatFrom + 12),
  )

  const riskCue = findCueFrame({
    scriptText: opts.scriptText,
    wordTimings: opts.wordTimings,
    patterns: [
      /\b(?:key|honest|primary|central|main|core|geopolitical|regulatory|competitive|cyclical|downside|fundamental)\s+(?:fundamental\s+|business\s+|structural\s+|long[- ]term\s+)?risks?\b/i,
      /\brisk\s+to\s+monitor\b/i,
      /\bmonitor\s+(?:the\s+)?(?:key\s+)?risks?\b/i,
      /\bremain\s+mindful\b/i,
      /\binvestors?\s+(?:must|should)\s+(?:remain|monitor)\b/i,
      /\bcommodity\s+(?:exposure|volatility)\b/i,
      /\bexport\s+(?:curbs?|controls?|restrictions?)\b/i,
      /\bmultiple\s+compression\b/i,
      /\btransition\s+risks?\b/i,
    ],
    totalFrames: total,
    tempo: opts.tempo,
    minFrame: moatFrom + Math.round(b2Dur * 0.5),
    maxFrame: Math.max(moatFrom + Math.round(b2Dur * 0.55), moatTo - 20),
    snapToSentence: true,
    leadFrames: 3,
    maxLookbackWords: 16,
    maxLookbackMs: 6500,
  })
  const riskCueFrame = riskCue ?? moatFrom + Math.round(b2Dur * 0.78)
  const riskDrivers = condenseBulletsFromText(opts.stock.keyRisk, 2, 92)

  // SEC-Segment-Donut-Window erkennen (nur wenn >= 2 verifizierte Segmente vorhanden)
  const secSegments = opts.stock.verifiedSecKpis?.segments ?? []
  let segmentSpotlight: Top5SegmentSpotlightWindow | null = null
  if (secSegments.length >= 2) {
    const segHits: Array<{ index: number; frame: number }> = []
    secSegments.slice(0, 5).forEach((seg, index) => {
      const segWords = seg.name
        .toLowerCase()
        .split(/[\s/&(),.-]+/)
        .filter((w) => w.length >= 4 && !STOP_WORDS.has(w))
      if (!segWords.length) return
      const pats = segWords.slice(0, 3).map((w) => new RegExp(`\\b${escapeRegex(w)}`, 'i'))
      const found = findCueFrame({
        scriptText: opts.scriptText,
        wordTimings: opts.wordTimings,
        patterns: pats,
        totalFrames: total,
        tempo: opts.tempo,
        minFrame: moatFrom + 20,
        maxFrame: Math.max(moatFrom + 40, riskCueFrame - 12),
      })
      if (found != null) segHits.push({ index, frame: found })
    })

    if (segHits.length >= 1) {
      segHits.sort((a, b) => a.frame - b.frame)
      const startFrame = Math.max(moatFrom + 24, segHits[0]!.frame - 4)
      const endFrame = Math.max(startFrame + 60, riskCueFrame - 6)
      const items = segHits.map((h, i) => ({
        index: h.index,
        from: Math.max(startFrame, h.frame - 3),
        to: i < segHits.length - 1 ? Math.max(h.frame + 18, segHits[i + 1]!.frame - 3) : endFrame,
      }))
      segmentSpotlight = { startFrame, endFrame, items }
    } else if (opts.wordTimings.length === 0) {
      const startFrame = moatFrom + Math.round(b2Dur * 0.25)
      const endFrame = Math.max(startFrame + 60, riskCueFrame - 8)
      const step = Math.max(20, Math.round((endFrame - startFrame) / Math.min(3, secSegments.length)))
      segmentSpotlight = {
        startFrame,
        endFrame,
        items: secSegments.slice(0, 3).map((_, idx) => ({
          index: idx,
          from: startFrame + idx * step,
          to: idx === Math.min(3, secSegments.length) - 1 ? endFrame : startFrame + (idx + 1) * step,
        })),
      }
    }
  }

  // Operational SEC KPI Proof Grid (gibt nach Segment-Donut einen klaren Szenenwechsel!)
  const opKpis = opts.stock.verifiedSecKpis?.operationalKpis ?? []
  let opKpiSpotlight: Top5OpKpiWindow | null = null
  if (opKpis.length >= 1) {
    const kpiSearchFloor = segmentSpotlight
      ? Math.min(riskCueFrame - 30, segmentSpotlight.startFrame + 60)
      : Math.min(riskCueFrame - 30, moatUnlockFrame + 45)
    const kpiNameWords = opKpis
      .slice(0, 3)
      .flatMap((k) =>
        k.name
          .toLowerCase()
          .split(/[\s/&(),.-]+/)
          .filter((w) => w.length >= 5 && !STOP_WORDS.has(w)),
      )
      .slice(0, 5)
    const kpiPatterns: RegExp[] = [
      /\bbarrels?\b/i,
      /\bcubic\s+feet\b/i,
      /\btraffic\s+acquisition\b/i,
      /\borganic\b/i,
      /\bfree\s+cash\s+flow\b/i,
      /\bnon[- ]?ga?ap\b/i,
      /\bsg&a\b/i,
      /\bvolumes?\b/i,
      /\broyalty\s+production\b/i,
      /\bresearch\s+and\s+development\b/i,
      /\bdisciplined\s+cost\b/i,
      ...kpiNameWords.map((w) => new RegExp(`\\b${escapeRegex(w)}`, 'i')),
    ]
    const kpiCue =
      kpiSearchFloor < riskCueFrame - 24
        ? findCueFrame({
            scriptText: opts.scriptText,
            wordTimings: opts.wordTimings,
            patterns: kpiPatterns,
            totalFrames: total,
            tempo: opts.tempo,
            minFrame: kpiSearchFloor,
            maxFrame: Math.max(kpiSearchFloor + 12, riskCueFrame - 24),
          })
        : null
    if (kpiCue != null) {
      const startFrame = Math.max(kpiSearchFloor, kpiCue - 6)
      const endFrame = Math.max(startFrame + 45, riskCueFrame - 4)
      if (endFrame > startFrame + 30) {
        opKpiSpotlight = { startFrame, endFrame }
        if (segmentSpotlight && segmentSpotlight.endFrame > startFrame) {
          segmentSpotlight = {
            ...segmentSpotlight,
            endFrame: Math.max(segmentSpotlight.startFrame + 36, startFrame),
            items: segmentSpotlight.items
              .filter((it) => it.from < startFrame)
              .map((it, idx, arr) => ({
                ...it,
                to: idx === arr.length - 1 ? Math.max(it.from + 18, startFrame) : Math.min(it.to, startFrame),
              })),
          }
        }
      }
    }
  }

  // Act 2A: Moat-Lens Hero-Fenster vor Segmenten bzw. Argument-Spotlight
  const lensHeroEndFrame = segmentSpotlight
    ? Math.max(moatFrom + 24, segmentSpotlight.startFrame)
    : opKpiSpotlight
      ? Math.max(moatFrom + 24, opKpiSpotlight.startFrame)
      : Math.min(riskCueFrame - 45, moatFrom + Math.round(b2Dur * 0.26))

  // Keyword-synchronisierte 1-Argument-at-a-Time Spotlights über [lensHeroEndFrame .. riskCueFrame]
  const argDrivers = opts.stock.moatArguments.slice(0, 3)
  const argSwitchFrames =
    argDrivers.length > 0
      ? matchDriverSwitchFrames({
          drivers: argDrivers,
          scriptText: opts.scriptText,
          wordTimings: opts.wordTimings,
          totalFrames: total,
          tempo: opts.tempo,
          spanStart: lensHeroEndFrame,
          spanEnd: Math.max(lensHeroEndFrame + 36, riskCueFrame),
        })
      : [lensHeroEndFrame]

  const b3Dur = Math.max(30, valuationTo - valuationFrom)
  const fwdPeCue = findCueFrame({
    scriptText: opts.scriptText,
    wordTimings: opts.wordTimings,
    patterns: [
      /\bforward\s+p\s*e\b/i,
      /\bforward\s+earnings\b/i,
      /\bforward\s+multiple\b/i,
      /\bev\s+to\s+ebitda\b/i,
      /\btrades?\s+at\b/i,
      /\bprices?\s+\w+\s+at\b/i,
      /\btimes\s+forward\b/i,
    ],
    totalFrames: total,
    tempo: opts.tempo,
    minFrame: valuationFrom,
    maxFrame: valuationFrom + Math.round(b3Dur * 0.55),
    leadFrames: 3,
  })
  const fwdPeCueFrame = fwdPeCue ?? valuationFrom + Math.round(b3Dur * 0.14)

  const medianCue = findCueFrame({
    scriptText: opts.scriptText,
    wordTimings: opts.wordTimings,
    patterns: [
      /\bten\s*[- ]?year\s+median\b/i,
      /\b10\s*y\s+median\b/i,
      /\bmedian\s+multiple\b/i,
      /\bhistorical\s+median\b/i,
      /\bdiscount\b/i,
    ],
    totalFrames: total,
    tempo: opts.tempo,
    minFrame: Math.min(valuationTo - 18, Math.max(valuationFrom + 8, fwdPeCueFrame)),
    maxFrame: valuationFrom + Math.round(b3Dur * 0.72),
    leadFrames: 3,
  })
  const medianCueFrame = medianCue ?? Math.min(valuationTo - 18, fwdPeCueFrame + Math.round(b3Dur * 0.2))

  const buyZoneStageCue = findCueFrame({
    scriptText: opts.scriptText,
    wordTimings: opts.wordTimings,
    patterns: [
      /\bfree\s+cash\s+flow\s+yield\b/i,
      /\bfcf\s+yield\b/i,
      /\bimplied\s+five[- ]?year\b/i,
      /\bimplied\s+5y\b/i,
      /\bpairing\s+a\b/i,
      /\bcoupled\s+with\b/i,
      /\bbacked\s+by\b/i,
      /\boffering\s+a\b/i,
      /\bwith\s+a\s+\d/i,
      /\bfair\s+value\b/i,
      /\bbuy\s+zone\b/i,
      /\bdeep\s+value\b/i,
      /\bwatchlist\b/i,
    ],
    totalFrames: total,
    tempo: opts.tempo,
    minFrame: valuationFrom + Math.round(b3Dur * 0.22),
    maxFrame: valuationTo - 18,
    snapToSentence: true,
    leadFrames: 3,
    maxLookbackWords: 5,
    maxLookbackMs: 2200,
  })
  const buyZoneStageFrame = Math.max(
    valuationFrom + Math.round(b3Dur * 0.22),
    Math.min(valuationTo - 18, buyZoneStageCue ?? valuationFrom + Math.round(b3Dur * 0.48)),
  )

  const buyZoneStampCue = findCueFrame({
    scriptText: opts.scriptText,
    wordTimings: opts.wordTimings,
    patterns: [
      /\bdeep\s+value\b/i,
      /\bbuy\s+zone\b/i,
      /\bfair\s+value\b/i,
      /\bwatchlist\b/i,
      /\bentry\s+framework\b/i,
      /\bsquarely\s+in\b/i,
      /\bsits?\s+firmly\b/i,
      /\bsits?\s+inside\b/i,
      /\bqualifies?\s+cleanly\b/i,
      /\bearns?\s+a\s+deep\b/i,
    ],
    totalFrames: total,
    tempo: opts.tempo,
    minFrame: buyZoneStageFrame,
    maxFrame: Math.max(buyZoneStageFrame, valuationTo - 10),
    leadFrames: 3,
  })
  const buyZoneUnlockFrame = Math.max(
    buyZoneStageFrame,
    Math.min(valuationTo - 10, buyZoneStampCue ?? Math.min(valuationTo - 10, buyZoneStageFrame + Math.round(b3Dur * 0.2))),
  )

  const b4Dur = Math.max(30, verdictTo - verdictFrom)
  const bridgeCue = findCueFrame({
    scriptText: opts.scriptText,
    wordTimings: opts.wordTimings,
    patterns: [
      /\bwhereas\b/i,
      /\brunner[- ]?up\b/i,
      /\btop[- ]?ranked\b/i,
      /\bside\s+by\s+side\b/i,
      /\bcomparison\s+matrix\b/i,
      /\bplace\s+all\s+five\b/i,
      /\bawaits\b/i,
      /\bselection\b/i,
      /\btakes?\s+us\b/i,
      /\bturns?\s+to\b/i,
      /\bsetting\s+the\s+stage\b/i,
      /\bleading\s+us\b/i,
      /\blet\s+us\s+compare\b/i,
      /\bcompare\s+all\b/i,
      /\bfourth\b/i,
      /\bthird\b/i,
      /\bsecond\b/i,
      /\btop\s+spot\b/i,
      /\bnext\b/i,
      /\bwhile\b/i,
    ],
    totalFrames: total,
    tempo: opts.tempo,
    minFrame: verdictFrom + Math.round(b4Dur * 0.22),
    maxFrame: verdictFrom + Math.round(b4Dur * 0.78),
    leadFrames: 3,
  })
  const bridgeCueFrame = Math.max(
    verdictFrom + Math.round(b4Dur * 0.22),
    Math.min(verdictFrom + Math.round(b4Dur * 0.78), bridgeCue ?? verdictFrom + Math.round(b4Dur * 0.48)),
  )

  return {
    drawdownFrom,
    drawdownTo,
    bearCaseFocusFrame,
    bearDriverSwitchFrames,
    bearDrivers,
    moatFrom,
    moatTo,
    moatUnlockFrame,
    lensHeroEndFrame,
    riskCueFrame,
    riskDrivers,
    segmentSpotlight,
    opKpiSpotlight,
    argSwitchFrames,
    valuationFrom,
    valuationTo,
    fwdPeCueFrame,
    medianCueFrame,
    buyZoneStageFrame,
    buyZoneUnlockFrame,
    verdictFrom,
    verdictTo,
    bridgeCueFrame,
  }
}

/**
 * Liefert den aktiven feingranularen Sub-Act einer Aktien-Szene für dynamische
 * Stage-Wechsel, Ambiente-Farben und die Live-Fortschrittsleiste.
 */
export function activeStockSubActAt(
  frame: number,
  sync: Top5StockSceneSync,
): Top5StockSubAct {
  if (frame < sync.drawdownTo) {
    return frame < sync.bearCaseFocusFrame ? 'drawdown_hero' : 'bear_case'
  }
  if (frame < sync.moatTo) {
    if (frame >= sync.riskCueFrame) return 'risk_interlude'
    if (frame < sync.lensHeroEndFrame) return 'moat_lens'
    if (
      sync.opKpiSpotlight &&
      frame >= sync.opKpiSpotlight.startFrame &&
      frame < sync.opKpiSpotlight.endFrame
    ) {
      return 'op_kpis'
    }
    if (
      sync.segmentSpotlight &&
      frame >= sync.segmentSpotlight.startFrame &&
      frame < sync.segmentSpotlight.endFrame
    ) {
      return 'segments'
    }
    return 'moat_arguments'
  }
  if (frame < sync.valuationTo) {
    return frame < sync.buyZoneStageFrame ? 'valuation_reset' : 'buy_zone_verdict'
  }
  return frame < sync.bridgeCueFrame ? 'summary_verdict' : 'next_bridge'
}

export type Top5ComparisonHighlightWindow = {
  from: number
  to: number
  ranks: Top5Rank[]
  label: string
  isCrown?: boolean
}

export type Top5ComparisonSync = {
  rowHighlights: Top5ComparisonHighlightWindow[]
  topPickFrame: number
  disclosureFrame: number
  ctaFrame: number
}

function deriveComparisonLabel(
  matchedStocks: Top5StockData[],
  isCrown: boolean,
): string {
  if (isCrown && matchedStocks[0]) {
    return `#1 TOP CONVICTION · ${matchedStocks[0].ticker}`
  }
  if (matchedStocks.length >= 2) {
    if (matchedStocks.every((s) => s.moatVerdict === 'Narrow')) {
      return 'NARROW MOAT COMPOUNDERS'
    }
    if (matchedStocks.every((s) => s.moatVerdict === 'Wide')) {
      return 'WIDE MOAT LEADERS'
    }
  }
  return `SPOTLIGHT · ${matchedStocks.map((s) => s.ticker).join(' · ')}`
}

/**
 * Synchronisiert die Abschluss-Vergleichsmatrix (`ch07_comparison`) auf Gruppen-Nennungen,
 * #1-Krone, Portfolio-Offenlegung und Watchlist-CTA.
 */
export function computeTop5ComparisonSync(opts: {
  scriptText: string
  wordTimings: Top5WordTiming[]
  stocks: Top5StockData[]
  durationInFrames: number
  tempo: number
}): Top5ComparisonSync {
  const total = Math.max(TOP5_FPS * 3, opts.durationInFrames)
  const safeTempo = opts.tempo > 0 ? opts.tempo : 1

  const disclosureFrame =
    findCueFrame({
      scriptText: opts.scriptText,
      wordTimings: opts.wordTimings,
      patterns: [
        /\bportfolio\s+disclosure\b/i,
        /\bdisclosure\b/i,
        /\btransparency\b/i,
        /\bwe\s+hold\b/i,
        /\blong\s+positions?\b/i,
        /\bcurrently\s+hold\b/i,
        /\bown\s+shares\b/i,
        /\bpositions?\s+in\b/i,
      ],
      totalFrames: total,
      tempo: safeTempo,
      minFrame: Math.round(total * 0.35),
      maxFrame: Math.round(total * 0.9),
      snapToSentence: true,
      leadFrames: 3,
      maxLookbackWords: 10,
      maxLookbackMs: 4000,
    }) ?? Math.round(total * 0.68)

  const ctaFrame =
    findCueFrame({
      scriptText: opts.scriptText,
      wordTimings: opts.wordTimings,
      patterns: [
        /\bwatchlist\b/i,
        /\bcomments?\b/i,
        /\bshare\s+your\s+perspective\b/i,
        /\bshare\s+your\s+thesis\b/i,
        /\bsubscribe\b/i,
      ],
      totalFrames: total,
      tempo: safeTempo,
      minFrame: Math.max(disclosureFrame + 15, Math.round(total * 0.6)),
      maxFrame: Math.max(disclosureFrame + 20, total - 15),
      snapToSentence: true,
      leadFrames: 3,
      maxLookbackWords: 16,
      maxLookbackMs: 6500,
    }) ?? Math.round(total * 0.84)

  const topStock = opts.stocks.find((s) => s.rank === 1)
  const topPatterns: RegExp[] = [
    /\bstands?\s+out\b/i,
    /\bnumber\s+one\b/i,
    /\btop[- ]ranked\b/i,
    /\brank\s+one\b/i,
    ...(topStock ? companyMatchPatterns(topStock) : []),
  ]
  const topPickFrame =
    findCueFrame({
      scriptText: opts.scriptText,
      wordTimings: opts.wordTimings,
      patterns: topPatterns,
      totalFrames: total,
      tempo: safeTempo,
      minFrame: Math.round(total * 0.25),
      maxFrame: Math.max(Math.round(total * 0.26), disclosureFrame - 12),
    }) ?? Math.round(total * 0.48)

  const rowHighlights: Top5ComparisonHighlightWindow[] = []
  const words = opts.wordTimings ?? []

  if (words.length > 0) {
    type TimedClause = { from: number; to: number; text: string }
    const clauses: TimedClause[] = []
    let startIdx = 0
    for (let i = 0; i < words.length; i++) {
      const f = Math.round((words[i]!.startMs / safeTempo / 1000) * TOP5_FPS)
      if (f >= disclosureFrame) {
        if (i > startIdx) {
          clauses.push({
            from: Math.round((words[startIdx]!.startMs / safeTempo / 1000) * TOP5_FPS),
            to: disclosureFrame,
            text: words.slice(startIdx, i).map((w) => w.text).join(' '),
          })
        }
        startIdx = words.length
        break
      }
      const raw = words[i]!.text.trim()
      const nextRaw = i + 1 < words.length ? words[i + 1]!.text.trim() : ''
      const isCommaWith = /,$/.test(raw) && /^with$/i.test(nextRaw)
      const isLeadingSplit = /^leading$/i.test(raw) && i > startIdx + 3
      if (/[.!?]$/.test(raw) || isCommaWith || isLeadingSplit || /^(?:whereas|while)$/i.test(raw)) {
        const endI = /[.!?]$/.test(raw) || isCommaWith ? i + 1 : i
        if (endI > startIdx) {
          const cf = Math.round((words[startIdx]!.startMs / safeTempo / 1000) * TOP5_FPS)
          const ct = Math.min(disclosureFrame, Math.round((words[endI - 1]!.endMs / safeTempo / 1000) * TOP5_FPS))
          clauses.push({
            from: cf,
            to: Math.max(cf + 20, ct),
            text: words.slice(startIdx, endI).map((w) => w.text).join(' '),
          })
        }
        startIdx = endI
      }
    }
    if (startIdx < words.length) {
      const cf = Math.round((words[startIdx]!.startMs / safeTempo / 1000) * TOP5_FPS)
      if (cf < disclosureFrame) {
        clauses.push({
          from: cf,
          to: disclosureFrame,
          text: words.slice(startIdx).map((w) => w.text).join(' '),
        })
      }
    }

    for (const c of clauses) {
      const matched = opts.stocks.filter((s) => companyMatchPatterns(s).some((p) => p.test(c.text)))
      if (matched.length > 0) {
        const isCrown = matched.length === 1 && matched[0]!.rank === 1 && c.to >= topPickFrame
        rowHighlights.push({
          from: c.from,
          to: c.to,
          ranks: matched.map((s) => s.rank),
          label: deriveComparisonLabel(matched, isCrown),
          isCrown,
        })
      }
    }
  }

  if (rowHighlights.length === 0) {
    const start = Math.round(total * 0.14)
    const end = Math.max(start + 60, disclosureFrame - 12)
    const sorted = [...opts.stocks].sort((a, b) => b.rank - a.rank)
    const step = Math.max(18, Math.round((end - start) / Math.max(1, sorted.length)))
    sorted.forEach((s, i) => {
      const isCrown = s.rank === 1
      rowHighlights.push({
        from: start + i * step,
        to: i === sorted.length - 1 ? end : start + (i + 1) * step,
        ranks: [s.rank],
        label: deriveComparisonLabel([s], isCrown),
        isCrown,
      })
    })
  }

  return { rowHighlights, topPickFrame, disclosureFrame, ctaFrame }
}
