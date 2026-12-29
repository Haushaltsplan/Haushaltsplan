/**
 * Reine Metadaten-, Kapitel-Timestamp- und Tag-Erzeugung für Longform-YouTube-Uploads.
 * Ohne `server-only`, damit sowohl das Browser-Studio als auch Unit-Tests sie nutzen.
 */
import type { LongformMusikTrack } from '@/lib/youtube/longform/longform-musik'
import { baueAnalyseProps } from '@/lib/youtube/longform/longform-props'
import { bereinigeFirmenname } from '@/lib/youtube/longform/longform-sync'
import {
  LONGFORM_ABSCHNITT_TITEL,
  LONGFORM_AKTIVE_ABSCHNITTE,
  type LongformAbschnitt,
  type LongformAbschnittId,
  type LongformProjektZustand,
} from '@/lib/youtube/longform/longform-types'
import { tagsZusammen } from '@/lib/youtube/youtube-tags'
import { berechneLongTimeline } from '@/remotion/longform/long-timeline'
import { LONG_FPS } from '@/remotion/longform/long-types'

export type LongformKapitelTimestamp = {
  id: LongformAbschnittId
  titel: string
  sekunden: number
  zeit: string
}

const MAX_TITEL_ZEICHEN = 100
const BROWSE_TITEL_ZIEL = 62
const MAX_BESCHREIBUNG_ZEICHEN = 4900

const VERBOTENE_TITEL_MUSTER: { re: RegExp; grund: string }[] = [
  { re: /\bstock\s+analysis\b/i, grund: 'Enthält trockenes SEO-Präfix "Stock Analysis"' },
  { re: /\(\s*\$?[A-Z0-9.]{1,8}\s*\)/, grund: 'Enthält Ticker-Klammern wie ($TICKER)' },
  { re: /\bstock\s+duel\b/i, grund: 'Enthält Label "Stock Duel"' },
]

export function pruefeBrowseTitelQualitaet(titel: string): { ok: boolean; gruende: string[] } {
  const clean = titel.replace(/\s+/g, ' ').trim()
  const gruende: string[] = []
  for (const m of VERBOTENE_TITEL_MUSTER) {
    if (m.re.test(clean)) gruende.push(m.grund)
  }
  if (clean.length > 72) gruende.push(`Zu lang für Browse (${clean.length} Zeichen, Ziel <= 62 / max 72)`)
  return { ok: gruende.length === 0, gruende }
}

