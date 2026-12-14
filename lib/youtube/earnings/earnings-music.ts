/**
 * Reine Musik-Planung für Quarterly-Earnings-Videos (Browser, Remotion, Next.js Server & Node-Tests).
 * Nutzt dieselbe kuratierte 8-Track-Stimmungsbibliothek wie Aktienanalysen & Stock Duels
 * sowie lokale Ambient-Fallback-Tracks ohne direkte Wiederholung in Nachbarkapiteln.
 */
import { LONGFORM_MUSIK_FALLBACK, type LongformMusikStimmung } from '../longform/longform-musik'
import { LONGFORM_BIBLIOTHEK_TRACKS, type LongformBibliothekTrack } from '../longform/longform-musik-bibliothek'
import {
  EARNINGS_KAPITEL_IDS,
  type EarningsKapitelId,
  type EarningsVideoPlan,
} from './earnings-types'

export const EARNINGS_KAPITEL_STIMMUNG: Record<EarningsKapitelId, LongformMusikStimmung[]> = {
  ch01_verdict: ['spannung', 'treibend'],
  ch02_growth_kpis: ['treibend', 'warm'],
  ch03_margins_cash: ['nachdenklich', 'ernst'],
  ch04_call_decoder: ['ernst', 'nachdenklich'],
  ch05_guidance_thesis: ['warm', 'treibend'],
}

/** Deterministischer positiver Seed aus Ticker & Quartal. */
export function earningsMusicSeed(ticker: string, quarterLabel = ''): number {
  const key = `${(ticker || '').trim().toUpperCase()}:${(quarterLabel || '').trim().toUpperCase()}`
  let h = 2166136261
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0) || 1
}

/** Ordnet jedem der 5 Earnings-Kapitel einen passenden ElevenLabs-Bibliothek-Track ohne direkte Wiederholung zu. */
export function planeBibliothekFuerEarnings(seed: number): Record<EarningsKapitelId, LongformBibliothekTrack> {
  const plan = {} as Record<EarningsKapitelId, LongformBibliothekTrack>
  let vorherId: string | null = null
  const startSeed = Math.abs(Math.round(seed)) || 1

  EARNINGS_KAPITEL_IDS.forEach((chapterId, idx) => {
    const wuensche = EARNINGS_KAPITEL_STIMMUNG[chapterId]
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
export function waehleEarningsFallbackMusik(seed: number): Record<EarningsKapitelId, string> {
  const out = {} as Record<EarningsKapitelId, string>
  let vorherId: string | null = null
  const startSeed = Math.abs(Math.round(seed)) || 1

  EARNINGS_KAPITEL_IDS.forEach((chapterId, idx) => {
    const wuensche = EARNINGS_KAPITEL_STIMMUNG[chapterId]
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
export function resolveEarningsChapterMusicSrc(
  plan: Pick<EarningsVideoPlan, 'ticker' | 'quarterLabel' | 'backgroundMusicSrc' | 'musicTracks'>,
  chapterId: EarningsKapitelId,
): string | null {
  const trackUrl = plan.musicTracks?.[chapterId]?.url?.trim()
  if (trackUrl) return trackUrl
  if (plan.backgroundMusicSrc && /^(blob:|data:)/i.test(plan.backgroundMusicSrc)) {
    return plan.backgroundMusicSrc
  }
  const fallback = waehleEarningsFallbackMusik(earningsMusicSeed(plan.ticker, plan.quarterLabel))[chapterId]
  return fallback || plan.backgroundMusicSrc || 'youtube-music/brain-trust.mp3'
}
