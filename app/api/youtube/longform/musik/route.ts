/**
 * Ein Schritt pro Aufruf. Das Studio/der Worker ruft so lange auf, bis offen 0 ist.
 * Im Standard-Spar-Modus weist der erste Aufruf bereits alle vorhandenen Bibliothek-Tracks ($0) zu.
 * POST { id, abschnittId?, forceAktiv?, erzwingen? }
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { ladeProjekt, mitUrls, speichereProjekt } from '@/lib/youtube/longform/longform-db-server'
import {
  aktuellerMusikModus,
  erzeugeNaechstesBett,
  offeneMusikAbschnitte,
} from '@/lib/youtube/longform/longform-musik-bett'
import { fuegeMusikStueckeZusammen } from '@/lib/youtube/longform/longform-musik-logik'
import { LONGFORM_ABSCHNITTE, type LongformAbschnittId, type LongformProjektZustand } from '@/lib/youtube/longform/longform-types'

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

    const rohAbschnitt = typeof body.abschnittId === 'string' ? body.abschnittId : null
    if (rohAbschnitt && !(LONGFORM_ABSCHNITTE as readonly string[]).includes(rohAbschnitt)) {
      return { ok: false as const, fehler: 'Unbekannter Abschnitt.' }
    }
    const abschnittId = rohAbschnitt ? (rohAbschnitt as LongformAbschnittId) : undefined
    const forceAktiv = body.forceAktiv === true
    const erzwingen = body.erzwingen === true

    const hatStuecke = Object.keys(z.musikStuecke ?? {}).length > 0
    if (!z.musik.aktiv && hatStuecke && !forceAktiv && !abschnittId && !erzwingen) {
      return { ok: true as const, zustand: await mitUrls(z), offen: 0, erzeugtFuer: null }
    }
    if (!z.musik.aktiv) z = { ...z, musik: { ...z.musik, aktiv: true } }

    const modus = aktuellerMusikModus()
    try {
      const erzeugt = await erzeugeNaechstesBett(id, z, { abschnittId, erzwingen, modus })
      if (!erzeugt) {
        return { ok: true as const, zustand: await mitUrls(z), offen: 0, erzeugtFuer: null }
      }
      // Race-Condition-Fix: aktuellen DB-Stand unmittelbar vor dem Speichern laden
      // und alle zugewiesenen/erzeugten Bibliothek- oder Einzel-Betten sauber mergen.
      const aktuell = await ladeProjekt(id)
      const basis = aktuell?.zustand ?? erzeugt.zustand
      const musikStuecke = fuegeMusikStueckeZusammen(basis.musikStuecke, erzeugt.zustand.musikStuecke)
      const gespeichert: LongformProjektZustand = {
        ...basis,
        musik: { ...basis.musik, aktiv: true },
        musikStuecke,
      }
      await speichereProjekt(id, gespeichert)
      const offen = offeneMusikAbschnitte(gespeichert, modus).length
      return {
        ok: true as const,
        zustand: await mitUrls(gespeichert),
        offen,
        erzeugtFuer: erzeugt.erzeugtFuer,
      }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Musik fehlgeschlagen.' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
