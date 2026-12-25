/**
 * Einzelaktien-Szene (~2:15 Min.) für Rang #5 bis #1 in „Top 5 Buy Zone“.
 * 4 synchronisierte Visual-Beats:
 *  1. `drawdown_bear_case`   — 1Y Drawdown-Chart, 52W-Hoch & Bear Case
 *  2. `moat_deep_dive`       — 5 ROTIERENDE visuelle Moat-Linsen (YPP Anti-Repetition!)
 *  3. `valuation_buy_zone`   — 10Y-Bewertungskorridor, FCF Yield & Implied 5Y CAGR
 *  4. `verdict_bridge`       — Verdict-Karte + Überleitung zum nächsten Rang
 */
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { Top5StockData } from '../../../lib/youtube/top5/top5-types'
import { LONG_DISPLAY, LONG_MONO, LONG_MUTED, LONG_SANS, LONG_TEXT } from '../../longform/long-look'
import type { TimedTop5Beat } from '../top5-timeline'

function fmtMoney(n: number, currency: string): string {
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$'
  return `${sym}${n.toFixed(n >= 100 ? 0 : 2)}`
}

function DrawdownChartSvg({ stock, progress }: { stock: Top5StockData; progress: number }) {
  const pts = stock.priceSeries1y
  if (pts.length < 2) {
    return (
      <div style={{ height: 320, display: 'flex', alignItems: 'center', justifyContent: 'center', color: LONG_MUTED }}>
        1Y price series unavailable
      </div>
    )
  }
  const W = 940
  const H = 310
  const padX = 28
  const padY = 24
  const closes = pts.map((p) => p.close)
  const minV = Math.min(...closes) * 0.96
  const maxV = Math.max(...closes) * 1.03
  const span = Math.max(0.01, maxV - minV)

  const toX = (i: number) => padX + (i / (pts.length - 1)) * (W - padX * 2)
  const toY = (v: number) => H - padY - ((v - minV) / span) * (H - padY * 2)

  const highY = toY(stock.high52w)
  const visibleCount = Math.max(2, Math.round(progress * pts.length))
  const sub = pts.slice(0, visibleCount)
  const linePath = sub.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.close).toFixed(1)}`).join(' ')
  const areaPath = `${linePath} L ${toX(sub.length - 1).toFixed(1)} ${H - padY} L ${toX(0).toFixed(1)} ${H - padY} Z`
  const last = sub[sub.length - 1]!

  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ overflow: 'visible' }}>
      <line x1={padX} y1={highY} x2={W - padX} y2={highY} stroke="rgba(239,68,68,0.45)" strokeDasharray="6 6" strokeWidth={2} />
      <text x={padX + 6} y={highY - 8} fill="#FCA5A5" fontFamily={LONG_MONO} fontSize={15} fontWeight={700}>
        52W HIGH · {fmtMoney(stock.high52w, stock.currency)}
      </text>
      <path d={areaPath} fill={`${stock.brandColor}24`} />
      <path d={linePath} fill="none" stroke={stock.brandColor} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={toX(sub.length - 1)} cy={toY(last.close)} r={7} fill={stock.brandColor} />
    </svg>
  )
}

function ValuationChartSvg({ stock, progress }: { stock: Top5StockData; progress: number }) {
  const pts = stock.valuation.series
  if (pts.length < 2) {
    return (
      <div style={{ height: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', color: LONG_MUTED }}>
        Historical multiple series unavailable
      </div>
    )
  }
  const W = 940
  const H = 300
  const padX = 48
  const padY = 26
  const vals = pts.map((p) => p.value)
  if (stock.valuation.current != null) vals.push(stock.valuation.current)
  if (stock.valuation.tenYearMedian != null) vals.push(stock.valuation.tenYearMedian)
  const minV = Math.min(...vals) * 0.85
  const maxV = Math.max(...vals) * 1.12
  const span = Math.max(0.1, maxV - minV)

  const toX = (i: number) => padX + (i / (pts.length - 1)) * (W - padX * 2)
  const toY = (v: number) => H - padY - ((v - minV) / span) * (H - padY * 2)

  const visibleCount = Math.max(2, Math.round(progress * pts.length))
  const sub = pts.slice(0, visibleCount)
  const linePath = sub.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.value).toFixed(1)}`).join(' ')

  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`}>
      {stock.valuation.p25 != null && stock.valuation.p75 != null ? (
        <rect
          x={padX}
          y={toY(stock.valuation.p75)}
          width={W - padX * 2}
          height={Math.max(4, toY(stock.valuation.p25) - toY(stock.valuation.p75))}
          fill="rgba(16,185,129,0.10)"
          rx={6}
        />
      ) : null}
      {stock.valuation.tenYearMedian != null ? (
        <>
          <line
            x1={padX}
            y1={toY(stock.valuation.tenYearMedian)}
            x2={W - padX}
            y2={toY(stock.valuation.tenYearMedian)}
            stroke="rgba(243,241,236,0.5)"
            strokeDasharray="7 6"
            strokeWidth={2}
          />
          <text x={W - padX - 4} y={toY(stock.valuation.tenYearMedian) - 8} textAnchor="end" fill="#E4E4E7" fontFamily={LONG_MONO} fontSize={14} fontWeight={700}>
            10Y MEDIAN {stock.valuation.tenYearMedian.toFixed(1)}x
          </text>
        </>
      ) : null}
      <path d={linePath} fill="none" stroke="#38BDF8" strokeWidth={4} strokeLinejoin="round" />
      {sub.map((p, i) => (
        <text key={p.year} x={toX(i)} y={H - 4} textAnchor="middle" fill="rgba(243,241,236,0.48)" fontFamily={LONG_MONO} fontSize={13}>
          {p.year}
        </text>
      ))}
      {stock.valuation.current != null ? (
        <circle cx={toX(pts.length - 1)} cy={toY(stock.valuation.current)} r={8} fill="#10B981" stroke="#0A0A0C" strokeWidth={3} />
      ) : null}
    </svg>
  )
}

/** 5 verschiedene visuelle Moat-Linsen (YPP-Schutz gegen repetitives Template-Design). */
function MoatMetricLens({ stock, prog }: { stock: Top5StockData; prog: number }) {
  const bar = (label: string, value: number, maxVal: number, color: string, displayVal: string) => {
    const widthPct = Math.max(4, Math.min(100, (value / Math.max(1, maxVal)) * 100 * prog))
    return (
      <div key={label} style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontFamily: LONG_MONO, fontSize: 18 }}>
          <span style={{ color: 'rgba(243,241,236,0.82)' }}>{label}</span>
          <span style={{ color: LONG_TEXT, fontWeight: 700 }}>{displayVal}</span>
        </div>
        <div style={{ height: 18, borderRadius: 9, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${widthPct}%`, borderRadius: 9, background: color }} />
        </div>
      </div>
    )
  }

  switch (stock.moatVisualVariant) {
    case 'roic_wacc': {
      const roic = stock.roicPct ?? 20
      const wacc = stock.waccPct
      const maxVal = Math.max(roic, wacc, 25) * 1.15
      const spread = roic - wacc
      return (
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: stock.brandColor, letterSpacing: 1.4, marginBottom: 14 }}>
            LENS · CAPITAL EFFICIENCY (ROIC VS. WACC)
          </div>
          {bar('ROIC', roic, maxVal, '#10B981', `${roic.toFixed(1)}%`)}
          {bar('WACC (Cost of Capital)', wacc, maxVal, '#F59E0B', `${wacc.toFixed(1)}%`)}
          <div style={{ marginTop: 22, padding: '16px 20px', borderRadius: 14, background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.4)' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: '#6EE7B7' }}>ECONOMIC VALUE SPREAD</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontSize: 44, fontWeight: 800, color: '#6EE7B7' }}>
              {spread >= 0 ? '+' : ''}{spread.toFixed(1)} pp
            </div>
          </div>
        </div>
      )
    }
    case 'margin_power': {
      const gm = stock.grossMarginPct ?? 60
      const om = stock.operatingMarginPct ?? 28
      const fcfm = stock.fcfMarginPct ?? 22
      return (
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: stock.brandColor, letterSpacing: 1.4, marginBottom: 14 }}>
            LENS · PRICING POWER & MARGIN STACK
          </div>
          {bar('Gross Margin', gm, 100, stock.brandColor, `${gm.toFixed(1)}%`)}
          {bar('Operating Margin', om, 100, '#10B981', `${om.toFixed(1)}%`)}
          {bar('FCF Margin', fcfm, 100, '#38BDF8', `${fcfm.toFixed(1)}%`)}
        </div>
      )
    }
    case 'fcf_compounding': {
      const pts = stock.annualSeries.filter((a) => a.fcfMarginPct != null).slice(-5)
      const maxVal = Math.max(25, ...pts.map((p) => p.fcfMarginPct ?? 0)) * 1.15
      return (
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: stock.brandColor, letterSpacing: 1.4, marginBottom: 14 }}>
            LENS · MULTI-YEAR FCF MARGIN COMPOUNDING
          </div>
          {pts.length >= 2
            ? pts.map((p) => bar(String(p.year), p.fcfMarginPct ?? 0, maxVal, '#38BDF8', `${(p.fcfMarginPct ?? 0).toFixed(1)}%`))
            : bar('Current FCF Margin', stock.fcfMarginPct ?? 20, 60, '#38BDF8', `${(stock.fcfMarginPct ?? 20).toFixed(1)}%`)}
        </div>
      )
    }
    case 'revenue_scale': {
      const pts = stock.annualSeries.filter((a) => a.revenueUsdM != null).slice(-5)
      const maxVal = Math.max(1, ...pts.map((p) => p.revenueUsdM ?? 0)) * 1.12
      return (
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: stock.brandColor, letterSpacing: 1.4, marginBottom: 14 }}>
            LENS · REVENUE SCALE {stock.revCagr5yPct != null ? `(${stock.revCagr5yPct.toFixed(1)}% 5Y CAGR)` : ''}
          </div>
          {pts.length >= 2
            ? pts.map((p) =>
                bar(
                  String(p.year),
                  p.revenueUsdM ?? 0,
                  maxVal,
                  stock.brandColor,
                  `$${((p.revenueUsdM ?? 0) / 1000).toFixed(1)}B`,
                ),
              )
            : bar('Operating Margin', stock.operatingMarginPct ?? 20, 100, stock.brandColor, `${(stock.operatingMarginPct ?? 20).toFixed(1)}%`)}
        </div>
      )
    }
    case 'moat_pillars':
    default:
      return (
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: stock.brandColor, letterSpacing: 1.4, marginBottom: 14 }}>
            LENS · 4-PILLAR MOAT SCORECARD ({stock.moatScore.toFixed(1)}/10)
          </div>
          {stock.moatPillars.slice(0, 4).map((p) => bar(p.label, p.score, 10, stock.brandColor, `${p.score.toFixed(1)}/10`))}
        </div>
      )
  }
}

