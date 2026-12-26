/**
 * vidIQ Status, Credit-Guard, Tool-Discovery & Live-Verbindungstest.
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { resetVidiqMcpSession } from '@/lib/youtube/vidiq/vidiq-mcp-client'
import { ladeVidiqStatusSummary } from '@/lib/youtube/vidiq/vidiq-store-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const summary = await ladeVidiqStatusSummary({ liveRefresh: false })
      return NextResponse.json(summary)
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Status konnte nicht geladen werden.' },
        { status: 500 },
      )
    }
  })
}

export async function POST(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      resetVidiqMcpSession()
      const summary = await ladeVidiqStatusSummary({ liveRefresh: true })
      return NextResponse.json(summary)
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Verbindungstest fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}
