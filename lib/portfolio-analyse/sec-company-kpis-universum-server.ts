/**
 * Universum- & US-SEC-Gate für Unternehmens-KPIs.
 *
 * Kostenkontrolle: KI-gestützte KPI-Extraktion läuft ausschließlich für US-Aktien
 * mit SEC 10-K/10-Q-Filings, die aktuell im **Depot** oder auf der **Watchlist** liegen.
 */

import 'server-only'

import { leseAlsJson } from '@/lib/http/safe-json-response'
import { isinKenntnis } from '@/lib/portfolio-analyse/isin-kenntnisse'
import {
  ladeNachkaufKandidaten,
  ladeWatchlistScrapeKandidaten,
} from '@/lib/portfolio-analyse/nachkauf-radar/nachkauf-watchlist-cloud-server'
import {
  cikFuerTicker,
  padCik,
  secFetch,
  type SecSubmissionsRecent,
} from '@/lib/portfolio-analyse/sec-edgar-common-server'

export type SecUsFilingMeta = {
  formular: '10-K' | '10-Q'
  accession: string
  primaryDocument: string
  reportDate: string | null
  filingDate: string | null
}

export type SecUsFilerInfo = {
  cik: number
  firmenname: string
  ticker: string
  filings10k: SecUsFilingMeta[]
  filings10q: SecUsFilingMeta[]
}

export type DepotWatchlistUsKandidat = {
  isin: string
  ticker: string
  name: string
  symbolYahoo: string | null
  quelle: 'depot' | 'watchlist'
}

function normTicker(raw: string | null | undefined): string {
  const t = (raw ?? '').trim().toUpperCase().split('.')[0] ?? ''
  if (t === 'GOOG') return 'GOOGL'
  return t.replace(/[^A-Z0-9-]/g, '')
}

function tickerMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normTicker(a)
  const nb = normTicker(b)
  if (!na || !nb) return false
  return na === nb || na.replace(/-/g, '') === nb.replace(/-/g, '')
}

export function loeseUsTickerAusAnfrage(opts: {
  ticker?: string | null
  symbolYahoo?: string | null
  isin?: string | null
}): string {
  const ausIsin = opts.isin ? isinKenntnis(opts.isin)?.symbolYahoo : null
  const roh = opts.ticker?.trim() || opts.symbolYahoo?.trim() || ausIsin?.trim() || ''
  return normTicker(roh)
}

/**
 * Prüft über `submissions/CIK...json`, ob der Ticker ein echter US-SEC-Filer
 * mit `10-K`-Filings ist (reine `20-F` Foreign-Filer werden abgelehnt).
 */
export async function ladeUsSecFilerInfo(tickerRaw: string): Promise<SecUsFilerInfo | null> {
  const ticker = normTicker(tickerRaw)
  if (!ticker) return null

  const cik = await cikFuerTicker(ticker).catch(() => null)
  if (!cik) return null

  const res = await secFetch(`https://data.sec.gov/submissions/CIK${padCik(cik)}.json`).catch(
    () => null,
  )
  if (!res?.ok) return null

  const sub = await leseAlsJson<{
    name?: string
    tickers?: string[]
    filings?: { recent?: SecSubmissionsRecent; files?: { name?: string }[] }
  }>(res)
  const recent = sub?.filings?.recent
  if (!recent?.form?.length) return null

  const filings10k: SecUsFilingMeta[] = []
  const filings10q: SecUsFilingMeta[] = []
  const seen = new Set<string>()

  const sammleAusChunk = (chunk: SecSubmissionsRecent | undefined) => {
    if (!chunk?.form?.length) return
    for (let i = 0; i < chunk.form.length; i++) {
      const form = chunk.form[i]
      if (form !== '10-K' && form !== '10-Q') continue
      const accession = chunk.accessionNumber?.[i]
      const primaryDocument = chunk.primaryDocument?.[i]
      if (!accession || !primaryDocument || seen.has(accession)) continue
      seen.add(accession)
      const entry: SecUsFilingMeta = {
        formular: form,
        accession,
        primaryDocument,
        reportDate: chunk.reportDate?.[i] ?? null,
        filingDate: chunk.filingDate?.[i] ?? null,
      }
      if (form === '10-K') filings10k.push(entry)
      else filings10q.push(entry)
    }
  }

  sammleAusChunk(recent)

  // Für lückenlose 10–12 Jahre (10-K) & 36–40 Quartale (10-Q): Archiv-JSONs nachladen (max. 3)
  const extraFiles = sub?.filings?.files ?? []
  let geladenArchiv = 0
  for (const file of extraFiles) {
    if (filings10k.length >= 12 && filings10q.length >= 36) break
    if (geladenArchiv >= 3) break
    const name = file.name?.trim()
    if (!name || !name.includes('submissions')) continue
    geladenArchiv++
    const fRes = await secFetch(`https://data.sec.gov/submissions/${name}`).catch(() => null)
    if (!fRes?.ok) continue
    const chunk = await leseAlsJson<SecSubmissionsRecent>(fRes)
    sammleAusChunk(chunk ?? undefined)
  }

  // Neueste zuerst sortieren
  const byNewest = (a: SecUsFilingMeta, b: SecUsFilingMeta) =>
    (b.reportDate ?? b.filingDate ?? '').localeCompare(a.reportDate ?? a.filingDate ?? '')
  filings10k.sort(byNewest)
  filings10q.sort(byNewest)

  // Reine Foreign-Filer (nur 20-F/6-K, keine 10-K) sind hier explizit ausgeschlossen
  if (filings10k.length === 0) return null

  return {
    cik,
    firmenname: sub?.name?.trim() || ticker,
    ticker,
    filings10k,
    filings10q,
  }
}

