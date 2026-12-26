/**
 * Browser-sichere TTS-Aufbereitung & Sanity-Prüfung für Quarterly Earnings (kein `node:crypto` / `server-only`).
 * Wandelt Finanzkürzel (bps, cRPO, NDR, Non-GAAP, Währungen, %, Multiples) in sauber aussprechbares Englisch.
 */
import { ELEVENLABS_V4_STABILITY_DEFAULT, entferneSsmlTags, klemmeV4Stability } from '@/lib/youtube/elevenlabs-modell'
import {
  bereinigeDisplayText,
  bereinigeUndBegrenzeAudioTags,
  strippeGueltigeAudioTags,
} from '@/lib/youtube/longform-v2/display-text'
import { bereinigeAktienklassenImText, bereinigeDoppelteArtikel } from '@/lib/youtube/longform/longform-sync'

export type EarningsTtsIssue = {
  token: string
  reason: string
}

export type EarningsTtsFormatOptions = {
  tickerMap?: Record<string, string>
  preserveAudioTags?: boolean
  maxTagsPerParagraph?: number
}

const SCALE_WORDS: Record<string, 'thousand' | 'million' | 'billion' | 'trillion'> = {
  k: 'thousand',
  m: 'million',
  b: 'billion',
  t: 'trillion',
}

function formatScaleNumberAndUnit(
  rawNum: string,
  scale: 'thousand' | 'million' | 'billion' | 'trillion',
): { numStr: string; scaleWord: string } {
  if (scale !== 'million') {
    return { numStr: rawNum, scaleWord: scale }
  }
  const parsed = Number(rawNum.replace(/,/g, ''))
  if (Number.isFinite(parsed) && Math.abs(parsed) >= 1000) {
    const billions = (Math.round((parsed / 1000) * 100) / 100).toFixed(2)
    return { numStr: billions, scaleWord: 'billion' }
  }
  return { numStr: rawNum, scaleWord: 'million' }
}

/**
 * Wandelt große Millionenbeträge (>= 1.000 million / >= 1.000M) im geschriebenen Skript direkt
 * in Milliarden mit 2 Nachkommastellen um ($1,907 million -> $1.91 billion, $1,140M -> $1.14B).
 */
export function normalisiereGrosseMillionenImSkript(raw: string): string {
  if (!raw) return raw
  let t = raw
  t = t.replace(
    /([$€£¥])\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)[-\s]*million\b/gi,
    (full, sym: string, num: string) => {
      const n = Number(num.replace(/,/g, ''))
      if (!Number.isFinite(n) || Math.abs(n) < 1000) return full
      return `${sym}${(Math.round((n / 1000) * 100) / 100).toFixed(2)} billion`
    },
  )
  t = t.replace(
    /([$€£¥])\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*M\b/g,
    (full, sym: string, num: string) => {
      const n = Number(num.replace(/,/g, ''))
      if (!Number.isFinite(n) || Math.abs(n) < 1000) return full
      return `${sym}${(Math.round((n / 1000) * 100) / 100).toFixed(2)}B`
    },
  )
  t = t.replace(
    /(?<![A-Za-z$€£¥])((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)[-\s]*million\b/gi,
    (full, num: string) => {
      const n = Number(num.replace(/,/g, ''))
      if (!Number.isFinite(n) || Math.abs(n) < 1000) return full
      return `${(Math.round((n / 1000) * 100) / 100).toFixed(2)} billion`
    },
  )
  t = t.replace(
    /(?<![A-Za-z$€£¥\d])((?:\d{1,3}(?:,\d{3})+|[1-9]\d{3,})(?:\.\d+)?)\s*M\b/g,
    (full, num: string) => {
      const n = Number(num.replace(/,/g, ''))
      if (!Number.isFinite(n) || Math.abs(n) < 1000) return full
      return `${(Math.round((n / 1000) * 100) / 100).toFixed(2)}B`
    },
  )
  return t
}

