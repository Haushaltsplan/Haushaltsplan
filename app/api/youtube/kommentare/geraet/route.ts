/** Gerät registrieren: Web-Push-Abo oder Android-Token. */
import { NextResponse } from 'next/server'
import { jsonMitOwner, requireOwnerUserId } from '@/lib/request-owner'
import { geraetAusToken, quittiereHinweise, speichereGeraet } from '@/lib/youtube/kommentare/hinweis-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: { token?: unknown; art?: unknown; push?: unknown; ack?: unknown }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }
    const token = typeof body.token === 'string' ? body.token.trim() : ''
    const art = body.art === 'android' ? 'android' : body.art === 'web' ? 'web' : ''
    if (!token || !art) return { ok: false as const, fehler: 'Token oder Art fehlt.' }
    try {
      await speichereGeraet({ token, art, push: art === 'web' ? body.push ?? null : null })
      if (Array.isArray(body.ack)) {
        const geraet = await geraetAusToken(token)
        if (geraet && geraet.ownerUserId === requireOwnerUserId()) {
          const ids = body.ack.filter((id): id is string => typeof id === 'string')
          await quittiereHinweise(geraet.id, ids)
        }
      }
      return { ok: true as const }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Gerät speichern fehlgeschlagen.' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
