/**
 * POST JSON { projectId?, extraction, owned? }
 * Re-berechnet alle abgeleiteten Werte deterministisch (falls der Nutzer im 30s-Check etwas korrigiert hat),
 * generiert das 4-Kapitel-Skript (900–1.150 Wörter) und validiert es.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { recalculateAndGroundExtraction } from '@/lib/youtube/earnings/earnings-math'
import { generiereEarningsVideoPlan } from '@/lib/youtube/earnings/earnings-script-server'
import type { EarningsExtraction } from '@/lib/youtube/earnings/earnings-types'
import { pruefeEarningsVideoPlan } from '@/lib/youtube/earnings/earnings-validator'
import { safeEarningsProjectDir } from '@/lib/youtube/earnings/earnings-voice-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 180

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: { projectId?: string; extraction?: EarningsExtraction; owned?: boolean | null }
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
      const projectId =
        body.projectId?.trim() ||
        `${cleanExtraction.ticker}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}`

      const plan = await generiereEarningsVideoPlan({
        projectId,
        extraction: cleanExtraction,
        owned: body.owned ?? null,
      })
      const validation = pruefeEarningsVideoPlan(plan)

      // Plan lokal ablegen, falls Dateisystem beschreibbar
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
