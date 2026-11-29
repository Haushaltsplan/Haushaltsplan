/** Öffentlicher VAPID-Schlüssel für das Browser-Abo. */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { vapidPublicKey } from '@/lib/youtube/kommentare/hinweis-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const out = await jsonMitOwner(req, async () => ({ ok: true as const, publicKey: vapidPublicKey() }))
  if (out instanceof NextResponse) return out
  return NextResponse.json(out)
}
