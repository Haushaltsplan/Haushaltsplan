/**
 * Gemeinsame, deterministische Sync- & Bereinigungslogik für alle Aktien (Remotion, Web-Studio & CLI-V2).
 *
 * Kein `server-only` — läuft im Browser, in Next.js-Server-Routen, Remotion Studio und Node-Tests.
 *
 * Aufgaben:
 *  1. Aktienklassen- & Rechtsform-Suffixe aus Firmennamen und Voiceover-Texten entfernen
 *     (z. B. "Alphabet 'C'" -> "Alphabet", "Berkshire Hathaway 'B'" -> "Berkshire Hathaway").
 *  2. Token-basiertes Word-Level-Matching für Segmente & Geografien ohne Substring-False-Positives
 *     und mit strikt monotonem Vorwärts-Highlighting (`currentIndex >= previousIndex`).
 *  3. Exakter Frame-Sync für den Übergang Produktsegmente -> Geografie anhand echter Wort-Timestamps.
 *  4. TTS-Doppelartikel-Bereinigung sowie 15-Frame Audio-Ducking & 15-Minuten Track-Variation.
 */

import { dollarImText, geldKurz, usd } from './longform-format'

export type WortZeit = { text: string; from: number; bis: number }

export const AMBIENT_TRACKS_STANDARD = ['youtube-music/brain-trust.mp3', 'youtube-music/know-myself.mp3'] as const

export function komplementaerAmbientTrack(src: string): string {
  return src.toLowerCase().includes('know-myself') ? AMBIENT_TRACKS_STANDARD[0] : AMBIENT_TRACKS_STANDARD[1]
}

/**
 * Entfernt doppelte englische Artikel und direkt aufeinanderfolgende Funktionswort-Dopplungen
 * (z. B. "a another" -> "another", "an another" -> "another", "the the" -> "the") unter Erhalt der Großschreibung.
 */
export function bereinigeDoppelteArtikel(text: string): string {
  if (!text) return text
  let t = text
  // "a another" / "an another" -> "another" / "Another"
  t = t.replace(/\b(a|an)\s+(another)\b/gi, (_, first: string, second: string) => {
    const startsUpper = first[0] === first[0]?.toUpperCase() && first[0] !== first[0]?.toLowerCase()
    const base = second.toLowerCase()
    return startsUpper ? `${base[0]!.toUpperCase()}${base.slice(1)}` : base
  })
  // "a an" -> "an", "an a" -> "a"
  t = t.replace(/\b(a)\s+(an)\b/gi, (_, first: string, second: string) => {
    const startsUpper = first[0] === first[0]?.toUpperCase() && first[0] !== first[0]?.toLowerCase()
    const base = second.toLowerCase()
    return startsUpper ? `${base[0]!.toUpperCase()}${base.slice(1)}` : base
  })
  t = t.replace(/\b(an)\s+(a)\b/gi, (_, first: string, second: string) => {
    const startsUpper = first[0] === first[0]?.toUpperCase() && first[0] !== first[0]?.toLowerCase()
    const base = second.toLowerCase()
    return startsUpper ? `${base[0]!.toUpperCase()}${base.slice(1)}` : base
  })
  // Konsekutive Wortdopplungen (auch 3-fach durch 2 Durchläufe)
  for (let pass = 0; pass < 2; pass++) {
    t = t.replace(
      /\b(the|a|an|of|to|in|for|and|with|is|are|on|at|by|from)\s+\1\b/gi,
      (_, first: string) => first,
    )
  }
  // Abgehackte Wortstamm-Doppelung über Punkt entfernen (z. B. "earning. earnings growth" -> "earnings growth", "national. national borders" -> "national borders")
  t = t.replace(/(^|[.!?]\s+)([a-z]{4,})s?\.\s+(\2(?:s|es|ing)?\b)/gi, (_, prefix: string, first: string, second: string) => {
    const startsUpper = first[0] === first[0]?.toUpperCase() && first[0] !== first[0]?.toLowerCase()
    const normSecond = startsUpper ? `${second[0]!.toUpperCase()}${second.slice(1)}` : second
    return `${prefix}${normSecond}`
  })
  t = t.replace(/\b([a-z]{4,})\.\s+\1\b/gi, '$1')
  // Versehentliche Satzpunkte vor Kleinschreibung nach kurzen Funktionswörtern entfernen (z. B. "13.9% of. the pie")
  t = t.replace(/\b(of|in|to|for|with|from|at|by|on|as|and|or|the|a|an)\.\s+([a-z])/g, '$1 $2')
  // Quartals-Schreibweisen mit Schrägstrich bereinigen (z. B. "Q1/2026" -> "Q1 2026")
  t = t.replace(/\bQ([1-4])\s*\/\s*(\d{4})\b/gi, 'Q$1 $2')
  t = t.replace(/\b(\d{4})\s*\/\s*Q([1-4])\b/gi, 'Q$2 $1')
  // Abgehacktes Einzelwort-Fragment "valuation." nach Satzende entfernen (z. B. "...depreciation. valuation.")
  t = t.replace(/([.!?])\s+valuation[.!?]?(?=\s|$)/gi, '$1')
  // Konsistenz zu Kapitel 3: Score >= 7.0 ist immer "wide moat", niemals "narrow moat"
  t = t.replace(/\b((?:7|8|9|10)(?:\.\d+)?)\s*(out of 10|\/10)\s+narrow\s+moat\b/gi, '$1 $2 wide moat')
  return t.replace(/\s{2,}/g, ' ').trim()
}

