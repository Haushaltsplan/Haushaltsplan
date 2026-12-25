import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { leseAnalyticsConfig } from '@/lib/youtube/analytics/analytics-config'
import { bewerteExperiment } from '@/lib/youtube/analytics/analytics-experiments'
import {
  aktualisiereExperiment,
  ladeVideosMitLetztemSnapshot,
  loescheExperiment,
} from '@/lib/youtube/analytics/analytics-store-server'
import type { ExperimentStatus } from '@/lib/youtube/analytics/analytics-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

const ALLOWED_STATUS: ExperimentStatus[] = ['planned', 'running', 'won', 'inconclusive', 'reverted']

export async function PATCH(req: Request, ctx: Ctx) {
  return jsonMitOwner(req, async (ownerUserId) => {
    const { id } = await ctx.params
    const cleanId = id?.trim()
    if (!cleanId) {
      return NextResponse.json({ ok: false, error: 'Experiment-ID fehlt.' }, { status: 400 })
    }
    try {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const patch: {
        status?: ExperimentStatus
        notes?: string | null
        targetDelta?: number
        minTreatmentVideos?: number
      } = {}
      if (ALLOWED_STATUS.includes(body.status as ExperimentStatus)) {
        patch.status = body.status as ExperimentStatus
      }
      if (body.notes === null || typeof body.notes === 'string') {
        patch.notes = body.notes
      }
      if (typeof body.targetDelta === 'number' && Number.isFinite(body.targetDelta)) {
        patch.targetDelta = body.targetDelta
      }
      if (typeof body.minTreatmentVideos === 'number' && Number.isFinite(body.minTreatmentVideos)) {
        patch.minTreatmentVideos = body.minTreatmentVideos
      }
      const updated = await aktualisiereExperiment(ownerUserId, cleanId, patch)
      const config = leseAnalyticsConfig()
      const { items } = await ladeVideosMitLetztemSnapshot(ownerUserId, config)
      return NextResponse.json({ ok: true, experiment: bewerteExperiment(updated, items, config) })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Experiment konnte nicht aktualisiert werden.' },
        { status: 500 },
      )
    }
  })
}

export async function DELETE(req: Request, ctx: Ctx) {
  return jsonMitOwner(req, async (ownerUserId) => {
    const { id } = await ctx.params
    const cleanId = id?.trim()
    if (!cleanId) {
      return NextResponse.json({ ok: false, error: 'Experiment-ID fehlt.' }, { status: 400 })
    }
    try {
      await loescheExperiment(ownerUserId, cleanId)
      return NextResponse.json({ ok: true })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Experiment konnte nicht gelöscht werden.' },
        { status: 500 },
      )
    }
  })
}
