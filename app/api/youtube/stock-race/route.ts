/** POST { tickerA, tickerB, zeitraum } — Kurse, Wendepunkt, 45–55-Wörter-Skript. */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { generiereStockRace } from '@/lib/youtube/stock-race/stock-race-script-server'
import type { StockRaceZeitraum } from '@/lib/youtube/stock-race/stock-race-kurse-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 90

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: Record<string, unknown>
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }
    const zeitraum: StockRaceZeitraum = body.zeitraum === 'common_ipo' ? 'common_ipo' : '10y'
    const tickerA = typeof body.tickerA === 'string' ? body.tickerA : ''
    const tickerB = typeof body.tickerB === 'string' ? body.tickerB : ''
    try {
      const r = await generiereStockRace({ tickerA, tickerB, zeitraum })
      return { ok: true as const, ...r }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Rennen fehlgeschlagen' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
