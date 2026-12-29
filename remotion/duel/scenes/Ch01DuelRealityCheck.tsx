/**
 * Kapitel 1: The 10-Year Reality Check (3-Phasen-Sync ohne Überlappung)
 * - Phase 1 (0s bis Start des 10Y-Satzes): Full-Stage Split-Screen Clash mit den echten Streit-Kennzahlen (z. B. CapEx/Rev, Forward P/E)
 * - Phase 2 (ab 10Y-Satz): Synchronisiertes 10Y-$10k-Chart-Rennen (adaptiver Log-Scale ab $120k), Wort-synchronisierte Drawdown-Marker & Return Attribution
 * - Phase 3 (ab Schlussfrage): Bewertungs-Kontrast-Pill (Fwd P/E) + Open-Loop-Fragekarte bündig am unteren Rand
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { computeCh01SyncPlan, type Ch01ClashMetric } from '../../../lib/youtube/duel/duel-scene-sync'
import type { DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
import { LongCompanyLogo } from '../../longform/LongCompanyLogo'
import {
  DUEL_BORDER,
  DUEL_CARD,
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
  computeCleanDollarScale,
  createTimeXScale,
  duelColorsOf,
  extractCleanYearTicks,
  fmtPct,
  fmtUsd,
  fmtUsdAxis,
  mitAlpha,
} from '../duel-look'
import { activeDuelBeatAt, type TimedDuelBeat } from '../duel-timeline'

const X0 = 152
const X1 = 1796
const Y0 = 224
const Y1_BASE = 984

function buildClashAdvantage(
  m: Ch01ClashMetric,
  tickerA: string,
  tickerB: string,
  colorA: string,
  colorB: string,
): { label: string; winnerColor: string } | null {
  if (Math.abs(m.numA - m.numB) < 0.05) return null
  const aWins = m.higherIsBetter ? m.numA > m.numB : m.numA < m.numB
  const winnerTicker = aWins ? tickerA : tickerB
  const winnerColor = aWins ? colorA : colorB
  if (m.id === 'capex' && m.numA > 0 && m.numB > 0) {
    const ratio = Math.max(m.numA, m.numB) / Math.max(0.1, Math.min(m.numA, m.numB))
    return {
      label: ratio >= 1.4 ? `${winnerTicker} ${ratio.toFixed(1)}× LIGHTER` : `${winnerTicker} LOWER CAPEX`,
      winnerColor,
    }
  }
  if (m.id === 'forward_pe' && m.numA > 0 && m.numB > 0) {
    const ratio = Math.max(m.numA, m.numB) / Math.max(0.1, Math.min(m.numA, m.numB))
    return {
      label: ratio >= 1.2 ? `${winnerTicker} ${ratio.toFixed(1)}× CHEAPER` : `${winnerTicker} LOWER P/E`,
      winnerColor,
    }
  }
  if (m.id === 'max_dd') {
    const diff = Math.abs(m.numA - m.numB)
    return { label: `${winnerTicker} ${diff.toFixed(0)} pp SHALLOWER`, winnerColor }
  }
  if (m.id === 'net_debt') {
    return { label: `${winnerTicker} CLEANER BALANCE`, winnerColor }
  }
  const diff = Math.abs(m.numA - m.numB)
  return { label: `${winnerTicker} +${diff.toFixed(1)} pp EDGE`, winnerColor }
}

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
  const { colorA, colorB } = duelColorsOf(plan)
  const cmp = plan.comparison
  const a = cmp.companyA
  const b = cmp.companyB
  const { beat } = activeDuelBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const pts = cmp.backtestPoints
  const n = pts.length

  // Synchronisierte 3-Phasen-Planung (Clash → 10Y-Rennen → Attribution/Drawdown → Open Loop)
  const ch01Sync = useMemo(
    () => computeCh01SyncPlan({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const { clashEndFrame, raceStartFrame, raceEndFrame, attrStart, ddStart, openLoopStart, clashMetrics } = ch01Sync

  const baseGeo = useMemo(() => {
    if (n < 2) return null
    const vals = pts
      .flatMap((p) => [p.stockAUsd, p.stockBUsd, p.spyUsd])
      .filter((v): v is number => v != null && v > 0)
    const rawMin = Math.min(...vals, 10_000)
    const rawMax = Math.max(...vals, 12_000)
    const useLogScale = rawMax >= 120_000
    const dates = pts.map((p) => p.date)
    const x = createTimeXScale(dates, X0, X1)
    const yearTicks = extractCleanYearTicks(dates, x, 95)

    if (useLogScale) {
      const yMinLog = Math.max(2_500, rawMin * 0.72)
      const yMaxLog = rawMax * 1.08
      const candidateTicks = [5_000, 10_000, 20_000, 50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000]
      const logTicks = candidateTicks.filter((t) => t >= yMinLog * 0.95 && t <= yMaxLog)
      const gridTicks = logTicks.length >= 3 ? logTicks : computeCleanDollarScale(rawMin, rawMax).ticks
      return {
        useLogScale: true,
        yMin: yMinLog,
        yMax: yMaxLog,
        x,
        gridTicks,
        yearTicks,
      }
    }

    const scale = computeCleanDollarScale(rawMin, rawMax)
    return {
      useLogScale: false,
      yMin: scale.yMin,
      yMax: scale.yMax,
      x,
      gridTicks: scale.ticks,
      yearTicks,
    }
  }, [pts, n])

  // Synchronisiertes Chart-Rennen exakt über [raceStartFrame, raceEndFrame]
  const progress = interpolate(frame, [raceStartFrame, Math.max(raceStartFrame + 1, raceEndFrame)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })

  const curIdxFloat = progress * Math.max(0, n - 1)
  const curIdx = Math.min(n - 1, Math.floor(curIdxFloat))
  const nextIdx = Math.min(n - 1, curIdx + 1)
  const frac = curIdxFloat - curIdx

  const curA =
    n > 0 ? pts[curIdx]!.stockAUsd + (pts[nextIdx]!.stockAUsd - pts[curIdx]!.stockAUsd) * frac : 10_000
  const curB =
    n > 0 ? pts[curIdx]!.stockBUsd + (pts[nextIdx]!.stockBUsd - pts[curIdx]!.stockBUsd) * frac : 10_000
  const curSpy =
    n > 0 && pts[curIdx]!.spyUsd != null
      ? pts[curIdx]!.spyUsd! + ((pts[nextIdx]!.spyUsd ?? pts[curIdx]!.spyUsd!) - pts[curIdx]!.spyUsd!) * frac
      : null

  const raceFinished = frame >= raceEndFrame
  const ddBeat = beats.find(
    (x) =>
      (x.focusTarget ?? '').includes('drawdown') ||
      /drawdown|peak|trough|drop|slide|fall|wipeout|plunge|crash/i.test(x.anchorPhrase),
  )

  // Return Attribution & Open Loop starten frühestens in Phase 2 (nie über dem Phase-1-Clash)
  // Lass den 10Y-Chart erst ~3,2s in voller Höhe zeichnen, bevor Attribution hochschiebt
  const visualAttrStart =
    clashEndFrame > 0 && attrStart <= raceStartFrame + 15
      ? Math.min(Math.max(raceStartFrame + 60, ddStart - 15), raceStartFrame + Math.round(3.2 * fps))
      : attrStart
  const showAttribution = frame >= raceStartFrame && (frame >= visualAttrStart || focus.includes('attribution'))
  const showDrawdown = frame >= raceStartFrame && (frame >= ddStart || focus.includes('drawdown'))
  const inDrawdownBeat =
    frame >= raceStartFrame &&
    (focus.includes('drawdown') ||
      (frame >= ddStart &&
        (ddBeat ? frame < Math.max(ddBeat.localTo, ddStart + 120) : frame < Math.min(openLoopStart, ddStart + 150))))
  const showOpenLoop = frame >= raceStartFrame && (frame >= openLoopStart || focus.includes('open_loop'))

  const dimA = focus.includes('ticker_b') || focus.includes('spy')
  const dimB = focus.includes('ticker_a') || focus.includes('spy')
  const dimSpy = focus.includes('ticker_a') || focus.includes('ticker_b')

  const glowA = raceFinished && (focus.includes('ticker_a') || (!dimA && !inDrawdownBeat))
  const glowB = raceFinished && (focus.includes('ticker_b') || (!dimB && !inDrawdownBeat))
  const glowSpy = raceFinished && focus.includes('spy')

  const attrSpring = spring({
    frame: Math.max(0, frame - visualAttrStart),
    fps,
    config: { damping: 16, mass: 0.8 },
  })
  const ddSpring = spring({
    frame: Math.max(0, frame - ddStart),
    fps,
    config: { damping: 16, mass: 0.85 },
  })
  const openLoopSpring = spring({
    frame: Math.max(0, frame - openLoopStart),
    fps,
    config: { damping: 16, mass: 0.8 },
  })
  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.18)

  const questionText =
    plan.openLoopQuestion ||
    'Which compounder offers the stronger risk-adjusted return from today’s valuation?'

  // Dynamische Chart-Unterkante: füllt im Renn-Modus den Bildschirm weit nach unten aus und gleitet sauber für die Karten hoch
  const attrFactor = showAttribution ? attrSpring : 0
  const openFactor = showOpenLoop ? openLoopSpring : 0
  const longQuestion = questionText.length > 82
  const y1 = Y1_BASE - 72 * attrFactor - (longQuestion ? 102 : 82) * openFactor

  const geo = useMemo(() => {
    if (!baseGeo) return null
    if (baseGeo.useLogScale) {
      const logMin = Math.log(Math.max(1, baseGeo.yMin))
      const logSpan = Math.max(0.001, Math.log(Math.max(baseGeo.yMin + 1, baseGeo.yMax)) - logMin)
      const y = (v: number) =>
        y1 - ((y1 - Y0) * (Math.log(Math.max(baseGeo.yMin, v)) - logMin)) / logSpan
      return { ...baseGeo, y }
    }
    const y = (v: number) =>
      y1 - ((y1 - Y0) * (v - baseGeo.yMin)) / Math.max(1, baseGeo.yMax - baseGeo.yMin)
    return { ...baseGeo, y }
  }, [baseGeo, y1])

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

  const endXFloat = geo ? geo.x(curIdxFloat).toFixed(1) : `${X0}`
  const areaA = geo && pathA ? `${pathA} L ${endXFloat} ${y1} L ${X0} ${y1} Z` : ''
  const areaB = geo && pathB ? `${pathB} L ${endXFloat} ${y1} L ${X0} ${y1} Z` : ''

  // Koordinaten für die beiden Max-Drawdown-Marker (mit Kollisionsvermeidung)
  const ddA = a.backtest.maxDrawdown
  const ddB = b.backtest.maxDrawdown
  const ddMarkerA =
    geo && ddA && ddA.troughIndex >= 0 && ddA.troughIndex < n
      ? {
          ticker: a.ticker,
          color: colorA,
          pct: ddA.pct,
          x: geo.x(ddA.troughIndex),
          y: geo.y(pts[ddA.troughIndex]!.stockAUsd),
        }
      : null
  const ddMarkerB =
    geo && ddB && ddB.troughIndex >= 0 && ddB.troughIndex < n
      ? {
          ticker: b.ticker,
          color: colorB,
          pct: ddB.pct,
          x: geo.x(ddB.troughIndex),
          y: geo.y(pts[ddB.troughIndex]!.stockBUsd),
        }
      : null
  const ddOverlap =
    ddMarkerA &&
    ddMarkerB &&
    Math.abs(ddMarkerA.x - ddMarkerB.x) < 190 &&
    Math.abs(ddMarkerA.y - ddMarkerB.y) < 52

  const axisStartYear = pts[0]?.date?.slice(0, 4) || cmp.startDate.slice(0, 4)
  const axisEndYear = pts[n - 1]?.date?.slice(0, 4) || cmp.endDate.slice(0, 4)

  const fwdPeA = a.valuation.forwardPe.current
  const fwdPeB = b.valuation.forwardPe.current

  const showClashLayer = clashEndFrame > 0 && frame < clashEndFrame + 12
  const clashOpacity =
    clashEndFrame > 0
      ? interpolate(frame, [clashEndFrame - 6, clashEndFrame + 8], [1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 0
  const chartOpacity =
    clashEndFrame > 0
      ? interpolate(frame, [clashEndFrame - 6, clashEndFrame + 8], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 1

  const clashProgress = clashEndFrame > 0 ? Math.max(0, Math.min(1, frame / clashEndFrame)) : 0
  const activeClashRowIdx = clashProgress < 0.42 ? 0 : clashProgress < 0.74 ? 1 : 2
  const catalystLine =
    a.currentCatalyst?.headline || b.currentCatalyst?.headline || cmp.competitiveOverlapNote
  const clashHeadlineSize = questionText.length > 92 ? 24 : questionText.length > 68 ? 28 : 34

  return (
    <AbsoluteFill>
      {/* Kino-Atmosphäre (identisch zu Ch02): ultrafeines Dot-Grid + ausgewogenes Ambient-Licht */}
      <AbsoluteFill
        style={{
          backgroundImage: 'radial-gradient(rgba(243,241,236,0.05) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
          pointerEvents: 'none',
        }}
      />
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse 48% 46% at 22% 38%, ${mitAlpha(colorA, 0.09)} 0%, rgba(10,10,12,0) 70%), radial-gradient(ellipse 48% 46% at 78% 38%, ${mitAlpha(colorB, 0.09)} 0%, rgba(10,10,12,0) 70%)`,
          pointerEvents: 'none',
        }}
      />
      {/* PHASE 1: Überlappungsfreie Full-Stage Split-Screen Clash-Ansicht */}
      {showClashLayer && (
        <AbsoluteFill
          style={{
            padding: '74px 96px 46px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: clashOpacity,
          }}
        >
          {/* Zentrierter Konflikt-Header */}
          <div style={{ textAlign: 'center', maxWidth: 1520, margin: '0 auto' }}>
            <div
              style={{
                display: 'inline-block',
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 14,
                letterSpacing: 2.6,
                color: colorA,
                background: mitAlpha(colorA, 0.12),
                border: `1px solid ${mitAlpha(colorA, 0.4)}`,
                borderRadius: 999,
                padding: '6px 18px',
                marginBottom: 14,
              }}
            >
              HEAD-TO-HEAD CLASH · {a.ticker} VS {b.ticker}
            </div>
            <div
              style={{
                fontFamily: LONG_SERIF,
                fontSize: clashHeadlineSize,
                lineHeight: 1.2,
                color: LONG_TEXT,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {questionText}
            </div>
          </div>

          {/* Rivalen-Identität + 3 animierte Side-by-Side Kennzahlen-Balken */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr auto 1fr',
                alignItems: 'center',
                gap: 28,
                marginBottom: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <LongCompanyLogo
                  ticker={a.ticker}
                  companyName={a.companyName}
                  logoUrl={a.logoUrl}
                  color={colorA}
                  size={66}
                  variant="hero"
                />
                <div>
                  <div style={{ fontFamily: LONG_SERIF, fontSize: 34, color: LONG_TEXT, lineHeight: 1.05 }}>
                    {a.companyName}
                  </div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.4, color: LONG_MUTED, marginTop: 4 }}>
                    {a.businessModel.revenueModelTag.toUpperCase()} · {a.industry.toUpperCase()}
                  </div>
                </div>
              </div>

              <div
                style={{
                  fontFamily: LONG_MONO,
                  fontWeight: 900,
                  fontSize: 22,
                  letterSpacing: 3,
                  color: LONG_TEXT,
                  padding: '10px 22px',
                  borderRadius: 999,
                  background: 'rgba(243,241,236,0.06)',
                  border: `1.5px solid rgba(243,241,236,0.22)`,
                  boxShadow: `0 0 28px ${mitAlpha(colorA, 0.18 + pulse * 0.14)}`,
                }}
              >
                VS
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 16, textAlign: 'right' }}>
                <div>
                  <div style={{ fontFamily: LONG_SERIF, fontSize: 34, color: LONG_TEXT, lineHeight: 1.05 }}>
                    {b.companyName}
                  </div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.4, color: LONG_MUTED, marginTop: 4 }}>
                    {b.businessModel.revenueModelTag.toUpperCase()} · {b.industry.toUpperCase()}
                  </div>
                </div>
                <LongCompanyLogo
                  ticker={b.ticker}
                  companyName={b.companyName}
                  logoUrl={b.logoUrl}
                  color={colorB}
                  size={66}
                  variant="hero"
                />
              </div>
            </div>

            {clashMetrics.slice(0, 3).map((m, idx) => {
              const rowDelay = idx * 8
              const rowSpring = spring({
                frame: Math.max(0, frame - rowDelay),
                fps,
                config: { damping: 16, mass: 0.85 },
              })
              const absA = Math.abs(m.numA)
              const absB = Math.abs(m.numB)
              const denom = Math.max(absA, absB, 0.01)
              const pctA = Math.max(8, (absA / denom) * 100) * rowSpring
              const pctB = Math.max(8, (absB / denom) * 100) * rowSpring
              const isActive = idx === activeClashRowIdx
              const adv = buildClashAdvantage(m, a.ticker, b.ticker, colorA, colorB)
              const unit = m.textA.endsWith('x') ? 'x' : '%'
              const displayA = rowSpring >= 0.99 ? m.textA : `${(m.numA * rowSpring).toFixed(1)}${unit}`
              const displayB = rowSpring >= 0.99 ? m.textB : `${(m.numB * rowSpring).toFixed(1)}${unit}`
              const highlightColor = adv?.winnerColor ?? colorA
              return (
                <div
                  key={m.id}
                  style={{
                    background: isActive ? 'rgba(22,22,28,0.96)' : DUEL_CARD,
                    border: `1.5px solid ${isActive ? mitAlpha(highlightColor, 0.72) : DUEL_BORDER}`,
                    boxShadow: isActive ? `0 0 34px ${mitAlpha(highlightColor, 0.2)}` : 'none',
                    borderRadius: 20,
                    padding: '22px 32px',
                    display: 'grid',
                    gridTemplateColumns: '185px 1fr 270px 1fr 185px',
                    alignItems: 'center',
                    gap: 22,
                    opacity: Math.max(0.2, rowSpring),
                    transform: `translateY(${(1 - rowSpring) * 14}px) scale(${isActive ? 1.012 : 1})`,
                  }}
                >
                  <div
                    style={{
                      fontFamily: LONG_DISPLAY,
                      fontWeight: 900,
                      fontSize: 50,
                      color: colorA,
                      lineHeight: 1,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {displayA}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', height: 26, background: 'rgba(243,241,236,0.05)', borderRadius: 999, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${pctA}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: `linear-gradient(270deg, ${colorA}, ${mitAlpha(colorA, 0.55)})`,
                      }}
                    />
                  </div>
                  <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7 }}>
                    <div
                      style={{
                        fontFamily: LONG_MONO,
                        fontWeight: 800,
                        fontSize: 15,
                        letterSpacing: 1.8,
                        color: isActive ? LONG_TEXT : LONG_MUTED,
                      }}
                    >
                      {m.label}
                    </div>
                    {adv && (
                      <div
                        style={{
                          fontFamily: LONG_MONO,
                          fontWeight: 800,
                          fontSize: 13,
                          letterSpacing: 1.1,
                          color: adv.winnerColor,
                          background: mitAlpha(adv.winnerColor, 0.14),
                          border: `1px solid ${mitAlpha(adv.winnerColor, 0.48)}`,
                          borderRadius: 999,
                          padding: '4px 12px',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {adv.label}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-start', height: 26, background: 'rgba(243,241,236,0.05)', borderRadius: 999, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${pctB}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: `linear-gradient(90deg, ${colorB}, ${mitAlpha(colorB, 0.55)})`,
                      }}
                    />
                  </div>
                  <div
                    style={{
                      fontFamily: LONG_DISPLAY,
                      fontWeight: 900,
                      fontSize: 50,
                      color: colorB,
                      lineHeight: 1,
                      textAlign: 'right',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {displayB}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Untere Stakes-/Catalyst-Zeile + Fortschritt bis zum 10Y-Chart */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              style={{
                background: 'rgba(18,18,24,0.92)',
                border: `1px solid ${DUEL_BORDER}`,
                borderRadius: 14,
                padding: '13px 22px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 20,
              }}
            >
              <span
                style={{
                  fontFamily: LONG_SANS,
                  fontSize: 20,
                  color: LONG_TEXT,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  flex: 1,
                }}
              >
                {catalystLine}
              </span>
              <span
                style={{
                  fontFamily: LONG_MONO,
                  fontWeight: 800,
                  fontSize: 13,
                  letterSpacing: 1.6,
                  color: colorB,
                  flexShrink: 0,
                  whiteSpace: 'nowrap',
                }}
              >
                NEXT · 10-YEAR $10,000 REALITY CHECK
              </span>
            </div>
            <div style={{ height: 4, width: '100%', background: 'rgba(243,241,236,0.08)', borderRadius: 999, overflow: 'hidden' }}>
              <div
                style={{
                  height: '100%',
                  width: `${Math.round(clashProgress * 100)}%`,
                  background: `linear-gradient(90deg, ${colorA}, ${colorB})`,
                  borderRadius: 999,
                }}
              />
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* PHASE 2 & 3: Synchronisierter 10-Jahres-Backtest, Drawdown-Marker, Attribution & Open Loop */}
      <AbsoluteFill style={{ padding: '62px 96px 36px', opacity: chartOpacity }}>
        {(baseGeo?.useLogScale || (frame >= raceStartFrame && !raceFinished)) && (
          <div
            style={{
              position: 'absolute',
              left: X0 + 12,
              top: Y0 + 10,
              zIndex: 4,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              pointerEvents: 'none',
            }}
          >
            {baseGeo?.useLogScale && (
              <div
                style={{
                  fontFamily: LONG_MONO,
                  fontWeight: 800,
                  fontSize: 11,
                  letterSpacing: 1.5,
                  color: LONG_MUTED,
                  background: 'rgba(18,18,22,0.88)',
                  border: `1px solid ${DUEL_BORDER}`,
                  borderRadius: 6,
                  padding: '3px 9px',
                }}
              >
                LOG SCALE
              </div>
            )}
            {frame >= raceStartFrame && !raceFinished && pts[curIdx]?.date && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontFamily: LONG_MONO,
                  fontWeight: 800,
                  fontSize: 12,
                  letterSpacing: 1.4,
                  color: LONG_TEXT,
                  background: 'rgba(18,18,22,0.92)',
                  border: `1px solid ${mitAlpha(colorA, 0.5)}`,
                  borderRadius: 6,
                  padding: '3px 10px',
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: 999, background: colorA, display: 'inline-block' }} />
                {pts[curIdx]!.date.slice(0, 4)}
              </div>
            )}
          </div>
        )}
      {/* Header + Live-KPI-Karten */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 20 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.3, color: LONG_MUTED }}>
            10-YEAR REALITY CHECK · $10,000 INVESTED ({axisStartYear}–{axisEndYear})
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 54, color: LONG_TEXT, marginTop: 4 }}>
            <span style={{ color: colorA }}>{a.ticker}</span> vs. <span style={{ color: colorB }}>{b.ticker}</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 16 }}>
          {[
            { co: a, val: curA, color: colorA, dimmed: dimA, glowing: glowA },
            { co: b, val: curB, color: colorB, dimmed: dimB, glowing: glowB },
          ].map(({ co, val, color, dimmed, glowing }) => (
            <div
              key={co.ticker}
              style={{
                background: DUEL_CARD,
                border: `1.5px solid ${
                  inDrawdownBeat
                    ? mitAlpha(LONG_ROT, 0.78)
                    : dimmed
                      ? DUEL_BORDER
                      : mitAlpha(color, glowing ? 0.95 : 0.7)
                }`,
                boxShadow: glowing ? `0 0 26px ${mitAlpha(color, 0.28)}` : 'none',
                borderRadius: 18,
                padding: '15px 22px',
                minWidth: 290,
                opacity: dimmed ? 0.35 : 1,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 18, color }}>{co.ticker}</span>
                <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 16, color: LONG_GRUEN }}>
                  {fmtPct(co.backtest.cagrPct)} CAGR
                </span>
              </div>
              <div
                style={{
                  fontFamily: LONG_DISPLAY,
                  fontWeight: 900,
                  fontSize: 44,
                  color: LONG_TEXT,
                  marginTop: 4,
                  lineHeight: 1.05,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {fmtUsd(val)}
              </div>
              <div
                style={{
                  fontFamily: LONG_MONO,
                  fontSize: 15,
                  fontWeight: inDrawdownBeat ? 800 : 600,
                  color: inDrawdownBeat ? LONG_ROT : LONG_MUTED,
                  marginTop: 5,
                }}
              >
                Max DD: <span style={{ color: LONG_ROT, fontWeight: 800 }}>{fmtPct(co.backtest.maxDrawdown?.pct)}</span>
              </div>
            </div>
          ))}

          {/* SPY Benchmark Pill */}
          {cmp.spyEndUsd != null && (
            <div
              style={{
                background: DUEL_CARD,
                border: `1.5px solid ${glowSpy ? 'rgba(243,241,236,0.55)' : DUEL_BORDER}`,
                borderRadius: 18,
                padding: '15px 20px',
                minWidth: 215,
                opacity: dimSpy ? 0.42 : 1,
              }}
            >
              <div style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 16, color: DUEL_SPY }}>S&amp;P 500</div>
              <div
                style={{
                  fontFamily: LONG_DISPLAY,
                  fontWeight: 800,
                  fontSize: 38,
                  color: LONG_TEXT,
                  marginTop: 6,
                  lineHeight: 1.05,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {fmtUsd(curSpy)}
              </div>
              <div style={{ fontFamily: LONG_MONO, fontWeight: 600, fontSize: 15, color: LONG_MUTED, marginTop: 6 }}>
                {fmtPct(cmp.spyCagrPct)} CAGR
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Überlagerter 10Y-Backtest-Linienchart mit sauberen Achsen & Drawdown-Markern */}
      <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
        <defs>
          <linearGradient id="ch01-area-a" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colorA} stopOpacity={0.14} />
            <stop offset="100%" stopColor={colorA} stopOpacity={0} />
          </linearGradient>
          <linearGradient id="ch01-area-b" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colorB} stopOpacity={0.14} />
            <stop offset="100%" stopColor={colorB} stopOpacity={0} />
          </linearGradient>
        </defs>
        {/* Horizontale Y-Achsen-Gitterlinien (glatte Dollarstufen wie $10k, $30k, $50k, $70k) */}
        {geo?.gridTicks.map((val, i) => {
          const yy = geo.y(val)
          return (
            <g key={i}>
              <line x1={X0} y1={yy} x2={X1} y2={yy} stroke={LONG_LINIE} strokeWidth={1.3} />
              <text
                x={X0 - 16}
                y={yy + 6}
                textAnchor="end"
                fill={LONG_MUTED}
                fontFamily={LONG_MONO}
                fontWeight={600}
                fontSize={19}
              >
                {fmtUsdAxis(val)}
              </text>
            </g>
          )
        })}

        {/* Klare Jahres-Leiste unten (exakt äquidistante Jahresabstände) */}
        {geo && (
          <>
            <line x1={X0} y1={y1} x2={X1} y2={y1} stroke="rgba(243,241,236,0.18)" strokeWidth={1.4} />
            {geo.yearTicks.map((yt) => (
              <g key={yt.year}>
                <line x1={yt.x} y1={y1} x2={yt.x} y2={y1 + 7} stroke="rgba(243,241,236,0.22)" strokeWidth={1.3} />
                <text
                  x={yt.x}
                  y={y1 + 29}
                  textAnchor="middle"
                  fill={LONG_MUTED}
                  fontFamily={LONG_MONO}
                  fontWeight={600}
                  fontSize={19}
                >
                  {yt.year}
                </text>
              </g>
            ))}
          </>
        )}

        {/* $10,000 Basislinie */}
        {geo && (
          <line
            x1={X0}
            y1={geo.y(10_000)}
            x2={X1}
            y2={geo.y(10_000)}
            stroke="rgba(243,241,236,0.2)"
            strokeWidth={1.4}
            strokeDasharray="6 6"
          />
        )}

        {/* SPY Benchmark */}
        {pathSpy && (
          <path
            d={pathSpy}
            fill="none"
            stroke={DUEL_SPY}
            strokeWidth={glowSpy ? 4.2 : 3}
            strokeDasharray="8 7"
            opacity={dimSpy ? 0.35 : 0.9}
          />
        )}

        {/* Dezente Area-Gradients hinter den Linien */}
        {areaA && <path d={areaA} fill="url(#ch01-area-a)" opacity={dimA ? 0.15 : 1} />}
        {areaB && <path d={areaB} fill="url(#ch01-area-b)" opacity={dimB ? 0.15 : 1} />}

        {/* Ticker A & Ticker B Linien */}
        {pathA && (
          <path
            d={pathA}
            fill="none"
            stroke={colorA}
            strokeWidth={dimA ? 2.8 : 5.2}
            opacity={dimA ? 0.35 : 1}
          />
        )}
        {pathB && (
          <path
            d={pathB}
            fill="none"
            stroke={colorB}
            strokeWidth={dimB ? 2.8 : 5.2}
            opacity={dimB ? 0.35 : 1}
          />
        )}

        {/* Synchronisierte Max-Drawdown-Marker (erscheinen beim Drawdown-Beat) */}
        {showDrawdown &&
          [
            ddMarkerA ? { ...ddMarkerA, offsetY: ddOverlap ? -42 : 0 } : null,
            ddMarkerB ? { ...ddMarkerB, offsetY: ddOverlap ? 26 : 0 } : null,
          ]
            .filter((m): m is NonNullable<typeof m> => Boolean(m))
            .map((m) => {
              const boxW = 152
              const boxH = 34
              const bx = Math.min(X1 - boxW - 8, Math.max(X0 + 8, m.x - boxW / 2))
              const by = Math.max(Y0 + 6, Math.min(y1 - boxH - 8, m.y + 18 + m.offsetY))
              const op = (inDrawdownBeat ? 1 : 0.48) * ddSpring
              return (
                <g key={`dd-${m.ticker}`} opacity={op}>
                  <line
                    x1={m.x}
                    y1={Y0}
                    x2={m.x}
                    y2={y1}
                    stroke={mitAlpha(LONG_ROT, 0.55)}
                    strokeWidth={1.6}
                    strokeDasharray="5 5"
                  />
                  <circle cx={m.x} cy={m.y} r={inDrawdownBeat ? 11 + pulse * 4 : 8} fill={mitAlpha(LONG_ROT, 0.25)} />
                  <circle cx={m.x} cy={m.y} r={7} fill={LONG_ROT} stroke="#0A0A0C" strokeWidth={2.5} />
                  <g transform={`translate(${bx}, ${by})`}>
                    <rect
                      width={boxW}
                      height={boxH}
                      rx={8}
                      fill="rgba(26, 12, 12, 0.94)"
                      stroke={LONG_ROT}
                      strokeWidth={1.4}
                    />
                    <text
                      x={boxW / 2}
                      y={22}
                      textAnchor="middle"
                      fill={LONG_TEXT}
                      fontFamily={LONG_MONO}
                      fontWeight={800}
                      fontSize={15}
                    >
                      {m.ticker} {fmtPct(m.pct)}
                    </text>
                  </g>
                </g>
              )
            })}

        {/* Endpunkte inkl. Aufleuchten nach Abschluss des 20s-Aufbaus */}
        {geo && n > 1 && (
          <>
            {raceFinished && !dimA && (
              <circle
                cx={geo.x(curIdxFloat)}
                cy={geo.y(curA)}
                r={13 + pulse * 8}
                fill={mitAlpha(colorA, glowA ? 0.3 : 0.16)}
              />
            )}
            {raceFinished && !dimB && (
              <circle
                cx={geo.x(curIdxFloat)}
                cy={geo.y(curB)}
                r={13 + pulse * 8}
                fill={mitAlpha(colorB, glowB ? 0.3 : 0.16)}
              />
            )}
            <circle cx={geo.x(curIdxFloat)} cy={geo.y(curA)} r={8} fill={colorA} opacity={dimA ? 0.35 : 1} />
            <circle cx={geo.x(curIdxFloat)} cy={geo.y(curB)} r={8} fill={colorB} opacity={dimB ? 0.35 : 1} />

            {/* Live schwebende Endpunkt-Pills (Ticker + Wert, Mobile-optimiert mit vertikaler Kollisionsvermeidung) */}
            {frame >= raceStartFrame && (() => {
              const tipX = geo.x(curIdxFloat)
              const pillW = 136
              const pillH = 30
              const placeLeft = tipX + 14 + pillW > 1892
              const px = placeLeft ? Math.max(X0 + 4, tipX - 14 - pillW) : Math.min(1892 - pillW, tipX + 14)
              const rawYA = Math.max(Y0 + 4, Math.min(y1 - 38, geo.y(curA) - pillH / 2))
              const rawYB = Math.max(Y0 + 4, Math.min(y1 - 38, geo.y(curB) - pillH / 2))
              let pyA = rawYA
              let pyB = rawYB
              const minSep = 38
              if (Math.abs(pyA - pyB) < minSep) {
                if (rawYA <= rawYB) {
                  pyA = Math.max(Y0 + 4, (rawYA + rawYB) / 2 - minSep / 2)
                  pyB = Math.min(y1 - 38, pyA + minSep)
                  if (pyB - pyA < minSep) pyA = Math.max(Y0 + 4, pyB - minSep)
                } else {
                  pyB = Math.max(Y0 + 4, (rawYA + rawYB) / 2 - minSep / 2)
                  pyA = Math.min(y1 - 38, pyB + minSep)
                  if (pyA - pyB < minSep) pyB = Math.max(Y0 + 4, pyA - minSep)
                }
              }
              return (
                <>
                  <g transform={`translate(${px}, ${pyA})`} opacity={dimA ? 0.35 : 1}>
                    <rect width={pillW} height={pillH} rx={8} fill="rgba(12,12,16,0.94)" stroke={mitAlpha(colorA, 0.82)} strokeWidth={1.4} />
                    <text x={pillW / 2} y={20} textAnchor="middle" fill={colorA} fontFamily={LONG_MONO} fontWeight={800} fontSize={14.5}>
                      {a.ticker} {fmtUsdAxis(curA)}
                    </text>
                  </g>
                  <g transform={`translate(${px}, ${pyB})`} opacity={dimB ? 0.35 : 1}>
                    <rect width={pillW} height={pillH} rx={8} fill="rgba(12,12,16,0.94)" stroke={mitAlpha(colorB, 0.82)} strokeWidth={1.4} />
                    <text x={pillW / 2} y={20} textAnchor="middle" fill={colorB} fontFamily={LONG_MONO} fontWeight={800} fontSize={14.5}>
                      {b.ticker} {fmtUsdAxis(curB)}
                    </text>
                  </g>
                </>
              )
            })()}
          </>
        )}
      </svg>

      {/* Unterer Kartenblock bündig zum unteren Bildschirmrand (bottom: 36px, keine schwarze Leerfläche) */}
      {(showAttribution || showOpenLoop) && (
        <div
          style={{
            position: 'absolute',
            left: 96,
            right: 96,
            bottom: 36,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          {showAttribution && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 18,
                opacity: attrSpring,
                transform: `translateY(${(1 - attrSpring) * 14}px)`,
              }}
            >
              {[
                { co: a, color: colorA },
                { co: b, color: colorB },
              ].map(({ co, color }) => (
                <div
                  key={co.ticker}
                  style={{
                    background: 'rgba(18,18,22,0.95)',
                    border: `1.5px solid ${mitAlpha(color, 0.5)}`,
                    borderRadius: 15,
                    padding: '12px 20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, color, letterSpacing: 0.8 }}>
                      {co.ticker} RETURN ATTRIBUTION ({fmtPct(co.backtest.cagrPct)} TOTAL CAGR)
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontFamily: LONG_SANS, fontSize: 18, color: LONG_TEXT }}>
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

          {showOpenLoop && (
            <div
              style={{
                background: DUEL_CARD,
                border: `1.5px solid ${mitAlpha(colorA, 0.55)}`,
                borderLeft: `5px solid ${colorA}`,
                borderRadius: 15,
                padding: '13px 26px 13px 30px',
                display: 'flex',
                alignItems: 'center',
                gap: 24,
                opacity: openLoopSpring,
                transform: `translateY(${(1 - openLoopSpring) * 14}px)`,
              }}
            >
              <span
                style={{
                  fontFamily: LONG_MONO,
                  fontWeight: 800,
                  fontSize: 15,
                  letterSpacing: 2.2,
                  color: colorA,
                  flexShrink: 0,
                  whiteSpace: 'nowrap',
                  paddingRight: 20,
                  borderRight: `1px solid ${DUEL_BORDER}`,
                }}
              >
                QUESTION
              </span>
              <span
                style={{
                  fontFamily: LONG_SERIF,
                  fontSize: questionText.length > 95 ? 25 : 27,
                  lineHeight: 1.22,
                  color: LONG_TEXT,
                  flex: 1,
                }}
              >
                {questionText}
              </span>
              {fwdPeA != null && fwdPeB != null && (
                <div
                  style={{
                    flexShrink: 0,
                    background: 'rgba(243,241,236,0.05)',
                    border: `1px solid ${mitAlpha(colorB, 0.45)}`,
                    borderRadius: 11,
                    padding: '8px 14px',
                    textAlign: 'right',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.2, color: LONG_MUTED, fontWeight: 700 }}>
                    FWD P/E CLASH
                  </div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 15, fontWeight: 900, marginTop: 2 }}>
                    <span style={{ color: colorA }}>{a.ticker} {fwdPeA.toFixed(1)}x</span>
                    <span style={{ color: LONG_MUTED }}> vs </span>
                    <span style={{ color: colorB }}>{b.ticker} {fwdPeB.toFixed(1)}x</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