export function bereinigeBrowseTitel(raw: string, firma?: string): string {
  let clean = raw
    .replace(/\(\s*\$?[A-Z0-9.]{1,8}\s*\)/g, '')
    .replace(/\bstock\s+analysis\b\s*[:—–-]?/gi, 'Stock:')
    .replace(/\bstock\s+duel\b\s*[:—–-]?/gi, '')
    .replace(/\s*:\s*:\s*/g, ': ')
    .replace(/\s+[—–-]\s+/g, ': ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[:\s—–-]+|[:\s—–-]+$/g, '')
    .trim()
  if (firma && !new RegExp(`\\b${firma.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(clean)) {
    clean = `${firma} Stock: ${clean}`
  }
  clean = clean.replace(/\bStock\s+Stock:/gi, 'Stock:')
  return kuerzeAufWortgrenze(clean, BROWSE_TITEL_ZIEL + 6)
}

export function formatYoutubeTimestamp(sekunden: number): string {
  const gesamt = Math.max(0, Math.round(sekunden))
  const stunden = Math.floor(gesamt / 3600)
  const minuten = Math.floor((gesamt % 3600) / 60)
  const restSekunden = gesamt % 60
  const mm = String(minuten).padStart(2, '0')
  const ss = String(restSekunden).padStart(2, '0')
  return stunden > 0 ? `${stunden}:${mm}:${ss}` : `${mm}:${ss}`
}

function schaetzeAbschnittSekunden(zustand: LongformProjektZustand, abschnitt: LongformAbschnitt): number {
  let ms = 0
  for (const s of abschnitt.saetze) {
    const st = zustand.stimme.saetze[s.id]
    const takes = st?.takes ?? []
    const take = takes.find((t) => t.id === st?.aktiv) ?? takes[takes.length - 1]
    if (take && take.dauerMs > 0) {
      ms += take.dauerMs
    } else {
      const woerter = s.text.trim().split(/\s+/).filter(Boolean).length
      ms += Math.round((woerter / 2.6) * 1000 + 250)
    }
  }
  return Math.max(0, ms / 1000)
}

function abschnittDauerSekunden(
  zustand: LongformProjektZustand,
  abschnitt: LongformAbschnitt,
  katalog: LongformMusikTrack[],
): number {
  const hochgeladen = zustand.kapitelDateien?.[abschnitt.id]
  if (hochgeladen && hochgeladen.dauerMs > 0) {
    return hochgeladen.dauerMs / 1000
  }
  const skript = zustand.skript
  if (skript) {
    const props = baueAnalyseProps({ ...zustand, skript: { ...skript, abschnitte: [abschnitt] } }, katalog)
    if (props) {
      const frames = berechneLongTimeline(props).durationInFrames
      if (frames > 0) return frames / LONG_FPS
    }
  }
  return schaetzeAbschnittSekunden(zustand, abschnitt)
}

export function baueLongformKapitelTimestamps(
  zustand: LongformProjektZustand,
  katalog: LongformMusikTrack[],
): LongformKapitelTimestamp[] {
  const skript = zustand.skript
  if (!skript) return []
  const out: LongformKapitelTimestamp[] = []
  let laufSekunden = 0
  for (const id of LONGFORM_AKTIVE_ABSCHNITTE) {
    const abschnitt = skript.abschnitte.find((a) => a.id === id)
    if (!abschnitt || !abschnitt.saetze.some((s) => s.text.trim())) continue
    const sekunden = out.length === 0 ? 0 : Math.round(laufSekunden)
    out.push({
      id,
      titel: LONGFORM_ABSCHNITT_TITEL[id],
      sekunden,
      zeit: formatYoutubeTimestamp(sekunden),
    })
    laufSekunden += abschnittDauerSekunden(zustand, abschnitt, katalog)
  }
  return out
}

function kuerzeAufWortgrenze(text: string, maxZeichen: number): string {
  const sauber = text.replace(/\s+/g, ' ').trim()
  if (sauber.length <= maxZeichen) return sauber
  const schnitt = sauber.slice(0, maxZeichen)
  const letztesLeer = schnitt.lastIndexOf(' ')
  return (letztesLeer > Math.floor(maxZeichen * 0.6) ? schnitt.slice(0, letztesLeer) : schnitt).trim()
}

export function baueLongformTitelKandidaten(zustand: LongformProjektZustand): string[] {
  const firma = bereinigeFirmenname(zustand.faktenblatt.firmenname) || zustand.faktenblatt.ticker
  const abstand = zustand.faktenblatt.fakten.find((f) => f.id === 'val.fwd_ev_ebitda_abstand')?.wert ?? null
  const leitfrage = zustand.skript?.leitfrage?.replace(/\s+/g, ' ').trim() ?? ''
  const leitfrageHook =
    leitfrage && !/\bstock\s+analysis\b/i.test(leitfrage) && leitfrage.length <= 48
      ? leitfrage.replace(/^is\s+[a-z0-9\s.&'-]+\s+(still\s+)?/i, (m) => (m.length > 0 ? m : ''))
      : ''

  const basis: string[] = [
    `${firma} Stock: The Real Reason to Buy (or Avoid) Now`,
    abstand != null && abstand <= -10
      ? `${firma} Stock: Is It Finally Cheap Enough to Buy?`
      : abstand != null && abstand >= 10
        ? `${firma} Stock: Overpriced Trap or Worth Paying Up?`
        : `${firma} Stock: Real Opportunity or Value Trap?`,
    `${firma} Stock: Don't Buy Before Seeing This Risk`,
    `${firma} Stock: What Wall Street Is Missing Right Now`,
    leitfrageHook
      ? `${firma} Stock: ${leitfrageHook}`
      : `${firma} Stock: Buy, Hold, or Wait for a Pullback?`,
  ]

  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of basis) {
    const clean = kuerzeAufWortgrenze(bereinigeBrowseTitel(raw, firma), Math.min(MAX_TITEL_ZEICHEN, BROWSE_TITEL_ZIEL + 6))
    const key = clean.toLowerCase()
    if (!clean || seen.has(key)) continue
    seen.add(key)
    out.push(clean)
  }
  return out
}

export function baueLongformYoutubeTitel(zustand: LongformProjektZustand): string {
  const kandidaten = baueLongformTitelKandidaten(zustand)
  if (kandidaten[0]) return kandidaten[0]
  const firma = bereinigeFirmenname(zustand.faktenblatt.firmenname) || zustand.faktenblatt.ticker
  return kuerzeAufWortgrenze(`${firma} Stock: Buy or Avoid Right Now?`, BROWSE_TITEL_ZIEL)
}

export function baueLongformYoutubeBeschreibung(
  zustand: LongformProjektZustand,
  katalog: LongformMusikTrack[],
): string {
  const firma = bereinigeFirmenname(zustand.faktenblatt.firmenname) || zustand.faktenblatt.ticker
  const ticker = zustand.faktenblatt.ticker.trim().toUpperCase()
  const tickerTag = ticker.replace(/[^A-Z0-9]/gi, '')
  const bloecke: string[] = []

  const intro = zustand.skript?.leitfrage?.trim()
    ? `${firma} (${ticker}) deep-dive stock analysis: ${zustand.skript.leitfrage.trim()}`
    : `${firma} (${ticker}) fundamental stock analysis covering 10-year returns, business model, economic moat, financials, capital allocation, valuation corridor and buy zone.`
  bloecke.push(intro)

  const kapitel = baueLongformKapitelTimestamps(zustand, katalog)
  if (kapitel.length >= 2) {
    bloecke.push(['Chapters:', ...kapitel.map((k) => `${k.zeit} ${k.titel}`)].join('\n'))
  }

  if (zustand.investiert === true) {
    bloecke.push(`Disclosure: I hold a position in ${firma} (${ticker}) at the time of recording.`)
  } else if (zustand.investiert === false) {
    bloecke.push(`Disclosure: I do not hold a position in ${firma} (${ticker}) at the time of recording.`)
  }

  const credits = [
    ...new Set(
      Object.values(zustand.bilder)
        .map((b) => b?.credit?.trim() ?? '')
        .filter(Boolean),
    ),
  ]
  if (credits.length) {
    bloecke.push(`Image Credits:\n${credits.join('\n')}`)
  }

  bloecke.push(
    'Disclaimer: This video is for educational and informational purposes only and does not constitute financial or investment advice.',
  )
  bloecke.push(
    [tickerTag ? `#${tickerTag}` : '', '#StockAnalysis', '#FundamentalAnalysis', '#Investing'].filter(Boolean).join(' '),
  )

  const voll = bloecke.join('\n\n')
  if (voll.length <= MAX_BESCHREIBUNG_ZEICHEN) return voll
  const schnitt = voll.slice(0, MAX_BESCHREIBUNG_ZEICHEN)
  const letzterUmbruch = schnitt.lastIndexOf('\n')
  if (letzterUmbruch > Math.floor(MAX_BESCHREIBUNG_ZEICHEN * 0.7)) return schnitt.slice(0, letzterUmbruch).trim()
  const letztesLeer = schnitt.lastIndexOf(' ')
  return (letztesLeer > Math.floor(MAX_BESCHREIBUNG_ZEICHEN * 0.7) ? schnitt.slice(0, letztesLeer) : schnitt).trim()
}

export function baueLongformYoutubeTags(zustand: LongformProjektZustand): string[] {
  const firma = bereinigeFirmenname(zustand.faktenblatt.firmenname) || zustand.faktenblatt.ticker
  const ticker = zustand.faktenblatt.ticker.trim().toUpperCase()
  const basisTicker = ticker.split('.')[0] ?? ticker
  const kandidaten = [
    firma,
    ticker,
    basisTicker !== ticker ? basisTicker : '',
    `${firma} stock`,
    `${firma} stock analysis`,
    `${ticker} stock`,
    zustand.faktenblatt.sektor,
    zustand.faktenblatt.branche,
    'stock analysis',
    'fundamental analysis',
    'economic moat',
    'intrinsic value',
    'valuation',
    'long term investing',
    'quality investing',
  ].filter((x): x is string => Boolean(x))
  return tagsZusammen(kandidaten, [])
}
