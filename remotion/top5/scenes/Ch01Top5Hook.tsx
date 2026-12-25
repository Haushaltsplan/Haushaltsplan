/**
 * Kapitel 1: Autoplay-optimierter Kinetic-Hook für „Top 5 Buy Zone“.
 * - Frame 0 zeigt sofort große, stumm lesbare Typografie + 4 Karten mit Drawdowns.
 * - #1 bleibt als goldener Mystery-Slot verdeckt (Retention-Hebel!).
 */
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { Top5VideoPlan } from '../../../lib/youtube/top5/top5-types'
import { LONG_DISPLAY, LONG_MONO, LONG_SANS, LONG_TEXT } from '../../longform/long-look'

export const Ch01Top5Hook: React.FC<{ plan: Top5VideoPlan }> = ({ plan }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const stocks = [...plan.comparison.stocks].sort((a, b) => b.rank - a.rank)
  const minAbs = Math.abs(Math.round(plan.comparison.minDrawdownPct))
  const maxAbs = Math.abs(Math.round(plan.comparison.maxDrawdownPct))

  const titleOp = interpolate(frame, [0, 10], [0.85, 1], { extrapolateRight: 'clamp' })
  const titleY = interpolate(spring({ frame, fps, config: { damping: 16 } }), [0, 1], [18, 0])

  return (
    <AbsoluteFill
      style={{
        background: '#0A0A0C',
        padding: '84px 96px 64px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      {/* Top headline — sofort auf Frame 0 stumm lesbar! */}
      <div style={{ opacity: titleOp, transform: `translateY(${titleY}px)` }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            padding: '6px 14px',
            borderRadius: 999,
            border: '1px solid rgba(16,185,129,0.45)',
            background: 'rgba(16,185,129,0.12)',
            marginBottom: 18,
          }}
        >
          <span style={{ fontFamily: LONG_MONO, fontSize: 15, fontWeight: 700, color: '#6EE7B7', letterSpacing: 1.5 }}>
            5 WIDE-MOAT STOCKS · DOWN {minAbs}%–{maxAbs}%
          </span>
        </div>

        <h1
          style={{
            margin: 0,
            fontFamily: LONG_DISPLAY,
            fontSize: 82,
            lineHeight: 1.02,
            fontWeight: 800,
            color: LONG_TEXT,
            letterSpacing: -2,
          }}
        >
          Quality Compounders{' '}
          <span style={{ color: '#10B981' }}>in the Buy Zone</span>
        </h1>
        <p
          style={{
            margin: '16px 0 0',
            fontFamily: LONG_SANS,
            fontSize: 28,
            color: 'rgba(243,241,236,0.72)',
          }}
        >
          Drawdown · Bear Case · Moat Audit · 10-Year Valuation Corridor
        </p>
      </div>

      {/* 5-Card Countdown Grid (#5..#2 offen, #1 geheim!) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 22, marginTop: 28 }}>
        {stocks.map((s, idx) => {
          const isMystery = s.rank === 1
          const delay = idx * 6
          const prog = spring({ frame: Math.max(0, frame - delay), fps, config: { damping: 14, stiffness: 130 } })
          const cardY = interpolate(prog, [0, 1], [32, 0])
          const cardOp = interpolate(prog, [0, 1], [0, 1])

          return (
            <div
              key={s.ticker}
              style={{
                opacity: cardOp,
                transform: `translateY(${cardY}px)`,
                borderRadius: 22,
                padding: '28px 24px',
                background: isMystery
                  ? 'linear-gradient(160deg, rgba(245,158,11,0.18), rgba(18,18,22,0.96))'
                  : '#121216',
                border: isMystery
                  ? '2px solid rgba(245,158,11,0.65)'
                  : `1px solid ${s.brandColor}44`,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                minHeight: 330,
                boxShadow: isMystery ? '0 0 42px rgba(245,158,11,0.18)' : 'none',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span
                  style={{
                    fontFamily: LONG_MONO,
                    fontSize: 22,
                    fontWeight: 800,
                    color: isMystery ? '#FCD34D' : s.brandColor,
                  }}
                >
                  #{s.rank}
                </span>
                <span
                  style={{
                    fontFamily: LONG_MONO,
                    fontSize: 16,
                    fontWeight: 700,
                    padding: '4px 10px',
                    borderRadius: 8,
                    background: 'rgba(239,68,68,0.16)',
                    color: '#FCA5A5',
                  }}
                >
                  {s.drawdownPct.toFixed(1)}%
                </span>
              </div>

              <div>
                <div
                  style={{
                    fontFamily: LONG_DISPLAY,
                    fontSize: isMystery ? 48 : 42,
                    fontWeight: 800,
                    color: isMystery ? '#FCD34D' : LONG_TEXT,
                    letterSpacing: -1,
                  }}
                >
                  {isMystery ? '???' : s.ticker}
                </div>
                <div
                  style={{
                    marginTop: 6,
                    fontFamily: LONG_SANS,
                    fontSize: 20,
                    color: 'rgba(243,241,236,0.68)',
                  }}
                >
                  {isMystery ? 'Top Buy Zone Pick' : s.companyName}
                </div>
              </div>

              <div
                style={{
                  borderTop: '1px solid rgba(255,255,255,0.08)',
                  paddingTop: 14,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontFamily: LONG_MONO,
                  fontSize: 16,
                }}
              >
                <span style={{ color: 'rgba(243,241,236,0.55)' }}>
                  {isMystery ? 'Moat #1' : `Moat ${s.moatScore.toFixed(1)}/10`}
                </span>
                <span style={{ color: '#6EE7B7', fontWeight: 700 }}>
                  {s.valuation.buyZoneStatus}
                </span>
              </div>
            </div>
          )
        })}
      </div>

      <div
        style={{
          fontFamily: LONG_MONO,
          fontSize: 15,
          color: 'rgba(243,241,236,0.45)',
          display: 'flex',
          justifyContent: 'space-between',
        }}
      >
        <span>EDUCATIONAL ANALYSIS · NOT FINANCIAL ADVICE</span>
        <span>DAILY MOAT</span>
      </div>
    </AbsoluteFill>
  )
}
