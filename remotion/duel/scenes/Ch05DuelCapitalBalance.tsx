/**
 * Kapitel 5: Capital Efficiency & Balance Sheet (09:00 – 11:00)
 * - Zwei nebeneinanderliegende ROIC-vs.-WACC-Panels (Ticker A links, Ticker B rechts)
 * - Parallele Balance-Sheet- & Capital-Allocation-Cards (Net Debt/EBITDA, Debt vs. Cash, Buybacks/Dividenden)
 */
import { useMemo } from 'react'
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { computeCh05SyncPlan } from '../../../lib/youtube/duel/duel-scene-sync'
import type { DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
import {
  DUEL_BORDER,
  DUEL_CARD,
  DUEL_CARD_ELEVATED,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  duelColorsOf,
  fmtMoneyM,
  fmtMult,
  fmtPct,
  mitAlpha,
} from '../duel-look'
import { activeDuelBeatAt, type TimedDuelBeat } from '../duel-timeline'

export function Ch05DuelCapitalBalance({
  plan,
  beats,
  durationInFrames,
}: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const { colorA, colorB } = duelColorsOf(plan)
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB
  const { beat } = activeDuelBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const sync = useMemo(
    () => computeCh05SyncPlan({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const showBalance = sync.showBalanceAt(frame)
  const activeCo = sync.activeCompanyAt(frame, focus)
  const anim = spring({ frame, fps, config: { damping: 18, mass: 0.85 } })

  const maxRoicScale = Math.max(
    35,
    a.capitalBalance.roicPct ?? 20,
    b.capitalBalance.roicPct ?? 20,
    ...a.capitalBalance.roicSeries.map((x) => x.roicPct),
    ...b.capitalBalance.roicSeries.map((x) => x.roicPct),
  ) * 1.12

  const panels = [
    { co: a, color: colorA, dim: activeCo === 'b' },
    { co: b, color: colorB, dim: activeCo === 'a' },
  ]

  return (
    <AbsoluteFill style={{ padding: '74px 96px 52px' }}>
      <div style={{ marginBottom: 22 }}>
        <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
          CAPITAL EFFICIENCY &amp; BALANCE SHEET · VALUE SPREAD
        </div>
        <div style={{ fontFamily: LONG_SERIF, fontSize: 52, color: LONG_TEXT, marginTop: 4 }}>
          {showBalance ? 'Balance Sheet Strength & Capital Allocation' : 'ROIC vs. WACC Value Spread'}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28, flex: 1 }}>
        {panels.map(({ co, color, dim }) => {
          const cb = co.capitalBalance
          const spread = cb.valueSpreadPp
          const spreadPositive = (spread ?? 0) >= 0
          const ndColor =
            cb.netDebtUsdM <= 0 || (cb.netDebtToEbitda ?? 99) < 1.5
              ? LONG_GRUEN
              : (cb.netDebtToEbitda ?? 0) <= 3
                ? '#FBBF24'
                : LONG_ROT

          const pts = cb.roicSeries.slice(-6)
          const waccPctY = 230 - (cb.waccPct / maxRoicScale) * 190

          return (
            <div
              key={co.ticker}
              style={{
                background: DUEL_CARD,
                border: `1.5px solid ${dim ? DUEL_BORDER : mitAlpha(color, 0.55)}`,
                borderRadius: 22,
                padding: '24px 28px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                opacity: dim ? 0.35 : 1,
              }}
            >
              {/* Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 30, color }}>{co.ticker}</span>
                  <span style={{ fontFamily: LONG_SANS, fontSize: 17, color: LONG_MUTED }}>{co.companyName}</span>
                </div>
                <div
                  style={{
                    background: mitAlpha(spreadPositive ? LONG_GRUEN : LONG_ROT, 0.14),
                    border: `1px solid ${spreadPositive ? LONG_GRUEN : LONG_ROT}`,
                    color: spreadPositive ? LONG_GRUEN : LONG_ROT,
                    fontFamily: LONG_MONO,
                    fontWeight: 800,
                    fontSize: 14,
                    padding: '5px 12px',
                    borderRadius: 999,
                  }}
                >
                  SPREAD: {spread != null ? `${spread > 0 ? '+' : ''}${spread.toFixed(1)} pp` : '—'}
                </div>
              </div>

              {/* ROIC vs WACC Panel */}
              <div
                style={{
                  background: DUEL_CARD_ELEVATED,
                  border: `1px solid ${mitAlpha(color, !showBalance ? 0.55 : 0.12)}`,
                  borderRadius: 16,
                  padding: '16px 20px',
                  marginTop: 14,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>
                    ROIC: <strong style={{ color, fontSize: 22 }}>{fmtPct(cb.roicPct)}</strong>
                  </span>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_ROT }}>
                    WACC HURDLE: <strong>{fmtPct(cb.waccPct)}</strong>
                  </span>
                </div>

                <svg width={760} height={260} style={{ width: '100%', height: 220 }}>
                  {pts.map((p, idx) => {
                    const slotW = 700 / Math.max(1, pts.length)
                    const barW = Math.min(62, slotW * 0.56)
                    const cx = 45 + slotW * (idx + 0.5)
                    const h = (Math.max(0, p.roicPct) / maxRoicScale) * 190 * anim
                    const yTop = 230 - h
                    return (
                      <g key={p.year}>
                        <rect
                          x={cx - barW / 2}
                          y={yTop}
                          width={barW}
                          height={h}
                          rx={6}
                          fill={p.roicPct >= cb.waccPct ? mitAlpha(color, 0.85) : mitAlpha(LONG_ROT, 0.65)}
                        />
                        <text x={cx} y={yTop - 6} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_MONO} fontSize={13}>
                          {p.roicPct.toFixed(0)}%
                        </text>
                        <text x={cx} y={252} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={13}>
                          {p.year}
                        </text>
                      </g>
                    )
                  })}
                  {/* Rote WACC-Basislinie */}
                  <line x1={25} y1={waccPctY} x2={740} y2={waccPctY} stroke={LONG_ROT} strokeWidth={2.5} strokeDasharray="7 5" />
                </svg>
              </div>

              {/* Balance Sheet & Capital Allocation Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr 1fr',
                  gap: 12,
                  marginTop: 14,
                  padding: 6,
                  borderRadius: 16,
                  border: `1px solid ${mitAlpha(color, showBalance ? 0.55 : 0.12)}`,
                }}
              >
                <div style={{ background: DUEL_CARD_ELEVATED, borderRadius: 14, padding: '12px 14px' }}>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED }}>NET DEBT / EBITDA</div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 25, color: ndColor, marginTop: 4 }}>
                    {cb.netDebtUsdM <= 0 ? 'NET CASH' : fmtMult(cb.netDebtToEbitda)}
                  </div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED, marginTop: 2 }}>
                    {fmtMoneyM(cb.netDebtUsdM, co.currency)}
                  </div>
                </div>

                <div style={{ background: DUEL_CARD_ELEVATED, borderRadius: 14, padding: '12px 14px' }}>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED }}>CASH vs DEBT</div>
                  <div style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 16, color: LONG_GRUEN, marginTop: 6 }}>
                    Cash {fmtMoneyM(cb.cashUsdM, co.currency)}
                  </div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED, marginTop: 2 }}>
                    Debt {fmtMoneyM(cb.totalDebtUsdM, co.currency)}
                  </div>
                </div>

                <div style={{ background: DUEL_CARD_ELEVATED, borderRadius: 14, padding: '12px 14px' }}>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED }}>BUYBACKS / YIELD</div>
                  <div style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 16, color, marginTop: 6 }}>
                    {fmtMoneyM(cb.buybacksTtmM, co.currency)}
                  </div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED, marginTop: 2 }}>
                    Div {cb.dividendYieldPct != null ? `${cb.dividendYieldPct.toFixed(2)}%` : '0.0%'}
                  </div>
                </div>
              </div>

              <div style={{ fontFamily: LONG_SANS, fontSize: 15, color: LONG_MUTED, marginTop: 12, lineHeight: 1.35 }}>
                {cb.capitalAllocationSummary}
              </div>
            </div>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}
