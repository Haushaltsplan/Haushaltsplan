/**
 * Kapitel 5 (05:55 – 07:20): Guidance, Valuation & What To Watch Next
 * - Phase A: SVG Guidance-Range-Korridor (Low – Mid – High vs. gestrichelte Konsens-Linie)
 *            für Next Quarter & Full Year (oder edle Qualitative-Box falls keine Zahlen),
 *            3-Ebenen-Verdict-Banner (`BEAT & RAISE` / `BEAT & MAINTAIN` / `GUIDANCE CUT` / `MISS`)
 *            + Forward-Multiple-Bewertung.
 * - Phase B: Split-Screen Thesis Guardrails (`✓ THESIS INTACT IF` vs. `▲ WARNING SIGN IF`) + Disclosure.
 */
import { useMemo } from 'react'
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import {
  classifyGuidanceVerdict,
  formatMetricValue,
  getGuidanceBannerPresentation,
} from '../../../lib/youtube/earnings/earnings-math'
import { computeEarningsCh05Sync } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsVideoPlan, MetricUnit } from '../../../lib/youtube/earnings/earnings-types'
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
    <div style={{ marginTop: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED, marginBottom: 4 }}>
        <span>{label} RANGE</span>
        {mid != null && (
          <span style={{ color }}>MID: {formatMetricValue(mid, unit, currency)}</span>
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
        <circle cx={xMid} cy={24} r={5.5} fill={color} />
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
  // PHASE A: GUIDANCE RANGE CORRIDOR + VERDICT BANNER + FORWARD VALUATION
  // =========================================================================
  if (!showGuardrails) {
    const anim = spring({ frame, fps, config: { damping: 17, mass: 0.78 } })
    const hasNumericNq = g.guidanceLow != null || g.guidanceHigh != null
    const hasNumericFy = g.fullYearLow != null || g.fullYearHigh != null
    const focusValuation = focus.includes('multiple') || focus.includes('valuation')

    return (
      <AbsoluteFill style={{ padding: '80px 96px 56px', justifyContent: 'space-between', opacity: anim }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
              FORWARD OUTLOOK &amp; EXPECTATION BAR
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 54, color: LONG_TEXT, marginTop: 4 }}>
              Guidance Range vs. Wall Street Consensus
            </div>
          </div>

          <div
            style={{
              padding: '12px 24px',
              borderRadius: 16,
              background: mitAlpha(bannerColor, 0.16),
              border: `1.5px solid ${mitAlpha(bannerColor, 0.6)}`,
              fontFamily: LONG_DISPLAY,
              fontWeight: 900,
              fontSize: 26,
              color: bannerColor,
              letterSpacing: 1,
            }}
          >
            {banner.badge}
          </div>
        </div>

        {/* Hauptbereich: Links Next Quarter + Full Year Corridor, Rechts Forward Valuation */}
        <div style={{ display: 'flex', gap: 26, flex: 1, marginTop: 22, marginBottom: 16 }}>
          <div
            style={{
              flex: 1.45,
              background: EARNINGS_CARD,
              border: `1px solid ${!focusValuation ? mitAlpha(dirColor, 0.62) : EARNINGS_BORDER}`,
              borderRadius: 20,
              padding: '26px 30px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              opacity: focusValuation ? 0.38 : 1,
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: LONG_MUTED }}>
                    {g.periodLabel.toUpperCase()} · {g.metricLabel.toUpperCase()} OUTLOOK
                  </div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 42, color: LONG_TEXT, marginTop: 6 }}>
                    {hasNumericNq ? g.guidanceDisplay : g.direction}
                  </div>
                </div>

                {g.consensusValue != null && (
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.5, color: LONG_MUTED }}>CONSENSUS</div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 32, color: 'rgba(243,241,236,0.8)', marginTop: 4 }}>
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
                />
              )}

              {hasNumericFy && (
                <div style={{ marginTop: 18, paddingTop: 16, borderTop: `1px solid ${EARNINGS_BORDER}` }}>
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
                  />
                </div>
              )}
            </div>

            <div style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_MUTED, marginTop: 12, lineHeight: 1.4 }}>
              {g.summaryNote}
            </div>
          </div>

          {/* Rechte Karte: Forward Multiple & Valuation Context */}
          <div
            style={{
              flex: 0.78,
              background: EARNINGS_CARD,
              border: `1px solid ${focusValuation ? mitAlpha(accent, 0.78) : EARNINGS_BORDER}`,
              borderRadius: 20,
              padding: '26px 28px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: LONG_MUTED }}>
                {(g.forwardMultipleLabel || 'FORWARD VALUATION').toUpperCase()}
              </div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 64, color: accent, marginTop: 14, lineHeight: 1 }}>
                {g.forwardMultipleValue != null ? `${g.forwardMultipleValue.toFixed(1)}x` : 'N/A'}
              </div>
              <div style={{ fontFamily: LONG_SANS, fontSize: 19, color: LONG_TEXT, marginTop: 18, lineHeight: 1.45 }}>
                {g.forwardMultipleNote || `Updated valuation post-${ex.quarterLabel} results.`}
              </div>
            </div>

            <div style={{ borderTop: `1px solid ${EARNINGS_BORDER}`, paddingTop: 14, fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>
              POST-PRINT EXPECTATION CHECK
            </div>
          </div>
        </div>

        {/* Klassifiziertes Guidance-Urteil */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 24px',
            borderRadius: 16,
            background: mitAlpha(bannerColor, 0.12),
            border: `1px solid ${mitAlpha(bannerColor, 0.5)}`,
          }}
        >
          <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 20, color: LONG_TEXT }}>
            {banner.detail}
          </span>
          <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: bannerColor }}>
            GUIDANCE DIRECTION: {g.direction}
          </span>
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // PHASE B: SPLIT-SCREEN THESIS GUARDRAILS & DISCLOSURE
  // =========================================================================
  const localF = Math.max(0, frame - sync.guardrailsStart)
  const enter = spring({ frame: localF, fps, config: { damping: 17, mass: 0.78 } })
  const dimWarning = focus === 'thesis_intact'
  const dimIntact = focus === 'warning_sign'

  const disclosureText =
    plan.owned === true
      ? `Disclosure: I own shares of ${plan.companyName} (${plan.ticker}). Not financial advice.`
      : plan.owned === false
        ? `Disclosure: I do not own shares of ${plan.companyName} (${plan.ticker}). Not financial advice.`
        : 'Disclosure: Informational & educational analysis only. Not financial advice.'

  return (
    <AbsoluteFill style={{ padding: '80px 96px 52px', justifyContent: 'space-between', opacity: enter }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
            THESIS GUARDRAILS · WHAT TO WATCH NEXT
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 54, color: LONG_TEXT, marginTop: 4 }}>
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

      <div style={{ display: 'flex', gap: 28, flex: 1, marginTop: 26, marginBottom: 18 }}>
        {/* THESIS INTACT IF */}
        <div
          style={{
            flex: 1,
            background: EARNINGS_CARD,
            border: `1px solid ${dimIntact ? EARNINGS_BORDER : mitAlpha(LONG_GRUEN, 0.65)}`,
            borderRadius: 22,
            padding: '30px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 24,
            opacity: dimIntact ? 0.3 : 1,
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 2, color: LONG_GRUEN }}>
            ✓ THESIS INTACT IF
          </div>
          {g.thesisIntactIf.slice(0, 2).map((item, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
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
              <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 26, color: LONG_TEXT, lineHeight: 1.32 }}>
                {item}
              </span>
            </div>
          ))}
        </div>

        {/* WARNING SIGN IF */}
        <div
          style={{
            flex: 1,
            background: EARNINGS_CARD,
            border: `1px solid ${dimWarning ? EARNINGS_BORDER : mitAlpha(LONG_ROT, 0.65)}`,
            borderRadius: 22,
            padding: '30px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 24,
            opacity: dimWarning ? 0.3 : 1,
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, letterSpacing: 2, color: LONG_ROT }}>
            ▲ WARNING SIGN IF
          </div>
          {g.warningSignIf.slice(0, 2).map((item, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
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
              <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 26, color: LONG_TEXT, lineHeight: 1.32 }}>
                {item}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Offenlegungszeile */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingTop: 14,
          borderTop: `1px solid ${EARNINGS_BORDER}`,
          fontFamily: LONG_MONO,
          fontSize: 14,
          color: LONG_MUTED,
        }}
      >
        <span>{disclosureText}</span>
        <span>{(plan.kanalName || 'DailyMoat').toUpperCase()} · QUARTERLY EARNINGS</span>
      </div>
    </AbsoluteFill>
  )
}
