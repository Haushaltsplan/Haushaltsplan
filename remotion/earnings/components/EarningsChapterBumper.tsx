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

      <AbsoluteFill
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 96px 0 112px',
          gap: 64,
          opacity: layerOpacity,
        }}
      >
        <div
          style={{
            flex: 1,
            minWidth: 0,
            maxWidth: 1320,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', opacity: 0.88 + 0.12 * fadeIn(frame, 0, 4) }}>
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
                fontSize: 17,
                color: badgeTextColor(accentColor),
                background: accentColor,
                padding: '5px 14px',
                borderRadius: 8,
              }}
            >
              {ticker}
            </span>
            <span
              style={{
                fontFamily: LONG_MONO,
                fontSize: 17,
                color: LONG_MUTED,
                border: '1px solid rgba(243,241,236,0.18)',
                padding: '5px 14px',
                borderRadius: 8,
              }}
            >
              {quarterLabel.toUpperCase()}
            </span>
          </div>

          <div
            style={{
              fontFamily: LONG_SERIF,
              fontSize: titel.length > 36 ? 84 : titel.length > 26 ? 96 : 112,
              color: LONG_TEXT,
              lineHeight: 1.08,
              marginTop: 18,
              maxWidth: '100%',
              overflowWrap: 'break-word',
              wordBreak: 'normal',
              opacity: 0.88 + 0.12 * fadeIn(frame, 0, 5),
              transform: `translateX(${titleOffset}px)`,
            }}
          >
            {titel}
          </div>

          <div
            style={{
              marginTop: 30,
              height: 4,
              width: 460 * barProgress,
              borderRadius: 2,
              background: accentColor,
            }}
          />
        </div>

        <div
          style={{
            flexShrink: 0,
            width: 320,
            height: 320,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <EarningsCompanyLogo
            ticker={ticker}
            companyName={companyName}
            logoUrl={logoUrl}
            color={accentColor}
            size={320}
            variant="watermark"
          />
        </div>
      </AbsoluteFill>

      <div
        style={{
          position: 'absolute',
          right: 96,
          bottom: 72,
          fontFamily: LONG_MONO,
          fontSize: 24,
          color: LONG_MUTED,
          opacity: layerOpacity * 0.78,
        }}
      >
        {String(nummer).padStart(2, '0')} / {String(gesamt).padStart(2, '0')}
      </div>
    </AbsoluteFill>
  )
}
