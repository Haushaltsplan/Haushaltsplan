/**
 * Standard 3-Sekunden-Disclaimer-Screen am Ende von Kapitel 4.
 * Angelehnt an `LongEnde.tsx` / `LongDisclosure.tsx` im #0A0A0C Dark-UI-System.
 */
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { bereinigeFirmenname } from '../../../lib/youtube/longform/longform-sync'
import { ein } from '../../longform/long-bausteine'
import { EarningsCompanyLogo } from './EarningsCompanyLogo'
import {
  EARNINGS_BG,
  EARNINGS_BORDER,
  LONG_DISPLAY,
  LONG_MONO,
  LONG_MUTED,
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from '../earnings-look'

export function EarningsDisclaimerOutro({
  companyName,
  ticker,
  logoUrl,
  owned,
  kanalName,
  accentColor,
}: {
  companyName: string
  ticker: string
  logoUrl?: string | null
  owned: boolean | null
  kanalName: string
  accentColor: string
}) {
  const frame = useCurrentFrame()
  const cleanName = bereinigeFirmenname(companyName)
  const titleOpacity = ein(frame, 2, 12)
  const bodyOpacity = ein(frame, 8, 14)

  const positionLine =
    owned === true
      ? `Disclosure: I currently own shares of ${cleanName} (${ticker}).`
      : owned === false
        ? `Disclosure: I do not currently own shares of ${cleanName} (${ticker}).`
        : null

  return (
    <AbsoluteFill
      style={{
        background: EARNINGS_BG,
        justifyContent: 'center',
        paddingLeft: 140,
        paddingRight: 140,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          opacity: titleOpacity,
        }}
      >
        <EarningsCompanyLogo
          ticker={ticker}
          companyName={cleanName}
          logoUrl={logoUrl}
          color={accentColor}
          size={52}
          variant="hero"
        />
        <div>
          <div
            style={{
              fontFamily: LONG_MONO,
              fontSize: 16,
              letterSpacing: 3.5,
              color: mitAlpha(accentColor, 0.92),
              fontWeight: 700,
            }}
          >
            {(kanalName || 'DailyMoat').toUpperCase()} · QUARTERLY EARNINGS
          </div>
          <div
            style={{
              fontFamily: LONG_MONO,
              fontSize: 13.5,
              letterSpacing: 2,
              color: LONG_MUTED,
              marginTop: 4,
            }}
          >
            {cleanName.toUpperCase()} ({ticker})
          </div>
        </div>
      </div>

      <div
        style={{
          fontFamily: LONG_DISPLAY,
          fontWeight: 900,
          fontSize: 96,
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
        This video is for informational and educational purposes only and does not constitute financial or investment advice.
      </div>

      {positionLine ? (
        <div
          style={{
            marginTop: 24,
            paddingTop: 18,
            borderTop: `1px solid ${EARNINGS_BORDER}`,
            fontFamily: LONG_MONO,
            fontSize: 18,
            color: LONG_MUTED,
            opacity: ein(frame, 14, 14),
          }}
        >
          {positionLine}
        </div>
      ) : null}
    </AbsoluteFill>
  )
}