const ARTIFACT_REPLACEMENTS: [RegExp, string][] = [
  [/\bon\s+(?:the|a)\s+balance(?:,)?\s+on\s+(?:the|a)\s+sheet\b/gi, 'on the balance sheet'],
  [/\bbalance(?:,)?\s+on\s+(?:the|a)\s+sheet\b/gi, 'balance sheet'],
  [/\bfree\s+on\s+(?:the|a)\s+cash\s+flow\b/gi, 'free cash flow'],
  [/\bearnings\s+on\s+per\s+share\b/gi, 'earnings per share'],
  [/\bconstant\s+in\s+currency\b/gi, 'constant currency'],
  [/\byear\s+on\s+over\s+year\b/gi, 'year over year'],
  [/\bquarter\s+on\s+over\s+quarter\b/gi, 'quarter over quarter'],
]

/**
 * Entfernt Satz-Artefakte ("balance on the sheet" -> "balance sheet"), Wortstotterer,
 * doppelte Wörter/Phrasen, Bindestrich-Silbenstotterer und Punkt-Neustarts.
 */
export function bereinigeEarningsStotterer(raw: string): string {
  if (!raw) return raw
  let t = raw
  for (const [re, rep] of ARTIFACT_REPLACEMENTS) {
    t = t.replace(re, (m) => {
      const startsUpper = m[0] === m[0]?.toUpperCase() && m[0] !== m[0]?.toLowerCase()
      return startsUpper ? `${rep[0]!.toUpperCase()}${rep.slice(1)}` : rep
    })
  }
  // 1. Bindestrich-Silbenstotterer wie "oper-operating", "deliv-delivered" (aber keine echten re-/co-/de-Wörter wie "re-read")
  t = t.replace(/\b([a-zA-Z]{2,})[-–—]\s*([a-zA-Z]{3,})\b/g, (full, prefix: string, word: string) => {
    const pLow = prefix.toLowerCase()
    const wLow = word.toLowerCase()
    if (pLow.length === 2 && /^(?:re|co|de)$/.test(pLow)) return full
    if (wLow.length > pLow.length && wLow.startsWith(pLow)) {
      const startsUpper = prefix[0] === prefix[0]?.toUpperCase() && prefix[0] !== prefix[0]?.toLowerCase()
      return startsUpper ? `${word[0]!.toUpperCase()}${word.slice(1)}` : word
    }
    return full
  })
  // 2. Satzzeichen-unterbrochene Wort-Neustarts ("revenue. revenue", "margin, margin")
  t = t.replace(/\b([a-zA-Z]{3,})([.,])\s+(\1)\b/gi, (_, first: string, _punct: string, second: string) => {
    const startsUpper = first[0] === first[0]?.toUpperCase() && first[0] !== first[0]?.toLowerCase()
    return startsUpper ? `${second[0]!.toUpperCase()}${second.slice(1)}` : second
  })
  // 3. Doppelte 2-Wort-Phrasen ("in the in the", "free cash free cash")
  t = t.replace(/\b([a-zA-Z]{2,}\s+[a-zA-Z]{2,})\s+\1\b/gi, '$1')
  // 4. Konsekutive doppelte Wörter ("the the", "margin margin", Ausnahme: "had had")
  for (let pass = 0; pass < 2; pass++) {
    t = t.replace(/\b([a-zA-Z]{2,})\s+\1\b/gi, (full, first: string) => {
      if (first.toLowerCase() === 'had') return full
      return first
    })
  }
  return t.replace(/\s{2,}/g, ' ').trim()
}

