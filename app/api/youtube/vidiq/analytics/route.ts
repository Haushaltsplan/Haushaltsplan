/**
 * vidIQ Kanal-Analytics, Audit, A/B-Tests, Extended CTR/Autocomplete & Experiment-Brücke API.
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import type { ExperimentVideoScope } from '@/lib/youtube/analytics/analytics-types'
import {
  erstelleVidiqPackagingExperiment,
  holeVidiqAbTestsMitInsights,
  holeVidiqChannelInsights,
  holeVidiqExtendedAnalytics,
} from '@/lib/youtube/vidiq/vidiq-analytics-bridge-server'
import { holeBesteUploadZeitenMitVidiq } from '@/lib/youtube/vidiq/vidiq-slot-pitcher-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

const ALLOWED_SCOPES: ExperimentVideoScope[] = ['all', 'deep_dive', 'duel', 'earnings', 'short', 'other']

export async function GET(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const [data, bestTimes] = await Promise.all([
        holeVidiqChannelInsights({ forceRefresh: false, includeAudit: false }),
        holeBesteUploadZeitenMitVidiq(60).catch(() => null),
      ])
      return NextResponse.json({ ok: true, ...data, bestTimes })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Kanal-Insights laden fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}

export async function POST(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const action = String(body.action ?? 'sync_channel_insights')

      if (action === 'create_experiment') {
        const title = String(body.title ?? 'vidIQ Packaging & CTR Test').trim()
        const scopeRaw = String(body.videoType ?? 'all') as ExperimentVideoScope
        const videoType = ALLOWED_SCOPES.includes(scopeRaw) ? scopeRaw : 'all'
        const exp = await erstelleVidiqPackagingExperiment({
          title,
          videoType,
          ticker: body.ticker ? String(body.ticker) : undefined,
          hypothesis: body.hypothesis ? String(body.hypothesis) : undefined,
          targetDelta: typeof body.targetDelta === 'number' ? body.targetDelta : 1.5,
        })
        return NextResponse.json({ ok: true, experiment: exp })
      }

      if (action === 'ab_tests' || action === 'ab_test_insights') {
        const res = await holeVidiqAbTestsMitInsights({
          generateInsights: action === 'ab_test_insights',
          skipCache: Boolean(body.skipCache),
        })
        return NextResponse.json({ ok: true, ...res })
      }

      if (action === 'extended_ctr') {
        const res = await holeVidiqExtendedAnalytics({
          report: 'advanced_analytics',
          analyticsReport: body.analyticsReport ? String(body.analyticsReport) : 'thumbnail_traffic_sources',
          skipCache: Boolean(body.skipCache),
        })
        return NextResponse.json({ ok: true, ...res })
      }

      if (action === 'search_suggestions') {
        const res = await holeVidiqExtendedAnalytics({
          report: 'search_suggestions',
          query: body.query ? String(body.query) : 'stock analysis',
          skipCache: Boolean(body.skipCache),
        })
        return NextResponse.json({ ok: true, ...res })
      }

      if (action === 'best_times') {
        const bestTimes = await holeBesteUploadZeitenMitVidiq(60)
        return NextResponse.json({ ok: true, bestTimes })
      }

      const includeAudit = action === 'run_channel_audit'
      const [data, bestTimes] = await Promise.all([
        holeVidiqChannelInsights({
          forceRefresh: true,
          includeAudit,
        }),
        holeBesteUploadZeitenMitVidiq(60).catch(() => null),
      ])
      return NextResponse.json({ ok: true, ...data, bestTimes })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Kanal-Aktion fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}
