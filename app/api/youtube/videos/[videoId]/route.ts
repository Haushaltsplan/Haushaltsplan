import { NextResponse } from 'next/server'
import { createSupabaseFuerRequest, ownerUserIdAusRequest } from '@/lib/supabase-user'
import { youtubeApiKonfiguriert } from '@/lib/youtube/youtube-oauth-server'
import type { YoutubeLicense, YoutubePrivacy } from '@/lib/youtube/youtube-publish-types'
import {
  aktualisiereYoutubeVideoVollstaendig,
  holeYoutubeVideoStatus,
  ladeYoutubeUntertitelHoch,
  loescheYoutubeVideo,
  posteYoutubeKommentar,
  setzeYoutubeThumbnail,
} from '@/lib/youtube/youtube-upload-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const VALID_PRIVACY = new Set<YoutubePrivacy>(['private', 'unlisted', 'public'])
const VALID_LICENSES = new Set<YoutubeLicense>(['youtube', 'creativeCommon'])

export async function GET(req: Request, context: { params: Promise<{ videoId: string }> }) {
  if (!youtubeApiKonfiguriert()) {
    return NextResponse.json({ error: 'YouTube OAuth nicht konfiguriert.' }, { status: 501 })
  }
  const sb = createSupabaseFuerRequest(req)
  const owner = ownerUserIdAusRequest(req)
  if (!sb || !owner) return NextResponse.json({ error: 'Anmeldung erforderlich.' }, { status: 401 })

  const { videoId } = await context.params
  if (!videoId?.trim()) return NextResponse.json({ error: 'videoId fehlt.' }, { status: 400 })

  try {
    const status = await holeYoutubeVideoStatus(owner, videoId.trim())
    return NextResponse.json({ ok: true, videoId: videoId.trim(), ...status })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Status-Abruf fehlgeschlagen.' },
      { status: 400 },
    )
  }
}

