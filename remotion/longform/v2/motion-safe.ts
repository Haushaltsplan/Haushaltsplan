/**
 * Einheitliche Safe-Zones, weiche Motion-Kurven (Anti-Dead-Air) & dynamische Text-Skalierung
 * für alle Remotion-V2-Szenen (1920×1080, 30 FPS).
 *
 * Kein `node:fs` / `server-only`, damit Remotion Browser-Bundling & Unit-Tests sie direkt nutzen.
 */
import { Easing, interpolate, spring } from 'remotion'

export const SAFE_ZONE = {
  width: 1920,
  height: 1080,
  marginX: 88,
  marginTop: 84,
  /** Unterer reservierter Bereich für Captions & YouTube-Safe-Zone (>= 80 px). */
  captionReserveBottom: 132,
  contentWidth: 1920 - 88 * 2,
  contentHeight: 1080 - 84 - 132,
  sourceBadgeBottom: 136,
} as const

export const SMOOTH_SPRING_CONFIG = {
  damping: 20,
  mass: 0.85,
  stiffness: 110,
} as const

/** Kein Chart darf länger als 4–6 Sekunden vollständig statisch stehen bleiben. */
export const MAX_STATIC_SECONDS = 6
export const MAX_STATIC_FRAMES = MAX_STATIC_SECONDS * 30
export const SUB_FOCUS_INTERVAL_FRAMES = 135 // 4,5 s

export function smoothReveal(frame: number, startFrame: number, fps: number): number {
  return spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: SMOOTH_SPRING_CONFIG,
  })
}

export function smoothProgress(frame: number, startFrame: number, durationFrames = 14): number {
  return interpolate(frame, [startFrame, startFrame + Math.max(1, durationFrames)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.out(Easing.cubic),
  })
}

/**
 * Dezenter, ruhiger Kamera-Drift (Scale 1.000..1.014, TranslateY 0..-5px) in 4,5–5,5s Bögen,
 * damit kein Chart länger als 4–6 Sekunden visuell eingefroren wirkt — ohne unruhiges Wackeln.
 */
export function antiDeadAirCameraTransform(localFrame: number, beatFrom: number, beatTo: number): string {
  const span = Math.max(60, beatTo - beatFrom)
  const rel = Math.max(0, Math.min(span, localFrame - beatFrom))
  const cycleFrames = Math.min(165, Math.max(90, span)) // 3.0–5.5 s
  const phase = (rel / cycleFrames) * Math.PI
  const wave = 0.5 - 0.5 * Math.cos(phase) // weiche Sinus-Ease-In-Out-Welle 0 -> 1 -> 0
  const scale = 1 + 0.014 * wave
  const ty = -5 * wave
  return `scale(${scale.toFixed(4)}) translateY(${ty.toFixed(2)}px)`
}

/**
 * Zyklischer Sub-Fokus alle ~4,5 Sekunden, falls ein einzelner Beat mit mehreren Elementen
 * länger als 4–5 Sekunden anhält (aktives Element hell, Rest leicht abgedimmt).
 */
export function antiDeadAirSubFocus(
  localFrame: number,
  beatFrom: number,
  itemCount: number,
  intervalFrames = SUB_FOCUS_INTERVAL_FRAMES,
): number {
  if (itemCount <= 1) return 0
  const rel = Math.max(0, localFrame - beatFrom)
  return Math.floor(rel / Math.max(60, intervalFrames)) % itemCount
}

/** Begrenzt QuoteCard-Text auf max. ~18–22 Wörter (sauber an Wortgrenzen, ohne Clipping). */
export function kuerzeQuoteText(quote: string, maxWords = 22): string {
  const words = quote.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  if (words.length <= maxWords) return words.join(' ')
  const sliced = words.slice(0, maxWords).join(' ').replace(/[,;:\-–—]+$/, '')
  return `${sliced}…`
}

/** Dynamische Schriftgröße für QuoteCard, damit Text niemals abgeschnitten wird. */
export function berechneQuoteFontSize(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length
  if (words <= 12) return 52
  if (words <= 17) return 45
  return 39
}

/** Begrenzt MetricSpotlight-Labels auf max. 3–5 prägnante Wörter. */
export function formatiereSpotlightLabel(label: string, maxWords = 5): string {
  const words = label.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  if (words.length <= maxWords) return words.join(' ')
  return words.slice(0, maxWords).join(' ')
}

/** Dynamische Schriftgröße für MetricSpotlight-Hauptzahlen. */
export function berechneSpotlightValueFontSize(value: string): number {
  const len = value.trim().length
  if (len <= 6) return 148
  if (len <= 10) return 122
  if (len <= 14) return 96
  return 78
}
