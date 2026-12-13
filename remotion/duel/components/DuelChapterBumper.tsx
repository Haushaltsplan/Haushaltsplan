/**
 * Volle 1,5-Sekunden Kapitel-Einleitungsfolie vor Stimme und Szene im Stock-Duel-Modus.
 * Analog zu `LongBumper` (`remotion/longform/LongBild.tsx`) bei den Einzel-Aktienanalysen.
 */
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion'
import {
  DUEL_BG,
  LONG_MONO,
  LONG_MUTED,
  LONG_SERIF,
  LONG_TEXT,
  badgeTextColor,
  mitAlpha,
} from '../duel-look'

function fadeIn(frame: number, start: number, span: number): number {
  return interpolate(frame, [start, start + span], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
}

export function DuelChapterBumper({
  nummer,
  titel,
  tickerA,
  tickerB,
  colorA,
  colorB,
  gesamt = 7,
  dauer = 45,
}: {
  nummer: number
  titel: string
  tickerA: string
  tickerB: string
  colorA: string
  colorB: string
  gesamt?: number
  dauer?: number
}) {
  const frame = useCurrentFrame()
  const rein = fadeIn(frame, 0, 8)
  const raus = interpolate(frame, [Math.max(8, dauer - 8), dauer], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const opacity = rein * raus
  const barProgress = fadeIn(frame, 2, 6)
  const titleOffset = (1 - fadeIn(frame, 1, 5)) * -28

  return (
    <AbsoluteFill style={{ background: DUEL_BG, opacity }}>
      {/* Zweifarbiger Ambient-Radial-Glow analog zum LongBumper */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 46% 40% at 28% 50%, ${mitAlpha(colorA, 0.14)} 0%, rgba(0,0,0,0) 72%), radial-gradient(ellipse 46% 40% at 72% 50%, ${mitAlpha(colorB, 0.12)} 0%, rgba(0,0,0,0) 72%)`,
          opacity: raus,
        }}
      />

      <AbsoluteFill
        style={{
          justifyContent: 'center',
          paddingLeft: 112,
          paddingRight: 112,
          opacity: raus,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18, opacity: fadeIn(frame, 0, 4) }}>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 700,
              fontSize: 28,
              letterSpacing: 6,
              color: colorA,
            }}
          >
            CHAPTER {String(nummer).padStart(2, '0')}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 13,
                color: badgeTextColor(colorA),
                background: colorA,
                padding: '3px 9px',
                borderRadius: 6,
              }}
            >
              {tickerA}
            </span>
            <span style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>VS</span>
            <span
              style={{
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 13,
                color: badgeTextColor(colorB),
                background: colorB,
                padding: '3px 9px',
                borderRadius: 6,
              }}
            >
              {tickerB}
            </span>
          </div>
        </div>

        <div
          style={{
            fontFamily: LONG_SERIF,
            fontSize: titel.length > 26 ? 104 : 124,
            color: LONG_TEXT,
            lineHeight: 1.06,
            marginTop: 10,
            maxWidth: 1620,
            opacity: fadeIn(frame, 1, 5),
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
            background: `linear-gradient(90deg, ${colorA}, ${colorB})`,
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
          opacity: raus * 0.7,
        }}
      >
        {String(nummer).padStart(2, '0')} / {String(gesamt).padStart(2, '0')}
      </div>
    </AbsoluteFill>
  )
}
