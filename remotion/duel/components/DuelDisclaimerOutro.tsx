/**
 * Standard 3-Sekunden-Disclaimer-Outro nach Kapitel 7 im #0A0A0C Dark-UI-System.
 */
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { ein } from '../../longform/long-bausteine'
import {
  DUEL_BG,
  DUEL_BORDER,
  DUEL_COLOR_A,
  DUEL_COLOR_B,
  LONG_DISPLAY,
  LONG_MONO,
  LONG_MUTED,
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from '../duel-look'

export function DuelDisclaimerOutro({
  tickerA,
  tickerB,
  colorA = DUEL_COLOR_A,
  colorB = DUEL_COLOR_B,
  ownedA,
  ownedB,
  kanalName,
}: {
  tickerA: string
  tickerB: string
  colorA?: string
  colorB?: string
  ownedA: boolean | null
  ownedB: boolean | null
  kanalName: string
}) {
  const frame = useCurrentFrame()
  const titleOpacity = ein(frame, 2, 12)
  const bodyOpacity = ein(frame, 8, 14)

  const statusText = (ticker: string, owned: boolean | null) =>
    owned === true ? `${ticker}: Long position held` : owned === false ? `${ticker}: No position held` : `${ticker}: Research only`

  return (
    <AbsoluteFill
      style={{
        background: DUEL_BG,
        justifyContent: 'center',
        paddingLeft: 140,
        paddingRight: 140,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, opacity: titleOpacity }}>
        <span style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 3.5, color: colorA }}>
          {tickerA}
        </span>
        <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED }}>VS</span>
        <span style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 3.5, color: colorB }}>
          {tickerB}
        </span>
        <span style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
          · {(kanalName || 'DailyMoat').toUpperCase()}
        </span>
      </div>

      <div
        style={{
          fontFamily: LONG_DISPLAY,
          fontWeight: 900,
          fontSize: 94,
          letterSpacing: 6,
          color: LONG_TEXT,
          marginTop: 14,
          opacity: titleOpacity,
        }}
      >
        DISCLAIMER
      </div>

      <div
        style={{
          marginTop: 26,
          maxWidth: 1480,
          fontFamily: LONG_SERIF,
          fontSize: 48,
          lineHeight: 1.26,
          color: LONG_TEXT,
          opacity: bodyOpacity,
        }}
      >
        This head-to-head comparison is for informational and educational purposes only and does not constitute financial or investment advice.
      </div>

      <div
        style={{
          marginTop: 28,
          paddingTop: 18,
          borderTop: `1px solid ${DUEL_BORDER}`,
          display: 'flex',
          gap: 36,
          fontFamily: LONG_MONO,
          fontSize: 18,
          color: LONG_MUTED,
          opacity: ein(frame, 14, 14),
        }}
      >
        <span style={{ color: mitAlpha(colorA, 0.92) }}>{statusText(tickerA, ownedA)}</span>
        <span style={{ color: mitAlpha(colorB, 0.92) }}>{statusText(tickerB, ownedB)}</span>
      </div>
    </AbsoluteFill>
  )
}
