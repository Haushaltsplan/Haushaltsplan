/**
 * POST JSON { projectId, plan } (nur lokal — auf Vercel HTTP 501, damit der Browser-Web-Renderer übernimmt).
 * Startet `starteStockDuelRender` und liefert { ok: true, dateiname }.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { ladeOderErzeugeDuelMusik } from '@/lib/youtube/duel/duel-music-server'
import { formatDuelYoutubeMetaTxt } from '@/lib/youtube/duel/duel-packaging'
import type { DuelVideoPlan } from '@/lib/youtube/duel/duel-types'
import { ladeGecachteDuelStimmen, safeDuelProjectDir } from '@/lib/youtube/duel/duel-voice-server'
import { MOAT_SHORT_OUT_ORDNER, starteStockDuelRender } from '@/lib/youtube/moat-short-render-server'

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
    let body: { projectId?: string; plan?: DuelVideoPlan }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }
    if (!body.plan?.tickerA || !body.plan?.tickerB || !Array.isArray(body.plan.chapters) || body.plan.chapters.length !== 7) {
      return { ok: false as const, fehler: 'Ungültiger DuelVideoPlan (erwartet 7 Kapitel).' }
    }
    let renderPlan = body.plan
    try {
      const restored = await ladeGecachteDuelStimmen({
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

    const ohneAudio = renderPlan.chapters.filter((ch) => !ch.audioPath || ch.audioPath.startsWith('blob:')).length
    if (ohneAudio > 0) {
      return { ok: false as const, fehler: `${ohneAudio} Kapitel haben noch keine gecachte Server-MP3. Bitte zuerst Stimme erzeugen.` }
    }

    try {
      if (renderPlan.musicEnabled !== false) {
        try {
          const musikRes = await ladeOderErzeugeDuelMusik({
            tickerA: renderPlan.tickerA,
            tickerB: renderPlan.tickerB,
            existing: renderPlan.musicTracks,
            generateMissing: false,
          })
          renderPlan = { ...renderPlan, musicTracks: musikRes.musicTracks }
        } catch {
          /* Bei fehlender Supabase-Bibliothek greift automatisch der lokale Ambient-Fallback pro Kapitel */
        }
      }
      const projectDir = safeDuelProjectDir(body.projectId || renderPlan.projectId)
      const { dateiname } = await starteStockDuelRender(renderPlan, projectDir)
      const youtubeMetaTxt = formatDuelYoutubeMetaTxt(renderPlan)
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
