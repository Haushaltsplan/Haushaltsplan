/**
 * Spezialisierte Komponente 1 (Kapitel 1): EstimateVsActualCard
 * Zwei-Spalten-Vergleichskarte mit animiertem Consensus-vs-Actual-Balken,
 * Schätzwert (CONSENSUS), Ist-Wert (ACTUAL), Abweichung und Status-Badge (BEAT / MISS / IN-LINE).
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
  revealFrame = 0,
  isFocused,
  isDimmed,
  accentColor,
  qualityFlag,
}: {
  metric: EarningsMetricRow
  index: number
  revealFrame?: number
  isFocused: boolean
  isDimmed: boolean
  accentColor: string
  qualityFlag?: string | null
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  const localFrame = Math.max(0, frame - Math.max(0, revealFrame))
  const enter = spring({
    frame: localFrame > 0 ? localFrame : Math.max(0, frame - index * 5),
    fps,
    config: { damping: 16, mass: 0.75 },
  })
  const barGrow = spring({
    frame: Math.max(0, frame - Math.max(0, revealFrame) - 4),
    fps,
    config: { damping: 18, mass: 0.8 },
  })

  const statusColor =
    metric.status === 'BEAT' ? LONG_GRUEN : metric.status === 'MISS' ? LONG_ROT : EARNINGS_SILVER
  const borderColor = isFocused ? mitAlpha(statusColor, 0.78) : EARNINGS_BORDER

  const conVal = metric.consensusValue ?? 0
  const actVal = metric.actualValue ?? 0
  const maxVal = Math.max(Math.abs(conVal), Math.abs(actVal), 0.0001)
  const conPct = metric.consensusValue != null ? Math.max(12, Math.min(100, (Math.abs(conVal) / maxVal) * 86)) : 0
  const actPct = metric.actualValue != null ? Math.max(12, Math.min(100, (Math.abs(actVal) / maxVal) * 86)) : 0

  return (
    <div
      style={{
        flex: 1,
        background: EARNINGS_CARD,
        border: `1px solid ${borderColor}`,
        borderRadius: 20,
        padding: '24px 28px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        opacity: isDimmed ? 0.3 : enter,
        transform: `translateY(${(1 - enter) * 20}px) scale(${isFocused ? 1.018 : 1})`,
        boxShadow: isFocused ? `0 22px 60px ${mitAlpha(statusColor, 0.18)}` : '0 14px 40px rgba(0,0,0,0.42)',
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
          background: isFocused ? statusColor : mitAlpha(accentColor, 0.35),
        }}
      />

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: LONG_MUTED }}>
            {metric.accountingBasis.toUpperCase()}
            {qualityFlag ? (
              <span style={{ marginLeft: 8, color: accentColor }}>· {qualityFlag}</span>
            ) : null}
          </div>
          <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 27, color: LONG_TEXT, marginTop: 4 }}>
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

      {/* Zwei-Spalten-Zahlen + Animierter Balkenvergleich */}
      <div
        style={{
          marginTop: 18,
          padding: '16px 18px',
          borderRadius: 14,
          background: 'rgba(243, 241, 236, 0.03)',
          border: `1px solid ${EARNINGS_BORDER}`,
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.5, color: LONG_MUTED }}>CONSENSUS</div>
            <div
              style={{
                fontFamily: LONG_DISPLAY,
                fontWeight: 700,
                fontSize: 34,
                color: 'rgba(243, 241, 236, 0.72)',
                marginTop: 4,
              }}
            >
              {metric.consensusDisplay}
            </div>
          </div>

          <div style={{ borderLeft: `1px solid ${EARNINGS_BORDER}`, paddingLeft: 16 }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.5, color: statusColor }}>ACTUAL</div>
            <div
              style={{
                fontFamily: LONG_DISPLAY,
                fontWeight: 900,
                fontSize: 38,
                color: LONG_TEXT,
                marginTop: 2,
              }}
            >
              {metric.actualDisplay}
            </div>
          </div>
        </div>

        {/* Visuelle Balken-Gegenüberstellung */}
        {metric.consensusValue != null && metric.actualValue != null && (
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 7 }}>
            <div style={{ height: 7, borderRadius: 4, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${conPct * barGrow}%`,
                  height: '100%',
                  borderRadius: 4,
                  background: 'rgba(243,241,236,0.34)',
                }}
              />
            </div>
            <div style={{ height: 9, borderRadius: 4, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${actPct * barGrow}%`,
                  height: '100%',
                  borderRadius: 4,
                  background: statusColor,
                }}
              />
            </div>
          </div>
        )}
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: 16,
          paddingTop: 14,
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
