import { NextResponse } from 'next/server'
import { generierePortfolioAlerts } from '@/lib/portfolio-analyse/portfolio-alerts-server'
import { runWithPrimaeremOwner } from '@/lib/request-owner'
import { istCronAutorisiert } from '@/lib/server/cron-auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: Request) {
  const auth = istCronAutorisiert(req)
  if (!auth.ok) {
    return NextResponse.json({ ok: false, fehler: auth.fehler }, { status: auth.status })
  }

  try {
    return await runWithPrimaeremOwner(async () => {
      const r = await generierePortfolioAlerts()
      return NextResponse.json({ ok: true, ...r, zeitstempel: new Date().toISOString() })
    })
  } catch (e) {
    console.error('alerts cron', e)
    return NextResponse.json(
      { ok: false, fehler: e instanceof Error ? e.message : 'Cron fehlgeschlagen' },
      { status: 500 },
    )
  }
}
