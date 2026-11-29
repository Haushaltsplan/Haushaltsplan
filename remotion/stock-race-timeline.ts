import { spokenAus, zaehleWoerter } from '@/lib/youtube/stock-race/stock-race-format'
import { STOCK_RACE_STIMME_TEMPO_MIN } from '@/lib/youtube/stock-race/stock-race-stimme'
import { indexFrueheFuehrung } from '@/lib/youtube/stock-race/stock-race-wenden'
import {
  STOCK_RACE_FPS,
  STOCK_RACE_MAX_SECONDS,
  STOCK_RACE_MIN_SECONDS,
  STOCK_RACE_OUTRO_SECONDS,
  STOCK_RACE_VERDICT_SECONDS,
  type StockRaceCaption,
  type StockRaceProps,
  type StockRaceChartTakt,
  type StockRaceTimeline,
  type StockRaceVoiceWort,
} from '@/remotion/stock-race-types'

const CAPTION_ZIEL = 4
const CAPTION_MAX = 6
const CAPTION_MAX_MS = 1600
const KLEIN = new Set('a an the of and or to for in on with from by at out into that so as if when while than per its their this'.split(' '))

function woerter(text: string): string[] {
  return text.trim().split(/\s+/).filter((w) => /[A-Za-z0-9$%]/.test(w))
}

function msZuFrame(ms: number): number {
  return Math.max(0, Math.round((ms / 1000) * STOCK_RACE_FPS))
}

