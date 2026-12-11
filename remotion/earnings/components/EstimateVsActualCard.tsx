/**
 * Spezialisierte Komponente 1 (Kapitel 1): EstimateVsActualCard
 * Zwei-Spalten-Vergleichskarte mit Schätzwert (CONSENSUS), Ist-Wert (ACTUAL),
 * prozentualer/absoluter Abweichung und farbigem Status-Badge (BEAT / MISS / IN-LINE).
 */
import { spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { EarningsMetricRow } from '../../../lib/youtube/earnings/earnings-types'
import {
  EARNINGS_BORDER,
  EARNINGS_CARD,
  EARNINGS_SILVER,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_TEXT,
  mitAlpha,
} from '../earnings-look'

export function EstimateVsActualCard({
  metric,
  index,
  isFocused,
  isDimmed,
  accentColor,
  qualityFlag,
}: {
  metric: EarningsMetricRow
  index: number
  isFocused: boolean
  isDimmed: boolean
  accentColor: string
  qualityFlag?: string | null
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  const enter = spring({
    frame: Math.max(0, frame - index * 7),
    fps,
    config: { damping: 16, mass: 0.75 },
  })

  const statusColor =
    metric.status === 'BEAT' ? LONG_GRUEN : metric.status === 'MISS' ? LONG_ROT : EARNINGS_SILVER
  const borderColor = isFocused
    ? mitAlpha(statusColor, 0.72)
    : EARNINGS_BORDER

  return (
    <div
      style={{
        flex: 1,
        background: EARNINGS_CARD,
        border: `1px solid ${borderColor}`,
        borderRadius: 20,
        padding: '28px 30px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        opacity: isDimmed ? 0.3 : enter,
        transform: `translateY(${(1 - enter) * 22}px) scale(${isFocused ? 1.018 : 1})`,
        boxShadow: isFocused ? `0 22px 60px ${mitAlpha(statusColor, 0.16)}` : '0 14px 40px rgba(0,0,0,0.42)',
        transition: 'opacity 0.25s, transform 0.25s, border-color 0.25s',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Dezente 2px Top-Akzentlinie */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: 2,
          background: isFocused ? statusColor : mitAlpha(accentColor, 0.35),
        }}
      />

      {/* Header: Titel + Accounting Basis + Status-Badge */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.6, color: LONG_MUTED }}>
            {metric.accountingBasis.toUpperCase()}
            {qualityFlag ? (
              <span style={{ marginLeft: 8, color: accentColor }}>· {qualityFlag}</span>
            ) : null}
          </div>
          <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 28, color: LONG_TEXT, marginTop: 4 }}>
            {metric.label}
          </div>
        </div>

        <div
          style={{
            padding: '7px 14px',
            borderRadius: 999,
            background: mitAlpha(statusColor, 0.16),
            border: `1px solid ${mitAlpha(statusColor, 0.55)}`,
            color: statusColor,
            fontFamily: LONG_MONO,
            fontWeight: 800,
            fontSize: 14,
            letterSpacing: 1.3,
            flexShrink: 0,
          }}
        >
          {metric.status}
        </div>
      </div>

      {/* Zwei-Spalten-Vergleich: CONSENSUS vs ACTUAL */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 16,
          marginTop: 28,
          padding: '18px 20px',
          borderRadius: 14,
          background: 'rgba(243, 241, 236, 0.03)',
          border: `1px solid ${EARNINGS_BORDER}`,
        }}
      >
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.5, color: LONG_MUTED }}>CONSENSUS</div>
          <div
            style={{
              fontFamily: LONG_DISPLAY,
              fontWeight: 700,
              fontSize: 36,
              color: 'rgba(243, 241, 236, 0.72)',
              marginTop: 6,
            }}
          >
            {metric.consensusDisplay}
          </div>
        </div>

        <div style={{ borderLeft: `1px solid ${EARNINGS_BORDER}`, paddingLeft: 18 }}>
          <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.5, color: statusColor }}>ACTUAL</div>
          <div
            style={{
              fontFamily: LONG_DISPLAY,
              fontWeight: 900,
              fontSize: 40,
              color: LONG_TEXT,
              marginTop: 4,
            }}
          >
            {metric.actualDisplay}
          </div>
        </div>
      </div>

      {/* Footer: Abweichung & YoY */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 22,
          paddingTop: 16,
          borderTop: `1px solid ${EARNINGS_BORDER}`,
        }}
      >
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.4, color: LONG_MUTED }}>SURPRISE</div>
          <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 22, color: statusColor, marginTop: 2 }}>
            {metric.deltaDisplay}
          </div>
        </div>

        {metric.yoyDisplay && (
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.4, color: LONG_MUTED }}>YEAR OVER YEAR</div>
            <div style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 18, color: LONG_TEXT, marginTop: 2 }}>
              {metric.yoyDisplay}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
