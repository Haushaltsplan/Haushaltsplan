import { NextResponse } from 'next/server'
import { createSupabaseFuerRequest, ownerUserIdAusRequest } from '@/lib/supabase-user'
import { youtubeApiKonfiguriert } from '@/lib/youtube/youtube-oauth-server'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-publish-types'
import { erstelleYoutubePlaylist, listeYoutubePlaylists } from '@/lib/youtube/youtube-upload-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const VALID_PRIVACY = new Set<YoutubePrivacy>(['private', 'unlisted', 'public'])

export async function GET(req: Request) {
  if (!youtubeApiKonfiguriert()) {
    return NextResponse.json({ error: 'YouTube OAuth nicht konfiguriert.' }, { status: 501 })
  }
  const sb = createSupabaseFuerRequest(req)
  const owner = ownerUserIdAusRequest(req)
  if (!sb || !owner) return NextResponse.json({ error: 'Anmeldung erforderlich.' }, { status: 401 })

  try {
    const playlists = await listeYoutubePlaylists(owner)
    return NextResponse.json({ ok: true, playlists })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Playlists konnten nicht geladen werden.' },
      { status: 400 },
    )
  }
}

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
  if (!title) return NextResponse.json({ error: 'Playlist-Titel fehlt.' }, { status: 400 })
  const privacyStatus: YoutubePrivacy =
    typeof body.privacyStatus === 'string' && VALID_PRIVACY.has(body.privacyStatus as YoutubePrivacy)
      ? (body.privacyStatus as YoutubePrivacy)
      : 'public'

  try {
    const playlist = await erstelleYoutubePlaylist(owner, {
      title,
      description: typeof body.description === 'string' ? body.description : '',
      privacyStatus,
    })
    return NextResponse.json({ ok: true, playlist })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Playlist konnte nicht erstellt werden.' },
      { status: 400 },
    )
  }
}
