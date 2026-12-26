/**
 * vidIQ Kanal-Analytics, Audit & Experiment-Brücke API.
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import type { ExperimentVideoScope } from '@/lib/youtube/analytics/analytics-types'
import {
  erstelleVidiqPackagingExperiment,
  holeVidiqChannelInsights,
} from '@/lib/youtube/vidiq/vidiq-analytics-bridge-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

const ALLOWED_SCOPES: ExperimentVideoScope[] = ['all', 'deep_dive', 'duel', 'earnings', 'short', 'other']

export async function GET(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const data = await holeVidiqChannelInsights({ forceRefresh: false, includeAudit: false })
      return NextResponse.json({ ok: true, ...data })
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

      const includeAudit = action === 'run_channel_audit'
      const data = await holeVidiqChannelInsights({
        forceRefresh: true,
        includeAudit,
      })
      return NextResponse.json({ ok: true, ...data })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Kanal-Aktion fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}
