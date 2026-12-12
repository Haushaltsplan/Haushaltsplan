/**
 * ElevenLabs Sanity-Check & TTS-Normalizer (GEMINI.md).
 * Formatiert alle Zahlen, Währungen, Vorzeichen, Multiples und Finanz-Abkürzungen
 * sauber ausgeschrieben, damit ElevenLabs beim Vorlesen nichts verschluckt.
 */
import { createHash } from 'node:crypto'
import { bereinigeAktienklassenImText, bereinigeDoppelteArtikel } from '@/lib/youtube/longform/longform-sync'

export type TtsSanityIssue = {
  token: string
  reason: string
}

const SCALE_WORDS: Record<string, string> = {
  k: 'thousand',
  m: 'million',
  b: 'billion',
  t: 'trillion',
}

/**
 * Wandelt Finanz-Schreibweisen in sauber aussprechbares Englisch um.
 * Beispiele:
 *   "$906M"       -> "906 million dollars"
 *   "906M"        -> "906 million"
 *   "-$12.4B"     -> "minus 12.4 billion dollars"
 *   "$10,000"     -> "10,000 dollars"
 *   "-2.1%"       -> "minus 2.1 percent"
 *   "+14.5%"      -> "plus 14.5 percent"
 *   "28.4x"       -> "28.4 times"
 *   "34/40"       -> "34 out of 40"
 *   "FY2025"      -> "fiscal year 2025"
 *   "10Y Avg"     -> "ten year average"
 *   "EV/EBITDA"   -> "E V to EBITDA"
 */
