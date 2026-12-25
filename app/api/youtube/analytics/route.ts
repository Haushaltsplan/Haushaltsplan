import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { leseAnalyticsConfig } from '@/lib/youtube/analytics/analytics-config'
import { ladeAnalyticsDashboard } from '@/lib/youtube/analytics/analytics-store-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  return jsonMitOwner(req, async (ownerUserId) => {
    try {
      const sp = new URL(req.url).searchParams
      const minAgeParam = sp.get('minAgeHours')
      const minViewsParam = sp.get('minViews')
      const config = leseAnalyticsConfig({
        ...(minAgeParam != null && minAgeParam !== '' ? { minAgeHours: Number(minAgeParam) } : {}),
        ...(minViewsParam != null && minViewsParam !== '' ? { minViews: Number(minViewsParam) } : {}),
      })
      const data = await ladeAnalyticsDashboard(ownerUserId, config)
      return NextResponse.json(data)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Analytics-Dashboard konnte nicht geladen werden.'
      return NextResponse.json({ ok: false, error: msg }, { status: 500 })
    }
  })
}
