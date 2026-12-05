/**
 * Ein instrumentales Bett pro Long-Form-Abschnitt, aus dem gesprochenen Text.
 * Cache liegt im Bucket youtube-longform, nicht unter public/.
 */
import 'server-only'

import { ladeHerunter, ladeHoch, projektPfad } from '@/lib/youtube/longform/longform-db-server'
import {
  abschnittLaengeMs,
  musikFingerprint,
  musikPrompt,
  offeneMusikAbschnitte,
  waehleNaechstenMusikAbschnitt,
} from '@/lib/youtube/longform/longform-musik-logik'
import type { LongformAbschnittId, LongformMusikStueck, LongformProjektZustand } from '@/lib/youtube/longform/longform-types'

export { abschnittLaengeMs, musikFingerprint, musikPrompt, offeneMusikAbschnitte, waehleNaechstenMusikAbschnitt }

const MIN_BYTES = 20_000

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

/** Ein fehlendes oder veraltetes Bett. null, wenn noch kein Text vorliegt. */
export async function erzeugeNaechstesBett(
  projektId: string,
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

  const stuecke = { ...(z.musikStuecke ?? {}) }
  const { ziel, offenGesamt, offenNachZiel } = waehleNaechstenMusikAbschnitt(z, opts)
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
