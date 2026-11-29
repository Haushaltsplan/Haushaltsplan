/**
 * Android-Hintergrund ohne Sitzung: Bearer ist das Gerätetoken.
 * GET = neue Entwürfe, POST { aktion: 'pruefen' | 'ack', videoIds? }.
 */
import { NextResponse } from 'next/server'
import { runWithOwnerUserId } from '@/lib/request-owner'
import {
  geraetAusToken,
  letzterLaufIso,
  quittiereHinweise,
  ungemeldeteHinweise,
} from '@/lib/youtube/kommentare/hinweis-server'
import { pruefeYoutubeKommentare } from '@/lib/youtube/kommentare/sync-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

function tokenAus(req: Request): string {
  const auth = req.headers.get('authorization') || ''
  return /^Bearer\s+(.+)$/i.exec(auth)?.[1]?.trim() || ''
}

export async function GET(req: Request) {
  return antwort(req, async (geraetId) => ({
    ok: true,
    letzterLauf: await letzterLaufIso(),
    neu: await ungemeldeteHinweise(geraetId),
  }))
}

export async function POST(req: Request) {
  let body: { aktion?: unknown; videoIds?: unknown }
  try {
    body = (await req.json()) as typeof body
  } catch {
    return NextResponse.json({ ok: false, fehler: 'Kein gültiges JSON.' }, { status: 400 })
  }
  return antwort(req, async (geraetId) => {
    if (body.aktion === 'pruefen') {
      await pruefeYoutubeKommentare()
      return { ok: true, letzterLauf: await letzterLaufIso(), neu: await ungemeldeteHinweise(geraetId) }
    }
    if (body.aktion === 'ack') {
      const ids = Array.isArray(body.videoIds) ? body.videoIds.filter((id): id is string => typeof id === 'string') : []
      await quittiereHinweise(geraetId, ids)
      return { ok: true }
    }
    return { ok: false, fehler: 'Unbekannte Aktion.' }
  })
}

async function antwort(req: Request, fn: (geraetId: string) => Promise<Record<string, unknown>>) {
  try {
    const geraet = await geraetAusToken(tokenAus(req))
    if (!geraet) return NextResponse.json({ ok: false, fehler: 'Unauthorized' }, { status: 401 })
    const payload = await runWithOwnerUserId(geraet.ownerUserId, () => fn(geraet.id))
    const ok = payload.ok !== false
    return NextResponse.json(payload, { status: ok ? 200 : 400 })
  } catch (e) {
    return NextResponse.json(
      { ok: false, fehler: e instanceof Error ? e.message : 'Hinweis fehlgeschlagen' },
      { status: 500 },
    )
  }
}
