/**
 * Reine Kontext-Extraktoren, Headline-Validierung, Fallback-Konzepte und Markdown-Formatter
 * für die Post-Production-Thumbnail-Pipeline. Browser- & Test-sicher (kein `server-only`, kein `node:*`).
 */
import type { DuelVideoPlan } from '@/lib/youtube/duel/duel-types'
import type { EarningsVideoPlan } from '@/lib/youtube/earnings/earnings-types'
import type { VideoPlan } from '@/lib/youtube/longform-v2/types'
import type { LongformProjektZustand } from '@/lib/youtube/longform/longform-types'
import { bereinigeDisplayText } from '@/lib/youtube/longform-v2/tts-sanitizer'
import {
  THUMBNAIL_TITEL_MAX_ZEICHEN,
  THUMBNAIL_TITEL_MIN_ZEICHEN,
  type ThumbnailArtefakt,
  type ThumbnailEmpfehlung,
  type ThumbnailKontext,
  type ThumbnailKonzept,
  type ThumbnailVarianteId,
} from '@/lib/youtube/thumbnails/thumbnail-types'

const VERBOTENE_TITEL_MUSTER =
  /\b(?:ceo\s+secret|insider\s+secret|100x|to\s+the\s+moon|guaranteed|ebitda\s+bridge|wacc\s+spread|secret\s+sauce|get\s+rich)\b/i

const DANGLING_END_WORDS = new Set(['the', 'a', 'an', 'of', 'at', 'to', 'for', 'in', 'on', 'by', 'and', 'or', 'is', 'are', 'with'])

function bereinigeFirmennameFuerTitel(raw: string, fallbackTicker: string): string {
  const cleaned = raw
    .replace(/\.(?:com|io|ai|org|net|co)\b/gi, '')
    .replace(/\b(?:Class\s+[A-Z]|Series\s+[A-Z])\b/gi, '')
    .replace(/[,\s]+(?:Inc\.?|Incorporated|Corp\.?|Corporation|Ltd\.?|Limited|PLC|N\.V\.|S\.A\.|SE|AG|Holdings?|Group|Company|Co\.?)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned || fallbackTicker
}

/**
 * Exakter Small-Channel SEO-Anker für den Titelbeginn:
 * - Einzelaktie & Earnings: `[Company] Stock Analysis: `
 * - Aktienduell: `[CompanyA] vs [CompanyB] Stock Analysis: ` (bzw. Ticker bei sehr langen Namen)
 */
export function baueSeoTitelPraefix(kontext: ThumbnailKontext): string {
  const nameA = bereinigeFirmennameFuerTitel(kontext.companyName, kontext.ticker)
  if (kontext.modus === 'aktienduell' && kontext.tickerB) {
    const nameB = bereinigeFirmennameFuerTitel(kontext.companyNameB || kontext.tickerB, kontext.tickerB)
    const pairNames = `${nameA} vs ${nameB}`
    const label = pairNames.length <= 24 ? pairNames : `${kontext.ticker} vs ${kontext.tickerB}`
    return `${label} Stock Analysis: `
  }
  return `${nameA} Stock Analysis: `
}

function kuerzeAufWortgrenze(suffix: string, maxLen: number): string {
  const clean = suffix.replace(/\s+/g, ' ').trim()
  if (clean.length <= maxLen) return clean
  const warFrage = clean.endsWith('?')
  const budget = warFrage ? Math.max(8, maxLen - 1) : Math.max(8, maxLen)
  const words = clean.replace(/[?]+$/, '').split(' ').filter(Boolean)
  const out: string[] = []
  for (const w of words) {
    const next = out.length ? `${out.join(' ')} ${w}` : w
    if (next.length > budget) break
    out.push(w)
  }
  while (out.length > 1 && DANGLING_END_WORDS.has(out[out.length - 1]!.toLowerCase().replace(/[^a-z]/g, ''))) {
    out.pop()
  }
  const base = out.join(' ').replace(/[,;:\-—]+$/, '').trim()
  return warFrage && base ? `${base}?` : base
}

function entferneTitelPraefix(raw: string, kontext: ThumbnailKontext): string {
  const nameA = bereinigeFirmennameFuerTitel(kontext.companyName, kontext.ticker)
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  let s = raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/^["""'']|["""'']$/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  const exactPrefix = baueSeoTitelPraefix(kontext)
  if (s.toLowerCase().startsWith(exactPrefix.trim().toLowerCase())) {
    s = s.slice(exactPrefix.trim().length).replace(/^[\s:\-—]+/, '').trim()
  } else {
    s = s.replace(
      new RegExp(
        `^(?:${esc(nameA)}|${esc(kontext.ticker)})(?:\\s*\\(${esc(kontext.ticker)}\\))?(?:\\s+vs\\.?\\s+[A-Za-z0-9.&\\s()-]{1,28})?\\s+stock\\s+analysis\\s*[:\\-—]?\\s*`,
        'i',
      ),
      '',
    )
  }
  return s.replace(/^[:\-—\s]+/, '').trim()
}

function wiederholtHeadlineImTitelSuffix(headline: string, suffix: string): boolean {
  const hClean = headline.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim()
  const sClean = suffix.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!hClean || !sClean) return false
  if (sClean.includes(hClean) && hClean.split(' ').length >= 2) return true
  return wiederholtVideotitel(headline, suffix)
}

