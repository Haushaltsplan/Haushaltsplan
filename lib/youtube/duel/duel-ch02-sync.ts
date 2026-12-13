/**
 * Reine 4-Phasen-Synchronisation & Extraktion für Kapitel 2 („How They Make Money“).
 * Kein `server-only`, kein `node:*` — läuft im Browser, in Remotion und in Node-Tests.
 */
import type { TimedDuelBeat } from '../../../remotion/duel/duel-timeline'
import { bereinigeFirmenname } from '../longform/longform-sync'
import {
  DUEL_FPS,
  resolveDuelTempo,
  type DuelCompanyData,
  type DuelGroundedQuote,
  type DuelSegmentSlice,
  type DuelVideoPlan,
  type DuelVisualBeat,
  type DuelWordTiming,
} from './duel-types'

export type SharedFlowArchetype = 'payment_rail' | 'cloud_platform' | 'universal'

export type SharedFlowNode = {
  title: string
  subtitle: string
  role: 'endpoint' | 'toll'
}

export type SharedBusinessFlowModel = {
  archetype: SharedFlowArchetype
  eyebrow: string
  title: string
  nodes: SharedFlowNode[]
  centerTollLabel: string
  centerTollSub: string
  primaryBadge: string
  secondaryBadges: string[]
}

export type ResolvedSegmentDisplay = DuelSegmentSlice & {
  resolvedGrowthPct: number | null
  growthSource: 'data' | 'script' | null
}

export type StrategicTradeoff = {
  pro: string
  con: string
  triggerPhrase: string
}

export type Ch02PhasePlan = {
  phase1End: number
  phase2Start: number
  phase2End: number
  phase3Start: number
  phase3End: number
  phase4Start: number
  filingStartA: number
  tradeoffStartA: number
  filingStartB: number
  tradeoffStartB: number
  segTimelineA: { index: number; startFrame: number }[]
  segTimelineB: { index: number; startFrame: number }[]
  phaseTextA: string
  phaseTextB: string
  flowStepAt: (frame: number) => 0 | 1 | 2 | 3
  activePhaseAt: (frame: number) => 1 | 2 | 3 | 4
  activeSegmentIdxA: (frame: number) => number | null
  activeSegmentIdxB: (frame: number) => number | null
}

const PAYMENT_RE =
  /\b(payment\s+network|card\s+network|cardholder|merchant|issuing\s+bank|acquiring|interchange|cross-border|payment\s+processing|transaction\s+processing|mastercard|visa|american\s+express|discover)\b/i
const CLOUD_PLATFORM_RE =
  /\b(cloud|saas|software|azure|aws|search|advertising|ecosystem|platform|subscription|operating\s+system|ai\s+overviews)\b/i

