/**
 * Kapitel 7: Vollbild-Vergleichsmatrix aller 5 Aktien (erzeugt Rewatches & Pause-Time).
 */
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { Top5VideoPlan } from '../../../lib/youtube/top5/top5-types'
import { LONG_DISPLAY, LONG_MONO, LONG_MUTED, LONG_SANS, LONG_TEXT } from '../../longform/long-look'

export const Ch07Top5Comparison: React.FC<{ plan: Top5VideoPlan }> = ({ plan }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const stocks = [...plan.comparison.stocks].sort((a, b) => a.rank - b.rank) // #1 oben!

  return (
    <AbsoluteFill style={{ background: '#0A0A0C', padding: '78px 96px 56px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
      <div>
        <div style={{ fontFamily: LONG_MONO, fontSize: 15, color: '#6EE7B7', letterSpacing: 1.8 }}>
          MASTER COMPARISON MATRIX
        </div>
        <h2 style={{ margin: '8px 0 0', fontFamily: LONG_DISPLAY, fontSize: 58, fontWeight: 800, color: LONG_TEXT, letterSpacing: -1.5 }}>
          All 5 Wide-Moat Stocks Side by Side
        </h2>
      </div>

      <div style={{ background: '#121216', borderRadius: 22, border: '1px solid rgba(255,255,255,0.1)', overflow: 'hidden' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '80px 1.6fr 1fr 0.9fr 1.2fr 1fr 1.1fr',
            padding: '18px 28px',
            borderBottom: '1px solid rgba(255,255,255,0.1)',
            fontFamily: LONG_MONO,
            fontSize: 14,
            color: LONG_MUTED,
            letterSpacing: 1.2,
          }}
        >
          <span>RANK</span>
          <span>COMPANY</span>
          <span style={{ textAlign: 'right' }}>DRAWDOWN</span>
          <span style={{ textAlign: 'right' }}>MOAT</span>
          <span style={{ textAlign: 'right' }}>VS 10Y MED.</span>
          <span style={{ textAlign: 'right' }}>5Y CAGR</span>
          <span style={{ textAlign: 'right' }}>STATUS</span>
        </div>

        {stocks.map((s, idx) => {
          const prog = spring({ frame: Math.max(0, frame - idx * 6), fps, config: { damping: 16 } })
          const y = interpolate(prog, [0, 1], [18, 0])
          const isTop = s.rank === 1
          return (
            <div
              key={s.ticker}
              style={{
                opacity: prog,
                transform: `translateY(${y}px)`,
                display: 'grid',
                gridTemplateColumns: '80px 1.6fr 1fr 0.9fr 1.2fr 1fr 1.1fr',
                alignItems: 'center',
                padding: '24px 28px',
                borderBottom: idx < stocks.length - 1 ? '1px solid rgba(255,255,255,0.06)' : 'none',
                background: isTop ? 'rgba(16,185,129,0.10)' : 'transparent',
              }}
            >
              <span style={{ fontFamily: LONG_MONO, fontSize: 26, fontWeight: 800, color: isTop ? '#FCD34D' : s.brandColor }}>
                #{s.rank}
              </span>
              <div>
                <span style={{ fontFamily: LONG_DISPLAY, fontSize: 28, fontWeight: 700, color: LONG_TEXT }}>
                  {s.companyName}
                </span>
                <span style={{ marginLeft: 12, fontFamily: LONG_MONO, fontSize: 16, color: s.brandColor }}>
                  {s.ticker}
                </span>
              </div>
              <span style={{ textAlign: 'right', fontFamily: LONG_MONO, fontSize: 22, fontWeight: 700, color: '#FCA5A5' }}>
                {s.drawdownPct.toFixed(1)}%
              </span>
              <span style={{ textAlign: 'right', fontFamily: LONG_MONO, fontSize: 22, color: LONG_TEXT }}>
                {s.moatScore.toFixed(1)}/10
              </span>
              <span
                style={{
                  textAlign: 'right',
                  fontFamily: LONG_MONO,
                  fontSize: 22,
                  color: (s.valuation.deltaVsMedianPct ?? 0) <= -10 ? '#6EE7B7' : LONG_TEXT,
                }}
              >
                {s.valuation.deltaVsMedianPct != null
                  ? `${s.valuation.deltaVsMedianPct > 0 ? '+' : ''}${s.valuation.deltaVsMedianPct.toFixed(1)}%`
                  : '—'}
              </span>
              <span style={{ textAlign: 'right', fontFamily: LONG_MONO, fontSize: 22, fontWeight: 700, color: '#38BDF8' }}>
                {s.valuation.implied5yBaseCagrPct != null ? `${s.valuation.implied5yBaseCagrPct.toFixed(1)}%` : '—'}
              </span>
              <span style={{ textAlign: 'right' }}>
                <span
                  style={{
                    fontFamily: LONG_MONO,
                    fontSize: 15,
                    fontWeight: 700,
                    padding: '6px 14px',
                    borderRadius: 999,
                    background: isTop ? 'rgba(16,185,129,0.22)' : 'rgba(255,255,255,0.08)',
                    color: isTop ? '#6EE7B7' : LONG_TEXT,
                  }}
                >
                  {s.valuation.buyZoneStatus}
                </span>
              </span>
            </div>
          )
        })}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_SANS, fontSize: 17, color: LONG_MUTED }}>
        <span>Which stock is on your watchlist? Comment below & subscribe for weekly quality audits.</span>
        <span style={{ fontFamily: LONG_MONO, fontSize: 13 }}>EDUCATIONAL ONLY · NOT FINANCIAL ADVICE</span>
      </div>
    </AbsoluteFill>
  )
}
