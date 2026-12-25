/** SEC EDGAR — gemeinsame Hilfsfunktionen (CIK, Fetch, URLs). */

import 'server-only'

import { leseAlsJson } from '@/lib/http/safe-json-response'

let tickerCikCache: Map<string, number> | null = null
let tickerListeCache: Array<{ ticker: string; title: string; cik: number }> | null = null
let tickerCikLoadedAt = 0
const TICKER_CACHE_MS = 24 * 60 * 60 * 1000

export function secUserAgent(): string {
  const custom =
    process.env.SEC_EDGAR_USER_AGENT?.trim() || process.env.EDGAR_USER_AGENT?.trim()
  if (custom) return custom
  const email = (process.env.APP_ALLOWED_EMAILS || 'contact@example.com').split(/[,;\s]+/)[0]?.trim()
  return `Omnia Haushalt ${email || 'contact@example.com'}`
}

/** CIK aus Accession-Nummer (kann Filing-Agent sein, nicht immer Company-CIK). */
export function cikAusAccession(accession: string): number {
  return parseInt(accession.split('-')[0]!, 10)
}

export function normalisiereUsTicker(ticker: string): string[] {
  const t = ticker.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '')
  if (!t) return []
  const variants = [t]
  if (t.includes('.')) variants.push(t.split('.')[0]!)
  if (t === 'GOOG') variants.push('GOOGL')
  if (t === 'GOOGL') variants.push('GOOG')
  return [...new Set(variants.filter(Boolean))]
}

export function padCik(cik: number): string {
  return String(cik).padStart(10, '0')
}

