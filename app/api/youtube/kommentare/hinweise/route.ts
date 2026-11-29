/** Stand für den offenen Laptop/die offene App: letzter Lauf und neue Entwürfe. */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { ladeHinweise, letzterLaufIso } from '@/lib/youtube/kommentare/hinweis-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    try {
      return { ok: true as const, letzterLauf: await letzterLaufIso(), hinweise: await ladeHinweise() }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Hinweise fehlgeschlagen.' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
