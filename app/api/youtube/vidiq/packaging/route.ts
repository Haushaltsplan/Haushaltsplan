/**
 * vidIQ Packaging & CTR Booster API.
 * GET  = letzte Packaging-Runs
 * POST = Keywords, Titel-Scoring, Tag-Optimierung, Thumbnail-Benchmarks/-Score & opt-in KI-Thumbnail
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { optimierePackagingMitVidiq, type VidiqPackagingInput } from '@/lib/youtube/vidiq/vidiq-packaging-server'
import { listeVidiqPackagingRuns } from '@/lib/youtube/vidiq/vidiq-store-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

const ALLOWED_CONTEXTS: VidiqPackagingInput['contextType'][] = [
  'aktienanalyse',
  'aktienduell',
  'quarterly_earnings',
  'top5',
  'manual',
]

export async function GET(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const runs = await listeVidiqPackagingRuns(25)
      return NextResponse.json({ ok: true, runs })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Packaging-Runs laden fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}

export async function POST(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const body = (await req.json().catch(() => ({}))) as Partial<VidiqPackagingInput>
      const ticker = String(body.ticker ?? '').trim().toUpperCase()
      const baseTitle = String(body.baseTitle ?? '').trim()
      if (!ticker || !baseTitle) {
        return NextResponse.json({ ok: false, error: 'ticker und baseTitle sind erforderlich.' }, { status: 400 })
      }
      const contextType =
        body.contextType && ALLOWED_CONTEXTS.includes(body.contextType) ? body.contextType : 'aktienanalyse'

      const result = await optimierePackagingMitVidiq({
        contextType,
        ticker,
        tickerB: body.tickerB ? String(body.tickerB).trim().toUpperCase() : null,
        companyName: body.companyName ? String(body.companyName).trim() : undefined,
        baseTitle,
        baseDescription: body.baseDescription ? String(body.baseDescription) : undefined,
        baseTags: Array.isArray(body.baseTags) ? body.baseTags.map(String) : [],
        draftThumbnailUrl: body.draftThumbnailUrl ? String(body.draftThumbnailUrl).trim() : null,
        topicHint: body.topicHint ? String(body.topicHint).trim() : undefined,
        callerContext: 'studio',
        generateThumbnailConcept: Boolean(body.generateThumbnailConcept),
        fetchCommentInsights: body.fetchCommentInsights !== false,
      })
      return NextResponse.json({ ok: true, result })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Packaging-Optimierung fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}
