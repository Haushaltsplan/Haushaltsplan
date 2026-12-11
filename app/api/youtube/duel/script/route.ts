/**
 * POST JSON { projectId?, comparison }
 * Re-berechnet alle abgeleiteten Werte deterministisch, generiert das 7-Kapitel-Duel-Skript
 * (1.950–2.150 Wörter) und validiert es.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { recalculateAndGroundDuel } from '@/lib/youtube/duel/duel-math'
import { generiereDuelVideoPlan } from '@/lib/youtube/duel/duel-script-server'
import type { DuelComparisonData } from '@/lib/youtube/duel/duel-types'
import { pruefeDuelVideoPlan } from '@/lib/youtube/duel/duel-validator'
import { safeDuelProjectDir } from '@/lib/youtube/duel/duel-voice-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 240

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: { projectId?: string; comparison?: DuelComparisonData }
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
      const projectId =
        body.projectId?.trim() ||
        `${cleanComparison.companyA.ticker}-VS-${cleanComparison.companyB.ticker}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}`

      const plan = await generiereDuelVideoPlan({
        projectId,
        comparison: cleanComparison,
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
