/**
 * Gemeinsamer Editorial-Cinema-Hintergrund für alle „Top 5 Buy Zone“-Szenen,
 * Bumper & Outro:
 * - Subtiles 36px Architektur-Dot-Grid
 * - Sanft atmendes Dual-Ambient-Lighting in den jeweiligen Akzent-/Firmenfarben
 * - Dezente Kino-Vignette für maximalen Kontrast auf Mobile, Desktop & Smart-TV
 */
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { mitAlpha } from '../../duel/duel-look'

export function top5BreathScale(
  frame: number,
  durationInFrames: number,
  maxBoost = 0.012,
): number {
  return 1 + Math.max(0, Math.min(1, frame / Math.max(1, durationInFrames))) * maxBoost
}

export function Top5CinemaBackdrop({
  primaryColor = '#10B981',
  secondaryColor = '#F59E0B',
  intensity = 1,
}: {
  primaryColor?: string
  secondaryColor?: string
  intensity?: number
}) {
  const frame = useCurrentFrame()
  const breathe = 0.88 + 0.12 * Math.sin(frame / 48)
  const a1 = Math.max(0.03, Math.min(0.24, 0.12 * intensity * breathe))
  const a2 = Math.max(0.02, Math.min(0.2, 0.09 * intensity * (1.85 - breathe)))

  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 0 }}>
      {/* 1. Subtiles 36px Architektur-Dot-Grid */}
      <AbsoluteFill
        style={{
          backgroundImage: 'radial-gradient(rgba(243,241,236,0.048) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />
      {/* 2. Sanft atmendes Dual-Ambient-Lighting */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 58% 54% at 18% 24%, ${mitAlpha(primaryColor, a1)} 0%, rgba(10,10,12,0) 70%), radial-gradient(ellipse 56% 50% at 84% 26%, ${mitAlpha(secondaryColor, a2)} 0%, rgba(10,10,12,0) 70%)`,
        }}
      />
      {/* 3. Dezente Kino-Vignette */}
      <AbsoluteFill
        style={{
          background:
            'radial-gradient(ellipse 92% 88% at 50% 50%, rgba(10,10,12,0) 62%, rgba(5,5,7,0.42) 100%)',
        }}
      />
    </AbsoluteFill>
  )
}
