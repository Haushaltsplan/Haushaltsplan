import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import {
  SEC_COMPANY_KPIS_CACHE_VERSION,
  ladeSecCompanyKpisAusCache,
} from '@/lib/portfolio-analyse/sec-company-kpis-cloud-server'
import { ladeSecCompanyKpis } from '@/lib/portfolio-analyse/sec-company-kpis-server'
import { ladeAlleDepotWatchlistUsKandidaten } from '@/lib/portfolio-analyse/sec-company-kpis-universum-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

/**
 * GET: Liste aller Depot- & Watchlist-US-Aktien inkl. Cache-Status.
 */
export async function GET(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const kandidaten = await ladeAlleDepotWatchlistUsKandidaten()
      const statusListe = await Promise.all(
        kandidaten.map(async (k) => {
          const cached = await ladeSecCompanyKpisAusCache(k.ticker)
          const hatCache = Boolean(
            cached?.ok && cached.cacheVersion === SEC_COMPANY_KPIS_CACHE_VERSION,
          )
          return {
            ...k,
            hatCache,
            geladenAm: hatCache ? cached?.geladenAm ?? null : null,
            kpiAnzahl: hatCache ? cached?.kpis.length ?? 0 : 0,
          }
        }),
      )
      return NextResponse.json({
        ok: true,
        anzahl: statusListe.length,
        kandidaten: statusListe,
      })
    } catch (e) {
      console.error('[api/sec-kpis/batch GET]', e)
      return NextResponse.json(
        { ok: false, kandidaten: [], message: e instanceof Error ? e.message : 'Fehler' },
        { status: 500 },
      )
    }
  })
}

/**
 * POST: Extrahiert KPIs für einen (oder bis zu 3) Depot-/Watchlist-US-Titel.
 * Body: `{ ticker?, isin?, symbolYahoo?, name?, refresh?: boolean }`
 */
export async function POST(req: Request) {
  return jsonMitOwner(req, async () => {
    let body: {
      ticker?: string
      isin?: string
      symbolYahoo?: string
      name?: string
      refresh?: boolean
    }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return NextResponse.json({ ok: false, message: 'Ungültiges JSON.' }, { status: 400 })
    }
    if (!body.ticker && !body.isin && !body.symbolYahoo) {
      return NextResponse.json({ ok: false, message: 'ticker oder isin fehlt.' }, { status: 400 })
    }
    try {
      const paket = await ladeSecCompanyKpis({
        ticker: body.ticker ?? null,
        isin: body.isin ?? null,
        symbolYahoo: body.symbolYahoo ?? null,
        firmenname: body.name ?? null,
        forceRefresh: Boolean(body.refresh),
      })
      return NextResponse.json({
        ok: paket.ok,
        ticker: paket.ticker,
        status: paket.status,
        ausCache: paket.ausCache,
        kpiAnzahl: paket.kpis.length,
        segmenteJahr: paket.segmenteJahr.length,
        segmenteQuartal: paket.segmenteQuartal.length,
        hinweis: paket.hinweis,
      })
    } catch (e) {
      console.error('[api/sec-kpis/batch POST]', e)
      return NextResponse.json(
        { ok: false, message: e instanceof Error ? e.message : 'Batch-Fehler' },
        { status: 500 },
      )
    }
  })
}
