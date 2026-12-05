/**
 * Garantiert 100 % frisch abgerufene Unternehmensdaten pro Videolauf (kein alter Cache).
 */
import 'server-only'

import { ladeDepotRadarAktien } from '@/lib/portfolio-analyse/depot-gewichte-server'
import { ladeFundamentaldaten } from '@/lib/portfolio-analyse/fundamentaldaten-server'
import type { FundamentaldatenPaket } from '@/lib/portfolio-analyse/fundamentaldaten-types'
import { loesePortfolioIsin } from '@/lib/portfolio-analyse/isin-kenntnisse'
import { leseLongformExport, type LongformExportEingabe } from '@/lib/youtube/longform/longform-projekt-server'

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
