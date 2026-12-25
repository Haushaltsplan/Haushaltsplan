/**
 * Vollautomatischer Cloud-Cron & `after()`-Self-Chainer für den YouTube-Longform-Agenten.
 * Läuft über Vercel Cron alle 5 Minuten (oder sofort per `after()`-Übergabe) und produziert
 * geplante Videos komplett serverlos via Inngest oder Direct-Cloud-Runner + Remotion Lambda.
 */
import { after, NextResponse } from 'next/server'
import { inngest, inngestConfigured } from '@/lib/inngest/client'
import { runWithPrimaeremOwner } from '@/lib/request-owner'
import { istCronAutorisiert } from '@/lib/server/cron-auth'
import { fuehreCloudAgentZyklusAus } from '@/lib/youtube/agent/cloud-runner-server'
import { aktualisiereWorkerHeartbeat, listeFaelligeAgentAuftraege } from '@/lib/youtube/agent/queue-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const MAX_AFTER_CHAIN = 16

function ermittleBasisUrl(req: Request): string | null {
  try {
    const reqUrl = new URL(req.url)
    if (reqUrl.origin && !/^https?:\/\/localhost\b/i.test(reqUrl.origin)) {
      return reqUrl.origin
    }
  } catch {
    /* ignore */
  }
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim()
  if (appUrl) return appUrl.replace(/\/+$/, '')
  const vercelUrl = process.env.VERCEL_URL?.trim()
  if (vercelUrl) return `https://${vercelUrl.replace(/^https?:\/\//i, '')}`
  return null
}

async function stoesseNaechstenChainHopAn(opts: {
  basisUrl: string | null
  chain: number
  auftragId: string
  leaseOwner: string | null
  secret?: string
}) {
  if (!opts.basisUrl || opts.chain >= MAX_AFTER_CHAIN) return
  const nextUrl = new URL('/api/youtube/agent/cron', opts.basisUrl)
  nextUrl.searchParams.set('inline', '1')
  nextUrl.searchParams.set('async', '1')
  nextUrl.searchParams.set('chain', String(opts.chain + 1))
  nextUrl.searchParams.set('auftragId', opts.auftragId)
  if (opts.leaseOwner) nextUrl.searchParams.set('lease', opts.leaseOwner)
  try {
    await fetch(nextUrl.toString(), {
      method: 'GET',
      headers: opts.secret ? { Authorization: `Bearer ${opts.secret}` } : {},
      signal: AbortSignal.timeout(12_000),
    })
  } catch (e) {
    console.warn('[youtube-agent/cron] after()-Handoff fehlgeschlagen (5-Min-Cron übernimmt):', e)
  }
}

export async function GET(req: Request) {
  const auth = istCronAutorisiert(req)
  if (!auth.ok) {
    return NextResponse.json({ ok: false, fehler: auth.fehler }, { status: auth.status })
  }
  const secret = process.env.CRON_SECRET?.trim()

  const url = new URL(req.url)
  const chain = Number(url.searchParams.get('chain') ?? '0') || 0
  const zielAuftragId = url.searchParams.get('auftragId')?.trim() || null
  const leaseOwner = url.searchParams.get('lease')?.trim() || null
  const forceInline = url.searchParams.get('inline') === '1'
  const isAsyncHandoff = url.searchParams.get('async') === '1'
  const basisUrl = ermittleBasisUrl(req)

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

    if (isAsyncHandoff) {
      after(async () => {
        try {
          const ergebnis = await runWithPrimaeremOwner(() =>
            fuehreCloudAgentZyklusAus({
              zeitBudgetMs: 180_000,
              zielAuftragId,
              leaseOwner,
              heartbeatMode: 'cloud-cron',
            }),
          )
          if (ergebnis.weiterLaufen && ergebnis.auftragId) {
            await stoesseNaechstenChainHopAn({
              basisUrl,
              chain,
              auftragId: ergebnis.auftragId,
              leaseOwner: ergebnis.leaseOwner,
              secret,
            })
          }
        } catch (e) {
          console.error('[youtube-agent/cron] Async-Handoff Fehler:', e)
        }
      })

      return NextResponse.json(
        {
          ok: true,
          accepted: true,
          chain,
          auftragId: zielAuftragId,
          zeitstempel: new Date().toISOString(),
        },
        { status: 202 },
      )
    }

    const ergebnis = await runWithPrimaeremOwner(() =>
      fuehreCloudAgentZyklusAus({
        zeitBudgetMs: 180_000,
        zielAuftragId,
        leaseOwner,
        heartbeatMode: 'cloud-cron',
      }),
    )

    if (ergebnis.weiterLaufen && ergebnis.auftragId && chain < MAX_AFTER_CHAIN && basisUrl) {
      after(async () => {
        await stoesseNaechstenChainHopAn({
          basisUrl,
          chain,
          auftragId: ergebnis.auftragId!,
          leaseOwner: ergebnis.leaseOwner,
          secret,
        })
      })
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