/**
 * Erzwingt deterministisch:
 * 1. Exaktes SEO-Präfix `[Company] Stock Analysis: `
 * 2. Ziel-Länge 50 bis max. 70 Zeichen (Smartphone-Schutz)
 * 3. Kein 1:1-Wiederholen des Thumbnail-Texts
 */
export function normalisiereSeoYoutubeTitel(
  rawTitle: string,
  kontext: ThumbnailKontext,
  headline: string,
  fallbackSuffix: string,
): string {
  const prefix = baueSeoTitelPraefix(kontext)
  const maxSuffix = Math.max(12, THUMBNAIL_TITEL_MAX_ZEICHEN - prefix.length)
  const minSuffix = Math.max(0, THUMBNAIL_TITEL_MIN_ZEICHEN - prefix.length)

  let suffix = entferneTitelPraefix(rawTitle || '', kontext)
  if (!suffix || wiederholtHeadlineImTitelSuffix(headline, suffix) || VERBOTENE_TITEL_MUSTER.test(suffix)) {
    suffix = fallbackSuffix
  }
  suffix = kuerzeAufWortgrenze(suffix, maxSuffix)

  if (suffix.length < minSuffix || wiederholtHeadlineImTitelSuffix(headline, suffix)) {
    const fb = kuerzeAufWortgrenze(fallbackSuffix, maxSuffix)
    if (fb.length >= suffix.length || wiederholtHeadlineImTitelSuffix(headline, suffix)) {
      suffix = fb
    }
  }

  return `${prefix}${suffix}`.slice(0, THUMBNAIL_TITEL_MAX_ZEICHEN).trimEnd()
}

export function pruefeSeoTitelRegeln(
  titel: string,
  kontext: ThumbnailKontext,
  headline: string,
): { ok: boolean; zeichen: number; fehler: string[] } {
  const fehler: string[] = []
  const prefix = baueSeoTitelPraefix(kontext)
  const zeichen = titel.length

  if (!titel.startsWith(prefix)) {
    fehler.push(`Titel muss exakt mit "${prefix}" beginnen.`)
  }
  if (zeichen > THUMBNAIL_TITEL_MAX_ZEICHEN) {
    fehler.push(`Titel zu lang (${zeichen} Zeichen, max. ${THUMBNAIL_TITEL_MAX_ZEICHEN}).`)
  }
  if (prefix.length <= 48 && zeichen < THUMBNAIL_TITEL_MIN_ZEICHEN) {
    fehler.push(`Titel zu kurz (${zeichen} Zeichen, Ziel ${THUMBNAIL_TITEL_MIN_ZEICHEN}–${THUMBNAIL_TITEL_MAX_ZEICHEN}).`)
  }
  const suffix = titel.startsWith(prefix) ? titel.slice(prefix.length) : titel
  if (wiederholtHeadlineImTitelSuffix(headline, suffix)) {
    fehler.push('Titel wiederholt den Thumbnail-Text 1:1.')
  }
  if (VERBOTENE_TITEL_MUSTER.test(titel)) {
    fehler.push('Titel enthält vage Insider-/Jargon-/Clickbait-Phrase.')
  }

  return { ok: fehler.length === 0, zeichen, fehler }
}

