/**
 * Kapitel 3 (02:55 – 04:25): Margins, Cash Flow & Forensic Check
 * 3-Stufen Motion-Showcase ohne Standbilder:
 * - Stufe A (Voice-Synced Margin Ladder): Aktive Marge leuchtet per Stimme/Beat auf, Count-Up-% & bps-Pops.
 * - Stufe B (Cash Conversion Ring + Buybacks vs. SBC): Animierter FCF-Conversion-Ring, vertikale SVG-Balken
 *   & dynamischer Spotlight-Wechsel von Cash Conversion (links) -> Buybacks vs. SBC (rechts).
 * - Stufe C (Balance Sheet Fortress Stage): Cash-vs.-Debt Tug-of-War Bar + Rolling Net-Cash Counter → Chapter 04.
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { formatMetricValue } from '../../../lib/youtube/earnings/earnings-math'
import { computeEarningsCh03Sync } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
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

function ConversionRingSvg({ pct, progress, color }: { pct: number; progress: number; color: string }) {
  const r = 34
  const c = 2 * Math.PI * r
  const clampedPct = Math.max(0, Math.min(100, pct))
  const dash = (clampedPct / 100) * c * progress
  return (
    <svg width={84} height={84} viewBox="0 0 84 84" style={{ display: 'block' }}>
      <circle cx={42} cy={42} r={r} fill="none" stroke="rgba(243,241,236,0.1)" strokeWidth={7} />
      <circle
        cx={42}
        cy={42}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={7}
        strokeLinecap="round"
        strokeDasharray={`${dash.toFixed(1)} ${c.toFixed(1)}`}
        transform="rotate(-90 42 42)"
      />
      <text x={42} y={47} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={14} fontWeight={900}>
        {Math.round(pct * progress)}%
      </text>
    </svg>
  )
}

export function Ch03MarginsCashForensic({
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
  const accent = plan.accentColor || '#E9B44C'
  const { beat } = activeEarningsBeatAt(beats, frame)
  const focus = (beat?.focusTarget ?? '').toLowerCase()

  const sync = useMemo(
    () => computeEarningsCh03Sync({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const showCashPhase = sync.showCashPhaseAt(frame, beat?.visualType)

  const mc = ex.marginCashflow
  const visibleMargins = mc.margins.filter((m) => !(ex.excludeGrossMargin && m.id === 'gross_margin')).slice(0, 4)

  // =========================================================================
  // STUFE A: VOICE-SYNCED MARGIN LADDER + ACCOUNTING BRIDGE
  // =========================================================================
  if (!showCashPhase) {
    const enter = spring({ frame, fps, config: { damping: 17, mass: 0.78 } })
    const focusNote = focus.includes('accounting') || focus.includes('note')
    const activeMarginId = focusNote ? null : sync.activeMarginIdAt(frame, focus)
    const maxPct = Math.max(...visibleMargins.map((m) => Math.max(m.actualPct ?? 0, m.priorYearPct ?? 0)), 40)
    const camStyle = computeLivingCameraStyle(frame, Math.max(45, sync.cashPhaseStart), 1.016)
    const phaseProg = Math.min(1, frame / Math.max(1, sync.cashPhaseStart))

    return (
      <AbsoluteFill style={{ padding: '78px 96px 52px', justifyContent: 'space-between', opacity: enter, ...camStyle }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
              PROFITABILITY &amp; ACCOUNTING QUALITY
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 52, color: LONG_TEXT, marginTop: 4 }}>
              Margin Ladder &amp; Operating Leverage
            </div>
          </div>
          {beat?.highlightBadge && (
            <span
              style={{
                padding: '7px 15px',
                borderRadius: 999,
                background: mitAlpha(accent, 0.16),
                border: `1px solid ${mitAlpha(accent, 0.48)}`,
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 13,
                color: accent,
              }}
            >
              {beat.highlightBadge}
            </span>
          )}
        </div>

        <div
          style={{
            flex: 1,
            background: EARNINGS_CARD,
            border: `1px solid ${!focusNote ? mitAlpha(accent, 0.45) : EARNINGS_BORDER}`,
            borderRadius: 22,
            padding: '26px 34px',
            marginTop: 18,
            marginBottom: 14,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: focusNote ? 0.4 : 1,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.8, color: LONG_MUTED }}>
            <span>MARGIN PROFILE (ACTUAL VS. PRIOR YEAR MARKER)</span>
            <span>YOY DELTA IN BASIS POINTS</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 22, marginTop: 10 }}>
            {visibleMargins.map((m, idx) => {
              const barGrow = spring({ frame: Math.max(0, frame - idx * 6), fps, config: { damping: 16, mass: 0.72 } })
              const bps = m.diffBps ?? 0
              const bpsColor = m.diffBps == null ? EARNINGS_SILVER : bps >= 0 ? LONG_GRUEN : LONG_ROT
              const actualW = Math.max(4, Math.min(100, ((m.actualPct ?? 0) / maxPct) * 92 * barGrow))
              const priorPos = m.priorYearPct != null ? Math.max(2, Math.min(96, (m.priorYearPct / maxPct) * 92)) : null
              const isRowFocused = activeMarginId === m.id
              const rowDim = Boolean(activeMarginId && !isRowFocused)
              const bpsPop = Math.max(0, Math.min(1, (frame - idx * 6 - 10) / 8))

              return (
                <div
                  key={m.id}
                  style={{
                    padding: '10px 14px',
                    borderRadius: 14,
                    border: `1.5px solid ${isRowFocused ? mitAlpha(bpsColor, 0.72) : 'transparent'}`,
                    background: isRowFocused ? 'rgba(243,241,236,0.04)' : 'transparent',
                    opacity: rowDim ? 0.52 : 1,
                    transform: `scale(${isRowFocused ? 1.015 : 1})`,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 9 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {isRowFocused && <LivePulseDot color={bpsColor} frame={frame} size={5} />}
                      <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 23, color: LONG_TEXT }}>
                        {m.label}
                      </span>
                      <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>
                        ({m.accountingBasis})
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                      {m.priorYearPct != null && (
                        <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED }}>
                          Prior: {m.priorYearPct.toFixed(1)}%
                        </span>
                      )}
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: LONG_TEXT }}>
                        {m.actualPct != null ? formatAnimatedDisplay(`${m.actualPct.toFixed(1)}%`, barGrow) : '—'}
                      </span>
                      {m.diffBpsDisplay && (
                        <span
                          style={{
                            padding: '5px 12px',
                            borderRadius: 8,
                            background: mitAlpha(bpsColor, 0.14),
                            border: `1px solid ${mitAlpha(bpsColor, 0.45)}`,
                            fontFamily: LONG_MONO,
                            fontWeight: 800,
                            fontSize: 14,
                            color: bpsColor,
                            opacity: bpsPop,
                          }}
                        >
                          {m.diffBpsDisplay}
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ position: 'relative', height: 14, borderRadius: 7, background: 'rgba(243,241,236,0.06)' }}>
                    <div
                      style={{
                        width: `${actualW}%`,
                        height: '100%',
                        borderRadius: 7,
                        background: bps >= 0 ? LONG_GRUEN : accent,
                      }}
                    />
                    {priorPos != null && (
                      <div
                        style={{
                          position: 'absolute',
                          left: `${priorPos}%`,
                          top: -4,
                          bottom: -4,
                          width: 3,
                          borderRadius: 2,
                          background: '#F3F1EC',
                          opacity: 0.75,
                        }}
                      />
                    )}
                  </div>
                </div>
              )
            })}
          </div>
          <BeatProgressTrack progress={phaseProg} color={accent} height={3} />
        </div>

        <div
          style={{
            padding: '14px 22px',
            borderRadius: 16,
            background: EARNINGS_CARD,
            border: `1.5px solid ${focusNote ? mitAlpha(accent, 0.85) : EARNINGS_BORDER}`,
            display: 'flex',
            alignItems: 'center',
            gap: 16,
          }}
        >
          {focusNote && <LivePulseDot color={accent} frame={frame} size={6} />}
          <span
            style={{
              padding: '5px 12px',
              borderRadius: 8,
              background: mitAlpha(accent, 0.14),
              border: `1px solid ${mitAlpha(accent, 0.45)}`,
              fontFamily: LONG_MONO,
              fontWeight: 700,
              fontSize: 12,
              letterSpacing: 1.4,
              color: accent,
              flexShrink: 0,
            }}
          >
            ACCOUNTING &amp; BRIDGE NOTE
          </span>
          <span style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_TEXT }}>
            {mc.oneTimeOrAccountingNote ||
              ex.forensicQuality?.earningsQuality.gaapVsNonGaapNote ||
              'No material non-recurring adjustments or GAAP/Non-GAAP distortions flagged.'}
          </span>
        </div>
      </AbsoluteFill>
    )
  }

  const cc = ex.forensicQuality?.cashConversion
  const ca = ex.forensicQuality?.capitalAllocation
  const bs = ex.balanceSheet
  const netCashM = bs?.netCashM ?? (bs?.cashM != null && bs?.debtM != null ? bs.cashM - bs.debtM : null)
  const netCashColor = netCashM == null ? EARNINGS_SILVER : netCashM >= 0 ? LONG_GRUEN : accent
  const hasBalanceValues = Boolean(bs && (bs.cashM != null || bs.debtM != null))
  const showBalanceStage = hasBalanceValues && (frame >= sync.balanceSheetFrame || focus.includes('balance'))

  // =========================================================================
  // STUFE C: DEDIZIERTE BALANCE SHEET FORTRESS STAGE
  // =========================================================================
  if (showBalanceStage && bs) {
    const bsLocalF = Math.max(0, frame - sync.balanceSheetFrame)
    const bsEnter = spring({ frame: bsLocalF, fps, config: { damping: 17, mass: 0.76 } })
    const barGrow = spring({ frame: Math.max(0, bsLocalF - 3), fps, config: { damping: 17, mass: 0.8 } })
    const bsCam = computeLivingCameraStyle(bsLocalF, Math.max(45, durationInFrames - sync.balanceSheetFrame), 1.016)
    const cashV = bs.cashM ?? 0
    const debtV = bs.debtM ?? 0
    const maxBs = Math.max(cashV, debtV, 1)
    const sweep = interpolate(bsLocalF, [0, 42], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })

    return (
      <AbsoluteFill style={{ padding: '78px 96px 52px', justifyContent: 'space-between', opacity: bsEnter, ...bsCam }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 18 }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2.2, color: netCashColor }}>
              BALANCE SHEET FORTRESS · LIQUIDITY VS. LEVERAGE
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 50, color: LONG_TEXT, marginTop: 4 }}>
              Does the Balance Sheet Back the Thesis?
            </div>
          </div>
          {cc?.fcfConversionPct != null && (
            <span
              style={{
                padding: '7px 14px',
                borderRadius: 12,
                background: EARNINGS_CARD,
                border: `1px solid ${EARNINGS_BORDER}`,
                fontFamily: LONG_MONO,
                fontSize: 13,
                color: LONG_GRUEN,
                fontWeight: 800,
              }}
            >
              FCF CONV. {cc.fcfConversionPct.toFixed(0)}%
            </span>
          )}
        </div>

        <div
          style={{
            flex: 1,
            margin: '18px 0 14px',
            background: EARNINGS_CARD,
            border: `1.5px solid ${mitAlpha(netCashColor, 0.72)}`,
            borderRadius: 24,
            padding: '32px 38px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <LivePulseDot color={netCashColor} frame={frame} size={7} />
                <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.8, color: netCashColor, fontWeight: 800 }}>
                  {netCashM != null && netCashM >= 0 ? 'NET CASH POSITION' : 'NET DEBT POSITION'}
                </span>
              </div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 64, color: netCashColor, marginTop: 8, lineHeight: 1 }}>
                {netCashM != null
                  ? formatAnimatedDisplay(formatMetricValue(Math.abs(netCashM), 'money_m', ex.currency), barGrow)
                  : 'SOLID'}
              </div>
            </div>

            {ca?.dilutedShareCountYoYPct != null && (
              <div
                style={{
                  padding: '12px 20px',
                  borderRadius: 14,
                  background: 'rgba(243,241,236,0.03)',
                  border: `1px solid ${EARNINGS_BORDER}`,
                  textAlign: 'right',
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED }}>DILUTED SHARES YOY</div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: ca.dilutedShareCountYoYPct <= 0 ? LONG_GRUEN : LONG_ROT }}>
                  {ca.dilutedShareCountYoYPct > 0 ? '+' : ''}
                  {ca.dilutedShareCountYoYPct.toFixed(1)}%
                </div>
              </div>
            )}
          </div>

          {/* Cash vs Debt Tug-of-War Bars */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22, margin: '10px 0' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_GRUEN, fontWeight: 700 }}>CASH &amp; MARKETABLE SECURITIES</span>
                <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: LONG_TEXT }}>
                  {bs.cashM != null ? formatAnimatedDisplay(formatMetricValue(bs.cashM, 'money_m', ex.currency), barGrow) : '—'}
                </span>
              </div>
              <div style={{ height: 22, borderRadius: 11, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
                <div style={{ width: `${Math.max(8, (cashV / maxBs) * 100) * barGrow}%`, height: '100%', borderRadius: 11, background: LONG_GRUEN }} />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_ROT, fontWeight: 700 }}>TOTAL DEBT</span>
                <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: LONG_TEXT }}>
                  {bs.debtM != null ? formatAnimatedDisplay(formatMetricValue(bs.debtM, 'money_m', ex.currency), barGrow) : '—'}
                </span>
              </div>
              <div style={{ height: 22, borderRadius: 11, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
                <div style={{ width: `${Math.max(8, (debtV / maxBs) * 100) * barGrow}%`, height: '100%', borderRadius: 11, background: LONG_ROT }} />
              </div>
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontFamily: LONG_SANS, fontSize: 19, color: LONG_TEXT }}>{bs.summary}</span>
              <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, color: accent }}>NEXT: CHAPTER 04 →</span>
            </div>
            <BeatProgressTrack progress={sweep} color={netCashColor} height={4} />
          </div>
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // STUFE B: CASH CONVERSION RING + CAPITAL ALLOCATION (BUYBACKS VS. SBC)
  // =========================================================================
  const localF = Math.max(0, frame - sync.cashPhaseStart)
  const anim = spring({ frame: localF, fps, config: { damping: 17, mass: 0.78 } })
  const barGrow = spring({ frame: Math.max(0, localF - 3), fps, config: { damping: 17, mass: 0.8 } })
  const camCash = computeLivingCameraStyle(localF, Math.max(45, sync.balanceSheetFrame - sync.cashPhaseStart), 1.015)

  const incM = cc?.incomeActualM ?? null
  const fcfM = cc?.fcfActualM ?? mc.fcfActualM ?? null
  const capexM = cc?.capexActualM ?? mc.capexActualM ?? null
  const maxCashBar = Math.max(Math.abs(incM ?? 0), Math.abs(fcfM ?? 0), Math.abs(capexM ?? 0), 1)

  const buybacksM = ca?.buybacksM ?? 0
  const sbcM = ca?.sbcM ?? 0
  const maxCapBar = Math.max(Math.abs(buybacksM), Math.abs(sbcM), 1)
  const shareYoY = ca?.dilutedShareCountYoYPct
  const shareColor = shareYoY == null ? EARNINGS_SILVER : shareYoY <= 0 ? LONG_GRUEN : LONG_ROT
  const focusCapAlloc = focus.includes('capital') || frame >= sync.capitalAllocationFrame
  const sbcRatioPct = ca?.sbcToBuybacksPct ?? (buybacksM > 0 ? Math.min(100, (sbcM / buybacksM) * 100) : null)

  return (
    <AbsoluteFill style={{ padding: '78px 96px 52px', justifyContent: 'space-between', opacity: anim, ...camCash }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
            FORENSIC CASH, CAPEX &amp; CAPITAL ALLOCATION
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 52, color: LONG_TEXT, marginTop: 4 }}>
            Cash Machine vs. Share Dilution
          </div>
        </div>
        {cc?.fcfConversionPct != null && (
          <div
            style={{
              padding: '8px 18px',
              borderRadius: 16,
              background: mitAlpha(LONG_GRUEN, 0.12),
              border: `1px solid ${mitAlpha(LONG_GRUEN, 0.45)}`,
              display: 'flex',
              alignItems: 'center',
              gap: 14,
            }}
          >
            <ConversionRingSvg pct={cc.fcfConversionPct} progress={barGrow} color={LONG_GRUEN} />
            <div>
              <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.4, color: LONG_MUTED }}>FCF CONVERSION</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: LONG_GRUEN }}>
                {cc.fcfConversionPct.toFixed(1)}%
              </div>
            </div>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 28, flex: 1, marginTop: 18, marginBottom: 14 }}>
        {/* Linke Karte */}
        <div
          style={{
            flex: 1,
            background: EARNINGS_CARD,
            border: `1.5px solid ${!focusCapAlloc ? mitAlpha(LONG_GRUEN, 0.7) : EARNINGS_BORDER}`,
            borderRadius: 20,
            padding: '24px 28px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: focusCapAlloc && !focus.includes('cash') ? 0.42 : 1,
            transform: `scale(${!focusCapAlloc ? 1.015 : 1})`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {!focusCapAlloc && <LivePulseDot color={LONG_GRUEN} frame={frame} size={5} />}
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.7, color: !focusCapAlloc ? LONG_GRUEN : LONG_MUTED }}>
              EARNINGS QUALITY · INCOME VS. FCF &amp; CAPEX
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 26, height: 225, padding: '14px 8px 0' }}>
            {[
              { label: cc?.incomeMetricLabel ?? 'Net Income', val: incM, col: EARNINGS_SILVER },
              { label: 'Free Cash Flow', val: fcfM, col: LONG_GRUEN },
              { label: 'CapEx', val: capexM, col: accent },
            ].map((bar) => (
              <div
                key={bar.label}
                style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}
              >
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 25, color: bar.col, marginBottom: 8 }}>
                  {bar.val != null ? formatAnimatedDisplay(formatMetricValue(bar.val, 'money_m', ex.currency), barGrow) : '—'}
                </div>
                <div
                  style={{
                    width: '68%',
                    height: `${bar.val != null ? Math.max(14, Math.round((Math.abs(bar.val) / maxCashBar) * 135 * barGrow)) : 14}px`,
                    borderRadius: '10px 10px 4px 4px',
                    background: `linear-gradient(180deg, ${bar.col} 0%, ${mitAlpha(bar.col, 0.35)} 100%)`,
                    border: `1px solid ${mitAlpha(bar.col, 0.68)}`,
                  }}
                />
                <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_TEXT, marginTop: 10, textAlign: 'center' }}>
                  {bar.label.toUpperCase()}
                </div>
              </div>
            ))}
          </div>

          <div style={{ borderTop: `1px solid ${EARNINGS_BORDER}`, paddingTop: 12, fontFamily: LONG_SANS, fontSize: 16, color: LONG_MUTED }}>
            {cc?.workingCapitalNote || 'Operating cash conversion tracked cleanly against capital intensity.'}
          </div>
        </div>

        {/* Rechte Karte: Buybacks vs SBC */}
        <div
          style={{
            flex: 1,
            background: EARNINGS_CARD,
            border: `1.5px solid ${focusCapAlloc ? mitAlpha(accent, 0.78) : EARNINGS_BORDER}`,
            borderRadius: 20,
            padding: '24px 28px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: !focusCapAlloc ? 0.56 : 1,
            transform: `scale(${focusCapAlloc ? 1.015 : 1})`,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {focusCapAlloc && <LivePulseDot color={accent} frame={frame} size={5} />}
              <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.7, color: focusCapAlloc ? accent : LONG_MUTED }}>
                BUYBACKS VS. SBC DILUTION
              </span>
            </div>
            {shareYoY != null && (
              <span
                style={{
                  padding: '5px 12px',
                  borderRadius: 999,
                  background: mitAlpha(shareColor, 0.16),
                  border: `1px solid ${mitAlpha(shareColor, 0.55)}`,
                  fontFamily: LONG_MONO,
                  fontWeight: 800,
                  fontSize: 13,
                  color: shareColor,
                }}
              >
                SHARES {shareYoY > 0 ? '+' : ''}
                {shareYoY.toFixed(1)}% YOY
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 36, height: 210, padding: '14px 24px 0' }}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: LONG_GRUEN, marginBottom: 8 }}>
                {ca?.buybacksM != null ? formatAnimatedDisplay(formatMetricValue(ca.buybacksM, 'money_m', ex.currency), barGrow) : '—'}
              </div>
              <div
                style={{
                  width: '68%',
                  height: `${ca?.buybacksM != null ? Math.max(14, Math.round((Math.abs(buybacksM) / maxCapBar) * 125 * barGrow)) : 14}px`,
                  borderRadius: '10px 10px 4px 4px',
                  background: `linear-gradient(180deg, ${LONG_GRUEN} 0%, ${mitAlpha(LONG_GRUEN, 0.35)} 100%)`,
                  border: `1px solid ${mitAlpha(LONG_GRUEN, 0.68)}`,
                }}
              />
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_TEXT, marginTop: 10 }}>BUYBACKS</div>
            </div>

            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: LONG_ROT, marginBottom: 8 }}>
                {ca?.sbcM != null ? formatAnimatedDisplay(formatMetricValue(ca.sbcM, 'money_m', ex.currency), barGrow) : '—'}
              </div>
              <div
                style={{
                  width: '68%',
                  height: `${ca?.sbcM != null ? Math.max(14, Math.round((Math.abs(sbcM) / maxCapBar) * 125 * barGrow)) : 14}px`,
                  borderRadius: '10px 10px 4px 4px',
                  background: `linear-gradient(180deg, ${LONG_ROT} 0%, ${mitAlpha(LONG_ROT, 0.35)} 100%)`,
                  border: `1px solid ${mitAlpha(LONG_ROT, 0.68)}`,
                }}
              />
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_TEXT, marginTop: 10 }}>STOCK-BASED COMP</div>
            </div>
          </div>

          {sbcRatioPct != null && (
            <div style={{ marginTop: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED, marginBottom: 4 }}>
                <span>SBC OFFSET OF BUYBACKS</span>
                <span style={{ color: sbcRatioPct > 70 ? LONG_ROT : LONG_GRUEN }}>{sbcRatioPct.toFixed(0)}%</span>
              </div>
              <BeatProgressTrack progress={Math.min(1, (sbcRatioPct / 100) * barGrow)} color={sbcRatioPct > 70 ? LONG_ROT : LONG_GRUEN} height={4} />
            </div>
          )}

          <div style={{ borderTop: `1px solid ${EARNINGS_BORDER}`, paddingTop: 10, fontFamily: LONG_SANS, fontSize: 15, color: LONG_MUTED }}>
            {ca?.summary || 'Share count and stock-based compensation tracked against repurchases.'}
          </div>
        </div>
      </div>

      {/* Fallback Balance Sheet Bar (falls kein Cash/Debt im JSON) */}
      <div
        style={{
          padding: '13px 22px',
          borderRadius: 16,
          background: EARNINGS_CARD,
          border: `1px solid ${EARNINGS_BORDER}`,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
        }}
      >
        <span
          style={{
            padding: '5px 12px',
            borderRadius: 8,
            background: mitAlpha(netCashColor, 0.14),
            border: `1px solid ${mitAlpha(netCashColor, 0.45)}`,
            fontFamily: LONG_MONO,
            fontWeight: 800,
            fontSize: 12,
            color: netCashColor,
            flexShrink: 0,
          }}
        >
          BALANCE SHEET
        </span>
        <span style={{ fontFamily: LONG_SANS, fontSize: 17, color: LONG_TEXT }}>
          {bs?.summary || 'Liquidity and balance sheet leverage assessed from quarterly filing.'}
        </span>
      </div>
    </AbsoluteFill>
  )
}
