import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { ladeTop5Daten } from '@/lib/youtube/top5/top5-loader-server'
import { baueLeerenTop5Plan } from '@/lib/youtube/top5/top5-math'
import type { Top5Rank, Top5StockInput } from '@/lib/youtube/top5/top5-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const body = (await req.json().catch(() => ({}))) as {
        stocks?: Array<{
          rank?: number
          ticker?: string
          isin?: string
          firmenname?: string
          userNote?: string
        }>
        themeNote?: string
        projectId?: string
      }

      if (!Array.isArray(body.stocks) || body.stocks.length !== 5) {
        return NextResponse.json({ ok: false, error: 'Bitte genau 5 Aktien (#5 bis #1) übergeben.' }, { status: 400 })
      }

      const ranks: Top5Rank[] = [5, 4, 3, 2, 1]
      const inputs: Top5StockInput[] = body.stocks.map((s, idx) => ({
        rank: (ranks.includes(s.rank as Top5Rank) ? s.rank : ranks[idx]) as Top5Rank,
        ticker: String(s.ticker ?? '').trim().toUpperCase(),
        isin: s.isin ? String(s.isin).trim().toUpperCase() : undefined,
        firmenname: s.firmenname ? String(s.firmenname).trim() : undefined,
        userNote: s.userNote ? String(s.userNote).trim() : '',
      }))

      const comparison = await ladeTop5Daten(inputs, { themeNote: body.themeNote })
      const projectId =
        body.projectId?.trim() ||
        `top5-${Date.now()}-${inputs.map((i) => i.ticker).slice(0, 2).join('-').toLowerCase()}`
      const plan = baueLeerenTop5Plan(comparison, projectId)
      return NextResponse.json({ ok: true, plan })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Laden der 5 Aktien fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}
