/**
 * Kapitel 3: Moat & Competitive Edge — Editorial-Cinema 3-Akt-Redesign
 *  - Akt 1 (0 -> r1): Zentrierte VS-Intro-Arena mit Markenlogos, Mystery-Score & 4 Pillar-Vorschau-Chips
 *  - Akt 2 (r1 -> finalRevealFrame): 1-Pillar-at-a-Time Head-to-Head Duel Arena
 *      • Kompakte Scoreboard-Ribbon mit Tug-of-War-Balken & 4 klickbaren Runden-Chips
 *      • Zwei luftige 50/50 Fighter-Cards mit animierten Radial-Score-Ringen & 21.5px Mobile-First-Bullets
 *      • EIN dedizierter, runden-individueller RoundMetricStrip quer darunter (ohne Duplikation)
 *  - Akt 3 (finalRevealFrame -> Ende): 4-Achsen-Moat-Radar-Fingerprint + Dual Hero Verdict Cards
 *    + 4-Zeilen Mini-Score-Breakdown + Dual Filing Evidence Strip
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { condenseForScreen } from '../../../lib/youtube/duel/duel-ch02-sync'
import {
  buildCompactMoatPillarBullets,
  computeCh03RunningScore,
  computeCh03SyncPlan,
  type Ch03PillarId,
} from '../../../lib/youtube/duel/duel-scene-sync'
import type { DuelCompanyData, DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
import { bereinigeFirmenname } from '../../../lib/youtube/longform/longform-sync'
import { DuelBrandLogo } from '../components/DuelBrandLogo'
import { DuelCinemaBackdrop, cinemaBreathScale } from '../components/DuelCinemaBackdrop'
import {
  DUEL_BORDER,
  DUEL_CARD_ELEVATED,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  duelColorsOf,
  mitAlpha,
} from '../duel-look'
import { activeDuelBeatAt, type TimedDuelBeat } from '../duel-timeline'

const INTRO_PILLARS: {
  id: Ch03PillarId
  num: string
  label: string
  short: string
  sub: string
}[] = [
  { id: 'pricing_power', num: '01', label: 'Pricing Power', short: 'PRICING', sub: 'Margin & Take-Rate Power' },
  { id: 'barriers_to_replication', num: '02', label: 'Barriers to Replication', short: 'BARRIERS', sub: 'Scale & CapEx Wall' },
  { id: 'switching_costs', num: '03', label: 'Switching Costs', short: 'SWITCHING', sub: 'Ecosystem Lock-In' },
  { id: 'market_control', num: '04', label: 'Market Control', short: 'NETWORK', sub: 'Flywheel & Share' },
]

function fmtCompactCap(marketCapUsdM: number | null | undefined): string {
  if (marketCapUsdM == null || !Number.isFinite(marketCapUsdM) || marketCapUsdM <= 0) return '—'
  if (marketCapUsdM >= 1_000_000) return `$${(marketCapUsdM / 1_000_000).toFixed(2)}T`
  if (marketCapUsdM >= 1_000) return `$${Math.round(marketCapUsdM / 1_000)}B`
  return `$${Math.round(marketCapUsdM)}M`
}

function fmtShortSegName(name: string | undefined): string {
  if (!name) return 'Core Engine'
  const clean = name.replace(/\s*\([^)]*\)/g, '').trim()
  if (clean.length <= 18) return clean
  const sp = clean.slice(0, 19).lastIndexOf(' ')
  return sp >= 6 ? clean.slice(0, sp) : clean.slice(0, 18)
}

function PillarIcon({
  id,
  color,
  size = 24,
}: {
  id: Ch03PillarId
  color: string
  size?: number
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0, display: 'block' }}>
      {id === 'pricing_power' && (
        <>
          <path d="M4 17l5-5 4 4 7-8" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M15 8h5v5" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {id === 'barriers_to_replication' && (
        <>
          <path
            d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z"
            stroke={color}
            strokeWidth={2.1}
            strokeLinejoin="round"
            fill={mitAlpha(color, 0.14)}
          />
          <path d="M9.5 12l2 2 3.5-4" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {id === 'switching_costs' && (
        <>
          <rect x="5" y="10.5" width="14" height="10" rx="2.5" stroke={color} strokeWidth={2.1} fill={mitAlpha(color, 0.14)} />
          <path d="M8.5 10.5V7.8a3.5 3.5 0 117 0v2.7" stroke={color} strokeWidth={2.1} strokeLinecap="round" />
          <circle cx="12" cy="15.5" r="1.4" fill={color} />
        </>
      )}
      {id === 'market_control' && (
        <>
          <circle cx="12" cy="12" r="2.6" fill={color} />
          <circle cx="5.5" cy="7" r="2" stroke={color} strokeWidth={1.8} fill={mitAlpha(color, 0.18)} />
          <circle cx="18.5" cy="7" r="2" stroke={color} strokeWidth={1.8} fill={mitAlpha(color, 0.18)} />
          <circle cx="6.5" cy="18" r="2" stroke={color} strokeWidth={1.8} fill={mitAlpha(color, 0.18)} />
          <circle cx="17.5" cy="18" r="2" stroke={color} strokeWidth={1.8} fill={mitAlpha(color, 0.18)} />
          <path d="M7.3 8.2l2.8 2.2M16.7 8.2l-2.8 2.2M8.1 16.6l2.3-2.6M15.9 16.6l-2.3-2.6" stroke={color} strokeWidth={1.6} strokeLinecap="round" />
        </>
      )}
    </svg>
  )
}

function ScoreRing({
  score,
  max = 10,
  color,
  progress,
  size = 86,
}: {
  score: number
  max?: number
  color: string
  progress: number
  size?: number
}) {
  const strokeW = 7
  const r = (size - strokeW * 2) / 2
  const cx = size / 2
  const cy = size / 2
  const circ = 2 * Math.PI * r
  const clamped = Math.max(0, Math.min(1, progress))
  const ratio = Math.max(0, Math.min(1, score / max)) * clamped
  const dashOffset = circ * (1 - ratio)
  const displayVal = Math.round(score * clamped)

  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <div
        style={{
          position: 'absolute',
          inset: 6,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${mitAlpha(color, 0.18 * clamped)} 0%, rgba(10,10,12,0) 72%)`,
          pointerEvents: 'none',
        }}
      />
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ display: 'block', overflow: 'visible' }}>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(243,241,236,0.09)" strokeWidth={strokeW} />
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={mitAlpha(color, 0.25)}
          strokeWidth={strokeW + 5}
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          transform={`rotate(-90 ${cx} ${cy})`}
        />
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeW}
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          transform={`rotate(-90 ${cx} ${cy})`}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'baseline',
          justifyContent: 'center',
          gap: 1,
          paddingTop: Math.round(size * 0.29),
        }}
      >
        <span
          style={{
            fontFamily: LONG_DISPLAY,
            fontWeight: 900,
            fontSize: 30,
            lineHeight: 1,
            color: LONG_TEXT,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {displayVal}
        </span>
        <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 13.5, color: LONG_MUTED }}>
          /{max}
        </span>
      </div>
    </div>
  )
}

function DuelCompareBar({
  label,
  tickerA,
  tickerB,
  valA,
  valB,
  textA,
  textB,
  colorA,
  colorB,
  progress,
  higherIsBetter = true,
  scaleMaxOverride,
}: {
  label: string
  tickerA: string
  tickerB: string
  valA: number | null | undefined
  valB: number | null | undefined
  textA: string
  textB: string
  colorA: string
  colorB: string
  progress: number
  higherIsBetter?: boolean
  scaleMaxOverride?: number
}) {
  const numA = valA != null && Number.isFinite(valA) ? Math.max(0, valA) : 0
  const numB = valB != null && Number.isFinite(valB) ? Math.max(0, valB) : 0
  const scaleMax = Math.max(scaleMaxOverride ?? 1, numA, numB, 1) * 1.08
  const wA = valA != null && Number.isFinite(valA) ? Math.min(100, (numA / scaleMax) * 100) * progress : 0
  const wB = valB != null && Number.isFinite(valB) ? Math.min(100, (numB / scaleMax) * 100) * progress : 0
  const aValid = valA != null && Number.isFinite(valA)
  const bValid = valB != null && Number.isFinite(valB)
  const aLeads = aValid && bValid && Math.abs(valA - valB) > 0.25 && (higherIsBetter ? valA > valB : valA < valB)
  const bLeads = aValid && bValid && Math.abs(valA - valB) > 0.25 && (higherIsBetter ? valB > valA : valB < valA)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13.5, letterSpacing: 1.5, color: LONG_MUTED }}>
          {label}
        </span>
        {(aLeads || bLeads) && (
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 12,
              color: aLeads ? colorA : colorB,
              background: mitAlpha(aLeads ? colorA : colorB, 0.14),
              border: `1px solid ${mitAlpha(aLeads ? colorA : colorB, 0.45)}`,
              borderRadius: 999,
              padding: '2px 9px',
              whiteSpace: 'nowrap',
            }}
          >
            ▲ {aLeads ? tickerA : tickerB} {higherIsBetter ? 'EDGE' : 'LIGHTER'}
          </span>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
        {[
          { tk: tickerA, text: textA, w: wA, col: colorA },
          { tk: tickerB, text: textB, w: wB, col: colorB },
        ].map((row) => (
          <div key={row.tk} style={{ display: 'grid', gridTemplateColumns: '64px 1fr 94px', alignItems: 'center', gap: 12 }}>
            <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 14.5, color: row.col }}>{row.tk}</span>
            <div style={{ height: 13, borderRadius: 7, background: 'rgba(243,241,236,0.07)', overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.max(row.w > 0 ? 3 : 0, row.w)}%`,
                  background: `linear-gradient(90deg, ${mitAlpha(row.col, 0.72)}, ${row.col})`,
                  borderRadius: 7,
                }}
              />
            </div>
            <span
              style={{
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 16,
                color: LONG_TEXT,
                textAlign: 'right',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {row.text}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function RoundMetricStrip({
  pillarId,
  a,
  b,
  colorA,
  colorB,
  excludeGrossMargin,
  anim,
  showEvidence,
  evidenceSpring,
}: {
  pillarId: Ch03PillarId
  a: DuelCompanyData
  b: DuelCompanyData
  colorA: string
  colorB: string
  excludeGrossMargin: boolean
  anim: number
  showEvidence: boolean
  evidenceSpring: number
}) {
  const ga = a.growthProfitability
  const gb = b.growthProfitability
  const ca = a.capitalBalance
  const cb = b.capitalBalance

  // Runde 4 ab showEvidence: sauberer Wechsel auf den Dual Filing Evidence Strip (null Quetsch-Effekt!)
  if (pillarId === 'market_control' && showEvidence) {
    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 20,
          opacity: evidenceSpring,
          transform: `translateY(${((1 - evidenceSpring) * 12).toFixed(1)}px)`,
          flexShrink: 0,
        }}
      >
        {[
          { co: a, color: colorA, idSuffix: 'ev-r4-a' },
          { co: b, color: colorB, idSuffix: 'ev-r4-b' },
        ].map(({ co, color, idSuffix }) => (
          <div
            key={co.ticker}
            style={{
              background: 'rgba(18,18,22,0.92)',
              border: `1px solid ${mitAlpha(color, 0.35)}`,
              borderLeft: `4px solid ${color}`,
              borderRadius: 16,
              padding: '18px 24px',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} logoUrl={co.logoUrl} color={color} size={22} idSuffix={idSuffix} />
              <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, letterSpacing: 1.4, color }}>
                EVIDENCE · {co.moat.sourceLabel.toUpperCase()}
              </span>
            </div>
            <div style={{ fontFamily: LONG_SANS, fontStyle: 'italic', fontSize: 17.5, color: LONG_TEXT, lineHeight: 1.38 }}>
              “{condenseForScreen(co.moat.evidenceQuote, 130)}”
            </div>
          </div>
        ))}
      </div>
    )
  }

  let leftContent: React.ReactNode = null
  let rightContent: React.ReactNode = null

  if (pillarId === 'pricing_power') {
    leftContent = (
      <DuelCompareBar
        label="OPERATING MARGIN"
        tickerA={a.ticker}
        tickerB={b.ticker}
        valA={ga.operatingMarginPct}
        valB={gb.operatingMarginPct}
        textA={ga.operatingMarginPct != null ? `${ga.operatingMarginPct.toFixed(1)}%` : '—'}
        textB={gb.operatingMarginPct != null ? `${gb.operatingMarginPct.toFixed(1)}%` : '—'}
        colorA={colorA}
        colorB={colorB}
        progress={anim}
        scaleMaxOverride={60}
      />
    )
    if (!excludeGrossMargin) {
      rightContent = (
        <DuelCompareBar
          label="GROSS MARGIN"
          tickerA={a.ticker}
          tickerB={b.ticker}
          valA={ga.grossMarginPct}
          valB={gb.grossMarginPct}
          textA={ga.grossMarginPct != null ? `${ga.grossMarginPct.toFixed(1)}%` : '—'}
          textB={gb.grossMarginPct != null ? `${gb.grossMarginPct.toFixed(1)}%` : '—'}
          colorA={colorA}
          colorB={colorB}
          progress={anim}
          scaleMaxOverride={80}
        />
      )
    } else {
      rightContent = (
        <DuelCompareBar
          label="FCF MARGIN"
          tickerA={a.ticker}
          tickerB={b.ticker}
          valA={ga.fcfMarginPct}
          valB={gb.fcfMarginPct}
          textA={ga.fcfMarginPct != null ? `${ga.fcfMarginPct.toFixed(1)}%` : '—'}
          textB={gb.fcfMarginPct != null ? `${gb.fcfMarginPct.toFixed(1)}%` : '—'}
          colorA={colorA}
          colorB={colorB}
          progress={anim}
          scaleMaxOverride={60}
        />
      )
    }
  } else if (pillarId === 'barriers_to_replication') {
    const hasBothCapex = ga.capexPctOfRev != null && gb.capexPctOfRev != null
    leftContent = (
      <DuelCompareBar
        label="RETURN ON INVESTED CAPITAL (ROIC)"
        tickerA={a.ticker}
        tickerB={b.ticker}
        valA={ca.roicPct}
        valB={cb.roicPct}
        textA={ca.roicPct != null ? `${ca.roicPct.toFixed(1)}%` : '—'}
        textB={cb.roicPct != null ? `${cb.roicPct.toFixed(1)}%` : '—'}
        colorA={colorA}
        colorB={colorB}
        progress={anim}
        scaleMaxOverride={40}
      />
    )
    rightContent = hasBothCapex ? (
      <DuelCompareBar
        label="CAPEX / REVENUE (CAPITAL INTENSITY)"
        tickerA={a.ticker}
        tickerB={b.ticker}
        valA={ga.capexPctOfRev}
        valB={gb.capexPctOfRev}
        textA={`${ga.capexPctOfRev!.toFixed(1)}%`}
        textB={`${gb.capexPctOfRev!.toFixed(1)}%`}
        colorA={colorA}
        colorB={colorB}
        progress={anim}
        higherIsBetter={false}
        scaleMaxOverride={25}
      />
    ) : (
      <DuelCompareBar
        label="MARKET CAP SCALE"
        tickerA={a.ticker}
        tickerB={b.ticker}
        valA={a.marketCapUsdM}
        valB={b.marketCapUsdM}
        textA={fmtCompactCap(a.marketCapUsdM)}
        textB={fmtCompactCap(b.marketCapUsdM)}
        colorA={colorA}
        colorB={colorB}
        progress={anim}
      />
    )
  } else if (pillarId === 'switching_costs') {
    const topA = a.businessModel.segments[0]
    const topB = b.businessModel.segments[0]
    leftContent = (
      <DuelCompareBar
        label="FCF CONVERSION (FCF / NET INCOME)"
        tickerA={a.ticker}
        tickerB={b.ticker}
        valA={ga.fcfConversionPct}
        valB={gb.fcfConversionPct}
        textA={ga.fcfConversionPct != null ? `${ga.fcfConversionPct.toFixed(0)}%` : '—'}
        textB={gb.fcfConversionPct != null ? `${gb.fcfConversionPct.toFixed(0)}%` : '—'}
        colorA={colorA}
        colorB={colorB}
        progress={anim}
        scaleMaxOverride={100}
      />
    )
    rightContent = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, justifyContent: 'center', minWidth: 0 }}>
        <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13.5, letterSpacing: 1.5, color: LONG_MUTED }}>
          REVENUE MODEL &amp; CORE ENGINE
        </span>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {[
            { co: a, seg: topA, col: colorA },
            { co: b, seg: topB, col: colorB },
          ].map(({ co, seg, col }) => (
            <div
              key={co.ticker}
              style={{
                background: 'rgba(243,241,236,0.04)',
                border: `1px solid ${mitAlpha(col, 0.35)}`,
                borderRadius: 12,
                padding: '10px 14px',
                minWidth: 0,
              }}
            >
              <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, color: col }}>
                {co.ticker} · {co.businessModel.revenueModelTag.toUpperCase()}
              </div>
              <div
                style={{
                  fontFamily: LONG_SANS,
                  fontWeight: 600,
                  fontSize: 15.5,
                  color: LONG_TEXT,
                  marginTop: 4,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {seg ? `${seg.sharePct.toFixed(1)}% ${fmtShortSegName(seg.name)}` : co.industry}
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  } else {
    const topA = a.businessModel.segments[0]
    const topB = b.businessModel.segments[0]
    leftContent = (
      <DuelCompareBar
        label="PRIMARY ENGINE SHARE"
        tickerA={a.ticker}
        tickerB={b.ticker}
        valA={topA?.sharePct}
        valB={topB?.sharePct}
        textA={topA ? `${topA.sharePct.toFixed(1)}%` : '—'}
        textB={topB ? `${topB.sharePct.toFixed(1)}%` : '—'}
        colorA={colorA}
        colorB={colorB}
        progress={anim}
        scaleMaxOverride={100}
      />
    )
    rightContent = (
      <DuelCompareBar
        label="FREE CASH FLOW MARGIN"
        tickerA={a.ticker}
        tickerB={b.ticker}
        valA={ga.fcfMarginPct}
        valB={gb.fcfMarginPct}
        textA={ga.fcfMarginPct != null ? `${ga.fcfMarginPct.toFixed(1)}%` : '—'}
        textB={gb.fcfMarginPct != null ? `${gb.fcfMarginPct.toFixed(1)}%` : '—'}
        colorA={colorA}
        colorB={colorB}
        progress={anim}
        scaleMaxOverride={60}
      />
    )
  }

  return (
    <div
      style={{
        background: 'rgba(18,18,22,0.92)',
        border: `1.5px solid ${DUEL_BORDER}`,
        borderRadius: 18,
        padding: '20px 28px',
        display: 'grid',
        gridTemplateColumns: '1fr 1px 1fr',
        alignItems: 'center',
        gap: 28,
        flexShrink: 0,
      }}
    >
      {leftContent}
      <div style={{ width: 1, height: '100%', minHeight: 74, background: DUEL_BORDER }} />
      {rightContent}
    </div>
  )
}

function MoatRadarChart({
  a,
  b,
  colorA,
  colorB,
  progress,
}: {
  a: DuelCompanyData
  b: DuelCompanyData
  colorA: string
  colorB: string
  progress: number
}) {
  const cx = 280
  const cy = 232
  const radius = 135
  const clamped = Math.max(0.02, Math.min(1, progress))

  const axes: { id: Ch03PillarId; angleDeg: number; labelLines: string[] }[] = [
    { id: 'pricing_power', angleDeg: -90, labelLines: ['PRICING POWER'] },
    { id: 'barriers_to_replication', angleDeg: 0, labelLines: ['BARRIERS', 'TO REPLICATION'] },
    { id: 'switching_costs', angleDeg: 90, labelLines: ['SWITCHING COSTS'] },
    { id: 'market_control', angleDeg: 180, labelLines: ['MARKET', 'CONTROL'] },
  ]

  const pointAt = (angleDeg: number, r: number) => {
    const rad = (angleDeg * Math.PI) / 180
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
  }

  const getScore = (co: DuelCompanyData, id: Ch03PillarId) => {
    const found = co.moat.pillars.find((p) => p.id === id)
    return Math.max(0, Math.min(10, found?.score ?? 5))
  }

  const ptsA = axes.map((ax) => pointAt(ax.angleDeg, (getScore(a, ax.id) / 10) * radius * clamped))
  const ptsB = axes.map((ax) => pointAt(ax.angleDeg, (getScore(b, ax.id) / 10) * radius * clamped))
  const polyA = ptsA.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const polyB = ptsB.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')

  return (
    <svg width={560} height={460} viewBox="0 0 560 460" style={{ width: '100%', height: 'auto', maxHeight: 480, display: 'block' }}>
      {/* Konzentrische Rauten-Raster (2, 4, 6, 8, 10) */}
      {[2, 4, 6, 8, 10].map((lvl) => {
        const rr = (lvl / 10) * radius
        const ring = axes
          .map((ax) => {
            const p = pointAt(ax.angleDeg, rr)
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`
          })
          .join(' ')
        return (
          <polygon
            key={lvl}
            points={ring}
            fill="none"
            stroke={lvl === 10 ? 'rgba(243,241,236,0.18)' : 'rgba(243,241,236,0.09)'}
            strokeWidth={lvl === 10 ? 1.4 : 1}
          />
        )
      })}

      {/* Kreuzachsen */}
      <line x1={cx - radius} y1={cy} x2={cx + radius} y2={cy} stroke="rgba(243,241,236,0.12)" strokeWidth={1.1} />
      <line x1={cx} y1={cy - radius} x2={cx} y2={cy + radius} stroke="rgba(243,241,236,0.12)" strokeWidth={1.1} />

      {/* Subtile Skalen-Ticks */}
      <text x={cx + 6} y={cy - radius * 0.5 - 4} fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={11} opacity={0.65}>
        5
      </text>
      <text x={cx + 6} y={cy - radius + 12} fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={11} opacity={0.65}>
        10
      </text>

      {/* Polygon A & Polygon B */}
      <polygon
        points={polyA}
        fill={mitAlpha(colorA, 0.2)}
        stroke={colorA}
        strokeWidth={3.5}
        strokeLinejoin="round"
      />
      <polygon
        points={polyB}
        fill={mitAlpha(colorB, 0.2)}
        stroke={colorB}
        strokeWidth={3.5}
        strokeLinejoin="round"
      />

      {/* Leuchtende Eckpunkte */}
      {ptsA.map((p, i) => (
        <g key={`pa-${i}`}>
          <circle cx={p.x} cy={p.y} r={9} fill={mitAlpha(colorA, 0.25)} />
          <circle cx={p.x} cy={p.y} r={4.5} fill={colorA} stroke="#0A0A0C" strokeWidth={1.6} />
        </g>
      ))}
      {ptsB.map((p, i) => (
        <g key={`pb-${i}`}>
          <circle cx={p.x} cy={p.y} r={9} fill={mitAlpha(colorB, 0.25)} />
          <circle cx={p.x} cy={p.y} r={4.5} fill={colorB} stroke="#0A0A0C" strokeWidth={1.6} />
        </g>
      ))}

      {/* Überlappungsfreie Achsen-Labels + farbiges Score-Paar */}
      {axes.map((ax) => {
        const sA = getScore(a, ax.id)
        const sB = getScore(b, ax.id)
        if (ax.id === 'pricing_power') {
          return (
            <g key={ax.id}>
              <text x={cx} y={cy - radius - 42} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_MONO} fontWeight={800} fontSize={14} letterSpacing={1.4}>
                {ax.labelLines[0]}
              </text>
              <text x={cx} y={cy - radius - 20} textAnchor="middle" fontFamily={LONG_MONO} fontWeight={900} fontSize={16}>
                <tspan fill={colorA}>{sA}</tspan>
                <tspan fill={LONG_MUTED} fontSize={13} fontWeight={600}> vs </tspan>
                <tspan fill={colorB}>{sB}</tspan>
              </text>
            </g>
          )
        }
        if (ax.id === 'switching_costs') {
          return (
            <g key={ax.id}>
              <text x={cx} y={cy + radius + 30} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_MONO} fontWeight={800} fontSize={14} letterSpacing={1.4}>
                {ax.labelLines[0]}
              </text>
              <text x={cx} y={cy + radius + 53} textAnchor="middle" fontFamily={LONG_MONO} fontWeight={900} fontSize={16}>
                <tspan fill={colorA}>{sA}</tspan>
                <tspan fill={LONG_MUTED} fontSize={13} fontWeight={600}> vs </tspan>
                <tspan fill={colorB}>{sB}</tspan>
              </text>
            </g>
          )
        }
        if (ax.id === 'barriers_to_replication') {
          const lx = cx + radius + 22
          return (
            <g key={ax.id}>
              <text x={lx} y={cy - 14} textAnchor="start" fill={LONG_TEXT} fontFamily={LONG_MONO} fontWeight={800} fontSize={13.5} letterSpacing={1.2}>
                {ax.labelLines[0]}
              </text>
              <text x={lx} y={cy + 4} textAnchor="start" fill={LONG_TEXT} fontFamily={LONG_MONO} fontWeight={800} fontSize={13.5} letterSpacing={1.2}>
                {ax.labelLines[1]}
              </text>
              <text x={lx} y={cy + 29} textAnchor="start" fontFamily={LONG_MONO} fontWeight={900} fontSize={16}>
                <tspan fill={colorA}>{sA}</tspan>
                <tspan fill={LONG_MUTED} fontSize={13} fontWeight={600}> vs </tspan>
                <tspan fill={colorB}>{sB}</tspan>
              </text>
            </g>
          )
        }
        const lx = cx - radius - 22
        return (
          <g key={ax.id}>
            <text x={lx} y={cy - 14} textAnchor="end" fill={LONG_TEXT} fontFamily={LONG_MONO} fontWeight={800} fontSize={13.5} letterSpacing={1.2}>
              {ax.labelLines[0]}
            </text>
            <text x={lx} y={cy + 4} textAnchor="end" fill={LONG_TEXT} fontFamily={LONG_MONO} fontWeight={800} fontSize={13.5} letterSpacing={1.2}>
              {ax.labelLines[1]}
            </text>
            <text x={lx} y={cy + 29} textAnchor="end" fontFamily={LONG_MONO} fontWeight={900} fontSize={16}>
              <tspan fill={colorA}>{sA}</tspan>
              <tspan fill={LONG_MUTED} fontSize={13} fontWeight={600}> vs </tspan>
              <tspan fill={colorB}>{sB}</tspan>
            </text>
          </g>
        )
      })}
    </svg>
  )
}

export function Ch03DuelMoatEdge({
  plan,
  beats,
  durationInFrames,
  bannerRange,
}: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
  bannerRange?: { localFrom: number; localTo: number } | null
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const { colorA, colorB } = duelColorsOf(plan)
  const cmp = plan.comparison
  const a = cmp.companyA
  const b = cmp.companyB
  const excludeGrossMargin = Boolean(cmp.directives?.excludeGrossMargin)
  const { beat } = activeDuelBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const sync = useMemo(
    () => computeCh03SyncPlan({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const r1 = sync.pillarRevealFrames.pricing_power
  const orderedRounds = sync.rounds
  const activeCompany = sync.activeCompanyAt(frame, focus)
  const roundLabel = sync.activeRoundLabelAt(frame)

  const finalRevealed = sync.isFinalRevealedAt(frame)
  const finalSpring = spring({
    frame: Math.max(0, frame - sync.finalRevealFrame),
    fps,
    config: { damping: 15, mass: 0.85 },
  })
  const glowBurst = finalRevealed
    ? interpolate(frame - sync.finalRevealFrame, [0, 10, 34], [0, 1, 0.38], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0

  const showEvidence = frame >= sync.evidenceRevealFrame
  const evidenceSpring = spring({
    frame: Math.max(0, frame - sync.evidenceRevealFrame),
    fps,
    config: { damping: 17, mass: 0.85 },
  })

  // Sanfte Freistellung unten rechts, sobald das Like-&-Subscribe-Banner am Kapitelende einfliegt
  const bannerFadeIn = bannerRange
    ? interpolate(frame, [bannerRange.localFrom - 8, bannerRange.localFrom + 4], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0
  const bannerFadeOut = bannerRange
    ? interpolate(frame, [bannerRange.localTo - 4, bannerRange.localTo + 8], [1, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0
  const bannerClear = bannerFadeIn * bannerFadeOut

  // Strikter, flackerfreier 3-Akt-Zustand
  const showIntroStage = frame < r1 + 4
  const showArenaStage = frame >= Math.max(0, r1 - 10) && frame < sync.finalRevealFrame + 12
  const showFinaleStage = frame >= Math.max(0, sync.finalRevealFrame - 10)

  const introOpacity = interpolate(frame, [Math.max(0, r1 - 12), r1 + 4], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const arenaIn = interpolate(frame, [Math.max(0, r1 - 10), r1 + 4], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const arenaOut = interpolate(frame, [Math.max(0, sync.finalRevealFrame - 10), sync.finalRevealFrame + 6], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const arenaOpacity = arenaIn * arenaOut
  const finaleOpacity = interpolate(frame, [Math.max(0, sync.finalRevealFrame - 10), sync.finalRevealFrame + 6], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })

  // Monotone aktive Runde in Akt 2 exakt in gesprochener Reihenfolge (`sync.rounds`)
  const activeRoundIdx: 0 | 1 | 2 | 3 = orderedRounds.reduce<0 | 1 | 2 | 3>(
    (acc, r, i) => (frame >= r.startFrame ? (i as 0 | 1 | 2 | 3) : acc),
    0,
  )
  const activeRoundEntry = orderedRounds[activeRoundIdx]!
  const activeRoundMeta = INTRO_PILLARS.find((p) => p.id === activeRoundEntry.id) ?? INTRO_PILLARS[0]!
  const activeRoundStart = activeRoundEntry.startFrame
  const roundEnterSpring = spring({
    frame: Math.max(0, frame - activeRoundStart),
    fps,
    config: { damping: 16, mass: 0.85 },
  })
  const metricBarSpring = spring({
    frame: Math.max(0, frame - (activeRoundStart + 4)),
    fps,
    config: { damping: 18, mass: 0.9 },
  })

  // Live Running Score & Tug-of-War Balken
  const running = computeCh03RunningScore(plan, sync, frame)
  const latestRoundStart = activeRoundStart
  const prevRunning = computeCh03RunningScore(plan, sync, Math.max(0, latestRoundStart - 1))
  const tugSpring = spring({
    frame: Math.max(0, frame - latestRoundStart),
    fps,
    config: { damping: 17, mass: 0.85 },
  })
  const animatedBarPctA =
    prevRunning.barPctA + (running.barPctA - prevRunning.barPctA) * tugSpring

  const bulletsMapA = useMemo(
    () =>
      Object.fromEntries(
        a.moat.pillars.map((pil) => [
          pil.id,
          buildCompactMoatPillarBullets({
            company: a,
            pillar: pil,
            evidenceQuote: a.moat.evidenceQuote,
            excludeGrossMargin,
          }),
        ]),
      ),
    [a, excludeGrossMargin],
  )
  const bulletsMapB = useMemo(
    () =>
      Object.fromEntries(
        b.moat.pillars.map((pil) => [
          pil.id,
          buildCompactMoatPillarBullets({
            company: b,
            pillar: pil,
            evidenceQuote: b.moat.evidenceQuote,
            excludeGrossMargin,
          }),
        ]),
      ),
    [b, excludeGrossMargin],
  )

  const aWins = a.moat.averageScore > b.moat.averageScore + 0.04
  const bWins = b.moat.averageScore > a.moat.averageScore + 0.04

  const shortName = (co: DuelCompanyData) => {
    const clean = bereinigeFirmenname(co.companyName).trim()
    return (clean.length > 0 && clean.length <= 10 ? clean : co.ticker).toUpperCase()
  }

  const activeRoundColor = finalRevealed
    ? aWins
      ? colorA
      : bWins
        ? colorB
        : LONG_GRUEN
    : LONG_TEXT

  const isSameIndustry =
    a.industry.trim().toLowerCase() === b.industry.trim().toLowerCase() && Boolean(a.industry.trim())
  const introStageEyebrow = isSameIndustry
    ? 'DUOPOLY MOAT SHOWDOWN · 4-PILLAR TEST'
    : 'HEAD-TO-HEAD MOAT SHOWDOWN · 4-PILLAR TEST'
  const introActiveChipIdx = Math.min(3, Math.floor((frame / Math.max(1, r1)) * 4))
  const introPulse = 0.5 + 0.5 * Math.sin(frame * 0.14)

  const breathScale = cinemaBreathScale(frame, durationInFrames, 0.01)
  const ch03ProgressPct = Math.max(0, Math.min(100, (frame / Math.max(1, durationInFrames)) * 100))

  // Aktive Säulen-Daten für Akt 2
  const pilA = a.moat.pillars.find((p) => p.id === activeRoundMeta.id) ?? a.moat.pillars[activeRoundIdx]!
  const pilB = b.moat.pillars.find((p) => p.id === activeRoundMeta.id) ?? b.moat.pillars[activeRoundIdx]!
  const scoreDiff = pilA.score - pilB.score
  const roundBadgeText =
    scoreDiff === 0
      ? '= DEADLOCKED TIE'
      : `▲ ${scoreDiff > 0 ? shortName(a) : shortName(b)} +${Math.abs(scoreDiff)} EDGE`
  const roundBadgeColor = scoreDiff === 0 ? LONG_MUTED : scoreDiff > 0 ? colorA : colorB

  return (
    <AbsoluteFill>
      <DuelCinemaBackdrop colorA={colorA} colorB={colorB} focusSide={finalRevealed ? 'both' : activeCompany} />
      <AbsoluteFill
        style={{
          padding: '54px 88px 46px',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          zIndex: 1,
          transform: `scale(${breathScale.toFixed(4)})`,
          transformOrigin: 'center center',
        }}
      >
        <div style={{ position: 'absolute', left: 88, right: 88, top: 44, height: 2, background: 'rgba(243,241,236,0.08)', borderRadius: 2 }}>
          <div style={{ height: '100%', width: `${ch03ProgressPct}%`, background: `linear-gradient(90deg, ${colorA}, ${colorB})`, borderRadius: 2 }} />
        </div>

        {/* Kapitel-Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            gap: 32,
            flexShrink: 0,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2.4, color: LONG_MUTED }}>
              ECONOMIC MOAT &amp; COMPETITIVE EDGE · 4-PILLAR SHOWDOWN
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 2, lineHeight: 1.06 }}>
              {finalRevealed ? 'Final Moat Fingerprint & Verdict' : 'Where Their Moats Collide & Diverge'}
            </div>
          </div>

          <div
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 13.5,
              letterSpacing: 1.6,
              color: activeRoundColor,
              background: finalRevealed ? mitAlpha(activeRoundColor, 0.14) : 'rgba(18,18,22,0.92)',
              border: `1.5px solid ${finalRevealed ? mitAlpha(activeRoundColor, 0.65) : DUEL_BORDER}`,
              padding: '7px 16px',
              borderRadius: 999,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            {roundLabel}
          </div>
        </div>

        {/* Hauptbühne: 3 sauber getrennte Akte mit Crossfade */}
        <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
          {/* =============================================================== */}
          {/* AKT 1 (0 -> r1): Zentrierte VS-Intro-Arena                      */}
          {/* =============================================================== */}
          {showIntroStage && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                opacity: introOpacity,
                transform: `scale(${0.985 + 0.015 * introOpacity})`,
                background: 'rgba(18,18,22,0.9)',
                border: `1px solid ${DUEL_BORDER}`,
                borderRadius: 24,
                padding: '34px 48px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                overflow: 'hidden',
              }}
            >
              <div style={{ textAlign: 'center' }}>
                <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13.5, letterSpacing: 2.4, color: LONG_MUTED }}>
                  {introStageEyebrow}
                </span>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr auto 1fr',
                  alignItems: 'center',
                  gap: 36,
                }}
              >
                {[
                  { co: a, color: colorA, suffix: 'intro-a' },
                  null,
                  { co: b, color: colorB, suffix: 'intro-b' },
                ].map((item, slotIdx) => {
                  if (!item) {
                    return (
                      <div key="vs-center" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                        <div
                          style={{
                            width: 92,
                            height: 92,
                            borderRadius: '50%',
                            background: DUEL_CARD_ELEVATED,
                            border: `2px solid ${mitAlpha(LONG_TEXT, 0.28 + 0.16 * introPulse)}`,
                            boxShadow: `0 0 ${20 + 16 * introPulse}px rgba(243,241,236,0.1)`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontFamily: LONG_DISPLAY,
                            fontWeight: 900,
                            fontSize: 30,
                            color: LONG_TEXT,
                            letterSpacing: 1.5,
                          }}
                        >
                          VS
                        </div>
                        <span style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.5, color: LONG_MUTED, whiteSpace: 'nowrap' }}>
                          WINNER REVEALED AT END
                        </span>
                      </div>
                    )
                  }

                  const enterSpring = spring({
                    frame: Math.max(0, frame - slotIdx * 4),
                    fps,
                    config: { damping: 16, mass: 0.85 },
                  })
                  return (
                    <div
                      key={item.co.ticker}
                      style={{
                        background: DUEL_CARD_ELEVATED,
                        border: `1.5px solid ${mitAlpha(item.color, 0.58)}`,
                        boxShadow: `0 0 32px ${mitAlpha(item.color, 0.14)}`,
                        borderRadius: 22,
                        padding: '30px 36px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 16,
                        opacity: enterSpring,
                        transform: `translateY(${(1 - enterSpring) * 14}px)`,
                      }}
                    >
                      <DuelBrandLogo
                        ticker={item.co.ticker}
                        companyName={item.co.companyName}
                        logoUrl={item.co.logoUrl}
                        color={item.color}
                        size={80}
                        idSuffix={item.suffix}
                      />
                      <div style={{ textAlign: 'center' }}>
                        <div style={{ fontFamily: LONG_SERIF, fontSize: 36, color: LONG_TEXT, lineHeight: 1.1 }}>
                          {bereinigeFirmenname(item.co.companyName)}
                        </div>
                        <div
                          style={{
                            fontFamily: LONG_MONO,
                            fontWeight: 800,
                            fontSize: 14.5,
                            color: item.color,
                            letterSpacing: 1.8,
                            marginTop: 6,
                          }}
                        >
                          {item.co.ticker} · {item.co.businessModel.revenueModelTag.toUpperCase()}
                        </div>
                      </div>
                      <div
                        style={{
                          fontFamily: LONG_MONO,
                          fontWeight: 800,
                          fontSize: 13.5,
                          letterSpacing: 1.3,
                          color: LONG_MUTED,
                          background: 'rgba(243,241,236,0.05)',
                          border: `1px solid ${DUEL_BORDER}`,
                          padding: '6px 18px',
                          borderRadius: 999,
                        }}
                      >
                        SCORE · ? / 10
                      </div>
                    </div>
                  )
                })}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
                {INTRO_PILLARS.map((chip, idx) => {
                  const chipSpring = spring({
                    frame: Math.max(0, frame - 8 - idx * 8),
                    fps,
                    config: { damping: 16, mass: 0.8 },
                  })
                  const isActiveChip = introActiveChipIdx === idx
                  const chipAccent = idx % 2 === 0 ? colorA : colorB
                  return (
                    <div
                      key={chip.num}
                      style={{
                        background: isActiveChip ? mitAlpha(chipAccent, 0.11) : DUEL_CARD_ELEVATED,
                        border: `1.5px solid ${isActiveChip ? mitAlpha(chipAccent, 0.7) : DUEL_BORDER}`,
                        borderRadius: 16,
                        padding: '16px 20px',
                        opacity: chipSpring,
                        transform: `translateY(${(1 - chipSpring) * 10}px)`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, color: chipAccent, letterSpacing: 1.5 }}>
                          ROUND {chip.num}
                        </span>
                        <PillarIcon id={chip.id} color={chipAccent} size={20} />
                      </div>
                      <div style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 20, color: LONG_TEXT, lineHeight: 1.15 }}>
                        {chip.label}
                      </div>
                      <div style={{ fontFamily: LONG_SANS, fontSize: 15.5, color: LONG_MUTED }}>
                        {chip.sub}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* AKT 2 (r1 -> finalRevealFrame): 1-Pillar-At-A-Time Duel Arena   */}
          {/* =============================================================== */}
          {showArenaStage && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
                opacity: arenaOpacity,
              }}
            >
              {/* Schlanke Scoreboard-Ribbon mit Live Tug-of-War + 4 Runden-Chips */}
              <div
                style={{
                  background: 'rgba(18,18,22,0.92)',
                  border: `1.5px solid ${
                    running.leader === 'a'
                      ? mitAlpha(colorA, 0.5)
                      : running.leader === 'b'
                        ? mitAlpha(colorB, 0.5)
                        : DUEL_BORDER
                  }`,
                  borderRadius: 18,
                  padding: '12px 24px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 24,
                  flexShrink: 0,
                }}
              >
                {/* Score A */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 180 }}>
                  <DuelBrandLogo ticker={a.ticker} companyName={a.companyName} logoUrl={a.logoUrl} color={colorA} size={28} idSuffix="run-a" />
                  <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, color: colorA }}>{a.ticker}</span>
                  <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 30, color: LONG_TEXT, fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>
                    {running.scoreA}
                  </span>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED }}>/40</span>
                </div>

                {/* Mitte: Tug-of-War-Balken + 4 kompakte Runden-Chips */}
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div
                    style={{
                      position: 'relative',
                      height: 11,
                      borderRadius: 999,
                      background: 'rgba(243,241,236,0.08)',
                      overflow: 'hidden',
                      display: 'flex',
                    }}
                  >
                    <div style={{ width: `${animatedBarPctA}%`, height: '100%', background: colorA }} />
                    <div style={{ flex: 1, height: '100%', background: colorB }} />
                    <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 2, background: '#0A0A0C', transform: 'translateX(-1px)' }} />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
                    {orderedRounds.map((roundEntry, idx) => {
                      const chip = INTRO_PILLARS.find((p) => p.id === roundEntry.id) ?? INTRO_PILLARS[idx]!
                      const roundNum = String(idx + 1).padStart(2, '0')
                      const pA = a.moat.pillars.find((p) => p.id === chip.id)
                      const pB = b.moat.pillars.find((p) => p.id === chip.id)
                      const isDone = idx < activeRoundIdx
                      const isCurrent = idx === activeRoundIdx
                      const chipColor =
                        isDone && pA && pB
                          ? pA.score > pB.score
                            ? colorA
                            : pB.score > pA.score
                              ? colorB
                              : LONG_MUTED
                          : isCurrent
                            ? LONG_GRUEN
                            : LONG_MUTED
                      return (
                        <div
                          key={chip.id}
                          style={{
                            fontFamily: LONG_MONO,
                            fontWeight: 800,
                            fontSize: 12.5,
                            letterSpacing: 1,
                            color: isCurrent ? LONG_TEXT : isDone ? chipColor : LONG_MUTED,
                            background: isCurrent
                              ? 'rgba(243,241,236,0.1)'
                              : isDone
                                ? mitAlpha(chipColor, 0.1)
                                : 'rgba(243,241,236,0.03)',
                            border: `1px solid ${isCurrent ? 'rgba(243,241,236,0.42)' : isDone ? mitAlpha(chipColor, 0.45) : DUEL_BORDER}`,
                            borderRadius: 999,
                            padding: '4px 10px',
                            textAlign: 'center',
                            whiteSpace: 'nowrap',
                            opacity: isDone || isCurrent ? 1 : 0.48,
                          }}
                        >
                          {isDone && pA && pB
                            ? `✓ ${roundNum} ${chip.short} · ${pA.score}–${pB.score}`
                            : isCurrent
                              ? `● ${roundNum} ${chip.short}`
                              : `${roundNum} ${chip.short} · ?`}
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Score B */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 11, minWidth: 180 }}>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED }}>/40</span>
                  <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 30, color: LONG_TEXT, fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>
                    {running.scoreB}
                  </span>
                  <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, color: colorB }}>{b.ticker}</span>
                  <DuelBrandLogo ticker={b.ticker} companyName={b.companyName} logoUrl={b.logoUrl} color={colorB} size={28} idSuffix="run-b" />
                </div>
              </div>

              {/* Active Pillar Kopfleiste + Edge-Badge */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0 6px',
                  flexShrink: 0,
                  opacity: roundEnterSpring,
                  transform: `translateY(${((1 - roundEnterSpring) * 10).toFixed(1)}px)`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      background: 'rgba(243,241,236,0.06)',
                      border: `1px solid ${DUEL_BORDER}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <PillarIcon id={activeRoundMeta.id} color={LONG_TEXT} size={24} />
                  </div>
                  <div>
                    <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13.5, letterSpacing: 2, color: LONG_MUTED }}>
                      ROUND {String(activeRoundIdx + 1).padStart(2, '0')} / 04
                    </div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 34, color: LONG_TEXT, lineHeight: 1.05 }}>
                      {activeRoundMeta.label}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    fontFamily: LONG_MONO,
                    fontWeight: 900,
                    fontSize: 14.5,
                    letterSpacing: 1.4,
                    color: roundBadgeColor,
                    background: mitAlpha(roundBadgeColor, 0.14),
                    border: `1.5px solid ${mitAlpha(roundBadgeColor, 0.55)}`,
                    borderRadius: 999,
                    padding: '8px 20px',
                    transform: `scale(${0.92 + 0.08 * roundEnterSpring})`,
                  }}
                >
                  {roundBadgeText}
                </div>
              </div>

              {/* 2 großzügige 50/50 Fighter-Cards (Fokus exakt auf der aktiven Säule) */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 26,
                  flex: 1,
                  minHeight: 0,
                  opacity: roundEnterSpring,
                  transform: `translateY(${((1 - roundEnterSpring) * 14).toFixed(1)}px)`,
                }}
              >
                {[
                  {
                    side: 'a' as const,
                    co: a,
                    pil: pilA,
                    rivalPil: pilB,
                    color: colorA,
                    bullets: bulletsMapA[activeRoundMeta.id] ?? [],
                    idSuffix: `arena-a-${activeRoundIdx}`,
                  },
                  {
                    side: 'b' as const,
                    co: b,
                    pil: pilB,
                    rivalPil: pilA,
                    color: colorB,
                    bullets: bulletsMapB[activeRoundMeta.id] ?? [],
                    idSuffix: `arena-b-${activeRoundIdx}`,
                  },
                ].map(({ side, co, pil, rivalPil, color, bullets, idSuffix }) => {
                  const isFocused = activeCompany === side
                  const isSoftDimmed = activeCompany !== 'both' && activeCompany !== side
                  const isRoundWinner = pil.score > rivalPil.score
                  const shownBullets = bullets.slice(0, 2)

                  return (
                    <div
                      key={`${co.ticker}-${activeRoundMeta.id}`}
                      style={{
                        background: 'rgba(18,18,22,0.92)',
                        border: `1.5px solid ${
                          isFocused ? color : isRoundWinner ? mitAlpha(color, 0.72) : mitAlpha(color, 0.36)
                        }`,
                        boxShadow: isFocused ? `0 0 34px ${mitAlpha(color, 0.2)}` : 'none',
                        borderRadius: 24,
                        padding: '28px 34px',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 20,
                        opacity: isSoftDimmed ? 0.76 : 1,
                        minHeight: 0,
                      }}
                    >
                      {/* Fighter Header + Radial ScoreRing */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
                          <DuelBrandLogo
                            ticker={co.ticker}
                            companyName={co.companyName}
                            logoUrl={co.logoUrl}
                            color={color}
                            size={44}
                            idSuffix={idSuffix}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 30, color }}>
                                {co.ticker}
                              </span>
                              {isRoundWinner && (
                                <span
                                  style={{
                                    fontFamily: LONG_MONO,
                                    fontWeight: 800,
                                    fontSize: 12,
                                    color: LONG_GRUEN,
                                    background: mitAlpha(LONG_GRUEN, 0.14),
                                    border: `1px solid ${mitAlpha(LONG_GRUEN, 0.5)}`,
                                    borderRadius: 999,
                                    padding: '2px 9px',
                                  }}
                                >
                                  ▲ LEAD
                                </span>
                              )}
                            </div>
                            <div
                              style={{
                                fontFamily: LONG_SANS,
                                fontSize: 18,
                                color: LONG_MUTED,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                marginTop: 2,
                              }}
                            >
                              {bereinigeFirmenname(co.companyName)}
                            </div>
                          </div>
                        </div>

                        <ScoreRing
                          score={pil.score}
                          max={10}
                          color={color}
                          progress={metricBarSpring}
                          size={86}
                        />
                      </div>

                      {/* Trennlinie */}
                      <div style={{ height: 1, background: `linear-gradient(90deg, ${mitAlpha(color, 0.4)}, rgba(243,241,236,0.06))` }} />

                      {/* Luftige Mobile-First Evidence-Bullets (max. 2) */}
                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 18 }}>
                        {shownBullets.map((bTxt) => (
                          <div key={bTxt} style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                            <span
                              style={{
                                width: 10,
                                height: 10,
                                borderRadius: 999,
                                background: color,
                                boxShadow: `0 0 10px ${mitAlpha(color, 0.65)}`,
                                marginTop: 10,
                                flexShrink: 0,
                              }}
                            />
                            <div style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 21.5, color: LONG_TEXT, lineHeight: 1.35 }}>
                              {condenseForScreen(bTxt, 95)}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* EIN dedizierter, runden-individueller Vollbreiten-Datenvergleich */}
              <div
                style={{
                  opacity: Math.max(0, 1 - bannerClear),
                  transform: `translateY(${(bannerClear * 12).toFixed(1)}px)`,
                  flexShrink: 0,
                }}
              >
                <RoundMetricStrip
                  pillarId={activeRoundMeta.id}
                  a={a}
                  b={b}
                  colorA={colorA}
                  colorB={colorB}
                  excludeGrossMargin={excludeGrossMargin}
                  anim={metricBarSpring}
                  showEvidence={showEvidence}
                  evidenceSpring={evidenceSpring}
                />
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* AKT 3 (finalRevealFrame -> Ende): Moat-Radar & Grand Verdict    */}
          {/* =============================================================== */}
          {showFinaleStage && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'grid',
                gridTemplateColumns: '0.46fr 0.54fr',
                gap: 24,
                opacity: finaleOpacity,
                minHeight: 0,
              }}
            >
              {/* Links (46%): Animiertes 4-Achsen-Moat-Radar-Chart */}
              <div
                style={{
                  background: 'rgba(18,18,22,0.92)',
                  border: `1.5px solid ${DUEL_BORDER}`,
                  borderRadius: 24,
                  padding: '24px 28px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  minHeight: 0,
                }}
              >
                <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13.5, letterSpacing: 1.8, color: LONG_MUTED }}>
                    MOAT FINGERPRINT · 4-AXIS OVERLAY
                  </span>
                </div>

                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', minHeight: 0 }}>
                  <MoatRadarChart
                    a={a}
                    b={b}
                    colorA={colorA}
                    colorB={colorB}
                    progress={finalSpring}
                  />
                </div>

                {/* Kompakte Radar-Farblegende */}
                <div style={{ display: 'flex', gap: 22, alignItems: 'center', justifyContent: 'center' }}>
                  {[
                    { co: a, color: colorA, idSuffix: 'rad-leg-a' },
                    { co: b, color: colorB, idSuffix: 'rad-leg-b' },
                  ].map(({ co, color, idSuffix }) => (
                    <div
                      key={co.ticker}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        background: mitAlpha(color, 0.1),
                        border: `1px solid ${mitAlpha(color, 0.45)}`,
                        borderRadius: 999,
                        padding: '6px 16px',
                      }}
                    >
                      <span style={{ width: 10, height: 10, borderRadius: 999, background: color }} />
                      <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} logoUrl={co.logoUrl} color={color} size={22} idSuffix={idSuffix} />
                      <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, color }}>
                        {co.ticker}
                      </span>
                      <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 14, color: LONG_TEXT }}>
                        {co.moat.averageScore.toFixed(1)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Rechts (54%): Dual Hero Verdict -> 4-Zeilen Mini-Breakdown -> Filing Evidence Strip */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minHeight: 0 }}>
                {/* 1. Dual Hero Verdict Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, flexShrink: 0 }}>
                  {[
                    { co: a, color: colorA, isWinner: aWins, isLoser: bWins, idSuffix: 'fin-a' },
                    { co: b, color: colorB, isWinner: bWins, isLoser: aWins, idSuffix: 'fin-b' },
                  ].map(({ co, color, isWinner, isLoser, idSuffix }) => (
                    <div
                      key={co.ticker}
                      style={{
                        background: 'rgba(18,18,22,0.94)',
                        border: `1.5px solid ${isWinner ? color : mitAlpha(color, 0.42)}`,
                        boxShadow: isWinner ? `0 0 ${24 + 28 * glowBurst}px ${mitAlpha(color, 0.32 + 0.28 * glowBurst)}` : 'none',
                        borderRadius: 20,
                        padding: '20px 24px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 12,
                        opacity: isLoser ? 1 - 0.14 * finalSpring : 1,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} logoUrl={co.logoUrl} color={color} size={32} idSuffix={idSuffix} />
                          <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 26, color }}>
                            {co.ticker}
                          </span>
                        </div>
                        {isWinner ? (
                          <span
                            style={{
                              fontFamily: LONG_MONO,
                              fontWeight: 900,
                              fontSize: 12,
                              letterSpacing: 1.1,
                              color: LONG_GRUEN,
                              background: mitAlpha(LONG_GRUEN, 0.16),
                              border: `1px solid ${mitAlpha(LONG_GRUEN, 0.65)}`,
                              borderRadius: 999,
                              padding: '3px 10px',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            ★ MOAT WINNER
                          </span>
                        ) : (
                          <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 12, color: LONG_MUTED }}>
                            {co.moat.verdict.toUpperCase()}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                          <span
                            style={{
                              fontFamily: LONG_DISPLAY,
                              fontWeight: 900,
                              fontSize: 48,
                              lineHeight: 1,
                              color: LONG_TEXT,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {(co.moat.averageScore * finalSpring).toFixed(1)}
                          </span>
                          <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 18, color: LONG_MUTED }}>
                            / 10
                          </span>
                        </div>
                        {isWinner && (
                          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 12.5, color, letterSpacing: 1 }}>
                            {co.moat.verdict.toUpperCase()}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* 2. 4-Zeilen Mini-Score-Breakdown (ultra-clean, null Textwand) */}
                <div
                  style={{
                    background: 'rgba(18,18,22,0.92)',
                    border: `1px solid ${DUEL_BORDER}`,
                    borderRadius: 20,
                    padding: '18px 24px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-around',
                    gap: 12,
                    flex: 1,
                    minHeight: 0,
                  }}
                >
                  {INTRO_PILLARS.map((chip) => {
                    const pA = a.moat.pillars.find((p) => p.id === chip.id)
                    const pB = b.moat.pillars.find((p) => p.id === chip.id)
                    const sA = pA?.score ?? 0
                    const sB = pB?.score ?? 0
                    return (
                      <div
                        key={chip.id}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '236px 1fr 112px',
                          alignItems: 'center',
                          gap: 18,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                          <PillarIcon id={chip.id} color={LONG_MUTED} size={18} />
                          <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 17.5, color: LONG_TEXT, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {chip.num} · {chip.label}
                          </span>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          <div style={{ height: 8, borderRadius: 4, background: 'rgba(243,241,236,0.07)', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${(sA / 10) * 100 * finalSpring}%`, background: colorA, borderRadius: 4 }} />
                          </div>
                          <div style={{ height: 8, borderRadius: 4, background: 'rgba(243,241,236,0.07)', overflow: 'hidden' }}>
                            <div style={{ height: '100%', width: `${(sB / 10) * 100 * finalSpring}%`, background: colorB, borderRadius: 4 }} />
                          </div>
                        </div>

                        <div style={{ fontFamily: LONG_MONO, fontWeight: 900, fontSize: 18, textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <span style={{ color: sA >= sB ? colorA : LONG_MUTED }}>{sA}</span>
                          <span style={{ color: LONG_MUTED, fontSize: 13, fontWeight: 600 }}> vs </span>
                          <span style={{ color: sB >= sA ? colorB : LONG_MUTED }}>{sB}</span>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* 3. Dual Filing Evidence Strip (blendet sanft aus, sobald Like-&-Subscribe einfliegt) */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 16,
                    flexShrink: 0,
                    opacity: Math.max(0, 1 - bannerClear),
                    transform: `translateY(${(bannerClear * 12).toFixed(1)}px)`,
                  }}
                >
                  {[
                    { co: a, color: colorA, idSuffix: 'ev-fin-a' },
                    { co: b, color: colorB, idSuffix: 'ev-fin-b' },
                  ].map(({ co, color, idSuffix }) => (
                    <div
                      key={co.ticker}
                      style={{
                        background: 'rgba(18,18,22,0.92)',
                        border: `1px solid ${mitAlpha(color, 0.34)}`,
                        borderLeft: `3.5px solid ${color}`,
                        borderRadius: 16,
                        padding: '14px 18px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} logoUrl={co.logoUrl} color={color} size={18} idSuffix={idSuffix} />
                        <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 12, letterSpacing: 1.2, color }}>
                          EVIDENCE · {co.moat.sourceLabel.toUpperCase()}
                        </span>
                      </div>
                      <div style={{ fontFamily: LONG_SANS, fontStyle: 'italic', fontSize: 15, color: LONG_TEXT, lineHeight: 1.34 }}>
                        “{condenseForScreen(co.moat.evidenceQuote, 118)}”
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
