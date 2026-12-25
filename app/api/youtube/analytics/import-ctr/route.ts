import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { parseStudioCtrCsv } from '@/lib/youtube/analytics/analytics-aggregator'
import { importiereStudioCtrWerte } from '@/lib/youtube/analytics/analytics-store-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  return jsonMitOwner(req, async (ownerUserId) => {
    try {
      const body = (await req.json().catch(() => ({}))) as { csvText?: string }
      const csvText = typeof body.csvText === 'string' ? body.csvText : ''
      if (!csvText.trim()) {
        return NextResponse.json({ ok: false, error: 'CSV-Inhalt ist leer.' }, { status: 400 })
      }
      const rows = parseStudioCtrCsv(csvText)
      if (rows.length === 0) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'Keine gültigen Spalten erkannt. Erwartet werden z. B. "Content"/"Inhalt", "Impressions"/"Impressionen" und "Impressions click-through rate (%)"/"Klickrate der Impressionen (%)".',
          },
          { status: 400 },
        )
      }
      const res = await importiereStudioCtrWerte(ownerUserId, rows)
      return NextResponse.json({
        ok: true,
        parsed: rows.length,
        updated: res.updated,
        unmatched: res.unmatched,
      })
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'CSV-Import fehlgeschlagen.'
      return NextResponse.json({ ok: false, error: msg }, { status: 500 })
    }
  })
}
