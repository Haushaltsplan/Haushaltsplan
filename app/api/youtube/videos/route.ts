import { NextResponse } from 'next/server'
import { createSupabaseFuerRequest, ownerUserIdAusRequest } from '@/lib/supabase-user'
import { youtubeApiKonfiguriert } from '@/lib/youtube/youtube-oauth-server'
import { listeEigeneYoutubeVideos } from '@/lib/youtube/youtube-upload-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

export async function GET(req: Request) {
  if (!youtubeApiKonfiguriert()) {
    return NextResponse.json({ error: 'YouTube OAuth nicht konfiguriert.' }, { status: 501 })
  }
  const sb = createSupabaseFuerRequest(req)
  const owner = ownerUserIdAusRequest(req)
  if (!sb || !owner) return NextResponse.json({ error: 'Anmeldung erforderlich.' }, { status: 401 })

  const limitParam = Number(new URL(req.url).searchParams.get('limit') ?? 25)
  const limit = Number.isFinite(limitParam) ? Math.max(1, Math.min(50, Math.round(limitParam))) : 25

  try {
    const data = await listeEigeneYoutubeVideos(owner, limit)
    return NextResponse.json({ ok: true, ...data })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Eigene Videos konnten nicht geladen werden.' },
      { status: 400 },
    )
  }
}