/** Bestimmt dynamisch aus Branche & Text ein passendes Shared-Business-Model-Flussdiagramm für Phase 1. */
export function buildSharedBusinessFlow(
  plan: Pick<DuelVideoPlan, 'tickerA' | 'tickerB' | 'chapters' | 'comparison'>,
): SharedBusinessFlowModel {
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB
  const ch02 = plan.chapters.find((c) => c.id === 'ch02_business_model')
  const haystack = [
    a.companyName,
    b.companyName,
    a.industry,
    b.industry,
    a.sector,
    b.sector,
    a.businessModel.summary,
    b.businessModel.summary,
    a.businessModel.segments.map((s) => s.name).join(' '),
    b.businessModel.segments.map((s) => s.name).join(' '),
    ch02?.scriptText ?? '',
  ].join(' ')

  if (PAYMENT_RE.test(haystack)) {
    return {
      archetype: 'payment_rail',
      eyebrow: 'SHARED BUSINESS MODEL · PAYMENT RAIL TOLLBOOTH',
      title: 'How Both Networks Collect a Fee on Every Transaction',
      nodes: [
        { title: 'Cardholder', subtitle: 'Initiates global spend', role: 'endpoint' },
        { title: 'Merchant', subtitle: 'Accepts & pays network fee', role: 'endpoint' },
        { title: 'Issuing Bank', subtitle: 'Holds consumer credit risk', role: 'endpoint' },
      ],
      centerTollLabel: `${plan.tickerA} / ${plan.tickerB} NETWORK RAIL`,
      centerTollSub: 'Routing · Authorization · Tokenization Toll',
      primaryBadge: 'ZERO CONSUMER CREDIT RISK',
      secondaryBadges: ['ASSET-LIGHT TOLLBOOTH', 'CROSS-BORDER & VAS SCALE'],
    }
  }

  if (CLOUD_PLATFORM_RE.test(haystack)) {
    return {
      archetype: 'cloud_platform',
      eyebrow: 'SHARED BUSINESS MODEL · PLATFORM & CLOUD FLYWHEEL',
      title: 'Core Distribution Monetized Into High-Margin Engines',
      nodes: [
        { title: 'Global Users & Clients', subtitle: 'Daily engagement & lock-in', role: 'endpoint' },
        { title: 'Core Cash Engine', subtitle: 'High-margin base distribution', role: 'endpoint' },
        { title: 'Compounding FCF', subtitle: 'Reinvested into scale & AI', role: 'endpoint' },
      ],
      centerTollLabel: `${plan.tickerA} / ${plan.tickerB} MONETIZATION`,
      centerTollSub: `${a.businessModel.revenueModelTag} vs. ${b.businessModel.revenueModelTag} Flywheel`,
      primaryBadge: `${a.businessModel.revenueModelTag.toUpperCase()} VS. ${b.businessModel.revenueModelTag.toUpperCase()}`,
      secondaryBadges: ['HIGH INCREMENTAL MARGINS', 'MULTI-PRODUCT EXPANSION'],
    }
  }

  return {
    archetype: 'universal',
    eyebrow: 'SHARED BUSINESS MODEL · VALUE CREATION ENGINE',
    title: 'How Customer Demand Converts Into Operating Cash Flow',
    nodes: [
      { title: 'End Demand', subtitle: 'Customer & enterprise spend', role: 'endpoint' },
      { title: 'Operating Scale', subtitle: 'Pricing power & cost leverage', role: 'endpoint' },
      { title: 'Free Cash Flow', subtitle: 'Capital returned or compounded', role: 'endpoint' },
    ],
    centerTollLabel: `${plan.tickerA} / ${plan.tickerB} REVENUE ENGINE`,
    centerTollSub: `${a.businessModel.revenueModelTag} vs. ${b.businessModel.revenueModelTag} Model`,
    primaryBadge: `${a.businessModel.revenueModelTag.toUpperCase()} VS. ${b.businessModel.revenueModelTag.toUpperCase()}`,
    secondaryBadges: ['SEGMENT MIX QUALITY', 'MARGIN DURABILITY'],
  }
}

const SEG_GENERIC_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'revenue',
  'revenues',
  'sales',
  'segment',
  'segments',
  'total',
  'net',
  'percent',
  'share',
  'consolidated',
])

function segmentKeywords(name: string): string[] {
  const toks = name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !SEG_GENERIC_WORDS.has(w))
  return toks.length ? toks : [name.trim().toLowerCase()].filter(Boolean)
}

/**
 * Liefert für jedes Segment ausschließlich verifizierte YoY-Wachstumsraten aus den strukturierten Daten.
 * Unbestätigte Schätzungen werden niemals aus Fließtext geraten.
 */
export function resolveSegmentDisplayMetrics(
  segments: DuelSegmentSlice[],
  _scriptText?: string,
  _filingInsight?: DuelGroundedQuote | null,
): ResolvedSegmentDisplay[] {
  return segments.map((seg) => {
    if (seg.growthPct != null && Number.isFinite(seg.growthPct)) {
      return {
        ...seg,
        resolvedGrowthPct: Math.round(seg.growthPct * 10) / 10,
        growthSource: 'data',
      }
    }
    return {
      ...seg,
      resolvedGrowthPct: null,
      growthSource: null,
    }
  })
}

function cleanClause(raw: string): string {
  const cleaned = raw
    .replace(/^[,:;\s-]+/, '')
    .replace(/\s+/g, ' ')
    .replace(/[,;:\s]+$/, '')
    .trim()
  if (!cleaned) return ''
  return `${cleaned[0]!.toUpperCase()}${cleaned.slice(1)}`
}

