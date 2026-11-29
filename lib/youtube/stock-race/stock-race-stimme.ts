/**
 * eleven_v4 hat keinen Speed-Regler.
 * Die Stimme bleibt bei normalem Tempo. Nur überlange Takes werden leicht
 * auf etwa 26s gezogen, höchstens 1,12×, damit die Pausen hörbar bleiben.
 */

export const STOCK_RACE_STIMME_TEMPO_MIN = 1
export const STOCK_RACE_STIMME_TEMPO_MAX = 1.12
export const STOCK_RACE_STIMME_ZIEL_MS = 26_000

export function tempoFuerStimme(endMs: number): number {
  if (!(endMs > 0)) return STOCK_RACE_STIMME_TEMPO_MIN
  const noetig = endMs / STOCK_RACE_STIMME_ZIEL_MS
  const tempo = Math.max(STOCK_RACE_STIMME_TEMPO_MIN, noetig)
  return Math.round(Math.min(STOCK_RACE_STIMME_TEMPO_MAX, tempo) * 100) / 100
}
