/**
 * vidIQ Stock & Topic Opportunity Radar API.
 * GET   = gespeicherte Opportunities laden
 * POST  = neuen Radar-Scan starten
 * PATCH = Opportunity verwerfen/reaktivieren oder per 1-Klick in den Agent-Wochenplan übernehmen
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { normalisiereUhrzeit, normalisiereWochentag } from '@/lib/youtube/agent/zeitplan'
import {
  fuehreOpportunityRadarScanAus,
  uebernehmeOpportunityInWochenplan,
} from '@/lib/youtube/vidiq/vidiq-radar-server'
import {
  aktualisiereVidiqOpportunityStatus,
  listeVidiqOpportunities,
} from '@/lib/youtube/vidiq/vidiq-store-server'
import type { VidiqOpportunityStatus } from '@/lib/youtube/vidiq/vidiq-types'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const ALLOWED_STATUS: VidiqOpportunityStatus[] = ['open', 'queued', 'dismissed', 'produced']
const ALLOWED_PRIVACY: YoutubePrivacy[] = ['private', 'unlisted', 'public']

export async function GET(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const url = new URL(req.url)
      const st = url.searchParams.get('status') as VidiqOpportunityStatus | null
      const filter = st && ALLOWED_STATUS.includes(st) ? st : undefined
      const opportunities = await listeVidiqOpportunities(filter)
      return NextResponse.json({ ok: true, opportunities })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Opportunities laden fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}

export async function POST(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const body = (await req.json().catch(() => ({}))) as {
        seedTickers?: string[] | string
        maxKeywordChecks?: number
      }
      const seeds = Array.isArray(body.seedTickers)
        ? body.seedTickers
        : typeof body.seedTickers === 'string'
          ? body.seedTickers.split(/[,;\s]+/).filter(Boolean)
          : []
      const res = await fuehreOpportunityRadarScanAus({
        seedTickers: seeds,
        maxKeywordChecks: typeof body.maxKeywordChecks === 'number' ? body.maxKeywordChecks : 8,
      })
      return NextResponse.json(res)
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Radar-Scan fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}

export async function PATCH(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const body = (await req.json().catch(() => ({}))) as {
        id?: string
        action?: 'queue' | 'status'
        status?: VidiqOpportunityStatus
        wochentag?: string | null
        uhrzeit?: string | null
        privacy?: YoutubePrivacy
        sofortStart?: boolean
      }
      if (!body.id) {
        return NextResponse.json({ ok: false, error: 'id fehlt.' }, { status: 400 })
      }

      if (body.action === 'queue') {
        const privacy = body.privacy && ALLOWED_PRIVACY.includes(body.privacy) ? body.privacy : 'private'
        const res = await uebernehmeOpportunityInWochenplan(body.id, {
          wochentag: normalisiereWochentag(body.wochentag),
          uhrzeit: normalisiereUhrzeit(body.uhrzeit),
          privacy,
          sofortStart: Boolean(body.sofortStart),
        })
        return NextResponse.json(res)
      }

      const nextStatus = body.status && ALLOWED_STATUS.includes(body.status) ? body.status : null
      if (!nextStatus) {
        return NextResponse.json({ ok: false, error: 'Gültiger status fehlt.' }, { status: 400 })
      }
      const updated = await aktualisiereVidiqOpportunityStatus(body.id, nextStatus)
      return NextResponse.json({ ok: true, opportunity: updated })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Opportunity-Aktion fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}
