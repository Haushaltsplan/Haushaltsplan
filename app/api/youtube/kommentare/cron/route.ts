/**
 * Täglicher Feed-Check (vercel.json). GET mit Authorization: Bearer CRON_SECRET.
 * Der erste Lauf markiert nur aktuelle Videos als gesehen.
 */
import { NextResponse } from 'next/server'
import { runWithPrimaeremOwner } from '@/lib/request-owner'
import { pruefeYoutubeKommentare } from '@/lib/youtube/kommentare/sync-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: Request) {
  const authHeader = req.headers.get('authorization')
  const secret = process.env.CRON_SECRET
  if (secret && authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, fehler: 'Unauthorized' }, { status: 401 })
  }

  try {
    return await runWithPrimaeremOwner(async () => {
      const bericht = await pruefeYoutubeKommentare()
      return NextResponse.json({ ...bericht, zeitstempel: new Date().toISOString() })
    })
  } catch (e) {
    console.error('[youtube-kommentare]', e)
    return NextResponse.json(
      { ok: false, fehler: e instanceof Error ? e.message : 'Cron fehlgeschlagen' },
      { status: 500 },
    )
  }
}