export const Top5StockScene: React.FC<{
  stock: Top5StockData
  nextStock?: Top5StockData | null
  beats: TimedTop5Beat[]
}> = ({ stock, nextStock, beats }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  const activeBeat =
    beats.find((b) => frame >= b.localFrom && frame < b.localTo) ?? beats[0]
  const beatLocalFrame = activeBeat ? Math.max(0, frame - activeBeat.localFrom) : frame
  const beatProg = interpolate(spring({ frame: beatLocalFrame, fps, config: { damping: 18 } }), [0, 1], [0, 1])
  const chartProg = interpolate(beatLocalFrame, [0, 42], [0.15, 1], { extrapolateRight: 'clamp' })

  return (
    <AbsoluteFill style={{ background: '#0A0A0C', padding: '74px 96px 56px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
      {/* Company Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: 16,
              background: stock.brandColor,
              color: '#0A0A0C',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: LONG_DISPLAY,
              fontWeight: 900,
              fontSize: 32,
            }}
          >
            #{stock.rank}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
              <span style={{ fontFamily: LONG_DISPLAY, fontSize: 48, fontWeight: 800, color: LONG_TEXT, letterSpacing: -1 }}>
                {stock.companyName}
              </span>
              <span style={{ fontFamily: LONG_MONO, fontSize: 22, color: stock.brandColor, fontWeight: 700 }}>
                {stock.ticker}
              </span>
            </div>
            <div style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_MUTED }}>
              {stock.sector} · Moat: <strong style={{ color: '#6EE7B7' }}>{stock.moatVerdict} ({stock.moatScore.toFixed(1)}/10)</strong>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 14 }}>
          <div style={{ padding: '10px 18px', borderRadius: 12, background: '#121216', border: '1px solid rgba(255,255,255,0.09)', textAlign: 'right' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>PRICE</div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 24, fontWeight: 700, color: LONG_TEXT }}>
              {fmtMoney(stock.currentPrice, stock.currency)}
            </div>
          </div>
          <div style={{ padding: '10px 18px', borderRadius: 12, background: 'rgba(239,68,68,0.14)', border: '1px solid rgba(239,68,68,0.45)', textAlign: 'right' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: '#FCA5A5' }}>52W DRAWDOWN</div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 24, fontWeight: 800, color: '#FCA5A5' }}>
              {stock.drawdownPct.toFixed(1)}%
            </div>
          </div>
        </div>
      </div>

      {/* Main Beat Content */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center' }}>
        {(!activeBeat || activeBeat.visualType === 'drawdown_bear_case') ? (
          <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '1.35fr 0.85fr', gap: 32, opacity: interpolate(beatProg, [0, 1], [0.2, 1]) }}>
            <div style={{ background: '#121216', borderRadius: 22, padding: '26px 28px', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED, letterSpacing: 1.4, marginBottom: 10 }}>
                1-YEAR PRICE & DRAWDOWN
              </div>
              <DrawdownChartSvg stock={stock} progress={chartProg} />
            </div>
            <div style={{ background: 'rgba(245,158,11,0.09)', borderRadius: 22, padding: '30px 30px', border: '1px solid rgba(245,158,11,0.4)', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 15, fontWeight: 700, color: '#FCD34D', letterSpacing: 1.5, marginBottom: 14 }}>
                WHY THE MARKET IS SELLING (BEAR CASE)
              </div>
              <p style={{ margin: 0, fontFamily: LONG_SANS, fontSize: 27, lineHeight: 1.42, color: LONG_TEXT }}>
                {stock.bearCaseSummary}
              </p>
            </div>
          </div>
        ) : activeBeat.visualType === 'moat_deep_dive' ? (
          <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1.15fr', gap: 32, opacity: interpolate(beatProg, [0, 1], [0.2, 1]) }}>
            <div style={{ background: '#121216', borderRadius: 22, padding: '30px 32px', border: `1px solid ${stock.brandColor}44` }}>
              <MoatMetricLens stock={stock} prog={chartProg} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <div style={{ background: '#121216', borderRadius: 22, padding: '26px 28px', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: '#6EE7B7', letterSpacing: 1.4, marginBottom: 14 }}>
                  LONG-TERM MOAT ARGUMENTS
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {stock.moatArguments.slice(0, 3).map((arg, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                      <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 18, color: stock.brandColor }}>
                        0{idx + 1}
                      </span>
                      <span style={{ fontFamily: LONG_SANS, fontSize: 22, lineHeight: 1.38, color: LONG_TEXT }}>
                        {arg}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ background: 'rgba(239,68,68,0.09)', borderRadius: 16, padding: '18px 24px', border: '1px solid rgba(239,68,68,0.35)' }}>
                <span style={{ fontFamily: LONG_MONO, fontSize: 13, fontWeight: 700, color: '#FCA5A5', letterSpacing: 1.2 }}>
                  HONEST KEY RISK ·{' '}
                </span>
                <span style={{ fontFamily: LONG_SANS, fontSize: 19, color: 'rgba(243,241,236,0.9)' }}>
                  {stock.keyRisk}
                </span>
              </div>
            </div>
          </div>
        ) : activeBeat.visualType === 'valuation_buy_zone' ? (
          <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '1.35fr 0.85fr', gap: 32, opacity: interpolate(beatProg, [0, 1], [0.2, 1]) }}>
            <div style={{ background: '#121216', borderRadius: 22, padding: '26px 28px', border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED, letterSpacing: 1.4, marginBottom: 10 }}>
                10-YEAR VALUATION CORRIDOR · {stock.valuation.metricLabel.toUpperCase()}
              </div>
              <ValuationChartSvg stock={stock} progress={chartProg} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, justifyContent: 'center' }}>
              <div style={{ background: 'rgba(16,185,129,0.12)', borderRadius: 18, padding: '22px 24px', border: '1px solid rgba(16,185,129,0.5)' }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: '#6EE7B7', letterSpacing: 1.4 }}>STATUS</div>
                <div style={{ fontFamily: LONG_DISPLAY, fontSize: 44, fontWeight: 800, color: '#6EE7B7', marginTop: 4 }}>
                  {stock.valuation.buyZoneStatus}
                </div>
                {stock.valuation.deltaVsMedianPct != null ? (
                  <div style={{ fontFamily: LONG_MONO, fontSize: 18, color: LONG_TEXT, marginTop: 6 }}>
                    {stock.valuation.current?.toFixed(1)}x vs. {stock.valuation.tenYearMedian?.toFixed(1)}x median (
                    {stock.valuation.deltaVsMedianPct > 0 ? '+' : ''}
                    {stock.valuation.deltaVsMedianPct.toFixed(1)}%)
                  </div>
                ) : null}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                <div style={{ background: '#121216', borderRadius: 16, padding: '18px 20px', border: '1px solid rgba(255,255,255,0.09)' }}>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>IMPLIED 5Y BASE</div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontSize: 36, fontWeight: 800, color: '#38BDF8', marginTop: 4 }}>
                    {stock.valuation.implied5yBaseCagrPct != null ? `${stock.valuation.implied5yBaseCagrPct.toFixed(1)}%` : '—'}
                  </div>
                </div>
                <div style={{ background: '#121216', borderRadius: 16, padding: '18px 20px', border: '1px solid rgba(255,255,255,0.09)' }}>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>FCF YIELD</div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontSize: 36, fontWeight: 800, color: LONG_TEXT, marginTop: 4 }}>
                    {stock.valuation.fcfYieldPct != null ? `${stock.valuation.fcfYieldPct.toFixed(1)}%` : '—'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div style={{ width: '100%', background: '#121216', borderRadius: 24, padding: '44px 52px', border: `2px solid ${stock.brandColor}55`, opacity: interpolate(beatProg, [0, 1], [0.2, 1]) }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontFamily: LONG_MONO, fontSize: 16, color: stock.brandColor, letterSpacing: 1.5 }}>
                  #{stock.rank} SUMMARY VERDICT
                </div>
                <div style={{ fontFamily: LONG_DISPLAY, fontSize: 58, fontWeight: 800, color: LONG_TEXT, marginTop: 8 }}>
                  {stock.companyName} · <span style={{ color: '#6EE7B7' }}>{stock.valuation.buyZoneStatus}</span>
                </div>
                <div style={{ fontFamily: LONG_MONO, fontSize: 22, color: LONG_MUTED, marginTop: 14 }}>
                  Drawdown {stock.drawdownPct.toFixed(1)}% · Moat {stock.moatScore.toFixed(1)}/10 · 5Y Est. CAGR{' '}
                  {stock.valuation.implied5yBaseCagrPct != null ? `${stock.valuation.implied5yBaseCagrPct.toFixed(1)}%` : '—'}
                </div>
              </div>
              {nextStock ? (
                <div style={{ textAlign: 'right', padding: '18px 26px', borderRadius: 16, background: 'rgba(255,255,255,0.05)' }}>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>UP NEXT</div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontSize: 38, fontWeight: 800, color: '#FCD34D', marginTop: 4 }}>
                    #{nextStock.rank}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Source & Disclaimer Strip */}
      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 13, color: 'rgba(243,241,236,0.42)' }}>
        <span>SOURCE: {stock.sourceLabel.toUpperCase()}</span>
        <span>EDUCATIONAL ANALYSIS · NOT FINANCIAL ADVICE</span>
      </div>
    </AbsoluteFill>
  )
}