/** Extrahiert den vollständigen „On one hand / On the other hand“-Trade-off ohne Abschneiden (`…`). */
export function extractStrategicTradeoff(textSlice: string): StrategicTradeoff | null {
  if (!textSlice) return null
  const re =
    /\bon\s+(?:the\s+)?one\s+hand[,:\s]+([^.!?\n]{10,280}?)[,.;\s]+(?:while\s+|and\s+|yet\s+|but\s+)?on\s+the\s+other\s+hand[,:\s]+([^.!?\n]{10,280})/i
  const m = re.exec(textSlice)
  if (!m) return null
  const pro = cleanClause(m[1]!)
  const con = cleanClause(m[2]!)
  if (!pro || !con) return null
  return {
    pro,
    con,
    triggerPhrase: 'on one hand',
  }
}

/**
 * Liefert für BEIDE Rivalen eine vollständige, faktengestützte `STRATEGIC TRADE-OFF`-Box (PRO / CON)
 * ohne Textkürzung (`…`) — bevorzugt direkt aus dem Skript, sonst aus verifizierten Segment-/Filing-Fakten.
 */
export function resolveStrategicTradeoff(
  textSlice: string,
  company: DuelCompanyData,
  rival: DuelCompanyData,
): StrategicTradeoff {
  const fromScript = extractStrategicTradeoff(textSlice)
  if (fromScript) return fromScript

  const segs = company.businessModel.segments
  const topSeg = segs[0]
  const rivalVas = rival.businessModel.segments.find((s) =>
    /value[-\s]?added|cloud|software|services/i.test(s.name),
  )
  const selfVas = segs.find((s) => /value[-\s]?added|cloud|software|services/i.test(s.name))
  const intSeg = segs.find((s) => /international|cross[-\s]?border/i.test(s.name))
  const insight = company.businessModel.filingInsight

  const pro = intSeg
    ? `${intSeg.name} (${intSeg.sharePct.toFixed(1)}% of sales) + ${insight.headline}`
    : topSeg
      ? `${topSeg.name} anchors ${topSeg.sharePct.toFixed(1)}% of sales; ${insight.headline}`
      : insight.headline

  let con: string
  if (rivalVas && (!selfVas || rivalVas.sharePct > selfVas.sharePct + 3)) {
    con = `Smaller disclosed diversified services share (${selfVas ? `${selfVas.sharePct.toFixed(1)}%` : 'not separately split'}) than ${rival.companyName} (${rivalVas.sharePct.toFixed(1)}% ${rivalVas.name})`
  } else if (company.guardrail.exitTriggerIf?.trim()) {
    con = cleanClause(company.guardrail.exitTriggerIf.replace(/^(exit|thesis breaks)\s+if\s+/i, ''))
  } else if (topSeg) {
    con = `High revenue dependence on ${topSeg.name} (${topSeg.sharePct.toFixed(1)}% mix) during volume slowdowns`
  } else {
    con = `Must sustain pricing power and operating leverage against direct network rivals`
  }

  return {
    pro: cleanClause(pro),
    con: cleanClause(con),
    triggerPhrase: 'deterministic_tradeoff',
  }
}

