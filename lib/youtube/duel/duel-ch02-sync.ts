/**
 * Reine 4-Phasen-Synchronisation & Extraktion für Kapitel 2 („How They Make Money“).
 * Kein `server-only`, kein `node:*` — läuft im Browser, in Remotion und in Node-Tests.
 */
import {
  findPhraseMatchInWordTimings,
  splitSentencesWithFrames,
  type TimedDuelBeat,
  type TimedScriptSentence,
} from '../../../remotion/duel/duel-timeline'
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

export type SharedFlowArchetype = 'payment_rail' | 'semiconductor_chain' | 'cloud_platform' | 'universal'

export type SharedFlowNode = {
  title: string
  subtitle: string
  role: 'endpoint' | 'toll'
}

export type SharedBusinessFlowModel = {
  archetype: SharedFlowArchetype
  eyebrow: string
  title: string
  centerEyebrow: string
  nodes: SharedFlowNode[]
  centerTollLabel: string
  centerTollSub: string
  primaryBadge: string
  secondaryBadges: string[]
  mixComparisonSubtitle: string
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
const SEMICONDUCTOR_RE =
  /\b(semiconductor|dram|nand|hbm|high-bandwidth\s+memory|foundry|fabless|wafer|gpu|memory\s+manufacturer|accelerator|silicon\s+design|ai\s+chips?|ai\s+silicon)\b/i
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
      centerEyebrow: 'NETWORK TOLLBOOTH',
      nodes: [
        { title: 'Cardholder', subtitle: 'Initiates global spend', role: 'endpoint' },
        { title: 'Merchant', subtitle: 'Accepts & pays network fee', role: 'endpoint' },
        { title: 'Issuing Bank', subtitle: 'Holds consumer credit risk', role: 'endpoint' },
      ],
      centerTollLabel: `${plan.tickerA} / ${plan.tickerB} NETWORK RAIL`,
      centerTollSub: 'Routing · Authorization · Tokenization Toll',
      primaryBadge: 'ZERO CONSUMER CREDIT RISK',
      secondaryBadges: ['ASSET-LIGHT TOLLBOOTH', 'CROSS-BORDER & VAS SCALE'],
      mixComparisonSubtitle: 'CORE NETWORK VS. DIVERSIFIED SERVICES',
    }
  }

  if (SEMICONDUCTOR_RE.test(haystack)) {
    const capexDiff = Math.abs(
      (a.growthProfitability.capexPctOfRev ?? 0) - (b.growthProfitability.capexPctOfRev ?? 0),
    )
    return {
      archetype: 'semiconductor_chain',
      eyebrow: 'SHARED BUSINESS MODEL · AI SILICON VALUE CHAIN',
      title: 'Same AI Buildout — Radically Different Silicon Economics',
      centerEyebrow: 'AI SILICON VALUE CHAIN',
      nodes: [
        { title: 'AI Data Centers & Hyperscalers', subtitle: 'Explosive server & cluster demand', role: 'endpoint' },
        { title: 'Fab vs. Fabless Economics', subtitle: 'Heavy wafer fabs vs. outsourced design', role: 'endpoint' },
        { title: 'Pricing & Cycle Profile', subtitle: 'Spot memory cycles vs. platform lock-in', role: 'endpoint' },
      ],
      centerTollLabel: `${plan.tickerA} / ${plan.tickerB} SILICON STACK`,
      centerTollSub: `${a.businessModel.revenueModelTag} vs. ${b.businessModel.revenueModelTag} · ${a.industry}`,
      primaryBadge: capexDiff >= 8 ? 'FAB-HEAVY VS. FABLESS' : 'TWO SILICON CHOKEPOINTS',
      secondaryBadges: ['MEMORY BOTTLENECK VS. COMPUTE MONOPOLY', 'MARGIN & CYCLE ASYMMETRY'],
      mixComparisonSubtitle: 'MEMORY CYCLICALITY VS. AI COMPUTE DOMINANCE',
    }
  }

  if (CLOUD_PLATFORM_RE.test(haystack)) {
    return {
      archetype: 'cloud_platform',
      eyebrow: 'SHARED BUSINESS MODEL · PLATFORM & CLOUD FLYWHEEL',
      title: 'Core Distribution Monetized Into High-Margin Engines',
      centerEyebrow: 'PLATFORM MONETIZATION',
      nodes: [
        { title: 'Global Users & Clients', subtitle: 'Daily engagement & lock-in', role: 'endpoint' },
        { title: 'Core Cash Engine', subtitle: 'High-margin base distribution', role: 'endpoint' },
        { title: 'Compounding FCF', subtitle: 'Reinvested into scale & AI', role: 'endpoint' },
      ],
      centerTollLabel: `${plan.tickerA} / ${plan.tickerB} MONETIZATION`,
      centerTollSub: `${a.businessModel.revenueModelTag} vs. ${b.businessModel.revenueModelTag} Flywheel`,
      primaryBadge: `${a.businessModel.revenueModelTag.toUpperCase()} VS. ${b.businessModel.revenueModelTag.toUpperCase()}`,
      secondaryBadges: ['HIGH INCREMENTAL MARGINS', 'MULTI-PRODUCT EXPANSION'],
      mixComparisonSubtitle: 'CORE PLATFORM VS. CLOUD & SERVICES',
    }
  }

  return {
    archetype: 'universal',
    eyebrow: 'SHARED BUSINESS MODEL · VALUE CREATION ENGINE',
    title: 'How Customer Demand Converts Into Operating Cash Flow',
    centerEyebrow: 'VALUE CREATION ENGINE',
    nodes: [
      { title: 'End Demand', subtitle: 'Customer & enterprise spend', role: 'endpoint' },
      { title: 'Operating Scale', subtitle: 'Pricing power & cost leverage', role: 'endpoint' },
      { title: 'Free Cash Flow', subtitle: 'Capital returned or compounded', role: 'endpoint' },
    ],
    centerTollLabel: `${plan.tickerA} / ${plan.tickerB} REVENUE ENGINE`,
    centerTollSub: `${a.businessModel.revenueModelTag} vs. ${b.businessModel.revenueModelTag} Model`,
    primaryBadge: `${a.businessModel.revenueModelTag.toUpperCase()} VS. ${b.businessModel.revenueModelTag.toUpperCase()}`,
    secondaryBadges: ['SEGMENT MIX QUALITY', 'MARGIN DURABILITY'],
    mixComparisonSubtitle: 'REVENUE CONCENTRATION & DIVERSIFICATION',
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

/** Kürzt lange Texte sauber an Satz- oder Wortgrenze für Mobile-First Broadcast-Grafiken (keine Textwände). */
export function condenseForScreen(text: string, maxChars = 128): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= maxChars) return clean
  const firstSentence = clean.match(/^[^.!?]{12,}[.!?]/)?.[0]?.trim()
  if (firstSentence && firstSentence.length <= maxChars) return firstSentence
  const slice = clean.slice(0, Math.max(20, maxChars - 1))
  const lastSpace = slice.lastIndexOf(' ')
  return `${(lastSpace > 24 ? slice.slice(0, lastSpace) : slice).replace(/[,;:\s—–-]+$/, '')}.`
}

