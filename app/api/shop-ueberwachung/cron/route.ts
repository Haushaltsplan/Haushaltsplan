/**
 * Hintergrund-Check für die Shopüberwachung (GitHub Actions 5-Min.-Cron, Vercel-Cron, optional pg_cron).
 * - Mit CRON_SECRET (Authorization: Bearer … oder ?token=…): sofortige Prüfung + voller Bericht.
 * - Ohne Secret: Cooldown von 4 Minuten (verhindert Missbrauch), bei Ausführung nur { ok: true }.
 */
import { NextResponse } from 'next/server'
import { runWithPrimaeremOwner } from '@/lib/request-owner'
import { letzterCheckZeitpunktMs, pruefeAlleShops } from '@/lib/shop-ueberwachung/db-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const AUTO_COOLDOWN_MS = 4 * 60_000

export async function GET(req: Request) {
  const secret = (process.env.CRON_SECRET || '').trim()
  const authHeader = req.headers.get('authorization') || ''
  const urlToken = new URL(req.url).searchParams.get('token') || ''
  const hatSecret = Boolean(secret) && (authHeader === `Bearer ${secret}` || urlToken === secret)

  try {
    return await runWithPrimaeremOwner(async () => {
      if (!hatSecret && secret) {
        const letzterMs = await letzterCheckZeitpunktMs()
        if (letzterMs !== null && Date.now() - letzterMs < AUTO_COOLDOWN_MS) {
          return NextResponse.json({ ok: true, uebersprungen: true })
        }
        await pruefeAlleShops()
        return NextResponse.json({ ok: true })
      }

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
