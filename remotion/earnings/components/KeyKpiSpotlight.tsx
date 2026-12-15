/**
 * Spezialisierte Komponente 2 (Kapitel 2): KeyKpiSpotlight
 * Kompakte KPI-Karten für die autonom erkannten Kern-Kennzahlen
 * (inkl. YoY-Trend, optionalem Consensus-Vergleich und optionalem `FILING NOTE`-Footer).
 */
import { spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { EarningsFocusKpi } from '../../../lib/youtube/earnings/earnings-types'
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

export function KeyKpiSpotlight({
  kpi,
  index,
  revealFrame = 0,
  isFocused,
  isDimmed,
  accentColor,
}: {
  kpi: EarningsFocusKpi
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
        frame: Math.max(0, frame - safeReveal - (safeReveal === 0 ? index * 6 : 0)),
        fps,
        config: { damping: 16, mass: 0.72 },
      })
    : 0

  const yoyUp = kpi.yoyPct != null ? kpi.yoyPct >= 0 : true
  const yoyColor = kpi.yoyPct == null ? EARNINGS_SILVER : yoyUp ? LONG_GRUEN : LONG_ROT
  const borderColor = isFocused ? mitAlpha(accentColor, 0.78) : EARNINGS_BORDER

  return (
    <div
      style={{
        flex: 1,
        background: EARNINGS_CARD,
        border: `1px solid ${borderColor}`,
        borderRadius: 20,
        padding: '26px 28px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        opacity: enter * (isDimmed ? 0.34 : 1),
        transform: `translateY(${(1 - enter) * 20}px) scale(${isFocused ? 1.016 : 1})`,
        boxShadow: isFocused ? `0 22px 58px ${mitAlpha(accentColor, 0.16)}` : '0 14px 36px rgba(0,0,0,0.4)',
      }}
    >
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <span style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: accentColor }}>
            FOCUS KPI · 0{index + 1}
          </span>
          {kpi.status && kpi.surprisePct != null && (
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 999,
                background: mitAlpha(kpi.status === 'BEAT' ? LONG_GRUEN : kpi.status === 'MISS' ? LONG_ROT : EARNINGS_SILVER, 0.15),
                border: `1px solid ${mitAlpha(kpi.status === 'BEAT' ? LONG_GRUEN : kpi.status === 'MISS' ? LONG_ROT : EARNINGS_SILVER, 0.45)}`,
                color: kpi.status === 'BEAT' ? LONG_GRUEN : kpi.status === 'MISS' ? LONG_ROT : EARNINGS_SILVER,
                fontFamily: LONG_MONO,
                fontWeight: 700,
                fontSize: 12,
              }}
            >
              {kpi.surprisePct > 0 ? '+' : ''}
              {kpi.surprisePct.toFixed(1)}% {kpi.status}
            </span>
          )}
        </div>

        <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 27, color: LONG_TEXT, marginTop: 10, lineHeight: 1.18 }}>
          {kpi.name}
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginTop: 22 }}>
          <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 52, color: LONG_TEXT, lineHeight: 1 }}>
            {kpi.actualDisplay}
          </div>
          {kpi.yoyDisplay && (
            <div
              style={{
                padding: '6px 12px',
                borderRadius: 10,
                background: mitAlpha(yoyColor, 0.14),
                border: `1px solid ${mitAlpha(yoyColor, 0.42)}`,
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 16,
                color: yoyColor,
              }}
            >
              {kpi.yoyDisplay}
            </div>
          )}
        </div>

        <div style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_MUTED, marginTop: 18, lineHeight: 1.4 }}>
          {kpi.whyItMovesStock}
        </div>
      </div>

      {/* Optionaler FILING NOTE Footer */}
      {kpi.filingNote ? (
        <div
          style={{
            marginTop: 20,
            paddingTop: 14,
            borderTop: `1px solid ${EARNINGS_BORDER}`,
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.5, color: accentColor }}>
            FILING NOTE
          </div>
          <div style={{ fontFamily: LONG_SANS, fontSize: 16, color: 'rgba(243,241,236,0.82)', marginTop: 5, lineHeight: 1.35 }}>
            {kpi.filingNote}
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 20, height: 1, background: EARNINGS_BORDER }} />
      )}
    </div>
  )
}
