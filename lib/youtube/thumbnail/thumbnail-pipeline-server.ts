/**
 * End-to-End Thumbnail-Pipeline:
 * 1) Rendert 3 kontrastreiche 1280×720 Brand-Thumbnail-Varianten (A, B, C)
 * 2) Lädt sie in Supabase Storage (`youtube-longform/vidiq-thumbnails/...`) hoch + signierte 7d-URL
 * 3) Bewertet alle 3 gegen `vidiq_score_thumbnail` (Fail-Open, 24h Cache)
 * 4) Wählt die Gewinner-Variante für den automatischen YouTube-Upload (`thumbnails/set`)
 */
import 'server-only'

import { createSupabaseAdmin } from '@/lib/supabase-admin'
import {
  baueThumbnailVariantenSpecs,
  rendereBrandThumbnailPng,
  type ThumbnailFormat,
} from '@/lib/youtube/thumbnail/thumbnail-generator-server'
import { istVidiqKonfiguriert } from '@/lib/youtube/vidiq/vidiq-mcp-client'
import { parseVidiqThumbnailScore } from '@/lib/youtube/vidiq/vidiq-scoring'
import { rufeVidiqToolMitCacheUndGuard } from '@/lib/youtube/vidiq/vidiq-store-server'
import type {
  VidiqCallerContext,
  VidiqGeneratedThumbnailVariant,
  VidiqThumbnailPack,
  VidiqThumbnailVariantKey,
} from '@/lib/youtube/vidiq/vidiq-types'

const BUCKET = 'youtube-longform'
const SIGNED_URL_TTL_SECONDS = 7 * 24 * 3600

function slugify(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 18) || 'THUMB'
}

function buildPreviewUrl(spec: {
  format: ThumbnailFormat
  variant: VidiqThumbnailVariantKey
  ticker: string
  tickerB?: string | null
  companyName?: string
  headline: string
  badge: string
  subline: string
}): string {
  const sp = new URLSearchParams({
    format: spec.format,
    variant: spec.variant,
    ticker: spec.ticker,
    headline: spec.headline,
    badge: spec.badge,
    subline: spec.subline,
  })
  if (spec.tickerB) sp.set('tickerB', spec.tickerB)
  if (spec.companyName) sp.set('companyName', spec.companyName)
  return `/api/youtube/thumbnail/render?${sp.toString()}`
}

export async function generiereUndScoreBrandThumbnails(input: {
  format: ThumbnailFormat
  ticker: string
  tickerB?: string | null
  companyName?: string
  title: string
  callerContext?: VidiqCallerContext
  skipScoring?: boolean
}): Promise<{ pack: VidiqThumbnailPack; winnerPngBuffer: Buffer | null }> {
  const specs = baueThumbnailVariantenSpecs({
    format: input.format,
    ticker: input.ticker,
    tickerB: input.tickerB,
    companyName: input.companyName,
    title: input.title,
  })

  const sb = createSupabaseAdmin()
  const stamp = Date.now()
  const slug = slugify(`${input.ticker}${input.tickerB ? `VS${input.tickerB}` : ''}`)
  const canScore = !input.skipScoring && istVidiqKonfiguriert()
  const callerContext = input.callerContext ?? 'studio'

  const variants: VidiqGeneratedThumbnailVariant[] = []
  const buffers = new Map<VidiqThumbnailVariantKey, Buffer>()

  for (const spec of specs) {
    let storagePath: string | null = null
    let storageUrl: string | null = null
    let score: number | null = null
    let summary = ''

    try {
      const png = await rendereBrandThumbnailPng(spec)
      buffers.set(spec.variant, png)

      storagePath = `vidiq-thumbnails/${slug}-${stamp}-${spec.variant}.png`
      const { error: upErr } = await sb.storage.from(BUCKET).upload(storagePath, png, {
        contentType: 'image/png',
        upsert: true,
      })
      if (!upErr) {
        const { data: signed } = await sb.storage
          .from(BUCKET)
          .createSignedUrl(storagePath, SIGNED_URL_TTL_SECONDS)
        storageUrl = signed?.signedUrl ?? null
      } else {
        console.warn('[thumbnail-pipeline] Storage upload:', upErr.message)
        storagePath = null
      }

      if (canScore && storageUrl) {
        const scRes = await rufeVidiqToolMitCacheUndGuard({
          toolName: 'vidiq_score_thumbnail',
          args: {
            thumbnail_url: storageUrl,
            title: input.title.slice(0, 100),
          },
          ttlSeconds: 24 * 3600,
          callerContext,
          estimatedCredits: 5,
        })
        if (scRes.ok && scRes.data) {
          const parsed = parseVidiqThumbnailScore(scRes.data)
          score = parsed.score
          summary = parsed.summary
        }
      }
    } catch (e) {
      console.warn(`[thumbnail-pipeline] Variante ${spec.variant} fehlgeschlagen:`, e)
    }

    variants.push({
      variant: spec.variant,
      label: spec.label,
      headline: spec.headline,
      badge: spec.badge,
      previewUrl: buildPreviewUrl(spec),
      storageUrl,
      storagePath,
      score,
      summary,
    })
  }

  const sorted = [...variants].sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
  const winner = sorted[0] ?? variants[0]

  return {
    pack: {
      winnerVariant: winner?.variant ?? 'A',
      winnerUrl: winner?.storageUrl ?? winner?.previewUrl ?? null,
      variants,
    },
    winnerPngBuffer: winner ? (buffers.get(winner.variant) ?? null) : null,
  }
}

export async function ladeThumbnailBytesAusStorage(storagePath: string): Promise<Buffer | null> {
  try {
    const sb = createSupabaseAdmin()
    const { data, error } = await sb.storage.from(BUCKET).download(storagePath)
    if (error || !data) return null
    const ab = await data.arrayBuffer()
    return Buffer.from(ab)
  } catch {
    return null
  }
}
