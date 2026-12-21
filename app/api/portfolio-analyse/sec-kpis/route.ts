import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { ladeSecCompanyKpis } from '@/lib/portfolio-analyse/sec-company-kpis-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

/**
 * GET /api/portfolio-analyse/sec-kpis?ticker=MA&isin=...&symbolYahoo=...&name=...&refresh=0|1
 * Liefert US-SEC Unternehmens-KPIs (Ebene A Segment-Profitabilität + Ebene B Operative KPIs),
 * jährlich & quartalsweise, mit hartem Depot-/Watchlist-Gate.
 */
export async function GET(req: Request) {
  return jsonMitOwner(req, async () => {
    const url = new URL(req.url)
    const ticker = url.searchParams.get('ticker')?.trim() || null
    const isin = url.searchParams.get('isin')?.trim() || null
    const symbolYahoo = url.searchParams.get('symbolYahoo')?.trim() || null
    const firmenname = url.searchParams.get('name')?.trim() || null
    const forceRefresh = url.searchParams.get('refresh') === '1'

    if (!ticker && !isin && !symbolYahoo) {
      return NextResponse.json(
        { ok: false, hinweis: 'ticker, symbolYahoo oder isin fehlt.' },
        { status: 400 },
      )
    }

    try {
      const paket = await ladeSecCompanyKpis({
        ticker,
        isin,
        symbolYahoo,
        firmenname,
        forceRefresh,
      })
      return NextResponse.json(paket)
    } catch (e) {
      console.error('[api/sec-kpis]', e)
      return NextResponse.json(
        {
          ok: false,
          status: 'fehler',
          hinweis: e instanceof Error ? e.message : 'SEC-KPIs konnten nicht geladen werden.',
        },
        { status: 500 },
      )
    }
  })
}
