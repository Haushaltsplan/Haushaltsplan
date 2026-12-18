/**
 * ElevenLabs v4 Sanity-Check, Trennung von `display_text` vs. `tts_text` & erweiterbares Finanz-Dictionary.
 * Formatiert alle Zahlen, Währungen, Vorzeichen, Multiples, Ticker und Finanz-Abkürzungen
 * sauber ausgeschrieben, damit Eleven v4 beim Vorlesen nichts verschluckt — während `display_text`
 * komplett frei von `[...]`-Audio-Tags und phonetischen Umschreibungen für Remotion bleibt.
 */
import { createHash } from 'node:crypto'
import { entferneSsmlTags } from '@/lib/youtube/elevenlabs-modell'
import { bereinigeAktienklassenImText, bereinigeDoppelteArtikel } from '@/lib/youtube/longform/longform-sync'

export type TtsSanityIssue = {
  token: string
  reason: string
}

export type TtsFormatOptions = {
  ticker?: string
  companyName?: string
  tickerMap?: Record<string, string>
  preserveAudioTags?: boolean
  maxTagsPerParagraph?: number
}

/** Verbindliche Whitelist erlaubter ElevenLabs-v4-Inline-Audio-Tags (seriöse Finance-Moderation). */
export const ELEVENLABS_V4_AUDIO_TAGS = [
  'curious',
  'serious',
  'leaning in',
  'calm, measured',
  'pause',
] as const

export type ElevenLabsV4AudioTag = (typeof ELEVENLABS_V4_AUDIO_TAGS)[number]

const ALLOWED_TAG_MAP = new Map<string, ElevenLabsV4AudioTag>(
  ELEVENLABS_V4_AUDIO_TAGS.map((tag) => [tag.toLowerCase().replace(/\s+/g, ' '), tag]),
)

function normAudioTagName(inner: string): ElevenLabsV4AudioTag | null {
  const key = inner.trim().toLowerCase().replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ')
  return ALLOWED_TAG_MAP.get(key) ?? null
}

/**
 * Entfernt ALLE `[...]`-Audio-Tags und `<...>`-SSML-Tags restlos.
 * Ergibt den sauberen `display_text` für Remotion-Visuals, Captions, Untertitel & Prüfer.
 */
export function bereinigeDisplayText(raw: string): string {
  if (!raw) return ''
  const ohneSsml = entferneSsmlTags(raw)
  const ohneTags = ohneSsml.replace(/\[[^\]]{1,48}\]/g, ' ')
  return bereinigeDoppelteArtikel(
    ohneTags
      .replace(/\r?\n+/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1')
      .replace(/([—–])\s+([,.;:!?])/g, '$2')
      .replace(/\s{2,}/g, ' ')
      .trim(),
  )
}

/**
 * Lässt ausschließlich die erlaubten ElevenLabs-v4-Audio-Tags durch und begrenzt sie
 * auf maximal `maxProAbsatz` (Standard: 2) pro Absatz, damit die Stimme seriös & natürlich bleibt.
 */
export function bereinigeUndBegrenzeAudioTags(raw: string, maxProAbsatz = 2): string {
  if (!raw) return ''
  const ohneSsml = entferneSsmlTags(raw)
  const paragraphs = ohneSsml.split(/\n{2,}/)
  const cleanedParagraphs = paragraphs.map((para) => {
    let count = 0
    return para
      .replace(/\[([^\]]{1,48})\]/g, (_, inner: string) => {
        const canonical = normAudioTagName(inner)
        if (!canonical) return ' '
        if (count >= maxProAbsatz) return ' '
        count += 1
        return `[${canonical}]`
      })
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1')
      .trim()
  })
  return cleanedParagraphs.filter(Boolean).join('\n\n')
}

export type FinanceTtsRule = {
  label: string
  pattern: RegExp
  replacement: string
}

/**
 * Erweiterbares Aussprache-Dictionary für Finanzbegriffe in Eleven v4.
 * Reihenfolge ist bewusst von spezifisch (z. B. EV/EBITDA, Non-GAAP) nach allgemein (EBITDA, GAAP).
 */
