/**
 * Instrumentale Musikbetten fürs Longform.
 * Standard („Spar-Modus“): geteilte ElevenLabs-Stimmungs-Bibliothek (`<owner>/musik-bibliothek/<trackId>.mp3`),
 * einmalig per ElevenLabs erzeugt und ab Video #2 für $0,00 wiederverwendet.
 * Optional per Env `LONGFORM_MUSIK_MODUS=individuell`: eigenes Bett pro Kapitel & Skript.
 */
import 'server-only'

import { requireOwnerUserId } from '@/lib/request-owner'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
import { ladeHerunter, ladeHoch, LONGFORM_BUCKET, projektPfad } from '@/lib/youtube/longform/longform-db-server'
import {
  bibliothekFingerprint,
  bibliothekSpeicherPfad,
  planeBibliothekFuerAbschnitte,
} from '@/lib/youtube/longform/longform-musik-bibliothek'
import {
  abschnittLaengeMs,
  musikFingerprint,
  musikPrompt,
  offeneMusikAbschnitte,
  waehleNaechstenMusikAbschnitt,
  type LongformMusikModus,
} from '@/lib/youtube/longform/longform-musik-logik'
import type { LongformAbschnittId, LongformMusikStueck, LongformProjektZustand } from '@/lib/youtube/longform/longform-types'

export {
  abschnittLaengeMs,
  musikFingerprint,
  musikPrompt,
  offeneMusikAbschnitte,
  waehleNaechstenMusikAbschnitt,
  type LongformMusikModus,
}

const MIN_BYTES = 20_000

export function aktuellerMusikModus(): LongformMusikModus {
  return process.env.LONGFORM_MUSIK_MODUS?.trim().toLowerCase() === 'individuell' ? 'individuell' : 'bibliothek'
}