/** Baut einen prägnanten Kennzahlen-Banner aus dem Filing-Insight (z. B. "+18% ORGANIC VAS GROWTH · ~40% OF REVENUE"). */
export function extractFilingCalloutBanner(insight: DuelGroundedQuote): string | null {
  const txt = `${insight.headline}. ${insight.detail}`

  // Spezieller High-Signal-Check für VAS / Segment Growth + Anteil am Gesamtwachstum (z. B. Visa Q1 2026)
  const vasGrowth =
    /\b(?:vas|value[-\s]?added\s+services?)\b[^.]{0,55}?(?:surges?|grew|expanded|rose|up|growth(?:\s+of)?|drive)\s+(?:by\s+)?(\d+(?:\.\d+)?)\s*%/i.exec(
      txt,
    )
  const growthSharePct =
    /(?:contributing|driving|accounting\s+for|roughly|nearly|about|half)\s+(?:roughly\s+|nearly\s+|about\s+)?(\d+(?:\.\d+)?)\s*%\s+of\s+(?:overall\s+|quarterly\s+|total\s+)?(?:revenue\s+)?growth/i.exec(
      txt,
    ) ?? (/\bhalf\s+of\s+(?:overall\s+|total\s+|quarterly\s+)?growth/i.test(txt) ? ['half', '50'] : null)
  if (vasGrowth && growthSharePct) {
    return `+${vasGrowth[1]}% VAS GROWTH · ~${growthSharePct[1]}% OF TOTAL GROWTH`
  }

  // Spezieller High-Signal-Check für VAS Organic Growth + Revenue Share (z. B. Mastercard Q1 2026)
  const revShare = /(\d+(?:\.\d+)?)\s*%\s+of\s+(?:total\s+|consolidated\s+)?revenue/i.exec(txt)
  const organicGrowth =
    /\borganic\s+growth\b[^.]{0,45}?(\d+(?:\.\d+)?)\s*%|(\d+(?:\.\d+)?)\s*%\s+organic\s+growth/i.exec(txt)
  if (vasGrowth && revShare) {
    const isOrg = /\borganic\b/i.test(txt)
    return `+${vasGrowth[1]}% ${isOrg ? 'ORGANIC ' : ''}VAS GROWTH · ~${revShare[1]}% OF REVENUE`
  }

  const badges: string[] = []
  const backlog = /(\$\s*\d+(?:\.\d+)?\s*(?:billion|million|[BM])\b)/i.exec(txt)
  if (backlog) {
    const cleanNum = backlog[1]!.replace(/\s*billion/i, 'B').replace(/\s*million/i, 'M').replace(/\s+/g, '')
    badges.push(
      /\brpo\b|remaining\s+performance|backlog/i.test(txt) ? `${cleanNum} BACKLOG` : cleanNum,
    )
  }

  const orgPct = organicGrowth?.[1] ?? organicGrowth?.[2]
  if (orgPct) {
    badges.push(`+${orgPct}% ORGANIC GROWTH`)
  } else {
    const growthMatch =
      /(?:grew|expanded|surges?|rose|increased|up|growth(?:\s+of)?)\s+(?:roughly\s+|about\s+)?(\d+(?:\.\d+)?)\s*%/i.exec(
        txt,
      )
    if (growthMatch && badges.length < 2) {
      badges.push(`+${growthMatch[1]}% YOY GROWTH`)
    }
  }

  if (revShare && badges.length < 2) {
    badges.push(`${revShare[1]}% OF REVENUE`)
  }

  const marginMatch = /(\d+(?:\.\d+)?)\s*%\s+(?:operating\s+)?margin/i.exec(txt)
  if (marginMatch && badges.length < 2) {
    badges.push(`${marginMatch[1]}% OP MARGIN`)
  }

  return badges.length ? badges.slice(0, 2).join(' · ') : null
}

/** Extrahiert die abschließende Übergangsfrage aus Kapitel 2 (Übergang in Kapitel 3 Moat). */
export function extractCh02TransitionQuestion(scriptText: string): string {
  const sentences = scriptText
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
  for (let i = sentences.length - 1; i >= Math.max(0, sentences.length - 2); i--) {
    const s = sentences[i]!
    if (!s.endsWith('?')) continue
    // Wenn langer Satz mit Gedankenstrich-Brücke ("...—so whose competitive fortress..."), nur den Frageteil nehmen
    const dashSplit = s.split(/[—–]\s*(?:so|yet|but)\s+/i)
    const rawQ = (dashSplit.length > 1 ? dashSplit[dashSplit.length - 1]! : s)
      .replace(/^(?:so|yet|and|now),?\s+/i, '')
      .trim()
    if (rawQ.length >= 16) {
      return `${rawQ[0]!.toUpperCase()}${rawQ.slice(1)}`
    }
  }
  return 'Which business commands the stronger, more durable competitive moat around its core profit pool?'
}

