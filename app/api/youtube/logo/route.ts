/**
 * Same-Origin-Logo für Vorschau und Browser-Export.
 * Nur erlaubte Logo-Hosts (Finnhub, MarketCap, FMP) — kein offener Proxy.
 */
import { NextResponse } from 'next/server'
import { findeMoatShortLogo, istErlaubteLogoQuelle, ladeLogoProxy } from '@/lib/youtube/moat-short-logo-server'
import { originaleLogoQuelle } from '@/lib/youtube/moat-short-media-src'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams
  const rawU = params.get('u')?.trim() ?? ''
  const ticker = params.get('ticker')?.trim().toUpperCase() ?? ''

  if (!rawU && ticker) {
    const company = params.get('company')?.trim() || ticker
    try {
      const logoUrl = await findeMoatShortLogo({
        ticker,
        firmenname: company,
        isin: null,
        website: null,
        symbolYahoo: ticker,
      })
      return NextResponse.json(
        { ok: true, logoUrl },
        { headers: { 'Cache-Control': 'public, max-age=3600' } },
      )
    } catch {
      return NextResponse.json({ ok: false, logoUrl: null }, { status: 200 })
    }
  }

  const url = originaleLogoQuelle(rawU)
  if (!istErlaubteLogoQuelle(url)) {
    return NextResponse.json({ ok: false, fehler: 'Logo-Quelle nicht erlaubt.' }, { status: 400 })
  }
  const bild = await ladeLogoProxy(url)
  if (!bild) {
    return NextResponse.json({ ok: false, fehler: 'Logo nicht ladbar.' }, { status: 404 })
  }
  return new NextResponse(new Uint8Array(bild.bytes), {
    headers: {
      'Content-Type': bild.typ,
      'Cache-Control': 'public, max-age=86400',
    },
  })
}
