/**
 * Volle 1,5-Sekunden Kapitel-Einleitungsfolie vor Stimme und Szene im Quarterly-Earnings-Modus.
 * Identisches High-End-Design zu `DuelChapterBumper` (`remotion/duel/components/DuelChapterBumper.tsx`).
 */
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion'
import { badgeTextColor } from '../../../lib/youtube/duel/duel-colors'
import { EarningsCompanyLogo } from './EarningsCompanyLogo'
import {
  EARNINGS_BG,
  LONG_MONO,
  LONG_MUTED,
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from '../earnings-look'

function fadeIn(frame: number, start: number, span: number): number {
  return interpolate(frame, [start, start + span], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
}

export function EarningsChapterBumper({
  nummer,
  titel,
  ticker,
  companyName,
  logoUrl,
  quarterLabel,
  accentColor,
  gesamt = 5,
  dauer = 45,
}: {
  nummer: number
  titel: string
  ticker: string
  companyName: string
  logoUrl?: string | null
  quarterLabel: string
  accentColor: string
  gesamt?: number
  dauer?: number
}) {
  const frame = useCurrentFrame()
  const rein = 0.88 + 0.12 * fadeIn(frame, 0, 5)
  const raus = interpolate(frame, [Math.max(8, dauer - 6), dauer], [1, 0.88], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const layerOpacity = rein * raus
  const barProgress = fadeIn(frame, 2, 6)
  const titleOffset = (1 - fadeIn(frame, 1, 5)) * -28

  return (
    <AbsoluteFill style={{ background: EARNINGS_BG, opacity: 1 }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 52% 44% at 32% 48%, ${mitAlpha(accentColor, 0.14)} 0%, rgba(0,0,0,0) 72%)`,
          opacity: layerOpacity,
        }}
      />

      <div style={{ position: 'absolute', right: 86, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', opacity: layerOpacity }}>
        <EarningsCompanyLogo
          ticker={ticker}
          companyName={companyName}
          logoUrl={logoUrl}
          color={accentColor}
          size={320}
          variant="watermark"
        />
      </div>

      <AbsoluteFill
        style={{
          justifyContent: 'center',
          paddingLeft: 112,
          paddingRight: 112,
          opacity: layerOpacity,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18, opacity: 0.88 + 0.12 * fadeIn(frame, 0, 4) }}>
          <EarningsCompanyLogo
            ticker={ticker}
            companyName={companyName}
            logoUrl={logoUrl}
            color={accentColor}
            size={64}
            variant="hero"
          />
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 700,
              fontSize: 28,
              letterSpacing: 6,
              color: accentColor,
            }}
          >
            CHAPTER {String(nummer).padStart(2, '0')}
          </span>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 13,
              color: badgeTextColor(accentColor),
              background: accentColor,
              padding: '3px 10px',
              borderRadius: 6,
            }}
          >
            {ticker}
          </span>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontSize: 13,
              color: LONG_MUTED,
              border: '1px solid rgba(243,241,236,0.14)',
              padding: '3px 10px',
              borderRadius: 6,
            }}
          >
            {quarterLabel.toUpperCase()}
          </span>
        </div>

        <div
          style={{
            fontFamily: LONG_SERIF,
            fontSize: titel.length > 34 ? 92 : titel.length > 26 ? 104 : 118,
            color: LONG_TEXT,
            lineHeight: 1.06,
            marginTop: 12,
            maxWidth: 1620,
            opacity: 0.88 + 0.12 * fadeIn(frame, 0, 5),
            transform: `translateX(${titleOffset}px)`,
          }}
        >
          {titel}
        </div>

        <div
          style={{
            marginTop: 28,
            height: 3,
            width: 500 * barProgress,
            borderRadius: 2,
            background: accentColor,
          }}
        />
      </AbsoluteFill>

      <div
        style={{
          position: 'absolute',
          right: 112,
          bottom: 72,
          fontFamily: LONG_MONO,
          fontSize: 22,
          color: LONG_MUTED,
          opacity: layerOpacity * 0.7,
        }}
      >
        {String(nummer).padStart(2, '0')} / {String(gesamt).padStart(2, '0')}
      </div>
    </AbsoluteFill>
  )
}
