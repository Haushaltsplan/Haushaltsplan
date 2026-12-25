/**
 * Wöchentlicher Vercel-Cron für die YouTube-Analytics-Pipeline:
 * 1. Synchronisiert alle Videos & Kanal-Metriken über Data API v3 & Analytics API v2
 * 2. Erzeugt einen kanalübergreifenden KI-Analyse-Report (mit harten statistischen Leitplanken)
 */
import { NextResponse } from 'next/server'
import { primaererOwnerUserId, runWithOwnerUserId } from '@/lib/request-owner'
import { fuehreYoutubeAnalyticsAnalyseAus } from '@/lib/youtube/analytics/analytics-agent-server'
import { synchronisiereYoutubeAnalytics } from '@/lib/youtube/analytics/analytics-sync-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: Request) {
  const authHeader = req.headers.get('authorization')
  const secret = process.env.CRON_SECRET?.trim()
  if (secret && authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, fehler: 'Unauthorized' }, { status: 401 })
  }

  try {
    const ownerUserId = await primaererOwnerUserId()
    if (!ownerUserId) {
      throw new Error('Kein Owner-Konto gefunden (APP_ALLOWED_EMAILS / auth.users).')
    }
    const result = await runWithOwnerUserId(ownerUserId, async () => {
      const sync = await synchronisiereYoutubeAnalytics({ ownerUserId, maxVideos: 40 })
      const report = await fuehreYoutubeAnalyticsAnalyseAus({
        ownerUserId,
        videoTypeFilter: 'all',
        schreibeLokaleDatei: true,
      })
      return {
        ok: true,
        sync: {
          channelTitle: sync.channelTitle,
          syncedVideos: sync.syncedVideos,
          qualifiedCount: sync.qualifiedCount,
          insufficientCount: sync.insufficientCount,
          warnings: sync.warnings,
        },
        reportId: report.id,
        reportDate: report.reportDate,
        qualifiedVideoCount: report.qualifiedVideoCount,
        excludedVideoCount: report.excludedVideoCount,
      }
    })
    return NextResponse.json(result)
  } catch (e) {
    console.error('[youtube-analytics/cron] Fehler:', e)
    return NextResponse.json(
      { ok: false, fehler: e instanceof Error ? e.message : 'Analytics-Cron fehlgeschlagen' },
      { status: 500 },
    )
  }
}