/** Extrahiert den vollständigen „On one hand / On the other hand“- oder „If ... Yet the catch is ...“-Trade-off ohne Abschneiden (`…`). */
export function extractStrategicTradeoff(textSlice: string): StrategicTradeoff | null {
  if (!textSlice) return null
  const re =
    /\bon\s+(?:the\s+)?one\s+hand[,:\s]+([^.!?\n]{10,280}?)[,.;\s]+(?:while\s+|and\s+|yet\s+|but\s+)?on\s+the\s+other\s+hand[,:\s]+([^.!?\n]{10,280})/i
  const m = re.exec(textSlice)
  if (m) {
    const pro = cleanClause(m[1]!)
    const con = cleanClause(m[2]!)
    if (pro && con) {
      return { pro, con, triggerPhrase: 'on one hand' }
    }
  }
  const ifCatchRe =
    /\bif\s+([^.!?\n]{12,240}?)[.!?]+\s*(?:yet|but|however)[,\s]+the\s+catch\s+is\s+([^.!?\n]{12,280})/i
  const mc = ifCatchRe.exec(textSlice)
  if (mc) {
    const pro = cleanClause(mc[1]!)
    const con = cleanClause(mc[2]!)
    if (pro && con) {
      return { pro, con, triggerPhrase: 'the catch is' }
    }
  }
  return null
}

