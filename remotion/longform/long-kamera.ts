/** Eine Fahrt pro Bildsatz. translate steht vor scale, damit der Zoom die Verschiebung nicht mitvergrößert. */
import { Easing, interpolate, random } from 'remotion'
import { noise2D } from '@remotion/noise'

export type FahrtArt = 'rein' | 'raus' | 'seite' | 'auf'

const ARTEN: FahrtArt[] = ['rein', 'raus', 'seite', 'auf']

export function fahrtArt(seed: number, index: number, vorher: FahrtArt | null): FahrtArt {
  let n = Math.floor(random(`lf-fahrt-${seed}-${index}`) * ARTEN.length) % ARTEN.length
  if (vorher && ARTEN[n] === vorher) n = (n + 1) % ARTEN.length
  return ARTEN[n]!
}

export function fahrtTransform(opts: {
  art: FahrtArt
  frame: number
  dauer: number
  seed: number
  /** Hochgeladenes Video bewegt sich schon. Nur ein leichter Reinzoom. */
  leicht: boolean
  /** Relativer Frame des betonten Worts. Die Fahrt legt dort etwas zu. */
  betonung: number | null
}): string {
  const k = interpolate(opts.frame, [0, Math.max(1, opts.dauer)], [0, 1], {
    easing: Easing.inOut(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const extra =
    opts.betonung != null && opts.frame >= opts.betonung && opts.frame < opts.betonung + 10
      ? interpolate(opts.frame, [opts.betonung, opts.betonung + 4, opts.betonung + 10], [0, 0.04, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 0
  const nx = opts.leicht ? 0 : noise2D(`x-${opts.seed}`, opts.frame / 45, 0) * 8
  const ny = opts.leicht ? 0 : noise2D(`y-${opts.seed}`, opts.frame / 45, 1) * 6
  let zoom = 1.12
  let x = 0
  let y = 0
  if (opts.leicht) {
    zoom = interpolate(k, [0, 1], [1.04, 1.1])
  } else if (opts.art === 'rein') {
    zoom = interpolate(k, [0, 1], [1.08, 1.35])
  } else if (opts.art === 'raus') {
    zoom = interpolate(k, [0, 1], [1.42, 1.12])
  } else if (opts.art === 'seite') {
    zoom = 1.18
    x = interpolate(k, [0, 1], [-140, 140])
  } else {
    zoom = interpolate(k, [0, 1], [1.12, 1.22])
    y = interpolate(k, [0, 1], [48, -72])
  }
  return `translate(${x + nx}px, ${y + ny}px) scale(${zoom + extra})`
}
