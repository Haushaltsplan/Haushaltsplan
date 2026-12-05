/**
 * Geteilte ElevenLabs-Musikbibliothek (Spar-Modus):
 * 8 kuratierte Finance-Documentary-Tracks, die einmalig erzeugt und dauerhaft
 * projektübergreifend im Supabase-Bucket (`<owner>/musik-bibliothek/<id>.mp3`) wiederverwendet werden.
 */
import { ABSCHNITT_STIMMUNG, type LongformMusikStimmung } from '@/lib/youtube/longform/longform-musik'
import type { LongformAbschnittId } from '@/lib/youtube/longform/longform-types'

export type LongformBibliothekTrack = {
  id: string
  stimmung: LongformMusikStimmung
  sekunden: number
  prompt: string
}

export const LONGFORM_BIBLIOTHEK_TRACKS: readonly LongformBibliothekTrack[] = [
  {
    id: 'lib-spannung-1',
    stimmung: 'spannung',
    sekunden: 120,
    prompt:
      'Instrumental cinematic underscore for a finance documentary opening. Low pulsing synth bass, soft ticking percussion, restrained strings building quiet tension. Minimal, modern, no vocals, no big drops, leaves generous room for a calm spoken narrator. 92 BPM.',
  },
  {
    id: 'lib-treibend-1',
    stimmung: 'treibend',
    sekunden: 135,
    prompt:
      'Instrumental modern finance documentary background music, steady forward pulse with muted electric piano, subtle analog synth arpeggio, soft brushed drums. Confident and understated, no vocals, leaves clear room for spoken narration. 102 BPM.',
  },
  {
    id: 'lib-treibend-2',
    stimmung: 'treibend',
    sekunden: 135,
    prompt:
      'Instrumental analytical business documentary underscore, crisp pizzicato strings, soft pulsing bass, light rhythmic mallet texture. Focused forward momentum, minimal, no vocals, no cinematic hits, room for voiceover. 100 BPM.',
  },
  {
    id: 'lib-nachdenklich-1',
    stimmung: 'nachdenklich',
    sekunden: 135,
    prompt:
      'Instrumental calm reflective felt piano and warm low pad, sparse thoughtful chords, subtle cello sustain. Intelligent, unhurried, minimal, no vocals, suitable under a calm finance narrator. 76 BPM.',
  },
  {
    id: 'lib-nachdenklich-2',
    stimmung: 'nachdenklich',
    sekunden: 135,
    prompt:
      'Instrumental understated research documentary underscore, warm muted acoustic guitar harmonics, soft ambient synth bed, gentle bass notes. Thoughtful and balanced, no vocals, no drops, clear narrator space. 80 BPM.',
  },
  {
    id: 'lib-warm-1',
    stimmung: 'warm',
    sekunden: 135,
    prompt:
      'Instrumental warm lo-fi finance documentary bed, mellow Rhodes electric piano chords, soft textured pad, gentle muted kick and shaker. Relaxed, trustworthy, no vocals, unobtrusive under explanatory narration. 86 BPM.',
  },
  {
    id: 'lib-warm-2',
    stimmung: 'warm',
    sekunden: 135,
    prompt:
      'Instrumental warm modern explanatory underscore, soft upright piano, subtle warm marimba pulse, gentle strings bed. Clear teaching pace, no drama stabs, no vocals, leaves room for business examples. 88 BPM.',
  },
  {
    id: 'lib-ernst-1',
    stimmung: 'ernst',
    sekunden: 120,
    prompt:
      'Instrumental serious analytical documentary underscore, deep low strings, slow pulsing sub synth, sparse distant piano notes conveying risk and caution without trailer drama. Minimal, no vocals, room for narration. 78 BPM.',
  },
] as const

export function bibliothekFingerprint(trackId: string): string {
  return `lib:${trackId}`
}

export function bibliothekSpeicherPfad(ownerUserId: string, trackId: string): string {
  return `${ownerUserId}/musik-bibliothek/${trackId}.mp3`
}

/** Ordnet jedem Kapitel deterministisch per Seed einen passenden Bibliothek-Track ohne direkte Wiederholung zu. */
export function planeBibliothekFuerAbschnitte(
  abschnitte: readonly LongformAbschnittId[],
  seed: number,
): Partial<Record<LongformAbschnittId, LongformBibliothekTrack>> {
  const plan: Partial<Record<LongformAbschnittId, LongformBibliothekTrack>> = {}
  let vorherId: string | null = null
  const startSeed = Math.abs(Math.round(seed)) || 1

  abschnitte.forEach((abschnittId, idx) => {
    const wuensche = ABSCHNITT_STIMMUNG[abschnittId]
    const passende = LONGFORM_BIBLIOTHEK_TRACKS.filter(
      (t) => wuensche.includes(t.stimmung) && t.id !== vorherId,
    )
    const fallbackOhneWiederholung = LONGFORM_BIBLIOTHEK_TRACKS.filter((t) => t.id !== vorherId)
    const pool = passende.length
      ? passende
      : fallbackOhneWiederholung.length
        ? fallbackOhneWiederholung
        : [...LONGFORM_BIBLIOTHEK_TRACKS]
    const gewaehlt = pool[(startSeed + idx * 5) % pool.length]!
    plan[abschnittId] = gewaehlt
    vorherId = gewaehlt.id
  })

  return plan
}
