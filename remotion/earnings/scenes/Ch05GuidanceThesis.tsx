/**
 * Kapitel 5 (05:55 – 07:20): Guidance, Valuation & What To Watch Next
 * Cleanes Dark-UI (#0A0A0C / EARNINGS_CARD) im exakten Stil von Kapitel 1:
 * - Ruhige Ease-Out-Transitions (250–350ms), kein Wackeln, kein Dauer-Pulsieren (auch im Corridor SVG).
 * - Akt 1: Guidance Range Corridor (NQ + FY) vs. Wall Street (links) + Valuation Arc Gauge (rechts).
 * - Akt 2: Split-Screen Execution Guardrails (`✓ THESIS INTACT IF` vs. `▲ WARNING SIGN IF`) + ruhiger Disclosure-Footer.
 */
import { useMemo } from 'react'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import {
  classifyGuidanceVerdict,
  formatMetricValue,
  getGuidanceBannerPresentation,
} from '../../../lib/youtube/earnings/earnings-math'
import { computeEarningsCh05Sync, deriveCh01ReactionAnalysis, fitCleanBullet } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsVideoPlan, MetricUnit } from '../../../lib/youtube/earnings/earnings-types'
import { bereinigeFirmenname } from '../../../lib/youtube/longform/longform-sync'
import { EarningsCompanyLogo } from '../components/EarningsCompanyLogo'
import {
  AccentSheenOverlay,
  BeatProgressTrack,
  StaticStatusDot,
  TimelineStepPills,
  easeOutCubic,
  formatAnimatedDisplay,
  sceneOpacity,
} from '../components/EarningsMotion'
import {
  EARNINGS_AMBER,
  EARNINGS_BLUE,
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
  resolveGuidanceDirectionColor,
  resolveSemanticToneColor,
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

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, marginBottom: 4 }}>
        <span>{label} RANGE</span>
        {mid != null && (
          <span style={{ color, fontWeight: 800 }}>MID: {formatAnimatedDisplay(formatMetricValue(mid, unit, currency), progress)}</span>
        )}
      </div>
      <svg width="100%" height={48} viewBox="0 0 500 48" style={{ display: 'block' }}>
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
        <circle cx={xMid} cy={24} r={9} fill={mitAlpha(color, 0.22)} opacity={progress} />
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
  const ex = plan.extraction
  const g = ex.guidance
  const accent = plan.accentColor || '#E9B44C'
  const cleanCompany = bereinigeFirmenname(ex.companyName)
  const { beat } = activeEarningsBeatAt(beats, frame)
  const focus = (beat?.focusTarget ?? '').toLowerCase()

  const sync = useMemo(
    () => computeEarningsCh05Sync({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const reactionVerdict = useMemo(() => deriveCh01ReactionAnalysis(ex), [ex])
  const showGuardrails = sync.showGuardrailsAt(frame, beat?.visualType, focus)

  const dirColor = resolveGuidanceDirectionColor(g.direction)
  const fyDirColor = resolveGuidanceDirectionColor(g.fullYearDirection ?? g.direction)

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
  const bannerColor = resolveSemanticToneColor(banner.tone)

  // =========================================================================
  // AKT 1: GUIDANCE CORRIDOR + VALUATION ARC GAUGE (1:1 FOCUS SWITCH)
  // =========================================================================
  if (!showGuardrails) {
    const stageOpacity = sceneOpacity(frame, 6)
    const corridorGrow = easeOutCubic(frame, 0, 22)
    const fyReveal = easeOutCubic(frame, sync.guidanceFyFrame, 24)
    const valProg = easeOutCubic(frame, sync.valuationFrame, 30)
    const hasNumericNq = g.guidanceLow != null || g.guidanceHigh != null
    const hasNumericFy = g.fullYearLow != null || g.fullYearHigh != null
    const focusValuation =
      frame >= sync.valuationFrame || focus.includes('multiple') || focus.includes('valuation')
    const focusCredibility =
      !focusValuation && sync.credibilityFrame != null && frame >= sync.credibilityFrame
    const stageProg = Math.min(1, frame / Math.max(1, sync.guardrailsStart))
    const credTrackRecord = ex.priorQuarterContext?.guidanceTrackRecord
      ? fitCleanBullet(ex.priorQuarterContext.guidanceTrackRecord, ex.priorQuarterContext.guidanceTrackRecord, { maxLen: 92 })
      : null
    const rxPct = ex.stockReactionPct
    const rxText = rxPct != null ? `${rxPct > 0 ? '+' : ''}${rxPct.toFixed(1)}%` : 'PRINT'
    const rxTone = rxPct == null ? EARNINGS_SILVER : rxPct > 0.2 ? LONG_GRUEN : rxPct < -0.2 ? LONG_ROT : EARNINGS_SILVER

    const conciseGuidanceNote = fitCleanBullet(
      g.summaryNote,
      `Guidance tracks ${g.direction.toLowerCase()} relative to Wall Street expectations.`,
      { maxLen: 84 },
    )
    const conciseValuationNote = fitCleanBullet(
      g.forwardMultipleNote,
      `Updated valuation post-${ex.quarterLabel} results.`,
      { maxLen: 84 },
    )

    return (
      <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: stageOpacity }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 20 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={42} variant="badge" />
              <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 2, color: accent, fontWeight: 700 }}>
                CHAPTER 05 · FORWARD OUTLOOK &amp; VALUATION
              </div>
              <TimelineStepPills current={focusValuation ? 1 : 0} total={3} color={accent} />
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 6 }}>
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
              fontSize: 24,
              color: bannerColor,
              letterSpacing: 1,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              flexShrink: 0,
            }}
          >
            <StaticStatusDot color={bannerColor} size={6} />
            <span>{banner.badge}</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 26, flex: 1, marginTop: 16, marginBottom: 14 }}>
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
              opacity: focusValuation ? 0.45 : 1,
              transform: 'scale(1)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {!focusValuation && <AccentSheenOverlay localFrame={frame} startFrame={2} durationFrames={28} color={dirColor} />}
            <div style={{ position: 'absolute', right: 24, bottom: 52, pointerEvents: 'none' }}>
              <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={dirColor} size={118} variant="watermark" />
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.6, color: LONG_MUTED }}>
                    {g.periodLabel.toUpperCase()} · {g.metricLabel.toUpperCase()} OUTLOOK
                  </div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 40, color: LONG_TEXT, marginTop: 6 }}>
                    {hasNumericNq ? g.guidanceDisplay : g.direction}
                  </div>
                </div>

                {g.consensusValue != null && (
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.5, color: LONG_MUTED }}>CONSENSUS</div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 30, color: 'rgba(243,241,236,0.82)', marginTop: 4 }}>
                      {g.consensusDisplay}
                    </div>
                    {g.deltaDisplay && (
                      <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, color: dirColor, marginTop: 2 }}>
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
                  progress={corridorGrow}
                />
              )}

              {hasNumericFy && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${EARNINGS_BORDER}`, opacity: Math.max(0.35, fyReveal) }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_TEXT, fontWeight: 700 }}>
                      {(g.fullYearPeriodLabel ?? 'FULL YEAR').toUpperCase()}: {g.fullYearDisplay}
                    </span>
                    <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: fyDirColor, fontWeight: 700 }}>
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
                    color={fyDirColor}
                    progress={Math.max(corridorGrow * 0.4, fyReveal)}
                  />
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {credTrackRecord && (
                <div
                  style={{
                    padding: '10px 14px',
                    borderRadius: 12,
                    background: focusCredibility ? mitAlpha(accent, 0.14) : 'rgba(243,241,236,0.03)',
                    border: `1.5px solid ${focusCredibility ? mitAlpha(accent, 0.72) : EARNINGS_BORDER}`,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  {focusCredibility && <StaticStatusDot color={accent} size={5} />}
                  <span style={{ fontFamily: LONG_MONO, fontSize: 11.5, letterSpacing: 1.2, color: focusCredibility ? accent : LONG_MUTED, fontWeight: 800, flexShrink: 0 }}>
                    GUIDANCE CREDIBILITY
                  </span>
                  <span style={{ fontFamily: LONG_SANS, fontSize: 16, color: focusCredibility ? LONG_TEXT : LONG_MUTED, lineHeight: 1.25 }}>
                    {credTrackRecord}
                  </span>
                </div>
              )}
              <div style={{ borderTop: `1px solid ${EARNINGS_BORDER}`, paddingTop: 12, fontFamily: LONG_SANS, fontSize: 18.5, color: LONG_MUTED, lineHeight: 1.36 }}>
                • {conciseGuidanceNote}
              </div>
            </div>
          </div>

          {/* Rechte Karte: Valuation Arc Gauge ODER After-Hours Market Verdict (kein riesiges N/A!) */}
          <div
            style={{
              flex: 0.78,
              background: EARNINGS_CARD,
              border: `1.5px solid ${focusValuation ? mitAlpha(g.forwardMultipleValue != null ? EARNINGS_BLUE : rxTone, 0.85) : EARNINGS_BORDER}`,
              borderRadius: 20,
              padding: '24px 28px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              opacity: !focusValuation ? 0.56 : 1,
              transform: 'scale(1)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {focusValuation && (
              <AccentSheenOverlay
                localFrame={Math.max(0, frame - sync.valuationFrame)}
                startFrame={0}
                durationFrames={28}
                color={g.forwardMultipleValue != null ? EARNINGS_BLUE : rxTone}
              />
            )}
            {g.forwardMultipleValue != null ? (
              <>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {focusValuation && <StaticStatusDot color={EARNINGS_BLUE} size={5} />}
                    <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 1.6, color: focusValuation ? EARNINGS_BLUE : LONG_MUTED, fontWeight: 700 }}>
                      {(g.forwardMultipleLabel || 'FORWARD VALUATION').toUpperCase()}
                    </span>
                  </div>

                  <div style={{ marginTop: 16 }}>
                    <ValuationArcGaugeSvg multiple={g.forwardMultipleValue} color={EARNINGS_BLUE} progress={focusValuation ? valProg : corridorGrow * 0.5} />
                  </div>

                  <div style={{ fontFamily: LONG_SANS, fontSize: 19, color: LONG_TEXT, marginTop: 14, lineHeight: 1.4 }}>
                    • {conciseValuationNote}
                  </div>
                </div>

                <div
                  style={{
                    borderTop: `1px solid ${EARNINGS_BORDER}`,
                    paddingTop: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>AFTER-HOURS VERDICT</span>
                    <span
                      style={{
                        padding: '3px 9px',
                        borderRadius: 999,
                        background: mitAlpha(accent, 0.16),
                        border: `1px solid ${mitAlpha(accent, 0.45)}`,
                        fontFamily: LONG_MONO,
                        fontSize: 11,
                        fontWeight: 800,
                        color: accent,
                      }}
                    >
                      {reactionVerdict.marketSignalBadge}
                    </span>
                  </div>
                  <div style={{ fontFamily: LONG_SANS, fontSize: 16.5, color: 'rgba(243,241,236,0.88)', lineHeight: 1.3 }}>
                    {reactionVerdict.overreactionCheck}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {focusValuation && <StaticStatusDot color={rxTone} size={5} />}
                    <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 1.6, color: focusValuation ? rxTone : LONG_MUTED, fontWeight: 700 }}>
                      AFTER-HOURS VERDICT
                    </span>
                  </div>
                  <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={rxTone} size={34} variant="badge" />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', margin: '10px 0' }}>
                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 64, color: rxTone, lineHeight: 1 }}>
                    {formatAnimatedDisplay(rxText, focusValuation ? Math.max(0.25, valProg) : 0.9)}
                  </div>
                  <span
                    style={{
                      marginTop: 12,
                      padding: '5px 14px',
                      borderRadius: 999,
                      background: mitAlpha(rxTone, 0.16),
                      border: `1px solid ${mitAlpha(rxTone, 0.5)}`,
                      fontFamily: LONG_MONO,
                      fontSize: 12,
                      fontWeight: 800,
                      letterSpacing: 1.3,
                      color: rxTone,
                    }}
                  >
                    {reactionVerdict.marketSignalBadge}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: `1px solid ${EARNINGS_BORDER}`, paddingTop: 14 }}>
                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 700, fontSize: 19, color: LONG_TEXT, lineHeight: 1.32 }}>
                    {reactionVerdict.overreactionCheck}
                  </div>
                  <div style={{ fontFamily: LONG_SANS, fontSize: 16.5, color: LONG_MUTED, lineHeight: 1.34 }}>
                    • {reactionVerdict.verdictSummary}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            padding: '14px 22px 11px',
            borderRadius: 16,
            background: mitAlpha(bannerColor, 0.12),
            border: `1.5px solid ${mitAlpha(bannerColor, 0.5)}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 19, color: LONG_TEXT }}>{banner.detail}</span>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: bannerColor, fontWeight: 800 }}>GUIDANCE: {g.direction}</span>
          </div>
          <BeatProgressTrack progress={stageProg} color={bannerColor} height={3} />
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // AKT 2: SPLIT-SCREEN GUARDRAILS & RUHIGER DISCLOSURE-FOOTER
  // =========================================================================
  const localF = Math.max(0, frame - sync.guardrailsStart)
  const enter = sceneOpacity(localF)
  const isFinalDisclosure = frame >= sync.disclosureFrame || focus === 'final_disclosure'
  const dimWarning = !isFinalDisclosure && (focus === 'thesis_intact' || frame < sync.warningSignFrame)
  const dimIntact = !isFinalDisclosure && (focus === 'warning_sign' || frame >= sync.warningSignFrame)
  const sweep = Math.min(1, localF / Math.max(30, durationInFrames - sync.guardrailsStart))

  const disclosureText =
    plan.owned === true
      ? `Disclosure: I own shares of ${plan.companyName} (${plan.ticker}). Not financial advice.`
      : plan.owned === false
        ? `Disclosure: I do not own shares of ${plan.companyName} (${plan.ticker}). Not financial advice.`
        : 'Disclosure: Informational & educational analysis only. Not financial advice.'

  return (
    <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: enter }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={36} variant="badge" />
            <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 2, color: accent, fontWeight: 700 }}>
              THESIS GUARDRAILS · WHAT TO WATCH NEXT
            </div>
            <TimelineStepPills current={2} total={3} color={accent} />
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 6 }}>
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
            fontSize: 14.5,
            letterSpacing: 1.4,
          }}
        >
          {banner.badge}
        </span>
      </div>

      <div style={{ display: 'flex', gap: 28, flex: 1, marginTop: 20, marginBottom: 16 }}>
        {/* THESIS INTACT IF */}
        <div
          style={{
            flex: 1,
            background: EARNINGS_CARD,
            border: `1.5px solid ${dimIntact ? EARNINGS_BORDER : mitAlpha(LONG_GRUEN, 0.72)}`,
            borderRadius: 22,
            padding: '28px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 24,
            opacity: dimIntact ? 0.36 : 1,
            transform: 'scale(1)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {!dimIntact && <StaticStatusDot color={LONG_GRUEN} size={6} />}
            <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 2, color: LONG_GRUEN }}>
              ✓ THESIS INTACT IF
            </span>
          </div>
          {g.thesisIntactIf.slice(0, 2).map((item, i) => {
            const tiSpan = Math.max(30, sync.warningSignFrame - sync.thesisIntactFrame)
            const staggerTi = Math.min(90, Math.max(18, Math.round(tiSpan * 0.42)))
            const bEnter = easeOutCubic(frame, sync.thesisIntactFrame + i * staggerTi, 14)
            const conciseItem = fitCleanBullet(item, item, { maxLen: 88 })
            return (
              <div
                key={i}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 16,
                  opacity: bEnter,
                  transform: `translateY(${((1 - bEnter) * 10).toFixed(2)}px)`,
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
                <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 23, color: LONG_TEXT, lineHeight: 1.34 }}>
                  {conciseItem}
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
            border: `1.5px solid ${dimWarning ? EARNINGS_BORDER : mitAlpha(LONG_ROT, 0.72)}`,
            borderRadius: 22,
            padding: '28px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 24,
            opacity: dimWarning ? 0.36 : 1,
            transform: 'scale(1)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {!dimWarning && <StaticStatusDot color={LONG_ROT} size={6} />}
            <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 2, color: LONG_ROT }}>
              ▲ WARNING SIGN IF
            </span>
          </div>
          {g.warningSignIf.slice(0, 2).map((item, i) => {
            const wsSpan = Math.max(30, sync.disclosureFrame - sync.warningSignFrame)
            const staggerWs = Math.min(90, Math.max(18, Math.round(wsSpan * 0.42)))
            const bEnter = easeOutCubic(frame, sync.warningSignFrame + i * staggerWs, 14)
            const conciseItem = fitCleanBullet(item, item, { maxLen: 88 })
            return (
              <div
                key={i}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 16,
                  opacity: Math.max(0.25, bEnter),
                  transform: `translateY(${((1 - bEnter) * 10).toFixed(2)}px)`,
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
                <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 23, color: LONG_TEXT, lineHeight: 1.34 }}>
                  {conciseItem}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {/* Offenlegungszeile */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <BeatProgressTrack progress={sweep} color={accent} height={3} />
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingTop: 8,
            fontFamily: LONG_MONO,
            fontSize: 14.5,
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