export const FINANCE_TTS_DICTIONARY: readonly FinanceTtsRule[] = [
  { label: 'S&P 500', pattern: /\bS&P\s*500\b/gi, replacement: 'S and P 500' },
  { label: 'Nasdaq 100', pattern: /\bNasdaq[-\s]*100\b/gi, replacement: 'Nasdaq 100' },
  { label: 'Rule 10b5-1', pattern: /\b10b5-1\b/gi, replacement: 'ten b five one' },
  { label: '10Y Avg', pattern: /\b10Y\s+Avg\b/gi, replacement: 'ten year average' },
  { label: '10Y', pattern: /\b10Y\b/gi, replacement: 'ten year' },
  { label: '5Y', pattern: /\b5Y\b/gi, replacement: 'five year' },
  { label: '2Y', pattern: /\b2Y\b/gi, replacement: 'two year' },
  { label: 'EV/EBITDA', pattern: /\bEV\s*\/\s*EBITDA\b/gi, replacement: 'E V to E-bit-dah' },
  { label: 'Net Debt/EBITDA', pattern: /\bNet\s+Debt\s*\/\s*EBITDA\b/gi, replacement: 'net debt to E-bit-dah' },
  { label: 'EBITDA', pattern: /\bEBITDA\b/gi, replacement: 'E-bit-dah' },
  { label: 'Non-GAAP', pattern: /\bNon[-\s]?GAAP\b/gi, replacement: 'non-gap' },
  { label: 'GAAP', pattern: /\bGAAP\b/g, replacement: 'gap' },
  { label: 'EV/Sales', pattern: /\bEV\s*\/\s*Sales\b/gi, replacement: 'E V to sales' },
  { label: 'Price/Book', pattern: /\bPrice\s*\/\s*Book\b/gi, replacement: 'price to book' },
  { label: 'P/B', pattern: /\bP\s*\/\s*B\b/gi, replacement: 'price to book' },
  { label: 'Forward P/E', pattern: /\bForward\s+P\s*\/\s*E\b/gi, replacement: 'forward P E' },
  { label: 'P/E', pattern: /\bP\s*\/\s*E\b/gi, replacement: 'P E' },
  { label: 'FCF Yield', pattern: /\bFCF\s+Yield\b/gi, replacement: 'free cash flow yield' },
  { label: 'FCF', pattern: /\bFCF\b/g, replacement: 'free cash flow' },
  { label: 'CapEx', pattern: /\bCapEx\b/gi, replacement: 'capital expenditures' },
  { label: 'SBC', pattern: /\bSBC\b/g, replacement: 'stock-based compensation' },
  { label: 'TTM', pattern: /\bTTM\b/g, replacement: 'trailing twelve months' },
  { label: 'YoY', pattern: /\bYoY\b/g, replacement: 'year over year' },
  { label: 'QoQ', pattern: /\bQoQ\b/g, replacement: 'quarter over quarter' },
  { label: 'CAGR', pattern: /\bCAGR\b/g, replacement: 'compound annual growth rate' },
  { label: 'ROIC', pattern: /\bROIC\b/g, replacement: 'R O I C' },
  { label: 'ROE', pattern: /\bROE\b/g, replacement: 'R O E' },
  { label: 'WACC', pattern: /\bWACC\b/g, replacement: 'WACC' },
  { label: 'EPS', pattern: /\bEPS\b/g, replacement: 'earnings per share' },
  { label: 'bps', pattern: /\bbps\b/gi, replacement: 'basis points' },
  { label: '/yr', pattern: /\b\/\s*yr\b/gi, replacement: ' per year' },
  { label: 'p.a.', pattern: /\bp\.a\./gi, replacement: 'per year' },
  { label: 'pp', pattern: /\bpp\b/g, replacement: 'percentage points' },
]

const SCALE_WORDS: Record<string, string> = {
  k: 'thousand',
  m: 'million',
  b: 'billion',
  t: 'trillion',
}

