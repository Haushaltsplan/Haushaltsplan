/**
 * POST JSON:
 *  - aktion = 'kapitel': generiert genau ein Earnings-Kapitel (`chapterId`)
 *  - aktion = 'chat':    schreibt genau ein Kapitel nach Anweisung (`chapter`, `instruction`) um
 *  - aktion = 'alle' (Standard): generiert alle 5 Kapitel auf einmal
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { recalculateAndGroundExtraction } from '@/lib/youtube/earnings/earnings-math'
import {
  generiereEarningsEinzelKapitel,
  generiereEarningsVideoPlan,
  schreibeEarningsKapitelUm,
} from '@/lib/youtube/earnings/earnings-script-server'
import type { EarningsChapterPlan, EarningsExtraction, EarningsKapitelId } from '@/lib/youtube/earnings/earnings-types'
import { pruefeEarningsKapitel, pruefeEarningsVideoPlan } from '@/lib/youtube/earnings/earnings-validator'
import { safeEarningsProjectDir } from '@/lib/youtube/earnings/earnings-voice-server'
import { findeMoatShortLogo } from '@/lib/youtube/moat-short-logo-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: {
      aktion?: 'kapitel' | 'chat' | 'alle'
      projectId?: string
      extraction?: EarningsExtraction
      chapterId?: EarningsKapitelId
      chapter?: EarningsChapterPlan
      instruction?: string
      owned?: boolean | null
      logoUrl?: string | null
      customAngle?: string
      previousChapterEnding?: string
    }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }
    if (!body.extraction?.ticker) {
      return { ok: false as const, fehler: 'Extrahierte Earnings-Daten fehlen.' }
    }

    try {
      const cleanExtraction = recalculateAndGroundExtraction(body.extraction)
      const aktion = body.aktion ?? 'alle'
      const excludeGm = Boolean(cleanExtraction.excludeGrossMargin || cleanExtraction.directives?.excludeGrossMargin)

      if (aktion === 'kapitel') {
        if (!body.chapterId) {
          return { ok: false as const, fehler: 'chapterId fehlt.' }
        }
        const [res, resolvedLogoUrl] = await Promise.all([
          generiereEarningsEinzelKapitel({
            extraction: cleanExtraction,
            chapterId: body.chapterId,
            owned: body.owned ?? null,
            customAngle: body.customAngle,
            previousChapterEnding: body.previousChapterEnding,
          }),
          body.logoUrl?.trim()
            ? Promise.resolve(body.logoUrl.trim())
            : findeMoatShortLogo({
                ticker: cleanExtraction.ticker,
                firmenname: cleanExtraction.companyName,
                isin: null,
                website: null,
                symbolYahoo: cleanExtraction.ticker,
              }).catch(() => null),
        ])
        const validation = pruefeEarningsKapitel(res.chapter, cleanExtraction.facts, excludeGm)
        return {
          ok: true as const,
          chapter: res.chapter,
          verdictHeadline: res.verdictHeadline,
          logoUrl: resolvedLogoUrl,
          validation,
        }
      }

      if (aktion === 'chat') {
        if (!body.chapter?.id || !body.instruction?.trim()) {
          return { ok: false as const, fehler: 'chapter oder instruction fehlt.' }
        }
        const chapter = await schreibeEarningsKapitelUm({
          extraction: cleanExtraction,
          chapter: body.chapter,
          instruction: body.instruction,
          owned: body.owned ?? null,
          customAngle: body.customAngle,
        })
        const validation = pruefeEarningsKapitel(chapter, cleanExtraction.facts, excludeGm)
        return { ok: true as const, chapter, validation }
      }

      const projectId =
        body.projectId?.trim() ||
        `${cleanExtraction.ticker}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}`

      const resolvedLogoUrl =
        body.logoUrl?.trim() ||
        (await findeMoatShortLogo({
          ticker: cleanExtraction.ticker,
          firmenname: cleanExtraction.companyName,
          isin: null,
          website: null,
          symbolYahoo: cleanExtraction.ticker,
        }).catch(() => null))

      const plan = await generiereEarningsVideoPlan({
        projectId,
        extraction: cleanExtraction,
        owned: body.owned ?? null,
        logoUrl: resolvedLogoUrl,
        customAngle: body.customAngle,
      })
      const validation = pruefeEarningsVideoPlan(plan)

      try {
        const dir = safeEarningsProjectDir(projectId)
        await fs.mkdir(dir, { recursive: true })
        await fs.writeFile(path.join(dir, 'earnings-plan.json'), JSON.stringify(plan, null, 2), 'utf8')
      } catch {
        /* auf Vercel read-only -> unkritisch */
      }

      return { ok: true as const, plan, validation }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Skript-Erstellung fehlgeschlagen.' }
    }
  })

  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
