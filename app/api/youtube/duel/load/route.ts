/**
 * POST JSON { tickerA, tickerB, exportJsonA?, exportJsonB?, ownedA?, ownedB? }
 * Lädt für beide Ticker parallel die vollständigen Fundamentaldaten, 10Y-Kurse und
 * gescrapten 10-K/10-Q + Earnings-Call-Belege und liefert { ok: true, projectId, comparison }.
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { loadDuelComparisonData } from '@/lib/youtube/duel/duel-loader-server'
import type { DuelAnalysisDirectives } from '@/lib/youtube/duel/duel-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: {
      tickerA?: string
      tickerB?: string
      exportJsonA?: unknown
      exportJsonB?: unknown
      ownedA?: boolean | null
      ownedB?: boolean | null
      directives?: DuelAnalysisDirectives
      userNotes?: string
      excludeGrossMargin?: boolean
    }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }

    const tickerA = (body.tickerA ?? '').trim().toUpperCase()
    const tickerB = (body.tickerB ?? '').trim().toUpperCase()
    if (!tickerA || !tickerB) {
      return { ok: false as const, fehler: 'Bitte Ticker A und Ticker B angeben.' }
    }

    try {
      const comparison = await loadDuelComparisonData({
        tickerA,
        tickerB,
        exportJsonA: body.exportJsonA,
        exportJsonB: body.exportJsonB,
        ownedA: body.ownedA,
        ownedB: body.ownedB,
        directives: body.directives,
        userNotes: body.userNotes,
        excludeGrossMargin: body.excludeGrossMargin,
      })
      const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
      const projectId = `${comparison.companyA.ticker}-VS-${comparison.companyB.ticker}-${stamp}`
      return { ok: true as const, projectId, comparison }
    } catch (e) {
      return {
        ok: false as const,
        fehler: e instanceof Error ? e.message : 'Datenabruf für Stock Duel fehlgeschlagen.',
      }
    }
  })

  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