function normalisiereTickerTokens(text: string, opts?: TtsFormatOptions): string {
  const tickerUpper = opts?.ticker?.trim().toUpperCase()
  const cleanCompany = opts?.companyName?.trim()
  const map = new Map<string, string>()
  if (opts?.tickerMap) {
    for (const [k, v] of Object.entries(opts.tickerMap)) {
      if (k.trim() && v.trim()) map.set(k.replace(/^\$/, '').trim().toUpperCase(), v.trim())
    }
  }
  if (tickerUpper && cleanCompany) {
    map.set(tickerUpper, cleanCompany)
  }

  return text.replace(/\$([A-Z]{1,5}(?:\.[A-Z])?)\b/g, (_, sym: string) => {
    const upper = sym.toUpperCase()
    return map.get(upper) ?? upper
  })
}

/**
 * Wandelt Finanz-Schreibweisen in sauber aussprechbares Eleven-v4-Englisch um.
 * Bewahrt Gedankenstriche (`—`) für natürliche Atempausen und (optional) geprüfte Eleven-v4-Audio-Tags.
 * Beispiele:
 *   "$NOW EBITDA" -> "ServiceNow E-bit-dah" (mit Kontext) bzw. "NOW E-bit-dah"
 *   "GAAP EPS"    -> "gap earnings per share"
 *   "19.1x"       -> "19.1 times"
 *   "$906M"       -> "906 million dollars"
 *   "-2.1%"       -> "minus 2 point 1 percent"
 */
