/**
 * Reine Musik-Planung für Stock-Duel-Videos (Browser, Remotion, Next.js Server & Node-Tests).
 * Nutzt dieselbe kuratierte 8-Track-Stimmungsbibliothek wie Aktienanalysen
 * sowie lokale Ambient-Fallback-Tracks ohne direkte Wiederholung in Nachbarkapiteln.
 */
import { LONGFORM_MUSIK_FALLBACK, type LongformMusikStimmung } from '../longform/longform-musik'
import { LONGFORM_BIBLIOTHEK_TRACKS, type LongformBibliothekTrack } from '../longform/longform-musik-bibliothek'
import { DUEL_KAPITEL_IDS, type DuelKapitelId, type DuelVideoPlan } from './duel-types'

export const DUEL_KAPITEL_STIMMUNG: Record<DuelKapitelId, LongformMusikStimmung[]> = {
  ch01_reality_check: ['spannung', 'treibend'],
  ch02_business_model: ['warm', 'nachdenklich'],
  ch03_moat_edge: ['nachdenklich', 'warm'],
  ch04_growth_profitability: ['treibend', 'nachdenklich'],
  ch05_capital_balance: ['nachdenklich', 'ernst'],
  ch06_valuation_corridor: ['ernst', 'nachdenklich'],
  ch07_scorecard_verdict: ['treibend', 'warm'],
}

/** Deterministischer positiver Seed aus beiden Tickern. */
export function duelMusicSeed(tickerA: string, tickerB: string): number {
  const key = `${(tickerA || '').trim().toUpperCase()}:${(tickerB || '').trim().toUpperCase()}`
  let h = 2166136261
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0) || 1
}

/** Ordnet jedem der 7 Duel-Kapitel einen passenden ElevenLabs-Bibliothek-Track ohne direkte Wiederholung zu. */
export function planeBibliothekFuerDuel(seed: number): Record<DuelKapitelId, LongformBibliothekTrack> {
  const plan = {} as Record<DuelKapitelId, LongformBibliothekTrack>
  let vorherId: string | null = null
  const startSeed = Math.abs(Math.round(seed)) || 1

  DUEL_KAPITEL_IDS.forEach((chapterId, idx) => {
    const wuensche = DUEL_KAPITEL_STIMMUNG[chapterId]
    const passende = LONGFORM_BIBLIOTHEK_TRACKS.filter(
      (t) => wuensche.includes(t.stimmung) && t.id !== vorherId,
    )
    const ohneWiederholung = LONGFORM_BIBLIOTHEK_TRACKS.filter((t) => t.id !== vorherId)
    const pool = passende.length
      ? passende
      : ohneWiederholung.length
        ? ohneWiederholung
        : [...LONGFORM_BIBLIOTHEK_TRACKS]
    const gewaehlt = pool[(startSeed + idx * 5) % pool.length]!
    plan[chapterId] = gewaehlt
    vorherId = gewaehlt.id
  })

  return plan
}

/** Fallback auf die 3 lokalen Ambient-Tracks mit Stimmungs-Matching und ohne direkte Kapitel-Wiederholung. */
export function waehleDuelFallbackMusik(seed: number): Record<DuelKapitelId, string> {
  const out = {} as Record<DuelKapitelId, string>
  let vorherId: string | null = null
  const startSeed = Math.abs(Math.round(seed)) || 1

  DUEL_KAPITEL_IDS.forEach((chapterId, idx) => {
    const wuensche = DUEL_KAPITEL_STIMMUNG[chapterId]
    const passende = LONGFORM_MUSIK_FALLBACK.filter(
      (t) => wuensche.includes(t.stimmung) && t.id !== vorherId,
    )
    const ohneWiederholung = LONGFORM_MUSIK_FALLBACK.filter((t) => t.id !== vorherId)
    const pool = passende.length
      ? passende
      : ohneWiederholung.length
        ? ohneWiederholung
        : [...LONGFORM_MUSIK_FALLBACK]
    const gewaehlt = pool[(startSeed + idx * 7) % pool.length]!
    out[chapterId] = gewaehlt.datei
    vorherId = gewaehlt.id
  })

  return out
}

/** Liefert die Audio-Quelle für ein Kapitel: ElevenLabs-Track-URL > Blob-Override > lokaler Kapitel-Fallback. */
export function resolveDuelChapterMusicSrc(
  plan: Pick<DuelVideoPlan, 'tickerA' | 'tickerB' | 'backgroundMusicSrc' | 'musicTracks'>,
  chapterId: DuelKapitelId,
): string | null {
  const trackUrl = plan.musicTracks?.[chapterId]?.url?.trim()
  if (trackUrl) return trackUrl
  if (plan.backgroundMusicSrc && /^(blob:|data:)/i.test(plan.backgroundMusicSrc)) {
    return plan.backgroundMusicSrc
  }
  const fallback = waehleDuelFallbackMusik(duelMusicSeed(plan.tickerA, plan.tickerB))[chapterId]
  return fallback || plan.backgroundMusicSrc || 'youtube-music/brain-trust.mp3'
}