/** Wählt aus einer Kandidatenliste den ersten Suffix, der sauber in 50–70 Zeichen passt und die Headline nicht doppelt. */
export function waehleBestenSeoSuffix(
  kandidaten: readonly string[],
  kontext: ThumbnailKontext,
  headline: string,
): string {
  const prefix = baueSeoTitelPraefix(kontext)
  const minSuf = Math.max(0, THUMBNAIL_TITEL_MIN_ZEICHEN - prefix.length)
  const maxSuf = Math.max(12, THUMBNAIL_TITEL_MAX_ZEICHEN - prefix.length)
  for (const k of kandidaten) {
    const clean = k.trim()
    if (clean.length >= minSuf && clean.length <= maxSuf && !wiederholtHeadlineImTitelSuffix(headline, clean)) {
      return clean
    }
  }
  return kuerzeAufWortgrenze(kandidaten[0] ?? 'Full Thesis & Valuation', maxSuf)
}

const TITLE_STOPWORDS = new Set([
  'the', 'a', 'an', 'of', 'for', 'to', 'in', 'on', 'at', 'is', 'are', 'and', 'or', 'vs', 'versus',
  'with', 'by', 'from', 'as', 'your', 'our', 'this', 'that', 'it', 'its', 'why', 'what', 'how',
  'stock', 'analysis', 'deep', 'dive', 'earnings', 'full', 'report', 'update',
])

function trimmeSauber(raw: string, maxLen: number): string {
  const s = raw.replace(/\s+/g, ' ').trim()
  if (s.length <= maxLen) return s
  return `${s.slice(0, maxLen - 1).trimEnd()}…`
}

function ersteSaetze(text: string | undefined | null, anzahl = 2): string {
  if (!text) return ''
  const clean = bereinigeDisplayText(text).replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  const parts = clean.split(/(?<=[.!?])\s+/).filter(Boolean)
  return parts.slice(0, anzahl).join(' ')
}

function contentWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9%$€£+\-/.]+/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^[.,!?;:'"()]+|[.,!?;:'"()]+$/g, ''))
    .filter((w) => w.length >= 2 && !TITLE_STOPWORDS.has(w))
}

/**
 * Erkennt, ob eine Thumbnail-Headline den Videotitel praktisch wiederholt
 * (gleiche 3-Wort-Sequenz oder >=75 % Überschneidung wichtiger Inhaltswörter).
 */
export function wiederholtVideotitel(headline: string, videoTitle: string): boolean {
  const hClean = headline.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim()
  const tClean = videoTitle.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!hClean || !tClean) return false

  if (hClean === tClean) return true
  const hWordsAll = hClean.split(' ').filter(Boolean)
  if (hWordsAll.length >= 3 && tClean.includes(hClean)) return true

  const hWords = contentWords(headline)
  const tSet = new Set(contentWords(videoTitle))
  if (hWords.length === 0) return false
  const overlap = hWords.filter((w) => tSet.has(w)).length
  return hWords.length >= 2 && overlap / hWords.length >= 0.75
}

