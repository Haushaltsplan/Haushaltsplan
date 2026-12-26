/**
 * vidIQ Competitor Outlier Radar & Template Discovery Lab API.
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import {
  aktualisiereTemplateBlueprintsAusOutliers,
  analysiereOutlierVideoMitVidiq,
  entdeckeKonkurrentenMitVidiq,
  scanneKonkurrenzOutliersMitVidiq,
} from '@/lib/youtube/vidiq/vidiq-outliers-server'
import {
  aktualisiereVidiqBlueprintStatus,
  listeVidiqCompetitors,
  listeVidiqOutliers,
  listeVidiqTemplateBlueprints,
  setzeVidiqCompetitorAktiv,
  upsertVidiqCompetitors,
} from '@/lib/youtube/vidiq/vidiq-store-server'
import type { VidiqBlueprintStatus } from '@/lib/youtube/vidiq/vidiq-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const BLUEPRINT_STATUS: VidiqBlueprintStatus[] = ['idea', 'planned', 'built', 'dismissed']

export async function GET(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const [competitors, outliers, blueprints] = await Promise.all([
        listeVidiqCompetitors(),
        listeVidiqOutliers(60),
        listeVidiqTemplateBlueprints(),
      ])
      return NextResponse.json({ ok: true, competitors, outliers, blueprints })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Outlier-Daten laden fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}

export async function POST(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const action = String(body.action ?? '')

      if (action === 'discover_competitors') {
        const seedQuery = String(body.seedQuery ?? 'fundamental stock analysis wide moat').trim()
        return NextResponse.json(await entdeckeKonkurrentenMitVidiq(seedQuery))
      }
      if (action === 'add_competitor') {
        const channelId = String(body.channelId ?? '').trim()
        const channelTitle = String(body.channelTitle ?? channelId).trim()
        if (!channelId) throw new Error('channelId fehlt.')
        await upsertVidiqCompetitors([
          {
            channelId,
            channelTitle,
            channelHandle: body.channelHandle ? String(body.channelHandle).trim() : null,
            subscriberCount: null,
            avgViews: null,
            nicheTag: body.nicheTag ? String(body.nicheTag).trim() : 'manual',
            active: true,
            lastScannedAt: null,
            metaJson: { source: 'manual' },
            createdAt: new Date().toISOString(),
          },
        ])
        return NextResponse.json({ ok: true, competitors: await listeVidiqCompetitors() })
      }
      if (action === 'toggle_competitor') {
        const channelId = String(body.channelId ?? '').trim()
        if (!channelId) throw new Error('channelId fehlt.')
        await setzeVidiqCompetitorAktiv(channelId, Boolean(body.active))
        return NextResponse.json({ ok: true, competitors: await listeVidiqCompetitors() })
      }
      if (action === 'scan_outliers') {
        return NextResponse.json(
          await scanneKonkurrenzOutliersMitVidiq({
            nicheQuery: body.nicheQuery ? String(body.nicheQuery) : undefined,
            maxChannels: typeof body.maxChannels === 'number' ? body.maxChannels : 4,
          }),
        )
      }
      if (action === 'deep_analyze_outlier') {
        const videoId = String(body.videoId ?? '').trim()
        if (!videoId) throw new Error('videoId fehlt.')
        return NextResponse.json(await analysiereOutlierVideoMitVidiq(videoId))
      }
      if (action === 'generate_blueprints') {
        const blueprints = await aktualisiereTemplateBlueprintsAusOutliers()
        return NextResponse.json({ ok: true, blueprints })
      }
      if (action === 'update_blueprint_status') {
        const id = String(body.id ?? '').trim()
        const status = String(body.status ?? '') as VidiqBlueprintStatus
        if (!id || !BLUEPRINT_STATUS.includes(status)) {
          throw new Error('Ungültige Blueprint-ID oder Status.')
        }
        await aktualisiereVidiqBlueprintStatus(id, status)
        return NextResponse.json({ ok: true, blueprints: await listeVidiqTemplateBlueprints() })
      }
      throw new Error(`Unbekannte Aktion: ${action}`)
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Outlier-Aktion fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}
