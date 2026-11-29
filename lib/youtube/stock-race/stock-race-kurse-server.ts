/** $10.000-Rennen aus Yahoo-Monatskursen (adjclose, Splits und Dividenden drin), in USD. */
import 'server-only'

import { holeYahooFinanceAuth, YAHOO_FINANCE_FETCH_HEADERS } from '@/lib/portfolio-analyse/yahoo-finance-auth-server'
import {
  STOCK_RACE_EINSATZ,
  fundamentalSatz,
  kurzName,
  type StockRaceFakten,
  type StockRacePunkt,
  type StockRaceSeite,
} from '@/lib/youtube/stock-race/stock-race-format'
import { findeWendepunkt, frueherFuehrer } from '@/lib/youtube/stock-race/stock-race-wenden'

const KOPF = YAHOO_FINANCE_FETCH_HEADERS

export type StockRaceZeitraum = '10y' | 'common_ipo'

export type StockRaceRoh = {
  fakten: StockRaceFakten
  punkte: StockRacePunkt[]
  eventIndex: number
  zeitraumLabel: string
  waehrungHinweis: string | null
}

type MonatReihe = {
  symbol: string
  name: string
  waehrung: string
  monate: Map<string, number>
}

type YahooChart = {
  chart?: {
    result?: Array<{
      meta?: { currency?: string; shortName?: string; longName?: string; symbol?: string }
      timestamp?: number[]
      indicators?: {
        quote?: Array<{ close?: (number | null)[] }>
        adjclose?: Array<{ adjclose?: (number | null)[] }>
      }
    }>
  }
}