export function formatiereFuerElevenLabs(raw: string, opts?: TtsFormatOptions): string {
  const preserveTags = opts?.preserveAudioTags !== false
  const tagMax = opts?.maxTagsPerParagraph ?? 2

  let vorverarbeitet = bereinigeDoppelteArtikel(
    bereinigeAktienklassenImText(
      preserveTags ? bereinigeUndBegrenzeAudioTags(raw, tagMax) : bereinigeDisplayText(raw),
    )
      .replace(/\r?\n+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )

  // Whitelisted Inline-Audio-Tags sicher zwischenspeichern, damit Zahlen/Kürzel-Regeln sie nicht verfälschen
  const savedTags: string[] = []
  if (preserveTags) {
    vorverarbeitet = vorverarbeitet.replace(/\[([^\]]{1,48})\]/g, (full, inner: string) => {
      const canonical = normAudioTagName(inner)
      if (!canonical) return ' '
      const idx = savedTags.push(`[${canonical}]`) - 1
      return `__ELTAG_${idx}__`
    })
  }

  let t = normalisiereTickerTokens(vorverarbeitet, opts)

  // 1. Typografische Zeichen vereinheitlichen — Gedankenstriche (`—`) für natürliche v4-Atempausen erhalten!
  t = t
    .replace(/\s*—\s*/g, ' — ')
    .replace(/–/g, ', ')
    .replace(/−/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\(([^()]{1,80})\)/g, ', $1,')
    .replace(/([$€£¥]\s*\d[\d,]*)\.0+(?=\s*(?:[KMBT]\b|thousand\b|million\b|billion\b|trillion\b|[\s,.;!?]|$))/gi, '$1')
    .replace(/\b(\d+)\.0+(?=\s*(?:%|x\b|years?\b|months?\b|quarters?\b|days?\b|times\b|percent\b|percentage\s+points?\b|basis\s+points?\b|bps\b|pp\b|points?\b|out\s+of\b|\/\s*(?:10|20|40|100)\b|[KMBT]\b|thousand\b|million\b|billion\b|trillion\b|dollars?\b|euros?\b|pounds?\b))/gi, '$1')

  // 2. Perioden vor Finanz-Dictionary
  t = t
    .replace(/\bFY\s?(\d{4})E\b/gi, 'estimated fiscal year $1')
    .replace(/\bFY\s?(\d{4})\b/gi, 'fiscal year $1')
    .replace(/\bFY\s?(\d{2})E\b/gi, 'estimated fiscal year 20$1')
    .replace(/\bFY\s?(\d{2})\b/gi, 'fiscal year 20$1')

  // 3. Erweiterbares Finanz-Aussprache-Dictionary (EBITDA -> E-bit-dah, GAAP -> gap, ...)
  for (const rule of FINANCE_TTS_DICTIONARY) {
    t = t.replace(rule.pattern, rule.replacement)
  }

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

  // 5. Nackte Zahlen mit M/B/T/K Suffix: "906M" -> "906 million"
  t = t.replace(/(?<![A-Za-z])([+-])?(\d+(?:\.\d+)?)\s*([KMBT])\b/g, (_, sign, num, suf) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    const word = SCALE_WORDS[String(suf).toLowerCase()] ?? ''
    return `${prefix}${num} ${word}`
  })

  // 6. Prozentangaben: Dezimalprozent mit "point" ausschreiben
  t = t.replace(/(?<![A-Za-z0-9])([+-])?\s*(\d+)(?:\.(\d+))?\s*%/g, (_, sign, whole, dec) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    return dec && !/^0+$/.test(dec) ? `${prefix}${whole} point ${dec} percent` : `${prefix}${whole} percent`
  })
  t = t.replace(/(?<![A-Za-z0-9])([+-])?\s*(\d+)\.(\d+)\s+(percentage points|percent)\b/gi, (_, sign, whole, dec, unit) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    const cleanUnit = String(unit).toLowerCase()
    return /^0+$/.test(dec) ? `${prefix}${whole} ${cleanUnit}` : `${prefix}${whole} point ${dec} ${cleanUnit}`
  })

  // 7. Vorzeichen vor "percentage points"
  t = t.replace(/(?<![A-Za-z0-9])([+-])(\d+(?:\.\d+)?)\s+(percentage points|percent)\b/gi, (_, sign, num, unit) => {
    const prefix = sign === '-' ? 'minus ' : 'plus '
    return `${prefix}${num} ${unit.toLowerCase()}`
  })

  // 8. Multiples: "19.1x" -> "19.1 times"
  t = t.replace(/(?<![A-Za-z0-9])([+-])?(\d+(?:\.\d+)?)x\b/gi, (_, sign, num) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    return `${prefix}${num} times`
  })

  // 9. Scores / Brüche: "8/10" -> "8 out of 10"
  t = t.replace(/\b(\d{1,2}(?:\.\d+)?)\s*\/\s*(10|40|100)\b/g, '$1 out of $2')

  // 10. Verbleibende negative Zahlen mit führendem Minus
  t = t.replace(/(^|[\s,(])-(\d+(?:\.\d+)?)\b/g, '$1minus $2')

  // 11. Aufräumen & Audio-Tags wieder einsetzen
  t = bereinigeDoppelteArtikel(
    t
      .replace(/\s+,/g, ',')
      .replace(/,\s*,+/g, ',')
      .replace(/\s+\./g, '.')
      .replace(/\s{2,}/g, ' ')
      .trim(),
  )

  if (savedTags.length > 0) {
    t = t.replace(/__ELTAG_(\d+)__/g, (_, idxStr: string) => savedTags[Number(idxStr)] ?? '')
    t = t.replace(/\s{2,}/g, ' ').trim()
  }

  return t
}

/**
 * Liefert konsequent getrennte `display_text`- (für Remotion/Captions) und `tts_text`-Versionen (für Eleven v4).
 */
export function baueTtsUndDisplayText(
  raw: string,
  opts?: TtsFormatOptions,
): { display_text: string; tts_text: string } {
  const display_text = bereinigeDisplayText(raw)
  const tts_text = formatiereFuerElevenLabs(raw, opts)
  return { display_text, tts_text }
}

/**
 * Schneidet nur die ersten ~`targetSeconds` (Standard 30s) satzsauber für den schnellen Hook-Test heraus.
 */
