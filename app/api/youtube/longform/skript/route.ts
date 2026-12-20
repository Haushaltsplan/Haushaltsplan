/**
 * POST { id, aktion }:
 * - leitfrage: eine Leitfrage ohne gerenderten Foto-Hook (Video startet beim Chart)
 * - kapitel: einzelnes Kapitel schreiben
 * - pruefen: Prüfung erneut laufen lassen
 * - chat { abschnittId, satzId?, anweisung }: Abschnitt oder Satz nach Anweisung umschreiben
 */
import { NextResponse } from 'next/server'
import { jsonMitOwner } from '@/lib/request-owner'
import { ladeProjekt, ladeVerlauf, mitUrls, speichereProjekt } from '@/lib/youtube/longform/longform-db-server'
import { fuegeMusikStueckeZusammen } from '@/lib/youtube/longform/longform-musik-logik'
import { ergaenzeKapitelAusExport, erneuereChart10k, ladeDokumente, ladeOderErzeugeQuellenDigest } from '@/lib/youtube/longform/longform-projekt-server'
import { pruefeSkript } from '@/lib/youtube/longform/longform-pruefung'
import { moatTexteEnglisch } from '@/lib/youtube/longform/longform-moat-en-server'
import { erzeugeLeitfrage, erzeugeSkript, haengeLikeAnMoat, haengeSchlussAn, kapitelMitDokumenten, logosFuerKonkurrenten, pruefeBehauptungen, setzeFazit, ueberarbeite } from '@/lib/youtube/longform/longform-skript-server'
import {
  LONGFORM_ABSCHNITTE,
  LONGFORM_AKTIVE_ABSCHNITTE,
  type LongformAbschnittId,
  type LongformProjektZustand,
  type LongformSkript,
} from '@/lib/youtube/longform/longform-types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

function mitBehauptungen(skript: LongformSkript, probleme: Record<string, string>, nur?: LongformAbschnittId): LongformSkript {
  return {
    ...skript,
    abschnitte: skript.abschnitte.map((a) => ({
      ...a,
      saetze: a.saetze.map((s) => {
        if (nur && a.id !== nur) return s
        const ohne = (s.hinweise ?? []).filter((h) => h.art !== 'behauptung')
        const p = probleme[s.id]
        return { ...s, hinweise: p ? [...ohne, { art: 'behauptung' as const, text: p }] : ohne }
      }),
    })),
  }
}

