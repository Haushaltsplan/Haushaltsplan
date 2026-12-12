/**
 * POST JSON { comparison: DuelComparisonData }
 * Führt die vergleichende, anti-inflationäre Head-to-Head-Moat-Kalibrierung (Gemini Pro)
 * auf dem aktuellen DuelComparisonData frisch neu aus und aktualisiert Scorecard & Faktenblatt.
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { recalculateAndGroundDuel } from '@/lib/youtube/duel/duel-math'
import { evaluateComparativeDuelMoat } from '@/lib/youtube/duel/duel-moat-server'
import type { DuelComparisonData } from '@/lib/youtube/duel/duel-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: { comparison?: DuelComparisonData }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }
    const cmp = body.comparison
    if (!cmp?.companyA?.ticker || !cmp?.companyB?.ticker) {
      return { ok: false as const, fehler: 'DuelComparisonData fehlt.' }
    }

    try {
      const moatCmp = await evaluateComparativeDuelMoat({
        companyA: cmp.companyA,
        companyB: cmp.companyB,
        directives: cmp.directives,
      })
      const updatedRaw: DuelComparisonData = {
        ...cmp,
        moatCalibrationNote: moatCmp.calibrationNote,
        companyA: {
          ...cmp.companyA,
          moat: {
            ...cmp.companyA.moat,
            pillars: moatCmp.pillarsA,
          },
        },
        companyB: {
          ...cmp.companyB,
          moat: {
            ...cmp.companyB.moat,
            pillars: moatCmp.pillarsB,
          },
        },
      }
      const comparison = recalculateAndGroundDuel(updatedRaw)
      return { ok: true as const, comparison }
    } catch (e) {
      return {
        ok: false as const,
        fehler: e instanceof Error ? e.message : 'Moat-Kalibrierung fehlgeschlagen.',
      }
    }
  })

  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
