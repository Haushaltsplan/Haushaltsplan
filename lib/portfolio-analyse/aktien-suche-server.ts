import 'server-only'

import { loeseIsinFuerTicker } from '@/lib/portfolio-analyse/ticker-isin-aufloesung-server'
import { ISIN_KENNTNISSE, isinAusYahooSymbol, isinKenntnis } from '@/lib/portfolio-analyse/isin-kenntnisse'
import { lookupIsinMetadaten, type IsinMetadata } from '@/lib/portfolio-analyse/isin-lookup-server'
import { sucheSecUnternehmen } from '@/lib/portfolio-analyse/sec-edgar-common-server'
import { holeYahooFinanceAuth } from '@/lib/portfolio-analyse/yahoo-finance-auth-server'

const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{10}$/
const SUCHE_CACHE_TTL_MS = 10 * 60 * 1000
const SUCHE_CACHE_MAX = 200

const YAHOO_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
  Referer: 'https://finance.yahoo.com/',
  Accept: 'application/json',
} as const

export type AktienSuchTreffer = {
  symbol: string
  name: string
  exchange: string | null
  sector: string | null
}

const sucheCache = new Map<string, { treffer: AktienSuchTreffer[]; expiresAt: number }>()

function leseSucheCache(key: string): AktienSuchTreffer[] | null {
  const entry = sucheCache.get(key)
  if (!entry) return null
  if (entry.expiresAt <= Date.now()) {
    sucheCache.delete(key)
    return null
  }
  return entry.treffer
}

function schreibeSucheCache(key: string, treffer: AktienSuchTreffer[]): void {
  if (treffer.length === 0) return
  if (sucheCache.size >= SUCHE_CACHE_MAX) {
    const oldest = sucheCache.keys().next().value
    if (oldest) sucheCache.delete(oldest)
  }
  sucheCache.set(key, { treffer, expiresAt: Date.now() + SUCHE_CACHE_TTL_MS })
}

type YahooQuote = {
  symbol?: string
  longname?: string
  shortname?: string
  quoteType?: string
  exchange?: string
  sector?: string
}

function istAktienQuote(q: YahooQuote): boolean {
  const typ = (q.quoteType ?? '').toUpperCase()
  if (typ !== 'EQUITY') return false
  const sym = q.symbol?.trim()
  if (!sym) return false
  if (sym.includes('=')) return false
  return true
}

function nameAusQuote(q: YahooQuote): string {
  return (q.longname ?? q.shortname ?? q.symbol ?? '').trim()
}

function parseYahooQuotes(quotes: YahooQuote[] | undefined): AktienSuchTreffer[] {
  const seen = new Set<string>()
  const out: AktienSuchTreffer[] = []
  for (const quote of quotes ?? []) {
    if (!istAktienQuote(quote)) continue
    const symbol = quote.symbol!.trim()
    const key = symbol.toUpperCase()
    if (seen.has(key)) continue
    seen.add(key)
    const name = nameAusQuote(quote)
    if (!name) continue
    out.push({
      symbol,
      name,
      exchange: quote.exchange?.trim() ?? null,
      sector: quote.sector?.trim() ?? null,
    })
    if (out.length >= 10) break
  }
  return out
}

async function sucheYahoo(q: string): Promise<AktienSuchTreffer[]> {
  const hosts = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com']
  let brauchtAuth = false

  for (const host of hosts) {
    const u = new URL(`https://${host}/v1/finance/search`)
    u.searchParams.set('q', q)
    u.searchParams.set('quotesCount', '14')
    u.searchParams.set('newsCount', '0')
    try {
      const res = await fetch(u.toString(), {
        headers: YAHOO_HEADERS,
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      })
      if (res.status === 401 || res.status === 403 || res.status === 429) {
        brauchtAuth = true
        console.warn(`[aktien-suche] Yahoo Search ${host} HTTP ${res.status} für "${q}"`)
        continue
      }
      if (!res.ok) {
        console.warn(`[aktien-suche] Yahoo Search ${host} HTTP ${res.status} für "${q}"`)
        continue
      }
      const j = (await res.json()) as { quotes?: YahooQuote[] }
      return parseYahooQuotes(j.quotes)
    } catch (e) {
      console.warn(`[aktien-suche] Yahoo Search ${host} Fehler für "${q}":`, e instanceof Error ? e.message : e)
    }
  }

  if (brauchtAuth) {
    try {
      const auth = await holeYahooFinanceAuth()
      if (auth?.crumb) {
        const u = new URL('https://query2.finance.yahoo.com/v1/finance/search')
        u.searchParams.set('q', q)
        u.searchParams.set('quotesCount', '14')
        u.searchParams.set('newsCount', '0')
        u.searchParams.set('crumb', auth.crumb)
        const res = await fetch(u.toString(), {
          headers: { ...YAHOO_HEADERS, Cookie: auth.cookie },
          cache: 'no-store',
          signal: AbortSignal.timeout(5000),
        })
        if (res.ok) {
          const j = (await res.json()) as { quotes?: YahooQuote[] }
          return parseYahooQuotes(j.quotes)
        }
        console.warn(`[aktien-suche] Yahoo Search auth retry HTTP ${res.status} für "${q}"`)
      }
    } catch (e) {
      console.warn(`[aktien-suche] Yahoo Search auth retry Fehler für "${q}":`, e instanceof Error ? e.message : e)
    }
  }

  return []
}