function normTok(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function findPhraseFrame(opts: {
  wordTimings: DuelWordTiming[]
  scriptText: string
  phrases: string[]
  durationInFrames: number
  tempo: 1 | 1.1
  minFrame?: number
  maxFrame?: number
}): number | null {
  const { wordTimings, scriptText, phrases, durationInFrames, tempo, minFrame = 0, maxFrame = durationInFrames - 1 } =
    opts

  if (wordTimings.length > 0) {
    for (const phrase of phrases) {
      const toks = phrase.split(/\s+/).map(normTok).filter(Boolean)
      if (!toks.length) continue
      for (let i = 0; i <= wordTimings.length - toks.length; i++) {
        let ok = true
        for (let j = 0; j < toks.length; j++) {
          const wt = normTok(wordTimings[i + j]!.text)
          const target = toks[j]!
          if (!wt || (!wt.startsWith(target) && !target.startsWith(wt))) {
            ok = false
            break
          }
        }
        if (!ok) continue
        const frame = Math.round((wordTimings[i]!.startMs / tempo / 1000) * DUEL_FPS)
        if (frame >= minFrame && frame <= maxFrame) return frame
      }
    }
  }

  const low = scriptText.toLowerCase()
  for (const phrase of phrases) {
    const clean = phrase.trim().toLowerCase()
    if (!clean) continue
    const idx = low.indexOf(clean)
    if (idx < 0 || low.length === 0) continue
    const frame = Math.round((idx / low.length) * durationInFrames)
    if (frame >= minFrame && frame <= maxFrame) return frame
  }
  return null
}

function buildCompanyNameCandidates(co: DuelCompanyData): string[] {
  const short = bereinigeFirmenname(co.companyName)
  return [...new Set([short, co.companyName, co.ticker].map((s) => s.trim()).filter((s) => s.length >= 2))]
}

function distributeSegmentFrames(opts: {
  segments: DuelSegmentSlice[]
  wordTimings: DuelWordTiming[]
  scriptText: string
  tempo: 1 | 1.1
  durationInFrames: number
  windowStart: number
  windowEnd: number
}): { index: number; startFrame: number }[] {
  const { segments, wordTimings, scriptText, tempo, durationInFrames, windowStart, windowEnd } = opts
  const count = Math.min(5, segments.length)
  if (!count) return []
  const safeEnd = Math.max(windowStart + count * 30, windowEnd)

  const out: { index: number; startFrame: number }[] = []
  let prevFrame = windowStart - 30

  for (let i = 0; i < count; i++) {
    const seg = segments[i]!
    const keys = segmentKeywords(seg.name)
    const candidates = [seg.name, ...keys.slice(0, 2)]
    const matched =
      i === 0
        ? windowStart
        : findPhraseFrame({
            wordTimings,
            scriptText,
            phrases: candidates,
            durationInFrames,
            tempo,
            minFrame: Math.max(windowStart, prevFrame + 28),
            maxFrame: safeEnd - (count - i) * 24,
          })

    const fallback =
      windowStart + Math.round(((safeEnd - windowStart) * i) / Math.max(1, count))
    const startFrame = Math.max(
      windowStart,
      Math.min(safeEnd - 20, Math.max(prevFrame + 28, matched ?? fallback)),
    )
    out.push({ index: i, startFrame })
    prevFrame = startFrame
  }
  return out
}

/** Berechnet die exakten 4 Phasen & Segment-/Card-Timings für Kapitel 2 anhand von Beats, Script & Word-Timings. */
export function computeCh02PhasePlan(opts: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
}): Ch02PhasePlan {
  const { plan, beats, durationInFrames } = opts
  const tempo = resolveDuelTempo(plan.wiedergabeTempo)
  const ch02 = plan.chapters.find((c) => c.id === 'ch02_business_model')
  const wordTimings = ch02?.wordTimings ?? []
  const scriptText = ch02?.scriptText ?? ''
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB

  const namesA = buildCompanyNameCandidates(a)
  const namesB = buildCompanyNameCandidates(b)

  // Phase 2 Start (Company A Deep Focus): ca. 18–30s
  const beatA = beats.find(
    (bt) =>
      (bt.focusTarget ?? '').includes('ticker_a') &&
      bt.localFrom >= Math.round(durationInFrames * 0.08),
  )
  const cueA = findPhraseFrame({
    wordTimings,
    scriptText,
    phrases: [
      ...namesA.map((n) => `on the ${n} side`),
      ...namesA.map((n) => `start with ${n}`),
      ...namesA.map((n) => `${n} runs`),
      ...a.businessModel.segments.slice(0, 1).map((s) => s.name),
    ],
    durationInFrames,
    tempo,
    minFrame: Math.round(durationInFrames * 0.1),
    maxFrame: Math.round(durationInFrames * 0.34),
  })
  const phase2Start = Math.max(
    Math.round(durationInFrames * 0.12),
    Math.min(
      Math.round(durationInFrames * 0.30),
      beatA?.localFrom ?? cueA ?? Math.round(durationInFrames * 0.20),
    ),
  )

  // Phase 3 Start (Company B Deep Focus): ca. 55–68%
  const beatB = beats.find(
    (bt) =>
      (bt.focusTarget ?? '').includes('ticker_b') &&
      bt.localFrom >= phase2Start + 90,
  )
  const cueB = findPhraseFrame({
    wordTimings,
    scriptText,
    phrases: [
      ...namesB.map((n) => `contrast that with ${n}`),
      ...namesB.map((n) => `now look at ${n}`),
      ...namesB.map((n) => `turn to ${n}`),
      ...namesB.map((n) => `meanwhile ${n}`),
      ...b.businessModel.segments.slice(0, 1).map((s) => s.name),
    ],
    durationInFrames,
    tempo,
    minFrame: Math.max(phase2Start + 90, Math.round(durationInFrames * 0.42)),
    maxFrame: Math.round(durationInFrames * 0.72),
  })
  const phase3Start = Math.max(
    phase2Start + 120,
    Math.min(
      Math.round(durationInFrames * 0.70),
      beatB?.localFrom ?? cueB ?? Math.round(durationInFrames * 0.58),
    ),
  )

  // Phase 4 Start (Side-by-Side + Transition Question): letzte ~11–14 Sek.
  const bridgeBeat = beats.find(
    (bt) =>
      (bt.focusTarget ?? '').includes('bridge') ||
      (bt.focusTarget ?? '').includes('question'),
  )
  const questionText = extractCh02TransitionQuestion(scriptText)
  const questionPrefix = questionText.split(/\s+/).slice(0, 4).join(' ')
  const cueQ = findPhraseFrame({
    wordTimings,
    scriptText,
    phrases: [questionPrefix],
    durationInFrames,
    tempo,
    minFrame: Math.max(phase3Start + 90, Math.round(durationInFrames * 0.80)),
    maxFrame: Math.max(phase3Start + 120, durationInFrames - 90),
  })
  const defaultPhase4 = Math.max(phase3Start + 120, durationInFrames - Math.round(13 * DUEL_FPS))
  const phase4Start = Math.max(
    phase3Start + 90,
    Math.min(
      durationInFrames - 90,
      bridgeBeat?.localFrom ?? cueQ ?? defaultPhase4,
    ),
  )

  const segTimelineA = distributeSegmentFrames({
    segments: a.businessModel.segments,
    wordTimings,
    scriptText,
    tempo,
    durationInFrames,
    windowStart: phase2Start,
    windowEnd: Math.max(phase2Start + 90, phase3Start - Math.round((phase3Start - phase2Start) * 0.25)),
  })

  const segTimelineB = distributeSegmentFrames({
    segments: b.businessModel.segments,
    wordTimings,
    scriptText,
    tempo,
    durationInFrames,
    windowStart: phase3Start,
    windowEnd: Math.max(phase3Start + 90, phase4Start - Math.round((phase4Start - phase3Start) * 0.25)),
  })

  const filingBeatA = beats.find((bt) => bt.focusTarget === 'filing_a')
  const cueFilingA = findPhraseFrame({
    wordTimings,
    scriptText,
    phrases: ['key filing insight', 'filing insight', 'earnings call', '10-K'],
    durationInFrames,
    tempo,
    minFrame: phase2Start + 30,
    maxFrame: phase3Start - 45,
  })
  const filingStartA = Math.max(
    phase2Start + 30,
    Math.min(
      phase3Start - 45,
      filingBeatA?.localFrom ?? cueFilingA ?? phase2Start + Math.round((phase3Start - phase2Start) * 0.56),
    ),
  )

  const tradeoffBeatA = beats.find((bt) => (bt.focusTarget ?? '').includes('tradeoff'))
  const cueTradeoffA = findPhraseFrame({
    wordTimings,
    scriptText,
    phrases: ['on one hand', 'trade-off', 'trade off'],
    durationInFrames,
    tempo,
    minFrame: phase2Start + 30,
    maxFrame: phase3Start - 30,
  })
  const tradeoffStartA = Math.max(
    phase2Start + 45,
    Math.min(
      phase3Start - 30,
      cueTradeoffA ??
        (tradeoffBeatA && tradeoffBeatA.localFrom < phase3Start ? tradeoffBeatA.localFrom : null) ??
        phase2Start + Math.round((phase3Start - phase2Start) * 0.72),
    ),
  )

  const filingBeatB = beats.find((bt) => bt.focusTarget === 'filing_b')
  const cueFilingB = findPhraseFrame({
    wordTimings,
    scriptText,
    phrases: ['earnings call', 'first quarter', 'Q1', 'filing insight', 'fiscal 2025'],
    durationInFrames,
    tempo,
    minFrame: phase3Start + 30,
    maxFrame: phase4Start - 45,
  })
  const filingStartB = Math.max(
    phase3Start + 30,
    Math.min(
      phase4Start - 45,
      filingBeatB?.localFrom ?? cueFilingB ?? phase3Start + Math.round((phase4Start - phase3Start) * 0.54),
    ),
  )

  const cueTradeoffB = findPhraseFrame({
    wordTimings,
    scriptText,
    phrases: ['on one hand', 'trade-off', 'trade off'],
    durationInFrames,
    tempo,
    minFrame: phase3Start + 30,
    maxFrame: phase4Start - 30,
  })
  const tradeoffStartB = Math.max(
    phase3Start + 45,
    Math.min(
      phase4Start - 30,
      cueTradeoffB ??
        (tradeoffBeatA && tradeoffBeatA.localFrom >= phase3Start ? tradeoffBeatA.localFrom : null) ??
        phase3Start + Math.round((phase4Start - phase3Start) * 0.72),
    ),
  )

  // Slice-Texte für Company A / B zur exakten Zuordnung des "on one hand / on the other hand"-Trade-offs
  const splitIdxB = scriptText.length
    ? Math.max(0, Math.min(scriptText.length, Math.round((phase3Start / Math.max(1, durationInFrames)) * scriptText.length)))
    : 0
  const phaseTextA = scriptText.slice(0, splitIdxB)
  const phaseTextB = scriptText.slice(splitIdxB)

  const activePhaseAt = (frame: number): 1 | 2 | 3 | 4 => {
    if (frame < phase2Start) return 1
    if (frame < phase3Start) return 2
    if (frame < phase4Start) return 3
    return 4
  }

  // Synchronisierte Stationen in Phase 1 (0..3: Cardholder -> Network Rail -> Merchant/Bank -> Zero Credit Risk)
  const flowCue1 =
    findPhraseFrame({
      wordTimings,
      scriptText,
      phrases: ['network rail', 'tollbooth', 'every swipe', 'collects a toll', 'between'],
      durationInFrames,
      tempo,
      minFrame: Math.round(phase2Start * 0.15),
      maxFrame: Math.round(phase2Start * 0.6),
    }) ?? Math.round(phase2Start * 0.25)
  const flowCue2 =
    findPhraseFrame({
      wordTimings,
      scriptText,
      phrases: ['merchant', 'issuing bank', 'acquiring bank', 'settlement'],
      durationInFrames,
      tempo,
      minFrame: Math.max(flowCue1 + 20, Math.round(phase2Start * 0.42)),
      maxFrame: Math.round(phase2Start * 0.8),
    }) ?? Math.round(phase2Start * 0.5)
  const flowCue3 =
    findPhraseFrame({
      wordTimings,
      scriptText,
      phrases: ['credit risk', 'never take', 'balance sheet', 'zero consumer'],
      durationInFrames,
      tempo,
      minFrame: Math.max(flowCue2 + 20, Math.round(phase2Start * 0.65)),
      maxFrame: Math.max(flowCue2 + 25, phase2Start - 15),
    }) ?? Math.round(phase2Start * 0.74)

  const flowStepAt = (frame: number): 0 | 1 | 2 | 3 => {
    if (frame >= flowCue3) return 3
    if (frame >= flowCue2) return 2
    if (frame >= flowCue1) return 1
    return 0
  }

  const activeFromTimeline = (timeline: { index: number; startFrame: number }[], frame: number): number | null => {
    for (let i = timeline.length - 1; i >= 0; i--) {
      if (frame >= timeline[i]!.startFrame) return timeline[i]!.index
    }
    return timeline[0]?.index ?? null
  }

  return {
    phase1End: phase2Start,
    phase2Start,
    phase2End: phase3Start,
    phase3Start,
    phase3End: phase4Start,
    phase4Start,
    filingStartA,
    tradeoffStartA,
    filingStartB,
    tradeoffStartB,
    segTimelineA,
    segTimelineB,
    phaseTextA,
    phaseTextB,
    flowStepAt,
    activePhaseAt,
    activeSegmentIdxA: (frame) => activeFromTimeline(segTimelineA, frame),
    activeSegmentIdxB: (frame) => activeFromTimeline(segTimelineB, frame),
  }
}
