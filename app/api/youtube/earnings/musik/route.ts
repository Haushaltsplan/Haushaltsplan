/**
 * Weist allen 5 Quarterly-Earnings-Kapiteln die geteilte ElevenLabs-Musikbibliothek zu ($0 Wiederverwendung)
 * oder erzeugt fehlende Bibliothek-Tracks auf Wunsch Schritt für Schritt nach.
 * POST { ticker, quarterLabel?, existing?, generateMissing? }
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { ladeOderErzeugeEarningsMusik } from '@/lib/youtube/earnings/earnings-music-server'
import type { EarningsVideoPlan } from '@/lib/youtube/earnings/earnings-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: {
      ticker?: string
      quarterLabel?: string
      existing?: EarningsVideoPlan['musicTracks']
      generateMissing?: boolean
    }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }

    const ticker = typeof body.ticker === 'string' ? body.ticker.trim().toUpperCase() : ''
    if (!ticker) {
      return { ok: false as const, fehler: 'ticker ist erforderlich.' }
    }

    try {
      const res = await ladeOderErzeugeEarningsMusik({
        ticker,
        quarterLabel: body.quarterLabel,
        existing: body.existing,
        generateMissing: body.generateMissing === true,
      })
      return { ok: true as const, ...res }
    } catch (e) {
      return {
        ok: false as const,
        fehler: e instanceof Error ? e.message : 'Earnings-Musik konnte nicht geladen werden.',
      }
    }
  })

  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
