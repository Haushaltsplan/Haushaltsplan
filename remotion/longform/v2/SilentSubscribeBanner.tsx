/**
 * Stumme, dezente Bauchbinde bei ~06:30 (GEMINI.md).
 * Wird NIEMALS vorgelesen und unterbricht den Flow nicht.
 */
import { AbsoluteFill, Img, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { oeffentlichSrc } from '../long-bausteine'
import { LONG_MONO, LONG_SANS, LONG_TEXT, mitAlpha } from '../long-look'
import { SAFE_ZONE, SMOOTH_SPRING_CONFIG } from './motion-safe'

export function SilentSubscribeBanner({
  durationInFrames,
  kanalName,
  kanalLogoUrl,
  accentColor,
}: {
  durationInFrames: number
  kanalName: string
  kanalLogoUrl: string | null
  accentColor: string
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  const enter = spring({ frame, fps, config: SMOOTH_SPRING_CONFIG })
  const exit = interpolate(frame, [durationInFrames - 18, durationInFrames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const translateY = (1 - enter) * 140 + exit * 140
  const opacity = Math.min(1, enter * 1.4) * (1 - exit)

  const liked = frame >= 45
  const subscribed = frame >= 82
  const logoSrc = kanalLogoUrl ? oeffentlichSrc(kanalLogoUrl) : null

  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div
        style={{
          position: 'absolute',
          right: SAFE_ZONE.marginX,
          bottom: SAFE_ZONE.sourceBadgeBottom,
          transform: `translateY(${translateY}px)`,
          opacity,
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          padding: '14px 22px',
          borderRadius: 999,
          background: 'rgba(18, 18, 22, 0.92)',
          border: '1px solid rgba(243, 241, 236, 0.14)',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.55)',
          backdropFilter: 'blur(12px)',
        }}
      >
        {logoSrc ? (
          <Img
            src={logoSrc}
            style={{ width: 42, height: 42, borderRadius: 21, objectFit: 'cover', border: '1px solid rgba(243,241,236,0.2)' }}
          />
        ) : (
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 21,
              background: accentColor,
              color: '#0C0C0E',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 16,
            }}
          >
            {kanalName.slice(0, 2).toUpperCase()}
          </div>
        )}

        <div style={{ marginRight: 6 }}>
          <div style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 19, color: LONG_TEXT, lineHeight: 1.1 }}>{kanalName}</div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: 'rgba(243,241,236,0.52)', letterSpacing: 0.6 }}>
            DATA-DRIVEN DEEP DIVES
          </div>
        </div>

        <div
          style={{
            padding: '8px 16px',
            borderRadius: 999,
            background: liked ? mitAlpha(accentColor, 0.22) : 'rgba(243,241,236,0.08)',
            border: `1px solid ${liked ? mitAlpha(accentColor, 0.55) : 'transparent'}`,
            color: liked ? accentColor : LONG_TEXT,
            fontFamily: LONG_SANS,
            fontWeight: 700,
            fontSize: 16,
          }}
        >
          {liked ? '✓ Liked' : 'Like'}
        </div>

        <div
          style={{
            padding: '8px 20px',
            borderRadius: 999,
            background: subscribed ? 'rgba(243,241,236,0.14)' : '#D92D20',
            color: '#FFFFFF',
            fontFamily: LONG_SANS,
            fontWeight: 700,
            fontSize: 16,
          }}
        >
          {subscribed ? 'Subscribed' : 'Subscribe'}
        </div>
      </div>
    </AbsoluteFill>
  )
}
