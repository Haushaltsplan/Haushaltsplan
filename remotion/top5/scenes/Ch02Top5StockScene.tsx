/**
 * Einzelaktien-Szene (~2:15 Min.) für Rang #5 bis #1 in „Top 5 Buy Zone“ — Multi-Act Editorial-Cinema.
 * Kein langes Standbild mehr — jeder Abschnitt wechselt sprachsynchron in eine eigene klare Bühne:
 *  01 `drawdown_hero`    — Vollbild 1Y Drawdown-Chart + 3-Metric Top Strip
 *  02 `bear_case`        — Split Stage: Chart links + Bear Case Drivers 1-by-1 rechts
 *  03 `moat_lens`        — Moat-Unlock-Ring + große YPP-Moat-Linse
 *  04 `segments`         — Vollbühne SEC-Segment-Donut (290px, Logo im Zentrum!) + Hero-Segment-Card
 *     `op_kpis`          — Verified SEC Operational KPI Proof Cards Grid
 *     `moat_arguments`   — Single-Card Kinetic Argument Spotlight (01/03 -> 02/03 -> 03/03)
 *  05 `risk_interlude`   — Rot/Amber Stimmungsumschwung: Honest Key Risk vs. Moat Counterweight
 *  06 `valuation_reset`  — Vollbild 10Y-Korridor (oder Pullback Reset Panel — niemals "unavailable"!)
 *     `buy_zone_verdict` — Split Stage: Buy-Zone Seal Stamp + adaptive KPI-Kacheln
 *  07 `summary_verdict`  — Vollbild Summary Card -> `next_bridge` mit UP NEXT Teaser / #1 Vault
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { sanitiereVideoTextEnglisch, sektorEnglischSicher } from '../../../lib/youtube/longform/longform-en'
import {
  activeStockSubActAt,
  computeTop5StockSceneSync,
  type Top5StockSubAct,
} from '../../../lib/youtube/top5/top5-scene-sync'
import type { Top5StockData } from '../../../lib/youtube/top5/top5-types'
import { DuelBrandLogo } from '../../duel/components/DuelBrandLogo'
import { buildColorPalette, mitAlpha } from '../../duel/duel-look'
import { LONG_DISPLAY, LONG_MONO, LONG_MUTED, LONG_SANS, LONG_TEXT } from '../../longform/long-look'
import { Top5CinemaBackdrop, top5BreathScale } from '../components/Top5CinemaBackdrop'
import type { TimedTop5Beat, TimedTop5Chapter } from '../top5-timeline'

function fmtMoney(n: number, currency: string): string {
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$'
  return `${sym}${n.toFixed(n >= 100 ? 0 : 2)}`
}

function buyZoneColors(status: Top5StockData['valuation']['buyZoneStatus']) {
  switch (status) {
    case 'Deep Value':
      return { fg: '#6EE7B7', bg: 'rgba(16,185,129,0.18)', border: 'rgba(16,185,129,0.62)' }
    case 'Buy Zone':
      return { fg: '#7DD3FC', bg: 'rgba(56,189,248,0.16)', border: 'rgba(56,189,248,0.56)' }
    case 'Fair Value':
      return { fg: '#6EE7B7', bg: 'rgba(16,185,129,0.14)', border: 'rgba(16,185,129,0.52)' }
    default:
      return { fg: '#FCD34D', bg: 'rgba(245,158,11,0.14)', border: 'rgba(245,158,11,0.5)' }
  }
}

const SUB_ACT_STEPS: Array<{ id: string; label: string; acts: Top5StockSubAct[]; color?: string }> = [
  { id: '01', label: '01 RESET', acts: ['drawdown_hero'] },
  { id: '02', label: '02 BEAR CASE', acts: ['bear_case'], color: '#F59E0B' },
  { id: '03', label: '03 MOAT', acts: ['moat_lens'], color: '#10B981' },
  { id: '04', label: '04 PROOF', acts: ['segments', 'op_kpis', 'moat_arguments'] },
  { id: '05', label: '05 RISK', acts: ['risk_interlude'], color: '#EF4444' },
  { id: '06', label: '06 VALUATION', acts: ['valuation_reset', 'buy_zone_verdict'], color: '#38BDF8' },
  { id: '07', label: '07 VERDICT', acts: ['summary_verdict', 'next_bridge'], color: '#10B981' },
]

function backdropForSubAct(subAct: Top5StockSubAct, brandColor: string): { p: string; s: string; intensity: number } {
  switch (subAct) {
    case 'drawdown_hero':
    case 'bear_case':
      return { p: brandColor, s: '#F59E0B', intensity: 1.05 }
    case 'risk_interlude':
      return { p: '#EF4444', s: '#F59E0B', intensity: 1.25 }
    case 'valuation_reset':
    case 'buy_zone_verdict':
      return { p: '#38BDF8', s: '#10B981', intensity: 1.1 }
    case 'summary_verdict':
    case 'next_bridge':
      return { p: brandColor, s: '#F59E0B', intensity: 1.12 }
    default:
      return { p: brandColor, s: '#10B981', intensity: 1.02 }
  }
}

function DrawdownChartSvg({ stock, progress, height = 340 }: { stock: Top5StockData; progress: number; height?: number }) {
  const pts = stock.priceSeries1y
  const W = 980
  const H = height
  const padX = 36
  const padY = 30
  const gradId = `top5-dd-grad-${stock.rank}-${height}`

  if (pts.length < 2) {
    const curRatio = Math.max(0.15, Math.min(1, stock.currentPrice / Math.max(1, stock.high52w)))
    return (
      <div style={{ padding: '42px 24px', display: 'flex', flexDirection: 'column', gap: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 18 }}>
          <span style={{ color: '#FCA5A5', fontWeight: 700 }}>52W HIGH · {fmtMoney(stock.high52w, stock.currency)}</span>
          <span style={{ color: LONG_TEXT, fontWeight: 800 }}>NOW · {fmtMoney(stock.currentPrice, stock.currency)}</span>
        </div>
        <div style={{ position: 'relative', height: 28, borderRadius: 999, background: 'rgba(239,68,68,0.18)', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${curRatio * 100 * progress}%`, borderRadius: 999, background: stock.brandColor }} />
        </div>
        <div style={{ fontFamily: LONG_DISPLAY, fontSize: 52, fontWeight: 800, color: '#FCA5A5' }}>
          {stock.drawdownPct.toFixed(1)}% off 52-week peak
        </div>
      </div>
    )
  }

  const closes = pts.map((p) => p.close)
  const minV = Math.min(...closes) * 0.94
  const maxV = Math.max(...closes, stock.high52w) * 1.04
  const span = Math.max(0.01, maxV - minV)

  const toX = (i: number) => padX + (i / (pts.length - 1)) * (W - padX * 2)
  const toY = (v: number) => H - padY - ((v - minV) / span) * (H - padY * 2)

  const highY = toY(stock.high52w)
  const clampedProg = Math.max(0.02, Math.min(1, progress))
  const fIdx = clampedProg * (pts.length - 1)
  const fullIdx = Math.floor(fIdx)
  const frac = fIdx - fullIdx
  const subCoords: Array<{ x: number; y: number }> = []
  for (let i = 0; i <= fullIdx; i++) {
    subCoords.push({ x: toX(i), y: toY(pts[i]!.close) })
  }
  if (fullIdx < pts.length - 1 && frac > 0) {
    const a = pts[fullIdx]!.close
    const b = pts[fullIdx + 1]!.close
    subCoords.push({ x: toX(fullIdx + frac), y: toY(a + (b - a) * frac) })
  }
  const linePath = subCoords.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const lastCoord = subCoords[subCoords.length - 1]!
  const areaPath = `${linePath} L ${lastCoord.x.toFixed(1)} ${H - padY} L ${subCoords[0]!.x.toFixed(1)} ${H - padY} Z`
  const lastX = lastCoord.x
  const lastY = lastCoord.y
  const lastPt = pts[Math.min(pts.length - 1, Math.round(fIdx))]!
  const gridLevels = [0.25, 0.5, 0.75]

  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ overflow: 'visible', display: 'block' }}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stock.brandColor} stopOpacity="0.34" />
          <stop offset="100%" stopColor={stock.brandColor} stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {gridLevels.map((g) => {
        const y = padY + g * (H - padY * 2)
        return <line key={g} x1={padX} y1={y} x2={W - padX} y2={y} stroke="rgba(243,241,236,0.06)" strokeWidth={1} />
      })}

      <line x1={padX} y1={highY} x2={W - padX} y2={highY} stroke="rgba(239,68,68,0.55)" strokeDasharray="7 6" strokeWidth={2} />
      <rect x={padX} y={Math.max(0, highY - 26)} width={218} height={22} rx={6} fill="rgba(239,68,68,0.2)" />
      <text x={padX + 10} y={Math.max(15, highY - 11)} fill="#FCA5A5" fontFamily={LONG_MONO} fontSize={13} fontWeight={800}>
        52W HIGH · {fmtMoney(stock.high52w, stock.currency)}
      </text>

      {progress > 0.72 && lastY > highY + 26 ? (
        <g opacity={interpolate(progress, [0.72, 0.95], [0, 1], { extrapolateRight: 'clamp' })}>
          <line x1={lastX} y1={highY + 4} x2={lastX} y2={lastY - 12} stroke="#EF4444" strokeDasharray="4 4" strokeWidth={2.2} />
          <rect x={Math.min(W - 148, Math.max(padX, lastX - 118))} y={(highY + lastY) / 2 - 14} width={108} height={28} rx={8} fill="rgba(239,68,68,0.92)" />
          <text
            x={Math.min(W - 94, Math.max(padX + 54, lastX - 64))}
            y={(highY + lastY) / 2 + 5}
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily={LONG_MONO}
            fontSize={14}
            fontWeight={800}
          >
            {stock.drawdownPct.toFixed(1)}%
          </text>
        </g>
      ) : null}

      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} fill="none" stroke={stock.brandColor} strokeWidth={4.5} strokeLinejoin="round" strokeLinecap="round" />

      <circle cx={lastX} cy={lastY} r={14} fill={mitAlpha(stock.brandColor, 0.26)} />
      <circle cx={lastX} cy={lastY} r={7} fill={stock.brandColor} stroke="#0A0A0C" strokeWidth={2.5} />

      <text x={padX} y={H - 4} fill="rgba(243,241,236,0.45)" fontFamily={LONG_MONO} fontSize={12}>
        {pts[0]?.date ?? '1Y AGO'}
      </text>
      <text x={W - padX} y={H - 4} textAnchor="end" fill="rgba(243,241,236,0.72)" fontFamily={LONG_MONO} fontSize={12} fontWeight={700}>
        {lastPt.date ?? 'TODAY'} · {fmtMoney(lastPt.close, stock.currency)}
      </text>
    </svg>
  )
}

function MoatScoreRing({
  score,
  verdict,
  color,
  unlockProg,
  large = false,
}: {
  score: number
  verdict: Top5StockData['moatVerdict']
  color: string
  unlockProg: number
  large?: boolean
}) {
  const size = large ? 156 : 104
  const stroke = large ? 13 : 10
  const r = (size - stroke) / 2
  const circ = 2 * Math.PI * r
  const shown = score * unlockProg
  const dash = Math.max(0, Math.min(1, shown / 10)) * circ
  const ringColor = verdict === 'Wide' ? '#10B981' : verdict === 'Narrow' ? '#38BDF8' : '#F59E0B'

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: large ? 'column' : 'row',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: large ? 'center' : 'left',
        gap: large ? 18 : 20,
        padding: large ? '36px 32px' : '18px 24px',
        borderRadius: 24,
        background: 'rgba(18,18,22,0.94)',
        border: `1.5px solid ${mitAlpha(ringColor, 0.52)}`,
        boxShadow: large ? `0 18px 46px ${mitAlpha(ringColor, 0.14)}` : 'none',
      }}
    >
      <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
        <svg width={size} height={size}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={ringColor}
            strokeWidth={stroke}
            strokeDasharray={`${dash} ${circ}`}
            strokeLinecap="round"
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontFamily: LONG_DISPLAY, fontSize: large ? 44 : 28, fontWeight: 900, color: LONG_TEXT, lineHeight: 1 }}>
            {shown.toFixed(1)}
          </span>
          <span style={{ fontFamily: LONG_MONO, fontSize: large ? 14 : 11, color: LONG_MUTED }}>/10</span>
        </div>
      </div>

      <div>
        <div style={{ fontFamily: LONG_MONO, fontSize: large ? 13 : 12, color: ringColor, letterSpacing: 1.5, fontWeight: 800 }}>
          MOAT SCORE UNLOCKED
        </div>
        <div style={{ fontFamily: LONG_DISPLAY, fontSize: large ? 44 : 34, fontWeight: 800, color: LONG_TEXT, marginTop: 4 }}>
          {verdict} Moat
        </div>
        <div style={{ fontFamily: LONG_SANS, fontSize: large ? 19 : 16, color: 'rgba(243,241,236,0.7)', marginTop: 4 }}>
          Competitive durability &amp; capital efficiency
        </div>
      </div>
      {!large ? <div style={{ marginLeft: 'auto', width: 10, height: 48, borderRadius: 99, background: color, opacity: 0.75 }} /> : null}
    </div>
  )
}

/** 5 verschiedene visuelle Moat-Linsen (YPP-Schutz gegen repetitives Template-Design). */
function MoatMetricLens({ stock, prog, expanded = false }: { stock: Top5StockData; prog: number; expanded?: boolean }) {
  const bar = (label: string, value: number, maxVal: number, color: string, displayVal: string) => {
    const widthPct = Math.max(4, Math.min(100, (value / Math.max(1, maxVal)) * 100 * prog))
    return (
      <div key={label} style={{ marginBottom: expanded ? 22 : 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontFamily: LONG_MONO, fontSize: expanded ? 20 : 17 }}>
          <span style={{ color: 'rgba(243,241,236,0.88)' }}>{label}</span>
          <span style={{ color: LONG_TEXT, fontWeight: 800 }}>{displayVal}</span>
        </div>
        <div style={{ height: expanded ? 24 : 18, borderRadius: 12, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
          <div
            style={{
              height: '100%',
              width: `${widthPct}%`,
              borderRadius: 12,
              background: `linear-gradient(90deg, ${mitAlpha(color, 0.78)}, ${color})`,
              boxShadow: `0 0 16px ${mitAlpha(color, 0.36)}`,
            }}
          />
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
          <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: stock.brandColor, letterSpacing: 1.5, marginBottom: 18, fontWeight: 800 }}>
            LENS · CAPITAL EFFICIENCY (ROIC VS. WACC)
          </div>
          {bar('ROIC', roic, maxVal, '#10B981', `${(roic * prog).toFixed(1)}%`)}
          {bar('WACC (Cost of Capital)', wacc, maxVal, '#F59E0B', `${(wacc * prog).toFixed(1)}%`)}
          <div style={{ marginTop: 18, padding: '16px 22px', borderRadius: 16, background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.44)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: '#6EE7B7', fontWeight: 800, letterSpacing: 1 }}>
              ECONOMIC VALUE SPREAD
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontSize: expanded ? 48 : 38, fontWeight: 900, color: '#6EE7B7' }}>
              {spread >= 0 ? '+' : ''}{(spread * prog).toFixed(1)} pp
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
          <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: stock.brandColor, letterSpacing: 1.5, marginBottom: 18, fontWeight: 800 }}>
            LENS · PRICING POWER &amp; MARGIN STACK
          </div>
          {bar('Gross Margin', gm, 100, stock.brandColor, `${(gm * prog).toFixed(1)}%`)}
          {bar('Operating Margin', om, 100, '#10B981', `${(om * prog).toFixed(1)}%`)}
          {bar('FCF Margin', fcfm, 100, '#38BDF8', `${(fcfm * prog).toFixed(1)}%`)}
        </div>
      )
    }
    case 'fcf_compounding': {
      const pts = stock.annualSeries.filter((a) => a.fcfMarginPct != null).slice(-5)
      const maxVal = Math.max(25, ...pts.map((p) => p.fcfMarginPct ?? 0)) * 1.15
      return (
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: stock.brandColor, letterSpacing: 1.5, marginBottom: 18, fontWeight: 800 }}>
            LENS · MULTI-YEAR FCF MARGIN COMPOUNDING
          </div>
          {pts.length >= 2
            ? pts.map((p) => bar(String(p.year), p.fcfMarginPct ?? 0, maxVal, '#38BDF8', `${((p.fcfMarginPct ?? 0) * prog).toFixed(1)}%`))
            : bar('Current FCF Margin', stock.fcfMarginPct ?? 20, 60, '#38BDF8', `${((stock.fcfMarginPct ?? 20) * prog).toFixed(1)}%`)}
        </div>
      )
    }
    case 'revenue_scale': {
      const pts = stock.annualSeries.filter((a) => a.revenueUsdM != null).slice(-5)
      const maxVal = Math.max(1, ...pts.map((p) => p.revenueUsdM ?? 0)) * 1.12
      return (
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: stock.brandColor, letterSpacing: 1.5, marginBottom: 18, fontWeight: 800 }}>
            LENS · REVENUE SCALE {stock.revCagr5yPct != null ? `(${stock.revCagr5yPct.toFixed(1)}% 5Y CAGR)` : ''}
          </div>
          {pts.length >= 2
            ? pts.map((p) =>
                bar(
                  String(p.year),
                  p.revenueUsdM ?? 0,
                  maxVal,
                  stock.brandColor,
                  `$${(((p.revenueUsdM ?? 0) * prog) / 1000).toFixed(1)}B`,
                ),
              )
            : bar('Operating Margin', stock.operatingMarginPct ?? 20, 100, stock.brandColor, `${((stock.operatingMarginPct ?? 20) * prog).toFixed(1)}%`)}
        </div>
      )
    }
    case 'moat_pillars':
    default:
      return (
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: stock.brandColor, letterSpacing: 1.5, marginBottom: 18, fontWeight: 800 }}>
            LENS · 4-PILLAR MOAT BREAKDOWN
          </div>
          {stock.moatPillars.slice(0, 4).map((p) => bar(p.label, p.score, 10, stock.brandColor, `${(p.score * prog).toFixed(1)}/10`))}
        </div>
      )
  }
}

