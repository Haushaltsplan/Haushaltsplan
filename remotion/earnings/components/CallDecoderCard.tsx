/**
 * Spezialisierte Komponente 3 (Kapitel 3): CallDecoderCard
 * Edle Dark-Glass-Karte mit Sprecher-Rolle (z. B. CEO / CFO · PREPARED REMARKS
 * oder ANALYST Q&A TOPIC), prägnantem Kern-Takeaway und verifiziertem Original-Zitat.
 */
import { spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { EarningsCallInsight } from '../../../lib/youtube/earnings/earnings-types'
import {
  EARNINGS_BORDER,
  EARNINGS_GLASS,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_SANS,
  LONG_SERIF_KURSIV,
  LONG_TEXT,
  mitAlpha,
} from '../earnings-look'

export function CallDecoderCard({
  insight,
  index,
  revealFrame = 0,
  isFocused,
  isDimmed,
  accentColor,
}: {
  insight: EarningsCallInsight
  index: number
  revealFrame?: number
  isFocused: boolean
  isDimmed: boolean
  accentColor: string
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  const safeReveal = Math.max(0, revealFrame)
  const isRevealed = frame >= safeReveal
  const enter = isRevealed
    ? spring({
        frame: Math.max(0, frame - safeReveal - (safeReveal === 0 ? index * 7 : 0)),
        fps,
        config: { damping: 16, mass: 0.72 },
      })
    : 0

  const isQa = insight.speakerRole.includes('Q&A')
  const roleColor = isQa ? accentColor : LONG_GRUEN
  const borderColor = isFocused ? mitAlpha(roleColor, 0.72) : EARNINGS_BORDER

  return (
    <div
      style={{
        flex: 1,
        background: EARNINGS_GLASS,
        border: `1px solid ${borderColor}`,
        borderRadius: 20,
        padding: '26px 28px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        opacity: enter * (isDimmed ? 0.34 : 1),
        transform: `translateY(${(1 - enter) * 22}px) scale(${isFocused ? 1.018 : 1})`,
        boxShadow: isFocused ? `0 24px 64px ${mitAlpha(roleColor, 0.16)}` : '0 14px 40px rgba(0,0,0,0.45)',
        backdropFilter: 'blur(14px)',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: 2,
          background: isFocused ? roleColor : mitAlpha(roleColor, 0.38),
        }}
      />

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <span
            style={{
              padding: '5px 11px',
              borderRadius: 999,
              background: mitAlpha(roleColor, 0.14),
              border: `1px solid ${mitAlpha(roleColor, 0.44)}`,
              fontFamily: LONG_MONO,
              fontWeight: 700,
              fontSize: 12,
              letterSpacing: 1.2,
              color: roleColor,
            }}
          >
            {insight.speakerRole}
          </span>
          <span style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>0{index + 1}</span>
        </div>

        <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.4, color: LONG_MUTED, marginTop: 18 }}>
          {insight.topic.toUpperCase()}
        </div>

        <div
          style={{
            fontFamily: LONG_DISPLAY,
            fontWeight: 800,
            fontSize: 25,
            color: LONG_TEXT,
            marginTop: 8,
            lineHeight: 1.24,
          }}
        >
          {insight.takeaway}
        </div>
      </div>

      {/* Verifiziertes Original-Zitat */}
      <div
        style={{
          marginTop: 24,
          paddingLeft: 16,
          borderLeft: `2px solid ${mitAlpha(roleColor, 0.65)}`,
        }}
      >
        <div
          style={{
            fontFamily: LONG_SERIF_KURSIV,
            fontSize: 24,
            color: 'rgba(243, 241, 236, 0.86)',
            lineHeight: 1.32,
          }}
        >
          “{insight.verbatimQuote}”
        </div>
        <div style={{ fontFamily: LONG_SANS, fontSize: 12, color: LONG_MUTED, marginTop: 8, letterSpacing: 0.4 }}>
          {insight.groundingStatus === 'verified' ? '✓ Verbatim Transcript Quote' : 'Transcript Excerpt'}
        </div>
      </div>
    </div>
  )
}
