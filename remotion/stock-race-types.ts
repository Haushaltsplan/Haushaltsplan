import type { StockRacePunkt } from '@/lib/youtube/stock-race/stock-race-format'

export type { StockRacePunkt }

export const STOCK_RACE_FPS = 60
export const STOCK_RACE_WIDTH = 1080
export const STOCK_RACE_HEIGHT = 1920
export const STOCK_RACE_MAX_SECONDS = 22
export const STOCK_RACE_MIN_SECONDS = 18
export const STOCK_RACE_OUTRO_SECONDS = 1.5
export const STOCK_RACE_VERDICT_SECONDS = 2.5

export const STOCK_RACE_BG = '#0A0A0A'
export const STOCK_RACE_GOLD = '#F5A623'
export const STOCK_RACE_GRUEN = '#22C55E'
export const STOCK_RACE_TEXT = '#F3F1EC'
export const STOCK_RACE_CAPTION_YELLOW = '#FFE14A'

export type StockRaceVoiceWort = { text: string; startMs: number; endMs: number }

export type StockRaceCaptionWort = { text: string; start: number; end: number }

export type StockRaceCaption = {
  text: string
  from: number
  duration: number
  woerter: StockRaceCaptionWort[]
}

export type StockRaceProps = {
  tickerA: string
  tickerB: string
  nameA: string
  nameB: string
  logoA: string | null
  logoB: string | null
  farbeA: string
  farbeB: string
  zeitraum: '10y' | 'common_ipo'
  zeitraumLabel: string
  investUsd: number
  punkte: StockRacePunkt[]
  eventIndex: number
  eventLabel: string
  flipped: boolean
  endA: number
  endB: number
  pctA: number
  pctB: number
  fundamentalSatz: string | null
  start: string
  turn: string
  finish: string
  spoken: string
  voiceSrc: string | null
  voiceAlignment: StockRaceVoiceWort[] | null
  musicSrc: string | null
  musicGain: number
  backgroundImageUrl: string | null
  title: string
  description: string
}

export type StockRaceTimeline = {
  durationInFrames: number
  verdictFrom: number
  chartBis: number
  captions: StockRaceCaption[]
  stimmeFrames: number | null
}

function demoPunkte(): StockRacePunkt[] {
  const out: StockRacePunkt[] = []
  const start = new Date(Date.UTC(2015, 10, 1))
  for (let i = 0; i <= 120; i++) {
    const d = new Date(start)
    d.setUTCMonth(start.getUTCMonth() + i)
    const t = i / 120
    const a = 1000 * Math.exp(Math.log(3.072) * t)
    const b = 1000 * Math.exp(Math.log(16.027) * Math.pow(t, 0.72))
    out.push({
      d: d.toISOString().slice(0, 10),
      a: i === 0 ? 1000 : Math.round(a),
      b: i === 0 ? 1000 : Math.round(b),
    })
  }
  const letzte = out[out.length - 1]!
  out[out.length - 1] = { ...letzte, a: 3072, b: 16027 }
  return out
}

export const STOCK_RACE_DEFAULT_PROPS: StockRaceProps = {
  tickerA: 'MSFT',
  tickerB: 'GOOGL',
  nameA: 'Microsoft',
  nameB: 'Alphabet',
  logoA: null,
  logoB: null,
  farbeA: STOCK_RACE_GOLD,
  farbeB: STOCK_RACE_GRUEN,
  zeitraum: '10y',
  zeitraumLabel: '10-Year Race',
  investUsd: 1000,
  punkte: demoPunkte(),
  eventIndex: 48,
  eventLabel: '2019: the lead flips',
  flipped: true,
  endA: 3072,
  endB: 16027,
  pctA: 207.2,
  pctB: 1502.7,
  fundamentalSatz: null,
  start: 'One thousand dollars. Microsoft and Alphabet start even. No winner yet.',
  turn: 'Microsoft leads the first stretch. Then 2019 — the lead flips. Alphabet pulls away.',
  finish: 'Today — Alphabet finishes at $16,027. Microsoft ends at $3,072. The tape tells the story. Which name would you have held?',
  spoken:
    'One thousand dollars. Microsoft and Alphabet start even. No winner yet. Microsoft leads the first stretch. Then 2019 — the lead flips. Alphabet pulls away. Today — Alphabet finishes at $16,027. Microsoft ends at $3,072. The tape tells the story. Which name would you have held?',
  voiceSrc: null,
  voiceAlignment: null,
  musicSrc: null,
  musicGain: 0.15,
  backgroundImageUrl: null,
  title: 'MSFT vs GOOGL: $1,000 10-Year Race',
  description: 'Placeholder für die Remotion-Vorschau. Die Pipeline ersetzt die Kurse.',
}
