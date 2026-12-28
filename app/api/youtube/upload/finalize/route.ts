import { NextResponse } from 'next/server'
import { createSupabaseFuerRequest, ownerUserIdAusRequest } from '@/lib/supabase-user'
import { youtubeApiKonfiguriert } from '@/lib/youtube/youtube-oauth-server'
import type { ThumbnailFormat } from '@/lib/youtube/thumbnail/thumbnail-generator-server'
import type { VidiqThumbnailVariantKey } from '@/lib/youtube/vidiq/vidiq-types'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-publish-types'
import { verifiziereUndFinalisiereYoutubeUpload } from '@/lib/youtube/youtube-upload-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const VALID_FORMATS = new Set<ThumbnailFormat>(['aktienanalyse', 'aktienduell', 'quarterly_earnings', 'top5'])
const VALID_VARIANTS = new Set<VidiqThumbnailVariantKey>(['A', 'B', 'C'])
const VALID_PRIVACY = new Set<YoutubePrivacy>(['private', 'unlisted', 'public'])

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

  const videoId = String(body.videoId ?? '').trim()
  if (!videoId) {
    return NextResponse.json({ error: 'videoId fehlt.' }, { status: 400 })
  }

  const thumbnailBase64 = typeof body.thumbnailBase64 === 'string' && body.thumbnailBase64.trim()
    ? body.thumbnailBase64.trim()
    : null
  const thumbnailContentType: 'image/png' | 'image/jpeg' =
    body.thumbnailContentType === 'image/jpeg' ? 'image/jpeg' : 'image/png'

  let brandThumbnail: Parameters<typeof verifiziereUndFinalisiereYoutubeUpload>[0]['brandThumbnail'] = null
  if (body.brandThumbnail && typeof body.brandThumbnail === 'object') {
    const bt = body.brandThumbnail as Record<string, unknown>
    const fmt = String(bt.format ?? '') as ThumbnailFormat
    const variant = String(bt.variant ?? 'A').toUpperCase() as VidiqThumbnailVariantKey
    const ticker = String(bt.ticker ?? '').trim()
    if (VALID_FORMATS.has(fmt) && VALID_VARIANTS.has(variant) && ticker) {
      brandThumbnail = {
        format: fmt,
        variant,
        ticker,
        tickerB: typeof bt.tickerB === 'string' && bt.tickerB.trim() ? bt.tickerB.trim() : null,
        companyName: typeof bt.companyName === 'string' ? bt.companyName.trim() : undefined,
        title: typeof bt.title === 'string' ? bt.title.trim() : undefined,
      }
    }
  }

  const playlistIds = Array.isArray(body.playlistIds)
    ? body.playlistIds.map((p) => String(p).trim()).filter(Boolean).slice(0, 25)
    : []

  let captions: Parameters<typeof verifiziereUndFinalisiereYoutubeUpload>[0]['captions'] = null
  if (body.captions && typeof body.captions === 'object') {
    const c = body.captions as Record<string, unknown>
    const srtContent = typeof c.srtContent === 'string' ? c.srtContent : ''
    if (srtContent.trim()) {
      captions = {
        srtContent,
        language: typeof c.language === 'string' && c.language.trim() ? c.language.trim() : 'en',
        name: typeof c.name === 'string' && c.name.trim() ? c.name.trim().slice(0, 100) : 'Subtitles',
      }
    }
  }

  const expectedPrivacy =
    typeof body.expectedPrivacy === 'string' && VALID_PRIVACY.has(body.expectedPrivacy as YoutubePrivacy)
      ? (body.expectedPrivacy as YoutubePrivacy)
      : undefined

  try {
    const result = await verifiziereUndFinalisiereYoutubeUpload({
      ownerUserId: owner,
      videoId,
      thumbnailBase64,
      thumbnailContentType,
      brandThumbnail,
      playlistIds,
      captions,
      commentText: typeof body.commentText === 'string' ? body.commentText : null,
      autoPostComment: body.autoPostComment === true,
      expectedPrivacy,
      publishAt: typeof body.publishAt === 'string' && body.publishAt.trim() ? body.publishAt.trim() : null,
      containsSyntheticMedia:
        typeof body.containsSyntheticMedia === 'boolean' ? body.containsSyntheticMedia : undefined,
    })
    return NextResponse.json(result)
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Finalisierung fehlgeschlagen' },
      { status: 400 },
    )
  }
}
