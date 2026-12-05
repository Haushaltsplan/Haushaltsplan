/**
 * Reine Musik-Bett-Logik (Abschnittslänge, Prompt, SHA-1-Fingerprint, Auswahl offener Kapitel).
 * Ohne `server-only`, damit Server-Routen und Unit-Tests dieselbe Logik teilen.
 */
import { createHash } from 'node:crypto'
import { ABSCHNITT_STIMMUNG, type LongformMusikStimmung } from '@/lib/youtube/longform/longform-musik'
import type {
  LongformAbschnitt,
  LongformAbschnittId,
  LongformMusikStueck,
  LongformProjektZustand,
} from '@/lib/youtube/longform/longform-types'

export type LongformMusikModus = 'bibliothek' | 'individuell'

const MIN_MS = 10_000
const MAX_MS = 300_000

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
  const erzaehlt = abschnitt.saetze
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
    `The chapter that is spoken over this bed: ${erzaehlt}`,
  ]
    .filter(Boolean)
    .join(' ')
}

export function musikFingerprint(prompt: string, ms: number): string {
  return createHash('sha1').update(`${ms}\n${prompt}`).digest('hex').slice(0, 16)
}

export function offeneMusikAbschnitte(
  z: LongformProjektZustand,
  modus: LongformMusikModus = 'bibliothek',
): LongformAbschnitt[] {
  const abschnitte = z.skript?.abschnitte.filter((a) => a.saetze.some((s) => s.text.trim())) ?? []
  const stuecke = z.musikStuecke ?? {}
  if (modus === 'bibliothek') {
    return abschnitte.filter((a) => !stuecke[a.id]?.pfad)
  }
  return abschnitte.filter((a) => {
    const fp = musikFingerprint(musikPrompt(z, a), abschnittLaengeMs(z, a))
    return stuecke[a.id]?.fp !== fp
  })
}

export function waehleNaechstenMusikAbschnitt(
  z: LongformProjektZustand,
  opts?: { abschnittId?: LongformAbschnittId; erzwingen?: boolean; modus?: LongformMusikModus },
): { ziel: LongformAbschnitt | null; offenGesamt: number; offenNachZiel: number } {
  const abschnitte = z.skript?.abschnitte.filter((a) => a.saetze.some((s) => s.text.trim())) ?? []
  const modus = opts?.modus ?? 'bibliothek'
  const offen = offeneMusikAbschnitte(z, modus)
  if (!abschnitte.length) return { ziel: null, offenGesamt: 0, offenNachZiel: 0 }

  if (opts?.abschnittId) {
    const kandidat = abschnitte.find((a) => a.id === opts.abschnittId) ?? null
    if (!kandidat) return { ziel: null, offenGesamt: offen.length, offenNachZiel: offen.length }
    const istOffen = offen.some((a) => a.id === kandidat.id)
    if (!istOffen && !opts.erzwingen) {
      return { ziel: null, offenGesamt: offen.length, offenNachZiel: offen.length }
    }
    const offenNachZiel = offen.filter((a) => a.id !== kandidat.id).length
    return { ziel: kandidat, offenGesamt: offen.length, offenNachZiel }
  }

  if (opts?.erzwingen && !offen.length) {
    const erster = abschnitte[0] ?? null
    return { ziel: erster, offenGesamt: offen.length, offenNachZiel: 0 }
  }

  const ziel = offen[0] ?? null
  return {
    ziel,
    offenGesamt: offen.length,
    offenNachZiel: ziel ? Math.max(0, offen.length - 1) : 0,
  }
}

export function fuegeMusikStueckeZusammen(
  alt: Partial<Record<LongformAbschnittId, LongformMusikStueck>> | undefined,
  neu: Partial<Record<LongformAbschnittId, LongformMusikStueck>> | undefined,
): Partial<Record<LongformAbschnittId, LongformMusikStueck>> | undefined {
  const out: Partial<Record<LongformAbschnittId, LongformMusikStueck>> = {}
  for (const [k, v] of Object.entries(alt ?? {})) {
    if (v) out[k as LongformAbschnittId] = v
  }
  for (const [k, v] of Object.entries(neu ?? {})) {
    if (v) out[k as LongformAbschnittId] = v
  }
  return Object.keys(out).length ? out : undefined
}
