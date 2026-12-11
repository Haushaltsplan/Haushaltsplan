/**
 * Kapitel 1: The 10-Year Reality Check (00:00 – 01:45)
 * - Überlagerter 10Y-Backtest-Linienchart (Ticker A in Cyan #38BDF8, Ticker B in Amber #F59E0B, S&P 500 gestrichelt)
 * - Zwei Endwert-Badges (A vs. B) inkl. CAGR & Max Drawdown
 * - Return-Attribution-Overlay (Earnings Growth vs. Multiple Expansion vs. Dividends)
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
import {
  DUEL_BORDER,
  DUEL_CARD,
  DUEL_COLOR_A,
  DUEL_COLOR_B,
  DUEL_SPY,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  fmtPct,
  fmtUsd,
  mitAlpha,
} from '../duel-look'
import { activeDuelBeatAt, type TimedDuelBeat } from '../duel-timeline'

const X0 = 140
const X1 = 1760
const Y0 = 310
const Y1 = 900

export function Ch01DuelRealityCheck({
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
  const cmp = plan.comparison
  const a = cmp.companyA
  const b = cmp.companyB
  const { beat } = activeDuelBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const pts = cmp.backtestPoints
  const n = pts.length

  const geo = useMemo(() => {
    if (n < 2) return null
    const vals = pts.flatMap((p) => [p.stockAUsd, p.stockBUsd, p.spyUsd].filter((v): v is number => v != null && v > 0))
    const max = Math.max(...vals, 12000) * 1.08
    const min = Math.max(2000, Math.min(...vals, 10000) * 0.85)
    const x = (i: number) => X0 + ((X1 - X0) * i) / (n - 1)
    const y = (v: number) => Y1 - ((Y1 - Y0) * (v - min)) / Math.max(1, max - min)
    const gridTicks = [min, min + (max - min) * 0.33, min + (max - min) * 0.66, max]
    return { x, y, gridTicks }
  }, [pts, n])

  const raceEndFrame = Math.max(90, Math.round(durationInFrames * 0.72))
  const progress = interpolate(frame, [0, raceEndFrame], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })

  const curIdxFloat = progress * Math.max(0, n - 1)
  const curIdx = Math.min(n - 1, Math.floor(curIdxFloat))
  const nextIdx = Math.min(n - 1, curIdx + 1)
  const frac = curIdxFloat - curIdx

  const curA = n > 0 ? pts[curIdx]!.stockAUsd + (pts[nextIdx]!.stockAUsd - pts[curIdx]!.stockAUsd) * frac : 10_000
  const curB = n > 0 ? pts[curIdx]!.stockBUsd + (pts[nextIdx]!.stockBUsd - pts[curIdx]!.stockBUsd) * frac : 10_000
  const curSpy =
    n > 0 && pts[curIdx]!.spyUsd != null
      ? pts[curIdx]!.spyUsd! + ((pts[nextIdx]!.spyUsd ?? pts[curIdx]!.spyUsd!) - pts[curIdx]!.spyUsd!) * frac
      : null

  const buildPath = (pick: (idx: number) => number | null, curVal: number | null) => {
    if (!geo || n < 2 || curVal == null) return ''
    const v0 = pick(0)
    if (v0 == null) return ''
    let s = `M ${geo.x(0).toFixed(1)} ${geo.y(v0).toFixed(1)}`
    for (let i = 1; i <= curIdx; i++) {
      const v = pick(i)
      if (v != null) s += ` L ${geo.x(i).toFixed(1)} ${geo.y(v).toFixed(1)}`
    }
    if (curIdx < n - 1) {
      s += ` L ${geo.x(curIdxFloat).toFixed(1)} ${geo.y(curVal).toFixed(1)}`
    }
    return s
  }

  const pathA = useMemo(() => buildPath((i) => pts[i]!.stockAUsd, curA), [geo, pts, n, curIdx, curIdxFloat, curA])
  const pathB = useMemo(() => buildPath((i) => pts[i]!.stockBUsd, curB), [geo, pts, n, curIdx, curIdxFloat, curB])
  const pathSpy = useMemo(() => buildPath((i) => pts[i]!.spyUsd, curSpy), [geo, pts, n, curIdx, curIdxFloat, curSpy])

  const showAttribution = beat?.visualType === 'return_attribution' || focus.includes('attribution')
  const showOpenLoop = focus.includes('open_loop') || frame >= durationInFrames - 130
  const dimA = focus.includes('ticker_b')
  const dimB = focus.includes('ticker_a')

  const attrSpring = spring({
    frame: Math.max(0, frame - (beats.find((x) => x.visualType === 'return_attribution')?.localFrom ?? Math.round(durationInFrames * 0.6))),
    fps,
    config: { damping: 16, mass: 0.8 },
  })

  return (
    <AbsoluteFill style={{ padding: '76px 96px 60px' }}>
      {/* Header + Zwei Endwert-Badges (Ticker A & Ticker B) */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
            10-YEAR REALITY CHECK · $10,000 INVESTED ({cmp.startDate.slice(0, 4)}–{cmp.endDate.slice(0, 4)})
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 54, color: LONG_TEXT, marginTop: 6 }}>
            <span style={{ color: DUEL_COLOR_A }}>{a.ticker}</span> vs. <span style={{ color: DUEL_COLOR_B }}>{b.ticker}</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 18 }}>
          {/* Endwert-Badge Ticker A */}
          <div
            style={{
              background: DUEL_CARD,
              border: `1.5px solid ${dimA ? DUEL_BORDER : mitAlpha(DUEL_COLOR_A, 0.7)}`,
              borderRadius: 18,
              padding: '16px 24px',
              minWidth: 270,
              opacity: dimA ? 0.35 : 1,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, color: DUEL_COLOR_A }}>{a.ticker}</span>
              <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_GRUEN }}>{fmtPct(a.backtest.cagrPct)} CAGR</span>
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 38, color: LONG_TEXT, marginTop: 4 }}>
              {fmtUsd(curA)}
            </div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED, marginTop: 4 }}>
              Max DD: <span style={{ color: LONG_ROT }}>{fmtPct(a.backtest.maxDrawdown?.pct)}</span>
            </div>
          </div>

          {/* Endwert-Badge Ticker B */}
          <div
            style={{
              background: DUEL_CARD,
              border: `1.5px solid ${dimB ? DUEL_BORDER : mitAlpha(DUEL_COLOR_B, 0.7)}`,
              borderRadius: 18,
              padding: '16px 24px',
              minWidth: 270,
              opacity: dimB ? 0.35 : 1,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, color: DUEL_COLOR_B }}>{b.ticker}</span>
              <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_GRUEN }}>{fmtPct(b.backtest.cagrPct)} CAGR</span>
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 38, color: LONG_TEXT, marginTop: 4 }}>
              {fmtUsd(curB)}
            </div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED, marginTop: 4 }}>
              Max DD: <span style={{ color: LONG_ROT }}>{fmtPct(b.backtest.maxDrawdown?.pct)}</span>
            </div>
          </div>

          {/* SPY Benchmark Pill */}
          {cmp.spyEndUsd != null && (
            <div
              style={{
                background: DUEL_CARD,
                border: `1px solid ${DUEL_BORDER}`,
                borderRadius: 18,
                padding: '16px 20px',
                minWidth: 195,
              }}
            >
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>S&amp;P 500</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 32, color: DUEL_SPY, marginTop: 6 }}>
                {fmtUsd(curSpy)}
              </div>
              <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED, marginTop: 4 }}>
                {fmtPct(cmp.spyCagrPct)} CAGR
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Überlagerter 10Y-Backtest-Linienchart */}
      <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
        {geo?.gridTicks.map((val, i) => {
          const yy = geo.y(val)
          return (
            <g key={i}>
              <line x1={X0} y1={yy} x2={X1} y2={yy} stroke={LONG_LINIE} strokeWidth={1.2} />
              <text x={X0 - 16} y={yy + 5} textAnchor="end" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={15}>
                {fmtUsd(val)}
              </text>
            </g>
          )
        })}

        {/* SPY Benchmark */}
        {pathSpy && (
          <path d={pathSpy} fill="none" stroke={DUEL_SPY} strokeWidth={3} strokeDasharray="8 7" />
        )}

        {/* Ticker A & Ticker B Linien */}
        {pathA && (
          <path
            d={pathA}
            fill="none"
            stroke={DUEL_COLOR_A}
            strokeWidth={dimA ? 2.5 : 5}
            opacity={dimA ? 0.35 : 1}
          />
        )}
        {pathB && (
          <path
            d={pathB}
            fill="none"
            stroke={DUEL_COLOR_B}
            strokeWidth={dimB ? 2.5 : 5}
            opacity={dimB ? 0.35 : 1}
          />
        )}

        {/* Endpunkte */}
        {geo && n > 1 && (
          <>
            <circle cx={geo.x(curIdxFloat)} cy={geo.y(curA)} r={7} fill={DUEL_COLOR_A} opacity={dimA ? 0.35 : 1} />
            <circle cx={geo.x(curIdxFloat)} cy={geo.y(curB)} r={7} fill={DUEL_COLOR_B} opacity={dimB ? 0.35 : 1} />
          </>
        )}
      </svg>

      {/* Return Attribution Overlay (Earnings Growth vs. Multiple Expansion) */}
      {showAttribution && (
        <div
          style={{
            position: 'absolute',
            left: 140,
            right: 160,
            bottom: showOpenLoop ? 132 : 52,
            background: 'rgba(18,18,22,0.95)',
            border: `1px solid ${DUEL_BORDER}`,
            borderRadius: 20,
            padding: '20px 28px',
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 28,
            opacity: attrSpring,
            transform: `translateY(${(1 - attrSpring) * 20}px)`,
          }}
        >
          {[
            { co: a, color: DUEL_COLOR_A },
            { co: b, color: DUEL_COLOR_B },
          ].map(({ co, color }) => (
            <div key={co.ticker} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, color }}>
                  {co.ticker} RETURN ATTRIBUTION ({fmtPct(co.backtest.cagrPct)} TOTAL CAGR)
                </span>
              </div>
              <div style={{ display: 'flex', gap: 18, fontFamily: LONG_SANS, fontSize: 17, color: LONG_TEXT }}>
                <span>
                  Earnings Growth:{' '}
                  <strong style={{ color: LONG_GRUEN }}>
                    {co.backtest.earningsCagr10yPct != null ? fmtPct(co.backtest.earningsCagr10yPct) : 'N/A'}
                  </strong>
                </span>
                <span>
                  Multiple Expansion:{' '}
                  <strong style={{ color: (co.backtest.multipleExpansionPp ?? 0) >= 0 ? color : LONG_ROT }}>
                    {co.backtest.multipleExpansionPp != null
                      ? `${co.backtest.multipleExpansionPp > 0 ? '+' : ''}${co.backtest.multipleExpansionPp.toFixed(1)} pp`
                      : 'N/A'}
                  </strong>
                </span>
                {co.backtest.dividendContributionPp != null && co.backtest.dividendContributionPp > 0 && (
                  <span>
                    Dividends: <strong>+{co.backtest.dividendContributionPp.toFixed(1)} pp</strong>
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Open Loop Badge am Kapitelende */}
      {showOpenLoop && (
        <div
          style={{
            position: 'absolute',
            left: 140,
            right: 160,
            bottom: 42,
            background: DUEL_CARD,
            border: `1.5px solid ${mitAlpha(DUEL_COLOR_A, 0.55)}`,
            borderRadius: 16,
            padding: '14px 26px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 2, color: DUEL_COLOR_A }}>CORE QUESTION</span>
          <span style={{ fontFamily: LONG_SERIF, fontSize: 28, color: LONG_TEXT }}>
            Which compounder offers the stronger risk-adjusted return from today’s valuation?
          </span>
        </div>
      )}
    </AbsoluteFill>
  )
}
