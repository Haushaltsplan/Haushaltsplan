/**
 * POST JSON { projectId, plan } (nur lokal — auf Vercel HTTP 501, damit der Browser-Web-Renderer übernimmt).
 * Startet `starteQuarterlyEarningsRender` und liefert `{ ok: true, dateiname }`.
 * Polling & Download laufen über `/api/youtube/render?datei=...`.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { formatYoutubeMetaTxt } from '@/lib/youtube/earnings/earnings-packaging'
import { EARNINGS_KAPITEL_SPECS, type EarningsVideoPlan } from '@/lib/youtube/earnings/earnings-types'
import { safeEarningsProjectDir } from '@/lib/youtube/earnings/earnings-voice-server'
import { MOAT_SHORT_OUT_ORDNER, starteQuarterlyEarningsRender } from '@/lib/youtube/moat-short-render-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(req: Request) {
  const env = process.env.VERCEL_ENV
  if (env === 'production' || env === 'preview') {
    return NextResponse.json(
      { ok: false, fehler: 'Lokaler CLI-Render nur unter npm run dev — nutze Browser-Export.' },
      { status: 501 },
    )
  }

  const out = await jsonMitOwner(req, async () => {
    let body: { projectId?: string; plan?: EarningsVideoPlan }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }
    if (!body.plan?.ticker || !Array.isArray(body.plan.chapters) || body.plan.chapters.length !== EARNINGS_KAPITEL_SPECS.length) {
      return { ok: false as const, fehler: `Ungültiger EarningsVideoPlan (erwartet ${EARNINGS_KAPITEL_SPECS.length} Kapitel).` }
    }
    const ohneAudio = body.plan.chapters.filter((ch) => !ch.audioPath || ch.audioPath.startsWith('blob:')).length
    if (ohneAudio > 0) {
      return { ok: false as const, fehler: `${ohneAudio} Kapitel haben noch keine gecachte Server-MP3. Bitte zuerst Stimme erzeugen.` }
    }

    try {
      const projectDir = safeEarningsProjectDir(body.projectId || body.plan.projectId)
      const { dateiname } = await starteQuarterlyEarningsRender(body.plan, projectDir)
      const youtubeMetaTxt = formatYoutubeMetaTxt(body.plan)
      const metaBaseName = dateiname.replace(/\.mp4$/i, '.youtube_meta.txt')
      await Promise.all([
        fs.mkdir(projectDir, { recursive: true }).then(() => fs.writeFile(path.join(projectDir, 'youtube_meta.txt'), youtubeMetaTxt, 'utf8')),
        fs.mkdir(MOAT_SHORT_OUT_ORDNER, { recursive: true }).then(() => fs.writeFile(path.join(MOAT_SHORT_OUT_ORDNER, metaBaseName), youtubeMetaTxt, 'utf8')),
      ]).catch(() => undefined)
      return { ok: true as const, dateiname, youtubeMetaTxt }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Render-Start fehlgeschlagen.' }
    }
  })

  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
