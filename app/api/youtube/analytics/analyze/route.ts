import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { fuehreYoutubeAnalyticsAnalyseAus } from '@/lib/youtube/analytics/analytics-agent-server'
import type { YoutubeVideoTypeFilter } from '@/lib/youtube/analytics/analytics-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const ALLOWED_FILTERS: YoutubeVideoTypeFilter[] = ['all', 'deep_dive', 'duel', 'earnings', 'short', 'other', 'unknown']

export async function POST(req: Request) {
  return jsonMitOwner(req, async (ownerUserId) => {
    try {
      const body = (await req.json().catch(() => ({}))) as {
        minAgeHours?: number
        minViews?: number
        videoType?: string
      }
      const rawType = typeof body.videoType === 'string' ? body.videoType : 'all'
      const videoTypeFilter: YoutubeVideoTypeFilter = ALLOWED_FILTERS.includes(rawType as YoutubeVideoTypeFilter)
        ? (rawType as YoutubeVideoTypeFilter)
        : 'all'

      const report = await fuehreYoutubeAnalyticsAnalyseAus({
        ownerUserId,
        videoTypeFilter,
        configOverrides: {
          ...(typeof body.minAgeHours === 'number' ? { minAgeHours: body.minAgeHours } : {}),
          ...(typeof body.minViews === 'number' ? { minViews: body.minViews } : {}),
        },
        schreibeLokaleDatei: true,
      })
      return NextResponse.json({ ok: true, report })
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'KI-Analyse fehlgeschlagen.'
      return NextResponse.json({ ok: false, error: msg }, { status: 500 })
    }
  })
}