function monatAusUnix(sec: number): string | null {
  if (!Number.isFinite(sec) || sec <= 0) return null
  const d = new Date(sec * 1000)
  if (!Number.isFinite(d.getTime())) return null
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

function fxPaar(waehrung: string): { symbol: string; faktor: number } | null {
  if (!waehrung || waehrung === 'USD') return null
  if (waehrung === 'GBp' || waehrung === 'GBX') return { symbol: 'GBPUSD=X', faktor: 0.01 }
  if (waehrung === 'ZAc' || waehrung === 'ZAC') return { symbol: 'ZARUSD=X', faktor: 0.01 }
  if (waehrung === 'ILA') return { symbol: 'ILSUSD=X', faktor: 0.01 }
  return { symbol: `${waehrung}USD=X`, faktor: 1 }
}

async function ladeChart(symbol: string, range: '10y' | 'max'): Promise<MonatReihe | null> {
  const u = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`)
  u.searchParams.set('range', range)
  u.searchParams.set('interval', '1mo')
  u.searchParams.set('events', 'div,split')
  u.searchParams.set('includeAdjustedClose', 'true')
  for (const host of ['query1.finance.yahoo.com', 'query2.finance.yahoo.com']) {
    try {
      const res = await fetch(u.toString().replace('query1.finance.yahoo.com', host), {
        headers: KOPF,
        signal: AbortSignal.timeout(20_000),
        cache: 'no-store',
      })
      if (!res.ok) continue
      const r = ((await res.json()) as YahooChart).chart?.result?.[0]
      if (!r?.timestamp?.length) continue
      const adj = r.indicators?.adjclose?.[0]?.adjclose ?? r.indicators?.quote?.[0]?.close ?? []
      const monate = new Map<string, number>()
      for (let i = 0; i < r.timestamp.length; i++) {
        const m = monatAusUnix(r.timestamp[i]!)
        const v = adj[i]
        if (!m || v == null || !(v > 0)) continue
        monate.set(m, v)
      }
      if (monate.size < 12) continue
      const meta = r.meta
      const name = (meta?.shortName || meta?.longName || symbol).trim()
      return { symbol, name, waehrung: (meta?.currency || 'USD').trim(), monate }
    } catch {
      continue
    }
  }
  return null
}

function inUsd(reihe: MonatReihe, fx: Map<string, number> | null, faktor: number): Map<string, number> {
  const out = new Map<string, number>()
  let letzterFx: number | null = null
  const fxSortiert = fx ? [...fx.entries()].sort((a, b) => a[0].localeCompare(b[0])) : []
  let zeiger = 0
  for (const monat of [...reihe.monate.keys()].sort()) {
    const kurs = reihe.monate.get(monat)!
    if (!fx) {
      out.set(monat, kurs * faktor)
      continue
    }
    while (zeiger < fxSortiert.length && fxSortiert[zeiger]![0] <= monat) {
      letzterFx = fxSortiert[zeiger]![1]
      zeiger++
    }
    if (letzterFx == null) continue
    out.set(monat, kurs * faktor * letzterFx)
  }
  return out
}

async function reiheInUsd(symbol: string, range: '10y' | 'max'): Promise<{ reihe: MonatReihe; umgerechnet: boolean } | null> {
  const roh = await ladeChart(symbol, range)
  if (!roh) return null
  const fxInfo = fxPaar(roh.waehrung)
  if (!fxInfo) return { reihe: roh, umgerechnet: false }
  const fxRoh = await ladeChart(fxInfo.symbol, range)
  if (!fxRoh) throw new Error(`Kein USD-Wechselkurs für ${symbol} (${roh.waehrung}).`)
  return { reihe: { ...roh, waehrung: 'USD', monate: inUsd(roh, fxRoh.monate, fxInfo.faktor) }, umgerechnet: true }
}

async function ladeKennzahl(symbol: string): Promise<{ operatingMargin: number | null; roe: number | null }> {
  const leer = { operatingMargin: null, roe: null }
  try {
    const auth = await holeYahooFinanceAuth()
    if (!auth) return leer
    const u = new URL(`https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}`)
    u.searchParams.set('modules', 'financialData')
    u.searchParams.set('crumb', auth.crumb)
    const res = await fetch(u.toString(), {
      headers: { ...KOPF, Cookie: auth.cookie },
      signal: AbortSignal.timeout(12_000),
      cache: 'no-store',
    })
    if (!res.ok) return leer
    const j = (await res.json()) as {
      quoteSummary?: { result?: Array<{ financialData?: Record<string, { raw?: number }> }> }
    }
    const fd = j.quoteSummary?.result?.[0]?.financialData
    const num = (k: string) => {
      const v = fd?.[k]?.raw
      return v != null && Number.isFinite(v) ? v : null
    }
    return { operatingMargin: num('operatingMargins'), roe: num('returnOnEquity') }
  } catch {
    return leer
  }
}

export function tickerSauber(roh: string): string | null {
  const t = roh.trim().toUpperCase()
  if (!/^[A-Z0-9][A-Z0-9.^=-]{0,14}$/.test(t)) return null
  return t
}

export async function ladeStockRace(tickerA: string, tickerB: string, zeitraum: StockRaceZeitraum): Promise<StockRaceRoh> {
  const a = tickerSauber(tickerA)
  const b = tickerSauber(tickerB)
  if (!a || !b) throw new Error('Ticker ungültig. Beispiel: MSFT und GOOGL.')
  if (a === b) throw new Error('Die beiden Ticker müssen verschieden sein.')
  const range = zeitraum === 'common_ipo' ? 'max' : '10y'
  const [geladenA, geladenB] = await Promise.all([reiheInUsd(a, range), reiheInUsd(b, range)])
  if (!geladenA) throw new Error(`Keine Monatskurse für ${a}.`)
  if (!geladenB) throw new Error(`Keine Monatskurse für ${b}.`)
  const reiheA = geladenA.reihe
  const reiheB = geladenB.reihe

  const gemeinsam = [...reiheA.monate.keys()].filter((m) => reiheB.monate.has(m)).sort()
  if (gemeinsam.length < 18) {
    throw new Error(`Zu wenig gemeinsame Monate (${gemeinsam.length}). Anderer Zeitraum oder andere Ticker.`)
  }
  const startA = reiheA.monate.get(gemeinsam[0]!)!
  const startB = reiheB.monate.get(gemeinsam[0]!)!
  const punkte: StockRacePunkt[] = gemeinsam.map((m, i) => ({
    d: `${m}-01`,
    a: i === 0 ? STOCK_RACE_EINSATZ : Math.round((STOCK_RACE_EINSATZ * reiheA.monate.get(m)!) / startA),
    b: i === 0 ? STOCK_RACE_EINSATZ : Math.round((STOCK_RACE_EINSATZ * reiheB.monate.get(m)!) / startB),
  }))
  const wende = findeWendepunkt(punkte)
  const frueh = frueherFuehrer(punkte)
  const endA = punkte[punkte.length - 1]!.a
  const endB = punkte[punkte.length - 1]!.b
  const nameA = kurzName(reiheA.name, a)
  const nameB = kurzName(reiheB.name, b)
  const sieger: StockRaceSeite = endA >= endB ? 'a' : 'b'
  const siegerTicker = sieger === 'a' ? a : b
  const siegerName = sieger === 'a' ? nameA : nameB
  const kennzahl = await ladeKennzahl(siegerTicker)
  const satz = fundamentalSatz(siegerName, kennzahl.operatingMargin, kennzahl.roe)
  const jahr = Number(punkte[wende.index]!.d.slice(0, 4))
  const von = gemeinsam[0]!
  const bis = gemeinsam[gemeinsam.length - 1]!
  const jahre = (Date.parse(`${bis}-01`) - Date.parse(`${von}-01`)) / (365.25 * 24 * 3600 * 1000)
  const zeitraumLabel = zeitraum === '10y' && jahre >= 9.2 ? '10-Year Race' : `Since ${von.slice(0, 4)}`
  const fxHinweis =
    geladenA.umgerechnet || geladenB.umgerechnet ? 'Kurse nach USD umgerechnet (adjclose × Wechselkurs).' : null
  return {
    punkte,
    eventIndex: wende.index,
    zeitraumLabel,
    waehrungHinweis: fxHinweis,
    fakten: {
      nameA,
      nameB,
      tickerA: a,
      tickerB: b,
      jahr: Number.isFinite(jahr) ? jahr : new Date().getUTCFullYear(),
      flipped: wende.flipped,
      frueh,
      endA,
      endB,
      fundamentalSatz: satz,
    },
  }
}
