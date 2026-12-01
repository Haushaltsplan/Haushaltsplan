import { NextResponse } from 'next/server'
import { isinKenntnis } from '@/lib/portfolio-analyse/isin-kenntnisse'
import { ladeYahooSplits } from '@/lib/portfolio-analyse/yahoo-corporate-actions-client'

export const dynamic = 'force-dynamic'

type SplitAntwort = { isin: string; datum: string; faktor: number }

function yahooSymbol(isin: string): string | null {
  const k = isinKenntnis(isin)
  return k?.symbolYahoo?.trim().toUpperCase() ?? k?.kursNurSymbol?.trim().toUpperCase() ?? null
}

export async function POST(req: Request) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ ok: false, message: 'Kein gültiges JSON.' }, { status: 400 })
  }

  const raw = (body as { isins?: unknown })?.isins
  if (!Array.isArray(raw)) {
    return NextResponse.json({ ok: false, message: 'isins[] erwartet.' }, { status: 400 })
  }

  const isins = [
    ...new Set(
      raw
        .map((s) => String(s).trim().toUpperCase())
        .filter((s) => /^[A-Z]{2}[A-Z0-9]{10}$/.test(s)),
    ),
  ].slice(0, 80)

  if (isins.length === 0) {
    return NextResponse.json({ ok: true, splits: [] as SplitAntwort[] })
  }

  try {
    const splits: SplitAntwort[] = []
    await Promise.all(
      isins.map(async (isin) => {
        const sym = yahooSymbol(isin)
        if (!sym) return
        const yahoo = await ladeYahooSplits(sym)
        for (const s of yahoo) {
          splits.push({ isin, datum: s.datum, faktor: s.faktor })
        }
      }),
    )
    return NextResponse.json({ ok: true, splits })
  } catch (e) {
    console.error('portfolio corporate-actions splits', e)
    return NextResponse.json({ ok: false, message: 'Split-Abfrage fehlgeschlagen.' }, { status: 502 })
  }
}
