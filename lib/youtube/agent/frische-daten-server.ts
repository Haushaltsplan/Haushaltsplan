/**
 * Garantiert 100 % frisch abgerufene Unternehmensdaten pro Videolauf (kein alter Cache).
 */
import 'server-only'

import { ladeDepotRadarAktien } from '@/lib/portfolio-analyse/depot-gewichte-server'
import { ladeFundamentaldaten } from '@/lib/portfolio-analyse/fundamentaldaten-server'
import type { FundamentaldatenPaket } from '@/lib/portfolio-analyse/fundamentaldaten-types'
import { loesePortfolioIsin } from '@/lib/portfolio-analyse/isin-kenntnisse'
import { holeYahooFinanceAuth, YAHOO_FINANCE_FETCH_HEADERS } from '@/lib/portfolio-analyse/yahoo-finance-auth-server'
import { leseLongformExport, type LongformExportEingabe } from '@/lib/youtube/longform/longform-projekt-server'
import { bereinigeFirmenname } from '@/lib/youtube/longform/longform-sync'

export type FrischeUnternehmensdaten = {
  ticker: string
  isin: string | null
  firmenname: string
  paket: FundamentaldatenPaket
  exportEingabe: LongformExportEingabe
  geholtAm: string
}

async function findeBekannteIsin(ticker: string): Promise<string | null> {
  const direkt = loesePortfolioIsin({ ticker })
  if (direkt) return direkt
  try {
    const depot = await ladeDepotRadarAktien()
    const base = ticker.split('.')[0]?.toLowerCase() ?? ticker.toLowerCase()
    const treffer = depot.find((d) => {
      const n = d.name.toLowerCase()
      return n === base || n.startsWith(`${base} `) || new RegExp(`\\b${base}\\b`, 'i').test(d.name)
    })
    return treffer?.isin ?? null
  } catch {
    return null
  }
}

export async function holeFrischeUnternehmensdaten(eingabe: {
  ticker: string
  isin?: string | null
  name?: string | null
  symbolYahoo?: string | null
}): Promise<FrischeUnternehmensdaten> {
  const ticker = eingabe.ticker.trim().toUpperCase()
  if (!ticker) throw new Error('Ticker fehlt.')

  const isin = eingabe.isin?.trim().toUpperCase() || (await findeBekannteIsin(ticker))
  const symbolYahoo = eingabe.symbolYahoo?.trim() || ticker

  const paket = await ladeFundamentaldaten({
    isin,
    name: eingabe.name?.trim() || undefined,
    symbolYahoo,
    tickerOverride: ticker,
    frequenz: 'jahr',
    segmentNurCloud: false,
    cacheModus: 'erneuern',
  })

  if (!paket.ok || !Array.isArray(paket.keyMetrics) || !paket.keyMetrics.length || !paket.firmenname) {
    throw new Error(
      `Live-Datenabruf für ${ticker} fehlgeschlagen: ${paket.fehler || 'Keine aktuellen Kennzahlen verfügbar.'}`,
    )
  }

  // Falls Firmenname nur der Ticker ist (z. B. "NVDA"), sauberen Anzeigenamen über Yahoo Quote auflösen
  const roherName = (paket.firmenname || '').trim()
  const istNurTicker = !roherName || roherName.toUpperCase() === ticker || roherName.toUpperCase() === symbolYahoo.toUpperCase()
  if (istNurTicker) {
    try {
      const auth = await holeYahooFinanceAuth()
      const u = new URL('https://query1.finance.yahoo.com/v7/finance/quote')
      u.searchParams.set('symbols', symbolYahoo)
      if (auth?.crumb) u.searchParams.set('crumb', auth.crumb)
      const qRes = await fetch(u.toString(), {
        headers: { ...YAHOO_FINANCE_FETCH_HEADERS, Cookie: auth?.cookie ?? '' },
        cache: 'no-store',
        signal: AbortSignal.timeout(8_000),
      })
      if (qRes.ok) {
        const qJson = (await qRes.json()) as {
          quoteResponse?: { result?: Array<{ shortName?: string; longName?: string }> }
        }
        const first = qJson.quoteResponse?.result?.[0]
        const kandidat = first?.shortName || first?.longName || ''
        const sauber = bereinigeFirmenname(kandidat)
        if (sauber && sauber.toUpperCase() !== ticker) {
          paket.firmenname = sauber
        }
      }
    } catch {
      /* Fallback: bisheriger Name */
    }
  }

  const geholtAm = new Date().toISOString()
  const roherExport = {
    exportiertAm: geholtAm,
    meta: { isin: isin ?? null },
    fundamentaldatenRoh: paket,
    tabs: {},
  }
  const exportEingabe = leseLongformExport(roherExport)
  if (typeof exportEingabe === 'string') {
    throw new Error(`Export-Aufbereitung für ${ticker} fehlgeschlagen: ${exportEingabe}`)
  }

  return {
    ticker: (paket.symbolYahoo?.split('.')[0] || paket.ticker || ticker).trim().toUpperCase(),
    isin,
    firmenname: paket.firmenname,
    paket,
    exportEingabe: { ...exportEingabe, exportMoatKi: null },
    geholtAm,
  }
}