export function normalisiereThumbnailHeadline(raw: string, videoTitle: string, fallback: string): string {
  const clean = (raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/["""'''`*_#]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  const woerter = clean.split(' ').filter(Boolean).slice(0, 4)
  let candidate = woerter
    .join(' ')
    .replace(/[,.;:]+$/g, '')
    .trim()
    .toUpperCase()

  if (!candidate || candidate.length < 2 || wiederholtVideotitel(candidate, videoTitle)) {
    return fallback.trim().toUpperCase()
  }
  return candidate
}

export function pruefeThumbnailTextRegeln(
  headline: string,
  videoTitle: string,
): { ok: boolean; wortAnzahl: number; fehler: string[] } {
  const fehler: string[] = []
  const clean = headline.trim().replace(/\s+/g, ' ')
  const woerter = clean ? clean.split(' ') : []
  const wortAnzahl = woerter.length

  if (wortAnzahl === 0) {
    fehler.push('Headline ist leer.')
  } else if (wortAnzahl > 4) {
    fehler.push(`Headline zu lang (${wortAnzahl} Wörter, max. 4 Wörter erlaubt).`)
  }
  if (clean.length > 26) {
    fehler.push(`Headline hat ${clean.length} Zeichen (empfohlen <= 26 für 160x90px Handy-Lesbarkeit).`)
  }
  if (wiederholtVideotitel(clean, videoTitle)) {
    fehler.push('Headline wiederholt den Videotitel statt ihn emotional/numerisch zu ergänzen.')
  }

  return { ok: fehler.length === 0, wortAnzahl, fehler }
}

/** 1. Extrahiert Thumbnail-Kontext aus dem V2 High-End VideoPlan. */
export function extrahiereThumbnailKontextAusV2Plan(
  plan: VideoPlan,
  logoPathOrUrl?: string | null,
): ThumbnailKontext {
  const ch1 = plan.data.chapter1
  const ch3 = plan.data.chapter3
  const ch6 = plan.data.chapter6
  const ch7 = plan.data.chapter7
  const ddPct = ch1.maxDrawdown?.pct ?? null
  const topValMetric = ch6.metrics
    .slice()
    .sort((a, b) => Math.abs(b.deltaVsAvgPct ?? 0) - Math.abs(a.deltaVsAvgPct ?? 0))[0]

  let strongestAnchorMetric = `${ch3.averageScore.toFixed(1).replace(/\.0$/, '')}/10 MOAT`
  if (ddPct != null && ddPct <= -25) {
    strongestAnchorMetric = `${ddPct.toFixed(1)}%`
  } else if (topValMetric?.deltaVsAvgPct != null && Math.abs(topValMetric.deltaVsAvgPct) >= 12) {
    const sign = topValMetric.deltaVsAvgPct > 0 ? '+' : ''
    strongestAnchorMetric = `${sign}${topValMetric.deltaVsAvgPct.toFixed(0)}% VS AVG`
  }

  const hookFirst = ersteSaetze(plan.chapters[0]?.displayText ?? plan.chapters[0]?.scriptText, 2)
  const conflict =
    trimmeSauber(plan.openLoopQuestion || hookFirst || `${plan.companyName} quality vs. valuation`, 220)
  const az = ch7.actionZone
  const verdictSummary = trimmeSauber(
    `${az.verdict} — ${ch3.verdict} Moat (${ch3.averageScore}/10), Scorecard ${ch7.scorecard.total}/40, Buy Zone ${plan.data.currency === 'EUR' ? '€' : '$'}${az.targetZoneLow}–${az.targetZoneHigh} vs ${plan.data.currency === 'EUR' ? '€' : '$'}${az.currentPrice}`,
    220,
  )

  return {
    modus: 'aktienanalyse',
    companyName: plan.companyName,
    ticker: plan.ticker,
    videoTitle: plan.youtubeMeta.title || `${plan.companyName} (${plan.ticker}) Stock Analysis`,
    centralConflict: conflict,
    strongestAnchorMetric,
    verdictSummary,
    hookText: hookFirst,
    sector: plan.data.sector ?? null,
    industry: plan.data.industry ?? null,
    logoPathOrUrl: logoPathOrUrl ?? plan.logoUrl ?? null,
  }
}

/** 2. Extrahiert Thumbnail-Kontext aus dem LongformProjektZustand (Agent-Worker & Cloud-Runner). */
export function extrahiereThumbnailKontextAusLongformZustand(
  z: LongformProjektZustand,
  titel: string,
  logoPathOrUrl?: string | null,
): ThumbnailKontext {
  const fb = z.faktenblatt
  const dd = fb.chart?.drawdown?.pct ?? null
  const valAbstand = fb.fakten.find((f) => f.id === 'val.fwd_ev_ebitda_abstand')?.wert ?? null
  const moatScore = fb.moat?.score ?? null

  let strongestAnchorMetric = moatScore != null ? `${moatScore.toFixed(1).replace(/\.0$/, '')}/10 MOAT` : `$${fb.ticker}`
  if (dd != null && dd <= -25) {
    strongestAnchorMetric = `${dd.toFixed(1)}%`
  } else if (valAbstand != null && Math.abs(valAbstand) >= 12) {
    strongestAnchorMetric = `${valAbstand > 0 ? '+' : ''}${Math.round(valAbstand)}% VS 10Y`
  }

  const ch1Text = (z.skript?.abschnitte.find((a) => a.id === 'chart10k')?.saetze ?? [])
    .slice(0, 2)
    .map((s) => bereinigeDisplayText(s.displayText ?? s.text))
    .join(' ')

  const conflict = trimmeSauber(
    z.skript?.leitfrage || z.thema || ch1Text || `${fb.firmenname} quality vs. valuation risk`,
    220,
  )
  const fazitFakt = fb.fakten.find((f) => f.id === 'fazit.urteil')?.text ?? ''
  const verdictSummary = trimmeSauber(
    fazitFakt || `${fb.moat?.urteil ?? 'Quality'} Moat${moatScore != null ? ` (${moatScore}/10)` : ''} — ${fb.ticker} deep-dive verdict`,
    220,
  )

  return {
    modus: 'aktienanalyse',
    companyName: fb.firmenname || fb.ticker,
    ticker: fb.ticker,
    videoTitle: titel || `${fb.firmenname} (${fb.ticker}) Stock Analysis`,
    centralConflict: conflict,
    strongestAnchorMetric,
    verdictSummary,
    hookText: ch1Text,
    sector: fb.sektor ?? null,
    industry: fb.branche ?? null,
    logoPathOrUrl: logoPathOrUrl ?? fb.logoUrl ?? null,
  }
}

/** 3. Extrahiert Thumbnail-Kontext aus dem DuelVideoPlan (Aktienduell). */
export function extrahiereThumbnailKontextAusDuelPlan(plan: DuelVideoPlan): ThumbnailKontext {
  const cmp = plan.comparison
  const scA = cmp.companyA.scorecard100.total
  const scB = cmp.companyB.scorecard100.total
  const strongestAnchorMetric = `${scA} VS ${scB}`
  const hookFirst = ersteSaetze(plan.chapters[0]?.scriptText, 2)
  const conflict = trimmeSauber(
    plan.openLoopQuestion || hookFirst || `${plan.companyAName} vs. ${plan.companyBName}: which compounds faster from here?`,
    220,
  )
  const winnerLabel = cmp.winnerTicker === 'TIE' ? `Exact tie (${scA} vs ${scB}/100)` : `${cmp.winnerTicker} leads (${scA} vs ${scB}/100)`

  return {
    modus: 'aktienduell',
    companyName: plan.companyAName,
    ticker: plan.tickerA,
    companyNameB: plan.companyBName,
    tickerB: plan.tickerB,
    videoTitle: plan.youtubeMeta.title || `${plan.tickerA} vs ${plan.tickerB}: Stock Duel`,
    titleOptions: plan.youtubeMeta.titleOptions,
    centralConflict: conflict,
    strongestAnchorMetric,
    verdictSummary: trimmeSauber(`${winnerLabel} — ${cmp.competitiveOverlapNote}`, 220),
    hookText: hookFirst,
    sector: cmp.companyA.sector || cmp.companyB.sector || null,
    industry: cmp.companyA.industry || cmp.companyB.industry || null,
    logoPathOrUrl: cmp.companyA.logoUrl ?? null,
    logoPathOrUrlB: cmp.companyB.logoUrl ?? null,
  }
}

/** 4. Extrahiert Thumbnail-Kontext aus dem EarningsVideoPlan (Quarterly Earnings). */
export function extrahiereThumbnailKontextAusEarningsPlan(plan: EarningsVideoPlan): ThumbnailKontext {
  const ex = plan.extraction
  const react = ex.stockReactionPct
  let strongestAnchorMetric = plan.quarterLabel
  if (react != null && Number.isFinite(react)) {
    strongestAnchorMetric = `${react > 0 ? '+' : ''}${react.toFixed(1)}%`
  } else {
    const bigSurprise = ex.headlineMetrics.find((m) => m.deltaDisplay)
    if (bigSurprise?.deltaDisplay) strongestAnchorMetric = bigSurprise.deltaDisplay
  }

  const hookFirst = ersteSaetze(plan.chapters[0]?.scriptText, 2)
  const conflict = trimmeSauber(plan.verdictHeadline || hookFirst || ex.stockReactionSummary, 220)
  const verdict = ex.guidance.guidanceVerdict ?? ex.guidance.direction

  return {
    modus: 'quarterly_earnings',
    companyName: plan.companyName,
    ticker: plan.ticker,
    quarterLabel: plan.quarterLabel,
    videoTitle: plan.youtubeMeta.title || `${plan.companyName} (${plan.ticker}) ${plan.quarterLabel} Earnings`,
    titleOptions: plan.youtubeMeta.titleOptions,
    centralConflict: conflict,
    strongestAnchorMetric,
    verdictSummary: trimmeSauber(`${verdict} — ${ex.guidance.summaryNote}`, 220),
    hookText: hookFirst,
    sector: ex.sector ?? null,
    industry: null,
    logoPathOrUrl: plan.logoUrl ?? null,
  }
}

/** Deterministische, kontraststarke Fallback-Konzepte A/B/C inkl. Small-Channel SEO-Titel (50–70 Zeichen). */
export function baueFallbackKonzepte(kontext: ThumbnailKontext): [ThumbnailKonzept, ThumbnailKonzept, ThumbnailKonzept] {
  const isNegativeAnchor = kontext.strongestAnchorMetric.startsWith('-')
  const isDuel = kontext.modus === 'aktienduell'
  const isEarnings = kontext.modus === 'quarterly_earnings'

  const headlineA = normalisiereThumbnailHeadline(
    isNegativeAnchor
      ? `${kontext.strongestAnchorMetric} TRAP?`
      : isDuel
        ? 'BIGGEST RISK?'
        : isEarnings
          ? 'HIDDEN FLAW?'
          : 'DEAD MONEY?',
    kontext.videoTitle,
    isNegativeAnchor ? 'BIG TRAP?' : 'REAL RISK?',
  )
  const headlineB = normalisiereThumbnailHeadline(
    isDuel ? 'WHO WINS?' : isEarnings ? 'WAIT OR BUY?' : 'GIFT OR TRAP?',
    kontext.videoTitle,
    'STILL A BUY?',
  )
  const headlineC = normalisiereThumbnailHeadline(
    isDuel ? 'CLEAR EDGE' : isEarnings ? 'REAL VERDICT' : 'FAIR PRICE?',
    kontext.videoTitle,
    'WORTH IT?',
  )

  const suffixA = waehleBestenSeoSuffix(
    isDuel
      ? [
          'The Hidden Risk Dividing Both Rivals',
          'Which Business Breaks First Under Pressure?',
          'The Risk Nobody Talks About',
        ]
      : isEarnings
        ? [
            'The Risk Investors Missed After Hours',
            'Why This Quarter Raised a Red Flag',
            'The Number Nobody Talks About',
          ]
        : [
            'The Risk Nobody Talks About Today',
            'Why This Compounder Might Be a Trap',
            'The Real Risk Behind the Valuation',
            'Why Patience May Pay Off First',
          ],
    kontext,
    headlineA,
  )
  const suffixB = waehleBestenSeoSuffix(
    isDuel
      ? [
          'Which Rival Wins the Next 5 Years?',
          'Better Value or Better Moat Today?',
          'Quality vs Price: Who Wins?',
        ]
      : isEarnings
        ? [
            'Still a Buy After This Report?',
            'Breakout Quarter or Value Trap?',
            'Gift or Trap at This Price?',
          ]
        : [
            "Still a Buy at Today's Price?",
            "Gift or Trap at Today's Price?",
            'Quality Compounder or Valuation Trap?',
            'Worth Buying After the Drop?',
          ],
    kontext,
    headlineB,
  )
  const suffixC = waehleBestenSeoSuffix(
    isDuel
      ? [
          'What the Cash Flow Really Reveals',
          'The 100-Point Fundamental Verdict',
          'Where the Real Edge Hides',
        ]
      : isEarnings
        ? [
            'What the Cash Flow Really Says',
            'Great Quarter, Demanding Price?',
            'The Honest Fundamental Verdict',
          ]
        : [
            'Great Business, Brutal Valuation?',
            'What the Cash Flow Really Says',
            'Elite Moat, Steep Price Tag?',
            'What Long-Term Numbers Show',
          ],
    kontext,
    headlineC,
  )

  const altTitleA = normalisiereSeoYoutubeTitel(suffixA, kontext, headlineA, suffixA)
  const altTitleB = normalisiereSeoYoutubeTitel(suffixB, kontext, headlineB, suffixB)
  const altTitleC = normalisiereSeoYoutubeTitel(suffixC, kontext, headlineC, suffixC)

  return [
    {
      variante: 'A',
      psychologie: 'konflikt_schmerz',
      headline: headlineA,
      subBadge: kontext.strongestAnchorMetric,
      accentColor: '#EF4444',
      visualCue: 'crash_arrow',
      imagePrompt: `Dramatic dark institutional financial backdrop for ${kontext.companyName}, moody obsidian charcoal and deep crimson rim lighting on the right side, shattered subtle glass abstraction symbolizing market downside risk, wide negative space on the left for text`,
      recommendedTitle: altTitleA,
      rationale: 'Nutzt Verlustaversion und hohen Rot/Dunkel-Kontrast für maximalen Scroll-Stopp im Feed.',
    },
    {
      variante: 'B',
      psychologie: 'neugier_luecke',
      headline: headlineB,
      subBadge: isDuel ? `${kontext.ticker} vs ${kontext.tickerB}` : kontext.quarterLabel || `$${kontext.ticker}`,
      accentColor: '#F59E0B',
      visualCue: 'split_question',
      imagePrompt: `Minimalist dark cinematic editorial scene representing a high-stakes financial choice for ${kontext.companyName}, deep slate background with warm gold and cool twilight rim light on the right, clean abstract architectural balance, uncluttered left side`,
      recommendedTitle: altTitleB,
      rationale: 'Erzeugt eine sofortige Neugier-Lücke ohne die Antwort zu spoilern.',
    },
    {
      variante: 'C',
      psychologie: 'kuehnes_urteil',
      headline: headlineC,
      subBadge: kontext.strongestAnchorMetric,
      accentColor: '#10B981',
      visualCue: isNegativeAnchor ? 'gauge_arc' : 'verdict_bar',
      imagePrompt: `Sleek institutional Bloomberg-style dark anthracite studio backdrop with subtle emerald green architectural glow on the upper right, refined geometric depth, ultra-clean uncluttered composition leaving left and bottom-right empty`,
      recommendedTitle: altTitleC,
      rationale: 'Autoritativer, ruhiger Qualitäts-Look, der sich sauber von reißerischen Thumbnails abhebt.',
    },
  ]
}

const PSYCHOLOGIE_LABEL: Record<ThumbnailKonzept['psychologie'], string> = {
  konflikt_schmerz: 'Konflikt / Schmerz (Loss Aversion)',
  neugier_luecke: 'Harte Frage / Neugier-Lücke (Curiosity Gap)',
  kuehnes_urteil: 'Kühnes Urteil / Autorität (Clean Quality-Look)',
}

export function formatiereThumbnailEmpfehlungMarkdown(
  kontext: ThumbnailKontext,
  artefakte: ThumbnailArtefakt[],
  empfehlung: ThumbnailEmpfehlung,
): string {
  const byVar = new Map<ThumbnailVarianteId, ThumbnailArtefakt>(artefakte.map((a) => [a.variante, a]))
  const titelZeile =
    kontext.modus === 'aktienduell'
      ? `${kontext.companyName} (${kontext.ticker}) vs. ${kontext.companyNameB ?? ''} (${kontext.tickerB ?? ''})`
      : kontext.modus === 'quarterly_earnings'
        ? `${kontext.companyName} (${kontext.ticker}) — ${kontext.quarterLabel ?? 'Earnings'}`
        : `${kontext.companyName} (${kontext.ticker})`

  const pairRows = empfehlung.bewertungen.map((b) => {
    const art = byVar.get(b.variante)
    const status =
      b.variante === empfehlung.gewinner
        ? '**GEWINNER**'
        : b.variante === empfehlung.abTestZweitVariante
          ? 'A/B-Test'
          : 'Reserve'
    return `| **${b.variante}+${b.variante}** (${status}) | \`${art?.konzept.headline ?? '—'}\` | ${b.recommendedTitle} | **${b.recommendedTitle.length} Zeichen** | **${b.score.toFixed(1).replace(/\.0$/, '')}/10** |`
  })

  const variantenBloecke = empfehlung.bewertungen.map((b) => {
    const art = byVar.get(b.variante)
    const sizeKb = art ? (art.bytes / 1024).toFixed(0) : '?'
    const psych = art ? PSYCHOLOGIE_LABEL[art.konzept.psychologie] : b.variante
    const badge =
      b.variante === empfehlung.gewinner
        ? ' **[GEWINNER — ZUERST ONLINE]**'
        : b.variante === empfehlung.abTestZweitVariante
          ? ' **[A/B-TEST ZWEIT-PAKET]**'
          : ''

    return [
      `### Paket ${b.variante}+${b.variante} — ${psych}${badge}`,
      `- **Score:** **${b.score.toFixed(1).replace(/\.0$/, '')}/10** (CTR: ${b.ctrPotenzial}/10 · Mobile 160×90: ${b.mobileLesbarkeit}/10 · Feed-Kontrast: ${b.feedKontrast}/10 · Hook-Passung: ${b.hookPassung}/10)`,
      `- **Thumbnail-Text:** \`${art?.konzept.headline ?? '—'}\`${art?.konzept.subBadge ? ` · Badge: \`${art.konzept.subBadge}\`` : ''}`,
      `- **Empfohlener SEO-Videotitel (${b.recommendedTitle.length} Zeichen):** ${b.recommendedTitle}`,
      `- **Datei:** \`${art?.dateiName ?? `thumbnail_${b.variante}.png`}\` (${art?.breite ?? 1280}×${art?.hoehe ?? 720} px, ${sizeKb} KB, Quelle: \`${art?.bildQuelle ?? 'editorial_backdrop'}\`)`,
      `- **Kurzbeschreibung:** ${b.kurzbeschreibung}`,
      `- **Stärke:** ${b.staerken} | **Risiko:** ${b.risiko}`,
    ].join('\n')
  })

  const winBw = empfehlung.bewertungen.find((b) => b.variante === empfehlung.gewinner)
  const abBw = empfehlung.bewertungen.find((b) => b.variante === empfehlung.abTestZweitVariante)

  return [
    `# Thumbnail- & Titel-Empfehlung: ${titelZeile}`,
    '',
    `- **SEO-Anker:** \`${baueSeoTitelPraefix(kontext)}\``,
    `- **Konflikt / Hook:** ${kontext.centralConflict}`,
    `- **Ankerzahl:** \`${kontext.strongestAnchorMetric}\``,
    `- **Analyse-Fazit:** ${kontext.verdictSummary}`,
    '',
    '## 1. Titel-Thumbnail-Paare & Bewertung (1–10)',
    '',
    '| Paar | Thumbnail-Text | SEO-Videotitel (Ziel 50–70 Zeichen) | Länge | Score |',
    '| :--- | :--- | :--- | :---: | :---: |',
    ...pairRows,
    '',
    variantenBloecke.join('\n\n'),
    '',
    '## 2. Klare Gewinner-Empfehlung (Gesamtpaket: Titel + Thumbnail)',
    '',
    `**Zuerst live schalten: Gesamtpaket ${empfehlung.gewinner}+${empfehlung.gewinner}**`,
    `- **Titel ${empfehlung.gewinner} (${winBw?.recommendedTitle.length ?? 0} Zeichen):** ${winBw?.recommendedTitle ?? ''}`,
    `- **Thumbnail ${empfehlung.gewinner}:** \`${byVar.get(empfehlung.gewinner)?.konzept.headline ?? ''}\` (\`${byVar.get(empfehlung.gewinner)?.dateiName ?? ''}\`)`,
    '',
    empfehlung.gewinnerBegruendung,
    '',
    '## 3. Empfohlenes Zweit-Paket für YouTube „Test & Compare“ (A/B-Test)',
    '',
    `**A/B-Test-Konkurrent: Paket ${empfehlung.abTestZweitVariante}+${empfehlung.abTestZweitVariante}**`,
    `- **Titel ${empfehlung.abTestZweitVariante} (${abBw?.recommendedTitle.length ?? 0} Zeichen):** ${abBw?.recommendedTitle ?? ''}`,
    `- **Thumbnail ${empfehlung.abTestZweitVariante}:** \`${byVar.get(empfehlung.abTestZweitVariante)?.konzept.headline ?? ''}\` (\`${byVar.get(empfehlung.abTestZweitVariante)?.dateiName ?? ''}\`)`,
    '',
    empfehlung.abTestBegruendung,
    '',
  ].join('\n')
}
