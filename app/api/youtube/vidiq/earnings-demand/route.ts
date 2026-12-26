/**
 * vidIQ Earnings-Demand Scanner API (15 Stamm-Aktien, kein Kalender!).
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import {
  ladeLetztenEarningsDemandScan,
  planeEarningsDemandEin,
  scanneEarningsDemandMitVidiq,
  speichereEarningsCoreTickers,
} from '@/lib/youtube/vidiq/vidiq-earnings-demand-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const data = await ladeLetztenEarningsDemandScan()
      return NextResponse.json({ ok: true, ...data })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Earnings-Demand laden fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}

export async function POST(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
      const action = String(body.action ?? 'scan')

      if (action === 'save_tickers') {
        const raw = Array.isArray(body.tickers)
          ? body.tickers.map(String)
          : String(body.tickers ?? '').split(/[,;\s]+/).filter(Boolean)
        const tickers = await speichereEarningsCoreTickers(raw)
        return NextResponse.json({ ok: true, tickers })
      }

      if (action === 'scan') {
        const raw = Array.isArray(body.tickers)
          ? body.tickers.map(String)
          : typeof body.tickers === 'string' && body.tickers.trim()
            ? body.tickers.split(/[,;\s]+/).filter(Boolean)
            : undefined
        const res = await scanneEarningsDemandMitVidiq(raw)
        return NextResponse.json({ ok: true, ...res })
      }

      if (action === 'queue_earnings') {
        const ticker = String(body.ticker ?? '').trim().toUpperCase()
        if (!ticker) return NextResponse.json({ ok: false, error: 'ticker fehlt.' }, { status: 400 })
        const res = await planeEarningsDemandEin({
          ticker,
          companyName: String(body.companyName ?? ticker),
          recommendedTitle: String(body.recommendedTitle ?? `${ticker} Earnings Breakdown`),
          topQuestions: Array.isArray(body.topQuestions) ? body.topQuestions.map(String) : [],
        })
        return NextResponse.json(res)
      }

      return NextResponse.json({ ok: false, error: `Unbekannte Aktion: ${action}` }, { status: 400 })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Earnings-Demand-Aktion fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}