export function extrahiereHookTestText(
  raw: string,
  opts?: TtsFormatOptions & { targetSeconds?: number; wpm?: number },
): { display_text: string; tts_text: string; estimatedSeconds: number } {
  const targetSec = Math.max(10, opts?.targetSeconds ?? 30)
  const wpm = opts?.wpm ?? 155
  const maxWords = Math.max(25, Math.round((targetSec / 60) * wpm))

  const taggedParagraphs = bereinigeUndBegrenzeAudioTags(raw, opts?.maxTagsPerParagraph ?? 2)
  const sentences = taggedParagraphs
    .replace(/\r?\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean)

  const picked: string[] = []
  let wordCount = 0
  for (const s of sentences) {
    const cleanWords = bereinigeDisplayText(s).split(/\s+/).filter(Boolean).length
    if (picked.length >= 2 && wordCount + cleanWords > maxWords) break
    picked.push(s)
    wordCount += cleanWords
    if (wordCount >= maxWords) break
  }

  const snippetRaw = picked.join(' ').trim() || raw
  const { display_text, tts_text } = baueTtsUndDisplayText(snippetRaw, opts)
  const actualWords = display_text.split(/\s+/).filter(Boolean).length
  return {
    display_text,
    tts_text,
    estimatedSeconds: Math.max(1, Math.round((actualWords / wpm) * 60)),
  }
}

/** Wählt satzweise die ersten ~`targetSeconds` (mind. 2 Sätze) für den Hook-Stimmtest aus. */
export function waehleHookTestSaetze<T extends { text: string }>(
  saetze: T[],
  targetSeconds = 30,
  wpm = 155,
): T[] {
  const maxWords = Math.max(25, Math.round((targetSeconds / 60) * wpm))
  const out: T[] = []
  let words = 0
  for (const s of saetze) {
    const wc = bereinigeDisplayText(s.text).split(/\s+/).filter(Boolean).length
    if (out.length >= 2 && words + wc > maxWords) break
    out.push(s)
    words += wc
    if (words >= maxWords) break
  }
  return out
}

/**
 * Prüft den fertig aufbereiteten TTS-Text auf Restmuster, die Eleven v4 verschlucken könnte.
 * Ignoriert gültige `[curious]` / `[serious]` / `[leaning in]` / `[calm, measured]` / `[pause]` Tags.
 */
export function pruefeTtsSanity(ttsText: string): TtsSanityIssue[] {
  const withoutValidTags = ttsText.replace(/\[([^\]]{1,48})\]/g, (full, inner: string) =>
    normAudioTagName(inner) ? ' ' : full,
  )
  const issues: TtsSanityIssue[] = []
  const checks: { re: RegExp; reason: string }[] = [
    { re: /[$€£¥]\d/g, reason: 'Unformatiertes Währungszeichen gefunden' },
    { re: /\$[A-Z]{1,5}\b/g, reason: 'Unaufgelöstes Ticker-Prefix ($) gefunden' },
    { re: /\bEBITDA\b/gi, reason: 'Unformatiertes EBITDA (soll E-bit-dah sein)' },
    { re: /\bGAAP\b/g, reason: 'Unformatiertes GAAP (soll gap sein)' },
    { re: /<[^>]+>/g, reason: 'Veralteter SSML-XML-Tag gefunden' },
    { re: /\d\s*%/g, reason: 'Unformatiertes %-Zeichen gefunden' },
    { re: /\b\d+(?:\.\d+)?[MBKT]\b/g, reason: 'Abgekürzte Einheit (K/M/B/T) gefunden' },
    { re: /\b\d+(?:\.\d+)?x\b/gi, reason: 'Unformatiertes Multiple (x) gefunden' },
    { re: /(^|\s)[+-]\d/g, reason: 'Vorzeichen (+/-) direkt vor Zahl gefunden' },
    { re: /\b\d+\/\d+\b/g, reason: 'Schrägstrich-Score (z. B. 8/10) gefunden' },
    { re: /\b(?:a|an)\s+another\b|\b(the|a|an)\s+\1\b/gi, reason: 'Doppelter Artikel gefunden' },
    { re: /\b\d+\.0+\b|\bpoint\s+0+\b/gi, reason: 'Unnötige ".0"- bzw. "point 0"-Aussprache gefunden' },
  ]
  for (const { re, reason } of checks) {
    for (const m of withoutValidTags.matchAll(re)) {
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
  tempo?: number
}): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        opts.ttsText.trim(),
        opts.voiceId,
        opts.modelId,
        opts.stability,
        opts.similarity,
        opts.tempo ?? 1,
      ]),
    )
    .digest('hex')
    .slice(0, 16)
}
