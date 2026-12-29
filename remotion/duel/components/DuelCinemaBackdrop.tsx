/**
 * Gemeinsamer Editorial-Cinema-Hintergrund für alle Stock-Duel-Kapitel (Ch01–Ch07, Bumper & Outro):
 * - Subtiles 36px Architektur-Dot-Grid
 * - Fokus-reaktives Dual-Ambient-Lighting in den beiden Firmenfarben
 * - Dezente Kino-Vignette für hohe Lesbarkeit auf Mobile, Desktop & Smart-TV
 */
import { AbsoluteFill } from 'remotion'
import { mitAlpha } from '../duel-look'

export function cinemaBreathScale(
  frame: number,
  durationInFrames: number,
  maxBoost = 0.011,
): number {
  return 1 + Math.max(0, Math.min(1, frame / Math.max(1, durationInFrames))) * maxBoost
}

export function DuelCinemaBackdrop({
  colorA,
  colorB,
  focusSide = 'both',
}: {
  colorA: string
  colorB: string
  focusSide?: 'a' | 'b' | 'both'
}) {
  const alphaA = focusSide === 'a' ? 0.15 : focusSide === 'b' ? 0.045 : 0.1
  const alphaB = focusSide === 'b' ? 0.15 : focusSide === 'a' ? 0.045 : 0.1

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 0 }}>
      {/* 1. Subtiles 36px Architektur-Dot-Grid */}
      <AbsoluteFill
        style={{
          backgroundImage: 'radial-gradient(rgba(243,241,236,0.05) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />
      {/* 2. Fokus-reaktives Dual-Ambient-Lighting */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 56% 52% at 22% 28%, ${mitAlpha(colorA, alphaA)} 0%, rgba(10,10,12,0) 70%), radial-gradient(ellipse 56% 52% at 78% 28%, ${mitAlpha(colorB, alphaB)} 0%, rgba(10,10,12,0) 70%)`,
        }}
      />
      {/* 3. Dezente Kino-Vignette */}
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse 92% 88% at 50% 50%, rgba(10,10,12,0) 64%, rgba(5,5,7,0.40) 100%)',
        }}
      />
    </AbsoluteFill>
  )
}
