/**
 * Vollautomatischer Cloud-Cron & `after()`-Self-Chainer für den YouTube-Longform-Agenten.
 * Läuft über Vercel Cron alle 5 Minuten (oder sofort per `after()`-Übergabe) und produziert
 * geplante Videos komplett serverlos via Inngest oder Direct-Cloud-Runner + Remotion Lambda.
 */
import { after, NextResponse } from 'next/server'
import { inngest, inngestConfigured } from '@/lib/inngest/client'
import { runWithPrimaeremOwner } from '@/lib/request-owner'
import { fuehreCloudAgentZyklusAus } from '@/lib/youtube/agent/cloud-runner-server'
import { aktualisiereWorkerHeartbeat, listeFaelligeAgentAuftraege } from '@/lib/youtube/agent/queue-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const MAX_AFTER_CHAIN = 8

function ermittleBasisUrl(req: Request): string | null {
  try {
    const reqUrl = new URL(req.url)
    if (reqUrl.origin && !/^https?:\/\/localhost\b/i.test(reqUrl.origin)) {
      return reqUrl.origin
    }
  } catch {
    /* ignore */
  }
  const vercelUrl = process.env.VERCEL_URL?.trim()
  if (vercelUrl) return `https://${vercelUrl.replace(/^https?:\/\//i, '')}`
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim()
  if (appUrl) return appUrl.replace(/\/+$/, '')
  return null
}

export async function GET(req: Request) {
  const authHeader = req.headers.get('authorization')
  const secret = process.env.CRON_SECRET?.trim()
  if (secret && authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, fehler: 'Unauthorized' }, { status: 401 })
  }

  const url = new URL(req.url)
  const chain = Number(url.searchParams.get('chain') ?? '0') || 0
  const zielAuftragId = url.searchParams.get('auftragId')?.trim() || null
  const leaseOwner = url.searchParams.get('lease')?.trim() || null
  const forceInline = url.searchParams.get('inline') === '1'

  try {
    if (inngestConfigured() && !forceInline) {
      return await runWithPrimaeremOwner(async () => {
        await aktualisiereWorkerHeartbeat({
          mode: 'cloud-inngest',
          currentJobId: null,
          hostname: process.env.VERCEL_URL || 'vercel-inngest',
        })
        const faellige = await listeFaelligeAgentAuftraege()
        const eventIds: string[] = []
        if (faellige.length > 0) {
          const sent = await inngest.send(
            faellige.map((a) => ({
              id: `yt-agent-${a.id}-r${a.reparaturVersuche ?? 0}`,
              name: 'youtube-agent/auftrag.ausfuehren' as const,
              data: { auftragId: a.id },
            })),
          )
          eventIds.push(...sent.ids)
        }
        return NextResponse.json({
          ok: true,
          via: 'inngest',
          angestossen: faellige.length,
          eventIds,
          zeitstempel: new Date().toISOString(),
        })
      })
    }

    const ergebnis = await runWithPrimaeremOwner(() =>
      fuehreCloudAgentZyklusAus({
        zeitBudgetMs: 210_000,
        zielAuftragId,
        leaseOwner,
        heartbeatMode: 'cloud-cron',
      }),
    )

    if (ergebnis.weiterLaufen && ergebnis.auftragId && chain < MAX_AFTER_CHAIN) {
      const basisUrl = ermittleBasisUrl(req)
      if (basisUrl) {
        const nextUrl = new URL('/api/youtube/agent/cron', basisUrl)
        nextUrl.searchParams.set('inline', '1')
        nextUrl.searchParams.set('chain', String(chain + 1))
        nextUrl.searchParams.set('auftragId', ergebnis.auftragId)
        if (ergebnis.leaseOwner) nextUrl.searchParams.set('lease', ergebnis.leaseOwner)

        after(async () => {
          try {
            await fetch(nextUrl.toString(), {
              method: 'GET',
              headers: secret ? { Authorization: `Bearer ${secret}` } : {},
              signal: AbortSignal.timeout(12_000),
            })
          } catch (e) {
            console.warn('[youtube-agent/cron] after()-Handoff fehlgeschlagen (5-Min-Cron übernimmt):', e)
          }
        })
      }
    }

    return NextResponse.json({
      ...ergebnis,
      chain,
      zeitstempel: new Date().toISOString(),
    })
  } catch (e) {
    console.error('[youtube-agent/cron] Fehler:', e)
    return NextResponse.json(
      { ok: false, fehler: e instanceof Error ? e.message : 'Agent-Cron fehlgeschlagen' },
      { status: 500 },
    )
  }
}
