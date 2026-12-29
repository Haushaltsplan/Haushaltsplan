/**
 * Browser-sicherer ElevenLabs-v4 Text-Formatter (kein `node:crypto`, kein `server-only`).
 * Getrennt von `tts-sanitizer.ts`, damit Remotion Webpack-Bundles niemals `node:crypto` ziehen.
 */
import { bereinigeAktienklassenImText, bereinigeDoppelteArtikel } from '@/lib/youtube/longform/longform-sync'
import {
  bereinigeDisplayText,
  bereinigeUndBegrenzeAudioTags,
  normAudioTagName,
} from '@/lib/youtube/longform-v2/display-text'

export type TtsFormatOptions = {
  ticker?: string
  companyName?: string
  tickerMap?: Record<string, string>
  preserveAudioTags?: boolean
  maxTagsPerParagraph?: number
}

export type FinanceTtsRule = {
  label: string
  pattern: RegExp
  replacement: string
}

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

  const savedTags: string[] = []
  if (preserveTags) {
    vorverarbeitet = vorverarbeitet.replace(/\[([^\]]{1,48})\]/g, (_full, inner: string) => {
      const canonical = normAudioTagName(inner)
      if (!canonical) return ' '
      const idx = savedTags.push(`[${canonical}]`) - 1
      return `__ELTAG_${idx}__`
    })
  }

  let t = normalisiereTickerTokens(vorverarbeitet, opts)

  t = t
    .replace(/\s*—\s*/g, ' — ')
    .replace(/–/g, ', ')
    .replace(/−/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\(([^()]{1,80})\)/g, ', $1,')
    .replace(/([$€£¥]\s*\d[\d,]*)\.0+(?=\s*(?:[KMBT]\b|thousand\b|million\b|billion\b|trillion\b|[\s,.;!?]|$))/gi, '$1')
    .replace(/\b(\d+)\.0+(?=\s*(?:%|x\b|years?\b|months?\b|quarters?\b|days?\b|times?\b|percent\b|percentage\s+points?\b|basis\s+points?\b|bps\b|pp\b|points?\b|out\s+of\b|\/\s*(?:10|20|40|100)\b|[KMBT]\b|thousand\b|million\b|billion\b|trillion\b|dollars?\b|euros?\b|pounds?\b))/gi, '$1')

  t = t
    .replace(/\bFY\s?(\d{4})E\b/gi, 'estimated fiscal year $1')
    .replace(/\bFY\s?(\d{4})\b/gi, 'fiscal year $1')
    .replace(/\bFY\s?(\d{2})E\b/gi, 'estimated fiscal year 20$1')
    .replace(/\bFY\s?(\d{2})\b/gi, 'fiscal year 20$1')

  for (const rule of FINANCE_TTS_DICTIONARY) {
    t = t.replace(rule.pattern, rule.replacement)
  }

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
  t = t.replace(/(^|[,(:/—–-]\s*|\s+)([+-])?\s*(\d+)\.(\d+)\s+(percentage points|percent)\b/gi, (_, lead, sign, whole, dec, unit) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    const cleanUnit = String(unit).toLowerCase()
    return `${lead}${/^0+$/.test(dec) ? `${prefix}${whole} ${cleanUnit}` : `${prefix}${whole} point ${dec} ${cleanUnit}`}`
  })

  t = t.replace(/(?<![A-Za-z0-9])([+-])(\d+(?:\.\d+)?)\s+(percentage points|percent)\b/gi, (_, sign, num, unit) => {
    const prefix = sign === '-' ? 'minus ' : 'plus '
    return `${prefix}${num} ${unit.toLowerCase()}`
  })

  t = t.replace(/(?<![A-Za-z0-9])([+-])?(\d+(?:\.\d+)?)x\b/gi, (_, sign, num) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    return `${prefix}${num} times`
  })

  t = t.replace(/\b(\d{1,2}(?:\.\d+)?)\s*\/\s*(10|40|100)\b/g, '$1 out of $2')
  t = t.replace(/(^|[\s,(])-(\d+(?:\.\d+)?)\b/g, '$1minus $2')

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
