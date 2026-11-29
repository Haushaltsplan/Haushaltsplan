/**
 * eleven_v4 hat keinen Speed-Regler.
 * Die Stimme läuft im Video schneller, die Tonhöhe bleibt.
 * Mindestens 1,25×, und so weit darüber, dass die Sprache bei etwa 18s landet.
 */

export const STOCK_RACE_STIMME_TEMPO_MIN = 1.25
export const STOCK_RACE_STIMME_TEMPO_MAX = 1.5
export const STOCK_RACE_STIMME_ZIEL_MS = 18_000

export function tempoFuerStimme(endMs: number): number {
  if (!(endMs > 0)) return STOCK_RACE_STIMME_TEMPO_MIN
  const noetig = endMs / STOCK_RACE_STIMME_ZIEL_MS
  const tempo = Math.max(STOCK_RACE_STIMME_TEMPO_MIN, noetig)
  return Math.round(Math.min(STOCK_RACE_STIMME_TEMPO_MAX, tempo) * 100) / 100
}
