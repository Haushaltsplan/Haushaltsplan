/**
 * Live-Vorschau & Download-Route für automatische 1280×720 Brand-Thumbnails (`next/og`).
 * GET /api/youtube/thumbnail/render?format=aktienanalyse&variant=A&ticker=ASML&headline=BUY+ZONE%3F&badge=DEEP+DIVE
 */
import {
  baueThumbnailVariantenSpecs,
  rendereBrandThumbnailPng,
  type ThumbnailFormat,
} from '@/lib/youtube/thumbnail/thumbnail-generator-server'
import type { VidiqThumbnailVariantKey } from '@/lib/youtube/vidiq/vidiq-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const FORMATS: ThumbnailFormat[] = ['aktienanalyse', 'aktienduell', 'quarterly_earnings', 'top5']
const VARIANTS: VidiqThumbnailVariantKey[] = ['A', 'B', 'C']

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const fmtRaw = searchParams.get('format') ?? 'aktienanalyse'
    const format: ThumbnailFormat = FORMATS.includes(fmtRaw as ThumbnailFormat)
      ? (fmtRaw as ThumbnailFormat)
      : 'aktienanalyse'
    const varRaw = (searchParams.get('variant') ?? 'A').toUpperCase()
    const variant: VidiqThumbnailVariantKey = VARIANTS.includes(varRaw as VidiqThumbnailVariantKey)
      ? (varRaw as VidiqThumbnailVariantKey)
      : 'A'
    const ticker = (searchParams.get('ticker') ?? 'MSFT').trim().toUpperCase()
    const tickerB = searchParams.get('tickerB')?.trim().toUpperCase() || null
    const title = searchParams.get('title')?.trim() || undefined
    const companyName = searchParams.get('companyName')?.trim() || undefined

    const specs = baueThumbnailVariantenSpecs({ format, ticker, tickerB, companyName, title })
    const base = specs.find((s) => s.variant === variant) ?? specs[0]

    const spec = {
      ...base,
      headline: searchParams.get('headline')?.trim().toUpperCase().slice(0, 26) || base.headline,
      badge: searchParams.get('badge')?.trim().toUpperCase().slice(0, 22) || base.badge,
      subline: searchParams.get('subline')?.trim().toUpperCase().slice(0, 32) || base.subline,
    }

    const png = await rendereBrandThumbnailPng(spec)
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=3600',
      },
    })
  } catch (e) {
    return new Response(e instanceof Error ? e.message : 'Thumbnail-Render fehlgeschlagen', {
      status: 500,
    })
  }
}
