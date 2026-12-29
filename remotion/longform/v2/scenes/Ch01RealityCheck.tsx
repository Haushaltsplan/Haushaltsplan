/**
 * Kapitel 1: Der 10-Jahres-Realitätscheck & Die Kernfrage (GEMINI.md).
 * - Split-Race-Animation (Aktie vs. S&P 500 wachsen synchron)
 * - Live mitlaufender Portfolio-Zähler oben links ($10,000 -> $XX,XXX)
 * - 0,5s Pause (15 Frames) + rote Markierung beim größten historischen Drawdown
 * - Abschließender Open-Loop-Bewertungsfragen-Overlay
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { MetricSpotlight, SourceBadge } from '../components/PatternInterrupts'
import { SAFE_ZONE, SMOOTH_SPRING_CONFIG, antiDeadAirCameraTransform } from '../motion-safe'
import { activeBeatAt, type TimedBeat } from '../timeline-v2'
import type { VideoPlan } from '../../../../lib/youtube/longform-v2/types'
import {
  computeCleanDollarScale,
  createTimeXScale,
  extractCleanYearTicks,
  fmtUsdAxis,
} from '../../../duel/duel-look'
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_PANEL,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_SPY,
  LONG_TEXT,
  mitAlpha,
} from '../../long-look'

const X0 = 140
const X1 = 1760
const Y0 = 266
const Y1_BASE = 888 // Sicher oberhalb der 132px-Caption-Safe-Zone (1080 - 132 = 948)
const DRAWDOWN_PAUSE_FRAMES = 15 // 0,5s Pause bei 30 FPS

function fmtUsdLive(v: number): string {
  return `$${Math.round(v).toLocaleString('en-US')}`
}

export function Ch01RealityCheck({
  plan,
  beats,
  durationInFrames,
}: {
  plan: VideoPlan
  beats: TimedBeat[]
  durationInFrames: number
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const d = plan.data.chapter1
  const accent = plan.accentColor || '#E9B44C'
  const hookVariant = plan.hookVariant ?? 'C'
  const { beat } = activeBeatAt(beats, frame)

  const pts = d.points
  const n = pts.length

  // Typ B (Valuation Paradox): Ruhiger MetricSpotlight-Einstieg (über trigger_word gesteuert)
  const hasBeats = beats.length > 0
  const showHookSpotlight =
    hookVariant === 'B' &&
    (beat?.visualType === 'metric_spotlight' || (!hasBeats && frame < Math.round(4.5 * fps)))
  const dd = d.maxDrawdown

  // Hooks & early drawdown zoom calculation
  const baseGeo = useMemo(() => {
    if (n < 2) return null
    const vals = pts.flatMap((p) => [p.stockUsd, p.spyUsd].filter((v): v is number => v != null && v > 0))
    const rawMin = Math.min(...vals, 10_000)
    const rawMax = Math.max(...vals, 12_000)
    const scale = computeCleanDollarScale(rawMin, rawMax)
    const dates = pts.map((p) => p.date)
    const x = createTimeXScale(dates, X0, X1)
    const yearTicks = extractCleanYearTicks(dates, x, 95)

    return { scale, x, min: scale.yMin, max: scale.yMax, gridTicks: scale.ticks, yearTicks }
  }, [pts, n])

  // Schneller 11-Sekunden-Aufbau (~11s) mit kurzer 0,5s Pause beim historischen Drawdown (Browse-Autoplay-Optimierung)
  const raceEndFrame = Math.min(
    Math.round(11 * fps),
    Math.max(Math.round(7 * fps), Math.round(durationInFrames * 0.28)),
  )
  const ddFraction = dd && n > 1 ? Math.max(0.12, Math.min(0.82, dd.troughIndex / (n - 1))) : 0.45
  const pauseStart = Math.round(raceEndFrame * ddFraction)
  const pauseEnd = pauseStart + DRAWDOWN_PAUSE_FRAMES

  // Typ A (Risk/Pain): Sofortiger Drawdown-Fokus ab Frame 0
  let progress: number
  if (hookVariant === 'A' && frame < Math.round(3.5 * fps)) {
    progress = ddFraction
  } else if (frame <= pauseStart) {
    progress = interpolate(frame, [0, Math.max(1, pauseStart)], [0, ddFraction], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    })
  } else if (frame <= pauseEnd) {
    // Exakt 0,5s Stillstand beim historischen Tiefpunkt
    progress = ddFraction
  } else {
    progress = interpolate(frame, [pauseEnd, Math.max(pauseEnd + 1, raceEndFrame)], [ddFraction, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    })
  }

  const curIdxFloat = progress * Math.max(0, n - 1)
  const curIdx = Math.min(n - 1, Math.floor(curIdxFloat))
  const nextIdx = Math.min(n - 1, curIdx + 1)
  const frac = curIdxFloat - curIdx

  const curStockUsd = n > 0 ? pts[curIdx]!.stockUsd + (pts[nextIdx]!.stockUsd - pts[curIdx]!.stockUsd) * frac : 10000
  const curSpyUsd =
    n > 0 && pts[curIdx]!.spyUsd != null
      ? pts[curIdx]!.spyUsd! + ((pts[nextIdx]!.spyUsd ?? pts[curIdx]!.spyUsd!) - pts[curIdx]!.spyUsd!) * frac
      : null

  const curDate = pts[curIdx]?.date ?? d.startDate
  const axisStartYear = pts[0]?.date?.slice(0, 4) || d.startDate.slice(0, 4)
  const axisEndYear = pts[n - 1]?.date?.slice(0, 4) || d.endDate.slice(0, 4)
  const raceFinished = frame >= raceEndFrame
  const inDrawdownFocus =
    beat?.visualType === 'drawdown_pause' ||
    (!hasBeats &&
      ((hookVariant === 'A' && frame < Math.round(4.5 * fps)) || (frame >= pauseStart - 6 && frame <= pauseEnd + 75)))
  const showOpenLoop =
    beat?.focusTarget === 'open_loop' ||
    (!hasBeats && (hookVariant === 'C' || frame >= durationInFrames - Math.min(180, Math.round(durationInFrames * 0.2))))
  const spyHighlighted = beat?.focusTarget === 'spy_compare'
  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.18)

  const openLoopStart = beats.find((b) => b.focusTarget === 'open_loop')?.localFrom ?? (durationInFrames - Math.min(180, Math.round(durationInFrames * 0.2)))
  const openLoopSpring = spring({
    frame: Math.max(0, frame - openLoopStart),
    fps,
    config: SMOOTH_SPRING_CONFIG,
  })
  const drift = antiDeadAirCameraTransform(frame, beat?.localFrom ?? 0, beat?.localTo ?? durationInFrames)

  // Dynamische Chart-Unterkante: nutzt den gesamten Raum bis unten und macht für die Abschlussfrage sauber Platz
  const y1 = Y1_BASE - 160 * (showOpenLoop ? openLoopSpring : 0)

  const geo = useMemo(() => {
    if (!baseGeo) return null
    const y = (v: number) => y1 - ((y1 - Y0) * (v - baseGeo.scale.yMin)) / Math.max(1, baseGeo.scale.yMax - baseGeo.scale.yMin)
    return { ...baseGeo, y }
  }, [baseGeo, y1])

  const stockPath = useMemo(() => {
    if (!geo || n < 2) return ''
    let s = `M ${geo.x(0).toFixed(1)} ${geo.y(pts[0]!.stockUsd).toFixed(1)}`
    for (let i = 1; i <= curIdx; i++) {
      s += ` L ${geo.x(i).toFixed(1)} ${geo.y(pts[i]!.stockUsd).toFixed(1)}`
    }
    if (curIdx < n - 1) {
      s += ` L ${geo.x(curIdxFloat).toFixed(1)} ${geo.y(curStockUsd).toFixed(1)}`
    }
    return s
  }, [geo, pts, n, curIdx, curIdxFloat, curStockUsd])

  const spyPath = useMemo(() => {
    if (!geo || n < 2 || pts[0]!.spyUsd == null) return ''
    let s = `M ${geo.x(0).toFixed(1)} ${geo.y(pts[0]!.spyUsd!).toFixed(1)}`
    for (let i = 1; i <= curIdx; i++) {
      const v = pts[i]!.spyUsd
      if (v != null) s += ` L ${geo.x(i).toFixed(1)} ${geo.y(v).toFixed(1)}`
    }
    if (curIdx < n - 1 && curSpyUsd != null) {
      s += ` L ${geo.x(curIdxFloat).toFixed(1)} ${geo.y(curSpyUsd).toFixed(1)}`
    }
    return s
  }, [geo, pts, n, curIdx, curIdxFloat, curSpyUsd])

  const stockAreaPath = useMemo(() => {
    if (!geo || !stockPath) return ''
    const endX = geo.x(curIdxFloat).toFixed(1)
    return `${stockPath} L ${endX} ${y1} L ${X0} ${y1} Z`
  }, [geo, stockPath, curIdxFloat, y1])

  if (showHookSpotlight) {
    const primaryVal = dd ? `${dd.pct.toFixed(1)}%` : d.stockCagrPct != null ? `${d.stockCagrPct.toFixed(1)}%` : fmtUsdLive(d.stockEndUsd)
    const spotlightLabel = dd ? `MAX 10-YEAR DRAWDOWN · ${dd.troughDate.slice(0, 4)}` : '10-YEAR ANNUALIZED RETURN (CAGR)'
    const secondaryVal = `${fmtUsdLive(10000)} → ${fmtUsdLive(d.stockEndUsd)}`
    return (
      <MetricSpotlight
        eyebrow={`HOOK · VALUATION PARADOX · ${plan.ticker}`}
        label={spotlightLabel}
        primaryValue={primaryVal}
        secondaryLabel="10Y TOTAL VALUE"
        secondaryValue={secondaryVal}
        caption={plan.openLoopQuestion}
        source={beat?.source ?? beat?.sourceLabel ?? '10Y Market Data & S&P 500 Total Return'}
        accent={accent}
        tone={dd ? 'red' : 'accent'}
        frame={Math.max(0, frame - (beat?.localFrom ?? 0))}
        durationInFrames={Math.max(90, (beat?.localTo ?? 150) - (beat?.localFrom ?? 0))}
        fps={fps}
      />
    )
  }

  const muteHookOpacity = interpolate(frame, [235, 265], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const showMuteHookV2 = frame <= 268 && !showOpenLoop && Boolean(plan.openLoopQuestion?.trim())

  return (
    <AbsoluteFill style={{ padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom}px`, transform: drift }}>
      {showMuteHookV2 && (
        <div
          style={{
            position: 'absolute',
            right: SAFE_ZONE.marginX,
            top: SAFE_ZONE.marginTop,
            maxWidth: 720,
            padding: '16px 24px',
            borderRadius: 18,
            background: 'linear-gradient(135deg, rgba(16,18,24,0.96) 0%, rgba(10,11,15,0.98) 100%)',
            border: `1.5px solid ${mitAlpha(accent, 0.58)}`,
            boxShadow: `0 18px 46px rgba(0,0,0,0.56)`,
            opacity: muteHookOpacity,
            zIndex: 8,
            pointerEvents: 'none',
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, letterSpacing: 2, color: accent, marginBottom: 6 }}>
            THE REAL DEBATE · {plan.ticker}
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: plan.openLoopQuestion.length > 76 ? 25 : 30, lineHeight: 1.18, color: LONG_TEXT }}>
            {plan.openLoopQuestion}
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
            <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 13, color: accent, background: 'rgba(243,241,236,0.06)', borderRadius: 8, padding: '4px 10px' }}>
              $10K → {fmtUsdLive(d.stockEndUsd)}
            </span>
            {dd && (
              <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 13, color: LONG_ROT, background: mitAlpha(LONG_ROT, 0.12), borderRadius: 8, padding: '4px 10px' }}>
                MAX DD {dd.pct.toFixed(1)}%
              </span>
            )}
          </div>
        </div>
      )}
      {/* Live Portfolio Counter oben links ($10,000 -> $XX,XXX) */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div
          style={{
            background: LONG_PANEL,
            border: `1px solid ${inDrawdownFocus ? mitAlpha(LONG_ROT, 0.55) : 'rgba(243,241,236,0.12)'}`,
            borderRadius: 20,
            padding: '22px 30px',
            minWidth: 480,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 2, color: LONG_MUTED }}>
              $10,000 INVESTED ({axisStartYear}–{axisEndYear}) · {curDate.slice(0, 7)}
            </span>
            {d.stockCagrPct != null && (
              <span
                style={{
                  fontFamily: LONG_MONO,
                  fontSize: 17,
                  fontWeight: 700,
                  color: LONG_GRUEN,
                  background: mitAlpha(LONG_GRUEN, 0.14),
                  padding: '4px 12px',
                  borderRadius: 999,
                }}
              >
                {d.stockCagrPct.toFixed(1)}% CAGR
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 18, marginTop: 10 }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 28, color: LONG_MUTED }}>$10,000 →</span>
            <span
              style={{
                fontFamily: LONG_DISPLAY,
                fontWeight: 900,
                fontSize: 66,
                letterSpacing: -1.5,
                color: inDrawdownFocus ? LONG_ROT : accent,
                lineHeight: 1,
              }}
            >
              {fmtUsdLive(curStockUsd)}
            </span>
          </div>
        </div>

        {/* S&P 500 Vergleichs- & Outperformance-Zähler oben rechts */}
        {curSpyUsd != null && (
          <div
            style={{
              background: LONG_PANEL,
              border: `1px solid ${spyHighlighted ? mitAlpha(d.stockEndUsd != null && d.spyEndUsd != null && d.stockEndUsd >= d.spyEndUsd ? LONG_GRUEN : LONG_SPY, 0.7) : 'rgba(243,241,236,0.10)'}`,
              borderRadius: 20,
              padding: '22px 28px',
              opacity: showMuteHookV2 ? Math.max(0, 1 - muteHookOpacity) : inDrawdownFocus ? 0.3 : 1,
              transition: 'opacity 0.2s',
              minWidth: 360,
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 2, color: LONG_SPY }}>
              S&amp;P 500 BENCHMARK (SPY)
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 18, marginTop: 10 }}>
              <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 48, color: LONG_TEXT, lineHeight: 1 }}>
                {fmtUsdLive(curSpyUsd)}
              </span>
              {d.spyCagrPct != null && (
                <span style={{ fontFamily: LONG_MONO, fontSize: 21, color: LONG_MUTED }}>
                  {d.spyCagrPct.toFixed(1)}% / yr
                </span>
              )}
            </div>
            {spyHighlighted && d.stockEndUsd != null && d.spyEndUsd != null && (
              <div
                style={{
                  marginTop: 14,
                  paddingTop: 12,
                  borderTop: '1px solid rgba(243,241,236,0.08)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  gap: 12,
                }}
              >
                <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.5, color: d.stockEndUsd >= d.spyEndUsd ? LONG_GRUEN : LONG_ROT }}>
                  {d.stockEndUsd >= d.spyEndUsd ? 'OUTPERFORMANCE VS. S&P 500' : 'UNDERPERFORMANCE VS. S&P 500'}
                </span>
                <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: d.stockEndUsd >= d.spyEndUsd ? LONG_GRUEN : LONG_ROT }}>
                  {d.stockEndUsd >= d.spyEndUsd ? '+' : '-'}
                  {fmtUsdLive(Math.abs(d.stockEndUsd - d.spyEndUsd))}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* SVG Split-Race Chart */}
      {geo && (
        <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
          <defs>
            <linearGradient id="ch1StockGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accent} stopOpacity="0.26" />
              <stop offset="100%" stopColor={accent} stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontale Gitterlinien (glatte Dollarstufen) */}
          {geo.gridTicks.map((tv, idx) => {
            const yy = geo.y(tv)
            return (
              <g key={idx}>
                <line x1={X0} y1={yy} x2={X1} y2={yy} stroke={LONG_LINIE} strokeWidth={1.5} />
                <text x={X0 - 18} y={yy + 7} textAnchor="end" fill={LONG_MUTED} fontFamily={LONG_MONO} fontWeight={600} fontSize={21}>
                  {fmtUsdAxis(tv)}
                </text>
              </g>
            )
          })}

          {/* $10,000 Basislinie */}
          <line
            x1={X0}
            y1={geo.y(10000)}
            x2={X1}
            y2={geo.y(10000)}
            stroke="rgba(243,241,236,0.22)"
            strokeWidth={1.5}
            strokeDasharray="6 6"
          />

          {/* Rote Drawdown-Zone (ab Peak -> Trough sichtbar sobald erreicht) */}
          {dd && curIdx >= dd.troughIndex && (
            <g opacity={inDrawdownFocus ? 1 : 0.45}>
              <rect
                x={geo.x(dd.peakIndex)}
                y={Y0}
                width={Math.max(12, geo.x(dd.troughIndex) - geo.x(dd.peakIndex))}
                height={y1 - Y0}
                fill={mitAlpha(LONG_ROT, 0.16)}
              />
              <line
                x1={X0}
                y1={geo.y(pts[dd.troughIndex]!.stockUsd)}
                x2={geo.x(dd.troughIndex)}
                y2={geo.y(pts[dd.troughIndex]!.stockUsd)}
                stroke={mitAlpha(LONG_ROT, 0.65)}
                strokeWidth={1.6}
                strokeDasharray="6 5"
              />
              <line
                x1={geo.x(dd.troughIndex)}
                y1={Y0}
                x2={geo.x(dd.troughIndex)}
                y2={y1}
                stroke={LONG_ROT}
                strokeWidth={2}
                strokeDasharray="6 4"
              />
              <circle
                cx={geo.x(dd.troughIndex)}
                cy={geo.y(pts[dd.troughIndex]!.stockUsd)}
                r={inDrawdownFocus ? 11 : 7}
                fill={LONG_ROT}
                stroke="#0C0C0E"
                strokeWidth={3}
              />
              {/* Drawdown Badge */}
              <g transform={`translate(${Math.min(X1 - 290, Math.max(X0 + 16, geo.x(dd.troughIndex) + 26))}, ${Math.min(y1 - 76, geo.y(pts[dd.troughIndex]!.stockUsd) - 24)})`}>
                <rect width={280} height={70} rx={12} fill="rgba(29, 14, 12, 0.96)" stroke={LONG_ROT} strokeWidth={1.8} />
                <text x={18} y={27} fill={LONG_ROT} fontFamily={LONG_MONO} fontSize={14} fontWeight={700}>
                  MAX DRAWDOWN · {dd.troughDate.slice(0, 7)}
                </text>
                <text x={18} y={54} fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontSize={26} fontWeight={800}>
                  {dd.pct.toFixed(1)}% ({fmtUsdLive(pts[dd.troughIndex]!.stockUsd)})
                </text>
              </g>
            </g>
          )}

          {/* Fläche unter Aktie */}
          {stockAreaPath && <path d={stockAreaPath} fill="url(#ch1StockGrad)" opacity={spyHighlighted ? 0.35 : 0.9} />}

          {/* S&P 500 Linie */}
          {spyPath && (
            <path
              d={spyPath}
              fill="none"
              stroke={LONG_SPY}
              strokeWidth={spyHighlighted ? 5 : 3.2}
              strokeLinejoin="round"
              opacity={inDrawdownFocus ? 0.3 : 0.95}
            />
          )}

          {/* Aktien-Linie */}
          {stockPath && (
            <path
              d={stockPath}
              fill="none"
              stroke={accent}
              strokeWidth={5.5}
              strokeLinejoin="round"
              opacity={spyHighlighted ? 0.4 : 1}
            />
          )}

          {/* Live-Endpunkte */}
          {n > 0 && (
            <>
              {curSpyUsd != null && (
                <circle
                  cx={geo.x(curIdxFloat)}
                  cy={geo.y(curSpyUsd)}
                  r={7}
                  fill={LONG_SPY}
                  opacity={inDrawdownFocus ? 0.3 : 1}
                />
              )}
              {raceFinished && (
                <circle cx={geo.x(curIdxFloat)} cy={geo.y(curStockUsd)} r={15 + pulse * 8} fill={mitAlpha(accent, 0.24)} />
              )}
              <circle cx={geo.x(curIdxFloat)} cy={geo.y(curStockUsd)} r={10} fill={accent} stroke="#0C0C0E" strokeWidth={3} />
              <text
                x={Math.min(X1 + 14, geo.x(curIdxFloat) + 18)}
                y={geo.y(curStockUsd) + 6}
                fill={accent}
                fontFamily={LONG_SANS}
                fontWeight={800}
                fontSize={22}
              >
                {plan.ticker}
              </text>
            </>
          )}

          {/* X-Achse Jahres-Leiste */}
          <line x1={X0} y1={y1} x2={X1} y2={y1} stroke="rgba(243,241,236,0.18)" strokeWidth={1.4} />
          {geo.yearTicks.map((yt) => (
            <text
              key={yt.year}
              x={yt.x}
              y={y1 + 32}
              textAnchor="middle"
              fill={LONG_MUTED}
              fontFamily={LONG_MONO}
              fontWeight={600}
              fontSize={21}
            >
              {yt.year}
            </text>
          ))}
        </svg>
      )}

      {/* Open Loop Valuation Question Overlay am Ende von Kapitel 1 */}
      {showOpenLoop && (
        <div
          style={{
            position: 'absolute',
            left: SAFE_ZONE.marginX,
            right: SAFE_ZONE.marginX,
            bottom: SAFE_ZONE.captionReserveBottom + 18,
            background: 'rgba(12, 12, 14, 0.94)',
            border: `1.5px solid ${mitAlpha(accent, 0.65)}`,
            borderRadius: 20,
            padding: '20px 32px',
            boxShadow: '0 26px 70px rgba(0, 0, 0, 0.72)',
            transform: `translateY(${(1 - openLoopSpring) * 32}px)`,
            opacity: openLoopSpring,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: accent }}>
              THE CORE QUESTION
            </div>
            {d.stockCagrPct != null && (
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
                <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.5, color: LONG_MUTED }}>
                  FUTURE COMPOUNDING?
                </span>
                <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 30, color: accent }}>
                  {d.stockCagrPct.toFixed(1)}% ?
                </span>
              </div>
            )}
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 38, lineHeight: 1.18, color: LONG_TEXT }}>
            {plan.openLoopQuestion}
          </div>
        </div>
      )}
      <SourceBadge source={beat?.source ?? beat?.sourceLabel ?? '10Y Market Data & S&P 500 Total Return'} accent={accent} />
    </AbsoluteFill>
  )
}