/**
 * Prüft hart, ob eine Aktie im aktuellen Depot oder auf der Watchlist liegt
 * (sofern nicht explizit für CLI-Tests per `allowBypassForTest` freigegeben).
 */
export async function pruefeDepotWatchlistZugehoerigkeit(opts: {
  ticker?: string | null
  isin?: string | null
  symbolYahoo?: string | null
  allowBypassForTest?: boolean
}): Promise<{ erlaubt: boolean; quelle: 'depot' | 'watchlist' | 'test' | null }> {
  if (opts.allowBypassForTest) {
    return { erlaubt: true, quelle: 'test' }
  }

  const zielIsin = opts.isin?.trim().toUpperCase() || null
  const zielTicker = loeseUsTickerAusAnfrage(opts)

  const [depot, watchlist] = await Promise.all([
    ladeNachkaufKandidaten().catch(() => []),
    ladeWatchlistScrapeKandidaten().catch(() => []),
  ])

  for (const d of depot) {
    if (zielIsin && d.isin.toUpperCase() === zielIsin) return { erlaubt: true, quelle: 'depot' }
    if (zielTicker && tickerMatch(d.symbolYahoo, zielTicker)) return { erlaubt: true, quelle: 'depot' }
    if (zielTicker && d.symbolCandidates?.some((c) => tickerMatch(c, zielTicker))) {
      return { erlaubt: true, quelle: 'depot' }
    }
  }

  for (const w of watchlist) {
    if (zielIsin && w.isin.toUpperCase() === zielIsin) return { erlaubt: true, quelle: 'watchlist' }
    if (zielTicker && tickerMatch(w.symbolYahoo, zielTicker)) {
      return { erlaubt: true, quelle: 'watchlist' }
    }
    if (zielTicker && w.symbolCandidates?.some((c) => tickerMatch(c, zielTicker))) {
      return { erlaubt: true, quelle: 'watchlist' }
    }
  }

  return { erlaubt: false, quelle: null }
}

/**
 * Liefert alle US-Kandidaten aus Depot + Watchlist (dedupliziert, Depot vor Watchlist).
 */
export async function ladeAlleDepotWatchlistUsKandidaten(): Promise<DepotWatchlistUsKandidat[]> {
  const [depot, watchlist] = await Promise.all([
    ladeNachkaufKandidaten().catch(() => []),
    ladeWatchlistScrapeKandidaten().catch(() => []),
  ])
  const out: DepotWatchlistUsKandidat[] = []
  const seen = new Set<string>()

  const hinzufuegen = (
    item: { isin: string; name: string; symbolYahoo?: string | null; symbolCandidates?: string[] },
    quelle: 'depot' | 'watchlist',
  ) => {
    const isin = item.isin.trim().toUpperCase()
    const ken = isinKenntnis(isin)
    const symbolYahoo = item.symbolYahoo ?? ken?.symbolYahoo ?? null
    const ticker = loeseUsTickerAusAnfrage({ isin, symbolYahoo })
    if (!ticker || seen.has(ticker)) return
    // Grobe Vorfilterung: klare Nicht-US-Suffixe ausschließen (SEC-Filer-Check prüft zusätzlich exakt)
    if (symbolYahoo && /\.(DE|PA|AS|MI|MC|SW|L|TO|AX|HK|T|KS|ST|HE|CO|OL|VI|BR|LS|SG)$/i.test(symbolYahoo)) {
      return
    }
    seen.add(ticker)
    out.push({ isin, ticker, name: item.name, symbolYahoo, quelle })
  }

  for (const d of depot) hinzufuegen(d, 'depot')
  for (const w of watchlist) hinzufuegen(w, 'watchlist')
  return out
}
