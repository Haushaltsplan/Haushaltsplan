/**
 * Kapitel 5 (05:55 – 07:20): Guidance, Valuation & What To Watch Next
 * 2-Stufen Motion-Showcase ohne Standbilder:
 * - Stufe A (Living Guidance Corridor + Animated Valuation Arc Gauge):
 *   Dynamischer Fokus-Wechsel vom Guidance-Korridor (links) zum animierten Valuation-Gauge (rechts)
 *   + Rolling Count-Up + pulsierender Midpoint & animiertes Verdict-Banner.
 * - Stufe B (Sequential Guardrails & Disclosure Finale):
 *   Punkt-für-Punkt animierte Execution-Checkliste (`✓ THESIS INTACT IF` vs. `▲ WARNING SIGN IF`),
 *   Fokus-Dimming während der Gegenüberstellung und gemeinsames Aufleuchten beim Schlussfazit.
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import {
  classifyGuidanceVerdict,
  formatMetricValue,
  getGuidanceBannerPresentation,
} from '../../../lib/youtube/earnings/earnings-math'
import { computeEarningsCh05Sync } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsVideoPlan, MetricUnit } from '../../../lib/youtube/earnings/earnings-types'
import {
  BeatProgressTrack,
  LivePulseDot,
  computeLivingCameraStyle,
  formatAnimatedDisplay,
} from '../components/EarningsMotion'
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
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from '../earnings-look'
import { activeEarningsBeatAt, type TimedEarningsBeat } from '../earnings-timeline'

function GuidanceRangeCorridorSvg({
  label,
  low,
  high,
  mid,
  consensus,
  unit,
  currency,
  color,
  progress,
  frame,
}: {
  label: string
  low: number | null
  high: number | null
  mid: number | null
  consensus: number | null
  unit: MetricUnit
  currency: string
  color: string
  progress: number
  frame: number
}) {
  const vals = [low, high, mid, consensus].filter((v): v is number => v != null && Number.isFinite(v))
  if (vals.length === 0) return null
  const minRaw = Math.min(...vals)
  const maxRaw = Math.max(...vals)
  const span = Math.max(maxRaw - minRaw, Math.abs(maxRaw) * 0.08, 0.1)
  const domMin = minRaw - span * 0.35
  const domMax = maxRaw + span * 0.35
  const toX = (v: number) => 24 + ((v - domMin) / Math.max(0.0001, domMax - domMin)) * 452

  const loV = low ?? mid ?? consensus!
  const hiV = high ?? mid ?? consensus!
  const xLo = toX(loV)
  const xHi = Math.max(xLo + 10, toX(hiV))
  const xMid = mid != null ? toX(mid) : (xLo + xHi) / 2
  const xCon = consensus != null ? toX(consensus) : null
  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.24)

  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED, marginBottom: 4 }}>
        <span>{label} RANGE</span>
        {mid != null && (
          <span style={{ color }}>MID: {formatAnimatedDisplay(formatMetricValue(mid, unit, currency), progress)}</span>
        )}
      </div>
      <svg width="100%" height={46} viewBox="0 0 500 46" style={{ display: 'block' }}>
        <line x1={24} y1={24} x2={476} y2={24} stroke="rgba(243,241,236,0.14)" strokeWidth={3} strokeLinecap="round" />
        <rect
          x={xLo}
          y={15}
          width={Math.max(8, (xHi - xLo) * progress)}
          height={18}
          rx={9}
          fill={mitAlpha(color, 0.28)}
          stroke={color}
          strokeWidth={1.6}
        />
        <circle cx={xMid} cy={24} r={7 + pulse * 3} fill={mitAlpha(color, 0.24)} opacity={progress} />
        <circle cx={xMid} cy={24} r={5.5} fill={color} opacity={progress} />
        {xCon != null && (
          <g>
            <line x1={xCon} y1={5} x2={xCon} y2={42} stroke="#F3F1EC" strokeWidth={2} strokeDasharray="3 3" />
            <circle cx={xCon} cy={24} r={4} fill="#0A0A0C" stroke="#F3F1EC" strokeWidth={2} />
          </g>
        )}
      </svg>
    </div>
  )
}

function ValuationArcGaugeSvg({
  multiple,
  color,
  progress,
}: {
  multiple: number | null
  color: string
  progress: number
}) {
  const cx = 140
  const cy = 104
  const r = 78
  const startDeg = -195
  const spanDeg = 210
  const polar = (deg: number) => {
    const rad = (deg * Math.PI) / 180
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
  }
  const arcPath = (degEnd: number) => {
    const s = polar(startDeg)
    const e = polar(degEnd)
    const largeArc = degEnd - startDeg > 180 ? 1 : 0
    return `M ${s.x.toFixed(1)} ${s.y.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${e.x.toFixed(1)} ${e.y.toFixed(1)}`
  }

  const ratio = multiple != null ? Math.max(0.18, Math.min(0.95, multiple / 55)) : 0.5
  const curDeg = startDeg + spanDeg * ratio * progress
  const tip = polar(curDeg)
  const displayStr = multiple != null ? formatAnimatedDisplay(`${multiple.toFixed(1)}x`, progress) : 'N/A'

  return (
    <svg width={280} height={154} viewBox="0 0 280 154" style={{ display: 'block', margin: '0 auto' }}>
      <path d={arcPath(startDeg + spanDeg)} fill="none" stroke="rgba(243,241,236,0.1)" strokeWidth={14} strokeLinecap="round" />
      <path d={arcPath(Math.max(startDeg + 4, curDeg))} fill="none" stroke={color} strokeWidth={14} strokeLinecap="round" />
      {multiple != null && <circle cx={tip.x} cy={tip.y} r={6.5} fill="#F3F1EC" stroke={color} strokeWidth={3} opacity={progress} />}
      <text x={cx} y={cy + 8} textAnchor="middle" fill={color} fontFamily={LONG_DISPLAY} fontSize={44} fontWeight={900}>
        {displayStr}
      </text>
    </svg>
  )
}

export function Ch05GuidanceThesis({
  plan,
  beats,
  durationInFrames,
}: {
  plan: EarningsVideoPlan
  beats: TimedEarningsBeat[]
  durationInFrames: number
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const ex = plan.extraction
  const g = ex.guidance
  const accent = plan.accentColor || '#E9B44C'
  const { beat } = activeEarningsBeatAt(beats, frame)
  const focus = (beat?.focusTarget ?? '').toLowerCase()

  const sync = useMemo(
    () => computeEarningsCh05Sync({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const showGuardrails = sync.showGuardrailsAt(frame, beat?.visualType, focus)

  const dirColor =
    g.direction === 'RAISED'
      ? LONG_GRUEN
      : g.direction === 'LOWERED'
        ? LONG_ROT
        : g.direction === 'REAFFIRMED'
          ? accent
          : EARNINGS_SILVER

  const verdict =
    g.guidanceVerdict ??
    classifyGuidanceVerdict({
      headlineMetrics: ex.headlineMetrics,
      nextQuarterDirection: g.direction,
      nextQuarterDeltaPct: g.deltaPct,
      fullYearDirection: g.fullYearDirection ?? null,
      fullYearDeltaPct: g.fullYearDeltaPct ?? null,
    })
  const banner = getGuidanceBannerPresentation(verdict, g.direction, g.fullYearDirection)
  const bannerColor = banner.tone === 'green' ? LONG_GRUEN : banner.tone === 'red' ? LONG_ROT : accent

  // =========================================================================
  // STUFE A: LIVING GUIDANCE CORRIDOR + ANIMATED VALUATION GAUGE
  // =========================================================================
  if (!showGuardrails) {
    const anim = spring({ frame, fps, config: { damping: 17, mass: 0.78 } })
    const valProg = spring({ frame: Math.max(0, frame - sync.valuationFrame + 14), fps, config: { damping: 17, mass: 0.8 } })
    const camStyle = computeLivingCameraStyle(frame, Math.max(45, sync.guardrailsStart), 1.016)
    const hasNumericNq = g.guidanceLow != null || g.guidanceHigh != null
    const hasNumericFy = g.fullYearLow != null || g.fullYearHigh != null
    const focusValuation =
      focus.includes('multiple') || focus.includes('valuation') || frame >= sync.valuationFrame
    const stageProg = Math.min(1, frame / Math.max(1, sync.guardrailsStart))

    return (
      <AbsoluteFill style={{ padding: '78px 96px 52px', justifyContent: 'space-between', opacity: anim, ...camStyle }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
              FORWARD OUTLOOK &amp; EXPECTATION BAR
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 52, color: LONG_TEXT, marginTop: 4 }}>
              Guidance Range vs. Wall Street Consensus
            </div>
          </div>

          <div
            style={{
              padding: '10px 22px',
              borderRadius: 16,
              background: mitAlpha(bannerColor, 0.16),
              border: `1.5px solid ${mitAlpha(bannerColor, 0.6)}`,
              fontFamily: LONG_DISPLAY,
              fontWeight: 900,
              fontSize: 25,
              color: bannerColor,
              letterSpacing: 1,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <LivePulseDot color={bannerColor} frame={frame} size={6} />
            <span>{banner.badge}</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 26, flex: 1, marginTop: 18, marginBottom: 14 }}>
          <div
            style={{
              flex: 1.45,
              background: EARNINGS_CARD,
              border: `1.5px solid ${!focusValuation ? mitAlpha(dirColor, 0.72) : EARNINGS_BORDER}`,
              borderRadius: 20,
              padding: '24px 30px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              opacity: focusValuation ? 0.44 : 1,
              transform: `scale(${!focusValuation ? 1.012 : 1})`,
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: LONG_MUTED }}>
                    {g.periodLabel.toUpperCase()} · {g.metricLabel.toUpperCase()} OUTLOOK
                  </div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 40, color: LONG_TEXT, marginTop: 6 }}>
                    {hasNumericNq ? g.guidanceDisplay : g.direction}
                  </div>
                </div>

                {g.consensusValue != null && (
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.5, color: LONG_MUTED }}>CONSENSUS</div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 30, color: 'rgba(243,241,236,0.8)', marginTop: 4 }}>
                      {g.consensusDisplay}
                    </div>
                    {g.deltaDisplay && (
                      <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, color: dirColor, marginTop: 2 }}>
                        {g.deltaDisplay}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {hasNumericNq && (
                <GuidanceRangeCorridorSvg
                  label={g.periodLabel.toUpperCase()}
                  low={g.guidanceLow}
                  high={g.guidanceHigh}
                  mid={g.guidanceMid}
                  consensus={g.consensusValue}
                  unit={g.unit}
                  currency={ex.currency}
                  color={dirColor}
                  progress={anim}
                  frame={frame}
                />
              )}

              {hasNumericFy && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${EARNINGS_BORDER}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_TEXT }}>
                      {(g.fullYearPeriodLabel ?? 'FULL YEAR').toUpperCase()}: {g.fullYearDisplay}
                    </span>
                    <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: dirColor }}>
                      {g.fullYearConsensusDisplay ? `Consensus ${g.fullYearConsensusDisplay}` : ''}
                      {g.fullYearDeltaDisplay ? ` (${g.fullYearDeltaDisplay})` : ''}
                    </span>
                  </div>
                  <GuidanceRangeCorridorSvg
                    label={(g.fullYearPeriodLabel ?? 'FULL YEAR').toUpperCase()}
                    low={g.fullYearLow ?? null}
                    high={g.fullYearHigh ?? null}
                    mid={g.fullYearMid ?? null}
                    consensus={g.fullYearConsensus ?? null}
                    unit={g.unit}
                    currency={ex.currency}
                    color={dirColor}
                    progress={anim}
                    frame={frame}
                  />
                </div>
              )}
            </div>

            <div style={{ fontFamily: LONG_SANS, fontSize: 17, color: LONG_MUTED, marginTop: 10, lineHeight: 1.38 }}>
              {g.summaryNote}
            </div>
          </div>

          {/* Rechte Karte: Animierter Valuation Gauge */}
          <div
            style={{
              flex: 0.78,
              background: EARNINGS_CARD,
              border: `1.5px solid ${focusValuation ? mitAlpha(accent, 0.85) : EARNINGS_BORDER}`,
              borderRadius: 20,
              padding: '24px 28px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              opacity: !focusValuation ? 0.65 : 1,
              transform: `scale(${focusValuation ? 1.018 : 1})`,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {focusValuation && <LivePulseDot color={accent} frame={frame} size={5} />}
                <span style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: focusValuation ? accent : LONG_MUTED }}>
                  {(g.forwardMultipleLabel || 'FORWARD VALUATION').toUpperCase()}
                </span>
              </div>

              <div style={{ marginTop: 16 }}>
                <ValuationArcGaugeSvg multiple={g.forwardMultipleValue} color={accent} progress={focusValuation ? valProg : anim} />
              </div>

              <div style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_TEXT, marginTop: 12, lineHeight: 1.42 }}>
                {g.forwardMultipleNote || `Updated valuation post-${ex.quarterLabel} results.`}
              </div>
            </div>

            <div style={{ borderTop: `1px solid ${EARNINGS_BORDER}`, paddingTop: 12, fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>
              POST-PRINT EXPECTATION CHECK
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: '13px 22px 10px',
            borderRadius: 16,
            background: mitAlpha(bannerColor, 0.12),
            border: `1px solid ${mitAlpha(bannerColor, 0.5)}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 19, color: LONG_TEXT }}>{banner.detail}</span>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: bannerColor }}>GUIDANCE: {g.direction}</span>
          </div>
          <BeatProgressTrack progress={stageProg} color={bannerColor} height={3} />
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // STUFE B: SEQUENTIAL ANIMATED SPLIT-SCREEN GUARDRAILS & DISCLOSURE
  // =========================================================================
  const localF = Math.max(0, frame - sync.guardrailsStart)
  const enter = spring({ frame: localF, fps, config: { damping: 17, mass: 0.78 } })
  const stageCam = computeLivingCameraStyle(localF, Math.max(45, durationInFrames - sync.guardrailsStart), 1.015)
  const isFinalDisclosure = focus === 'final_disclosure' || localF > (durationInFrames - sync.guardrailsStart) * 0.76
  const dimWarning = focus === 'thesis_intact' && !isFinalDisclosure
  const dimIntact = focus === 'warning_sign' && !isFinalDisclosure
  const sweep = interpolate(localF, [0, Math.max(40, durationInFrames - sync.guardrailsStart - 6)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })

  const disclosureText =
    plan.owned === true
      ? `Disclosure: I own shares of ${plan.companyName} (${plan.ticker}). Not financial advice.`
      : plan.owned === false
        ? `Disclosure: I do not own shares of ${plan.companyName} (${plan.ticker}). Not financial advice.`
        : 'Disclosure: Informational & educational analysis only. Not financial advice.'

  return (
    <AbsoluteFill style={{ padding: '78px 96px 50px', justifyContent: 'space-between', opacity: enter, ...stageCam }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
            THESIS GUARDRAILS · WHAT TO WATCH NEXT
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 52, color: LONG_TEXT, marginTop: 4 }}>
            Two-Sided Execution Checklist For {ex.ticker}
          </div>
        </div>
        <span
          style={{
            padding: '8px 18px',
            borderRadius: 999,
            background: bannerColor,
            color: '#0A0A0C',
            fontFamily: LONG_MONO,
            fontWeight: 900,
            fontSize: 14,
            letterSpacing: 1.4,
          }}
        >
          {banner.badge}
        </span>
      </div>

      <div style={{ display: 'flex', gap: 28, flex: 1, marginTop: 22, marginBottom: 16 }}>
        {/* THESIS INTACT IF */}
        <div
          style={{
            flex: 1,
            background: EARNINGS_CARD,
            border: `1.5px solid ${dimIntact ? EARNINGS_BORDER : mitAlpha(LONG_GRUEN, 0.7)}`,
            borderRadius: 22,
            padding: '28px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 24,
            opacity: dimIntact ? 0.34 : 1,
            transform: `scale(${!dimIntact && focus === 'thesis_intact' ? 1.015 : 1})`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {!dimIntact && <LivePulseDot color={LONG_GRUEN} frame={frame} size={6} />}
            <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 2, color: LONG_GRUEN }}>
              ✓ THESIS INTACT IF
            </span>
          </div>
          {g.thesisIntactIf.slice(0, 2).map((item, i) => {
            const bEnter = spring({ frame: Math.max(0, localF - i * 12), fps, config: { damping: 16, mass: 0.72 } })
            return (
              <div
                key={i}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 16,
                  opacity: bEnter,
                  transform: `translateX(${(1 - bEnter) * -18}px)`,
                }}
              >
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    background: mitAlpha(LONG_GRUEN, 0.16),
                    border: `1px solid ${LONG_GRUEN}`,
                    color: LONG_GRUEN,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: LONG_SANS,
                    fontWeight: 900,
                    fontSize: 18,
                    flexShrink: 0,
                  }}
                >
                  ✓
                </span>
                <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 25, color: LONG_TEXT, lineHeight: 1.32 }}>
                  {item}
                </span>
              </div>
            )
          })}
        </div>

        {/* WARNING SIGN IF */}
        <div
          style={{
            flex: 1,
            background: EARNINGS_CARD,
            border: `1.5px solid ${dimWarning ? EARNINGS_BORDER : mitAlpha(LONG_ROT, 0.7)}`,
            borderRadius: 22,
            padding: '28px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 24,
            opacity: dimWarning ? 0.34 : 1,
            transform: `scale(${!dimWarning && focus === 'warning_sign' ? 1.015 : 1})`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {!dimWarning && <LivePulseDot color={LONG_ROT} frame={frame} size={6} />}
            <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 2, color: LONG_ROT }}>
              ▲ WARNING SIGN IF
            </span>
          </div>
          {g.warningSignIf.slice(0, 2).map((item, i) => {
            const wsRel = Math.max(0, sync.warningSignFrame - sync.guardrailsStart)
            const bEnter = spring({ frame: Math.max(0, localF - Math.min(24, wsRel) - i * 12), fps, config: { damping: 16, mass: 0.72 } })
            return (
              <div
                key={i}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 16,
                  opacity: bEnter,
                  transform: `translateX(${(1 - bEnter) * 18}px)`,
                }}
              >
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    background: mitAlpha(LONG_ROT, 0.16),
                    border: `1px solid ${LONG_ROT}`,
                    color: LONG_ROT,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: LONG_SANS,
                    fontWeight: 900,
                    fontSize: 18,
                    flexShrink: 0,
                  }}
                >
                  !
                </span>
                <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 25, color: LONG_TEXT, lineHeight: 1.32 }}>
                  {item}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {/* Offenlegungszeile + Abschluss-Sweep */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <BeatProgressTrack progress={sweep} color={accent} height={3} />
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingTop: 8,
            fontFamily: LONG_MONO,
            fontSize: 14,
            color: isFinalDisclosure ? LONG_TEXT : LONG_MUTED,
          }}
        >
          <span>{disclosureText}</span>
          <span>{(plan.kanalName || 'DailyMoat').toUpperCase()} · QUARTERLY EARNINGS</span>
        </div>
      </div>
    </AbsoluteFill>
  )
}
