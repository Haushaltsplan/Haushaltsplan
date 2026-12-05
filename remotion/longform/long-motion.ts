/** Feder für Zahlen und Balken. Deckkraft bleibt bei ein(), sonst blitzt die Blende. */
import { measureSpring, spring } from 'remotion'

const FEDER = { damping: 20, stiffness: 180, mass: 0.6 }

/** 0 bis 1, ohne den Zielwert zu überlaufen, landet weich und ohne Zwischen-Hänger bei exakt 1.0. */
export function feder(frame: number, fps: number, start: number): number {
  const lokal = frame - start
  if (lokal <= 0) return 0
  const ziel = Math.min(measureSpring({ fps, config: FEDER }), Math.round(fps * 0.5))
  if (lokal >= ziel) return 1
  const endWert = Math.max(0.001, spring({ frame: ziel, fps, config: FEDER }))
  const roh = spring({ frame: lokal, fps, config: FEDER }) / endWert
  return Math.min(1, Math.max(0, roh))
}
