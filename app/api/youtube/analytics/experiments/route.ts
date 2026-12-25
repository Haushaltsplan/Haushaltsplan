import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { leseAnalyticsConfig } from '@/lib/youtube/analytics/analytics-config'
import { bewerteExperiment } from '@/lib/youtube/analytics/analytics-experiments'
import {
  erstelleExperiment,
  ladeExperimente,
  ladeVideosMitLetztemSnapshot,
} from '@/lib/youtube/analytics/analytics-store-server'
import type {
  ExperimentMetricKey,
  ExperimentStatus,
  ExperimentVideoScope,
  ExperimentZiel,
} from '@/lib/youtube/analytics/analytics-types'
import {
  ALLOWED_EXPERIMENT_METRIC_KEYS,
  bereinigeZielDateien,
  formatiereTemplateVersionTag,
} from '@/lib/youtube/analytics/codebase-targets'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ALLOWED_SCOPES: ExperimentVideoScope[] = ['all', 'deep_dive', 'duel', 'earnings', 'short', 'other']
const ALLOWED_ZIELE: ExperimentZiel[] = ['skript_prompt', 'remotion_visual', 'packaging_traffic']
const ALLOWED_STATUS: ExperimentStatus[] = ['planned', 'running', 'won', 'inconclusive', 'reverted']

export async function GET(req: Request) {
  return jsonMitOwner(req, async (ownerUserId) => {
    try {
      const config = leseAnalyticsConfig()
      const [{ items }, expRes] = await Promise.all([
        ladeVideosMitLetztemSnapshot(ownerUserId, config),
        ladeExperimente(ownerUserId),
      ])
      const experiments = expRes.experiments.map((e) => bewerteExperiment(e, items, config))
      return NextResponse.json({
        ok: true,
        schemaFehlt: expRes.schemaFehlt,
        experiments,
      })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Experimente konnten nicht geladen werden.' },
        { status: 500 },
      )
    }
  })
}

export async function POST(req: Request) {
  return jsonMitOwner(req, async (ownerUserId) => {
    try {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const title = String(body.title ?? '').trim()
      if (!title) {
        return NextResponse.json({ ok: false, error: 'Titel des Experiments fehlt.' }, { status: 400 })
      }
      const videoType = ALLOWED_SCOPES.includes(body.videoType as ExperimentVideoScope)
        ? (body.videoType as ExperimentVideoScope)
        : 'deep_dive'
      const ziel = ALLOWED_ZIELE.includes(body.ziel as ExperimentZiel)
        ? (body.ziel as ExperimentZiel)
        : 'skript_prompt'
      const primaryMetric = ALLOWED_EXPERIMENT_METRIC_KEYS.includes(body.primaryMetric as ExperimentMetricKey)
        ? (body.primaryMetric as ExperimentMetricKey)
        : 'intro_retention_60s'
      const status = ALLOWED_STATUS.includes(body.status as ExperimentStatus)
        ? (body.status as ExperimentStatus)
        : 'running'
      const templateVersionTag =
        String(body.templateVersionTag ?? '').trim() || formatiereTemplateVersionTag(videoType, title)
      const targetFiles = bereinigeZielDateien(body.targetFiles, videoType, ziel)
      const targetDelta =
        typeof body.targetDelta === 'number' && Number.isFinite(body.targetDelta)
          ? body.targetDelta
          : Number(body.targetDelta) || 5
      const minTreatmentVideos =
        typeof body.minTreatmentVideos === 'number' && Number.isFinite(body.minTreatmentVideos)
          ? body.minTreatmentVideos
          : 3

      const config = leseAnalyticsConfig()
      const created = await erstelleExperiment(
        ownerUserId,
        {
          reportId: typeof body.reportId === 'string' ? body.reportId : null,
          title,
          videoType,
          ziel,
          templateVersionTag,
          hypothesis: typeof body.hypothesis === 'string' ? body.hypothesis : '',
          antigravityPrompt: typeof body.antigravityPrompt === 'string' ? body.antigravityPrompt : '',
          targetFiles,
          primaryMetric,
          targetDelta,
          minTreatmentVideos,
          status,
          notes: typeof body.notes === 'string' ? body.notes : null,
        },
        config,
      )
      const { items } = await ladeVideosMitLetztemSnapshot(ownerUserId, config)
      return NextResponse.json({ ok: true, experiment: bewerteExperiment(created, items, config) })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Experiment konnte nicht angelegt werden.' },
        { status: 500 },
      )
    }
  })
}
