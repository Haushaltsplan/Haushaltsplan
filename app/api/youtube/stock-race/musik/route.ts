/**
 * POST — Stock-Race-Musik über ElevenLabs.
 * Liegt der Track schon in public/youtube-music/stock-race, wird er nicht neu erzeugt.
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { erzeugeStockRaceMusik } from '@/lib/youtube/elevenlabs-musik-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    try {
      const musik = await erzeugeStockRaceMusik()
      const geschrieben = !process.env.VERCEL
      return {
        ok: true as const,
        src: geschrieben ? `/${musik.relativ}` : null,
        audioBase64: geschrieben ? null : musik.audioBase64,
        cached: musik.cached,
      }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Musik fehlgeschlagen' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