export function formatiereFuerElevenLabs(raw: string): string {
  let t = bereinigeDoppelteArtikel(bereinigeAktienklassenImText(raw).replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim())

  // 1. Typografische Zeichen & Minuszeichen vereinheitlichen
  t = t
    .replace(/[–—]/g, ', ')
    .replace(/−/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\(([^()]{1,80})\)/g, ', $1,')
    .replace(/([$€£¥]\s*\d[\d,]*)\.0+(?=\s*(?:[KMBT]\b|thousand\b|million\b|billion\b|trillion\b|[\s,.;!?]|$))/gi, '$1')
    .replace(/\b(\d+)\.0+(?=\s*(?:%|x\b|years?\b|months?\b|quarters?\b|days?\b|times\b|percent\b|percentage\s+points?\b|basis\s+points?\b|bps\b|pp\b|points?\b|out\s+of\b|\/\s*(?:10|20|40|100)\b|[KMBT]\b|thousand\b|million\b|billion\b|trillion\b|dollars?\b|euros?\b|pounds?\b))/gi, '$1')

  // 2. Indizes & feste Begriffe vor Zahlen-Regeln
  t = t
    .replace(/\bS&P\s*500\b/gi, 'S and P 500')
    .replace(/\bNasdaq[-\s]*100\b/gi, 'Nasdaq 100')
    .replace(/\b10b5-1\b/gi, 'ten b five one')
    .replace(/\b10Y\s+Avg\b/gi, 'ten year average')
    .replace(/\b10Y\b/gi, 'ten year')
    .replace(/\b5Y\b/gi, 'five year')
    .replace(/\b2Y\b/gi, 'two year')
    .replace(/\bFY\s?(\d{4})E\b/gi, 'estimated fiscal year $1')
    .replace(/\bFY\s?(\d{4})\b/gi, 'fiscal year $1')
    .replace(/\bFY\s?(\d{2})E\b/gi, 'estimated fiscal year 20$1')
    .replace(/\bFY\s?(\d{2})\b/gi, 'fiscal year 20$1')

  // 3. Finanz-Ratios & Kürzel
  t = t
    .replace(/\bEV\s*\/\s*EBITDA\b/gi, 'E V to EBITDA')
    .replace(/\bEV\s*\/\s*Sales\b/gi, 'E V to sales')
    .replace(/\bPrice\s*\/\s*Book\b/gi, 'price to book')
    .replace(/\bP\s*\/\s*B\b/gi, 'price to book')
    .replace(/\bForward\s+P\s*\/\s*E\b/gi, 'forward P E')
    .replace(/\bP\s*\/\s*E\b/gi, 'P E')
    .replace(/\bNet\s+Debt\s*\/\s*EBITDA\b/gi, 'net debt to EBITDA')
    .replace(/\bFCF\s+Yield\b/gi, 'free cash flow yield')
    .replace(/\bFCF\b/g, 'free cash flow')
    .replace(/\bCapEx\b/gi, 'capital expenditures')
    .replace(/\bSBC\b/g, 'stock-based compensation')
    .replace(/\bTTM\b/g, 'trailing twelve months')
    .replace(/\bYoY\b/gi, 'year over year')
    .replace(/\bCAGR\b/g, 'compound annual growth rate')
    .replace(/\bROIC\b/g, 'R O I C')
    .replace(/\bWACC\b/g, 'WACC')
    .replace(/\bEPS\b/g, 'earnings per share')
    .replace(/\b\/\s*yr\b/gi, ' per year')
    .replace(/\bp\.a\./gi, 'per year')
    .replace(/\bpp\b/g, 'percentage points')

  // 4. Alle Währungen ($, €, £, ¥, C$, A$, HK$, CHF, DKK, SEK, NOK, EUR, GBP, USD)
  const CCY_PATTERNS: { rePrefix: string; word: string }[] = [
    { rePrefix: 'C\\$', word: 'Canadian dollars' },
    { rePrefix: 'A\\$', word: 'Australian dollars' },
    { rePrefix: 'HK\\$', word: 'Hong Kong dollars' },
    { rePrefix: '\\$', word: 'dollars' },
    { rePrefix: '€', word: 'euros' },
    { rePrefix: '£', word: 'pounds' },
    { rePrefix: '¥', word: 'yen' },
    { rePrefix: '\\bCHF\\b', word: 'Swiss francs' },
    { rePrefix: '\\bDKK\\b', word: 'Danish kroner' },
    { rePrefix: '\\bSEK\\b', word: 'Swedish kronor' },
    { rePrefix: '\\bNOK\\b', word: 'Norwegian kroner' },
    { rePrefix: '\\bEUR\\b', word: 'euros' },
    { rePrefix: '\\bGBP\\b', word: 'pounds' },
    { rePrefix: '\\bUSD\\b', word: 'dollars' },
  ]
  for (const { rePrefix, word } of CCY_PATTERNS) {
    t = t.replace(
      new RegExp(`([+-])?\\s*${rePrefix}\\s*(\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?)\\s*([KMBT])\\b`, 'gi'),
      (_, sign, num, suf) => {
        const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
        const scaleWord = SCALE_WORDS[String(suf).toLowerCase()] ?? ''
        return `${prefix}${num} ${scaleWord} ${word}`
      },
    )
    t = t.replace(
      new RegExp(`([+-])?\\s*${rePrefix}\\s*(\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?)\\s+(thousand|million|billion|trillion)\\b`, 'gi'),
      (_, sign, num, scale) => {
        const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
        return `${prefix}${num} ${String(scale).toLowerCase()} ${word}`
      },
    )
    t = t.replace(
      new RegExp(`([+-])?\\s*${rePrefix}\\s*(\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?)\\b`, 'gi'),
      (_, sign, num) => {
        const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
        return `${prefix}${num} ${word}`
      },
    )
  }

  // 7. Nackte Zahlen mit M/B/T/K Suffix: "906M" -> "906 million"
  t = t.replace(/(?<![A-Za-z])([+-])?(\d+(?:\.\d+)?)\s*([KMBT])\b/g, (_, sign, num, suf) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    const word = SCALE_WORDS[String(suf).toLowerCase()] ?? ''
    return `${prefix}${num} ${word}`
  })

  // 8. Prozentangaben: Dezimalprozent mit "point" ausschreiben, damit ElevenLabs nichts doppelt oder verschluckt
  // "-2.1%" -> "minus 2 point 1 percent", "7.4%" -> "7 point 4 percent", "10%" -> "10 percent"
  t = t.replace(/(?<![A-Za-z0-9])([+-])?\s*(\d+)(?:\.(\d+))?\s*%/g, (_, sign, whole, dec) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    return dec && !/^0+$/.test(dec) ? `${prefix}${whole} point ${dec} percent` : `${prefix}${whole} percent`
  })
  // Bereits ausgeschriebene Dezimalprozente wie "7.4 percent" ebenfalls mit "point" normalisieren
  t = t.replace(/(?<![A-Za-z0-9])([+-])?\s*(\d+)\.(\d+)\s+(percentage points|percent)\b/gi, (_, sign, whole, dec, unit) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    const cleanUnit = String(unit).toLowerCase()
    return /^0+$/.test(dec) ? `${prefix}${whole} ${cleanUnit}` : `${prefix}${whole} point ${dec} ${cleanUnit}`
  })

  // 9. Vorzeichen vor "percentage points": "+18.4 percentage points"
  t = t.replace(/(?<![A-Za-z0-9])([+-])(\d+(?:\.\d+)?)\s+(percentage points|percent)\b/gi, (_, sign, num, unit) => {
    const prefix = sign === '-' ? 'minus ' : 'plus '
    return `${prefix}${num} ${unit.toLowerCase()}`
  })

  // 10. Multiples: "28.4x" -> "28.4 times"
  t = t.replace(/(?<![A-Za-z0-9])([+-])?(\d+(?:\.\d+)?)x\b/gi, (_, sign, num) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    return `${prefix}${num} times`
  })

  // 11. Scores / Brüche: "8/10" -> "8 out of 10", "34/40" -> "34 out of 40"
  t = t.replace(/\b(\d{1,2}(?:\.\d+)?)\s*\/\s*(10|40|100)\b/g, '$1 out of $2')

  // 12. Verbleibende negative Zahlen mit führendem Minus (nicht Teil von Bindestrich-Wörtern wie "10-year")
  t = t.replace(/(^|[\s,(])-(\d+(?:\.\d+)?)\b/g, '$1minus $2')

  // 13. Aufräumen von Interpunktion, Leerzeichen & eventuellen Rest-Doppelartikeln
  t = bereinigeDoppelteArtikel(
    t
      .replace(/\s+,/g, ',')
      .replace(/,\s*,+/g, ',')
      .replace(/\s+\./g, '.')
      .replace(/\s{2,}/g, ' ')
      .trim(),
  )

  return t
}

