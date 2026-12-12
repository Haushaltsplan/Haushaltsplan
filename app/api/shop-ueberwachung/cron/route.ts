/**
 * Hintergrund-Check für die Shopüberwachung (vercel.json + optional externer 5-Min.-Cron).
 * Auth über Authorization: Bearer CRON_SECRET oder ?token=CRON_SECRET.
 */
import { NextResponse } from 'next/server'
import { runWithPrimaeremOwner } from '@/lib/request-owner'
import { pruefeAlleShops } from '@/lib/shop-ueberwachung/db-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(req: Request) {
  const secret = (process.env.CRON_SECRET || '').trim()
  if (secret) {
    const authHeader = req.headers.get('authorization') || ''
    const urlToken = new URL(req.url).searchParams.get('token') || ''
    const autorisiert = authHeader === `Bearer ${secret}` || urlToken === secret
    if (!autorisiert) {
      return NextResponse.json({ ok: false, fehler: 'Unauthorized' }, { status: 401 })
    }
  }

  try {
    return await runWithPrimaeremOwner(async () => {
      const ergebnis = await pruefeAlleShops()
      return NextResponse.json({
        ok: true,
        geprueft: ergebnis.geprueft,
        online: ergebnis.online,
        offline: ergebnis.offline,
        neueDowntimes: ergebnis.neueDowntimes,
        beendeteDowntimes: ergebnis.beendeteDowntimes,
        zeitstempel: new Date().toISOString(),
      })
    })
  } catch (e) {
    console.error('[shop-ueberwachung/cron]', e)
    return NextResponse.json(
      { ok: false, fehler: e instanceof Error ? e.message : 'Cron fehlgeschlagen' },
      { status: 500 },
    )
  }
}