export async function PATCH(req: Request, context: { params: Promise<{ videoId: string }> }) {
  if (!youtubeApiKonfiguriert()) {
    return NextResponse.json({ error: 'YouTube OAuth nicht konfiguriert.' }, { status: 501 })
  }
  const sb = createSupabaseFuerRequest(req)
  const owner = ownerUserIdAusRequest(req)
  if (!sb || !owner) return NextResponse.json({ error: 'Anmeldung erforderlich.' }, { status: 401 })

  const { videoId } = await context.params
  const cleanId = videoId?.trim()
  if (!cleanId) return NextResponse.json({ error: 'videoId fehlt.' }, { status: 400 })

  let body: Record<string, unknown>
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Kein gültiges JSON.' }, { status: 400 })
  }

  try {
    const warnings: string[] = []

    const updateRes = await aktualisiereYoutubeVideoVollstaendig(owner, {
      videoId: cleanId,
      ...(typeof body.title === 'string' ? { title: body.title } : {}),
      ...(typeof body.description === 'string' ? { description: body.description } : {}),
      ...(Array.isArray(body.tags)
        ? { tags: body.tags.map((t) => String(t).replace(/^#/, '').trim()).filter(Boolean) }
        : {}),
      ...(typeof body.categoryId === 'string' ? { categoryId: body.categoryId } : {}),
      ...(typeof body.defaultLanguage === 'string' ? { defaultLanguage: body.defaultLanguage } : {}),
      ...(typeof body.defaultAudioLanguage === 'string' ? { defaultAudioLanguage: body.defaultAudioLanguage } : {}),
      ...(typeof body.privacy === 'string' && VALID_PRIVACY.has(body.privacy as YoutubePrivacy)
        ? { privacy: body.privacy as YoutubePrivacy }
        : {}),
      ...(body.publishAt !== undefined
        ? { publishAt: typeof body.publishAt === 'string' && body.publishAt.trim() ? body.publishAt.trim() : null }
        : {}),
      ...(typeof body.selfDeclaredMadeForKids === 'boolean'
        ? { selfDeclaredMadeForKids: body.selfDeclaredMadeForKids }
        : {}),
      ...(typeof body.containsSyntheticMedia === 'boolean'
        ? { containsSyntheticMedia: body.containsSyntheticMedia }
        : {}),
      ...(typeof body.hasPaidProductPlacement === 'boolean'
        ? { hasPaidProductPlacement: body.hasPaidProductPlacement }
        : {}),
      ...(typeof body.license === 'string' && VALID_LICENSES.has(body.license as YoutubeLicense)
        ? { license: body.license as YoutubeLicense }
        : {}),
      ...(typeof body.embeddable === 'boolean' ? { embeddable: body.embeddable } : {}),
      ...(typeof body.publicStatsViewable === 'boolean' ? { publicStatsViewable: body.publicStatsViewable } : {}),
      ...(body.recordingDate !== undefined
        ? { recordingDate: typeof body.recordingDate === 'string' && body.recordingDate.trim() ? body.recordingDate.trim() : null }
        : {}),
      ...(Array.isArray(body.playlistIds)
        ? { playlistIds: body.playlistIds.map((p) => String(p).trim()).filter(Boolean) }
        : {}),
    })
    warnings.push(...updateRes.warnings)

    // Optionales Thumbnail-Update
    if (typeof body.thumbnailBase64 === 'string' && body.thumbnailBase64.trim()) {
      const cleaned = body.thumbnailBase64.trim().replace(/^data:image\/(png|jpe?g);base64,/i, '')
      const bytes = Buffer.from(cleaned, 'base64')
      await setzeYoutubeThumbnail({
        ownerUserId: owner,
        videoId: cleanId,
        pngBytes: bytes,
        contentType: body.thumbnailContentType === 'image/jpeg' ? 'image/jpeg' : 'image/png',
      })
    }

    // Optionaler Untertitel-Upload
    if (body.captions && typeof body.captions === 'object') {
      const c = body.captions as Record<string, unknown>
      if (typeof c.srtContent === 'string' && c.srtContent.trim()) {
        try {
          await ladeYoutubeUntertitelHoch(owner, {
            videoId: cleanId,
            language: typeof c.language === 'string' && c.language.trim() ? c.language.trim() : 'en',
            name: typeof c.name === 'string' && c.name.trim() ? c.name.trim() : 'Subtitles',
            srtContent: c.srtContent,
          })
        } catch (e) {
          warnings.push(`Untertitel: ${e instanceof Error ? e.message : 'fehlgeschlagen'}`)
        }
      }
    }

    // Optionaler Top-Level-Kommentar
    let commentId: string | null = null
    if (typeof body.postCommentText === 'string' && body.postCommentText.trim()) {
      const cRes = await posteYoutubeKommentar({
        ownerUserId: owner,
        videoId: cleanId,
        text: body.postCommentText.trim(),
      })
      commentId = cRes.commentId
    }

    return NextResponse.json({ ok: true, warnings, commentId })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Video-Update fehlgeschlagen.' },
      { status: 400 },
    )
  }
}

export async function DELETE(req: Request, context: { params: Promise<{ videoId: string }> }) {
  if (!youtubeApiKonfiguriert()) {
    return NextResponse.json({ error: 'YouTube OAuth nicht konfiguriert.' }, { status: 501 })
  }
  const sb = createSupabaseFuerRequest(req)
  const owner = ownerUserIdAusRequest(req)
  if (!sb || !owner) return NextResponse.json({ error: 'Anmeldung erforderlich.' }, { status: 401 })

  const { videoId } = await context.params
  const cleanId = videoId?.trim()
  if (!cleanId) return NextResponse.json({ error: 'videoId fehlt.' }, { status: 400 })

  try {
    await loescheYoutubeVideo(owner, cleanId)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Video konnte nicht gelöscht werden.' },
      { status: 400 },
    )
  }
}
