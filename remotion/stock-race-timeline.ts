import { spokenAus, zaehleWoerter } from '@/lib/youtube/stock-race/stock-race-format'
import { STOCK_RACE_STIMME_TEMPO_MIN } from '@/lib/youtube/stock-race/stock-race-stimme'
import {
  STOCK_RACE_FPS,
  STOCK_RACE_MAX_SECONDS,
  STOCK_RACE_MIN_SECONDS,
  STOCK_RACE_OUTRO_SECONDS,
  STOCK_RACE_VERDICT_SECONDS,
  type StockRaceCaption,
  type StockRaceProps,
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
  const verdictFrom = Math.max(0, durationInFrames - Math.round(STOCK_RACE_VERDICT_SECONDS * STOCK_RACE_FPS))
  const chartBis = Math.max(1, verdictFrom)
  const quelle = angepasst?.length ? angepasst : schaetze(gesprochen, Math.max(1, sprache))
  return {
    durationInFrames,
    verdictFrom,
    chartBis,
    captions: captionsAus(quelle),
    stimmeFrames,
  }
}