export function normToken(w: string): string {
  return w.replace(/['’]s\b/gi, '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

const STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'other',
  'rest',
  'all',
  'non',
  'new',
  'our',
  'out',
  'are',
  'was',
  'has',
  'its',
  'can',
  'not',
  'but',
  'per',
  'via',
  'of',
  'in',
  'to',
  'by',
  'on',
  'at',
  'as',
  'or',
  'an',
  'be',
  'is',
  'it',
  'countries',
  'country',
  'region',
  'regions',
  'markets',
  'market',
  'revenue',
  'revenues',
  'sales',
  'net',
  'total',
  'segment',
  'segments',
  'services',
  'service',
  'products',
  'product',
  'solutions',
  'business',
  'businesses',
  'operations',
  'global',
  'world',
  'geographic',
  'geographical',
  'distribution',
  'outside',
  'inside',
  'including',
  'related',
  'ancillary',
  'core',
  'group',
  'division',
  'unit',
  'line',
  'lines',
  'tier',
  'part',
  'parts',
  'company',
  'percent',
  'percentage',
  'point',
  'points',
  'share',
  'makes',
  'about',
  'around',
  'nearly',
  'over',
  'under',
  'just',
  'more',
  'than',
  'most',
  'comes',
  'generated',
  'accounts',
  'account',
])

const GEO_CUE_WORDS = new Set([
  'geography',
  'geographically',
  'geographic',
  'geographical',
  'footprint',
  'region',
  'regions',
  'regional',
  'borderless',
  'worldwide',
])

/**
 * Generische Geschäfts-/Branchenbegriffe, die in Texten über ANDERE Segmente vorkommen können
 * und deshalb bei Mehrwort-Segmentnamen (z. B. "Google subscriptions, platforms & devices")
 * niemals als isolierter 1-Wort-Trigger dienen dürfen.
 */
const SEGMENT_GENERIC_TOKENS = new Set([
  'platform',
  'platforms',
  'device',
  'devices',
  'subscription',
  'subscriptions',
  'network',
  'networks',
  'ad',
  'ads',
  'advertising',
  'bet',
  'bets',
  'system',
  'systems',
  'technology',
  'technologies',
  'digital',
  'online',
  'mobile',
  'media',
  'content',
  'data',
  'consumer',
  'consumers',
  'commercial',
  'enterprise',
  'retail',
  'direct',
  'financial',
  'health',
  'care',
  'life',
  'energy',
  'industrial',
  'client',
  'clients',
  'partner',
  'partners',
  'experience',
  'experiences',
  'commerce',
  'store',
  'stores',
  'hardware',
  'software',
  'infrastructure',
  'licensing',
  'license',
  'support',
  'field',
  'option',
  'options',
  'tools',
  'tool',
  'app',
  'apps',
  'web',
  'brand',
  'brands',
  'channel',
  'channels',
  'ecosystem',
])

/**
 * Entfernt Aktienklassen-Suffixe ('C', 'B', Class A/B/C) und Rechtsformen (Inc., N.V., PLC, Holding, ...)
 * allgemeingültig für Display-Titel & Voiceover.
 */
export function bereinigeFirmenname(raw: string): string {
  const original = String(raw || '').replace(/\s+/g, ' ').trim()
  if (!original) return ''

  let s = original
  // ADR / Börsen-Deskriptoren ab Bindestrich
  s = s.replace(/\s*[-–]\s*(?:New York\s*Re.*|American\s+Dep.*|ADR|ADS|Sponsored.*|Class\s+[A-Z].*)$/i, '').trim()
  // Aktienklassen in Anführungszeichen, Klammern oder als Nachsatz: "Alphabet 'C'", "Berkshire Hathaway 'B'", "Alphabet (Class C)"
  s = s.replace(/\s*\(?\s*(?:Class|Cl\.?|Series|Ser\.?|Shares?)\s+[A-Z](?:\s+(?:Common|Ordinary|Shares?|Stock))?\s*\)?$/i, '').trim()
  s = s.replace(/\s*['"‘’“”]([A-Z])['"‘’“”]\s*$/g, '').trim()
  s = s.replace(/\s+(?:Common\s+Stock|Ordinary\s+Shares|Registered\s+Shares|ADR|ADS)\s*$/i, '').trim()

  // Rechtsformen (bis zu 3x iterieren für "ASML Holding N.V." oder "Alphabet Inc. 'C'")
  for (let i = 0; i < 3; i++) {
    const before = s
    s = s
      .replace(/\s*\(?\s*(?:Class|Cl\.?|Series|Ser\.?)\s+[A-Z](?:\s+(?:Common|Ordinary|Shares?|Stock))?\s*\)?$/i, '')
      .replace(/\s*['"‘’“”]([A-Z])['"‘’“”]\s*$/g, '')
      .replace(
        /,?\s+(?:Incorporated|Inc\.?|Corporation|Corp\.?|Company|Co\.?|PLC|P\.L\.C\.|N\.V\.|NV|B\.V\.|BV|Ltd\.?|Limited|SE|AG|S\.A\.|SA|S\.C\.A\.|SCA|S\.p\.A\.|A\/S|AB|ASA|KGaA|Holdings?|International)\.?\s*$/i,
        '',
      )
      .replace(/[,-]+\s*$/, '')
      .trim()
    if (!s || s === before) break
  }

  return s || original
}

/**
 * Bereinigt Aktienklassen-Anhänge direkt in ganzen Fließtext-Sätzen
 * (z. B. "Alphabet 'C' generates" -> "Alphabet generates", "Berkshire Hathaway 'B'" -> "Berkshire Hathaway").
 */
export function bereinigeAktienklassenImText(text: string): string {
  if (!text) return text
  let t = text
  // Firma + 'A'/'B'/'C' (mind. ein Großbuchstabe davor)
  t = t.replace(/\b([A-Z][A-Za-z0-9&.-]*(?:\s+[A-Z][A-Za-z0-9&.-]*)*)\s+['"‘’“”]([A-C])['"‘’“”](?=\s|[.,;:!?]|$)/g, '$1')
  // Firma, Inc. Class C / Firma Class B
  t = t.replace(
    /\b([A-Z][A-Za-z0-9&.-]*(?:\s+[A-Z][A-Za-z0-9&.-]*)*),?\s+(?:(?:Inc|Corp|Corporation|Incorporated)\.?,?\s+)?(?:Class|Cl\.?)\s+[A-C]\b(?:\s+(?:common\s+stock|ordinary\s+shares|shares))?/gi,
    '$1',
  )
  return t.replace(/\s{2,}/g, ' ').trim()
}

type MatchPattern = {
  idx: number
  tokens: string[]
  length: number
}

function tokenMatchEqual(a: string, b: string): boolean {
  if (a === b) return true
  if (a.length >= 4 && b.length >= 4) {
    if (`${a}s` === b || `${b}s` === a) return true
  }
  return false
}

function scanLastMatchedIndex(
  woerter: WortZeit[],
  frameLimit: number | null,
  patterns: MatchPattern[],
  onCueFrame?: (frame: number) => void,
  opts?: { minIndex?: number | null; monotonVorwaerts?: boolean },
): { lastIdx: number | null; anyMatchedInAll: boolean; firstMatchFrame: number | null; firstFrameByIdx: Map<number, number> } {
  const tokens = woerter.flatMap((w) =>
    w.text
      .split(/[-–—/]+/)
      .map((part) => ({
        tok: normToken(part),
        from: w.from,
      }))
      .filter((t) => Boolean(t.tok)),
  )
  const sorted = [...patterns].sort((a, b) => b.length - a.length)
  const monoton = opts?.monotonVorwaerts ?? false
  let floor = opts?.minIndex != null ? opts.minIndex : -1

  let lastIdx: number | null = null
  let firstMatchFrame: number | null = null
  const firstFrameByIdx = new Map<number, number>()
  let anyMatchedInAll = false

  for (let i = 0; i < tokens.length; i++) {
    const t0 = tokens[i]!
    if (!t0.tok) continue

    if (onCueFrame && GEO_CUE_WORDS.has(t0.tok)) {
      onCueFrame(t0.from)
    }

    let matched: MatchPattern | null = null
    for (const p of sorted) {
      if (i + p.length > tokens.length) continue
      let ok = true
      for (let j = 0; j < p.length; j++) {
        const wt = tokens[i + j]!.tok
        if (!wt || !tokenMatchEqual(wt, p.tokens[j]!)) {
          ok = false
          break
        }
      }
      if (ok) {
        matched = p
        break
      }
    }

    if (matched) {
      anyMatchedInAll = true
      if (firstMatchFrame == null) firstMatchFrame = t0.from
      if (!firstFrameByIdx.has(matched.idx)) firstFrameByIdx.set(matched.idx, t0.from)
      if (frameLimit == null || t0.from <= frameLimit) {
        if (!monoton || matched.idx >= floor) {
          lastIdx = matched.idx
          if (monoton) floor = matched.idx
        }
      }
      i += matched.length - 1
    }
  }

  return { lastIdx, anyMatchedInAll, firstMatchFrame, firstFrameByIdx }
}

/**
 * Erzeugt präzise Wort-/Phrasen-Patterns für alle Regionen ohne Substring-Müll ("the" != "Other").
 */
export function baueGeoMatcher(geos: { name: string }[]): MatchPattern[] {
  const patterns: MatchPattern[] = []
  const seen = new Set<string>()
  const add = (idx: number, phraseTokens: string[]) => {
    const clean = phraseTokens.map(normToken).filter(Boolean)
    if (!clean.length) return
    const key = `${idx}:${clean.join(' ')}`
    if (seen.has(key)) return
    seen.add(key)
    patterns.push({ idx, tokens: clean, length: clean.length })
  }

  const hasNorthAmerica = geos.some((g) => /\b(north america|ucan)\b/i.test(g.name))

  geos.forEach((g, idx) => {
    const rawName = g.name.trim()
    const nameTokens = rawName
      .split(/[^a-zA-Z0-9]+/)
      .map(normToken)
      .filter(Boolean)

    // Exakte Gesamtphrase (auch wenn Stopwords enthalten sind, z. B. ["other", "americas"] oder ["rest", "of", "world"])
    if (nameTokens.length >= 2) {
      add(idx, nameTokens)
      if (nameTokens.length >= 3) {
        // Typische 2-Wort-Kurzformen ohne "the" / "and"
        const noGlue = nameTokens.filter((t) => t !== 'the' && t !== 'and' && t !== 'of')
        if (noGlue.length >= 2 && noGlue.length < nameTokens.length) add(idx, noGlue)
      }
    }

    // Eindeutige Einzel-Tokens des Regionsnamens (mind. 3 Zeichen & kein Stopword)
    for (const tok of nameTokens) {
      if (tok.length < 3 || STOPWORDS.has(tok)) continue
      if (tok === 'americas' && hasNorthAmerica && !/\bnorth\b/i.test(rawName)) {
        // "Americas" allein soll "North America" nicht versehentlich matchen, aber "Other Americas" matchen, wenn kein nacktes "north" davor steht
        add(idx, ['other', 'americas'])
        add(idx, ['latin', 'america'])
        continue
      }
      add(idx, [tok])
    }

    // Standardisierte geographische Aliase (nur für passende Einträge!)
    const low = rawName.toLowerCase()
    const isOutsideUs = /\b(outside|non[- ]?u\.?s\.?|other foreign|other countries|rest of|international|foreign)\b/i.test(low)

    if (!isOutsideUs && /\b(united states|u\.s\.|u\.s\.a\.|usa|domestic)\b/i.test(low)) {
      add(idx, ['united', 'states'])
      add(idx, ['us'])
      add(idx, ['u', 's'])
      add(idx, ['usa'])
      add(idx, ['america'])
      add(idx, ['domestic'])
    }
    if (/\b(emea|europe|middle east|africa)\b/i.test(low)) {
      add(idx, ['emea'])
      add(idx, ['e', 'm', 'e', 'a'])
      add(idx, ['europe'])
      add(idx, ['european'])
      add(idx, ['middle', 'east'])
      add(idx, ['africa'])
    }
    if (/\b(apac|asia[- ]?pacific|asia)\b/i.test(low)) {
      add(idx, ['apac'])
      add(idx, ['a', 'p', 'a', 'c'])
      add(idx, ['asia', 'pacific'])
      add(idx, ['asiapacific'])
      add(idx, ['asia'])
      add(idx, ['asian'])
      add(idx, ['pacific'])
    }
    if (/\b(other americas|latin america|latam)\b/i.test(low)) {
      add(idx, ['other', 'americas'])
      add(idx, ['latin', 'america'])
      add(idx, ['latam'])
      add(idx, ['south', 'america'])
      add(idx, ['canada'])
      add(idx, ['mexico'])
    } else if (/^americas$/i.test(low) && !hasNorthAmerica) {
      add(idx, ['americas'])
      add(idx, ['latin', 'america'])
    }
    if (/\b(north america|ucan)\b/i.test(low)) {
      add(idx, ['north', 'america'])
      add(idx, ['ucan'])
    }
    if (/\bchina\b/i.test(low)) {
      add(idx, ['china'])
      add(idx, ['greater', 'china'])
    }
    if (/\bjapan\b/i.test(low)) add(idx, ['japan'])
    if (/\bgermany\b/i.test(low)) add(idx, ['germany'])
    if (/\b(united kingdom|uk)\b/i.test(low)) {
      add(idx, ['united', 'kingdom'])
      add(idx, ['uk'])
      add(idx, ['britain'])
    }
    if (/\bindia\b/i.test(low)) add(idx, ['india'])
    if (/\btaiwan\b/i.test(low)) add(idx, ['taiwan'])
    if (/\bkorea\b/i.test(low)) {
      add(idx, ['south', 'korea'])
      add(idx, ['korea'])
    }
    if (/\bbrazil\b/i.test(low)) add(idx, ['brazil'])
    if (isOutsideUs) {
      add(idx, ['rest', 'of', 'world'])
      add(idx, ['rest', 'of', 'the', 'world'])
      add(idx, ['other', 'countries'])
      add(idx, ['other', 'international'])
      add(idx, ['outside', 'united', 'states'])
      add(idx, ['outside', 'the', 'us'])
      add(idx, ['non', 'us'])
      if (/\bforeign\b/i.test(low)) add(idx, ['foreign'])
      if (/\binternational\b/i.test(low)) add(idx, ['international'])
    }
  })

  return patterns
}

/**
 * Gibt den Index der Region zurück, über die bis `frameAbs` tatsächlich gesprochen wird.
 * Strikt monotones Vorwärts-Highlighting (`currentIndex >= previousIndex`), kein automatischer Fallback auf das letzte Element!
 */
export function aktiverGeoIndexAusWoertern(opts: {
  woerter: WortZeit[]
  frameAbs: number
  geos: { name: string }[]
  fallbackGeoIdx?: number | null
  minIndex?: number | null
  monotonVorwaerts?: boolean
}): number | null {
  const { woerter, frameAbs, geos, fallbackGeoIdx = null, minIndex = null, monotonVorwaerts = true } = opts
  if (!geos.length) return null

  const patterns = baueGeoMatcher(geos)
  if (woerter.length > 0) {
    const res = scanLastMatchedIndex(woerter, frameAbs + 3, patterns, undefined, {
      minIndex,
      monotonVorwaerts,
    })
    if (res.lastIdx != null) return res.lastIdx
    // Wenn irgendwann im Satz ein explizites Regionswort fällt, vorher NICHT vorauseilen (bisherigen Stand halten).
    if (res.anyMatchedInAll) return minIndex != null && minIndex >= 0 ? minIndex : null
  }

  if (fallbackGeoIdx != null && (!monotonVorwaerts || minIndex == null || fallbackGeoIdx >= minIndex)) {
    return fallbackGeoIdx
  }
  return minIndex != null && minIndex >= 0 ? minIndex : null
}

/**
 * Erzeugt präzise Token-/Phrasen-Matcher für Produktsegmente.
 * Häufige Wörter, die in mehreren Segmenten vorkommen (z. B. "google"), gelten NICHT einzeln,
 * sondern nur als komplette Mehrwort-Phrase ("google cloud", "google search").
 */
export function baueSegmentMatcher(
  segmente: { name: string }[],
  opts?: { erlaubteIndizes?: number[] },
): MatchPattern[] {
  const tokenFreq = new Map<string, number>()
  const parsed = segmente.map((s) =>
    s.name
      .trim()
      .split(/[^a-zA-Z0-9]+/)
      .map(normToken)
      .filter(Boolean),
  )

  for (const toks of parsed) {
    const uniqueInSeg = new Set(toks)
    for (const t of uniqueInSeg) {
      tokenFreq.set(t, (tokenFreq.get(t) ?? 0) + 1)
    }
  }

  const erlaubte = opts?.erlaubteIndizes ? new Set(opts.erlaubteIndizes) : null
  const patterns: MatchPattern[] = []
  const seen = new Set<string>()
  const add = (idx: number, phraseTokens: string[]) => {
    if (!phraseTokens.length) return
    const key = `${idx}:${phraseTokens.join(' ')}`
    if (seen.has(key)) return
    seen.add(key)
    patterns.push({ idx, tokens: phraseTokens, length: phraseTokens.length })
  }

  parsed.forEach((toks, idx) => {
    if (erlaubte && !erlaubte.has(idx)) return
    if (toks.length >= 2) {
      add(idx, toks)
      // Bei langen Namen (z. B. "Google subscriptions platforms devices") auch 2er-Subphrasen mit diskriminierenden Wörtern
      for (let k = 0; k < toks.length - 1; k++) {
        const a = toks[k]!
        const b = toks[k + 1]!
        if (!STOPWORDS.has(a) || !STOPWORDS.has(b)) {
          add(idx, [a, b])
        }
      }
    }
    for (const t of toks) {
      if (t.length < 3 || STOPWORDS.has(t)) continue
      // Generische Einzel-Tokens (z. B. "platforms", "devices", "ads", "network") bei Mehrwort-Segmenten nicht allein triggern
      if (toks.length >= 2 && SEGMENT_GENERIC_TOKENS.has(t)) continue
      // Nur eindeutig diskriminierende Einzel-Tokens zulassen (z. B. "youtube", "cloud", "search", "aws")
      if ((tokenFreq.get(t) ?? 0) === 1) {
        add(idx, [t])
      }
    }
  })

  return patterns
}

export function aktiverSegmentIndexAusWoertern(opts: {
  woerter: WortZeit[]
  frameAbs: number
  segmente: { name: string }[]
  fallbackSegIdx?: number | null
  minIndex?: number | null
  monotonVorwaerts?: boolean
  erlaubteIndizes?: number[]
}): number | null {
  const { woerter, frameAbs, segmente, fallbackSegIdx = null, minIndex = null, monotonVorwaerts = true, erlaubteIndizes } = opts
  if (!segmente.length) return null

  if (woerter.length > 0) {
    const patterns = baueSegmentMatcher(segmente, { erlaubteIndizes })
    const res = scanLastMatchedIndex(woerter, frameAbs + 3, patterns, undefined, {
      minIndex,
      monotonVorwaerts,
    })
    if (res.lastIdx != null) return res.lastIdx
    if (res.anyMatchedInAll) return minIndex != null && minIndex >= 0 ? minIndex : null
  }

  if (fallbackSegIdx != null && (!monotonVorwaerts || minIndex == null || fallbackSegIdx >= minIndex)) {
    return fallbackSegIdx
  }
  return minIndex != null && minIndex >= 0 ? minIndex : null
}

function expliziteSegIndizes(s: SyncSatzEingabe, segmente: { name: string }[]): number[] {
  const out: number[] = []
  const push = (idx: number) => {
    if (idx >= 0 && idx < segmente.length && !out.includes(idx)) out.push(idx)
  }
  for (const id of s.faktIds) {
    if (id === 'seg.other' || id.startsWith('seg.other.')) {
      push(segmente.findIndex((n) => n.name.trim().toLowerCase() === 'other'))
      continue
    }
    const m = /^seg\.(\d+)/.exec(id)
    if (m) push(Number(m[1]))
  }
  if (out.length) return out

  const fokus = s.fokus?.trim().toLowerCase()
  if (!fokus) return out
  if (fokus === 'seg.other' || fokus === 'other') {
    push(segmente.findIndex((n) => n.name.trim().toLowerCase() === 'other'))
    return out
  }
  const mf = /^seg\.(\d+)/.exec(fokus)
  if (mf) {
    push(Number(mf[1]))
    return out
  }
  if (/^\d+$/.test(fokus)) {
    push(Number(fokus))
    return out
  }
  push(segmente.findIndex((n) => n.name.trim().toLowerCase() === fokus))
  return out
}

function schrittMonotonerSegmentIndex(opts: {
  saetze: SyncSatzEingabe[]
  frameAbs: number
  segmente: { name: string }[]
  fallbackFuerSatz?: (satzIndex: number) => number | null
  zielIdx?: number
}): { activeIdx: number | null; firstReachFrame: number | null } {
  const { saetze, frameAbs, segmente, fallbackFuerSatz, zielIdx } = opts
  if (!segmente.length || !saetze.length) return { activeIdx: null, firstReachFrame: null }

  let bestIdx: number | null = null
  let firstReachFrame: number | null = null

  const vermerke = (neuerIdx: number | null, frame: number) => {
    if (neuerIdx == null) return
    if (bestIdx == null || neuerIdx >= bestIdx) {
      const vorher = bestIdx
      bestIdx = neuerIdx
      if (zielIdx != null && firstReachFrame == null && neuerIdx === zielIdx && (vorher == null || vorher < zielIdx)) {
        firstReachFrame = frame
      }
    }
  }

  for (const s of saetze) {
    if (s.from > frameAbs) break
    const hatSeg = s.faktIds.some((id) => id.startsWith('seg.')) || (s.fokus ?? '').startsWith('seg')
    const hatGeo = s.faktIds.some((id) => id.startsWith('geo.')) || (s.fokus ?? '').startsWith('geo')
    if (hatGeo && !hatSeg) continue

    const expl = expliziteSegIndizes(s, segmente)
    const limit = Math.min(frameAbs, s.bis)

    if (expl.length === 1) {
      // Satz gehört eindeutig zu einem einzigen Segment -> exakt ab Satzbeginn aktivieren (kein vorzeitiger Sprung durch Nebenerwähnungen)
      const k = expl[0]!
      vermerke(bestIdx == null ? k : Math.max(bestIdx, k), s.from)
      continue
    }

    if (expl.length >= 2) {
      const patterns = baueSegmentMatcher(segmente, { erlaubteIndizes: expl })
      const res =
        s.woerter.length > 0
          ? scanLastMatchedIndex(s.woerter, limit + 3, patterns, undefined, {
              minIndex: bestIdx,
              monotonVorwaerts: true,
            })
          : { lastIdx: null, anyMatchedInAll: false, firstMatchFrame: null, firstFrameByIdx: new Map<number, number>() }

      if (zielIdx != null && firstReachFrame == null) {
        const wf = res.firstFrameByIdx.get(zielIdx)
        if (wf != null && wf <= limit + 3 && (bestIdx == null || bestIdx < zielIdx)) {
          firstReachFrame = wf
        }
      }

      if (res.lastIdx != null) {
        vermerke(res.lastIdx, res.firstFrameByIdx.get(res.lastIdx) ?? s.from)
      } else if (!res.anyMatchedInAll) {
        const naechster = expl.find((k) => bestIdx == null || k >= bestIdx) ?? null
        vermerke(naechster, s.from)
      }
      continue
    }

    // Satz ohne explizite seg.*-Angabe: vorsichtig per diskriminierenden Wort-Timestamps scannen
    const patterns = baueSegmentMatcher(segmente)
    const res =
      s.woerter.length > 0
        ? scanLastMatchedIndex(s.woerter, limit + 3, patterns, undefined, {
            minIndex: bestIdx,
            monotonVorwaerts: true,
          })
        : { lastIdx: null, anyMatchedInAll: false, firstMatchFrame: null, firstFrameByIdx: new Map<number, number>() }

    if (zielIdx != null && firstReachFrame == null) {
      const wf = res.firstFrameByIdx.get(zielIdx)
      if (wf != null && wf <= limit + 3 && (bestIdx == null || bestIdx < zielIdx)) {
        firstReachFrame = wf
      }
    }

    if (res.lastIdx != null) {
      vermerke(res.lastIdx, res.firstFrameByIdx.get(res.lastIdx) ?? s.from)
    } else if (!res.anyMatchedInAll) {
      const fb = fallbackFuerSatz?.(s.index) ?? null
      if (fb != null && (bestIdx == null || fb >= bestIdx)) {
        vermerke(fb, s.from)
      }
    }
  }

  return { activeIdx: bestIdx, firstReachFrame }
}

/**
 * Berechnet über einen gesamten Satz-Block hinweg strikt vorwärtslaufend (`current >= previous`) das aktive Produktsegment.
 */
export function aktiverMonotonerSegmentIndex(opts: {
  saetze: SyncSatzEingabe[]
  frameAbs: number
  segmente: { name: string }[]
  fallbackFuerSatz?: (satzIndex: number) => number | null
}): number | null {
  return schrittMonotonerSegmentIndex(opts).activeIdx
}

/**
 * Liefert den absoluten Frame, ab dem `targetIdx` erstmals aktiv wurde (für einmalige Count-Up-Animation ohne 0.0%-Reset).
 */
export function findeSegmentStartFrame(opts: {
  saetze: SyncSatzEingabe[]
  targetIdx: number
  segmente: { name: string }[]
  fallbackFuerSatz?: (satzIndex: number) => number | null
}): number | null {
  if (!opts.saetze.length) return null
  const maxBis = opts.saetze.reduce((m, s) => Math.max(m, s.bis), 0)
  return schrittMonotonerSegmentIndex({ ...opts, frameAbs: maxBis + 1, zielIdx: opts.targetIdx }).firstReachFrame
}

/**
 * Berechnet über den Geo-Teil eines Satz-Blocks strikt vorwärtslaufend (`current >= previous`) die aktive Weltregion.
 */
export function aktiverMonotonerGeoIndex(opts: {
  saetze: SyncSatzEingabe[]
  frameAbs: number
  geos: { name: string }[]
  geoStartFrame: number | null
  fallbackFuerSatz?: (satzIndex: number) => number | null
}): number | null {
  const { saetze, frameAbs, geos, geoStartFrame, fallbackFuerSatz } = opts
  if (!geos.length || !saetze.length) return null

  let bestIdx: number | null = null
  for (const s of saetze) {
    if (s.from > frameAbs) break
    if (geoStartFrame != null && s.bis <= geoStartFrame) continue
    const woerter = geoStartFrame != null && s.from < geoStartFrame ? s.woerter.filter((w) => w.from >= geoStartFrame) : s.woerter
    const limit = Math.min(frameAbs, s.bis)
    const hit = aktiverGeoIndexAusWoertern({
      woerter,
      frameAbs: limit,
      geos,
      fallbackGeoIdx: fallbackFuerSatz?.(s.index) ?? null,
      minIndex: bestIdx,
      monotonVorwaerts: true,
    })
    if (hit != null && (bestIdx == null || hit >= bestIdx)) {
      bestIdx = hit
    }
  }
  return bestIdx
}

export type SyncSatzEingabe = {
  index: number
  text: string
  faktIds: string[]
  fokus: string | null
  from: number
  bis: number
  woerter: WortZeit[]
}

const EXPLICIT_GEO_TEXT_RE =
  /\b(geograph\w*|by region|by geography|revenue by region|geographic footprint|geographic distribution|comes from the united states|split across regions)\b/i

/**
 * Bestimmt den exakten absoluten Frame, ab dem die Geografie-Ansicht einblendet.
 * Gekoppelt an echte geo.*-Fakten und ElevenLabs Wort-Timestamps.
 * Wechselt NIEMALS vor Ende des letzten Produktsegment-Satzes!
 */
export function findeGeoStartFrame(opts: {
  saetze: SyncSatzEingabe[]
  segmente: { name: string }[]
  geos: { name: string }[]
}): number | null {
  const { saetze, segmente, geos } = opts
  if (geos.length < 2 || !saetze.length) return null

  const geoPatterns = baueGeoMatcher(geos)
  const segPatterns = baueSegmentMatcher(segmente)

  const hatSegFakt = (s: SyncSatzEingabe) =>
    s.faktIds.some((id) => id.startsWith('seg.')) || (s.fokus ?? '').startsWith('seg')
  const hatGeoFakt = (s: SyncSatzEingabe) =>
    s.faktIds.some((id) => id.startsWith('geo.')) || (s.fokus ?? '').startsWith('geo')

  // Letzter eindeutiger Segment-Satz (ohne explizite reine Geo-Markierung)
  let lastSegPos = -1
  for (let p = 0; p < saetze.length; p++) {
    const s = saetze[p]!
    if (hatSegFakt(s)) {
      lastSegPos = p
      continue
    }
    if (!hatGeoFakt(s) && s.woerter.length > 0) {
      const segScan = scanLastMatchedIndex(s.woerter, null, segPatterns)
      if (segScan.anyMatchedInAll) lastSegPos = p
    }
  }

  // 1) Hybrid-Satz: letzter Segment-Satz hat BOTH seg.* AND geo.* -> Switch exakt am ersten Geo-Wort!
  for (let p = 0; p < saetze.length; p++) {
    const s = saetze[p]!
    if (hatSegFakt(s) && hatGeoFakt(s)) {
      if (s.woerter.length > 0) {
        let firstCueFrame: number | null = null
        const geoScan = scanLastMatchedIndex(s.woerter, null, geoPatterns, (f) => {
          if (firstCueFrame == null) firstCueFrame = f
        })
        const switchFrame = minNullable(geoScan.firstMatchFrame, firstCueFrame)
        if (switchFrame != null) return switchFrame
      }
      return Math.round((s.from + s.bis) / 2)
    }
  }

  // 2) Normalfall: Erster reiner geo.* Satz (sofort ab Satzbeginn, inklusive evtl. Geo-Lead-In-Satz direkt nach dem letzten Segment)
  const firstGeoPos = saetze.findIndex((s) => hatGeoFakt(s) && !hatSegFakt(s))
  if (firstGeoPos >= 0) {
    if (lastSegPos >= 0 && firstGeoPos > lastSegPos + 1) {
      return saetze[lastSegPos + 1]!.from
    }
    return saetze[firstGeoPos]!.from
  }

  // 3) Legacy-Fallback ohne geo.*-Fakten: nur NACH dem letzten Segment-Satz und direkt zu Beginn des Geo-Abschnitts
  for (let p = lastSegPos + 1; p < saetze.length; p++) {
    const s = saetze[p]!
    let hasGeoTrigger = false
    if (s.woerter.length > 0) {
      let firstCueFrame: number | null = null
      const geoScan = scanLastMatchedIndex(s.woerter, null, geoPatterns, (f) => {
        if (firstCueFrame == null) firstCueFrame = f
      })
      if (minNullable(geoScan.firstMatchFrame, firstCueFrame) != null) hasGeoTrigger = true
    }
    if (!hasGeoTrigger && EXPLICIT_GEO_TEXT_RE.test(s.text)) {
      hasGeoTrigger = true
    }
    if (hasGeoTrigger) {
      if (lastSegPos >= 0 && p > lastSegPos + 1) {
        return saetze[lastSegPos + 1]!.from
      }
      return s.from
    }
  }

  return null
}

function minNullable(a: number | null, b: number | null): number | null {
  if (a == null) return b
  if (b == null) return a
  return Math.min(a, b)
}

/**
 * Berechnet sanftes 15-Frame Auto-Ducking für Hintergrundmusik:
 * - Unter Sprache (und Mikro-Pausen < `fadeFrames` zwischen Sätzen): konstantes `unterStimme` (z. B. 0.045)
 * - In echten Kapitelübergängen / Pausen >= `fadeFrames`: weicher 15-Frame-Anstieg auf `frei` (z. B. 0.09)
 *   und weiches 15-Frame-Abblenden vor dem nächsten Sprachbeginn.
 */
export function berechneMusikDuckingVolumen(opts: {
  frame: number
  sprechen: [number, number][]
  von: number
  bis: number
  basis?: number
  unterStimme?: number
  frei?: number
  fadeFrames?: number
}): number {
  const { frame, sprechen, von, bis, basis = 1, unterStimme = 0.045, frei = 0.09, fadeFrames = 15 } = opts
  const fade = Math.max(1, fadeFrames)

  // Benachbarte Sprachintervalle mit kleiner Lücke (< fade) verschmelzen, um nervöses Pumpen zu verhindern
  const sorted = [...sprechen].sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const [start, end] of sorted) {
    if (end <= start) continue
    const last = merged[merged.length - 1]
    if (last && start - last[1] < fade) {
      last[1] = Math.max(last[1], end)
    } else {
      merged.push([start, end])
    }
  }

  let lift = 0
  let inSpeech = false
  let prevEnd: number | null = null
  let nextStart: number | null = null

  for (const [a, b] of merged) {
    if (frame >= a && frame <= b) {
      inSpeech = true
      break
    }
    if (b < frame) {
      prevEnd = b
    } else if (a > frame && nextStart == null) {
      nextStart = a
      break
    }
  }

  if (!inSpeech) {
    const rampUp = prevEnd == null ? 1 : (frame - prevEnd) / fade
    const rampDown = nextStart == null ? 1 : (nextStart - frame) / fade
    lift = Math.max(0, Math.min(1, rampUp, rampDown))
  }

  const edge = Math.max(0, Math.min(1, (frame - von) / fade, (bis - frame) / fade))
  const target = unterStimme + (frei - unterStimme) * lift
  return Math.max(0, target * Math.max(0, basis) * edge)
}

/**
 * Plant die Hintergrundmusik über die gesamte Videolänge:
 * - Fasst aufeinanderfolgende Abschnitte mit demselben Track zusammen.
 * - Falls ein einzelner Track länger als `maxDauerFrames` (~3 Min = 5400 Frames) läuft,
 *   wird an Kapitelgrenzen automatisch zwischen zwei dezenten Ambient-Tracks mit 15-Frame-Crossfade abgewechselt.
 */
export function planeMusikSegmente(opts: {
  abschnitte: { from: number; bis: number; src: string; startSek?: number }[]
  totalFrames: number
  maxDauerFrames?: number
  crossfadeFrames?: number
}): { src: string; von: number; bis: number; start: number }[] {
  const { abschnitte, totalFrames, maxDauerFrames = 5400, crossfadeFrames = 15 } = opts
  if (!abschnitte.length || totalFrames <= 0) return []

  const merged: { src: string; von: number; bis: number; start: number; boundaries: number[] }[] = []
  for (const a of abschnitte) {
    if (!a.src) continue
    const last = merged[merged.length - 1]
    if (last && last.src === a.src && last.bis >= a.from - crossfadeFrames - 30) {
      last.bis = Math.max(last.bis, a.bis)
      last.boundaries.push(a.from)
    } else {
      merged.push({
        src: a.src,
        von: Math.max(0, a.from - 10),
        bis: a.bis,
        start: a.startSek ?? 0,
        boundaries: [],
      })
    }
  }
  if (!merged.length) return []
  merged[merged.length - 1]!.bis = Math.max(merged[merged.length - 1]!.bis, totalFrames)

  const out: { src: string; von: number; bis: number; start: number }[] = []
  for (const seg of merged) {
    const dur = seg.bis - seg.von
    if (dur <= maxDauerFrames) {
      out.push({ src: seg.src, von: seg.von, bis: seg.bis, start: seg.start })
      continue
    }

    // In Sub-Segmente entlang passender Kapitelgrenzen (oder maxDauerFrames-Raster) teilen
    const splits: number[] = []
    let curStart = seg.von
    for (const b of seg.boundaries) {
      if (b <= curStart + Math.round(maxDauerFrames * 0.55) || b >= seg.bis - 300) continue
      if (b - curStart >= maxDauerFrames || seg.boundaries.every((nb) => nb <= b || nb - curStart > maxDauerFrames * 1.45)) {
        if (b - curStart >= Math.round(maxDauerFrames * 0.7)) {
          splits.push(b)
          curStart = b
        }
      }
    }
    // Falls keine Kapitelgrenze griff (z. B. ein Block > 3 Min), regelmäßig nach maxDauerFrames splitten
    if (!splits.length) {
      for (let f = seg.von + maxDauerFrames; f < seg.bis - 300; f += maxDauerFrames) {
        splits.push(f)
      }
    } else {
      // Lücken nach dem letzten Split > maxDauerFrames * 1.4 ebenfalls auffangen
      while (seg.bis - curStart > maxDauerFrames * 1.35) {
        const candidate = seg.boundaries.find((b) => b >= curStart + Math.round(maxDauerFrames * 0.65) && b < seg.bis - 300)
        const nextSplit = candidate ?? curStart + maxDauerFrames
        if (nextSplit >= seg.bis - 300) break
        splits.push(nextSplit)
        curStart = nextSplit
      }
    }

    const pts = [seg.von, ...splits, seg.bis]
    for (let k = 0; k < pts.length - 1; k++) {
      const sVon = k === 0 ? pts[k]! : Math.max(0, pts[k]! - crossfadeFrames)
      const sBis = pts[k + 1]!
      const src = k % 2 === 0 || /^blob:/i.test(seg.src) ? seg.src : komplementaerAmbientTrack(seg.src)
      out.push({ src, von: sVon, bis: sBis, start: k === 0 ? seg.start : 0 })
    }
  }

  return out
}

/**
 * Einheitliche Moat-Urteil-Schwellenwerte (GEMINI.md & Scorecard):
 * >= 7.0 -> WIDE MOAT, 5.0–6.9 -> NARROW MOAT, < 5.0 -> NO MOAT.
 */
export function moatUrteilAusScore(score: number): 'WIDE MOAT' | 'NARROW MOAT' | 'NO MOAT' {
  if (score >= 7) return 'WIDE MOAT'
  if (score >= 5) return 'NARROW MOAT'
  return 'NO MOAT'
}

const RISK_BULLET_CUE_RE =
  /\b(however|but|yet|although|though|despite|still|risk|limit\w*|challenge\w*|regulat\w*|competit\w*|threat|weak\w*|pressure|antitrust|ceiling|vulnerab\w*|erosion)\b/i

/**
 * Berechnet flackerfreie, einmalige Startframes (relativ zu `laufFrom`) für die Bullet-Points einer Moat-Säule.
 * Bullet 1 startet am Beginn der Säule, Risiko-/Kontra-Bullets exakt beim Risiko-Satz bzw. Kontra-Wort
 * und bleiben danach dauerhaft sichtbar ohne Zurücksetzen zwischen Sätzen.
 */
export function berechnePfeilerBulletTimings(opts: {
  anzahlGrund: number
  anzahlRisiko: number
  saetze: { from: number; bis: number; text: string; woerter: WortZeit[] }[]
  laufFrom: number
  laufBis: number
}): number[] {
  const { anzahlGrund, anzahlRisiko, saetze, laufFrom, laufBis } = opts
  const total = Math.max(0, anzahlGrund + anzahlRisiko)
  if (total === 0) return []
  const laufDauer = Math.max(45, laufBis - laufFrom)

  let riskStart = Math.round(laufDauer * 0.52)
  if (anzahlRisiko > 0 && saetze.length >= 2) {
    let riskSatzIdx = -1
    for (let k = 1; k < saetze.length; k++) {
      if (RISK_BULLET_CUE_RE.test(saetze[k]!.text)) {
        riskSatzIdx = k
        break
      }
    }
    if (riskSatzIdx < 0) riskSatzIdx = saetze.length - 1
    riskStart = Math.max(18, saetze[riskSatzIdx]!.from - laufFrom)
  } else if (anzahlRisiko > 0 && saetze.length === 1 && saetze[0]!.woerter.length > 0) {
    const cueWort = saetze[0]!.woerter.find((w, idx) => idx >= 3 && RISK_BULLET_CUE_RE.test(w.text))
    if (cueWort) {
      riskStart = Math.max(18, cueWort.from - laufFrom)
    }
  }
  riskStart = Math.min(Math.max(18, riskStart), Math.max(18, laufDauer - 20))

  const out: number[] = []
  const grundCap = Math.max(1, anzahlGrund)
  for (let k = 0; k < anzahlGrund; k++) {
    if (k === 0) {
      out.push(4)
    } else {
      out.push(Math.round(4 + (k / grundCap) * Math.max(20, riskStart - 10)))
    }
  }
  for (let r = 0; r < anzahlRisiko; r++) {
    if (r === 0) {
      out.push(riskStart)
    } else {
      const span = Math.max(20, Math.round(laufDauer * 0.85) - riskStart)
      out.push(Math.round(riskStart + (r / Math.max(1, anzahlRisiko)) * span))
    }
  }
  return out
}

export type MoatFinanzKarte = {
  id: string
  label: string
  text: string
  wert: number | null
  startFrame: number
}

const KM_KURZLABEL: Record<string, { titel: string; cues: string[] }> = {
  'km.bruttomarge': { titel: 'Gross Margin', cues: ['gross', 'margin', 'pricing'] },
  'km.brutto_marge': { titel: 'Gross Margin', cues: ['gross', 'margin', 'pricing'] },
  'km.roic': { titel: 'ROIC', cues: ['roic', 'return', 'capital'] },
  'km.roic5y': { titel: '5Y ROIC', cues: ['roic', 'return', 'capital'] },
  'km.incrementalRoic': { titel: 'Return on New Capital', cues: ['new', 'incremental', 'capital'] },
  'km.ebit_marge': { titel: 'Operating Margin', cues: ['operating', 'ebit'] },
  'km.netto_marge': { titel: 'Net Margin', cues: ['net', 'profit'] },
  'km.fcfConversion': { titel: 'FCF Conversion', cues: ['conversion', 'free', 'cash'] },
}

/**
 * Sammelt alle im Financial-Moat-Evidence-Block genannten Kennzahlen (z. B. Gross Margin, ROIC,
 * Return on New Capital) in sprechrechter Reihenfolge für die 3-Karten-Ansicht.
 */
export function ermittleMoatFinanzKarten(opts: {
  saetze: SyncSatzEingabe[]
  fakten: Record<string, { label: string; text: string; wert: number | null }>
  frameAbs: number
}): { karten: MoatFinanzKarte[]; aktivIdx: number | null } {
  const { saetze, fakten, frameAbs } = opts
  if (!saetze.length) return { karten: [], aktivIdx: null }

  const karten: MoatFinanzKarte[] = []
  const gesehenIds = new Set<string>()
  const gesehenTitel = new Set<string>()

  const titelFuer = (id: string, fallback: string) => {
    const mapped = KM_KURZLABEL[id]?.titel
    if (mapped) return mapped
    if (/pricing power/i.test(fallback)) return 'Gross Margin'
    if (/incremental roic/i.test(fallback)) return 'Return on New Capital'
    return fallback
  }

  for (const s of saetze) {
    const satzDauer = Math.max(30, s.bis - s.from)
    const idsImSatz: string[] = []

    // 1) Alle explizit genannten km.* Fakten im Satz (nicht nur das erste!)
    for (const fid of s.faktIds) {
      if (fid.startsWith('km.') && fakten[fid] && !idsImSatz.includes(fid)) {
        idsImSatz.push(fid)
      }
    }

    // 2) Implizit vorgelesene km.* Fakten anhand Zahl oder Begriff im Satztext erkennen (z. B. 24.8% return on capital)
    const low = s.text.toLowerCase()
    for (const [fid, f] of Object.entries(fakten)) {
      if (!fid.startsWith('km.') || idsImSatz.includes(fid) || gesehenIds.has(fid)) continue
      const numMatch = f.text.match(/\d+(?:\.\d+)?/)?.[0]
      const hitNum = Boolean(numMatch && low.includes(numMatch))
      const hitRoic = fid === 'km.roic' && /\b(roic|return on (?:invested )?capital)\b/i.test(low) && !/\breturn on new capital\b/i.test(low)
      const hitNewCap = fid === 'km.incrementalRoic' && /\b(return on new capital|incremental roic)\b/i.test(low)
      const hitGross = (fid === 'km.bruttomarge' || fid === 'km.brutto_marge') && /\bgross margin\b/i.test(low)
      if (hitNum && (hitRoic || hitNewCap || hitGross || KM_KURZLABEL[fid])) {
        idsImSatz.push(fid)
      } else if (!numMatch && (hitRoic || hitNewCap || hitGross)) {
        idsImSatz.push(fid)
      }
    }

    const imSatzMitStart: { id: string; label: string; text: string; wert: number | null; startFrame: number }[] = []
    for (let k = 0; k < idsImSatz.length; k++) {
      const fid = idsImSatz[k]!
      if (gesehenIds.has(fid)) continue
      const f = fakten[fid]
      if (!f) continue
      const titel = titelFuer(fid, f.label)
      if (gesehenTitel.has(titel.toLowerCase())) continue

      const cues = KM_KURZLABEL[fid]?.cues ?? []
      const erkannt = findeCueFrameInSatz(s.woerter, s.text, s.from, satzDauer, cues, f.text)
      const startFrame = Math.max(
        s.from,
        Math.min(
          Math.max(s.from, s.bis - 8),
          erkannt ?? (k === 0 ? s.from : s.from + Math.round((k / Math.max(1, idsImSatz.length)) * satzDauer)),
        ),
      )
      gesehenIds.add(fid)
      gesehenTitel.add(titel.toLowerCase())
      imSatzMitStart.push({
        id: fid,
        label: titel,
        text: dollarImText(f.text, f.wert),
        wert: f.wert,
        startFrame,
      })
    }

    imSatzMitStart.sort((a, b) => a.startFrame - b.startFrame)
    for (const item of imSatzMitStart) {
      karten.push(item)
      if (karten.length >= 4) break
    }
    if (karten.length >= 4) break
  }

  if (!karten.length) return { karten: [], aktivIdx: null }

  // Strikt vorwärtslaufender aktiver Karten-Index
  let aktivIdx: number | null = frameAbs >= saetze[0]!.from ? 0 : null
  for (let k = 0; k < karten.length; k++) {
    if (frameAbs >= karten[k]!.startFrame) {
      aktivIdx = k
    }
  }
  return { karten, aktivIdx }
}

/**
 * Findet Peak- und exakten Portfolio-Tiefpunkt-Index innerhalb des historischen Drawdown-Fensters,
 * sodass Drawdown-Marker, rote Linie und Tiefstwert ($XX,XXX) exakt dem Kurvenminimum entsprechen.
 */
export function findeDrawdownIndizes(
  punkte: { d: string; aktie: number }[],
  hochDatum: string,
  tiefDatum: string,
): { peakIdx: number; troughIdx: number; troughWert: number } {
  const n = punkte.length
  if (n === 0) return { peakIdx: 0, troughIdx: 0, troughWert: 0 }
  const findIdx = (d: string) => {
    const idx = punkte.findIndex((p) => p.d >= d)
    return idx < 0 ? n - 1 : idx
  }
  const peakIdx = findIdx(hochDatum)
  const rawTrough = Math.max(peakIdx, findIdx(tiefDatum))
  let troughIdx = rawTrough
  let troughWert = punkte[rawTrough]!.aktie
  const scanEnd = Math.min(n - 1, Math.max(peakIdx, rawTrough + 2))
  for (let k = peakIdx; k <= scanEnd; k++) {
    const val = punkte[k]!.aktie
    if (val < troughWert) {
      troughWert = val
      troughIdx = k
    }
  }
  return { peakIdx, troughIdx, troughWert }
}

export type Chart10kHudItem = {
  id: string
  label: string
  text: string
  ton: 'neutral' | 'gruen' | 'rot' | 'akzent'
  suffix?: string
  istFrage?: boolean
}

const CHART10K_PRIORITAET = [
  'k10.nur_kurs',
  'k10.dividenden_usd',
  'k10.endwert',
  'k10.rendite',
  'k10.cagr',
  'k10.spy_endwert',
  'k10.spy_rendite',
  'k10.vs_spy',
  'k10.sektor_endwert',
  'k10.sektor_rendite',
  'k10.vs_sektor',
  'k10.drawdown',
  'k10.drawdown_wert',
] as const

const OUTPERF_RE = /\b(beat|outperform\w*|ahead\s+of|trail\w*|behind|lagged|advantage|gap)\b/i
const COMPOUND_FRAGE_RE = /\b(compound\w*|cagr|a\s+year|per\s+year|annual\w*|return)\b/i

function findeCueFrameInSatz(
  woerter: WortZeit[],
  satzText: string,
  satzFrom: number,
  satzDauer: number,
  cues: string[],
  numStr: string,
): number | null {
  const cleanDigits = numStr.replace(/[^0-9]/g, '')
  const decMatch = /(\d+)\.(\d+)/.exec(numStr)

  if (woerter.length > 0) {
    for (let i = 0; i < woerter.length; i++) {
      const tok = normToken(woerter[i]!.text)
      if (!tok) continue
      if (decMatch) {
        const w1 = normToken(woerter[i + 1]?.text ?? '')
        const w2 = normToken(woerter[i + 2]?.text ?? '')
        if (tok === decMatch[1] && w1 === 'point' && w2.startsWith(decMatch[2]!)) {
          return woerter[i]!.from
        }
      }
      if (cleanDigits.length >= 2 && tok.replace(/[^0-9]/g, '') === cleanDigits) {
        return woerter[i]!.from
      }
      if (cues.some((c) => tok === c || tok.startsWith(c))) {
        return woerter[i]!.from
      }
    }
  }

  const low = satzText.toLowerCase()
  const positions: number[] = []
  const rawNum = numStr.replace(/^[+-]/, '').toLowerCase()
  if (rawNum) {
    const ni = low.indexOf(rawNum)
    if (ni >= 0) positions.push(ni)
  }
  for (const c of cues) {
    const m = new RegExp(`\\b${c}`, 'i').exec(low)
    if (m) positions.push(m.index)
  }
  if (positions.length && low.length > 0) {
    const pos = Math.min(...positions)
    return satzFrom + Math.max(0, Math.round((pos / low.length) * Math.max(30, satzDauer)))
  }
  return null
}

/**
 * Ermittelt die aktuell oben rechts einzublendende Kennzahl in Kapitel 1 (inkl. Outperformance +$XX,XXX,
 * exaktem Drawdown-Minimum, Open-Loop-Frage `XX.X% ?` und Wort-Timestamp-Wechsel innerhalb eines Satzes).
 */
export function ermittleChart10kHud(opts: {
  satzText: string
  faktIds: string[]
  woerter: WortZeit[]
  satzFrom: number
  satzDauer: number
  betonFrame?: number | null
  frameAbs: number
  istLetzterSatz: boolean
  fakten: Record<string, { label: string; text: string; wert: number | null }>
  endwertGesamt?: number | null
  endwertSpy?: number | null
  endwertSektor?: number | null
  sektorEtf?: string | null
  troughWert?: number | null
}): { item: Chart10kHudItem; startFrame: number } | null {
  const {
    satzText,
    faktIds,
    woerter,
    satzFrom,
    satzDauer,
    betonFrame,
    frameAbs,
    istLetzterSatz,
    fakten,
    endwertGesamt,
    endwertSpy,
    endwertSektor,
    sektorEtf,
    troughWert,
  } = opts

  const kandidaten: Chart10kHudItem[] = []
  const hatId = (id: string) => kandidaten.some((k) => k.id === id)

  const baueItem = (id: string): Chart10kHudItem | null => {
    if (id === 'k10.vs_spy') {
      const f = fakten[id]
      let diff: number | null = endwertGesamt != null && endwertSpy != null ? endwertGesamt - endwertSpy : null
      if (diff == null && f?.wert != null) {
        const behind = /\b(behind|trail|below|less)\b/i.test(f.label)
        diff = behind ? -Math.abs(f.wert) : Math.abs(f.wert)
      }
      if (diff == null) return null
      const ahead = diff >= 0
      return {
        id,
        label: ahead ? 'OUTPERFORMANCE VS. S&P 500' : 'UNDERPERFORMANCE VS. S&P 500',
        text: `${ahead ? '+' : '-'}${usd(Math.abs(diff))}`,
        ton: ahead ? 'gruen' : 'rot',
      }
    }
    if (id === 'k10.vs_sektor') {
      const f = fakten[id]
      let diff: number | null = endwertGesamt != null && endwertSektor != null ? endwertGesamt - endwertSektor : null
      if (diff == null && f?.wert != null) {
        const behind = /\b(behind|trail|below|less)\b/i.test(f.label)
        diff = behind ? -Math.abs(f.wert) : Math.abs(f.wert)
      }
      if (diff == null) return null
      const ahead = diff >= 0
      const labelTarget = (sektorEtf || 'SECTOR').toUpperCase()
      return {
        id,
        label: ahead ? `OUTPERFORMANCE VS. ${labelTarget}` : `UNDERPERFORMANCE VS. ${labelTarget}`,
        text: `${ahead ? '+' : '-'}${usd(Math.abs(diff))}`,
        ton: ahead ? 'gruen' : 'rot',
      }
    }

    const f = fakten[id]
    if (!f) return null
    if (id === 'k10.drawdown_wert' && troughWert != null && troughWert > 0) {
      return { id, label: f.label.toUpperCase(), text: usd(troughWert), ton: 'rot' }
    }
    const text = dollarImText(f.text, f.wert)
    const isPct = id.includes('rendite') || id.includes('cagr') || id === 'k10.drawdown'
    const ton: Chart10kHudItem['ton'] =
      id === 'k10.drawdown' || id === 'k10.drawdown_wert'
        ? 'rot'
        : isPct
          ? f.wert != null && f.wert < 0
            ? 'rot'
            : 'gruen'
          : 'neutral'
    return { id, label: f.label.toUpperCase(), text, ton }
  }

  for (const id of faktIds) {
    if ((CHART10K_PRIORITAET as readonly string[]).includes(id) && !hatId(id)) {
      const built = baueItem(id)
      if (built) kandidaten.push(built)
    }
  }
  if (!kandidaten.length) {
    for (const id of faktIds) {
      const built = baueItem(id)
      if (built) {
        kandidaten.push(built)
        break
      }
    }
  }

  // Fallback: wenn im Satz von Outperformance/Beat vs. S&P 500 gesprochen wird, k10.vs_spy ergänzen
  if (!hatId('k10.vs_spy') && OUTPERF_RE.test(satzText) && (fakten['k10.vs_spy'] || (endwertGesamt != null && endwertSpy != null))) {
    const built = baueItem('k10.vs_spy')
    if (built) kandidaten.push(built)
  }

  // Open-Loop-Frage am Kapitelende: visuell mit Fragezeichen & FUTURE COMPOUNDING? abheben
  const istFrageSatz = satzText.trim().endsWith('?') || (istLetzterSatz && satzText.includes('?'))
  if (istFrageSatz) {
    const cagrItem = kandidaten.find((k) => k.id === 'k10.cagr') ?? (COMPOUND_FRAGE_RE.test(satzText) ? baueItem('k10.cagr') : null)
    if (cagrItem) {
      return {
        item: {
          ...cagrItem,
          label: 'FUTURE COMPOUNDING?',
          ton: 'akzent',
          suffix: '?',
          istFrage: true,
        },
        startFrame: betonFrame ?? satzFrom,
      }
    }
    if (kandidaten[0]) {
      return {
        item: {
          ...kandidaten[0],
          label: 'KEY QUESTION?',
          ton: 'akzent',
          suffix: '?',
          istFrage: true,
        },
        startFrame: betonFrame ?? satzFrom,
      }
    }
  }

  if (!kandidaten.length) return null

  const cuesFuer = (id: string): string[] => {
    if (id === 'k10.vs_spy' || id === 'k10.vs_sektor') return ['beat', 'outperform', 'ahead', 'trail', 'behind', 'lag']
    if (id === 'k10.drawdown_wert') return ['low', 'bottom', 'worth', 'fell', 'trough', 'just']
    if (id === 'k10.drawdown') return ['drawdown', 'drop', 'dropped', 'fall', 'fell', 'crash', 'loss']
    if (id === 'k10.cagr') return ['compound', 'annual', 'annually', 'cagr', 'year']
    return []
  }

  // Chronologische Reihenfolge innerhalb des Satzes bestimmen
  const zeitpunkte = kandidaten.map((item, idx) => {
    const cues = cuesFuer(item.id)
    const erkannt = findeCueFrameInSatz(woerter, satzText, satzFrom, satzDauer, cues, item.text)
    const startFrame = idx === 0 ? Math.min(betonFrame ?? satzFrom, erkannt ?? satzFrom) : (erkannt ?? satzFrom + Math.round((idx / kandidaten.length) * satzDauer))
    return { item, startFrame: Math.max(satzFrom, startFrame) }
  })

  // Spätesten bereits erreichten Zeitpunkt wählen
  let aktiv = zeitpunkte[0]!
  for (const zp of zeitpunkte) {
    if (zp.startFrame <= frameAbs && zp.startFrame >= aktiv.startFrame) {
      aktiv = zp
    }
  }
  return aktiv
}

function rundeAchsenSchritt(rough: number): number {
  if (!(rough > 0) || !Number.isFinite(rough)) return 1
  const mag = Math.pow(10, Math.floor(Math.log10(rough)))
  const n = rough / mag
  const nice = n > 5 ? 10 : n > 2.5 ? 5 : n > 1.2 ? 2 : 1
  return nice * mag
}

/**
 * Berechnet saubere Y-Achsen-Ticks mit mindestens 15 % dynamischem Headroom über dem höchsten Wert,
 * damit Value-Badges über den höchsten Balken (z. B. $132.2B) niemals mit einer Gitterlinie kollidieren.
 */
export function berechneJahresAchse(minWert: number, maxRoh: number): { ticks: number[]; oben: number } {
  const maxMitLuft = maxRoh > 0 ? maxRoh * 1.15 : maxRoh
  if (!(maxMitLuft > minWert)) return { ticks: [minWert], oben: minWert + 1 }
  const schritt = rundeAchsenSchritt((maxMitLuft - minWert) / 4)
  const start = Math.ceil(minWert / schritt - 1e-9) * schritt
  const out: number[] = []
  for (let v = start; v <= maxMitLuft + schritt * 1.01; v += schritt) {
    const rund = Math.round(v / schritt) * schritt
    if (rund < minWert - schritt * 0.01) continue
    out.push(Number(rund.toPrecision(12)))
    if (out[out.length - 1]! >= maxMitLuft - 1e-6 || out.length >= 6) break
  }
  if (!out.length) return { ticks: [minWert, maxMitLuft], oben: maxMitLuft }
  const oben = Math.max(maxMitLuft, out[out.length - 1]!)
  return { ticks: out, oben }
}

export type BesitzScheibeEingabe = {
  id: string
  label: string
  text: string
  gruppe: 'halter' | 'institutionen' | 'insider' | 'rest'
}

export type BesitzFokusErgebnis = {
  aktivIds: Set<string>
  eineId: string | null
  modus: 'einzeln' | 'institutionen' | 'insider' | 'keine'
  zeigeInsiderNetto: boolean
  lokalStartFrame: number
}

const BESITZ_GENERISCH = new Set([
  'group',
  'inc',
  'corp',
  'corporation',
  'company',
  'companies',
  'holdings',
  'hold',
  'llc',
  'ltd',
  'plc',
  'lp',
  'the',
  'trust',
  'capital',
  'management',
  'partners',
  'advisors',
  'asset',
  'global',
  'fund',
  'funds',
  'bank',
  'co',
  'and',
  'of',
])

function halterSuchwoerter(label: string): { all: string[]; distinct: string[] } {
  const all = label
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  const distinct = all.filter((w) => w.length >= 3 && !BESITZ_GENERISCH.has(w))
  return { all, distinct: distinct.length ? distinct : all.slice(0, 2) }
}

function findeHalterStart(
  woerter: WortZeit[],
  satzText: string,
  satzFrom: number,
  satzDauer: number,
  label: string,
  numStr: string,
): number | null {
  const { all, distinct } = halterSuchwoerter(label)
  if (!distinct.length) return null

  if (woerter.length > 0 && distinct.length >= 2) {
    for (let i = 0; i < woerter.length - 1; i++) {
      if (normToken(woerter[i]!.text) === distinct[0] && normToken(woerter[i + 1]!.text) === distinct[1]) {
        return woerter[i]!.from
      }
    }
  }
  if (woerter.length > 0) {
    const haupt = distinct[distinct.length - 1]!
    const wMatch = woerter.find((w) => normToken(w.text) === haupt || (haupt.length >= 4 && normToken(w.text).startsWith(haupt)))
    if (wMatch) return wMatch.from
  }

  const low = satzText.toLowerCase()
  const phrasen = [all.slice(0, 2).join(' '), distinct.slice(0, 2).join(' ')].filter((p) => p.includes(' '))
  for (const p of phrasen) {
    const idx = low.indexOf(p)
    if (idx >= 0 && low.length > 0) {
      return satzFrom + Math.max(0, Math.round((idx / low.length) * Math.max(30, satzDauer)))
    }
  }

  return findeCueFrameInSatz(woerter, satzText, satzFrom, satzDauer, distinct, numStr)
}

/**
 * Löst das Highlighting und Donut-Popout im Ownership-Chart (Kapitel 5) streng sequenziell
 * entlang der gesprochenen Wort-Timestamps auf: Gesamt-Institutionen -> einzelne Großaktionäre
 * (BlackRock, Vanguard, State Street, …) -> Insiders inkl. 90-Tage-Insideraktivität.
 */
export function ermittleBesitzFokus(
  saetze: Array<{ text: string; faktIds: string[]; visual: { fokus?: string | null } }>,
  satzZeiten: Array<{ from: number; dauer?: number; bis?: number; woerter?: WortZeit[] }>,
  blockFrom: number,
  frame: number,
  satzIndex: number,
  liste: BesitzScheibeEingabe[],
  insiderNettoText?: string,
): BesitzFokusErgebnis {
  const leer: BesitzFokusErgebnis = {
    aktivIds: new Set(),
    eineId: null,
    modus: 'keine',
    zeigeInsiderNetto: false,
    lokalStartFrame: Math.max(0, frame),
  }
  const satz = saetze[satzIndex]
  const tz = satzZeiten[satzIndex]
  if (!satz || !tz) return leer

  const absFrame = blockFrom + frame
  const satzDauer = Math.max(1, tz.dauer ?? (tz.bis != null ? tz.bis - tz.from : 1))
  const woerter = tz.woerter ?? []
  const text = satz.text
  const fokus = satz.visual.fokus
  const halterListe = liste.filter((s) => s.gruppe === 'halter')
  const instIds = new Set(liste.filter((s) => s.gruppe === 'halter' || s.gruppe === 'institutionen').map((s) => s.id))
  const hatInsiderSlice = liste.some((s) => s.id === 'own.insider')

  type Schritt = {
    key: string
    from: number
    modus: 'einzeln' | 'institutionen' | 'insider'
    eineId: string | null
    aktivIds: Set<string>
  }
  const schritte: Schritt[] = []

  const halterTreffer = halterListe
    .map((h) => {
      const erkannt = findeHalterStart(woerter, text, tz.from, satzDauer, h.label, h.text)
      const imFakt = satz.faktIds.includes(h.id) || fokus === h.id
      if (erkannt == null && !imFakt) return null
      return { halter: h, pos: erkannt }
    })
    .filter((x): x is { halter: BesitzScheibeEingabe; pos: number | null } => x != null)

  const willInst =
    satz.faktIds.includes('own.institutionen') ||
    fokus === 'own.institutionen' ||
    /\binstitution(?:s|al)?\b/i.test(text)

  const hatExplicitHalterMitPos = halterTreffer.some((x) => x.pos != null)

  if (willInst && instIds.size > 0) {
    const instPos = findeCueFrameInSatz(woerter, text, tz.from, satzDauer, ['institution', 'institutions', 'institutional'], '')
    schritte.push({
      key: 'institutionen',
      from: tz.from,
      modus: 'institutionen',
      eineId: null,
      aktivIds: new Set(instIds),
    })
    if (instPos != null && !hatExplicitHalterMitPos && halterTreffer.length > 0 && halterTreffer.every((x) => x.pos == null)) {
      // Satz nennt nur allgemein Institutionen, Halter hängen lediglich pauschal in faktIds -> nicht künstlich aufspalten
      halterTreffer.length = 0
    }
  }

  // Halter chronologisch nach Wort-Timestamp einordnen
  const benannteHalter = halterTreffer
    .filter((x) => x.pos != null || !willInst)
    .sort((a, b) => (a.pos ?? Number.MAX_SAFE_INTEGER) - (b.pos ?? Number.MAX_SAFE_INTEGER))

  for (let i = 0; i < benannteHalter.length; i++) {
    const h = benannteHalter[i]!
    const prevFrom = schritte.length ? schritte[schritte.length - 1]!.from : tz.from - 4
    const fallbackFrom =
      schritte.length === 0
        ? tz.from
        : Math.min(tz.from + satzDauer - 8, prevFrom + Math.max(8, Math.round(satzDauer / (benannteHalter.length + (willInst ? 1 : 0)))))
    const rawFrom = h.pos ?? fallbackFrom
    const from = Math.max(tz.from, prevFrom + (schritte.length ? 4 : 0), rawFrom)
    schritte.push({
      key: h.halter.id,
      from,
      modus: 'einzeln',
      eineId: h.halter.id,
      aktivIds: new Set([h.halter.id]),
    })
  }

  const willInsider =
    satz.faktIds.includes('own.insider') ||
    satz.faktIds.includes('own.insider_netto') ||
    fokus === 'own.insider' ||
    fokus === 'own.insider_netto' ||
    /\binsiders?\b/i.test(text) ||
    /\b(sold|bought|purchased)\b/i.test(text)

  const willNetto =
    satz.faktIds.includes('own.insider_netto') ||
    fokus === 'own.insider_netto' ||
    /\b(sold|bought|purchased|over\s+the\s+past\s+\d+\s+days|90[\s-]day)\b/i.test(text)

  if (willInsider && hatInsiderSlice) {
    const insCue = findeCueFrameInSatz(woerter, text, tz.from, satzDauer, ['insider', 'insiders'], '')
    const prevFrom = schritte.length ? schritte[schritte.length - 1]!.from : tz.from - 4
    const from = schritte.length === 0 ? tz.from : Math.max(tz.from, prevFrom + 4, insCue ?? prevFrom + 12)
    schritte.push({
      key: 'insider',
      from,
      modus: 'insider',
      eineId: 'own.insider',
      aktivIds: new Set(['own.insider']),
    })
  }

  if (!schritte.length) return leer

  let aktiv = schritte[0]!
  for (let i = 1; i < schritte.length; i++) {
    if (absFrame >= schritte[i]!.from) aktiv = schritte[i]!
  }

  let zeigeInsiderNetto = false
  if (aktiv.modus === 'insider' && willNetto) {
    const nettoCue = findeCueFrameInSatz(
      woerter,
      text,
      tz.from,
      satzDauer,
      ['sold', 'bought', 'purchased', 'worth', '90', 'days'],
      insiderNettoText ?? '',
    )
    const nurNettoSatz = !satz.faktIds.includes('own.insider') && !/\binsiders?\s+(?:own|hold)\b/i.test(text) && satz.faktIds.includes('own.insider_netto')
    const nettoAb = nurNettoSatz ? aktiv.from : Math.max(aktiv.from, nettoCue ?? aktiv.from + 10)
    zeigeInsiderNetto = absFrame >= nettoAb
  }

  return {
    aktivIds: aktiv.aktivIds,
    eineId: aktiv.eineId,
    modus: aktiv.modus,
    zeigeInsiderNetto,
    lokalStartFrame: Math.max(0, aktiv.from - blockFrom),
  }
}

export type SchuldenNetCashOverride = {
  caption: 'NET CASH' | 'NET DEBT'
  text: string
  istNetCash: boolean
  abFrame: number
}

const EXCESS_CASH_RE =
  /\b(excess\s+cash|net\s+cash|fortress|pay\s+off|wipe\s+out|cash\s+cushion|surplus|left\s+over|more\s+cash\s+than\s+debt|debt[-\s]?free)\b/i

/**
 * Ersetzt beim Abschluss-Satz des Debt-&-Cash-Charts („still sit on a fortress of excess cash“)
 * die Wiederholung der Deckungsquote (z. B. 214%) durch den konkreten Netto-Cash-/Netto-Schulden-Betrag (+$67.6B / NET CASH).
 */
export function waehleSchuldenNetCashOverride(opts: {
  satzText: string
  woerter?: WortZeit[]
  satzFrom: number
  satzDauer: number
  frameAbs: number
  aktuellerHeroId: string | null
  vorherHeroId: string | null
  deckungPctText?: string | null
  netMio: number | null
  waehrung?: string
}): SchuldenNetCashOverride | null {
  if (opts.netMio == null || !Number.isFinite(opts.netMio)) return null
  if (opts.aktuellerHeroId !== 'reihe.schulden.deckung' && opts.aktuellerHeroId != null) return null
  if (!EXCESS_CASH_RE.test(opts.satzText)) return null

  const istNetCash = opts.netMio >= 0
  const caption: 'NET CASH' | 'NET DEBT' = istNetCash ? 'NET CASH' : 'NET DEBT'
  const text = `${istNetCash ? '+' : '-'}${geldKurz(Math.abs(opts.netMio) * 1_000_000, opts.waehrung || 'USD')}`

  const deckNum = (opts.deckungPctText ?? '').replace(/[^0-9.]/g, '')
  const deckRe = deckNum.length >= 2 ? new RegExp(`\\b${deckNum.replace('.', '\\.')}\\s*(?:%|percent)?`, 'i') : null
  const nenntDeckung = deckRe != null && deckRe.test(opts.satzText)

  let abFrame = opts.satzFrom
  if (nenntDeckung) {
    const cue = findeCueFrameInSatz(
      opts.woerter ?? [],
      opts.satzText,
      opts.satzFrom,
      opts.satzDauer,
      ['fortress', 'excess', 'surplus', 'cushion', 'net', 'pay'],
      '',
    )
    abFrame = cue ?? opts.satzFrom + Math.round(opts.satzDauer * 0.55)
  }

  if (opts.frameAbs < abFrame) return null
  return { caption, text, istNetCash, abFrame }
}

export const BEWERTUNG_REIHEN_IDS = new Set(['kgv', 'ev_ebitda', 'ev_rev', 'fcf_rendite'])

/**
 * Bereinigt frühe Ausreißer im FCF-Yield-Chart (z. B. ~58 % im ersten Übergangsjahr 2013)
 * und gleicht den Startzeitpunkt aller Bewertungs-Charts (P/E, EV/EBITDA, EV/Sales, FCF Yield)
 * sauber auf denselben Zeitraum an (z. B. 2014–2027e), damit Achsen und Vergleichsfenster passen.
 */
export function bereinigeBewertungsReihen<
  T extends {
    id: string
    einheit?: string
    linien: Array<{ id: string; label: string; punkte: Array<{ jahr: number; wert: number; schaetzung: boolean }> }>
  },
>(reihen: T[]): T[] {
  const valIndices: number[] = []
  for (let i = 0; i < reihen.length; i++) {
    if (BEWERTUNG_REIHEN_IDS.has(reihen[i]!.id)) valIndices.push(i)
  }
  if (!valIndices.length) return reihen

  const arbeitsKopie = [...reihen]

  // 1) Führende Extrem-Ausreißer bei Bewertungs-Reihen entfernen (z. B. 2013 ~58% FCF-Yield oder 2014 ~87x EV/EBITDA)
  for (const idx of valIndices) {
    const r = arbeitsKopie[idx]!
    if (!r.linien[0]) continue
    let ist = [...r.linien[0].punkte]
      .filter((p) => !p.schaetzung && Number.isFinite(p.wert))
      .sort((a, b) => a.jahr - b.jahr)
    const minOutlier = r.id === 'fcf_rendite' ? 20 : 45
    const multOutlier = r.id === 'fcf_rendite' ? 4 : 2.8
    const dropJahre = new Set<number>()
    while (ist.length >= 5) {
      const restPos = ist
        .slice(1)
        .map((p) => p.wert)
        .filter((v) => v > 0)
        .sort((a, b) => a - b)
      const med = restPos.length ? restPos[Math.floor(restPos.length / 2)]! : 0
      if (med > 0 && ist[0]!.wert > Math.max(minOutlier, med * multOutlier)) {
        dropJahre.add(ist[0]!.jahr)
        ist = ist.slice(1)
      } else {
        break
      }
    }
    if (dropJahre.size > 0) {
      arbeitsKopie[idx] = {
        ...r,
        linien: r.linien.map((l) => ({
          ...l,
          punkte: l.punkte.filter((p) => !dropJahre.has(p.jahr)),
        })),
      }
    }
  }

  // 2) Einheitliches Startjahr über alle Bewertungs-Charts bestimmen (z. B. 2014–2027e)
  const starts: number[] = []
  const startJeIdx = new Map<number, number>()
  for (const idx of valIndices) {
    const l = arbeitsKopie[idx]!.linien[0]
    if (!l) continue
    const istJahre = l.punkte.filter((p) => !p.schaetzung).map((p) => p.jahr)
    if (!istJahre.length) continue
    const minJ = Math.min(...istJahre)
    starts.push(minJ)
    startJeIdx.set(idx, minJ)
  }

  if (starts.length >= 2) {
    const sorted = [...starts].sort((a, b) => a - b)
    const minStart = sorted[0]!
    const maxStart = sorted[sorted.length - 1]!
    const gemeinsamerStart = maxStart - minStart <= 3 ? maxStart : sorted[Math.floor(sorted.length / 2)]!

    for (const idx of valIndices) {
      const r = arbeitsKopie[idx]!
      const startJ = startJeIdx.get(idx)
      if (startJ == null || startJ >= gemeinsamerStart || !r.linien[0]) continue
      const nachClip = r.linien[0].punkte.filter((p) => p.jahr >= gemeinsamerStart)
      const genuegendIst = nachClip.filter((p) => !p.schaetzung).length >= 4
      if (!genuegendIst) continue
      arbeitsKopie[idx] = {
        ...r,
        linien: r.linien.map((l) => ({
          ...l,
          punkte: l.punkte.filter((p) => p.jahr >= gemeinsamerStart),
        })),
      }
    }
  }

  return arbeitsKopie
}

export function moatStatusTitelAusScore(score: number | null | undefined, fallback?: string): string {
  if (score == null || !Number.isFinite(score)) return fallback ?? ''
  const urteil = moatUrteilAusScore(score)
  if (urteil === 'WIDE MOAT') return 'Wide Moat'
  if (urteil === 'NARROW MOAT') return 'Narrow Moat'
  return 'No Moat'
}

const SCORECARD_KEY_BY_TITEL: Record<string, string> = {
  'dividend yield': 'dividendenertrag',
  'dividend growth': 'dividendenwachstum',
  'earnings growth': 'gewinnwachstum',
  moat: 'burggraben',
}

const SCORECARD_PHRASEN: Record<string, { tokens: string[]; regex: RegExp }> = {
  dividendenertrag: { tokens: ['dividend', 'yield'], regex: /\bdividend\s+yield\b/i },
  dividendenwachstum: { tokens: ['dividend', 'growth'], regex: /\bdividend\s+growth\b/i },
  gewinnwachstum: { tokens: ['earnings', 'growth'], regex: /\bearnings\s+(?:growth|score)\b/i },
  burggraben: { tokens: ['moat'], regex: /\bmoat\b/i },
}

function findeScorecardSpalteStart(
  woerter: WortZeit[],
  satzText: string,
  satzFrom: number,
  satzDauer: number,
  tokens: string[],
  regex: RegExp,
): number | null {
  if (woerter.length > 0 && tokens.length > 0) {
    if (tokens.length >= 2) {
      for (let i = 0; i <= woerter.length - tokens.length; i++) {
        const passt = tokens.every((tok, k) => normToken(woerter[i + k]!.text).startsWith(tok))
        if (passt) return woerter[i]!.from
      }
    }
    const haupt = tokens[tokens.length - 1]!
    const w = woerter.find((x) => {
      const nt = normToken(x.text)
      return nt === haupt || (haupt.length >= 4 && nt.startsWith(haupt))
    })
    if (w) return w.from
  }

  const m = regex.exec(satzText)
  if (m && satzText.length > 0) {
    return satzFrom + Math.max(0, Math.round((m.index / satzText.length) * Math.max(18, satzDauer)))
  }
  return null
}

/**
 * Löst den exakten Frame für das Aufdecken der 4 Scorecard-Karten (? -> Score / 10)
 * chronologisch anhand der gesprochenen Wort-Timestamps auf, sodass jede Säule
 * zuverlässig aufgedeckt wird und niemals auf "?" stehen bleibt.
 */
export function ermittleScorecardReveals(opts: {
  spalten: Array<{ titel: string; score: number | null }>
  saetze: Array<{ text: string; faktIds: string[]; visual: { szene: string; fokus?: string | null } }>
  satzZeiten: Array<{ from: number; dauer: number; woerter?: WortZeit[] }>
  laufSaetze: number[]
  basisFrame: number
  frame: number
}): {
  revealRelFrames: number[]
  offen: boolean[]
  aktivIndex: number
  laufenderGesamtScore: number
  letzterRevealRel: number
} {
  const n = opts.spalten.length
  if (!n) return { revealRelFrames: [], offen: [], aktivIndex: -1, laufenderGesamtScore: 0, letzterRevealRel: -1 }

  const revealAbs: Array<number | null> = new Array(n).fill(null)
  let letzterAbs = opts.basisFrame - 6

  for (const si of opts.laufSaetze) {
    const s = opts.saetze[si]
    const z = opts.satzZeiten[si]
    if (!s || !z) continue
    const woerter = z.woerter ?? []
    const fokus = (s.visual.fokus ?? '').toLowerCase()

    const trefferInSatz: Array<{ idx: number; pos: number }> = []
    for (let k = 0; k < n; k++) {
      if (revealAbs[k] != null) continue
      const titelLow = opts.spalten[k]!.titel.toLowerCase()
      const key = SCORECARD_KEY_BY_TITEL[titelLow] ?? normToken(titelLow)
      const imFakt =
        s.faktIds.some((id) => id === `sc.${key}` || (key === 'burggraben' && id === 'moat.score')) ||
        fokus === key ||
        fokus === titelLow
      const spec = SCORECARD_PHRASEN[key]
      const reg = spec?.regex ?? new RegExp(`\\b${titelLow.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
      const imText = reg.test(s.text)
      if (!imFakt && !imText) continue

      const toks = spec?.tokens ?? titelLow.split(/\s+/).map(normToken).filter(Boolean)
      const pos = findeScorecardSpalteStart(woerter, s.text, z.from, z.dauer, toks, reg)
      trefferInSatz.push({ idx: k, pos: pos ?? Number.MAX_SAFE_INTEGER })
    }

    if (!trefferInSatz.length) continue
    trefferInSatz.sort((a, b) => (a.pos !== b.pos ? a.pos - b.pos : a.idx - b.idx))

    for (let t = 0; t < trefferInSatz.length; t++) {
      const item = trefferInSatz[t]!
      const satzEndeCap = z.from + Math.max(4, z.dauer - 6)
      const raw =
        item.pos < Number.MAX_SAFE_INTEGER
          ? item.pos
          : z.from + Math.round((t / Math.max(1, trefferInSatz.length)) * Math.max(10, z.dauer * 0.72))
      const clamped = Math.max(z.from, Math.min(satzEndeCap, Math.max(letzterAbs + 6, raw)))
      revealAbs[item.idx] = clamped
      letzterAbs = clamped
    }
  }

  // Sicherheits-Fallback: Fehlende Säulen sauber über die Laufzeit verteilen, damit keine Karte auf "?" bleibt
  const gueltigeZeiten = opts.laufSaetze.map((si) => opts.satzZeiten[si]).filter((z): z is NonNullable<typeof z> => z != null)
  const spanFrom = gueltigeZeiten[0]?.from ?? opts.basisFrame
  const spanEnde = gueltigeZeiten.length
    ? Math.max(...gueltigeZeiten.map((z) => z.from + z.dauer))
    : opts.basisFrame + n * 30
  for (let k = 0; k < n; k++) {
    if (revealAbs[k] != null) continue
    revealAbs[k] = spanFrom + Math.round((k / Math.max(1, n)) * Math.max(12, spanEnde - spanFrom - 8))
  }

  const revealRelFrames = revealAbs.map((a) => Math.max(0, (a ?? opts.basisFrame) - opts.basisFrame))
  const offen = revealRelFrames.map((rf) => opts.frame >= rf)
  let aktivIndex = -1
  let maxAktivRel = -1
  let laufenderGesamtScore = 0
  for (let k = 0; k < n; k++) {
    if (offen[k] && revealRelFrames[k]! >= maxAktivRel) {
      maxAktivRel = revealRelFrames[k]!
      aktivIndex = k
    }
    if (offen[k]) {
      laufenderGesamtScore += Math.round(opts.spalten[k]!.score ?? 0)
    }
  }
  const letzterRevealRel = aktivIndex >= 0 ? (revealRelFrames[aktivIndex] ?? -1) : -1
  return { revealRelFrames, offen, aktivIndex, laufenderGesamtScore, letzterRevealRel }
}

export type ForwardFazitUrteil = {
  badge:
    | 'ATTRACTIVE · ACCUMULATE'
    | 'FAIRLY VALUED · ACCUMULATE ON DIPS'
    | 'EXPENSIVE · WAIT FOR PULLBACK'
    | 'PASS · WEAK MOAT'
  text: string
  ton: 'gruen' | 'akzent' | 'rot'
}

export function bewertungsFazitAusForward(
  moatScore: number | null | undefined,
  forwardAbstandPct: number | null | undefined,
): ForwardFazitUrteil {
  if (moatScore != null && Number.isFinite(moatScore) && moatScore < 7) {
    return { badge: 'PASS · WEAK MOAT', text: 'Is it a high-quality business? Not strong enough — the moat does not carry the thesis.', ton: 'rot' }
  }
  if (forwardAbstandPct != null && Number.isFinite(forwardAbstandPct)) {
    if (forwardAbstandPct <= -10) {
      return {
        badge: 'ATTRACTIVE · ACCUMULATE',
        text: 'Is it a high-quality business? Yes — and at a clear forward discount, the price is attractive.',
        ton: 'gruen',
      }
    }
    if (forwardAbstandPct <= 0) {
      return {
        badge: 'FAIRLY VALUED · ACCUMULATE ON DIPS',
        text: 'Is it a high-quality business? Yes — and at a forward discount, the price is starting to make sense.',
        ton: 'akzent',
      }
    }
    if (forwardAbstandPct <= 15) {
      return {
        badge: 'FAIRLY VALUED · ACCUMULATE ON DIPS',
        text: 'Is it a high-quality business? Yes — fairly valued on forward earnings, so accumulate on dips.',
        ton: 'akzent',
      }
    }
    return {
      badge: 'EXPENSIVE · WAIT FOR PULLBACK',
      text: 'Is it a high-quality business? Yes — but at this forward premium, the price is not attractive yet.',
      ton: 'rot',
    }
  }
  return { badge: 'FAIRLY VALUED · ACCUMULATE ON DIPS', text: 'Is it a high-quality business? Yes — accumulate gradually on dips.', ton: 'akzent' }
}

export type FazitBewertung = {
  faktId: string
  multipleLabel: string
  avgLabel: string
  avgWertText: string | null
  calloutTitle: string
  wert: number
  text: string
  istGuenstiger: boolean
  sliderPosPct: number
  istForward: boolean
  forwardLabel: string | null
  forwardMultipleText: string | null
  trailingLabel: string | null
  trailingMultipleText: string | null
  trailingWert: number | null
  trailingText: string | null
  trailingSliderPosPct: number | null
}

function clampSliderPos(pctVal: number, hoeherIstGuenstiger: boolean): number {
  const sliderWert = hoeherIstGuenstiger ? -pctVal : pctVal
  return Math.max(6, Math.min(94, ((Math.max(-40, Math.min(40, sliderWert)) + 40) / 80) * 100))
}

function fmtMult(v: number): string {
  const r = Math.round(v * 10) / 10
  return `${r}x`
}

/**
 * Wählt bevorzugt das geschätzte Forward-Multiple zum aktuellen Geschäftsjahresende (z. B. FY26e EV/EBITDA)
 * inkl. Referenz auf das abgeschlossene Trailing-Jahr (FY25) und exakter 5Y-/10Y-Periodenangabe.
 */
export function ermittleFazitBewertung(opts: {
  fakten: Record<string, { label: string; text: string; wert: number | null } | undefined>
  reihen: Array<{
    id: string
    schnitt?: { jahre: number; wert: number } | null
    linien?: Array<{ id: string; punkte: Array<{ jahr: number; wert: number; schaetzung: boolean }> }>
  }>
  fazitFaktIds: string[]
}): FazitBewertung | null {
  const schnittJahre = (reiheId: string) => opts.reihen.find((r) => r.id === reiheId)?.schnitt?.jahre ?? 10

  // 1) Forward-Basis direkt aus der Bewertungsreihe (FY26e Estimate vs. historischer Durchschnitt + FY25 Trailing)
  const wunschEvEbitda = opts.fazitFaktIds.some(
    (id) => id.startsWith('reihe.ev_ebitda') || id.startsWith('val.fwd_ev_ebitda') || id.startsWith('val.ev_ebitda'),
  )
  const wunschKgv = opts.fazitFaktIds.some((id) => id.startsWith('reihe.kgv'))
  const wunschEvRev = opts.fazitFaktIds.some((id) => id.startsWith('reihe.ev_rev'))
  const reihePrio = wunschEvEbitda
    ? ['ev_ebitda', 'kgv', 'ev_rev']
    : wunschKgv
      ? ['kgv', 'ev_ebitda', 'ev_rev']
      : wunschEvRev
        ? ['ev_rev', 'ev_ebitda', 'kgv']
        : ['ev_ebitda', 'kgv', 'ev_rev']
  const multiLabelMap: Record<string, string> = {
    ev_ebitda: 'EV / EBITDA',
    kgv: 'P / E',
    ev_rev: 'EV / SALES',
  }

  for (const rid of reihePrio) {
    const r = opts.reihen.find((x) => x.id === rid)
    const punkte = r?.linien?.[0]?.punkte
    if (!r || !punkte?.length) continue
    const fwdPunkt = [...punkte]
      .filter((p) => p.schaetzung && Number.isFinite(p.wert) && p.wert > 0)
      .sort((a, b) => a.jahr - b.jahr)[0]
    const avgWert =
      r.schnitt?.wert != null && r.schnitt.wert > 0
        ? r.schnitt.wert
        : rid === 'ev_ebitda' && opts.fakten['val.ev_ebitda_mitte']?.wert != null && opts.fakten['val.ev_ebitda_mitte']!.wert! > 0
          ? opts.fakten['val.ev_ebitda_mitte']!.wert!
          : null
    if (!fwdPunkt || avgWert == null) continue

    const multipleLabel = multiLabelMap[rid] ?? 'EV / EBITDA'
    const avgLabel = r.schnitt ? `${r.schnitt.jahre}Y AVG` : '5Y AVG'
    const forwardShort = `FY${String(fwdPunkt.jahr).slice(-2)}e`
    const forwardLabel = `${forwardShort} Forward`
    const forwardAbstand = Math.round(((fwdPunkt.wert - avgWert) / avgWert) * 1000) / 10
    const forwardText = `${forwardAbstand > 0 ? '+' : ''}${forwardAbstand}%`

    const trailingPunkt = [...punkte]
      .filter((p) => !p.schaetzung && Number.isFinite(p.wert) && p.wert > 0)
      .sort((a, b) => a.jahr - b.jahr)
      .pop()
    const trailingLabel = trailingPunkt ? `FY${String(trailingPunkt.jahr).slice(-2)} Trailing` : null
    const trailingWert =
      trailingPunkt != null ? Math.round(((trailingPunkt.wert - avgWert) / avgWert) * 1000) / 10 : null
    const trailingText = trailingWert != null ? `${trailingWert > 0 ? '+' : ''}${trailingWert}%` : null

    return {
      faktId: `val.fwd_${rid}_abstand`,
      multipleLabel,
      avgLabel,
      avgWertText: fmtMult(avgWert),
      calloutTitle: `${multipleLabel} (${forwardShort}) VS. ${avgLabel}`,
      wert: forwardAbstand,
      text: forwardText,
      istGuenstiger: forwardAbstand <= 0,
      sliderPosPct: clampSliderPos(forwardAbstand, false),
      istForward: true,
      forwardLabel,
      forwardMultipleText: fmtMult(fwdPunkt.wert),
      trailingLabel,
      trailingMultipleText: trailingPunkt ? fmtMult(trailingPunkt.wert) : null,
      trailingWert,
      trailingText,
      trailingSliderPosPct: trailingWert != null ? clampSliderPos(trailingWert, false) : null,
    }
  }

  // 2) Fallback auf gespeicherte Abstand-Fakten
  const metaFuer = (faktId: string): { multipleLabel: string; avgLabel: string; hoeherIstGuenstiger: boolean; istForward: boolean } | null => {
    if (faktId === 'val.fwd_ev_ebitda_abstand') {
      return { multipleLabel: 'EV / EBITDA', avgLabel: `${schnittJahre('ev_ebitda')}Y AVG`, hoeherIstGuenstiger: false, istForward: true }
    }
    if (faktId === 'val.ev_ebitda_abstand') {
      return { multipleLabel: 'EV / EBITDA', avgLabel: '5Y AVG', hoeherIstGuenstiger: false, istForward: true }
    }
    if (faktId === 'reihe.ev_ebitda.abstand') {
      return { multipleLabel: 'EV / EBITDA', avgLabel: `${schnittJahre('ev_ebitda')}Y AVG`, hoeherIstGuenstiger: false, istForward: false }
    }
    if (faktId === 'reihe.kgv.abstand') {
      return { multipleLabel: 'P / E', avgLabel: `${schnittJahre('kgv')}Y AVG`, hoeherIstGuenstiger: false, istForward: false }
    }
    if (faktId === 'reihe.ev_rev.abstand') {
      return { multipleLabel: 'EV / SALES', avgLabel: `${schnittJahre('ev_rev')}Y AVG`, hoeherIstGuenstiger: false, istForward: false }
    }
    if (faktId === 'reihe.fcf_rendite.abstand') {
      return { multipleLabel: 'FCF YIELD', avgLabel: `${schnittJahre('fcf_rendite')}Y AVG`, hoeherIstGuenstiger: true, istForward: false }
    }
    return null
  }

  const standardReihe = [
    'val.fwd_ev_ebitda_abstand',
    'val.ev_ebitda_abstand',
    'reihe.ev_ebitda.abstand',
    'reihe.kgv.abstand',
    'reihe.ev_rev.abstand',
    'reihe.fcf_rendite.abstand',
  ]
  const reihenfolge = [...new Set([...opts.fazitFaktIds.filter((id) => metaFuer(id) != null), ...standardReihe])]

  for (const faktId of reihenfolge) {
    const f = opts.fakten[faktId]
    const meta = metaFuer(faktId)
    if (!f || !meta || f.wert == null || !Number.isFinite(f.wert)) continue
    const rund = Math.round(f.wert * 10) / 10
    const text = `${rund > 0 ? '+' : ''}${rund}%`
    const istGuenstiger = meta.hoeherIstGuenstiger ? rund >= 0 : rund <= 0
    return {
      faktId,
      multipleLabel: meta.multipleLabel,
      avgLabel: meta.avgLabel,
      avgWertText: null,
      calloutTitle: `${meta.multipleLabel} VS. ${meta.avgLabel}`,
      wert: rund,
      text,
      istGuenstiger,
      sliderPosPct: clampSliderPos(rund, meta.hoeherIstGuenstiger),
      istForward: meta.istForward,
      forwardLabel: meta.istForward ? 'Forward' : null,
      forwardMultipleText: null,
      trailingLabel: null,
      trailingMultipleText: null,
      trailingWert: null,
      trailingText: null,
      trailingSliderPosPct: null,
    }
  }
  return null
}

const PULLBACK_RE =
  /\b(pullback|pull\s+back|dip|dips|below\s+its\s+historical|below\s+(?:the\s+)?(?:historical\s+)?(?:average|middle)|pushes\s+the\s+multiple|cheaper|entry\s+point|buy\s+zone|accumulation|margin\s+of\s+safety|discount)\b/i

/**
 * Findet den absoluten Frame im Fazit-Block, ab dem über Rücksetzer / Dips unter den Durchschnitt
 * gesprochen wird, um die grüne TARGET ACCUMULATION ZONE animiert hervorzuheben.
 */
export function ermittlePullbackHighlightFrame(opts: {
  saetze: Array<{ text: string; visual: { szene: string } }>
  satzZeiten: Array<{ from: number; dauer: number; woerter?: WortZeit[] }>
  laufSaetze: number[]
}): number | null {
  const gueltig = opts.laufSaetze
    .map((si) => ({ s: opts.saetze[si], z: opts.satzZeiten[si] }))
    .filter((x): x is { s: NonNullable<typeof x.s>; z: NonNullable<typeof x.z> } => x.s != null && x.z != null)
  if (!gueltig.length) return null

  for (const { s, z } of gueltig) {
    if (!PULLBACK_RE.test(s.text)) continue
    const cue = findeCueFrameInSatz(
      z.woerter ?? [],
      s.text,
      z.from,
      z.dauer,
      ['pushes', 'below', 'pullback', 'dip', 'dips', 'discount', 'cheaper', 'accumulation', 'margin'],
      '',
    )
    return cue ?? z.from
  }

  const spanFrom = gueltig[0]!.z.from
  const spanEnde = Math.max(...gueltig.map((x) => x.z.from + x.z.dauer))
  return spanFrom + Math.round((spanEnde - spanFrom) * 0.42)
}

const VALUATION_TRANSITION_RE =
  /\b(how\s+do\s+we\s+price|price\s+a\s+(?:wide|narrow|no)?\s*moat|valuation|multiple|ev\/ebitda|p\/e\s+(?:ratio|multiple)|forward|pullback|accumulate|accumulation|buy\s+zone|below\s+its\s+historical|above\s+its\s+historical|historical\s+(?:average|middle)|entry\s+point|target\s+price)\b/i

/**
 * Sichert die streng monotone Szenen-Reihenfolge in Kapitel 7
 * (risiko_karte -> scorecard_spalten -> fazit_antwort -> disclaimer -> schluss),
 * damit nach der Scorecard niemals auf „Bull Case vs. Key Risks“ zurückgesprungen wird.
 */
export function korrigiereFazitSzenen<
  T extends { text: string; faktIds: string[]; visual: { szene: string; fokus?: string | null } },
>(saetze: T[]): T[] {
  let stage = 0
  return saetze.map((s) => {
    const sz = s.visual.szene
    if (sz === 'disclaimer' || sz === 'schluss') {
      stage = 3
      return s
    }
    const hatRisk = s.faktIds.some((id) => id.startsWith('risk.'))
    const hatSc = s.faktIds.some((id) => id.startsWith('sc.'))
    const hatVal = s.faktIds.some((id) => id.startsWith('val.') || id.startsWith('reihe.') || id === 'fazit.urteil')
    const willVal = hatVal || VALUATION_TRANSITION_RE.test(s.text)

    if (stage === 0) {
      if (sz === 'scorecard_spalten' || (hatSc && !hatRisk)) {
        if (willVal && !hatSc) {
          stage = 2
          return { ...s, visual: { ...s.visual, szene: 'fazit_antwort' } }
        }
        stage = 1
        return { ...s, visual: { ...s.visual, szene: 'scorecard_spalten' } }
      }
      if (sz === 'fazit_antwort' || (willVal && !hatRisk)) {
        stage = 2
        return { ...s, visual: { ...s.visual, szene: 'fazit_antwort' } }
      }
      return s
    }

    if (stage === 1) {
      if (sz === 'scorecard_spalten' && !willVal) return s
      if (sz === 'risiko_karte' && hatSc && !willVal) {
        return { ...s, visual: { ...s.visual, szene: 'scorecard_spalten' } }
      }
      stage = 2
      return sz === 'fazit_antwort' ? s : { ...s, visual: { ...s.visual, szene: 'fazit_antwort' } }
    }

    // stage >= 2 (fazit_antwort läuft): kein Rücksprung mehr auf Risiko oder Scorecard
    return sz === 'fazit_antwort' ? s : { ...s, visual: { ...s.visual, szene: 'fazit_antwort' } }
  })
}
