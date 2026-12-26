/**
 * vidIQ Slot-Auto-Pitcher & Power-Tools API.
 * GET  = Best-Times, Social Buzz (Reddit/X) & Title/Thumbnail Wins (cached)
 * POST = generate_pitches | schedule_pitch | view_forecast | social_trends | title_wins
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { normalisiereWochentag } from '@/lib/youtube/agent/zeitplan'
import {
  generiereSlotPitchesMitVidiq,
  holeBesteUploadZeitenMitVidiq,
  holeTitleThumbnailWinsMitVidiq,
  planeSlotPitchEin,
  prognostiziereViewsMitVidiq,
  scanneSocialTrendsMitVidiq,
} from '@/lib/youtube/vidiq/vidiq-slot-pitcher-server'
import type { VidiqSlotPitch } from '@/lib/youtube/vidiq/vidiq-types'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const ALLOWED_FORMATS = ['aktienanalyse', 'aktienduell', 'quarterly_earnings', 'top5', 'auto'] as const
const ALLOWED_PRIVACY: YoutubePrivacy[] = ['private', 'unlisted', 'public']

export async function GET(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const [bestTimes, social, wins] = await Promise.all([
        holeBesteUploadZeitenMitVidiq(60),
        scanneSocialTrendsMitVidiq(),
        holeTitleThumbnailWinsMitVidiq(),
      ])
      return NextResponse.json({
        ok: true,
        bestTimes,
        socialBuzz: social.buzz,
        titleWins: wins.wins,
        warnings: [...social.warnings, ...wins.warnings],
      })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Slot-Daten laden fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}

export async function POST(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const action = String(body.action ?? 'generate_pitches')

      if (action === 'generate_pitches') {
        const formatRaw = String(body.targetFormat ?? 'auto')
        const targetFormat = (ALLOWED_FORMATS as readonly string[]).includes(formatRaw)
          ? (formatRaw as (typeof ALLOWED_FORMATS)[number])
          : 'auto'
        const wochentag = normalisiereWochentag(body.wochentag ? String(body.wochentag) : null) ?? 'Sonntag'
        const res = await generiereSlotPitchesMitVidiq({
          targetFormat,
          wochentag,
          uhrzeit: body.uhrzeit ? String(body.uhrzeit) : null,
          wunschFokus: body.wunschFokus ? String(body.wunschFokus) : undefined,
          includeSocialBuzz: body.includeSocialBuzz !== false,
          includeViewForecast: body.includeViewForecast !== false,
          forceFreshScan: Boolean(body.forceFreshScan),
        })
        return NextResponse.json({ ok: true, ...res })
      }

      if (action === 'schedule_pitch') {
        const pitch = body.pitch as VidiqSlotPitch | undefined
        if (!pitch?.ticker || !pitch?.template) {
          return NextResponse.json({ ok: false, error: 'Ungültiger Pitch.' }, { status: 400 })
        }
        const privacyRaw = String(body.privacy ?? 'private')
        const privacy = ALLOWED_PRIVACY.includes(privacyRaw as YoutubePrivacy)
          ? (privacyRaw as YoutubePrivacy)
          : 'private'
        const res = await planeSlotPitchEin(pitch, {
          privacy,
          sofortStart: Boolean(body.sofortStart),
        })
        return NextResponse.json(res)
      }

      if (action === 'view_forecast') {
        const title = String(body.title ?? '').trim()
        if (!title) {
          return NextResponse.json({ ok: false, error: 'title fehlt.' }, { status: 400 })
        }
        const forecast = await prognostiziereViewsMitVidiq({
          title,
          contextType: String(body.contextType ?? 'aktienanalyse'),
          caption: body.caption ? String(body.caption) : undefined,
          thumbnailUrl: body.thumbnailUrl ? String(body.thumbnailUrl) : null,
        })
        return NextResponse.json({ ok: true, forecast })
      }

      if (action === 'social_trends') {
        const res = await scanneSocialTrendsMitVidiq({
          query: body.query ? String(body.query) : undefined,
          skipCache: Boolean(body.skipCache),
        })
        return NextResponse.json({ ok: true, socialBuzz: res.buzz, warnings: res.warnings })
      }

      if (action === 'title_wins') {
        const res = await holeTitleThumbnailWinsMitVidiq(
          body.summary ? String(body.summary) : undefined,
          Boolean(body.skipCache),
        )
        return NextResponse.json({ ok: true, titleWins: res.wins, warnings: res.warnings })
      }

      return NextResponse.json({ ok: false, error: `Unbekannte Aktion: ${action}` }, { status: 400 })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Slot-Aktion fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}
