/**
 * Gemeinsame, deterministische Sync- & Bereinigungslogik für alle Aktien (Remotion, Web-Studio & CLI-V2).
 *
 * Kein `server-only` — läuft im Browser, in Next.js-Server-Routen, Remotion Studio und Node-Tests.
 *
 * Aufgaben:
 *  1. Aktienklassen- & Rechtsform-Suffixe aus Firmennamen und Voiceover-Texten entfernen
 *     (z. B. "Alphabet 'C'" -> "Alphabet", "Berkshire Hathaway 'B'" -> "Berkshire Hathaway").
 *  2. Token-basiertes Word-Level-Matching für Segmente & Geografien ohne Substring-False-Positives
 *     (nie wieder "the" -> "Other Americas" oder verfrühten Geo-Wechsel durch "international").
 *  3. Exakter Frame-Sync für den Übergang Produktsegmente -> Geografie anhand echter Wort-Timestamps.
 */

export type WortZeit = { text: string; from: number; bis: number }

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
): { lastIdx: number | null; anyMatchedInAll: boolean; firstMatchFrame: number | null } {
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

  let lastIdx: number | null = null
  let firstMatchFrame: number | null = null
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
      if (frameLimit == null || t0.from <= frameLimit) {
        lastIdx = matched.idx
      }
      i += matched.length - 1
    }
  }

  return { lastIdx, anyMatchedInAll, firstMatchFrame }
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
 * Kein automatischer Fallback auf das letzte Element!
 */
export function aktiverGeoIndexAusWoertern(opts: {
  woerter: WortZeit[]
  frameAbs: number
  geos: { name: string }[]
  fallbackGeoIdx?: number | null
}): number | null {
  const { woerter, frameAbs, geos, fallbackGeoIdx = null } = opts
  if (!geos.length) return null

  const patterns = baueGeoMatcher(geos)
  if (woerter.length > 0) {
    const res = scanLastMatchedIndex(woerter, frameAbs + 3, patterns)
    if (res.lastIdx != null) return res.lastIdx
    // Wenn irgendwann im Satz ein explizites Regionswort fällt, vorher NICHT highlighten (warten bis Wort kommt).
    if (res.anyMatchedInAll) return null
    return fallbackGeoIdx
  }

  return fallbackGeoIdx
}

/**
 * Erzeugt präzise Token-/Phrasen-Matcher für Produktsegmente.
 * Häufige Wörter, die in mehreren Segmenten vorkommen (z. B. "google"), gelten NICHT einzeln,
 * sondern nur als komplette Mehrwort-Phrase ("google cloud", "google search").
 */
export function baueSegmentMatcher(segmente: { name: string }[]): MatchPattern[] {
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
}): number | null {
  const { woerter, frameAbs, segmente, fallbackSegIdx = null } = opts
  if (!segmente.length) return null
  if (!woerter.length) return fallbackSegIdx

  const patterns = baueSegmentMatcher(segmente)
  const res = scanLastMatchedIndex(woerter, frameAbs + 3, patterns)
  if (res.lastIdx != null) return res.lastIdx
  if (res.anyMatchedInAll) return null
  return fallbackSegIdx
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

  // 2) Normalfall: Erster reiner geo.* Satz (nie vor lastSegPos, außer er hat kein seg.*)
  const hatExpliziteGeoFakten = saetze.some((s) => hatGeoFakt(s))
  if (hatExpliziteGeoFakten) {
    for (let p = 0; p < saetze.length; p++) {
      const s = saetze[p]!
      if (hatGeoFakt(s) && !hatSegFakt(s)) {
        if (s.woerter.length > 0) {
          let firstCueFrame: number | null = null
          const geoScan = scanLastMatchedIndex(s.woerter, null, geoPatterns, (f) => {
            if (firstCueFrame == null) firstCueFrame = f
          })
          const firstTrigger = minNullable(geoScan.firstMatchFrame, firstCueFrame)
          // Wenn das Geo-Signal erst spät im Übergangssatz fällt (ab Wort 5+), exakt auf Wort schneiden; sonst sauber zu Satzbeginn
          if (firstTrigger != null && s.woerter[4] && firstTrigger > s.woerter[4]!.from) {
            return firstTrigger
          }
        }
        return s.from
      }
    }
  }

  // 3) Legacy-Fallback ohne geo.*-Fakten: nur NACH dem letzten Segment-Satz und nur bei echtem Geo-Signal
  for (let p = lastSegPos + 1; p < saetze.length; p++) {
    const s = saetze[p]!
    if (s.woerter.length > 0) {
      let firstCueFrame: number | null = null
      const geoScan = scanLastMatchedIndex(s.woerter, null, geoPatterns, (f) => {
        if (firstCueFrame == null) firstCueFrame = f
      })
      const switchFrame = minNullable(geoScan.firstMatchFrame, firstCueFrame)
      if (switchFrame != null) {
        return firstCueFrame != null && s.woerter[4] && firstCueFrame <= s.woerter[4]!.from ? s.from : switchFrame
      }
    } else if (EXPLICIT_GEO_TEXT_RE.test(s.text)) {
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
