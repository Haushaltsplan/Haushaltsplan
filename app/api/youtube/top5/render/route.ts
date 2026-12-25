import { promises as fs } from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { MOAT_SHORT_OUT_ORDNER, starteTop5BuyZoneRender } from '@/lib/youtube/moat-short-render-server'
import { formatTop5YoutubeMetaTxt } from '@/lib/youtube/top5/top5-packaging'
import type { Top5VideoPlan } from '@/lib/youtube/top5/top5-types'
import { ladeGecachteTop5Stimmen, safeTop5ProjectDir } from '@/lib/youtube/top5/top5-voice-server'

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
    let body: { projectId?: string; plan?: Top5VideoPlan }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }
    if (!body.plan?.comparison?.stocks?.length || body.plan.chapters.length !== 7) {
      return { ok: false as const, fehler: 'Ungültiger Top5VideoPlan (erwartet 7 Kapitel & 5 Aktien).' }
    }

    let renderPlan: Top5VideoPlan = { ...body.plan, musicEnabled: false }
    try {
      const restored = await ladeGecachteTop5Stimmen({
        projectId: body.projectId || renderPlan.projectId,
        chapters: renderPlan.chapters,
      })
      renderPlan = {
        ...renderPlan,
        chapters: renderPlan.chapters.map((ch) => {
          const hit = restored[ch.id]
          if (hit?.available && hit.url) {
            return { ...ch, audioPath: hit.url, audioStoragePath: hit.audioStoragePath ?? ch.audioStoragePath }
          }
          return ch
        }),
      }
    } catch {
      /* Lokaler Fallback */
    }

    const missing = renderPlan.chapters.filter((ch) => !ch.audioPath || ch.audioPath.startsWith('blob:')).length
    if (missing > 0) {
      return { ok: false as const, fehler: `${missing} Kapitel haben noch keine gespeicherte Server-MP3.` }
    }

    try {
      const projectDir = safeTop5ProjectDir(body.projectId || renderPlan.projectId)
      const { dateiname } = await starteTop5BuyZoneRender(renderPlan, projectDir)
      const youtubeMetaTxt = formatTop5YoutubeMetaTxt(renderPlan)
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
