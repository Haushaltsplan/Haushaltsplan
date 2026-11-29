/** POST { text } — ElevenLabs-Stimme plus Wortzeiten für Stock Race. */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { erzeugeStockRaceStimme, stockRaceStimmeKonfiguriert } from '@/lib/youtube/stock-race/stock-race-voice-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET() {
  return NextResponse.json({ configured: stockRaceStimmeKonfiguriert() })
}

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    if (!stockRaceStimmeKonfiguriert()) {
      return { ok: false as const, fehler: 'ELEVENLABS_API_KEY und ELEVENLABS_VOICE_ID fehlen.' }
    }
    let body: Record<string, unknown>
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }
    const text = typeof body.text === 'string' ? body.text : ''
    try {
      const audio = await erzeugeStockRaceStimme(text)
      return { ok: true as const, ...audio }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Stimme fehlgeschlagen' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