/**
 * Prüft den fertig aufbereiteten TTS-Text auf Restmuster, die ElevenLabs verschlucken könnte.
 */
export function pruefeTtsSanity(ttsText: string): TtsSanityIssue[] {
  const issues: TtsSanityIssue[] = []
  const checks: { re: RegExp; reason: string }[] = [
    { re: /[$€£¥]\d/g, reason: 'Unformatiertes Währungszeichen gefunden' },
    { re: /\d\s*%/g, reason: 'Unformatiertes %-Zeichen gefunden' },
    { re: /\b\d+(?:\.\d+)?[MBKT]\b/g, reason: 'Abgekürzte Einheit (K/M/B/T) gefunden' },
    { re: /\b\d+(?:\.\d+)?x\b/gi, reason: 'Unformatiertes Multiple (x) gefunden' },
    { re: /(^|\s)[+-]\d/g, reason: 'Vorzeichen (+/-) direkt vor Zahl gefunden' },
    { re: /\b\d+\/\d+\b/g, reason: 'Schrägstrich-Score (z. B. 8/10) gefunden' },
    { re: /\b(?:a|an)\s+another\b|\b(the|a|an)\s+\1\b/gi, reason: 'Doppelter Artikel gefunden' },
    { re: /\b\d+\.0+\b|\bpoint\s+0+\b/gi, reason: 'Unnötige ".0"- bzw. "point 0"-Aussprache gefunden' },
  ]
  for (const { re, reason } of checks) {
    for (const m of ttsText.matchAll(re)) {
      issues.push({ token: m[0].trim(), reason })
    }
  }
  return issues
}

/**
 * Stabiler SHA-256 Hash für kapitelweises ElevenLabs-Caching.
 */
export function berechneKapitelHash(opts: {
  ttsText: string
  voiceId: string
  modelId: string
  stability: number
  similarity: number
}): string {
  return createHash('sha256')
    .update(JSON.stringify([opts.ttsText.trim(), opts.voiceId, opts.modelId, opts.stability, opts.similarity]))
    .digest('hex')
    .slice(0, 16)
}
