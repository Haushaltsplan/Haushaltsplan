/** Feder für Zahlen und Balken. Deckkraft bleibt bei ein(), sonst blitzt die Blende. */
import { measureSpring, spring } from 'remotion'

const FEDER = { damping: 20, stiffness: 180, mass: 0.6 }

/** 0 bis 1, ohne den Zielwert zu überlaufen, gelandet in höchstens einer halben Sekunde. */
export function feder(frame: number, fps: number, start: number): number {
  const lokal = frame - start
  if (lokal <= 0) return 0
  const ziel = Math.min(measureSpring({ fps, config: FEDER }), Math.round(fps * 0.5))
  if (lokal >= ziel) return 1
  return Math.min(1, Math.max(0, spring({ frame: lokal, fps, config: FEDER })))
}
