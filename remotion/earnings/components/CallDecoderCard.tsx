/**
 * Spezialisierte Komponente (Kapitel 4): CallDecoderCard
 * Cleanes Dark-UI (#0A0A0C / EARNINGS_CARD) mit ruhiger Ease-Out-Transition,
 * Sprecher-Rolle, prägnantem Kern-Takeaway und kompaktem Original-Zitat (ohne Textwand).
 */
import { useCurrentFrame } from 'remotion'
import { fitCleanBullet } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsCallInsight } from '../../../lib/youtube/earnings/earnings-types'
import { easeOutCubic } from './EarningsMotion'
import {
  EARNINGS_AMBER,
  EARNINGS_BLUE,
  EARNINGS_BORDER,
  EARNINGS_CARD,
  LONG_DISPLAY,
  LONG_MONO,
  LONG_MUTED,
  LONG_SANS,
  LONG_SERIF_KURSIV,
  LONG_TEXT,
  mitAlpha,
} from '../earnings-look'

function compactRoleLabel(role: string): string {
  const cleaned = role.replace(/\s*[·-]\s*PREPARED\s+REMARKS/i, '').replace(/\s+TOPIC$/i, '').trim()
  return cleaned || role
}

export function CallDecoderCard({
  insight,
  index,
  revealFrame = 0,
  isFocused,
  isDimmed,
  accentColor,
  noTranscript = false,
}: {
  insight: EarningsCallInsight
  index: number
  revealFrame?: number
  isFocused: boolean
  isDimmed: boolean
  accentColor: string
  noTranscript?: boolean
}) {
  const frame = useCurrentFrame()

  const safeReveal = Math.max(0, revealFrame)
  const isRevealed = frame >= safeReveal
  const localFrame = isRevealed ? frame - safeReveal : 0
  const enter = isRevealed ? easeOutCubic(localFrame, safeReveal === 0 ? index * 2 : 0, 9) : 0

  const isQa = insight.speakerRole.includes('Q&A')
  const roleColor = isQa ? EARNINGS_AMBER : EARNINGS_BLUE
  const borderColor = isFocused ? mitAlpha(roleColor, 0.78) : EARNINGS_BORDER

  const conciseTakeaway = fitCleanBullet(insight.takeaway, insight.topic, { maxLen: 115 })
  const conciseQuote = fitCleanBullet(insight.verbatimQuote, insight.takeaway, { maxLen: 130 })

  const shortRole = compactRoleLabel(insight.speakerRole)

  return (
    <div
      style={{
        flex: 1,
        minWidth: 0,
        background: EARNINGS_CARD,
        border: `1.5px solid ${borderColor}`,
        borderRadius: 20,
        padding: '24px 26px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        opacity: enter * (isDimmed ? 0.34 : 1),
        transform: `translateY(${((1 - enter) * 10).toFixed(2)}px) scale(1)`,
        boxShadow: isFocused ? `0 22px 58px ${mitAlpha(roleColor, 0.16)}` : '0 14px 40px rgba(0,0,0,0.42)',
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
          height: 3,
          background: isFocused ? roleColor : mitAlpha(roleColor, 0.42),
        }}
      />

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <span
            style={{
              padding: '6px 14px',
              borderRadius: 999,
              background: mitAlpha(roleColor, 0.15),
              border: `1px solid ${mitAlpha(roleColor, 0.46)}`,
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 16,
              letterSpacing: 0.9,
              color: roleColor,
              whiteSpace: 'nowrap',
            }}
          >
            {shortRole}
          </span>
          <span style={{ fontFamily: LONG_MONO, fontSize: 16, color: LONG_MUTED, flexShrink: 0 }}>0{index + 1}</span>
        </div>

        <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 1, color: LONG_MUTED, marginTop: 18 }}>
          {insight.topic.toUpperCase()}
        </div>

        <div
          style={{
            fontFamily: LONG_DISPLAY,
            fontWeight: 800,
            fontSize: 25,
            color: LONG_TEXT,
            marginTop: 10,
            lineHeight: 1.28,
          }}
        >
          {conciseTakeaway}
        </div>
      </div>

      {/* Verifiziertes kompaktes Original-Zitat */}
      <div
        style={{
          marginTop: 22,
          paddingLeft: 18,
          borderLeft: `3px solid ${mitAlpha(roleColor, 0.65)}`,
        }}
      >
        <div
          style={{
            fontFamily: LONG_SERIF_KURSIV,
            fontSize: 22,
            color: 'rgba(243, 241, 236, 0.9)',
            lineHeight: 1.38,
          }}
        >
          “{conciseQuote}”
        </div>
      </div>
    </div>
  )
}
