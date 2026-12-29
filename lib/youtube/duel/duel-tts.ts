/**
 * Browser-sichere TTS-Aufbereitung & Sanity-Prüfung für Head-to-Head Stock Duels.
 * Normalisiert Q1–Q4, YoY, QoQ, bps, Multiples, Währungen, %, und XX/100 Scores für ElevenLabs.
 */
import { ELEVENLABS_V4_STABILITY_DEFAULT, entferneSsmlTags, klemmeV4Stability } from '../elevenlabs-modell'
import {
  bereinigeDisplayText,
  bereinigeUndBegrenzeAudioTags,
  strippeGueltigeAudioTags,
} from '../longform-v2/display-text'
import { bereinigeAktienklassenImText, bereinigeDoppelteArtikel } from '../longform/longform-sync'

export type DuelTtsIssue = {
  token: string
  reason: string
}

export type DuelTtsFormatOptions = {
  tickerMap?: Record<string, string>
  preserveAudioTags?: boolean
  maxTagsPerParagraph?: number
}

const SCALE_WORDS: Record<string, string> = {
  k: 'thousand',
  m: 'million',
  b: 'billion',
  t: 'trillion',
}

export function formatiereDuelFuerElevenLabs(raw: string, opts?: DuelTtsFormatOptions): string {
  const preserveTags = opts?.preserveAudioTags !== false
  const tagCleaned = preserveTags
    ? bereinigeUndBegrenzeAudioTags(raw, opts?.maxTagsPerParagraph ?? 2)
    : bereinigeDisplayText(raw)

  let t = bereinigeDoppelteArtikel(
    bereinigeAktienklassenImText(entferneSsmlTags(tagCleaned)).replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim(),
  )

  if (opts?.tickerMap) {
    for (const [ticker, company] of Object.entries(opts.tickerMap)) {
      const cleanTicker = ticker.replace(/[^A-Za-z0-9.]/g, '')
      if (!cleanTicker || !company.trim()) continue
      t = t.replace(new RegExp(`\\$${cleanTicker.replace('.', '\\.')}\\b`, 'g'), company.trim())
    }
  }

  t = t
    .replace(/[–]/g, ', ')
    .replace(/\s*—\s*/g, ' — ')
    .replace(/−/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\(([^()]{1,80})\)/g, ', $1,')
    .replace(/([$€£¥]\s*\d[\d,]*)\.0+(?=\s*(?:[KMBT]\b|thousand\b|million\b|billion\b|trillion\b|[\s,.;!?]|$))/gi, '$1')
    .replace(/\b(\d+)\.0+(?=\s*(?:%|x\b|years?\b|months?\b|quarters?\b|days?\b|times\b|percent\b|percentage\s+points?\b|basis\s+points?\b|bps\b|pp\b|points?\b|out\s+of\b|\/\s*(?:10|20|40|100)\b|[KMBT]\b|thousand\b|million\b|billion\b|trillion\b|dollars?\b|euros?\b|pounds?\b))/gi, '$1')

  const QUARTER_ORD: Record<string, string> = {
    '1': 'first quarter',
    '2': 'second quarter',
    '3': 'third quarter',
    '4': 'fourth quarter',
  }

  t = t
    .replace(/\bQ([1-4])\s*[/\-]\s*(\d{4})\b/gi, (_, q: string, yr: string) => `${QUARTER_ORD[q]!} ${yr}`)
    .replace(/\b(\d{4})\s*[/\-]\s*Q([1-4])\b/gi, (_, yr: string, q: string) => `${QUARTER_ORD[q]!} ${yr}`)
    .replace(/\bQ([1-4])\s+(?:per|\/)\s+(\d{4})\b/gi, (_, q: string, yr: string) => `${QUARTER_ORD[q]!} ${yr}`)
    .replace(/\bQ([1-4])\s*[/\-]\s*['’]?(\d{2})\b/gi, (_, q: string, yr: string) => `${QUARTER_ORD[q]!} 20${yr}`)
    .replace(/\bQ([1-4])\s*['’](\d{2})\b/gi, (_, q: string, yr: string) => `${QUARTER_ORD[q]!} 20${yr}`)
    .replace(/\bQ([1-4])\s+FY\s?(\d{4})\b/gi, (_, q: string, yr: string) => `${QUARTER_ORD[q]!} fiscal year ${yr}`)
    .replace(/\bQ([1-4])\b/gi, (_, q: string) => QUARTER_ORD[q]!)
    .replace(/\b((?:first|second|third|fourth)\s+quarter)\s+(?:per|\/)\s+(\d{4})\b/gi, '$1 $2')
    .replace(/\bFY\s?(\d{4})E\b/gi, 'estimated fiscal year $1')
    .replace(/\bFY\s?(\d{4})\b/gi, 'fiscal year $1')
    .replace(/\bFY\s?(\d{2})E\b/gi, 'estimated fiscal year 20$1')
    .replace(/\bFY\s?(\d{2})\b/gi, 'fiscal year 20$1')
    .replace(/\bS&P\s*500\b/gi, 'S and P 500')
    .replace(/\bNasdaq[-\s]*100\b/gi, 'Nasdaq 100')
    .replace(/\b10Y\s+Avg\b/gi, 'ten year average')
    .replace(/\b10Y\b/gi, 'ten year')
    .replace(/\b5Y\b/gi, 'five year')
    .replace(/\b2Y\b/gi, 'two year')

  t = t
    .replace(/([+-]?\d+(?:\.\d+)?)\s*bps\b/gi, (_, num: string) => {
      if (num.startsWith('-')) return `minus ${num.slice(1)} basis points`
      if (num.startsWith('+')) return `plus ${num.slice(1)} basis points`
      return `${num} basis points`
    })
    .replace(/\bbps\b/gi, 'basis points')
    .replace(/\bEV\s*\/\s*EBITDA\b/gi, 'E V to E-bit-dah')
    .replace(/\bEV\s*\/\s*Sales\b/gi, 'E V to sales')
    .replace(/\bPrice\s*\/\s*Book\b/gi, 'price to book')
    .replace(/\bP\s*\/\s*B\b/gi, 'price to book')
    .replace(/\bForward\s+P\s*\/\s*E\b/gi, 'forward P to E')
    .replace(/\bP\s*\/\s*E\b/gi, 'P to E')
    .replace(/\bNet\s+Debt\s*\/\s*EBITDA\b/gi, 'net debt to E-bit-dah')
    .replace(/\bEBITDA\b/gi, 'E-bit-dah')
    .replace(/\bNon[-\s]?GAAP\b/gi, 'non-gap')
    .replace(/\bGAAP\b/g, 'gap')
    .replace(/\bFCF\s+Yield\b/gi, 'free cash flow yield')
    .replace(/\bFCF\b/g, 'free cash flow')
    .replace(/\bCapEx\b/gi, 'capital expenditures')
    .replace(/\bSBC\b/g, 'stock-based compensation')
    .replace(/\bTTM\b/g, 'trailing twelve months')
    .replace(/\bYoY\b/gi, 'year-over-year')
    .replace(/\bQoQ\b/gi, 'quarter-over-quarter')
    .replace(/\bCAGR\b/g, 'compound annual growth rate')
    .replace(/\bROIC\b/g, 'R O I C')
    .replace(/\bWACC\b/g, 'WACC')
    .replace(/\bEPS\b/g, 'earnings per share')
    .replace(/\b\/\s*yr\b/gi, ' per year')
    .replace(/\bp\.a\./gi, 'per year')
    .replace(/\bpp\b/g, 'percentage points')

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
      new RegExp(`(^|[,(:/—–-]\\s*|\\s+)([+-])?\\s*${rePrefix}\\s*(\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?)\\s*([KMBT])\\b`, 'gi'),
      (_, lead, sign, num, suf) => {
        const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
        const scaleWord = SCALE_WORDS[String(suf).toLowerCase()] ?? ''
        return `${lead}${prefix}${num} ${scaleWord} ${word}`
      },
    )
    t = t.replace(
      new RegExp(`(^|[,(:/—–-]\\s*|\\s+)([+-])?\\s*${rePrefix}\\s*(\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?)\\s+(thousand|million|billion|trillion)\\b`, 'gi'),
      (_, lead, sign, num, scale) => {
        const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
        return `${lead}${prefix}${num} ${String(scale).toLowerCase()} ${word}`
      },
    )
    t = t.replace(
      new RegExp(`(^|[,(:/—–-]\\s*|\\s+)([+-])?\\s*${rePrefix}\\s*(\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?)\\b`, 'gi'),
      (_, lead, sign, num) => {
        const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
        const numericVal = Number(String(num).replace(/,/g, ''))
        if (String(num).includes(',') && Number.isFinite(numericVal)) {
          if (numericVal >= 1_000_000 && numericVal % 100_000 !== 0) {
            return `${lead}${prefix}${(Math.round(numericVal / 100_000) / 10).toFixed(1).replace(/\.0$/, '')} million ${word}`
          }
          if (numericVal >= 25_000 && numericVal < 1_000_000 && numericVal % 1000 !== 0) {
            return `${lead}${prefix}${Math.round(numericVal / 1000)} thousand ${word}`
          }
        }
        return `${lead}${prefix}${num} ${word}`
      },
    )
  }

  // Post-Pass für bereits ausgeschriebene Beträge (z. B. beim Re-Voice eines bestehenden ttsText: "511,649 dollars")
  t = t.replace(
    /(^|[,(:/—–-]\s*|\s+)(minus\s+|plus\s+)?(\d{1,3}(?:,\d{3})+)\s+(Canadian dollars|Australian dollars|Hong Kong dollars|Swiss francs|Danish kroner|Swedish kronor|Norwegian kroner|dollars|euros|pounds|yen)\b/gi,
    (full, lead, signWord, num, unit) => {
      const numericVal = Number(String(num).replace(/,/g, ''))
      const prefix = signWord ? String(signWord) : ''
      if (!Number.isFinite(numericVal)) return full
      if (numericVal >= 1_000_000 && numericVal % 100_000 !== 0) {
        return `${lead}${prefix}${(Math.round(numericVal / 100_000) / 10).toFixed(1).replace(/\.0$/, '')} million ${String(unit)}`
      }
      if (numericVal >= 25_000 && numericVal < 1_000_000 && numericVal % 1000 !== 0) {
        return `${lead}${prefix}${Math.round(numericVal / 1000)} thousand ${String(unit)}`
      }
      return full
    },
  )

  t = t.replace(/(?<![A-Za-z])([+-])?(\d+(?:\.\d+)?)\s*([KMBT])\b/g, (_, sign, num, suf) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    const word = SCALE_WORDS[String(suf).toLowerCase()] ?? ''
    return `${prefix}${num} ${word}`
  })

  t = t.replace(/(^|[,(:/—–-]\s*|\s+)([+-])?\s*(\d+)(?:\.(\d+))?\s*%/g, (_, lead, sign, whole, dec) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    return `${lead}${dec && !/^0+$/.test(dec) ? `${prefix}${whole} point ${dec} percent` : `${prefix}${whole} percent`}`
  })
  t = t.replace(/(^|[,(:/—–-]\s*|\s+)([+-])?\s*(\d+)\.(\d+)\s+(percentage points?|percent)\b/gi, (_, lead, sign, whole, dec, unit) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    const cleanUnit = String(unit).toLowerCase()
    return `${lead}${/^0+$/.test(dec) ? `${prefix}${whole} ${cleanUnit}` : `${prefix}${whole} point ${dec} ${cleanUnit}`}`
  })

  t = t.replace(/(?<![A-Za-z0-9])([+-])(\d+(?:\.\d+)?)\s+(percentage points?|percent)\b/gi, (_, sign, num, unit) => {
    const prefix = sign === '-' ? 'minus ' : 'plus '
    return `${prefix}${num} ${unit.toLowerCase()}`
  })

  t = t.replace(/(?<![A-Za-z0-9])([+-])?(\d+(?:\.\d+)?)x\b/gi, (_, sign, num) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    return `${prefix}${num} times`
  })

  t = t.replace(/\b(\d{1,3}(?:\.\d+)?)\s*\/\s*(10|20|40|100)\b/g, '$1 out of $2')
  t = t.replace(/(^|[\s,(])-(\d+(?:\.\d+)?)\b/g, '$1minus $2')

  return bereinigeDoppelteArtikel(
    t
      .replace(/\s+,/g, ',')
      .replace(/,\s*,+/g, ',')
      .replace(/\s+\./g, '.')
      .replace(/\s{2,}/g, ' ')
      .trim(),
  )
}

export function duelKapitelStabilityV4(
  kapitelId: string,
  override?: number,
): number {
  if (override != null && Number.isFinite(override)) {
    return klemmeV4Stability(override, ELEVENLABS_V4_STABILITY_DEFAULT)
  }
  if (
    kapitelId === 'ch01_reality_check' ||
    kapitelId === 'ch03_moat_edge' ||
    kapitelId === 'ch07_scorecard_verdict'
  ) {
    return 0.5
  }
  return 0.58
}

export function baueDuelTtsUndDisplayText(
  raw: string,
  opts?: DuelTtsFormatOptions,
): { displayText: string; ttsText: string } {
  const displayText = bereinigeDisplayText(bereinigeAktienklassenImText(raw))
  const ttsText = formatiereDuelFuerElevenLabs(raw, { ...opts, preserveAudioTags: true })
  return { displayText, ttsText }
}

export function pruefeDuelTtsSanity(ttsText: string): DuelTtsIssue[] {
  const cleanForChecks = strippeGueltigeAudioTags(ttsText)
  const issues: DuelTtsIssue[] = []
  const checks: { re: RegExp; reason: string }[] = [
    { re: /[$€£¥]\d/g, reason: 'Unformatiertes Währungszeichen gefunden' },
    { re: /\bEBITDA\b/gi, reason: 'Unformatiertes EBITDA (soll E-bit-dah sein)' },
    { re: /\bGAAP\b/g, reason: 'Unformatiertes GAAP (soll gap sein)' },
    { re: /<\s*(?:speak|break|prosody|phoneme|emphasis|say-as)\b[^>]*>/gi, reason: 'Veralteter SSML-XML-Tag gefunden' },
    { re: /\d\s*%/g, reason: 'Unformatiertes %-Zeichen gefunden' },
    { re: /\b\d+(?:\.\d+)?[MBKT]\b/g, reason: 'Abgekürzte Einheit (K/M/B/T) gefunden' },
    { re: /\b\d+(?:\.\d+)?x\b/gi, reason: 'Unformatiertes Multiple (x) gefunden' },
    { re: /\bbps\b/gi, reason: 'Unformatiertes "bps" gefunden' },
    { re: /\bQ[1-4]\b/gi, reason: 'Unformatiertes Quartalskürzel (Q1–Q4) gefunden' },
    { re: /\b(?:quarter|Q[1-4])\s*(?:\/|per)\s*\d{2,4}\b/gi, reason: 'Unformatiertes Quartal/Jahr (z. B. Q1/2026 oder quarter per 2026) gefunden' },
    { re: /\b([a-z]{4,})\.\s+\1\b/gi, reason: 'Wortwiederholung über Satzpunkt gefunden (z. B. national. national)' },
    { re: /\bYoY\b/gi, reason: 'Unformatiertes "YoY" gefunden' },
    { re: /\bQoQ\b/gi, reason: 'Unformatiertes "QoQ" gefunden' },
    { re: /\b\d+\/\d+\b/g, reason: 'Unformatierter Schrägstrich-Score gefunden' },
    { re: /(^|\s)[+-]\d/g, reason: 'Vorzeichen (+/-) direkt vor Zahl gefunden' },
    { re: /\b(?:a|an)\s+another\b|\b(the|a|an)\s+\1\b/gi, reason: 'Doppelter Artikel gefunden' },
    { re: /\b\d+\.0+\b|\bpoint\s+0+\b/gi, reason: 'Unnötige ".0"- bzw. "point 0"-Aussprache gefunden' },
  ]
  for (const { re, reason } of checks) {
    for (const m of cleanForChecks.matchAll(re)) {
      issues.push({ token: m[0].trim(), reason })
    }
  }
  return issues
}
