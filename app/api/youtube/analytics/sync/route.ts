import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { synchronisiereYoutubeAnalytics } from '@/lib/youtube/analytics/analytics-sync-server'
import { YoutubeAnalyticsScopeError } from '@/lib/youtube/analytics/youtube-api-client-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: Request) {
  return jsonMitOwner(req, async (ownerUserId) => {
    try {
      const body = (await req.json().catch(() => ({}))) as {
        maxVideos?: number
        minAgeHours?: number
        minViews?: number
      }
      const result = await synchronisiereYoutubeAnalytics({
        ownerUserId,
        maxVideos: typeof body.maxVideos === 'number' ? body.maxVideos : 40,
        configOverrides: {
          ...(typeof body.minAgeHours === 'number' ? { minAgeHours: body.minAgeHours } : {}),
          ...(typeof body.minViews === 'number' ? { minViews: body.minViews } : {}),
        },
      })
      return NextResponse.json({ ok: true, ...result })
    } catch (e) {
      if (e instanceof YoutubeAnalyticsScopeError) {
        return NextResponse.json({ ok: false, code: 'SCOPE_ERROR', error: e.message }, { status: 403 })
      }
      const msg = e instanceof Error ? e.message : 'YouTube-Analytics-Sync fehlgeschlagen.'
      return NextResponse.json({ ok: false, error: msg }, { status: 500 })
    }
  })
}