export function formatiereEarningsFuerElevenLabs(raw: string, opts?: EarningsTtsFormatOptions): string {
  const preserveTags = opts?.preserveAudioTags !== false
  const tagCleaned = preserveTags
    ? bereinigeUndBegrenzeAudioTags(raw, opts?.maxTagsPerParagraph ?? 2)
    : bereinigeDisplayText(raw)

  let t = bereinigeEarningsStotterer(
    normalisiereGrosseMillionenImSkript(
      bereinigeDoppelteArtikel(
        bereinigeAktienklassenImText(entferneSsmlTags(tagCleaned)).replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ').trim(),
      ),
    ),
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

  // Quartale & Perioden (Q1 -> first quarter ... Q4 -> fourth quarter)
  const QUARTER_ORD: Record<string, string> = {
    '1': 'first quarter',
    '2': 'second quarter',
    '3': 'third quarter',
    '4': 'fourth quarter',
  }
  t = t
    .replace(/\bQ([1-4])\s*['’](\d{2})\b/gi, (_, q: string, yr: string) => `${QUARTER_ORD[q]!} 20${yr}`)
    .replace(/\bQ([1-4])\b/gi, (_, q: string) => QUARTER_ORD[q]!)
    .replace(/\bFY\s?(\d{4})E\b/gi, 'estimated fiscal year $1')
    .replace(/\bFY\s?(\d{4})\b/gi, 'fiscal year $1')
    .replace(/\bFY\s?(\d{2})E\b/gi, 'estimated fiscal year 20$1')
    .replace(/\bFY\s?(\d{2})\b/gi, 'fiscal year 20$1')
    .replace(/\bS&P\s*500\b/gi, 'S and P 500')
    .replace(/\bNasdaq[-\s]*100\b/gi, 'Nasdaq 100')

  // Earnings-spezifische Kürzel & Basispunkte
  t = t
    .replace(/([+-]?\d+(?:\.\d+)?)\s*bps\b/gi, (_, num: string) => {
      if (num.startsWith('-')) return `minus ${num.slice(1)} basis points`
      if (num.startsWith('+')) return `plus ${num.slice(1)} basis points`
      return `${num} basis points`
    })
    .replace(/\bbps\b/gi, 'basis points')
    .replace(/\bcRPO\b/g, 'C R P O')
    .replace(/\bRPO\b/g, 'R P O')
    .replace(/\bNDR\b/g, 'net dollar retention')
    .replace(/\bNRR\b/g, 'net revenue retention')
    .replace(/\bARR\b/g, 'annual recurring revenue')
    .replace(/\bARPU\b/g, 'A R P U')
    .replace(/\bROIC\b/g, 'R O I C')
    .replace(/\bROTCE\b/g, 'R O T C E')
    .replace(/\bROE\b/g, 'R O E')
    .replace(/\bCET1\b/g, 'C E T 1')
    .replace(/\bNII\b/g, 'N I I')
    .replace(/\bNIM\b/g, 'N I M')
    .replace(/\bAFFO\b/g, 'A F F O')
    .replace(/\bFFO\b/g, 'F F O')
    .replace(/\bGMV\b/g, 'G M V')
    .replace(/\bTPV\b/g, 'T P V')
    .replace(/\bDAU\b/g, 'D A U')
    .replace(/\bMAU\b/g, 'M A U')
    .replace(/\bIFRS\b/g, 'I F R S')
    .replace(/\bFX\b/g, 'F X')
    .replace(/\bEUV\b/g, 'E U V')
    .replace(/\bHBM\b/g, 'H B M')
    .replace(/\bNon[-\s]?GAAP\b/gi, 'non-gap')
    .replace(/\bGAAP\b/gi, 'gap')
    .replace(/\bEV\s*\/\s*EBITDA\b/gi, 'E V to E-bit-dah')
    .replace(/\bNet\s+Debt\s*\/\s*EBITDA\b/gi, 'net debt to E-bit-dah')
    .replace(/\bEBITDA\b/gi, 'E-bit-dah')
    .replace(/\bEV\s*\/\s*Sales\b/gi, 'E V to sales')
    .replace(/\bPrice\s*\/\s*Book\b/gi, 'price to book')
    .replace(/\bP\s*\/\s*B\b/gi, 'price to book')
    .replace(/\bForward\s+P\s*\/\s*E\b/gi, 'forward P to E')
    .replace(/\bP\s*\/\s*E\b/gi, 'P to E')
    .replace(/\bFCF\b/g, 'free cash flow')
    .replace(/\bCapEx\b/gi, 'capital expenditures')
    .replace(/\bSBC\b/g, 'stock-based compensation')
    .replace(/\bTTM\b/g, 'trailing twelve months')
    .replace(/\bYoY\b/gi, 'year-over-year')
    .replace(/\bQoQ\b/gi, 'quarter-over-quarter')
    .replace(/\bEPS\b/g, 'earnings per share')
    .replace(/\bQ&A\b/gi, 'Q and A')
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
      new RegExp(`(?:([+-])\\s*)?${rePrefix}\\s*((?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)\\s*([KMBT])\\b`, 'gi'),
      (_, sign, num, suf) => {
        const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
        const scaleKey = SCALE_WORDS[String(suf).toLowerCase()]
        if (!scaleKey) return `${prefix}${num} ${word}`
        const { numStr, scaleWord } = formatScaleNumberAndUnit(String(num), scaleKey)
        return `${prefix}${numStr} ${scaleWord} ${word}`
      },
    )
    t = t.replace(
      new RegExp(`(?:([+-])\\s*)?${rePrefix}\\s*((?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)[-\\s]+(thousand|million|billion|trillion)\\b`, 'gi'),
      (_, sign, num, scale) => {
        const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
        const scaleKey = String(scale).toLowerCase() as 'thousand' | 'million' | 'billion' | 'trillion'
        const { numStr, scaleWord } = formatScaleNumberAndUnit(String(num), scaleKey)
        return `${prefix}${numStr} ${scaleWord} ${word}`
      },
    )
    t = t.replace(
      new RegExp(`(?:([+-])\\s*)?${rePrefix}\\s*((?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?)\\b`, 'gi'),
      (_, sign, num) => {
        const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
        return `${prefix}${num} ${word}`
      },
    )
  }

  t = t.replace(/(?<![A-Za-z])([+-])?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)[-\s]+(thousand|million|billion|trillion)\b/gi, (_, sign, num, scale) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    const scaleKey = String(scale).toLowerCase() as 'thousand' | 'million' | 'billion' | 'trillion'
    const { numStr, scaleWord } = formatScaleNumberAndUnit(String(num), scaleKey)
    return `${prefix}${numStr} ${scaleWord}`
  })

  t = t.replace(/(?<![A-Za-z])([+-])?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*([KMBT])\b/g, (_, sign, num, suf) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    const scaleKey = SCALE_WORDS[String(suf).toLowerCase()]
    if (!scaleKey) return `${prefix}${num}`
    const { numStr, scaleWord } = formatScaleNumberAndUnit(String(num), scaleKey)
    return `${prefix}${numStr} ${scaleWord}`
  })

  t = t.replace(/(^|[,(:/—–-]\s*|\s+)([+-])?\s*(\d+)(?:\.(\d+))?\s*%/g, (_, lead, sign, whole, dec) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    return `${lead}${dec ? `${prefix}${whole} point ${dec} percent` : `${prefix}${whole} percent`}`
  })
  t = t.replace(/(^|[,(:/—–-]\s*|\s+)([+-])?\s*(\d+)\.(\d+)\s+(percentage points|percent)\b/gi, (_, lead, sign, whole, dec, unit) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    return `${lead}${prefix}${whole} point ${dec} ${String(unit).toLowerCase()}`
  })

  t = t.replace(/(?<![A-Za-z0-9])([+-])?(\d+(?:\.\d+)?)x\b/gi, (_, sign, num) => {
    const prefix = sign === '-' ? 'minus ' : sign === '+' ? 'plus ' : ''
    return `${prefix}${num} times`
  })

  t = t.replace(/(^|[\s,(])-(\d+(?:\.\d+)?)\b/g, '$1minus $2')

  return bereinigeEarningsStotterer(
    bereinigeDoppelteArtikel(
      t
        .replace(/\s+,/g, ',')
        .replace(/,\s*,+/g, ',')
        .replace(/\s+\./g, '.')
        .replace(/\s{2,}/g, ' ')
        .trim(),
    ),
  )
}

