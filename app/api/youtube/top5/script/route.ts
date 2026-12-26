import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { kritisiereTop5Skript } from '@/lib/youtube/top5/top5-critic-server'
import { generiereTop5Skript, schreibeTop5KapitelUm } from '@/lib/youtube/top5/top5-script-server'
import type { Top5KapitelId, Top5VideoPlan } from '@/lib/youtube/top5/top5-types'
import { pruefeTop5VideoPlan } from '@/lib/youtube/top5/top5-validator'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: Request) {
  return jsonMitOwner(req, async () => {
    try {
      const body = (await req.json().catch(() => ({}))) as {
        plan?: Top5VideoPlan
        customAngle?: string
        chapterId?: Top5KapitelId
        instruction?: string
        criticOnly?: boolean
      }
      if (!body.plan?.comparison?.stocks?.length) {
        return NextResponse.json({ ok: false, error: 'Ungültiger Top5VideoPlan.' }, { status: 400 })
      }

      // Agent 3: Pre-Voice-Critic on demand
      if (body.criticOnly) {
        const criticReport = await kritisiereTop5Skript(body.plan)
        const nextPlan: Top5VideoPlan = { ...body.plan, criticReport }
        return NextResponse.json({
          ok: true,
          plan: nextPlan,
          criticReport,
          validation: pruefeTop5VideoPlan(nextPlan),
        })
      }

      if (body.chapterId && body.instruction?.trim()) {
        const updatedChapter = await schreibeTop5KapitelUm(body.plan, body.chapterId, body.instruction)
        const nextPlan: Top5VideoPlan = {
          ...body.plan,
          updatedAt: new Date().toISOString(),
          chapters: body.plan.chapters.map((c) => (c.id === body.chapterId ? updatedChapter : c)),
          criticReport: null,
        }
        return NextResponse.json({
          ok: true,
          plan: nextPlan,
          chapter: updatedChapter,
          validation: pruefeTop5VideoPlan(nextPlan),
        })
      }

      const nextPlan = await generiereTop5Skript(body.plan, { customAngle: body.customAngle })
      // Automatischer Pre-Voice-Critic nach Voll-Generierung (fail-open, < $0.01)
      const criticReport = await kritisiereTop5Skript(nextPlan).catch(() => null)
      const withCritic: Top5VideoPlan = criticReport ? { ...nextPlan, criticReport } : nextPlan
      return NextResponse.json({
        ok: true,
        plan: withCritic,
        criticReport,
        validation: pruefeTop5VideoPlan(withCritic),
      })
    } catch (e) {
      return NextResponse.json(
        { ok: false, error: e instanceof Error ? e.message : 'Skript-Generierung fehlgeschlagen.' },
        { status: 500 },
      )
    }
  })
}
