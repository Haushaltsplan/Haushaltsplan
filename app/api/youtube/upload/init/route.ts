import { NextResponse } from 'next/server'
import { createSupabaseFuerRequest, ownerUserIdAusRequest } from '@/lib/supabase-user'
import { youtubeApiKonfiguriert } from '@/lib/youtube/youtube-oauth-server'
import { normalisierePublishSettings } from '@/lib/youtube/youtube-publish-types'
import { sanitiereYoutubeTags } from '@/lib/youtube/youtube-tags'
import { starteYoutubeUpload } from '@/lib/youtube/youtube-upload-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

export async function POST(req: Request) {
  if (!youtubeApiKonfiguriert()) {
    return NextResponse.json({ error: 'YouTube OAuth nicht konfiguriert.' }, { status: 501 })
  }
  const sb = createSupabaseFuerRequest(req)
  const owner = ownerUserIdAusRequest(req)
  if (!sb || !owner) return NextResponse.json({ error: 'Anmeldung erforderlich.' }, { status: 401 })

  let body: Record<string, unknown>
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Kein gültiges JSON.' }, { status: 400 })
  }

  const title = String(body.title ?? '').trim()
  const description = String(body.description ?? '').trim()
  const dateigroesse = Number(body.dateigroesse)
  const tags = Array.isArray(body.tags)
    ? sanitiereYoutubeTags(body.tags.map((t) => String(t)))
    : []
  if (!title || title.length > 100) {
    return NextResponse.json({ error: 'Titel fehlt oder ist länger als 100 Zeichen.' }, { status: 400 })
  }

  const settings = normalisierePublishSettings(body)

  try {
    const result = await starteYoutubeUpload({
      ...settings,
      ownerUserId: owner,
      title,
      description,
      tags,
      dateigroesse,
      origin: new URL(req.url).origin,
    })
    return NextResponse.json({ ok: true, ...result })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Upload-Init fehlgeschlagen' }, { status: 400 })
  }
}
