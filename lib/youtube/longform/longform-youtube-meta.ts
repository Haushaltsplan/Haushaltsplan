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
const MAX_BESCHREIBUNG_ZEICHEN = 4900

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

export function baueLongformYoutubeTitel(zustand: LongformProjektZustand): string {
  const firma = bereinigeFirmenname(zustand.faktenblatt.firmenname) || zustand.faktenblatt.ticker
  const ticker = zustand.faktenblatt.ticker.trim().toUpperCase()
  const lang = `${firma} (${ticker}) Stock Analysis — 10-Year Return, Moat & Fair Value`
  if (lang.length <= MAX_TITEL_ZEICHEN) return lang
  const mittel = `${firma} (${ticker}) Stock Analysis & Valuation`
  if (mittel.length <= MAX_TITEL_ZEICHEN) return mittel
  return kuerzeAufWortgrenze(mittel, MAX_TITEL_ZEICHEN)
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
