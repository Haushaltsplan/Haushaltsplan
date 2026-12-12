/**
 * Weist allen 7 Stock-Duel-Kapiteln die geteilte ElevenLabs-Musikbibliothek zu ($0 Wiederverwendung)
 * oder erzeugt fehlende Bibliothek-Tracks auf Wunsch Schritt für Schritt nach.
 * POST { tickerA, tickerB, existing?, generateMissing? }
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { ladeOderErzeugeDuelMusik } from '@/lib/youtube/duel/duel-music-server'
import type { DuelVideoPlan } from '@/lib/youtube/duel/duel-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: {
      tickerA?: string
      tickerB?: string
      existing?: DuelVideoPlan['musicTracks']
      generateMissing?: boolean
    }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }

    const tickerA = typeof body.tickerA === 'string' ? body.tickerA.trim().toUpperCase() : ''
    const tickerB = typeof body.tickerB === 'string' ? body.tickerB.trim().toUpperCase() : ''
    if (!tickerA || !tickerB) {
      return { ok: false as const, fehler: 'tickerA und tickerB sind erforderlich.' }
    }

    try {
      const res = await ladeOderErzeugeDuelMusik({
        tickerA,
        tickerB,
        existing: body.existing,
        generateMissing: body.generateMissing === true,
      })
      return { ok: true as const, ...res }
    } catch (e) {
      return {
        ok: false as const,
        fehler: e instanceof Error ? e.message : 'Stock-Duel-Musik konnte nicht geladen werden.',
      }
    }
  })

  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
