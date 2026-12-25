import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import {
  generiereTop5KapitelStimme,
  ladeGecachteTop5Stimmen,
} from '@/lib/youtube/top5/top5-voice-server'
import type { Top5ChapterPlan } from '@/lib/youtube/top5/top5-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const body = (await req.json().catch(() => ({}))) as {
        action?: 'restore' | 'generate'
        projectId?: string
        chapter?: Top5ChapterPlan
        chapters?: Top5ChapterPlan[]
        previousChapterText?: string
        nextChapterText?: string
        stability?: number
        similarity?: number
        tempo?: 1 | 1.1 | 1.12
        forceRegenerate?: boolean
        hookTestOnly?: boolean
      }
      if (!body.projectId?.trim()) {
        return NextResponse.json({ ok: false, error: 'projectId fehlt.' }, { status: 400 })
      }

      if (body.action === 'restore') {
        const cached = await ladeGecachteTop5Stimmen({
          projectId: body.projectId,
          chapters: Array.isArray(body.chapters) ? body.chapters : [],
        })
        return NextResponse.json({ ok: true, cached })
      }

      if (!body.chapter?.id) {
        return NextResponse.json({ ok: false, error: 'chapter fehlt.' }, { status: 400 })
      }

      const result = await generiereTop5KapitelStimme({
        projectId: body.projectId,
        chapter: body.chapter,
        previousChapterText: body.previousChapterText,
        nextChapterText: body.nextChapterText,
        stability: body.stability,
        similarity: body.similarity,
        tempo: body.tempo,
        forceRegenerate: body.forceRegenerate,
        hookTestOnly: body.hookTestOnly,
      })
      return NextResponse.json({ ok: true, ...result })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Stimmen-Generierung fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}
