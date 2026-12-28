import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import {
  leseYoutubePublishDefaults,
  speichereYoutubePublishDefaults,
} from '@/lib/youtube/youtube-publish-defaults-server'
import type { YoutubePublishSettings } from '@/lib/youtube/youtube-publish-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const out = await jsonMitOwner(req, async (owner) => {
    const defaults = await leseYoutubePublishDefaults(owner)
    return { ok: true as const, defaults }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out)
}

export async function PUT(req: Request) {
  const out = await jsonMitOwner(req, async (owner) => {
    let body: Record<string, unknown>
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      return { ok: false as const, error: 'Kein gültiges JSON.' }
    }
    try {
      const defaults = await speichereYoutubePublishDefaults(body as Partial<YoutubePublishSettings>, owner)
      return { ok: true as const, defaults }
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