/** Vollbühne Act 2B: Großer SEC-Segment-Donut (290px, Logo im Zentrum!) + Hero Segment Spotlight Card. */
function SecSegmentHeroStage({
  stock,
  activeSegIdx,
  progress,
}: {
  stock: Top5StockData
  activeSegIdx: number
  progress: number
}) {
  const segments = (stock.verifiedSecKpis?.segments ?? []).slice(0, 4)
  const palette = buildColorPalette(stock.brandColor)
  const size = 290
  const strokeW = 36
  const r = size * 0.36
  const cx = size / 2
  const cy = size / 2
  const circ = 2 * Math.PI * r
  const totalShare = Math.max(1, segments.reduce((sum, s) => sum + (s.sharePct ?? 0), 0))
  const safeActiveIdx = Math.min(Math.max(0, activeSegIdx), Math.max(0, segments.length - 1))
  const activeSeg = segments[safeActiveIdx]
  const activeColor = palette[safeActiveIdx % palette.length]!
  let acc = 0

  return (
    <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '0.88fr 1.25fr', gap: 36, alignItems: 'center' }}>
      {/* Linker Hero-Donut mit Pflicht-Logo im Zentrum */}
      <div
        style={{
          background: 'rgba(18,18,22,0.94)',
          borderRadius: 26,
          padding: '34px 28px',
          border: `1.5px solid ${mitAlpha(activeColor, 0.48)}`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 18,
          boxShadow: `0 18px 46px ${mitAlpha(activeColor, 0.14)}`,
        }}
      >
        <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: '#6EE7B7', letterSpacing: 1.5, fontWeight: 800 }}>
          SEC SEGMENT MIX · {sanitiereVideoTextEnglisch(stock.verifiedSecKpis?.asOfPeriod, 'VERIFIED')}
        </div>
        <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
          <svg width={size} height={size} style={{ display: 'block', overflow: 'visible' }}>
            <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={strokeW} />
            {segments.map((seg, idx) => {
              const share = Math.max(0, seg.sharePct ?? 0)
              const frac = (share / totalShare) * progress
              const dash = Math.max(0, frac * circ)
              const offset = -acc * circ
              acc += share / totalShare
              const sliceColor = palette[idx % palette.length]!
              const isAct = idx === safeActiveIdx
              return (
                <g key={seg.name} opacity={isAct ? 1 : 0.28}>
                  {isAct && dash > 0 ? (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={r}
                      fill="none"
                      stroke={mitAlpha(sliceColor, 0.35)}
                      strokeWidth={strokeW + 18}
                      strokeDasharray={`${dash} ${circ}`}
                      strokeDashoffset={offset}
                      transform={`rotate(-90 ${cx} ${cy})`}
                    />
                  ) : null}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill="none"
                    stroke={isAct ? sliceColor : sliceColor}
                    strokeWidth={isAct ? strokeW + 8 : strokeW}
                    strokeDasharray={`${dash} ${circ}`}
                    strokeDashoffset={offset}
                    transform={`rotate(-90 ${cx} ${cy})`}
                  />
                </g>
              )
            })}
          </svg>
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
            <DuelBrandLogo
              ticker={stock.ticker}
              companyName={stock.companyName}
              logoUrl={stock.logoUrl}
              color={stock.brandColor}
              size={72}
              variant="donut"
              idSuffix={`seg-hero-${stock.rank}`}
            />
          </div>
        </div>
        <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>
          SOURCE: {sanitiereVideoTextEnglisch(stock.verifiedSecKpis?.filingsCountLabel, '10-K / 10-Q')}
        </div>
      </div>

      {/* Rechtes Active-Segment Hero Spotlight + Switcher Pills */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {activeSeg ? (
          <div
            style={{
              background: `linear-gradient(155deg, ${mitAlpha(activeColor, 0.16)}, rgba(18,18,22,0.96))`,
              borderRadius: 26,
              padding: '32px 34px',
              border: `2px solid ${mitAlpha(activeColor, 0.65)}`,
              boxShadow: `0 20px 54px ${mitAlpha(activeColor, 0.18)}`,
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: activeColor, letterSpacing: 1.5, fontWeight: 800 }}>
              ACTIVE REVENUE ENGINE · 0{safeActiveIdx + 1} / 0{segments.length}
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontSize: 44, fontWeight: 900, color: LONG_TEXT, marginTop: 8, letterSpacing: -1 }}>
              {sanitiereVideoTextEnglisch(activeSeg.name, 'Segment')}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginTop: 26 }}>
              <div style={{ padding: '16px 18px', borderRadius: 16, background: 'rgba(10,10,14,0.65)', border: '1px solid rgba(255,255,255,0.09)' }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>REVENUE SHARE</div>
                <div style={{ fontFamily: LONG_DISPLAY, fontSize: 38, fontWeight: 900, color: LONG_TEXT, marginTop: 4 }}>
                  {(activeSeg.sharePct ?? 0).toFixed(1)}%
                </div>
              </div>
              <div style={{ padding: '16px 18px', borderRadius: 16, background: 'rgba(10,10,14,0.65)', border: '1px solid rgba(255,255,255,0.09)' }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: '#6EE7B7' }}>OP. MARGIN</div>
                <div style={{ fontFamily: LONG_DISPLAY, fontSize: 38, fontWeight: 900, color: '#6EE7B7', marginTop: 4 }}>
                  {activeSeg.operatingMarginPct != null ? `${activeSeg.operatingMarginPct.toFixed(1)}%` : '—'}
                </div>
              </div>
              <div style={{ padding: '16px 18px', borderRadius: 16, background: 'rgba(10,10,14,0.65)', border: '1px solid rgba(255,255,255,0.09)' }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: '#7DD3FC' }}>YOY GROWTH</div>
                <div style={{ fontFamily: LONG_DISPLAY, fontSize: 38, fontWeight: 900, color: (activeSeg.yoyGrowthPct ?? 0) >= 0 ? '#7DD3FC' : '#FCA5A5', marginTop: 4 }}>
                  {activeSeg.yoyGrowthPct != null
                    ? `${activeSeg.yoyGrowthPct >= 0 ? '+' : ''}${activeSeg.yoyGrowthPct.toFixed(1)}%`
                    : '—'}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {/* Kompakte Segment Switcher Pills */}
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(3, segments.length)}, 1fr)`, gap: 12 }}>
          {segments.slice(0, 3).map((seg, idx) => {
            const sliceColor = palette[idx % palette.length]!
            const isAct = idx === safeActiveIdx
            return (
              <div
                key={seg.name}
                style={{
                  padding: '12px 16px',
                  borderRadius: 14,
                  background: isAct ? mitAlpha(sliceColor, 0.16) : 'rgba(18,18,22,0.88)',
                  border: isAct ? `1.5px solid ${sliceColor}` : '1px solid rgba(255,255,255,0.08)',
                  opacity: isAct ? 1 : 0.56,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: LONG_MONO, fontSize: 13, fontWeight: 800 }}>
                  <span style={{ color: sliceColor }}>{(seg.sharePct ?? 0).toFixed(1)}%</span>
                  {seg.yoyGrowthPct != null ? (
                    <span style={{ color: '#7DD3FC' }}>{seg.yoyGrowthPct >= 0 ? '+' : ''}{seg.yoyGrowthPct.toFixed(1)}%</span>
                  ) : null}
                </div>
                <div style={{ marginTop: 4, fontFamily: LONG_SANS, fontSize: 16, fontWeight: 700, color: LONG_TEXT, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {sanitiereVideoTextEnglisch(seg.name, 'Segment')}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** Act 2C: Verified SEC Operational KPI Proof Cards Grid. */
function OperationalKpiProofStage({
  stock,
  stageFrame,
}: {
  stock: Top5StockData
  stageFrame: number
}) {
  const { fps } = useVideoConfig()
  const kpis = (stock.verifiedSecKpis?.operationalKpis ?? []).slice(0, 3)

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: '#6EE7B7', letterSpacing: 1.5, fontWeight: 800 }}>
            OPERATIONAL PROOF · SEC FILING VERIFIED
          </div>
          <div style={{ fontFamily: LONG_DISPLAY, fontSize: 40, fontWeight: 800, color: LONG_TEXT, marginTop: 4 }}>
            {stock.companyName} Key Operating Metrics
          </div>
        </div>
        <div style={{ padding: '8px 16px', borderRadius: 999, background: 'rgba(16,185,129,0.14)', border: '1px solid rgba(16,185,129,0.45)', fontFamily: LONG_MONO, fontSize: 13, fontWeight: 800, color: '#6EE7B7' }}>
          {sanitiereVideoTextEnglisch(stock.verifiedSecKpis?.asOfPeriod, 'LATEST FILING')}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, kpis.length)}, 1fr)`, gap: 22 }}>
        {kpis.map((k, idx) => {
          const p = spring({ frame: Math.max(0, stageFrame - idx * 6), fps, config: { damping: 15, stiffness: 145 } })
          return (
            <div
              key={k.id}
              style={{
                opacity: p,
                transform: `translateY(${interpolate(p, [0, 1], [24, 0])}px)`,
                background: 'rgba(18,18,22,0.94)',
                borderRadius: 24,
                padding: '30px 28px',
                border: `1.5px solid ${mitAlpha(stock.brandColor, 0.45)}`,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                minHeight: 260,
                boxShadow: `0 16px 40px ${mitAlpha(stock.brandColor, 0.12)}`,
              }}
            >
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: stock.brandColor, fontWeight: 800, letterSpacing: 1.2 }}>
                {sanitiereVideoTextEnglisch(k.latestPeriod, 'LATEST')} · {sanitiereVideoTextEnglisch(k.filing, '10-K')}
              </div>
              <div style={{ margin: '18px 0' }}>
                <div style={{ fontFamily: LONG_SANS, fontSize: 22, fontWeight: 700, color: 'rgba(243,241,236,0.88)' }}>
                  {sanitiereVideoTextEnglisch(k.name, 'Operating Metric')}
                </div>
                <div style={{ fontFamily: LONG_DISPLAY, fontSize: 52, fontWeight: 900, color: LONG_TEXT, marginTop: 10, letterSpacing: -1 }}>
                  {sanitiereVideoTextEnglisch(k.latestValueText)}
                </div>
              </div>
              {k.yoyPct != null ? (
                <div
                  style={{
                    display: 'inline-flex',
                    alignSelf: 'flex-start',
                    padding: '6px 14px',
                    borderRadius: 999,
                    background: k.yoyPct >= 0 ? 'rgba(16,185,129,0.16)' : 'rgba(239,68,68,0.16)',
                    border: k.yoyPct >= 0 ? '1px solid rgba(16,185,129,0.45)' : '1px solid rgba(239,68,68,0.45)',
                    fontFamily: LONG_MONO,
                    fontSize: 16,
                    fontWeight: 800,
                    color: k.yoyPct >= 0 ? '#6EE7B7' : '#FCA5A5',
                  }}
                >
                  {k.yoyPct >= 0 ? '+' : ''}{k.yoyPct.toFixed(1)}% YoY
                </div>
              ) : (
                <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>VERBATIM FILING VERIFIED</div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function niceAxisStep(span: number): number {
  const rough = span / 4
  if (rough <= 2.5) return 2
  if (rough <= 6) return 5
  if (rough <= 12) return 10
  if (rough <= 25) return 20
  return 25
}

function ValuationChartSvg({
  stock,
  progress,
  fwdProgress,
  medianHighlight = 0,
  compact = false,
  height = 340,
}: {
  stock: Top5StockData
  progress: number
  fwdProgress?: number
  medianHighlight?: number
  compact?: boolean
  height?: number
}) {
  const pts = stock.valuation.series
  const hasFwd = stock.valuation.current != null && Number.isFinite(stock.valuation.current)
  const W = 980
  const H = height
  const padL = 62
  const padR = compact ? 168 : 196
  const padT = 32
  const padB = 38
  const plotW = W - padL - padR
  const plotH = H - padT - padB
  const gradId = `top5-val-grad-${stock.rank}-${height}-${compact ? 'c' : 'f'}`

  const vals = pts.map((p) => p.value)
  if (hasFwd) vals.push(stock.valuation.current!)
  if (stock.valuation.tenYearMedian != null) vals.push(stock.valuation.tenYearMedian)
  if (stock.valuation.p25 != null) vals.push(stock.valuation.p25)
  if (stock.valuation.p75 != null) vals.push(stock.valuation.p75)
  const rawMin = Math.min(...vals)
  const rawMax = Math.max(...vals)
  const rawSpan = Math.max(4, rawMax - rawMin)
  const step = niceAxisStep(rawSpan)
  const minV = Math.max(0, Math.floor((rawMin - rawSpan * 0.14) / step) * step)
  const maxV = Math.ceil((rawMax + rawSpan * 0.14) / step) * step
  const span = Math.max(1, maxV - minV)

  const yTicks: number[] = []
  for (let v = minV; v <= maxV + 0.001; v += step) {
    yTicks.push(Math.round(v))
  }

  const slotCount = pts.length + (hasFwd ? 1 : 0)
  const toX = (i: number) => padL + (i / Math.max(1, slotCount - 1)) * plotW
  const toY = (v: number) => padT + plotH - ((v - minV) / span) * plotH

  // Smooth fractional interpolation for historical series (no stair-stepping)
  const clampedHistProg = Math.max(0.02, Math.min(1, progress))
  const histMaxIdx = pts.length - 1
  const fIdx = clampedHistProg * histMaxIdx
  const fullIdx = Math.floor(fIdx)
  const frac = fIdx - fullIdx
  const histCoords: Array<{ x: number; y: number; year: number; value: number }> = []
  for (let i = 0; i <= fullIdx; i++) {
    histCoords.push({ x: toX(i), y: toY(pts[i]!.value), year: pts[i]!.year, value: pts[i]!.value })
  }
  if (fullIdx < histMaxIdx && frac > 0) {
    const a = pts[fullIdx]!.value
    const b = pts[fullIdx + 1]!.value
    histCoords.push({
      x: toX(fullIdx + frac),
      y: toY(a + (b - a) * frac),
      year: pts[fullIdx + 1]!.year,
      value: a + (b - a) * frac,
    })
  }

  const linePath = histCoords.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const lastHistPt = pts[histMaxIdx]!
  const lastHistX = toX(histMaxIdx)
  const lastHistY = toY(lastHistPt.value)
  const lastDrawX = histCoords[histCoords.length - 1]!.x
  const areaPath = `${linePath} L ${lastDrawX.toFixed(1)} ${padT + plotH} L ${histCoords[0]!.x.toFixed(1)} ${padT + plotH} Z`

  // Historical peak index (for direct value label)
  let peakIdx = 0
  for (let i = 1; i < pts.length; i++) {
    if (pts[i]!.value > pts[peakIdx]!.value) peakIdx = i
  }

  // Forward P/E column geometry
  const fwdSlotIdx = pts.length
  const fwdX = hasFwd ? toX(fwdSlotIdx) : lastHistX
  const fwdY = hasFwd ? toY(stock.valuation.current!) : lastHistY
  const colGap = pts.length > 0 ? Math.min(44, (fwdX - lastHistX) * 0.48) : 28
  const fwdStripX = hasFwd ? (lastHistX + fwdX) / 2 : lastHistX
  const fwdStripW = hasFwd ? fwdX - fwdStripX + colGap : 0

  const effectiveFwdProg = Math.max(
    0,
    Math.min(1, fwdProgress != null ? fwdProgress : progress > 0.72 ? (progress - 0.72) / 0.28 : 0),
  )
  const medHi = Math.max(0, Math.min(1, medianHighlight))
  const medY = stock.valuation.tenYearMedian != null ? toY(stock.valuation.tenYearMedian) : null
  const isDiscount = (stock.valuation.deltaVsMedianPct ?? 0) <= 0
  const fwdColor = isDiscount ? '#10B981' : '#F59E0B'
  const fwdTextColor = isDiscount ? '#6EE7B7' : '#FCD34D'
  const metricShort = stock.valuation.metricLabel.toUpperCase().replace('FORWARD ', 'FWD ')

  // Callout pill clamped strictly inside SVG vertical bounds (right side -> zero collision with left 10Y MED pill!)
  const pillW = compact ? 148 : 172
  const pillH = compact ? 70 : 78
  const pillX = fwdX + 18
  const pillY = Math.max(padT + 4, Math.min(padT + plotH - pillH - 2, fwdY - pillH / 2))

  // Avoid X-axis crowding on compact/10Y views
  const yearStride = compact && pts.length > 8 ? 2 : 1

  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.02" />
        </linearGradient>
      </defs>

      {/* Y-Axis horizontal gridlines & tick labels */}
      {yTicks.map((t) => {
        const ty = toY(t)
        return (
          <g key={t}>
            <line
              x1={padL}
              y1={ty}
              x2={padL + plotW + (hasFwd ? colGap : 0)}
              y2={ty}
              stroke="rgba(255,255,255,0.065)"
              strokeDasharray="3 5"
              strokeWidth={1}
            />
            <text
              x={padL - 12}
              y={ty + 4}
              textAnchor="end"
              fill="rgba(243,241,236,0.48)"
              fontFamily={LONG_MONO}
              fontSize={compact ? 12 : 13}
              fontWeight={600}
            >
              {t}x
            </text>
          </g>
        )
      })}

      {/* P25–P75 Historical Valuation Corridor */}
      {stock.valuation.p25 != null && stock.valuation.p75 != null ? (
        <g>
          <rect
            x={padL}
            y={toY(stock.valuation.p75)}
            width={plotW + (hasFwd ? colGap : 0)}
            height={Math.max(4, toY(stock.valuation.p25) - toY(stock.valuation.p75))}
            fill="rgba(16,185,129,0.10)"
            rx={6}
          />
          <text
            x={padL + 10}
            y={toY(stock.valuation.p75) + 16}
            fill="rgba(110,231,183,0.52)"
            fontFamily={LONG_MONO}
            fontSize={10}
            fontWeight={700}
            letterSpacing={1}
          >
            P25–P75 RANGE
          </text>
        </g>
      ) : null}

      {/* Dedicated highlighted FWD Column */}
      {hasFwd ? (
        <g opacity={0.35 + 0.65 * effectiveFwdProg}>
          <rect
            x={fwdStripX}
            y={padT}
            width={fwdStripW}
            height={plotH}
            fill={isDiscount ? 'rgba(16,185,129,0.09)' : 'rgba(245,158,11,0.08)'}
            rx={8}
          />
          <line
            x1={fwdStripX}
            y1={padT}
            x2={fwdStripX + fwdStripW}
            y2={padT}
            stroke={mitAlpha(fwdColor, 0.72)}
            strokeWidth={3}
          />
          <text
            x={fwdX}
            y={H - 10}
            textAnchor="middle"
            fill={fwdTextColor}
            fontFamily={LONG_MONO}
            fontSize={compact ? 12 : 13}
            fontWeight={900}
            letterSpacing={1}
          >
            FWD
          </text>
        </g>
      ) : null}

      {/* 10Y Median dashed line + LEFT-aligned pill (mathematically zero collision with right FWD pill!) */}
      {medY != null && stock.valuation.tenYearMedian != null ? (
        <g>
          <line
            x1={padL}
            y1={medY}
            x2={padL + plotW + (hasFwd ? colGap : 0)}
            y2={medY}
            stroke={medHi > 0.1 ? `rgba(243,241,236,${0.62 + medHi * 0.34})` : 'rgba(243,241,236,0.5)'}
            strokeDasharray="7 6"
            strokeWidth={medHi > 0.1 ? 2.6 : 1.9}
          />
          <rect
            x={padL + 8}
            y={Math.max(padT + 2, medY - 24)}
            width={compact ? 142 : 156}
            height={21}
            rx={6}
            fill={medHi > 0.1 ? 'rgba(243,241,236,0.95)' : 'rgba(18,18,24,0.92)'}
            stroke={medHi > 0.1 ? '#FFFFFF' : 'rgba(243,241,236,0.4)'}
            strokeWidth={1}
          />
          <text
            x={padL + 16}
            y={Math.max(padT + 16, medY - 10)}
            fill={medHi > 0.1 ? '#0A0A0C' : '#E4E4E7'}
            fontFamily={LONG_MONO}
            fontSize={11}
            fontWeight={800}
          >
            10Y MED · {stock.valuation.tenYearMedian.toFixed(1)}x
          </text>
        </g>
      ) : null}

      {/* Historical Area & Line */}
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} fill="none" stroke="#38BDF8" strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />

      {/* Historical data nodes & X-axis years */}
      {pts.map((p, i) => {
        const px = toX(i)
        const py = toY(p.value)
        const reached = i <= fullIdx + (frac > 0.92 ? 1 : 0)
        const showLabel = i % yearStride === 0 || i === pts.length - 1
        const isPeak = i === peakIdx && pts.length >= 4
        const isLast = i === pts.length - 1
        return (
          <g key={p.year}>
            {reached ? (
              <circle
                cx={px}
                cy={py}
                r={isLast ? 5.5 : 3.8}
                fill={isLast ? '#7DD3FC' : '#38BDF8'}
                stroke="#0A0A0C"
                strokeWidth={1.8}
              />
            ) : null}
            {reached && (isPeak || isLast) && !compact ? (
              <text
                x={px}
                y={isPeak ? Math.max(padT + 12, py - 12) : Math.min(padT + plotH - 8, py + 20)}
                textAnchor="middle"
                fill="rgba(224,242,254,0.88)"
                fontFamily={LONG_MONO}
                fontSize={11}
                fontWeight={700}
              >
                {p.value.toFixed(1)}x
              </text>
            ) : null}
            {showLabel ? (
              <text
                x={px}
                y={H - 10}
                textAnchor="middle"
                fill={isLast ? 'rgba(243,241,236,0.78)' : 'rgba(243,241,236,0.44)'}
                fontFamily={LONG_MONO}
                fontSize={compact ? 11 : 12}
                fontWeight={isLast ? 700 : 500}
              >
                {p.year}
              </text>
            ) : null}
          </g>
        )
      })}

      {/* Unmistakable Forward P/E Bridge, Full-Width Reference Line, Discount Gap Arrow & Hero Pill */}
      {hasFwd && effectiveFwdProg > 0.01 ? (
        <g opacity={effectiveFwdProg}>
          {/* Full-width horizontal dotted Forward P/E line */}
          <line
            x1={padL}
            y1={fwdY}
            x2={fwdX}
            y2={fwdY}
            stroke={mitAlpha(fwdColor, 0.56)}
            strokeDasharray="4 5"
            strokeWidth={1.9}
          />

          {/* Dashed bridge from latest historical year to FWD */}
          <line
            x1={lastHistX}
            y1={lastHistY}
            x2={fwdX}
            y2={fwdY}
            stroke={fwdColor}
            strokeDasharray="6 5"
            strokeWidth={3.2}
          />

          {/* Vertical Discount/Premium gap bracket between 10Y Median & FWD */}
          {medY != null && Math.abs(medY - fwdY) >= 10 ? (
            <g>
              <line
                x1={fwdX}
                y1={medY}
                x2={fwdX}
                y2={fwdY + (fwdY > medY ? -10 : 10)}
                stroke={fwdColor}
                strokeWidth={2.5}
              />
              <circle cx={fwdX} cy={medY} r={3.5} fill="#F3F1EC" />
            </g>
          ) : null}

          {/* Hero FWD node */}
          <circle
            cx={fwdX}
            cy={fwdY}
            r={10 + effectiveFwdProg * 10}
            fill={mitAlpha(fwdColor, 0.24)}
          />
          <circle cx={fwdX} cy={fwdY} r={9.5} fill={fwdColor} stroke="#0A0A0C" strokeWidth={3} />
          <circle cx={fwdX} cy={fwdY} r={3.2} fill="#FFFFFF" />

          {/* High-contrast Right-Side FWD Callout Pill */}
          <g transform={`translate(0, ${interpolate(effectiveFwdProg, [0, 1], [6, 0])})`}>
            <rect
              x={pillX}
              y={pillY}
              width={pillW}
              height={pillH}
              rx={12}
              fill="rgba(12,18,16,0.96)"
              stroke={mitAlpha(fwdColor, 0.85)}
              strokeWidth={2}
            />
            <text
              x={pillX + 14}
              y={pillY + (compact ? 20 : 22)}
              fill={fwdTextColor}
              fontFamily={LONG_MONO}
              fontSize={compact ? 11 : 12}
              fontWeight={800}
              letterSpacing={1}
            >
              {metricShort}
            </text>
            <text
              x={pillX + 14}
              y={pillY + (compact ? 45 : 50)}
              fill="#FFFFFF"
              fontFamily={LONG_DISPLAY}
              fontSize={compact ? 24 : 28}
              fontWeight={900}
            >
              {stock.valuation.current!.toFixed(1)}x
            </text>
            {stock.valuation.deltaVsMedianPct != null ? (
              <text
                x={pillX + 14}
                y={pillY + (compact ? 62 : 68)}
                fill={fwdTextColor}
                fontFamily={LONG_MONO}
                fontSize={compact ? 11 : 12}
                fontWeight={700}
              >
                {stock.valuation.deltaVsMedianPct > 0 ? '+' : ''}
                {stock.valuation.deltaVsMedianPct.toFixed(1)}% vs 10Y
              </text>
            ) : null}
          </g>
        </g>
      ) : null}
    </svg>
  )
}

/** Hochwertiger Fallback, wenn historische Multiple-Reihe < 2 Punkte hat (niemals "unavailable"!). */
function ValuationPullbackResetPanel({ stock, progress }: { stock: Top5StockData; progress: number }) {
  const high = Math.max(1, stock.high52w)
  const curPct = Math.max(12, Math.min(100, (stock.currentPrice / high) * 100))
  const roic = stock.roicPct ?? 20
  const spread = roic - stock.waccPct
  const opm = stock.operatingMarginPct ?? stock.fcfMarginPct ?? 0

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, padding: '8px 0' }}>
      <div style={{ padding: '22px 26px', borderRadius: 18, background: 'rgba(255,255,255,0.035)', border: '1px solid rgba(255,255,255,0.09)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, fontFamily: LONG_MONO, fontSize: 15 }}>
          <span style={{ color: '#FCA5A5', fontWeight: 700 }}>52W HIGH · {fmtMoney(stock.high52w, stock.currency)}</span>
          <span style={{ padding: '4px 12px', borderRadius: 999, background: 'rgba(239,68,68,0.22)', color: '#FCA5A5', fontWeight: 800 }}>
            {stock.drawdownPct.toFixed(1)}% RESET
          </span>
          <span style={{ color: '#6EE7B7', fontWeight: 800 }}>NOW · {fmtMoney(stock.currentPrice, stock.currency)}</span>
        </div>
        <div style={{ position: 'relative', height: 30, borderRadius: 999, background: 'rgba(239,68,68,0.18)', overflow: 'hidden' }}>
          <div
            style={{
              height: '100%',
              width: `${curPct * progress}%`,
              borderRadius: 999,
              background: `linear-gradient(90deg, ${stock.brandColor}, #10B981)`,
            }}
          />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
        <div style={{ padding: '20px 22px', borderRadius: 18, background: 'rgba(16,185,129,0.09)', border: '1px solid rgba(16,185,129,0.34)' }}>
          <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: '#6EE7B7', letterSpacing: 1.2 }}>
            ROIC VS. WACC ({stock.waccPct.toFixed(1)}%)
          </div>
          <div style={{ fontFamily: LONG_DISPLAY, fontSize: 40, fontWeight: 800, color: LONG_TEXT, marginTop: 4 }}>
            {(roic * progress).toFixed(1)}%
          </div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: '#6EE7B7', marginTop: 4 }}>
            +{Math.max(0, spread * progress).toFixed(1)} pp value spread
          </div>
        </div>
        <div style={{ padding: '20px 22px', borderRadius: 18, background: 'rgba(56,189,248,0.09)', border: '1px solid rgba(56,189,248,0.34)' }}>
          <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: '#7DD3FC', letterSpacing: 1.2 }}>
            {stock.operatingMarginPct != null ? 'OPERATING MARGIN' : 'FCF MARGIN'} · {stock.valuation.metricLabel.toUpperCase()}
          </div>
          <div style={{ fontFamily: LONG_DISPLAY, fontSize: 40, fontWeight: 800, color: LONG_TEXT, marginTop: 4 }}>
            {(opm * progress).toFixed(1)}%
          </div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: 'rgba(243,241,236,0.72)', marginTop: 4 }}>
            {stock.valuation.current != null
              ? `Current ${stock.valuation.current.toFixed(1)}x ${stock.valuation.metricLabel}`
              : 'High cash conversion profile'}
          </div>
        </div>
      </div>
    </div>
  )
}

