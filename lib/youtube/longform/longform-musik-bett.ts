/**
 * Ein instrumentales Bett pro Long-Form-Abschnitt, aus dem gesprochenen Text.
 * Cache liegt im Bucket youtube-longform, nicht unter public/.
 */
import 'server-only'

import { createHash } from 'node:crypto'
import { ABSCHNITT_STIMMUNG, type LongformMusikStimmung } from '@/lib/youtube/longform/longform-musik'
import { ladeHerunter, ladeHoch, projektPfad } from '@/lib/youtube/longform/longform-db-server'
import type { LongformAbschnitt, LongformMusikStueck, LongformProjektZustand } from '@/lib/youtube/longform/longform-types'

const MIN_MS = 10_000
const MAX_MS = 300_000
const MIN_BYTES = 20_000

const STIMMUNG_EN: Record<LongformMusikStimmung, string> = {
  spannung: 'restrained tension',
  treibend: 'a forward pulse',
  nachdenklich: 'thoughtful and unhurried',
  warm: 'warm and steady',
  ernst: 'serious and low',
}

function klemme(ms: number): number {
  return Math.round(Math.min(MAX_MS, Math.max(MIN_MS, ms)))
}

function satzMs(z: LongformProjektZustand, text: string, satzId: string): number {
  const st = z.stimme.saetze[satzId]
  const takes = st?.takes ?? []
  const take = takes.find((t) => t.id === st?.aktiv) ?? takes[takes.length - 1]
  if (take && take.dauerMs > 0) return take.dauerMs
  const woerter = text.trim().split(/\s+/).filter(Boolean).length
  return Math.round((woerter / 2.6) * 1000 + 180)
}

export function abschnittLaengeMs(z: LongformProjektZustand, abschnitt: LongformAbschnitt): number {
  return klemme(abschnitt.saetze.reduce((summe, s) => summe + satzMs(z, s.text, s.id), 0))
}

export function musikPrompt(z: LongformProjektZustand, abschnitt: LongformAbschnitt): string {
  const stimmung = ABSCHNITT_STIMMUNG[abschnitt.id].map((s) => STIMMUNG_EN[s]).join(', ')
  const erzählt = abschnitt.saetze
    .map((s) => s.text.trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 900)
  const geschaeftExtra =
    abschnitt.id === 'geschaeft'
      ? 'Explanatory chapter: soft clear pulse, warm and steady, teaching pace. No trailer drama, no tension stabs, no dark drones, no cinematic hits. Space for concrete business examples under a calm narrator.'
      : ''
  return [
    'Instrumental underscore for a finance documentary.',
    `Mood: ${stimmung}.`,
    geschaeftExtra,
    'No vocals, no lyrics, no sung words, no drops, no voiceover.',
    'Leave clear room for a spoken narrator.',
    `The chapter that is spoken over this bed: ${erzählt}`,
  ]
    .filter(Boolean)
    .join(' ')
}

export function musikFingerprint(prompt: string, ms: number): string {
  return createHash('sha1').update(`${ms}\n${prompt}`).digest('hex').slice(0, 16)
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
    signal: AbortSignal.timeout(90_000),
  })
  if (!res.ok) throw new Error(`Eleven Music ${res.status}: ${(await res.text()).slice(0, 280)}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (bytes.length < MIN_BYTES) throw new Error('Eleven Music lieferte eine zu kleine Datei.')
  return bytes
}

/** Ein fehlendes oder veraltetes Bett. null, wenn jeder Abschnitt zum aktuellen Text passt. */
export async function erzeugeNaechstesBett(
  projektId: string,
  z: LongformProjektZustand,
): Promise<{ zustand: LongformProjektZustand; offen: number } | null> {
  const abschnitte = z.skript?.abschnitte.filter((a) => a.saetze.some((s) => s.text.trim())) ?? []
  if (!abschnitte.length) return null
  const stuecke = { ...(z.musikStuecke ?? {}) }
  const offen = abschnitte.filter((a) => {
    const ms = abschnittLaengeMs(z, a)
    const fp = musikFingerprint(musikPrompt(z, a), ms)
    return stuecke[a.id]?.fp !== fp
  })
  const naechstes = offen[0]
  if (!naechstes) return { zustand: z, offen: 0 }

  const prompt = musikPrompt(z, naechstes)
  const ms = abschnittLaengeMs(z, naechstes)
  const fp = musikFingerprint(prompt, ms)
  const pfad = projektPfad(projektId, 'musik', `${naechstes.id}-${fp}.mp3`)
  const vorhanden = await ladeHerunter(pfad)
  if (!vorhanden || vorhanden.length < MIN_BYTES) {
    const key = process.env.ELEVENLABS_MUSIC_API_KEY?.trim() || process.env.ELEVENLABS_API_KEY?.trim()
    if (!key) throw new Error('ELEVENLABS_API_KEY fehlt.')
    const bytes = await erzeuge(key, prompt, ms)
    await ladeHoch(pfad, bytes, 'audio/mpeg')
  }
  const stueck: LongformMusikStueck = { pfad, fp }
  return {
    zustand: { ...z, musikStuecke: { ...stuecke, [naechstes.id]: stueck } },
    offen: Math.max(0, offen.length - 1),
  }
}