export function earningsKapitelStabilityV4(
  kapitelId: string,
  override?: number,
): number {
  if (override != null && Number.isFinite(override)) {
    return klemmeV4Stability(override, ELEVENLABS_V4_STABILITY_DEFAULT)
  }
  if (
    kapitelId === 'ch01_verdict' ||
    kapitelId === 'ch04_call_decoder' ||
    kapitelId === 'ch05_guidance_thesis'
  ) {
    return 0.5
  }
  return 0.58
}

export function baueEarningsTtsUndDisplayText(
  raw: string,
  opts?: EarningsTtsFormatOptions,
): { displayText: string; ttsText: string } {
  const displayText = bereinigeDisplayText(
    bereinigeEarningsStotterer(
      normalisiereGrosseMillionenImSkript(bereinigeAktienklassenImText(raw)),
    ),
  )
  const ttsText = formatiereEarningsFuerElevenLabs(raw, { ...opts, preserveAudioTags: true })
  return { displayText, ttsText }
}

export function pruefeEarningsTtsSanity(ttsText: string): EarningsTtsIssue[] {
  const cleanForChecks = strippeGueltigeAudioTags(ttsText)
  const issues: EarningsTtsIssue[] = []
  const checks: { re: RegExp; reason: string }[] = [
    { re: /[$€£¥]\d/g, reason: 'Unformatiertes Währungszeichen gefunden' },
    { re: /\bEBITDA\b/gi, reason: 'Unformatiertes EBITDA (soll E-bit-dah sein)' },
    { re: /<\s*(?:speak|break|prosody|phoneme|emphasis|say-as)\b[^>]*>/gi, reason: 'Veralteter SSML-XML-Tag gefunden' },
    { re: /\d\s*%/g, reason: 'Unformatiertes %-Zeichen gefunden' },
    { re: /\b\d+(?:\.\d+)?[MBKT]\b/g, reason: 'Abgekürzte Einheit (K/M/B/T) gefunden' },
    { re: /\b(?:\d{1,3}(?:,\d{3})+|[1-9]\d{3,})(?:\.\d+)?\s+million\b/gi, reason: 'Unkonvertierter Millionenbetrag >= 1.000 gefunden' },
    { re: /\b\d+(?:\.\d+)?x\b/gi, reason: 'Unformatiertes Multiple (x) gefunden' },
    { re: /\bbps\b/gi, reason: 'Unformatiertes "bps" gefunden' },
    { re: /\bGAAP\b/g, reason: 'Unformatiertes "GAAP" gefunden' },
    { re: /\bQ[1-4]\b/gi, reason: 'Unformatiertes Quartalskürzel (Q1-Q4) gefunden' },
    { re: /\bYoY\b/gi, reason: 'Unformatiertes "YoY" gefunden' },
    { re: /\bQoQ\b/gi, reason: 'Unformatiertes "QoQ" gefunden' },
    { re: /(^|\s)[+-]\d/g, reason: 'Vorzeichen (+/-) direkt vor Zahl gefunden' },
    { re: /\b(?:a|an)\s+another\b|\b(the|a|an)\s+\1\b/gi, reason: 'Doppelter Artikel gefunden' },
    { re: /\b(?!had\s+had\b)([a-z]{3,})\s+\1\b/gi, reason: 'Doppeltes Wort gefunden' },
  ]
  for (const { re, reason } of checks) {
    for (const m of cleanForChecks.matchAll(re)) {
      issues.push({ token: m[0].trim(), reason })
    }
  }
  return issues
}
