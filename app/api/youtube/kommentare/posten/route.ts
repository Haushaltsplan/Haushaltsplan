/**
 * POST /api/youtube/kommentare/posten
 * Sendet einen vom Nutzer geprüften/gewählten Kommentar über die offizielle YouTube Data API v3
 * (`commentThreads.insert`) und setzt den Status automatisch auf `kommentiert`.
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner, requireOwnerUserId } from '@/lib/request-owner'
import { KOMMENTAR_ENTWURF_KEYS } from '@/lib/youtube/kommentare/entwurf'
import { posteYoutubeKommentar } from '@/lib/youtube/kommentare/post-server'
import type { KommentarEntwurfKey } from '@/lib/youtube/kommentare/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: { videoId?: unknown; variantKey?: unknown; text?: unknown }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }

    const videoId = typeof body.videoId === 'string' ? body.videoId.trim() : ''
    const variantKey =
      typeof body.variantKey === 'string' && (KOMMENTAR_ENTWURF_KEYS as readonly string[]).includes(body.variantKey)
        ? (body.variantKey as KommentarEntwurfKey)
        : null
    const text = typeof body.text === 'string' ? body.text : ''

    if (!videoId || !variantKey || !text.trim()) {
      return { ok: false as const, fehler: 'Video-ID, Variante oder Kommentartext fehlt.' }
    }

    try {
      const result = await posteYoutubeKommentar({
        ownerUserId: requireOwnerUserId(),
        videoId,
        variantKey,
        text,
      })
      return { ok: true as const, ...result }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Kommentar-Versand fehlgeschlagen.' }
    }
  })

  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
