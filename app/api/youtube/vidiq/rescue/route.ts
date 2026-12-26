/**
 * 48h Post-Publish Rescue API.
 * GET  = Liste der letzten Videos inkl. Performance vs. Kanal-Median
 * POST = generate_rescue | apply_rescue | post_comment
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import {
  ermittleRescueKandidaten,
  generiereRescuePaketMitVidiq,
  wendeRescueAufYoutubeAn,
} from '@/lib/youtube/vidiq/vidiq-rescue-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const data = await ermittleRescueKandidaten()
      return NextResponse.json({ ok: true, ...data })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Rescue-Analyse fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}

export async function POST(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const action = String(body.action ?? 'generate_rescue')
      const videoId = String(body.videoId ?? '').trim()
      if (!videoId) {
        return NextResponse.json({ ok: false, error: 'videoId fehlt.' }, { status: 400 })
      }

      if (action === 'generate_rescue') {
        const pkg = await generiereRescuePaketMitVidiq(videoId)
        return NextResponse.json({ ok: true, package: pkg })
      }

      if (action === 'apply_rescue' || action === 'post_comment') {
        const res = await wendeRescueAufYoutubeAn({
          videoId,
          newTitle: action === 'apply_rescue' && body.newTitle ? String(body.newTitle) : null,
          thumbnailStoragePath:
            action === 'apply_rescue' && body.thumbnailStoragePath ? String(body.thumbnailStoragePath) : null,
          pinnedCommentText: body.pinnedCommentText ? String(body.pinnedCommentText) : null,
          postPinnedComment: Boolean(body.postPinnedComment) || action === 'post_comment',
        })
        return NextResponse.json(res)
      }

      return NextResponse.json({ ok: false, error: `Unbekannte Aktion: ${action}` }, { status: 400 })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Rescue-Aktion fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}