function klein(text: string): boolean {
  return KLEIN.has(text.toLowerCase().replace(/[^a-z']/g, ''))
}

function schaetze(text: string, bisFrame: number): StockRaceVoiceWort[] {
  const liste = woerter(text)
  if (!liste.length) return []
  const slot = Math.max(1, Math.floor(bisFrame / liste.length))
  return liste.map((w, i) => ({
    text: w,
    startMs: Math.round(((i * slot) / STOCK_RACE_FPS) * 1000),
    endMs: Math.round((((i + 1) * slot) / STOCK_RACE_FPS) * 1000),
  }))
}

function gruppen(worte: StockRaceVoiceWort[]): StockRaceVoiceWort[][] {
  const out: StockRaceVoiceWort[][] = []
  let cur: StockRaceVoiceWort[] = []
  const dauer = (g: StockRaceVoiceWort[]) => g[g.length - 1]!.endMs - g[0]!.startMs
  for (const w of worte) {
    if (!cur.length) {
      cur = [w]
      continue
    }
    const probe = [...cur, w]
    const voll = cur.length >= 3 && !klein(cur[cur.length - 1]!.text) && (probe.length > CAPTION_ZIEL || dauer(probe) > CAPTION_MAX_MS)
    if (voll || probe.length > CAPTION_MAX) {
      out.push(cur)
      cur = [w]
    } else {
      cur = probe
    }
  }
  if (cur.length) out.push(cur)
  return out
}

function captionsAus(worte: StockRaceVoiceWort[]): StockRaceCaption[] {
  return gruppen(worte).map((g) => {
    const from = msZuFrame(g[0]!.startMs)
    const bis = Math.max(from + 8, msZuFrame(g[g.length - 1]!.endMs))
    return {
      text: g.map((w) => w.text).join(' '),
      from,
      duration: bis - from,
      woerter: g.map((w) => ({
        text: w.text,
        start: msZuFrame(w.startMs) - from,
        end: Math.max(msZuFrame(w.startMs) - from + 1, msZuFrame(w.endMs) - from),
      })),
    }
  })
}

function nackt(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function frameVonWort(worte: StockRaceVoiceWort[], passt: (wort: string) => boolean): number | null {
  const treffer = worte.find((w) => passt(nackt(w.text)))
  return treffer ? msZuFrame(treffer.startMs) : null
}

function eventJahr(props: StockRaceProps): string {
  const ausLabel = /^((?:19|20)\d{2})/.exec(props.eventLabel)?.[1]
  if (ausLabel) return ausLabel
  const index = Math.max(0, Math.min(props.punkte.length - 1, props.eventIndex))
  return props.punkte[index]?.d.slice(0, 4) ?? ''
}

/** Chart-Position 0…letzter Punkt. Die frühe Führung wird gehalten, das Jahr ist der Bruch, die Gewinnerzahl das Ende. */
export function chartIndex(frame: number, anzahl: number, eventIndex: number, takt: StockRaceChartTakt): number {
  const ziel = Math.max(1, anzahl - 1)
  const ereignis = Math.max(0, Math.min(ziel, eventIndex))
  const frueh = Math.max(0, Math.min(ereignis, takt.fruehIndex))
  if (frame <= 0) return 0
  if (frame >= takt.endeFrame) return ziel
  if (frame <= takt.fruehFrame) {
    return takt.fruehFrame <= 0 ? frueh : (frueh * frame) / takt.fruehFrame
  }
  if (frame <= takt.fruehHaltFrame) return frueh
  if (frame <= takt.wendeFrame) {
    const t = (frame - takt.fruehHaltFrame) / Math.max(1, takt.wendeFrame - takt.fruehHaltFrame)
    return frueh + (ereignis - frueh) * t
  }
  const t = (frame - takt.wendeFrame) / Math.max(1, takt.endeFrame - takt.wendeFrame)
  return ereignis + (ziel - ereignis) * t
}

function letzterFrame(worte: StockRaceVoiceWort[], gesucht: string): number | null {
  let frame: number | null = null
  for (const w of worte) if (nackt(w.text) === gesucht) frame = msZuFrame(w.startMs)
  return frame
}

function frameDerGewinnerzahl(worte: StockRaceVoiceWort[], betrag: number): number | null {
  const ziel = String(Math.round(betrag))
  const heute = worte.findIndex((w) => nackt(w.text) === 'today')
  const ab = heute >= 0 ? heute + 1 : 0
  for (let i = ab; i < worte.length; i++) {
    if (nackt(worte[i]!.text) === ziel) return msZuFrame(worte[i]!.startMs)
  }
  for (let i = ab; i < worte.length; i++) {
    const roh = worte[i]!.text.trim()
    if (/^\$\d[\d,]*$/.test(roh)) return msZuFrame(worte[i]!.startMs)
  }
  return null
}

function frameFrueheFuehrung(worte: StockRaceVoiceWort[]): { start: number; halt: number } | null {
  const i = worte.findIndex((w) => {
    const wort = nackt(w.text)
    return wort === 'holds' || wort === 'owns'
  })
  if (i < 0) return null
  const anfang = i > 0 ? worte[i - 1]! : worte[i]!
  const dann = worte.findIndex((w, stelle) => stelle > i && nackt(w.text) === 'then')
  return {
    start: msZuFrame(anfang.startMs),
    halt: dann >= 0 ? msZuFrame(worte[dann]!.startMs) : msZuFrame(worte[i]!.endMs),
  }
}

function chartTakt(
  worte: StockRaceVoiceWort[],
  sprache: number,
  jahr: string,
  siegerBetrag: number,
  punkte: StockRaceProps['punkte'],
  eventIndex: number,
): StockRaceChartTakt {
  const wende = jahr ? frameVonWort(worte, (wort) => wort === jahr) : null
  const zahl = frameDerGewinnerzahl(worte, siegerBetrag)
  const wendeFrame = Math.min(Math.max(1, wende ?? Math.round(sprache * 0.42)), Math.max(1, sprache - STOCK_RACE_FPS))
  const endeRoh = zahl != null && zahl > wendeFrame ? zahl : Math.round(sprache * 0.86)
  const endeFrame = Math.max(wendeFrame + 1, Math.min(sprache, endeRoh))
  const gesagt = frameFrueheFuehrung(worte)
  const fruehFrame = Math.min(Math.max(1, gesagt?.start ?? Math.round(wendeFrame * 0.55)), Math.max(1, wendeFrame - 2))
  const haltRoh = gesagt != null && gesagt.halt > fruehFrame ? gesagt.halt : wendeFrame
  const fruehHaltFrame = Math.min(wendeFrame, Math.max(fruehFrame, haltRoh))
  return {
    fruehFrame,
    fruehHaltFrame,
    fruehIndex: indexFrueheFuehrung(punkte, eventIndex),
    wendeFrame,
    endeFrame,
  }
}

function mitTempo(worte: StockRaceVoiceWort[], tempo: number): StockRaceVoiceWort[] {
  const faktor = 1 / tempo
  return worte.map((w) => ({
    text: w.text,
    startMs: Math.round(w.startMs * faktor),
    endMs: Math.round(w.endMs * faktor),
  }))
}

export function berechneStockRaceTimeline(props: StockRaceProps): StockRaceTimeline {
  const gesprochen = props.spoken.trim() || spokenAus(props.start, props.turn, props.finish)
  const tempo = props.voiceAlignment?.length ? Math.max(1, props.stimmeTempo || 1) : STOCK_RACE_STIMME_TEMPO_MIN
  const angepasst = props.voiceAlignment?.length ? mitTempo(props.voiceAlignment, tempo) : null
  const letzte = angepasst?.length ? angepasst[angepasst.length - 1]! : null
  const stimmeFrames = letzte ? Math.ceil((letzte.endMs / 1000) * STOCK_RACE_FPS) : null
  const schaetzung = Math.round((Math.max(zaehleWoerter(gesprochen), 1) / (2.55 * STOCK_RACE_STIMME_TEMPO_MIN)) * STOCK_RACE_FPS)
  const sprache = stimmeFrames ?? schaetzung
  const roh = sprache + Math.round(STOCK_RACE_OUTRO_SECONDS * STOCK_RACE_FPS)
  const durationInFrames = Math.max(
    Math.round(STOCK_RACE_MIN_SECONDS * STOCK_RACE_FPS),
    Math.min(Math.round(STOCK_RACE_MAX_SECONDS * STOCK_RACE_FPS), roh),
  )
  const quelle = angepasst?.length ? angepasst : schaetze(gesprochen, Math.max(1, sprache))
  const siegerBetrag = props.endA >= props.endB ? props.endA : props.endB
  const takt = chartTakt(quelle, Math.max(1, sprache), eventJahr(props), siegerBetrag, props.punkte, props.eventIndex)
  const spaet = Math.max(0, durationInFrames - Math.round(STOCK_RACE_VERDICT_SECONDS * STOCK_RACE_FPS))
  const siegerWort = letzterFrame(quelle, 'winner')
  const vonSatz = siegerWort != null ? Math.max(0, siegerWort - Math.round(0.8 * STOCK_RACE_FPS)) : null
  const verdictFrom = vonSatz != null && vonSatz >= takt.endeFrame ? Math.min(spaet, vonSatz) : spaet
  return {
    durationInFrames,
    verdictFrom,
    chartTakt: takt,
    captions: captionsAus(quelle),
    stimmeFrames,
  }
}
