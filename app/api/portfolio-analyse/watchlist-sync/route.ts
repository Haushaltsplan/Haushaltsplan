/**
 * Watchlist-Cloud-Sync für den Nachkauf-Radar.
 *
 * GET  → aktuelle Cloud-Watchlist (für Merge beim Laden der Watchlist-Seite)
 * POST → Vollabgleich: Browser-Watchlist ersetzt den Cloud-Stand
 *
 * Auth läuft über die Proxy-Middleware (Supabase Bearer-Token, automatisch
 * angehängt durch installApiAuth im Client).
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import {
  ladeNachkaufWatchlistAusCloud,
  syncNachkaufWatchlistZurCloud,
} from '@/lib/portfolio-analyse/nachkauf-radar/nachkauf-watchlist-cloud-server'
import { ladeSecCompanyKpis } from '@/lib/portfolio-analyse/sec-company-kpis-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  return jsonMitOwner(req, async () => {
    const eintraege = await ladeNachkaufWatchlistAusCloud()
    return NextResponse.json({ ok: true, eintraege })
  })
}

export async function POST(req: Request) {
  return jsonMitOwner(req, async () => {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ ok: false, fehler: 'Kein gültiges JSON.' }, { status: 400 })
  }

  const roh = (body as { eintraege?: unknown })?.eintraege
  if (!Array.isArray(roh)) {
    return NextResponse.json({ ok: false, fehler: 'eintraege[] fehlt.' }, { status: 400 })
  }

  const eintraege = roh
    .map((e) => {
      const r = (e ?? {}) as Record<string, unknown>
      return {
        isin: String(r.isin ?? '').trim().toUpperCase() || null,
        name: String(r.name ?? '').trim(),
        symbolYahoo: r.symbolYahoo != null ? String(r.symbolYahoo).trim() || null : null,
        symbolCandidates: Array.isArray(r.symbolCandidates)
          ? r.symbolCandidates.filter((s): s is string => typeof s === 'string')
          : [],
        hinzugefuegtAm:
          typeof r.hinzugefuegtAm === 'string' && r.hinzugefuegtAm
            ? r.hinzugefuegtAm
            : new Date().toISOString(),
      }
    })
    .filter((e) => e.name && (e.isin || e.symbolYahoo))

  const vorher = await ladeNachkaufWatchlistAusCloud().catch(() => [])
  const vorherIsins = new Set(vorher.map((v) => v.isin.trim().toUpperCase()))

  const result = await syncNachkaufWatchlistZurCloud(eintraege)
  if (!result.ok) {
    return NextResponse.json({ ok: false, fehler: result.fehler }, { status: 502 })
  }

  // Neu hinzugefügte US-Watchlist-Titel im Hintergrund für SEC-KPIs anstoßen (max. 2, non-blocking)
  const neu = eintraege
    .filter((e) => {
      const k = (e.isin ?? '').trim().toUpperCase()
      if (k && vorherIsins.has(k)) return false
      if (
        e.symbolYahoo &&
        /\.(DE|PA|AS|MI|MC|SW|L|TO|AX|HK|T|KS|ST|HE|CO|OL|VI|BR|LS|SG)$/i.test(e.symbolYahoo)
      ) {
        return false
      }
      return Boolean(k || e.symbolYahoo)
    })
    .slice(0, 2)

  if (neu.length > 0) {
    void Promise.allSettled(
      neu.map((e) =>
        ladeSecCompanyKpis({
          isin: e.isin,
          symbolYahoo: e.symbolYahoo,
          ticker: e.symbolYahoo,
          firmenname: e.name,
        }),
      ),
    )
  }

  return NextResponse.json({ ok: true, anzahl: eintraege.length, kpiPreloadGestartet: neu.length })
  })
}