export const Top5StockScene: React.FC<{
  stock: Top5StockData
  nextStock?: Top5StockData | null
  beats: TimedTop5Beat[]
  chapter?: TimedTop5Chapter
  tempo?: number
  bannerRange?: { localFrom: number; localTo: number } | null
}> = ({ stock, nextStock, beats, chapter, tempo = 1, bannerRange }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  const duration = chapter?.durationInFrames ?? Math.max(fps * 45, beats[beats.length - 1]?.localTo ?? 1200)
  const sync = useMemo(
    () =>
      computeTop5StockSceneSync({
        scriptText: chapter?.scriptText ?? '',
        wordTimings: chapter?.wordTimings ?? [],
        stock,
        beats,
        durationInFrames: duration,
        tempo,
      }),
    [chapter?.scriptText, chapter?.wordTimings, stock, beats, duration, tempo],
  )

  const subAct = activeStockSubActAt(frame, sync)
  const subActStartFrame = (() => {
    switch (subAct) {
      case 'drawdown_hero': return sync.drawdownFrom
      case 'bear_case': return sync.bearCaseFocusFrame
      case 'moat_lens': return sync.moatFrom
      case 'segments': return sync.segmentSpotlight?.startFrame ?? sync.lensHeroEndFrame
      case 'op_kpis': return sync.opKpiSpotlight?.startFrame ?? sync.lensHeroEndFrame
      case 'moat_arguments': return sync.lensHeroEndFrame
      case 'risk_interlude': return sync.riskCueFrame
      case 'valuation_reset': return sync.valuationFrom
      case 'buy_zone_verdict': return sync.buyZoneStageFrame
      case 'summary_verdict': return sync.verdictFrom
      case 'next_bridge': return sync.bridgeCueFrame
    }
  })()
  const stageAge = Math.max(0, frame - subActStartFrame)
  const stageSpring = spring({ frame: stageAge, fps, config: { damping: 18, stiffness: 210 } })
  const stageDraw = interpolate(stageAge, [0, 26], [0.22, 1], { extrapolateRight: 'clamp' })

  const activeBeat = beats.find((b) => frame >= b.localFrom && frame < b.localTo) ?? beats[0]
  const beatLocalFrame = activeBeat ? Math.max(0, frame - activeBeat.localFrom) : frame
  const chartProg = interpolate(beatLocalFrame, [0, 32], [0.18, 1], { extrapolateRight: 'clamp' })
  const breath = top5BreathScale(frame, duration, 0.011)

  const moatUnlocked = frame >= sync.moatUnlockFrame
  const moatUnlockSpring = moatUnlocked
    ? spring({ frame: Math.max(0, frame - sync.moatUnlockFrame), fps, config: { damping: 15, stiffness: 150 } })
    : 0
  const buyZoneUnlocked = frame >= sync.buyZoneUnlockFrame
  const buyZoneSpring = buyZoneUnlocked
    ? spring({ frame: Math.max(0, frame - sync.buyZoneUnlockFrame), fps, config: { damping: 14, stiffness: 175 } })
    : 0
  const fwdPeSpring =
    frame >= sync.fwdPeCueFrame
      ? spring({ frame: Math.max(0, frame - sync.fwdPeCueFrame), fps, config: { damping: 15, stiffness: 180 } })
      : 0
  const medianSpring =
    frame >= sync.medianCueFrame
      ? spring({ frame: Math.max(0, frame - sync.medianCueFrame), fps, config: { damping: 16, stiffness: 170 } })
      : 0

  const activeSegIdx = sync.segmentSpotlight
    ? sync.segmentSpotlight.items.find((it) => frame >= it.from && frame < it.to)?.index ?? 0
    : 0

  let activeArgIdx = 0
  for (let i = 0; i < sync.argSwitchFrames.length; i++) {
    if (frame >= sync.argSwitchFrames[i]!) activeArgIdx = i
  }
  const activeArgStart = sync.argSwitchFrames[activeArgIdx] ?? sync.lensHeroEndFrame
  const activeArgProg = spring({ frame: Math.max(0, frame - activeArgStart), fps, config: { damping: 16, stiffness: 150 } })

  let activeBearIdx = 0
  for (let i = 0; i < sync.bearDriverSwitchFrames.length; i++) {
    if (frame >= sync.bearDriverSwitchFrames[i]!) activeBearIdx = i
  }

  const bzStyle = buyZoneColors(stock.valuation.buyZoneStatus)
  const bgColors = backdropForSubAct(subAct, stock.brandColor)

  // Bottom strip ausblenden, während SilentSubscribeBanner sichtbar ist
  const bannerFade =
    bannerRange && frame >= bannerRange.localFrom - 8 && frame <= bannerRange.localTo + 8
      ? interpolate(
          frame,
          [bannerRange.localFrom - 8, bannerRange.localFrom + 2, bannerRange.localTo - 2, bannerRange.localTo + 8],
          [1, 0, 0, 1],
          { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
        )
      : 1

  const tile1 =
    stock.valuation.implied5yBaseCagrPct != null
      ? { label: 'IMPLIED 5Y BASE', value: `${stock.valuation.implied5yBaseCagrPct.toFixed(1)}%`, color: '#38BDF8' }
      : stock.roicPct != null
        ? { label: 'RETURN ON CAPITAL', value: `${stock.roicPct.toFixed(1)}%`, color: '#6EE7B7' }
        : { label: '52W DRAWDOWN', value: `${stock.drawdownPct.toFixed(1)}%`, color: '#FCA5A5' }

  const tile2 =
    stock.valuation.fcfYieldPct != null
      ? { label: 'FCF YIELD', value: `${stock.valuation.fcfYieldPct.toFixed(1)}%`, color: LONG_TEXT }
      : stock.operatingMarginPct != null
        ? { label: 'OP. MARGIN', value: `${stock.operatingMarginPct.toFixed(1)}%`, color: LONG_TEXT }
        : stock.fcfMarginPct != null
          ? { label: 'FCF MARGIN', value: `${stock.fcfMarginPct.toFixed(1)}%`, color: LONG_TEXT }
          : { label: 'WACC HURDLE', value: `${stock.waccPct.toFixed(1)}%`, color: LONG_TEXT }

  return (
    <AbsoluteFill style={{ background: '#0A0A0C', overflow: 'hidden' }}>
      <Top5CinemaBackdrop primaryColor={bgColors.p} secondaryColor={bgColors.s} intensity={bgColors.intensity} />

      <AbsoluteFill
        style={{
          padding: '64px 88px 46px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          transform: `scale(${breath})`,
          transformOrigin: 'center center',
          zIndex: 1,
        }}
      >
        {/* Top Section: Anti-Spoiler Header + Live Sub-Act Progress Strip */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <DuelBrandLogo
                ticker={stock.ticker}
                companyName={stock.companyName}
                logoUrl={stock.logoUrl}
                color={stock.brandColor}
                size={56}
                idSuffix={`hdr-${stock.rank}`}
              />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span
                    style={{
                      padding: '4px 10px',
                      borderRadius: 8,
                      background: stock.brandColor,
                      color: '#0A0A0C',
                      fontFamily: LONG_MONO,
                      fontSize: 16,
                      fontWeight: 900,
                    }}
                  >
                    #{stock.rank}
                  </span>
                  <span style={{ fontFamily: LONG_DISPLAY, fontSize: 42, fontWeight: 800, color: LONG_TEXT, letterSpacing: -1 }}>
                    {stock.companyName}
                  </span>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 19, color: stock.brandColor, fontWeight: 700 }}>
                    {stock.ticker}
                  </span>
                </div>

                <div style={{ marginTop: 5, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontFamily: LONG_SANS, fontSize: 16, color: LONG_MUTED }}>
                    {sektorEnglischSicher(stock.sector, 'Global Equity')}
                  </span>
                  <span style={{ color: 'rgba(255,255,255,0.2)' }}>·</span>

                  {moatUnlocked ? (
                    <span
                      style={{
                        padding: '3px 10px',
                        borderRadius: 999,
                        background: 'rgba(16,185,129,0.16)',
                        border: '1px solid rgba(16,185,129,0.48)',
                        fontFamily: LONG_MONO,
                        fontSize: 12,
                        fontWeight: 800,
                        color: '#6EE7B7',
                        transform: `scale(${interpolate(moatUnlockSpring, [0, 1], [0.86, 1])})`,
                        display: 'inline-block',
                      }}
                    >
                      {stock.moatVerdict.toUpperCase()} MOAT · {stock.moatScore.toFixed(1)}/10
                    </span>
                  ) : (
                    <span
                      style={{
                        padding: '3px 10px',
                        borderRadius: 999,
                        background: 'rgba(255,255,255,0.06)',
                        border: '1px solid rgba(255,255,255,0.16)',
                        fontFamily: LONG_MONO,
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'rgba(243,241,236,0.58)',
                      }}
                    >
                      MOAT AUDIT · PENDING
                    </span>
                  )}

                  {buyZoneUnlocked ? (
                    <span
                      style={{
                        padding: '3px 10px',
                        borderRadius: 999,
                        background: bzStyle.bg,
                        border: `1px solid ${bzStyle.border}`,
                        fontFamily: LONG_MONO,
                        fontSize: 12,
                        fontWeight: 800,
                        color: bzStyle.fg,
                        transform: `scale(${interpolate(buyZoneSpring, [0, 1], [0.86, 1])})`,
                        display: 'inline-block',
                      }}
                    >
                      {stock.valuation.buyZoneStatus.toUpperCase()}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 12 }}>
              <div style={{ padding: '9px 16px', borderRadius: 14, background: 'rgba(18,18,22,0.92)', border: '1px solid rgba(255,255,255,0.09)', textAlign: 'right' }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED }}>PRICE</div>
                <div style={{ fontFamily: LONG_MONO, fontSize: 23, fontWeight: 800, color: LONG_TEXT }}>
                  {fmtMoney(stock.currentPrice, stock.currency)}
                </div>
              </div>
              <div style={{ padding: '9px 16px', borderRadius: 14, background: 'rgba(239,68,68,0.16)', border: '1px solid rgba(239,68,68,0.48)', textAlign: 'right' }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 11, color: '#FCA5A5' }}>52W DRAWDOWN</div>
                <div style={{ fontFamily: LONG_MONO, fontSize: 23, fontWeight: 900, color: '#FCA5A5' }}>
                  {stock.drawdownPct.toFixed(1)}%
                </div>
              </div>
            </div>
          </div>

          {/* Live Sub-Act Progress Strip */}
          <div style={{ marginTop: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
            {SUB_ACT_STEPS.map((st) => {
              const isAct = st.acts.includes(subAct)
              const stColor = st.color ?? stock.brandColor
              return (
                <div
                  key={st.id}
                  style={{
                    flex: 1,
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: isAct ? mitAlpha(stColor, 0.2) : 'rgba(255,255,255,0.035)',
                    border: isAct ? `1px solid ${mitAlpha(stColor, 0.65)}` : '1px solid rgba(255,255,255,0.06)',
                    fontFamily: LONG_MONO,
                    fontSize: 11,
                    fontWeight: isAct ? 800 : 600,
                    color: isAct ? LONG_TEXT : 'rgba(243,241,236,0.36)',
                    textAlign: 'center',
                    letterSpacing: 0.9,
                  }}
                >
                  {st.label}
                </div>
              )
            })}
          </div>
        </div>

        {/* Dynamic Multi-Act Stage */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            opacity: interpolate(stageSpring, [0, 1], [0.42, 1]),
            transform: `translateY(${interpolate(stageSpring, [0, 1], [10, 0])}px)`,
          }}
        >
          {subAct === 'drawdown_hero' ? (
            /* ACT 1A: Vollbild Drawdown Hero Chart */
            <div style={{ width: '100%', background: 'rgba(18,18,22,0.94)', borderRadius: 26, padding: '26px 32px', border: '1px solid rgba(255,255,255,0.09)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: '#FCA5A5', letterSpacing: 1.5, fontWeight: 800 }}>
                  01 · 52-WEEK DRAWDOWN RESET
                </div>
                <div style={{ display: 'flex', gap: 18, fontFamily: LONG_MONO, fontSize: 15, fontWeight: 700 }}>
                  <span style={{ color: LONG_MUTED }}>HIGH {fmtMoney(stock.high52w, stock.currency)}</span>
                  <span style={{ color: '#EF4444' }}>→</span>
                  <span style={{ color: LONG_TEXT }}>NOW {fmtMoney(stock.currentPrice, stock.currency)}</span>
                  <span style={{ color: '#FCA5A5', fontWeight: 900 }}>({stock.drawdownPct.toFixed(1)}%)</span>
                </div>
              </div>
              <DrawdownChartSvg stock={stock} progress={chartProg} height={360} />
            </div>
          ) : subAct === 'bear_case' ? (
            /* ACT 1B: Split Stage — Chart links, Bear Case Drivers 1-by-1 rechts */
            <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '1.18fr 0.96fr', gap: 28 }}>
              <div style={{ background: 'rgba(18,18,22,0.92)', borderRadius: 24, padding: '24px 26px', border: '1px solid rgba(255,255,255,0.09)' }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, letterSpacing: 1.5, marginBottom: 10 }}>
                  1-YEAR PRICE CONTEXT
                </div>
                <DrawdownChartSvg stock={stock} progress={1} height={330} />
              </div>

              <div
                style={{
                  background: 'rgba(245,158,11,0.1)',
                  borderRadius: 24,
                  padding: '28px 30px',
                  border: '1.5px solid rgba(245,158,11,0.62)',
                  boxShadow: '0 0 40px rgba(245,158,11,0.14)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  gap: 16,
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontSize: 14, fontWeight: 800, color: '#FCD34D', letterSpacing: 1.5 }}>
                  02 · WHY THE MARKET IS SELLING
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {sync.bearDrivers.map((bullet, idx) => {
                    const isAct = idx === activeBearIdx
                    const isUnlocked = idx <= activeBearIdx
                    return (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          gap: 14,
                          alignItems: 'flex-start',
                          padding: '12px 14px',
                          borderRadius: 14,
                          background: isAct ? 'rgba(245,158,11,0.18)' : 'rgba(255,255,255,0.03)',
                          borderLeft: isAct ? '4px solid #F59E0B' : '4px solid transparent',
                          opacity: isAct ? 1 : isUnlocked ? 0.62 : 0.34,
                        }}
                      >
                        <span
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 8,
                            background: 'rgba(245,158,11,0.22)',
                            color: '#FCD34D',
                            fontFamily: LONG_MONO,
                            fontSize: 13,
                            fontWeight: 800,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {idx + 1}
                        </span>
                        <span style={{ fontFamily: LONG_SANS, fontSize: 21, lineHeight: 1.36, color: LONG_TEXT }}>
                          {sanitiereVideoTextEnglisch(bullet)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          ) : subAct === 'moat_lens' ? (
            /* ACT 2A: Großer Moat Unlock Ring + expanded YPP Moat Metric Lens */
            <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '0.82fr 1.28fr', gap: 32, alignItems: 'center' }}>
              <MoatScoreRing
                score={stock.moatScore}
                verdict={stock.moatVerdict}
                color={stock.brandColor}
                unlockProg={moatUnlocked ? moatUnlockSpring : stageDraw}
                large
              />
              <div style={{ background: 'rgba(18,18,22,0.94)', borderRadius: 26, padding: '34px 36px', border: `1.5px solid ${mitAlpha(stock.brandColor, 0.44)}` }}>
                <MoatMetricLens stock={stock} prog={stageDraw} expanded />
              </div>
            </div>
          ) : subAct === 'segments' ? (
            /* ACT 2B: Vollbühne SEC Segment Donut (290px, Logo im Zentrum) + Hero Segment Card */
            <SecSegmentHeroStage stock={stock} activeSegIdx={activeSegIdx} progress={stageDraw} />
          ) : subAct === 'op_kpis' ? (
            /* ACT 2C: Verified SEC Operational KPI Proof Cards */
            <OperationalKpiProofStage stock={stock} stageFrame={stageAge} />
          ) : subAct === 'moat_arguments' ? (
            /* ACT 2B Fallback (keine SEC-Segmente): Moat Lens links + 1-Argument Kinetic Spotlight rechts */
            <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '0.92fr 1.22fr', gap: 28, alignItems: 'center' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <MoatScoreRing
                  score={stock.moatScore}
                  verdict={stock.moatVerdict}
                  color={stock.brandColor}
                  unlockProg={moatUnlocked ? moatUnlockSpring : 1}
                />
                <div style={{ background: 'rgba(18,18,22,0.92)', borderRadius: 22, padding: '24px 26px', border: `1px solid ${mitAlpha(stock.brandColor, 0.36)}` }}>
                  <MoatMetricLens stock={stock} prog={1} />
                </div>
              </div>

              <div
                style={{
                  background: `linear-gradient(155deg, ${mitAlpha(stock.brandColor, 0.16)}, rgba(18,18,22,0.96))`,
                  borderRadius: 26,
                  padding: '38px 40px',
                  border: `2px solid ${mitAlpha(stock.brandColor, 0.56)}`,
                  boxShadow: `0 18px 50px ${mitAlpha(stock.brandColor, 0.16)}`,
                  minHeight: 330,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: '#6EE7B7', letterSpacing: 1.5, fontWeight: 800 }}>
                    MOAT PILLAR PROOF · 0{activeArgIdx + 1} / 0{Math.min(3, stock.moatArguments.length)}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {stock.moatArguments.slice(0, 3).map((_, idx) => (
                      <span
                        key={idx}
                        style={{
                          width: idx === activeArgIdx ? 34 : 12,
                          height: 6,
                          borderRadius: 99,
                          background: idx === activeArgIdx ? stock.brandColor : 'rgba(255,255,255,0.16)',
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    opacity: interpolate(activeArgProg, [0, 1], [0.25, 1]),
                    transform: `translateY(${interpolate(activeArgProg, [0, 1], [14, 0])}px)`,
                    fontFamily: LONG_DISPLAY,
                    fontSize: 31,
                    lineHeight: 1.32,
                    fontWeight: 700,
                    color: LONG_TEXT,
                    margin: '20px 0',
                  }}
                >
                  {sanitiereVideoTextEnglisch(stock.moatArguments[activeArgIdx] ?? stock.moatArguments[0] ?? '')}
                </div>

                <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: 'rgba(243,241,236,0.56)' }}>
                  {stock.companyName.toUpperCase()} · {stock.moatVerdict.toUpperCase()} COMPETITIVE ADVANTAGE
                </div>
              </div>
            </div>
          ) : subAct === 'risk_interlude' ? (
            /* ACT 2D: Dedizierte Crimson Risk vs. Moat Counterweight Stage */
            <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '1.25fr 0.85fr', gap: 30, alignItems: 'stretch' }}>
              <div
                style={{
                  background: 'linear-gradient(155deg, rgba(239,68,68,0.18), rgba(18,18,22,0.96))',
                  borderRadius: 26,
                  padding: '38px 40px',
                  border: '2px solid rgba(239,68,68,0.68)',
                  boxShadow: '0 20px 58px rgba(239,68,68,0.18)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  gap: 20,
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: '#FCA5A5', letterSpacing: 1.6, fontWeight: 800 }}>
                  05 · HONEST KEY RISK &amp; WATCHPOINT
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {(sync.riskDrivers.length > 0 ? sync.riskDrivers : [stock.keyRisk]).map((rLine, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                      <span style={{ color: '#EF4444', fontFamily: LONG_MONO, fontSize: 22, fontWeight: 900, lineHeight: 1.2 }}>
                        !
                      </span>
                      <span style={{ fontFamily: LONG_DISPLAY, fontSize: 30, lineHeight: 1.32, fontWeight: 700, color: LONG_TEXT }}>
                        {sanitiereVideoTextEnglisch(rLine)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div
                style={{
                  background: 'rgba(18,18,22,0.94)',
                  borderRadius: 26,
                  padding: '30px 32px',
                  border: '1px solid rgba(16,185,129,0.36)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  gap: 18,
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: '#6EE7B7', letterSpacing: 1.4, fontWeight: 800 }}>
                  RESILIENCE COUNTERWEIGHT
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 12 }}>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED }}>MOAT SCORE</span>
                  <span style={{ fontFamily: LONG_DISPLAY, fontSize: 32, fontWeight: 800, color: '#6EE7B7' }}>
                    {stock.moatScore.toFixed(1)}/10
                  </span>
                </div>
                {stock.roicPct != null ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 12 }}>
                    <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED }}>ROIC</span>
                    <span style={{ fontFamily: LONG_DISPLAY, fontSize: 32, fontWeight: 800, color: '#7DD3FC' }}>
                      {stock.roicPct.toFixed(1)}%
                    </span>
                  </div>
                ) : null}
                {stock.operatingMarginPct != null ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED }}>OP. MARGIN</span>
                    <span style={{ fontFamily: LONG_DISPLAY, fontSize: 32, fontWeight: 800, color: LONG_TEXT }}>
                      {stock.operatingMarginPct.toFixed(1)}%
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
          ) : subAct === 'valuation_reset' ? (
            /* ACT 3A: Vollbild Valuation Corridor mit 4-Metric Summary Strip & sprachsynchronem Forward P/E */
            <div style={{ width: '100%', background: 'rgba(18,18,22,0.94)', borderRadius: 26, padding: '24px 30px 22px', border: '1px solid rgba(56,189,248,0.34)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, marginBottom: 14, flexWrap: 'wrap' }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: '#7DD3FC', letterSpacing: 1.5, fontWeight: 800 }}>
                  {stock.valuation.series.length >= 2
                    ? `06 · 10-YEAR VALUATION CORRIDOR · ${stock.valuation.metricLabel.toUpperCase()}`
                    : `06 · VALUATION PULLBACK RESET · ${stock.valuation.metricLabel.toUpperCase()}`}
                </div>

                {/* 4-Metric Summary Strip */}
                <div style={{ display: 'flex', gap: 10, fontFamily: LONG_MONO, fontSize: 13 }}>
                  {stock.valuation.current != null ? (
                    <div
                      style={{
                        padding: '5px 12px',
                        borderRadius: 10,
                        background: fwdPeSpring > 0.1 ? 'rgba(16,185,129,0.22)' : 'rgba(255,255,255,0.05)',
                        border: fwdPeSpring > 0.1 ? '1.5px solid rgba(16,185,129,0.8)' : '1px solid rgba(255,255,255,0.1)',
                        color: fwdPeSpring > 0.1 ? '#6EE7B7' : LONG_TEXT,
                        fontWeight: 800,
                      }}
                    >
                      {stock.valuation.metricLabel.toUpperCase().replace('FORWARD ', 'FWD ')}: {stock.valuation.current.toFixed(1)}x
                    </div>
                  ) : null}
                  {stock.valuation.tenYearMedian != null ? (
                    <div
                      style={{
                        padding: '5px 12px',
                        borderRadius: 10,
                        background: medianSpring > 0.1 ? 'rgba(243,241,236,0.18)' : 'rgba(255,255,255,0.05)',
                        border: medianSpring > 0.1 ? '1.5px solid rgba(243,241,236,0.65)' : '1px solid rgba(255,255,255,0.1)',
                        color: LONG_TEXT,
                        fontWeight: 700,
                      }}
                    >
                      10Y MED: {stock.valuation.tenYearMedian.toFixed(1)}x
                    </div>
                  ) : null}
                  {stock.valuation.deltaVsMedianPct != null ? (
                    <div
                      style={{
                        padding: '5px 12px',
                        borderRadius: 10,
                        background: stock.valuation.deltaVsMedianPct <= 0 ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.14)',
                        border: stock.valuation.deltaVsMedianPct <= 0 ? '1px solid rgba(16,185,129,0.45)' : '1px solid rgba(245,158,11,0.45)',
                        color: stock.valuation.deltaVsMedianPct <= 0 ? '#6EE7B7' : '#FCD34D',
                        fontWeight: 800,
                      }}
                    >
                      {stock.valuation.deltaVsMedianPct > 0 ? '+' : ''}
                      {stock.valuation.deltaVsMedianPct.toFixed(1)}%
                    </div>
                  ) : null}
                  {stock.valuation.p25 != null && stock.valuation.p75 != null ? (
                    <div
                      style={{
                        padding: '5px 12px',
                        borderRadius: 10,
                        background: 'rgba(255,255,255,0.04)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        color: 'rgba(243,241,236,0.68)',
                        fontWeight: 600,
                      }}
                    >
                      P25–P75: {stock.valuation.p25.toFixed(1)}x–{stock.valuation.p75.toFixed(1)}x
                    </div>
                  ) : null}
                </div>
              </div>
              {stock.valuation.series.length >= 2 ? (
                <ValuationChartSvg
                  stock={stock}
                  progress={stageDraw}
                  fwdProgress={Math.max(fwdPeSpring, stageDraw > 0.9 ? (stageDraw - 0.9) * 10 : 0)}
                  medianHighlight={medianSpring}
                  height={355}
                />
              ) : (
                <ValuationPullbackResetPanel stock={stock} progress={stageDraw} />
              )}
            </div>
          ) : subAct === 'buy_zone_verdict' ? (
            /* ACT 3B: Split Stage — Forward P/E Chart links, KPI-Kacheln & Verdict-Stamp rechts */
            <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '1.28fr 0.88fr', gap: 26 }}>
              <div style={{ background: 'rgba(18,18,22,0.92)', borderRadius: 24, padding: '22px 24px', border: '1px solid rgba(255,255,255,0.09)' }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, letterSpacing: 1.5, marginBottom: 10 }}>
                  {stock.valuation.series.length >= 2
                    ? `10-YEAR CORRIDOR + FWD · ${stock.valuation.metricLabel.toUpperCase()}`
                    : `PULLBACK RESET · ${stock.valuation.metricLabel.toUpperCase()}`}
                </div>
                {stock.valuation.series.length >= 2 ? (
                  <ValuationChartSvg stock={stock} progress={1} fwdProgress={1} medianHighlight={1} compact height={312} />
                ) : (
                  <ValuationPullbackResetPanel stock={stock} progress={1} />
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 16, justifyContent: 'center' }}>
                <div
                  style={{
                    background: buyZoneUnlocked ? bzStyle.bg : 'rgba(255,255,255,0.04)',
                    borderRadius: 22,
                    padding: '26px 28px',
                    border: buyZoneUnlocked ? `2px solid ${bzStyle.border}` : '1.5px solid rgba(255,255,255,0.16)',
                    transform: buyZoneUnlocked ? `scale(${interpolate(buyZoneSpring, [0, 1], [0.92, 1])})` : 'scale(1)',
                    boxShadow: buyZoneUnlocked ? `0 0 42px ${mitAlpha(bzStyle.fg, 0.22)}` : 'none',
                  }}
                >
                  <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: buyZoneUnlocked ? bzStyle.fg : 'rgba(243,241,236,0.56)', letterSpacing: 1.5, fontWeight: 800 }}>
                    {buyZoneUnlocked ? 'BUY ZONE VERDICT' : 'VALUATION VERDICT'}
                  </div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontSize: buyZoneUnlocked ? 50 : 34, fontWeight: 900, color: buyZoneUnlocked ? bzStyle.fg : 'rgba(243,241,236,0.72)', marginTop: 4 }}>
                    {buyZoneUnlocked ? stock.valuation.buyZoneStatus : 'AUDITING ENTRY ZONE…'}
                  </div>
                  {stock.valuation.deltaVsMedianPct != null && stock.valuation.current != null && stock.valuation.tenYearMedian != null ? (
                    <div style={{ fontFamily: LONG_MONO, fontSize: 17, color: LONG_TEXT, marginTop: 6 }}>
                      {stock.valuation.current.toFixed(1)}x vs. {stock.valuation.tenYearMedian.toFixed(1)}x median (
                      {stock.valuation.deltaVsMedianPct > 0 ? '+' : ''}
                      {stock.valuation.deltaVsMedianPct.toFixed(1)}%)
                    </div>
                  ) : (
                    <div style={{ fontFamily: LONG_MONO, fontSize: 16, color: 'rgba(243,241,236,0.82)', marginTop: 6 }}>
                      {stock.drawdownPct.toFixed(1)}% below 52W high · {stock.valuation.metricLabel}
                    </div>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                  <div style={{ background: 'rgba(18,18,22,0.92)', borderRadius: 18, padding: '18px 20px', border: '1px solid rgba(255,255,255,0.09)' }}>
                    <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>{tile1.label}</div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontSize: 36, fontWeight: 800, color: tile1.color, marginTop: 4 }}>
                      {tile1.value}
                    </div>
                  </div>
                  <div style={{ background: 'rgba(18,18,22,0.92)', borderRadius: 18, padding: '18px 20px', border: '1px solid rgba(255,255,255,0.09)' }}>
                    <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>{tile2.label}</div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontSize: 36, fontWeight: 800, color: tile2.color, marginTop: 4 }}>
                      {tile2.value}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : subAct === 'summary_verdict' ? (
            /* ACT 4A: Vollbild Summary Verdict Card */
            <div style={{ width: '100%', background: 'rgba(18,18,22,0.94)', borderRadius: 26, padding: '46px 54px', border: `2px solid ${mitAlpha(stock.brandColor, 0.56)}`, boxShadow: `0 22px 60px ${mitAlpha(stock.brandColor, 0.16)}` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 30 }}>
                <DuelBrandLogo
                  ticker={stock.ticker}
                  companyName={stock.companyName}
                  logoUrl={stock.logoUrl}
                  color={stock.brandColor}
                  size={88}
                  idSuffix={`verdict-${stock.rank}`}
                />
                <div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 15, color: stock.brandColor, letterSpacing: 1.6, fontWeight: 800 }}>
                    #{stock.rank} SUMMARY VERDICT
                  </div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontSize: 56, fontWeight: 900, color: LONG_TEXT, marginTop: 6 }}>
                    {stock.companyName} · <span style={{ color: bzStyle.fg }}>{stock.valuation.buyZoneStatus}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 12, marginTop: 18, flexWrap: 'wrap', fontFamily: LONG_MONO, fontSize: 17 }}>
                    <span style={{ padding: '7px 15px', borderRadius: 999, background: 'rgba(239,68,68,0.16)', color: '#FCA5A5', fontWeight: 800 }}>
                      {stock.drawdownPct.toFixed(1)}% Drawdown
                    </span>
                    <span style={{ padding: '7px 15px', borderRadius: 999, background: 'rgba(16,185,129,0.16)', color: '#6EE7B7', fontWeight: 800 }}>
                      Moat {stock.moatScore.toFixed(1)}/10
                    </span>
                    {stock.roicPct != null ? (
                      <span style={{ padding: '7px 15px', borderRadius: 999, background: 'rgba(56,189,248,0.16)', color: '#7DD3FC', fontWeight: 800 }}>
                        ROIC {stock.roicPct.toFixed(1)}%
                      </span>
                    ) : null}
                    {stock.operatingMarginPct != null ? (
                      <span style={{ padding: '7px 15px', borderRadius: 999, background: 'rgba(255,255,255,0.08)', color: LONG_TEXT, fontWeight: 700 }}>
                        OpM {stock.operatingMarginPct.toFixed(1)}%
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* ACT 4B: Next Bridge Split Transition */
            <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '0.95fr 1.15fr', gap: 28, alignItems: 'center' }}>
              <div style={{ background: 'rgba(18,18,22,0.86)', borderRadius: 24, padding: '28px 32px', border: '1px solid rgba(255,255,255,0.1)', opacity: 0.78 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <DuelBrandLogo
                    ticker={stock.ticker}
                    companyName={stock.companyName}
                    logoUrl={stock.logoUrl}
                    color={stock.brandColor}
                    size={54}
                    idSuffix={`done-${stock.rank}`}
                  />
                  <div>
                    <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: '#6EE7B7', fontWeight: 800 }}>
                      #{stock.rank} AUDIT COMPLETE
                    </div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontSize: 34, fontWeight: 800, color: LONG_TEXT }}>
                      {stock.companyName}
                    </div>
                  </div>
                </div>
                <div style={{ marginTop: 18, fontFamily: LONG_MONO, fontSize: 16, color: LONG_MUTED }}>
                  {stock.drawdownPct.toFixed(1)}% · Moat {stock.moatScore.toFixed(1)}/10 · {stock.valuation.buyZoneStatus}
                </div>
              </div>

              {nextStock ? (
                <div
                  style={{
                    background:
                      nextStock.rank === 1
                        ? 'linear-gradient(155deg, rgba(245,158,11,0.22), rgba(18,18,22,0.96))'
                        : `linear-gradient(155deg, ${mitAlpha(nextStock.brandColor, 0.2)}, rgba(18,18,22,0.96))`,
                    borderRadius: 26,
                    padding: '38px 42px',
                    border: nextStock.rank === 1 ? '2.5px solid rgba(245,158,11,0.72)' : `2px solid ${mitAlpha(nextStock.brandColor, 0.62)}`,
                    boxShadow: nextStock.rank === 1 ? '0 0 54px rgba(245,158,11,0.24)' : `0 18px 48px ${mitAlpha(nextStock.brandColor, 0.18)}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: nextStock.rank === 1 ? '#FCD34D' : nextStock.brandColor, letterSpacing: 1.6, fontWeight: 800 }}>
                      {nextStock.rank === 1 ? 'UP NEXT · TOP CONVICTION' : 'UP NEXT IN COUNTDOWN'}
                    </div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontSize: 64, fontWeight: 900, color: nextStock.rank === 1 ? '#FCD34D' : LONG_TEXT, marginTop: 4 }}>
                      #{nextStock.rank}
                    </div>
                    <div style={{ fontFamily: LONG_MONO, fontSize: 18, color: '#FCA5A5', fontWeight: 800, marginTop: 6 }}>
                      {nextStock.drawdownPct.toFixed(1)}% FROM 52W HIGH
                    </div>
                  </div>
                  <div
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: 999,
                      background: nextStock.rank === 1 ? 'rgba(245,158,11,0.2)' : 'rgba(255,255,255,0.08)',
                      border: nextStock.rank === 1 ? '2.5px solid #FCD34D' : `2px solid ${nextStock.brandColor}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontFamily: LONG_DISPLAY,
                      fontSize: 48,
                      fontWeight: 900,
                      color: nextStock.rank === 1 ? '#FCD34D' : LONG_TEXT,
                    }}
                  >
                    ?
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    background: 'linear-gradient(155deg, rgba(16,185,129,0.2), rgba(18,18,22,0.96))',
                    borderRadius: 26,
                    padding: '38px 42px',
                    border: '2px solid rgba(16,185,129,0.62)',
                    boxShadow: '0 0 46px rgba(16,185,129,0.18)',
                  }}
                >
                  <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: '#6EE7B7', letterSpacing: 1.6, fontWeight: 800 }}>
                    UP NEXT · FULL COMPARISON
                  </div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontSize: 52, fontWeight: 900, color: LONG_TEXT, marginTop: 6 }}>
                    Final Matrix · All 5 Stocks
                  </div>
                  <div style={{ fontFamily: LONG_SANS, fontSize: 20, color: 'rgba(243,241,236,0.72)', marginTop: 8 }}>
                    Side-by-side drawdown, moat scores &amp; portfolio disclosure
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Bottom Source & Disclaimer Strip (fade bei SilentSubscribeBanner) */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontFamily: LONG_MONO,
            fontSize: 13,
            color: 'rgba(243,241,236,0.44)',
            opacity: bannerFade,
          }}
        >
          <span>SOURCE: {sanitiereVideoTextEnglisch(stock.sourceLabel, `${stock.ticker} Fundamentals & Filings`).toUpperCase()}</span>
          <span>EDUCATIONAL ANALYSIS · NOT FINANCIAL ADVICE</span>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