async function sucheFinnhub(q: string): Promise<AktienSuchTreffer[]> {
  const key = (process.env.FINNHUB_API_KEY ?? '').trim()
  if (!key) return []

  const u = new URL('https://finnhub.io/api/v1/search')
  u.searchParams.set('q', q)
  u.searchParams.set('token', key)
  try {
    const res = await fetch(u.toString(), {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) {
      console.warn(`[aktien-suche] Finnhub Search HTTP ${res.status} für "${q}"`)
      return []
    }
    const j = (await res.json()) as {
      result?: Array<{ symbol?: string; description?: string; type?: string }>
    }
    const out: AktienSuchTreffer[] = []
    const seen = new Set<string>()
    for (const item of j.result ?? []) {
      const symbol = item.symbol?.trim() ?? ''
      const name = item.description?.trim() ?? ''
      const typ = (item.type ?? '').trim().toUpperCase()
      if (!symbol || !name) continue
      if (symbol.includes('=') || symbol.includes('^')) continue
      if (typ && typ !== 'COMMON STOCK' && typ !== 'ADR' && typ !== 'EQS') continue
      const k = symbol.toUpperCase()
      if (seen.has(k)) continue
      seen.add(k)
      out.push({ symbol, name, exchange: null, sector: null })
      if (out.length >= 10) break
    }
    return out
  } catch (e) {
    console.warn(`[aktien-suche] Finnhub Search Fehler für "${q}":`, e instanceof Error ? e.message : e)
    return []
  }
}

function normalisiereSuchtext(s: string): string {
  return s.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

function sucheKenntnisse(q: string): AktienSuchTreffer[] {
  const qNorm = normalisiereSuchtext(q)
  if (qNorm.length < 2) return []

  const scored: Array<{ treffer: AktienSuchTreffer; rank: number }> = []
  const seen = new Set<string>()

  for (const [isin, k] of Object.entries(ISIN_KENNTNISSE)) {
    const name = k.name?.trim() ?? ''
    if (!name || /\b(etf|ucits)\b/i.test(name)) continue
    const symbol = (k.kursNurSymbol ?? k.symbolYahoo ?? k.macrotrendsTicker ?? k.logoSymbol ?? '').trim()
    if (!symbol) continue
    const symKey = symbol.toUpperCase()
    if (seen.has(symKey)) continue

    const felder = [
      name,
      symbol,
      k.symbolYahoo ?? '',
      k.macrotrendsTicker ?? '',
      k.logoSymbol ?? '',
      isin,
    ].map(normalisiereSuchtext)

    let rank = -1
    if (felder[1] === qNorm || felder[2] === qNorm || felder[3] === qNorm || felder[4] === qNorm || felder[5] === qNorm) {
      rank = 0
    } else if (felder[1].startsWith(qNorm) || felder[3].startsWith(qNorm) || felder[4].startsWith(qNorm)) {
      rank = 1
    } else if (felder[0].startsWith(qNorm)) {
      rank = 2
    } else if (felder.some((f) => f && f.includes(qNorm))) {
      rank = 3
    }
    if (rank >= 0) {
      seen.add(symKey)
      scored.push({
        treffer: { symbol, name, exchange: null, sector: null },
        rank,
      })
    }
  }

  scored.sort((a, b) => a.rank - b.rank || a.treffer.name.localeCompare(b.treffer.name))
  return scored.slice(0, 10).map((s) => s.treffer)
}

/** Yahoo Finance → Finnhub → lokale Kenntnisse + SEC EDGAR Fallback. */
export async function sucheAktien(query: string): Promise<AktienSuchTreffer[]> {
  const q = query.trim()
  if (q.length < 2) return []

  const cacheKey = q.toLowerCase()
  const cached = leseSucheCache(cacheKey)
  if (cached) return cached

  const yahooHits = await sucheYahoo(q)
  let finnhubHits: AktienSuchTreffer[] = []
  if (yahooHits.length === 0) {
    finnhubHits = await sucheFinnhub(q)
  }

  const primaryCount = yahooHits.length + finnhubHits.length
  let kenntnisHits: AktienSuchTreffer[] = []
  let secHits: AktienSuchTreffer[] = []

  if (primaryCount < 3) {
    kenntnisHits = sucheKenntnisse(q)
    const secRoh = await sucheSecUnternehmen(q, 10)
    secHits = secRoh.map((s) => ({
      symbol: s.ticker,
      name: s.title,
      exchange: 'US (SEC)',
      sector: null,
    }))
  }

  const seen = new Set<string>()
  const merged: AktienSuchTreffer[] = []
  for (const hit of [...yahooHits, ...finnhubHits, ...kenntnisHits, ...secHits]) {
    const key = hit.symbol.trim().toUpperCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    merged.push(hit)
  }

  const qUpper = q.toUpperCase()
  const exactIdx = merged.findIndex((t) => t.symbol.toUpperCase() === qUpper)
  if (exactIdx > 0) {
    const [exact] = merged.splice(exactIdx, 1)
    merged.unshift(exact)
  }

  const out = merged.slice(0, 10)
  schreibeSucheCache(cacheKey, out)
  return out
}

/** Metadaten für Watchlist / Fundamentaldaten (ISIN wenn auflösbar). */
export async function loeseAktieAusSuche(
  symbol: string,
  name?: string,
): Promise<{ meta: IsinMetadata; isin: string | null } | null> {
  const sym = symbol.trim()
  if (!sym) return null

  let isinAufgeloest: string | null = null
  try {
    isinAufgeloest = await loeseIsinFuerTicker(sym)
  } catch (e) {
    console.warn('[aktien-suche] loeseIsinFuerTicker fehlgeschlagen:', e instanceof Error ? e.message : e)
  }

  const isin = isinAufgeloest ?? isinAusYahooSymbol(sym)

  if (isin) {
    const kenntnis = isinKenntnis(isin)
    let meta: IsinMetadata | undefined
    try {
      const list = await lookupIsinMetadaten([isin])
      meta = list[0]
    } catch (e) {
      console.warn('[aktien-suche] lookupIsinMetadaten fehlgeschlagen:', e instanceof Error ? e.message : e)
    }

    const metaNameRaw = meta?.name?.trim() ?? ''
    const metaNameValid = metaNameRaw && metaNameRaw.toUpperCase() !== isin.toUpperCase() ? metaNameRaw : null
    const finalName = kenntnis?.name?.trim() || name?.trim() || metaNameValid || sym
    const finalSymbol = kenntnis?.kursNurSymbol || kenntnis?.symbolYahoo || sym || meta?.symbolYahoo || null

    const candidateRaw = [
      finalSymbol,
      sym,
      ...(kenntnis?.symbolCandidates ?? []),
      ...(meta?.symbolCandidates ?? []),
      meta?.symbolYahoo ?? null,
    ]
    const seen = new Set<string>()
    const symbolCandidates: string[] = []
    for (const c of candidateRaw) {
      const trimmed = c?.trim()
      if (!trimmed) continue
      const key = trimmed.toUpperCase()
      if (seen.has(key)) continue
      seen.add(key)
      symbolCandidates.push(trimmed)
    }

    return {
      meta: {
        isin,
        name: finalName,
        symbolYahoo: finalSymbol,
        symbolCandidates,
        wkn: kenntnis?.wkn ?? meta?.wkn ?? null,
        assetType: meta?.assetType ?? 'Equity',
      },
      isin,
    }
  }

  const meta: IsinMetadata = {
    isin: '',
    name: name?.trim() || sym,
    symbolYahoo: sym,
    symbolCandidates: [sym],
    wkn: null,
    assetType: 'Equity',
  }

  return { meta, isin: null }
}

export function istGueltigeIsinEingabe(s: string): boolean {
  return ISIN_RE.test(s.trim().toUpperCase())
}
