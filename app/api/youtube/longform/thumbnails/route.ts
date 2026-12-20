/**
 * Generiert 3 YouTube-Thumbnails (A/B/C, 1280×720 PNG) + 3 abgestimmte Small-Channel-SEO-Titel
 * + Gewinner-Empfehlung für ein manuelles Longform-Projekt und speichert alles in Supabase.
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import {
  ladeHoch,
  ladeProjekt,
  mitUrls,
  projektPfad,
  speichereProjekt,
} from '@/lib/youtube/longform/longform-db-server'
import type {
  LongformThumbnailsPaket,
  LongformThumbnailVariante,
} from '@/lib/youtube/longform/longform-types'
import { baueLongformYoutubeTitel } from '@/lib/youtube/longform/longform-youtube-meta'
import { extrahiereThumbnailKontextAusLongformZustand } from '@/lib/youtube/thumbnails/thumbnail-context'
import { erzeugePostProductionThumbnails } from '@/lib/youtube/thumbnails/thumbnail-engine-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: { id?: unknown }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (!id) return { ok: false as const, fehler: 'Projekt-ID fehlt.' }

    const p = await ladeProjekt(id)
    if (!p) return { ok: false as const, fehler: 'Projekt nicht gefunden.' }

    const kontext = extrahiereThumbnailKontextAusLongformZustand(
      p.zustand,
      p.titel || baueLongformYoutubeTitel(p.zustand),
    )

    const paket = await erzeugePostProductionThumbnails({
      kontext,
      outputDir: null,
      log: (m) => console.log(`[longform-thumbnails] ${m}`),
    })

    const bewertungenByVar = new Map(paket.empfehlung.bewertungen.map((b) => [b.variante, b]))
    const varianten: LongformThumbnailVariante[] = []

    for (const a of paket.artefakte) {
      const buf = paket.buffers?.[a.variante]
      if (!buf) continue
      const pfad = projektPfad(id, 'thumbnails', a.dateiName)
      await ladeHoch(pfad, buf, 'image/png')
      const bew = bewertungenByVar.get(a.variante)
      varianten.push({
        variante: a.variante,
        dateiName: a.dateiName,
        pfad,
        bytes: a.bytes,
        headline: a.konzept.headline,
        subBadge: a.konzept.subBadge ?? null,
        accentColor: a.konzept.accentColor,
        recommendedTitle: bew?.recommendedTitle || a.konzept.recommendedTitle,
        score: bew?.score ?? 0,
        ctrPotenzial: bew?.ctrPotenzial ?? 0,
        mobileLesbarkeit: bew?.mobileLesbarkeit ?? 0,
        feedKontrast: bew?.feedKontrast ?? 0,
        hookPassung: bew?.hookPassung ?? 0,
        kurzbeschreibung: bew?.kurzbeschreibung || a.konzept.rationale,
        staerken: bew?.staerken ?? '',
        risiko: bew?.risiko ?? '',
        bildQuelle: a.bildQuelle,
      })
    }

    const recommendationPfad = projektPfad(id, 'thumbnails', 'thumbnail_recommendation.md')
    await ladeHoch(recommendationPfad, paket.empfehlung.markdown, 'text/markdown; charset=utf-8')

    const thumbnails: LongformThumbnailsPaket = {
      erstelltAm: paket.erstelltAm,
      gewinner: paket.empfehlung.gewinner,
      gewinnerBegruendung: paket.empfehlung.gewinnerBegruendung,
      abTestZweitVariante: paket.empfehlung.abTestZweitVariante,
      abTestBegruendung: paket.empfehlung.abTestBegruendung,
      recommendationPfad,
      markdown: paket.empfehlung.markdown,
      varianten,
    }

    await speichereProjekt(id, { ...p.zustand, thumbnails })
    const neu = await ladeProjekt(id)
    const zustand = await mitUrls(neu?.zustand ?? { ...p.zustand, thumbnails })
    return { ok: true as const, zustand, thumbnails: zustand.thumbnails }
  })

  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
