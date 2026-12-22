/**
 * GET: prüft ob ElevenLabs konfiguriert ist.
 * POST JSON { projectId, chapter, prevTtsText?, nextTtsText?, stability?, similarity?, force? }:
 *   vertont ein einzelnes Kapitel mit SHA-256 Hash-Caching und liefert audioBase64 + wordTimings.
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import type { EarningsChapterPlan } from '@/lib/youtube/earnings/earnings-types'
import { ladeGecachteEarningsStimmen, vertoneEarningsKapitelMitCache } from '@/lib/youtube/earnings/earnings-voice-server'
import { elevenLabsKonfiguriert } from '@/lib/youtube/moat-short-voice-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

export async function GET() {
  return NextResponse.json({ configured: elevenLabsKonfiguriert() })
}

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: {
      aktion?: string
      projectId?: string
      chapter?: EarningsChapterPlan
      chapters?: EarningsChapterPlan[]
      prevTtsText?: string
      nextTtsText?: string
      stability?: number
      similarity?: number
      atempo?: number
      hookTest?: boolean
      tickerMap?: Record<string, string>
      force?: boolean
    }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }

    if (body.aktion === 'restore') {
      if (!body.projectId || !Array.isArray(body.chapters)) {
        return { ok: false as const, fehler: 'projectId oder chapters fehlt.' }
      }
      try {
        const restored = await ladeGecachteEarningsStimmen({
          projectId: body.projectId,
          chapters: body.chapters,
        })
        return { ok: true as const, restored }
      } catch (e) {
        return { ok: false as const, fehler: e instanceof Error ? e.message : 'Stimmen konnten nicht geladen werden.' }
      }
    }

    if (!elevenLabsKonfiguriert()) {
      return { ok: false as const, fehler: 'ELEVENLABS_API_KEY oder ELEVENLABS_VOICE_ID fehlt in .env.local.' }
    }
    if (!body.projectId || !body.chapter?.scriptText) {
      return { ok: false as const, fehler: 'projectId oder Kapiteltext fehlt.' }
    }
    try {
      const res = await vertoneEarningsKapitelMitCache({
        projectId: body.projectId,
        chapter: body.chapter,
        prevTtsText: body.prevTtsText,
        nextTtsText: body.nextTtsText,
        stability: body.stability,
        similarity: body.similarity,
        atempo: body.atempo,
        hookTest: body.hookTest,
        tickerMap: body.tickerMap,
        force: body.force,
      })
      return { ok: true as const, ...res }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'ElevenLabs Vertonung fehlgeschlagen.' }
    }
  })

  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