/** Stimmen gelöschter Sätze fliegen raus, damit das Projekt nicht wächst. */
function aufraeumen(z: LongformProjektZustand): LongformProjektZustand {
  const ids = new Set(z.skript?.abschnitte.flatMap((a) => a.saetze.map((s) => s.id)) ?? [])
  return {
    ...z,
    stimme: { ...z.stimme, saetze: Object.fromEntries(Object.entries(z.stimme.saetze).filter(([k]) => ids.has(k))) },
    bilder: Object.fromEntries(Object.entries(z.bilder).filter(([k]) => ids.has(k))),
  }
}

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
    let z = p.zustand
    if (typeof body.thema === 'string') z = { ...z, thema: body.thema }
    if (typeof body.hookHinweis === 'string') z = { ...z, hookHinweis: body.hookHinweis.slice(0, 2000) }
    if (body.denkstufe === 'low' || body.denkstufe === 'medium' || body.denkstufe === 'high') z = { ...z, denkstufe: body.denkstufe }

    try {
      const verlauf = await ladeVerlauf(id)
      const frueher = verlauf.flatMap((v) => v.kernphrasen)
      const ctx = { faktenblatt: z.faktenblatt, frueher }

      switch (body.aktion) {
        case 'leitfrage':
        case 'hooks': {
          const faktenblatt = await moatTexteEnglisch(z.faktenblatt).catch(() => z.faktenblatt)
          z = { ...z, faktenblatt }
          if (z.quellen.length) z = await ladeOderErzeugeQuellenDigest(z)
          const hook = await erzeugeLeitfrage({
            zustand: z,
            fruehereLeitfragen: verlauf.map((v) => v.leitfrage).filter((x): x is string => Boolean(x)),
            dokumente: z.quellenDigest?.text ? [] : await ladeDokumente(z),
          })
          const skript: LongformSkript = {
            leitfrage: hook.leitfrage,
            hookTyp: hook.typ,
            abschnitte: (z.skript?.abschnitte ?? []).filter((a) => a.id !== 'hook'),
            kernphrasen: z.skript?.kernphrasen ?? [],
          }
          z = aufraeumen({
            ...z,
            hooks: [hook],
            gewaehlterHook: 0,
            skript,
            aktivesKapitel: z.aktivesKapitel && (LONGFORM_AKTIVE_ABSCHNITTE as readonly string[]).includes(z.aktivesKapitel)
              ? z.aktivesKapitel
              : LONGFORM_AKTIVE_ABSCHNITTE[0] ?? null,
          })
          break
        }
        case 'chart10k-neu': {
          z = await erneuereChart10k(id, z)
          break
        }
        case 'kapitel': {
          const abschnittId = String(body.abschnittId) as LongformAbschnittId
          if (!(LONGFORM_AKTIVE_ABSCHNITTE as readonly string[]).includes(abschnittId)) {
            return { ok: false as const, fehler: abschnittId === 'hook' ? 'Der Foto-Hook entfällt — der Film startet beim Chart.' : 'Unbekannter Abschnitt.' }
          }
          const idx = z.gewaehlterHook
          const hook = idx != null ? z.hooks?.[idx] : null
          if (!hook) return { ok: false as const, fehler: 'Bitte zuerst eine Leitfrage erzeugen.' }
          z = await ergaenzeKapitelAusExport(id, z)
          if (abschnittId === 'geschaeft' || abschnittId === 'burggraben' || abschnittId === 'fazit') {
            z = { ...z, faktenblatt: await moatTexteEnglisch(z.faktenblatt).catch(() => z.faktenblatt) }
          }
          const kontext = { faktenblatt: z.faktenblatt, frueher }
          if (z.quellen.length && kapitelMitDokumenten(abschnittId)) {
            z = await ladeOderErzeugeQuellenDigest(z)
          }
          const dokumente = !z.quellenDigest?.text && kapitelMitDokumenten(abschnittId) ? await ladeDokumente(z) : []
          const teil = await erzeugeSkript({ zustand: z, hook, dokumente, nur: abschnittId })
          const stueck = teil.abschnitte[0]
          if (!stueck?.saetze.length) return { ok: false as const, fehler: 'Das Kapitel ist leer.' }
          const bisher = (z.skript?.abschnitte ?? []).filter((a) => a.id !== abschnittId)
          let abschnitte = LONGFORM_ABSCHNITTE.flatMap((kapitel) => {
            if (kapitel === abschnittId) return [stueck]
            const alt = bisher.find((a) => a.id === kapitel)
            return alt ? [alt] : []
          })
          if (abschnittId === 'fazit') {
            setzeFazit(abschnitte, z.faktenblatt)
            haengeSchlussAn(abschnitte, z.faktenblatt, z.investiert)
          }
          let skript = pruefeSkript(
            { leitfrage: z.skript?.leitfrage ?? hook.leitfrage, hookTyp: z.skript?.hookTyp ?? hook.typ, abschnitte, kernphrasen: teil.kernphrasen },
            kontext,
          )
          const probleme = await pruefeBehauptungen({ zustand: z, skript, dokumente, nur: abschnittId }).catch(() => ({}))
          skript = mitBehauptungen(skript, probleme, abschnittId)
          z = aufraeumen({ ...z, skript })
          break
        }
        case 'pruefen': {
          const baseSkript = z.skript
          if (!baseSkript) return { ok: false as const, fehler: 'Noch kein Skript.' }
          if (z.quellen.length) z = await ladeOderErzeugeQuellenDigest(z)
          let skript = pruefeSkript(baseSkript, ctx)
          const probleme = await pruefeBehauptungen({
            zustand: z,
            skript,
            dokumente: z.quellenDigest?.text ? [] : await ladeDokumente(z),
          })
          skript = mitBehauptungen(skript, probleme)
          z = { ...z, skript }
          break
        }
        case 'chat': {
          const baseSkript = z.skript
          if (!baseSkript) return { ok: false as const, fehler: 'Noch kein Skript.' }
          const abschnittId = String(body.abschnittId) as LongformAbschnittId
          if (!(LONGFORM_ABSCHNITTE as readonly string[]).includes(abschnittId)) return { ok: false as const, fehler: 'Unbekannter Abschnitt.' }
          const satzId = typeof body.satzId === 'string' && body.satzId ? body.satzId : null
          const anweisung = String(body.anweisung ?? '').trim()
          if (anweisung.length < 3) return { ok: false as const, fehler: 'Anweisung fehlt.' }
          if (!satzId && z.quellen.length && kapitelMitDokumenten(abschnittId)) {
            z = await ladeOderErzeugeQuellenDigest(z)
          }
          const neu = await ueberarbeite({
            zustand: z,
            skript: baseSkript,
            abschnittId,
            satzId,
            anweisung,
            dokumente: z.quellenDigest?.text || satzId || !kapitelMitDokumenten(abschnittId) ? [] : await ladeDokumente(z),
          })
          const abschnitte = baseSkript.abschnitte.map((a) => {
            if (a.id !== abschnittId) return a
            if (!satzId) return { ...a, saetze: neu }
            const i = a.saetze.findIndex((s) => s.id === satzId)
            return { ...a, saetze: [...a.saetze.slice(0, i), ...neu, ...a.saetze.slice(i + 1)] }
          })
          haengeSchlussAn(abschnitte, z.faktenblatt, z.investiert)
          await logosFuerKonkurrenten(abschnitte)
          z = aufraeumen({ ...z, skript: pruefeSkript({ ...baseSkript, abschnitte }, ctx) })
          break
        }
        default:
          return { ok: false as const, fehler: 'Unbekannte Aktion.' }
      }
      if (z.skript) haengeLikeAnMoat(z.skript.abschnitte)
      const aktuell = await ladeProjekt(id)
      if (aktuell) {
        z = {
          ...z,
          musik: aktuell.zustand.musik,
          musikStuecke: fuegeMusikStueckeZusammen(z.musikStuecke, aktuell.zustand.musikStuecke),
        }
      }
      await speichereProjekt(id, z)
      return { ok: true as const, zustand: await mitUrls(z) }
    } catch (e) {
      return { ok: false as const, fehler: e instanceof Error ? e.message : 'Skript fehlgeschlagen.' }
    }
  })
  if (out instanceof NextResponse) return out
  return NextResponse.json(out, { status: out.ok ? 200 : 400 })
}
