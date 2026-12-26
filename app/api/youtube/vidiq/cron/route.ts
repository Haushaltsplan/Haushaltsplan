/**
 * Wöchentlicher Semi-Autonom-Cron für vidIQ Growth Engine:
 * 1. Aktualisiert `vidiq_balance`
 * 2. Führt Credit-Guard-geschützten Opportunity-Radar-Scan aus
 * 3. Führt Outlier-Scan & Template-Blueprint-Update aus
 *
 * WICHTIG: Legt KEINE Produktionsaufträge eigenmächtig an (Semi-Autonom — 1-Klick-Freigabe im Cockpit).
 */
import { NextResponse } from 'next/server'
import { primaererOwnerUserId, runWithOwnerUserId } from '@/lib/request-owner'
import { istCronAutorisiert } from '@/lib/server/cron-auth'
import { istVidiqKonfiguriert } from '@/lib/youtube/vidiq/vidiq-mcp-client'
import { scanneKonkurrenzOutliersMitVidiq } from '@/lib/youtube/vidiq/vidiq-outliers-server'
import { fuehreOpportunityRadarScanAus } from '@/lib/youtube/vidiq/vidiq-radar-server'
import { ladeAktuellenVidiqCreditStatus } from '@/lib/youtube/vidiq/vidiq-store-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: Request) {
  const auth = istCronAutorisiert(req)
  if (!auth.ok) {
    return NextResponse.json({ ok: false, fehler: auth.fehler }, { status: auth.status })
  }

  if (!istVidiqKonfiguriert()) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: 'VIDIQ_API_KEY nicht konfiguriert.',
    })
  }

  try {
    const ownerUserId = await primaererOwnerUserId()
    if (!ownerUserId) {
      throw new Error('Kein Owner-Konto gefunden.')
    }

    const result = await runWithOwnerUserId(ownerUserId, async () => {
      const balance = await ladeAktuellenVidiqCreditStatus(true)
      const radar = await fuehreOpportunityRadarScanAus({ maxKeywordChecks: 6 })
      const outliers = await scanneKonkurrenzOutliersMitVidiq({ maxChannels: 3 })
      return {
        ok: true,
        remainingCredits: balance?.remainingCredits ?? null,
        radar: {
          savedOpportunities: radar.savedOpportunities,
          blockedByGuard: radar.blockedByGuard,
          estimatedCreditsSpent: radar.estimatedCreditsSpent,
          warnings: radar.warnings,
        },
        outliers: {
          savedOutliers: outliers.savedOutliers,
          savedBlueprints: outliers.savedBlueprints,
          warnings: outliers.warnings,
        },
      }
    })
    return NextResponse.json(result)
  } catch (e) {
    console.error('[youtube-vidiq/cron] Fehler:', e)
    return NextResponse.json(
      { ok: false, fehler: e instanceof Error ? e.message : 'vidIQ-Cron fehlgeschlagen' },
      { status: 500 },
    )
  }
}