/**
 * Liefert für BEIDE Rivalen eine vollständige, faktengestützte `STRATEGIC TRADE-OFF`-Box (PRO / CON)
 * ohne Textkürzung (`…`) — bevorzugt direkt aus dem Skript, dann aus `currentCatalyst`, sonst aus verifizierten Segment-/Filing-Fakten.
 */
export function resolveStrategicTradeoff(
  textSlice: string,
  company: DuelCompanyData,
  rival: DuelCompanyData,
): StrategicTradeoff {
  const fromScript = extractStrategicTradeoff(textSlice)
  if (fromScript) return fromScript

  if (company.currentCatalyst?.positiveImpact?.trim() && company.currentCatalyst?.negativeImpact?.trim()) {
    return {
      pro: cleanClause(company.currentCatalyst.positiveImpact),
      con: cleanClause(company.currentCatalyst.negativeImpact),
      triggerPhrase: 'current_catalyst',
    }
  }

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

function findPhraseFrame(opts: {
  wordTimings: DuelWordTiming[]
  scriptText: string
  phrases: string[]
  durationInFrames: number
  tempo: 1 | 1.1 | 1.12
  minFrame?: number
  maxFrame?: number
}): number | null {
  const { wordTimings, scriptText, phrases, durationInFrames, tempo, minFrame = 0, maxFrame = durationInFrames - 1 } =
    opts

  if (wordTimings.length > 0) {
    for (const phrase of phrases) {
      const m = findPhraseMatchInWordTimings({
        wordTimings,
        phrase,
        tempo,
        minFrame,
        maxFrame,
      })
      if (m) return m.frame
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

/**
 * Liefert ausschließlich saubere Prosa-Firmennamen (>= 3 Zeichen), damit 1–2-stellige Ticker
 * wie "V" oder "MA" niemals im Fließtext fälschlich Treffer auslösen.
 */
export function buildProseCompanyNames(co: DuelCompanyData): string[] {
  const short = bereinigeFirmenname(co.companyName).trim()
  const full = co.companyName.trim()
  const longNames = [...new Set([short, full].filter((s) => s.length >= 3))]
  if (longNames.length > 0) {
    if (co.ticker.trim().length >= 3 && !longNames.includes(co.ticker.trim())) {
      longNames.push(co.ticker.trim())
    }
    return longNames
  }
  return [co.ticker.trim()].filter(Boolean)
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const LEAD_IN_CONNECTOR_PAT =
  '(?:now|meanwhile|next|however|yet|but|in\\s+contrast|by\\s+contrast|conversely|on\\s+(?:the\\s+)?other\\s+hand|on\\s+the\\s+flip\\s+side|across\\s+the\\s+aisle|across\\s+the\\s+table|contrast\\s+that\\s+with|turning\\s+to|switching\\s+to|shifting\\s+to|moving\\s+to|over\\s+at|now\\s+look\\s+at|look\\s+at|compare\\s+that\\s+(?:to|with)|enter|for|starting\\s+with|start\\s+with|on\\s+the)'

const LEAD_IN_VERB_PAT =
  '(?:reports?|generates?|operates?|splits?|breaks?|divides?|runs?|derives?|earns?|structures?|presents?|posts?|delivers?|captures?|relies?|books?|classifies?|organizes?|segments?)'

/**
 * Prüft, ob ein Satz aktiv Unternehmen B / A einleitet (z. B. "Visa reports its transactional empire..."),
 * und verhindert Fehltrigger auf Nebensätzen wie "Mastercard generates more VAS than Visa."
 */
export function isCompanyLeadInSentence(
  sentence: string,
  targetNames: string[],
  rivalNames: string[],
): boolean {
  const trimmed = sentence.trim()
  if (!trimmed || !targetNames.length) return false
  const targetPat = targetNames.map(escapeRegex).join('|')
  const rivalPat = rivalNames.length ? rivalNames.map(escapeRegex).join('|') : ''

  const openerRe = new RegExp(
    `^(?:${LEAD_IN_CONNECTOR_PAT}[,:\\s]+)?(?:the\\s+)?(?:${targetPat})(?:\\b|['’]s\\b)`,
    'i',
  )
  if (openerRe.test(trimmed)) return true

  const startsWithRival = rivalPat
    ? new RegExp(
        `^(?:${LEAD_IN_CONNECTOR_PAT}[,:\\s]+)?(?:the\\s+)?(?:${rivalPat})(?:\\b|['’]s\\b)`,
        'i',
      ).test(trimmed)
    : false
  if (startsWithRival) return false

  const verbRe = new RegExp(
    `(?:the\\s+)?(?:${targetPat})(?:['’]s)?\\s+${LEAD_IN_VERB_PAT}\\b`,
    'gi',
  )
  let m: RegExpExecArray | null
  while ((m = verbRe.exec(trimmed)) !== null) {
    const prefix = trimmed.slice(0, m.index)
    if (/\b(?:than|versus|vs\.?|like|unlike|behind|ahead\s+of|against)\s+$/i.test(prefix)) {
      continue
    }
    return true
  }
  return false
}

function earliestFrame(candidates: (number | null | undefined)[]): number | null {
  let best: number | null = null
  for (const c of candidates) {
    if (c == null || !Number.isFinite(c)) continue
    if (best == null || c < best) best = c
  }
  return best
}

function distributeSegmentFrames(opts: {
  segments: DuelSegmentSlice[]
  wordTimings: DuelWordTiming[]
  scriptText: string
  tempo: 1 | 1.1 | 1.12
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

const REV_MIX_INTRO_RE =
  /\b(?:open|opening|unpack|break\s+down|look\s+at|examine|compare|split|under\s+the\s+hood|closer\s+look|dive\s+into|zoom\s+into|peel\s+back|dissect)\b[^.!?]{0,55}\b(?:revenue\s+mix|revenue\s+engines?|segment\s+mix|segment\s+breakdown|revenue\s+breakdown|revenue\s+split|business\s+mix|business\s+lines?|segments?|two\s+networks|two\s+businesses)\b/i
const REV_MIX_DIRECT_RE =
  /\b(?:revenue\s+mix|segment\s+mix|segment\s+breakdown|revenue\s+breakdown|revenue\s+split)\b/i
const FILING_SENT_RE =
  /\b(?:key\s+filing\s+insight|filing\s+insight|earnings\s+call|first\s+quarter|Q[1-4]\s+20\d{2}|10-K|backlog|remaining\s+performance|right\s+now|bottlenecks?|unprecedented\s+demand|outsourcing|segment\s+operating\s+margin|operating\s+margin|accelerator\s+clusters?|value-added\s+services\b[^.!?]{0,45}\b(?:grew|expanded|surged|account))\b/i
const TRADEOFF_SENT_RE =
  /\b(?:on\s+(?:the\s+)?one\s+hand|on\s+the\s+other\s+hand|trade-off|trade\s+off|the\s+catch|flip\s+side)\b/i

function findSentenceInWindow(
  sentences: TimedScriptSentence[],
  minFrame: number,
  maxFrame: number,
  pred: (s: TimedScriptSentence) => boolean,
): TimedScriptSentence | undefined {
  return sentences.find((s) => s.startFrame >= minFrame && s.startFrame <= maxFrame && pred(s))
}

/** Berechnet die exakten 4 Phasen & Segment-/Card-Timings für Kapitel 2 anhand von Sätzen, Beats & Word-Timings. */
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

  const proseNamesA = buildProseCompanyNames(a)
  const proseNamesB = buildProseCompanyNames(b)
  const sentences = ch02 ? splitSentencesWithFrames(ch02, durationInFrames, tempo) : []

  // Phase 2 Start (Company A Deep Focus / Revenue-Mix-Öffnung): direkt auf Einleitungssatz (z. B. ~24s)
  const p2Min = Math.round(durationInFrames * 0.08)
  const p2WindowMax = Math.round(durationInFrames * 0.36)
  const revMixSentence = findSentenceInWindow(
    sentences,
    p2Min,
    p2WindowMax,
    (s) =>
      REV_MIX_INTRO_RE.test(s.text) ||
      (s.startFrame >= Math.round(durationInFrames * 0.09) && REV_MIX_DIRECT_RE.test(s.text)),
  )
  const segA0 = a.businessModel.segments[0]?.name
  const companyASentence = findSentenceInWindow(
    sentences,
    p2Min,
    p2WindowMax,
    (s) =>
      isCompanyLeadInSentence(s.text, proseNamesA, proseNamesB) ||
      (Boolean(segA0) &&
        s.text.toLowerCase().includes(segA0!.toLowerCase()) &&
        !isCompanyLeadInSentence(s.text, proseNamesB, proseNamesA)),
  )

  const beatA = beats.find(
    (bt) =>
      (bt.focusTarget ?? '').includes('ticker_a') &&
      bt.localFrom >= p2Min,
  )
  const cueA = findPhraseFrame({
    wordTimings,
    scriptText,
    phrases: [
      'open the revenue mix',
      'when we open',
      ...proseNamesA.map((n) => `on the ${n} side`),
      ...proseNamesA.map((n) => `start with ${n}`),
      ...proseNamesA.map((n) => `${n} runs`),
      ...a.businessModel.segments.slice(0, 1).map((s) => s.name),
    ],
    durationInFrames,
    tempo,
    minFrame: p2Min,
    maxFrame: p2WindowMax,
  })
  const rawPhase2 =
    earliestFrame([revMixSentence?.startFrame, companyASentence?.startFrame, cueA, beatA?.localFrom]) ??
    Math.round(durationInFrames * 0.18)
  const phase2Start = Math.max(
    p2Min,
    Math.min(Math.round(durationInFrames * 0.34), rawPhase2),
  )

  // Phase 3 Start (Company B Deep Focus): direkt auf Lead-In-Satz (z. B. "Visa reports its transactional empire...")
  const p3Min = Math.max(phase2Start + 90, Math.round(durationInFrames * 0.38))
  const p3WindowMax = Math.round(durationInFrames * 0.78)
  const companyBSentence = findSentenceInWindow(sentences, p3Min, p3WindowMax, (s) =>
    isCompanyLeadInSentence(s.text, proseNamesB, proseNamesA),
  )
  const beatB = beats.find(
    (bt) =>
      (bt.focusTarget ?? '').includes('ticker_b') &&
      bt.localFrom >= phase2Start + 90,
  )
  const prevBeatBSentence = beatB
    ? sentences.find(
        (s) =>
          s.startFrame >= p3Min &&
          s.startFrame <= beatB.localFrom &&
          beatB.localFrom - s.startFrame <= 300 &&
          isCompanyLeadInSentence(s.text, proseNamesB, proseNamesA),
      )
    : undefined

  const cueB = findPhraseFrame({
    wordTimings,
    scriptText,
    phrases: [
      ...proseNamesB.map((n) => `${n} reports`),
      ...proseNamesB.map((n) => `contrast that with ${n}`),
      ...proseNamesB.map((n) => `now look at ${n}`),
      ...proseNamesB.map((n) => `turn to ${n}`),
      ...proseNamesB.map((n) => `meanwhile ${n}`),
      ...b.businessModel.segments.slice(0, 1).map((s) => s.name),
    ],
    durationInFrames,
    tempo,
    minFrame: p3Min,
    maxFrame: p3WindowMax,
  })
  const rawPhase3 =
    earliestFrame([
      companyBSentence?.startFrame,
      prevBeatBSentence?.startFrame,
      cueB,
      beatB?.localFrom,
    ]) ?? Math.round(durationInFrames * 0.58)
  const phase3Start = Math.max(
    phase2Start + 120,
    Math.min(Math.round(durationInFrames * 0.76), rawPhase3),
  )

  // Phase 4 Start (Side-by-Side + Transition Question): letzte ~11–14 Sek. oder ab Übergangsfrage
  const p4Min = Math.max(phase3Start + 90, Math.round(durationInFrames * 0.76))
  const p4Max = Math.max(phase3Start + 120, durationInFrames - 60)
  const bridgeBeat = beats.find(
    (bt) =>
      (bt.focusTarget ?? '').includes('bridge') ||
      (bt.focusTarget ?? '').includes('question'),
  )
  const questionSentence = [...sentences]
    .reverse()
    .find((s) => s.startFrame >= p4Min && s.startFrame <= p4Max && s.text.trim().endsWith('?'))
  const questionText = extractCh02TransitionQuestion(scriptText)
  const questionPrefix = questionText.split(/\s+/).slice(0, 4).join(' ')
  const cueQ = findPhraseFrame({
    wordTimings,
    scriptText,
    phrases: [questionPrefix],
    durationInFrames,
    tempo,
    minFrame: p4Min,
    maxFrame: Math.max(phase3Start + 120, durationInFrames - 90),
  })
  const defaultPhase4 = Math.max(phase3Start + 120, durationInFrames - Math.round(13 * DUEL_FPS))
  const rawPhase4 =
    earliestFrame([questionSentence?.startFrame, cueQ, bridgeBeat?.localFrom]) ?? defaultPhase4
  const phase4Start = Math.max(
    phase3Start + 90,
    Math.min(durationInFrames - 90, rawPhase4),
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

  // Filing & Trade-Off A
  const filingWinMinA = Math.min(phase3Start - 45, phase2Start + 20)
  const filingWinMaxA = Math.max(filingWinMinA, phase3Start - 40)
  const filingSentA = findSentenceInWindow(sentences, filingWinMinA, filingWinMaxA, (s) =>
    FILING_SENT_RE.test(s.text),
  )
  const filingBeatA = beats.find(
    (bt) => bt.focusTarget === 'filing_a' && bt.localFrom >= phase2Start && bt.localFrom < phase3Start,
  )
  const cueFilingA = findPhraseFrame({
    wordTimings,
    scriptText,
    phrases: ['key filing insight', 'filing insight', 'earnings call', '10-K'],
    durationInFrames,
    tempo,
    minFrame: filingWinMinA,
    maxFrame: filingWinMaxA,
  })
  const rawFilingA =
    earliestFrame([filingSentA?.startFrame, filingBeatA?.localFrom, cueFilingA]) ??
    phase2Start + Math.round((phase3Start - phase2Start) * 0.56)
  const filingStartA = Math.max(filingWinMinA, Math.min(filingWinMaxA, rawFilingA))

  const tradeoffWinMinA = Math.min(phase3Start - 30, phase2Start + 35)
  const tradeoffWinMaxA = Math.max(tradeoffWinMinA, phase3Start - 30)
  const tradeoffSentA = findSentenceInWindow(sentences, tradeoffWinMinA, tradeoffWinMaxA, (s) =>
    TRADEOFF_SENT_RE.test(s.text),
  )
  const tradeoffBeatA = beats.find(
    (bt) => (bt.focusTarget ?? '').includes('tradeoff') && bt.localFrom >= phase2Start && bt.localFrom < phase3Start,
  )
  const cueTradeoffA = findPhraseFrame({
    wordTimings,
    scriptText,
    phrases: ['on one hand', 'trade-off', 'trade off'],
    durationInFrames,
    tempo,
    minFrame: tradeoffWinMinA,
    maxFrame: tradeoffWinMaxA,
  })
  const rawTradeoffA =
    earliestFrame([tradeoffSentA?.startFrame, tradeoffBeatA?.localFrom, cueTradeoffA]) ??
    phase2Start + Math.round((phase3Start - phase2Start) * 0.72)
  const tradeoffStartA = Math.max(tradeoffWinMinA, Math.min(tradeoffWinMaxA, rawTradeoffA))

  // Filing & Trade-Off B
  const filingWinMinB = Math.min(phase4Start - 45, phase3Start + 20)
  const filingWinMaxB = Math.max(filingWinMinB, phase4Start - 40)
  const filingSentB = findSentenceInWindow(sentences, filingWinMinB, filingWinMaxB, (s) =>
    FILING_SENT_RE.test(s.text),
  )
  const filingBeatB = beats.find(
    (bt) => bt.focusTarget === 'filing_b' && bt.localFrom >= phase3Start && bt.localFrom < phase4Start,
  )
  const cueFilingB = findPhraseFrame({
    wordTimings,
    scriptText,
    phrases: ['earnings call', 'first quarter', 'Q1 2026', 'filing insight', 'fiscal 2025'],
    durationInFrames,
    tempo,
    minFrame: filingWinMinB,
    maxFrame: filingWinMaxB,
  })
  const rawFilingB =
    earliestFrame([filingSentB?.startFrame, filingBeatB?.localFrom, cueFilingB]) ??
    phase3Start + Math.round((phase4Start - phase3Start) * 0.54)
  const filingStartB = Math.max(filingWinMinB, Math.min(filingWinMaxB, rawFilingB))

  const tradeoffWinMinB = Math.min(phase4Start - 30, phase3Start + 35)
  const tradeoffWinMaxB = Math.max(tradeoffWinMinB, phase4Start - 30)
  const tradeoffSentB = findSentenceInWindow(sentences, tradeoffWinMinB, tradeoffWinMaxB, (s) =>
    TRADEOFF_SENT_RE.test(s.text),
  )
  const tradeoffBeatB = beats.find(
    (bt) => (bt.focusTarget ?? '').includes('tradeoff') && bt.localFrom >= phase3Start && bt.localFrom < phase4Start,
  )
  const cueTradeoffB = findPhraseFrame({
    wordTimings,
    scriptText,
    phrases: ['on one hand', 'trade-off', 'trade off'],
    durationInFrames,
    tempo,
    minFrame: tradeoffWinMinB,
    maxFrame: tradeoffWinMaxB,
  })
  const rawTradeoffB =
    earliestFrame([tradeoffSentB?.startFrame, tradeoffBeatB?.localFrom, cueTradeoffB]) ??
    phase3Start + Math.round((phase4Start - phase3Start) * 0.72)
  const tradeoffStartB = Math.max(tradeoffWinMinB, Math.min(tradeoffWinMaxB, rawTradeoffB))

  // Slice-Texte für Company A / B zur exakten Zuordnung des "on one hand / on the other hand"-Trade-offs
  const splitSentenceB = companyBSentence ?? sentences.find((s) => s.startFrame >= phase3Start)
  const splitIdxB = splitSentenceB
    ? splitSentenceB.startChar
    : scriptText.length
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
  const safeP1Max = Math.max(36, phase2Start - 12)
  const flowCue1 = Math.min(
    safeP1Max - 12,
    findPhraseFrame({
      wordTimings,
      scriptText,
      phrases: ['network rail', 'tollbooth', 'every swipe', 'collects a toll', 'between'],
      durationInFrames,
      tempo,
      minFrame: Math.round(phase2Start * 0.14),
      maxFrame: Math.round(phase2Start * 0.56),
    }) ?? Math.round(phase2Start * 0.24),
  )
  const flowCue2 = Math.min(
    safeP1Max - 6,
    findPhraseFrame({
      wordTimings,
      scriptText,
      phrases: ['merchant', 'issuing bank', 'acquiring bank', 'settlement'],
      durationInFrames,
      tempo,
      minFrame: Math.min(safeP1Max - 8, Math.max(flowCue1 + 12, Math.round(phase2Start * 0.40))),
      maxFrame: Math.round(phase2Start * 0.78),
    }) ?? Math.max(flowCue1 + 12, Math.round(phase2Start * 0.48)),
  )
  const flowCue3 = Math.min(
    safeP1Max,
    findPhraseFrame({
      wordTimings,
      scriptText,
      phrases: ['credit risk', 'never take', 'balance sheet', 'zero consumer'],
      durationInFrames,
      tempo,
      minFrame: Math.min(safeP1Max, Math.max(flowCue2 + 10, Math.round(phase2Start * 0.62))),
      maxFrame: safeP1Max,
    }) ?? Math.min(safeP1Max, Math.max(flowCue2 + 10, Math.round(phase2Start * 0.72))),
  )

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
