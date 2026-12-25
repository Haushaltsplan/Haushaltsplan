import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import {
  aktualisiereVideoMetadaten,
  ladeVideoDetailMitHistorie,
} from '@/lib/youtube/analytics/analytics-store-server'
import type {
  YoutubeAnalyticsVideoPatch,
  YoutubeVideoType,
} from '@/lib/youtube/analytics/analytics-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ videoId: string }> }

const ALLOWED_TYPES: YoutubeVideoType[] = ['deep_dive', 'duel', 'earnings', 'short', 'other', 'unknown']

export async function GET(req: Request, ctx: Ctx) {
  return jsonMitOwner(req, async (ownerUserId) => {
    const { videoId } = await ctx.params
    const cleanId = videoId?.trim()
    if (!cleanId) {
      return NextResponse.json({ ok: false, error: 'Video-ID fehlt.' }, { status: 400 })
    }
    const detail = await ladeVideoDetailMitHistorie(ownerUserId, cleanId)
    if (!detail) {
      return NextResponse.json({ ok: false, error: 'Video nicht gefunden.' }, { status: 404 })
    }
    return NextResponse.json({ ok: true, ...detail })
  })
}

export async function PATCH(req: Request, ctx: Ctx) {
  return jsonMitOwner(req, async (ownerUserId) => {
    const { videoId } = await ctx.params
    const cleanId = videoId?.trim()
    if (!cleanId) {
      return NextResponse.json({ ok: false, error: 'Video-ID fehlt.' }, { status: 400 })
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const patch: YoutubeAnalyticsVideoPatch = {}

    if (typeof body.videoType === 'string' && ALLOWED_TYPES.includes(body.videoType as YoutubeVideoType)) {
      patch.videoType = body.videoType as YoutubeVideoType
    }
    if (body.templateVersion === null || typeof body.templateVersion === 'string') {
      patch.templateVersion = body.templateVersion
    }
    if (body.promptVersion === null || typeof body.promptVersion === 'string') {
      patch.promptVersion = body.promptVersion
    }
    if (body.hasMidrollCta === null || typeof body.hasMidrollCta === 'boolean') {
      patch.hasMidrollCta = body.hasMidrollCta
    }
    if (body.customNotes === null || typeof body.customNotes === 'string') {
      patch.customNotes = body.customNotes
    }
    if (body.impressions === null) {
      patch.impressions = null
    } else if (typeof body.impressions === 'number' && Number.isFinite(body.impressions)) {
      patch.impressions = Math.max(0, Math.round(body.impressions))
    }
    if (body.impressionsCtr === null) {
      patch.impressionsCtr = null
    } else if (typeof body.impressionsCtr === 'number' && Number.isFinite(body.impressionsCtr)) {
      patch.impressionsCtr = Math.min(100, Math.max(0, Math.round(body.impressionsCtr * 1000) / 1000))
    }

    try {
      const updated = await aktualisiereVideoMetadaten(ownerUserId, cleanId, patch)
      return NextResponse.json({ ok: true, ...updated })
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Speichern fehlgeschlagen.'
      return NextResponse.json({ ok: false, error: msg }, { status: 500 })
    }
  })
}