export function dokumentUrl(cik: number, accession: string, dateiname: string): string {
  if (/^https?:\/\//i.test(dateiname)) return dateiname
  const accPath = accession.replace(/-/g, '')
  return `https://www.sec.gov/Archives/edgar/data/${cik}/${accPath}/${dateiname}`
}

const SEC_MIN_ABSTAND_MS_BASE = 110
let secMinAbstandMs = SEC_MIN_ABSTAND_MS_BASE
let secLetzterAbruf = 0
let secWarteschlange: Promise<void> = Promise.resolve()

/** SEC Fair Access: ≤10 Req/s. Bei 429/503 drosseln wir temporär, damit der Lauf durchkommt. */
export async function secFetch(url: string): Promise<Response> {
  await secWarteschlange
  let release!: () => void
  secWarteschlange = new Promise((r) => {
    release = r
  })
  try {
    const pause = secMinAbstandMs - (Date.now() - secLetzterAbruf)
    if (pause > 0) await new Promise((r) => setTimeout(r, pause))
    secLetzterAbruf = Date.now()
    const res = await fetch(url, {
      headers: { 'User-Agent': secUserAgent(), Accept: 'application/json, text/html, application/xml, */*' },
      cache: 'no-store',
    })
    if (res.status === 429 || res.status === 503) {
      secMinAbstandMs = Math.min(500, Math.round(secMinAbstandMs * 1.6))
    } else if (res.ok && secMinAbstandMs > SEC_MIN_ABSTAND_MS_BASE) {
      secMinAbstandMs = Math.max(SEC_MIN_ABSTAND_MS_BASE, Math.round(secMinAbstandMs * 0.92))
    }
    return res
  } finally {
    release()
  }
}

async function ladeTickerCikMap(): Promise<Map<string, number>> {
  if (tickerCikCache && Date.now() - tickerCikLoadedAt < TICKER_CACHE_MS) return tickerCikCache
  const res = await secFetch('https://www.sec.gov/files/company_tickers.json')
  if (!res.ok) {
    // Rate-Limit (429) oder SEC-Ausfall — veralteten Cache weiter nutzen statt alles zu blockieren
    if (tickerCikCache && (res.status === 429 || res.status === 503 || res.status >= 500)) {
      console.warn(
        `[sec-edgar] Ticker-Liste HTTP ${res.status} — nutze veralteten Cache (${tickerCikCache.size} Ticker).`,
      )
      return tickerCikCache
    }
    throw new Error(`SEC Ticker-Liste (${res.status})`)
  }
  const raw = await leseAlsJson<Record<string, { cik_str?: number | string; ticker?: string; title?: string }>>(res)
  const map = new Map<string, number>()
  const liste: Array<{ ticker: string; title: string; cik: number }> = []
  const seen = new Set<string>()
  for (const row of Object.values(raw ?? {})) {
    if (!row.ticker || row.cik_str == null || row.cik_str === '') continue
    const cik = Number(row.cik_str)
    if (!Number.isFinite(cik) || cik <= 0) continue
    const ticker = row.ticker.trim().toUpperCase()
    if (!ticker) continue
    map.set(ticker, cik)
    if (!seen.has(ticker)) {
      seen.add(ticker)
      liste.push({ ticker, title: (row.title ?? ticker).trim() || ticker, cik })
    }
  }
  tickerCikCache = map
  tickerListeCache = liste
  tickerCikLoadedAt = Date.now()
  return map
}

export async function sucheSecUnternehmen(
  query: string,
  limit = 10,
): Promise<Array<{ ticker: string; title: string }>> {
  const q = query.trim().toLowerCase()
  if (q.length < 2) return []

  try {
    await ladeTickerCikMap()
  } catch (e) {
    console.warn('[sec-edgar] sucheSecUnternehmen fehlgeschlagen:', e instanceof Error ? e.message : e)
    return []
  }

  const liste = tickerListeCache
  if (!liste || liste.length === 0) return []

  const scored: Array<{ ticker: string; title: string; rank: number }> = []
  const escapeRe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const wordStartRe = new RegExp(`\\b${escapeRe}`)

  for (const item of liste) {
    const tLow = item.ticker.toLowerCase()
    const nameLow = item.title.toLowerCase()
    let rank = -1
    if (tLow === q) rank = 0
    else if (tLow.startsWith(q)) rank = 1
    else if (wordStartRe.test(nameLow)) rank = 2
    else if (nameLow.includes(q)) rank = 3
    if (rank >= 0) {
      scored.push({ ticker: item.ticker, title: item.title, rank })
    }
  }

  scored.sort((a, b) => a.rank - b.rank || a.ticker.length - b.ticker.length || a.title.localeCompare(b.title))

  const out: Array<{ ticker: string; title: string }> = []
  const seen = new Set<string>()
  for (const s of scored) {
    const key = s.ticker.toUpperCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ ticker: s.ticker, title: s.title })
    if (out.length >= limit) break
  }
  return out
}

export async function cikFuerTicker(ticker: string): Promise<number | null> {
  try {
    const map = await ladeTickerCikMap()
    for (const variant of normalisiereUsTicker(ticker)) {
      const hit = map.get(variant)
      if (hit) return hit
    }
    return null
  } catch (e) {
    console.warn('[sec-edgar] cikFuerTicker fehlgeschlagen:', e instanceof Error ? e.message : e)
    return null
  }
}

export type SecSubmissionsRecent = {
  accessionNumber?: string[]
  form?: string[]
  filingDate?: string[]
  primaryDocument?: string[]
  reportDate?: string[]
  /** z. B. "2.02,9.01" bei 8-K */
  items?: string[]
}

export async function ladeSecSubmissionsRecent(cik: number): Promise<SecSubmissionsRecent | null> {
  const subRes = await secFetch(`https://data.sec.gov/submissions/CIK${padCik(cik)}.json`)
  if (!subRes.ok) return null
  const sub = await leseAlsJson<{ filings?: { recent?: SecSubmissionsRecent } }>(subRes)
  return sub?.filings?.recent ?? null
}

export function istUsBoersenTicker(ticker: string): boolean {
  return !/\.(PA|AS|DE|SW|L|TO|HM|SG|MU|BR|MI|MC|HE|VI|ST|CO)$/i.test(ticker.trim())
}
