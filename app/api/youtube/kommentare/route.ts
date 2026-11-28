/**
 * YouTube-Kommentar-Co-Pilot.
 * GET = Liste, POST { aktion: 'pruefen' } = Feed jetzt prüfen, PATCH { videoId, status } = Offen/Kommentiert/Ignoriert.
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { ladeKommentarAnsicht, setzeKommentarStatus } from '@/lib/youtube/kommentare/db-server'
import { pruefeYoutubeKommentare } from '@/lib/youtube/kommentare/sync-server'
import type { KommentarStatusSichtbar } from '@/lib/youtube/kommentare/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const STATUS: KommentarStatusSichtbar[] = ['offen', 'kommentiert', 'ignoriert']

export async function GET(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    try {
      return { ok: true as const, ...(await ladeKommentarAnsicht()) }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Laden fehlgeschlagen.' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: { aktion?: unknown }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }
    if (body.aktion !== 'pruefen') return { ok: false as const, fehler: 'Unbekannte Aktion.' }
    try {
      return await pruefeYoutubeKommentare()
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Prüfung fehlgeschlagen.' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}

export async function PATCH(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: { videoId?: unknown; status?: unknown }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }
    const videoId = typeof body.videoId === 'string' ? body.videoId.trim() : ''
    const status = body.status
    if (!videoId || !istStatus(status)) return { ok: false as const, fehler: 'Video oder Status fehlt.' }
    try {
      await setzeKommentarStatus(videoId, status)
      return { ok: true as const }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Status fehlgeschlagen.' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}

function istStatus(wert: unknown): wert is KommentarStatusSichtbar {
  return typeof wert === 'string' && (STATUS as string[]).includes(wert)
}
