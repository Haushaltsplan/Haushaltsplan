/**
 * POST JSON:
 *  - aktion = 'kapitel': generiert genau ein Duel-Kapitel (`chapterId`)
 *  - aktion = 'chat':    schreibt genau ein Kapitel nach Anweisung (`chapter`, `instruction`) um
 *  - aktion = 'alle' (Standard): generiert alle 7 Kapitel auf einmal
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { recalculateAndGroundDuel } from '@/lib/youtube/duel/duel-math'
import {
  generiereDuelEinzelKapitel,
  generiereDuelVideoPlan,
  schreibeDuelKapitelPerChatUm,
} from '@/lib/youtube/duel/duel-script-server'
import type { DuelChapterPlan, DuelComparisonData, DuelKapitelId } from '@/lib/youtube/duel/duel-types'
import { pruefeDuelKapitel, pruefeDuelVideoPlan } from '@/lib/youtube/duel/duel-validator'
import { safeDuelProjectDir } from '@/lib/youtube/duel/duel-voice-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 240

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: {
      aktion?: 'kapitel' | 'chat' | 'alle'
      projectId?: string
      comparison?: DuelComparisonData
      chapterId?: DuelKapitelId
      chapter?: DuelChapterPlan
      instruction?: string
      openLoopQuestion?: string
      customAngle?: string
      previousChapterEnding?: string
    }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }
    if (!body.comparison?.companyA?.ticker || !body.comparison?.companyB?.ticker) {
      return { ok: false as const, fehler: 'DuelComparisonData fehlt.' }
    }

    try {
      const cleanComparison = recalculateAndGroundDuel(body.comparison)
      const aktion = body.aktion ?? 'alle'

      if (aktion === 'kapitel') {
        if (!body.chapterId) {
          return { ok: false as const, fehler: 'chapterId fehlt.' }
        }
        const res = await generiereDuelEinzelKapitel({
          comparison: cleanComparison,
          chapterId: body.chapterId,
          openLoopQuestion: body.openLoopQuestion,
          customAngle: body.customAngle,
          previousChapterEnding: body.previousChapterEnding,
        })
        const validation = pruefeDuelKapitel(res.chapter, cleanComparison.facts)
        return { ok: true as const, chapter: res.chapter, openLoopQuestion: res.openLoopQuestion, validation }
      }

      if (aktion === 'chat') {
        if (!body.chapter?.id || !body.instruction?.trim()) {
          return { ok: false as const, fehler: 'chapter oder instruction fehlt.' }
        }
        const chapter = await schreibeDuelKapitelPerChatUm({
          comparison: cleanComparison,
          chapter: body.chapter,
          instruction: body.instruction,
          openLoopQuestion: body.openLoopQuestion,
        })
        const validation = pruefeDuelKapitel(chapter, cleanComparison.facts)
        return { ok: true as const, chapter, validation }
      }

      const projectId =
        body.projectId?.trim() ||
        `${cleanComparison.companyA.ticker}-VS-${cleanComparison.companyB.ticker}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}`

      const plan = await generiereDuelVideoPlan({
        projectId,
        comparison: cleanComparison,
        customAngle: body.customAngle,
      })
      const validation = pruefeDuelVideoPlan(plan)

      try {
        const dir = safeDuelProjectDir(projectId)
        await fs.mkdir(dir, { recursive: true })
        await fs.writeFile(path.join(dir, 'duel-plan.json'), JSON.stringify(plan, null, 2), 'utf8')
      } catch {
        /* auf Vercel read-only -> unkritisch */
      }

      return { ok: true as const, plan, validation }
    } catch (e) {
      return {
        ok: false as const,
        fehler: e instanceof Error ? e.message : 'Duel-Skript-Erstellung fehlgeschlagen.',
      }
    }
  })

  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
