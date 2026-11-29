/**
 * Ein Abschnitt pro Aufruf. Das Studio ruft so lange auf, bis offen 0 ist.
 * POST { id }
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { ladeProjekt, mitUrls, speichereProjekt } from '@/lib/youtube/longform/longform-db-server'
import { erzeugeNaechstesBett } from '@/lib/youtube/longform/longform-musik-bett'
import type { LongformProjektZustand } from '@/lib/youtube/longform/longform-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function POST(req: Request) {
  const out = await jsonMitOwner(req, async () => {
    let body: Record<string, unknown>
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      return { ok: false as const, fehler: 'Kein gültiges JSON.' }
    }
    const id = typeof body.id === 'string' ? body.id : ''
    const p = id ? await ladeProjekt(id) : null
    if (!p) return { ok: false as const, fehler: 'Projekt nicht gefunden.' }
    let z: LongformProjektZustand = p.zustand
    if (!z.skript?.abschnitte.some((a) => a.saetze.length)) return { ok: false as const, fehler: 'Noch kein Skript.' }

    const hatStuecke = Object.keys(z.musikStuecke ?? {}).length > 0
    if (!z.musik.aktiv && hatStuecke) return { ok: true as const, zustand: await mitUrls(z), offen: 0 }
    if (!z.musik.aktiv) z = { ...z, musik: { ...z.musik, aktiv: true } }

    try {
      const erzeugt = await erzeugeNaechstesBett(id, z)
      if (!erzeugt) return { ok: true as const, zustand: await mitUrls(z), offen: 0 }
      await speichereProjekt(id, erzeugt.zustand)
      return { ok: true as const, zustand: await mitUrls(erzeugt.zustand), offen: erzeugt.offen }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Musik fehlgeschlagen.' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