async function erzeuge(key: string, prompt: string, ms: number): Promise<Buffer> {
  const res = await fetch('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128', {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      music_length_ms: ms,
      model_id: 'music_v1',
      force_instrumental: true,
    }),
    signal: AbortSignal.timeout(180_000),
  })
  if (!res.ok) throw new Error(`Eleven Music ${res.status}: ${(await res.text()).slice(0, 280)}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (bytes.length < MIN_BYTES) throw new Error('Eleven Music lieferte eine zu kleine Datei.')
  return bytes
}

async function vorhandeneBibliothekDateien(owner: string): Promise<Set<string>> {
  const out = new Set<string>()
  const { data, error } = await createSupabaseAdmin()
    .storage.from(LONGFORM_BUCKET)
    .list(`${owner}/musik-bibliothek`, { limit: 100 })
  if (error || !data) return out
  for (const d of data as { name: string; metadata?: { size?: number } | null }[]) {
    if (!d.name.endsWith('.mp3')) continue
    const size = d.metadata?.size
    if (size != null && size < MIN_BYTES) continue
    out.add(d.name)
  }
  return out
}

async function erzeugeBibliothekBett(
  z: LongformProjektZustand,
  opts?: { abschnittId?: LongformAbschnittId; erzwingen?: boolean },
): Promise<{
  zustand: LongformProjektZustand
  offen: number
  erzeugtFuer: LongformAbschnittId | null
  stueck: LongformMusikStueck | null
} | null> {
  const abschnitte = z.skript?.abschnitte.filter((a) => a.saetze.some((s) => s.text.trim())) ?? []
  if (!abschnitte.length) return null

  const owner = requireOwnerUserId()
  const plan = planeBibliothekFuerAbschnitte(
    abschnitte.map((a) => a.id),
    z.varianten.kameraSeed,
  )
  const stuecke: Partial<Record<LongformAbschnittId, LongformMusikStueck>> = { ...(z.musikStuecke ?? {}) }
  const vorhandene = opts?.erzwingen ? new Set<string>() : await vorhandeneBibliothekDateien(owner)

  let ersterZugewiesener: LongformAbschnittId | null = null
  let erstesStueck: LongformMusikStueck | null = null

  if (!opts?.erzwingen) {
    for (const a of abschnitte) {
      if (stuecke[a.id]?.pfad) continue
      const track = plan[a.id]
      if (!track || !vorhandene.has(`${track.id}.mp3`)) continue
      const pfad = bibliothekSpeicherPfad(owner, track.id)
      const stueck: LongformMusikStueck = { pfad, fp: bibliothekFingerprint(track.id) }
      stuecke[a.id] = stueck
      if (!ersterZugewiesener) {
        ersterZugewiesener = a.id
        erstesStueck = stueck
      }
    }
  }

  let zustandMitCache: LongformProjektZustand = { ...z, musikStuecke: stuecke }
  const restOffen = offeneMusikAbschnitte(zustandMitCache, 'bibliothek')

  if (opts?.abschnittId && !opts.erzwingen && stuecke[opts.abschnittId]?.pfad) {
    return {
      zustand: zustandMitCache,
      offen: restOffen.length,
      erzeugtFuer: opts.abschnittId,
      stueck: stuecke[opts.abschnittId] ?? null,
    }
  }

  if (restOffen.length === 0 && !opts?.erzwingen) {
    return {
      zustand: zustandMitCache,
      offen: 0,
      erzeugtFuer: ersterZugewiesener,
      stueck: erstesStueck,
    }
  }

  const ziel = opts?.abschnittId
    ? (abschnitte.find((a) => a.id === opts.abschnittId) ?? null)
    : (restOffen[0] ?? (opts?.erzwingen ? abschnitte[0] ?? null : null))
  if (!ziel) {
    return { zustand: zustandMitCache, offen: restOffen.length, erzeugtFuer: null, stueck: null }
  }

  const track = plan[ziel.id]
  if (!track) {
    return { zustand: zustandMitCache, offen: restOffen.length, erzeugtFuer: null, stueck: null }
  }

  const pfad = bibliothekSpeicherPfad(owner, track.id)
  const schonDa = opts?.erzwingen ? null : await ladeHerunter(pfad)
  if (!schonDa || schonDa.length < MIN_BYTES) {
    const key = process.env.ELEVENLABS_MUSIC_API_KEY?.trim() || process.env.ELEVENLABS_API_KEY?.trim()
    if (!key) throw new Error('ELEVENLABS_API_KEY fehlt.')
    const bytes = await erzeuge(key, track.prompt, track.sekunden * 1000)
    await ladeHoch(pfad, bytes, 'audio/mpeg')
  }

  const stueck: LongformMusikStueck = { pfad, fp: bibliothekFingerprint(track.id) }
  stuecke[ziel.id] = stueck
  for (const a of restOffen) {
    if (!stuecke[a.id]?.pfad && plan[a.id]?.id === track.id) {
      stuecke[a.id] = stueck
    }
  }

  zustandMitCache = { ...z, musikStuecke: stuecke }
  return {
    zustand: zustandMitCache,
    offen: offeneMusikAbschnitte(zustandMitCache, 'bibliothek').length,
    erzeugtFuer: ziel.id,
    stueck,
  }
}

/** Ein fehlendes oder veraltetes Bett (bzw. sofortige Zuweisung aus der Bibliothek). */
export async function erzeugeNaechstesBett(
  projektId: string,
  z: LongformProjektZustand,
  opts?: { abschnittId?: LongformAbschnittId; erzwingen?: boolean; modus?: LongformMusikModus },
): Promise<{
  zustand: LongformProjektZustand
  offen: number
  erzeugtFuer: LongformAbschnittId | null
  stueck: LongformMusikStueck | null
} | null> {
  const modus = opts?.modus ?? aktuellerMusikModus()
  if (modus === 'bibliothek') {
    return erzeugeBibliothekBett(z, opts)
  }

  const abschnitte = z.skript?.abschnitte.filter((a) => a.saetze.some((s) => s.text.trim())) ?? []
  if (!abschnitte.length) return null

  const stuecke = { ...(z.musikStuecke ?? {}) }
  const { ziel, offenGesamt, offenNachZiel } = waehleNaechstenMusikAbschnitt(z, { ...opts, modus: 'individuell' })
  if (!ziel) return { zustand: z, offen: offenGesamt, erzeugtFuer: null, stueck: null }

  const prompt = musikPrompt(z, ziel)
  const ms = abschnittLaengeMs(z, ziel)
  const fp = musikFingerprint(prompt, ms)
  const pfad = projektPfad(projektId, 'musik', `${ziel.id}-${fp}.mp3`)
  const vorhanden = opts?.erzwingen ? null : await ladeHerunter(pfad)
  if (!vorhanden || vorhanden.length < MIN_BYTES) {
    const key = process.env.ELEVENLABS_MUSIC_API_KEY?.trim() || process.env.ELEVENLABS_API_KEY?.trim()
    if (!key) throw new Error('ELEVENLABS_API_KEY fehlt.')
    const bytes = await erzeuge(key, prompt, ms)
    await ladeHoch(pfad, bytes, 'audio/mpeg')
  }
  const stueck: LongformMusikStueck = { pfad, fp }
  return {
    zustand: { ...z, musikStuecke: { ...stuecke, [ziel.id]: stueck } },
    offen: offenNachZiel,
    erzeugtFuer: ziel.id,
    stueck,
  }
}
