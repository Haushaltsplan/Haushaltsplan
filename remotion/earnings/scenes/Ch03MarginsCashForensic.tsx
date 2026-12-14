/**
 * Kapitel 3 (02:55 – 04:25): Margins, Cash Flow & Forensic Check
 * - Phase A: Animierte Margin Ladder mit Prior-Year-Ghost-Markern & Basispunkt-Pills + GAAP/Non-GAAP Note.
 * - Phase B: Links SVG-Balkenchart (Income vs. FCF vs. CapEx) + FCF Conversion % Badge;
 *            Rechts Buybacks vs. SBC Vergleich + Diluted Share Count YoY % Badge + Balance Sheet Cash vs. Debt Pill.
 */
import { useMemo } from 'react'
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { formatMetricValue } from '../../../lib/youtube/earnings/earnings-math'
import { computeEarningsCh03Sync } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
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
  // PHASE A: ANIMIERTE MARGIN LADDER + ACCOUNTING BRIDGE
  // =========================================================================
  if (!showCashPhase) {
    const enter = spring({ frame, fps, config: { damping: 17, mass: 0.78 } })
    const focusNote = focus.includes('accounting') || focus.includes('note')
    const maxPct = Math.max(...visibleMargins.map((m) => Math.max(m.actualPct ?? 0, m.priorYearPct ?? 0)), 40)

    return (
      <AbsoluteFill style={{ padding: '80px 96px 56px', justifyContent: 'space-between', opacity: enter }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
              PROFITABILITY &amp; ACCOUNTING QUALITY
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 54, color: LONG_TEXT, marginTop: 6 }}>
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
            borderRadius: 20,
            padding: '28px 34px',
            marginTop: 22,
            marginBottom: 18,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: focusNote ? 0.38 : 1,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.8, color: LONG_MUTED }}>
            <span>MARGIN PROFILE (ACTUAL VS. PRIOR YEAR MARKER)</span>
            <span>YOY DELTA IN BASIS POINTS</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 24, marginTop: 14 }}>
            {visibleMargins.map((m, idx) => {
              const barGrow = spring({ frame: Math.max(0, frame - idx * 6), fps, config: { damping: 16, mass: 0.72 } })
              const bps = m.diffBps ?? 0
              const bpsColor = m.diffBps == null ? EARNINGS_SILVER : bps >= 0 ? LONG_GRUEN : LONG_ROT
              const actualW = Math.max(4, Math.min(100, ((m.actualPct ?? 0) / maxPct) * 92 * barGrow))
              const priorPos = m.priorYearPct != null ? Math.max(2, Math.min(96, (m.priorYearPct / maxPct) * 92)) : null
              const isRowFocused = focus === m.id.toLowerCase()

              return (
                <div
                  key={m.id}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 12,
                    border: `1px solid ${isRowFocused ? mitAlpha(bpsColor, 0.6) : 'transparent'}`,
                    background: isRowFocused ? 'rgba(243,241,236,0.03)' : 'transparent',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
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
                        {m.actualPct != null ? `${m.actualPct.toFixed(1)}%` : '—'}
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
                          opacity: 0.72,
                        }}
                      />
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Accounting & GAAP-vs-Non-GAAP Note */}
        <div
          style={{
            padding: '16px 24px',
            borderRadius: 16,
            background: EARNINGS_CARD,
            border: `1px solid ${focusNote ? mitAlpha(accent, 0.78) : EARNINGS_BORDER}`,
            display: 'flex',
            alignItems: 'center',
            gap: 16,
          }}
        >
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
          <span style={{ fontFamily: LONG_SANS, fontSize: 19, color: LONG_TEXT }}>
            {mc.oneTimeOrAccountingNote ||
              ex.forensicQuality?.earningsQuality.gaapVsNonGaapNote ||
              'No material non-recurring adjustments or GAAP/Non-GAAP distortions flagged.'}
          </span>
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // PHASE B: CASH CONVERSION, CAPITAL ALLOCATION & BALANCE SHEET
  // =========================================================================
  const localF = Math.max(0, frame - sync.cashPhaseStart)
  const anim = spring({ frame: localF, fps, config: { damping: 17, mass: 0.78 } })
  const cc = ex.forensicQuality?.cashConversion
  const ca = ex.forensicQuality?.capitalAllocation
  const bs = ex.balanceSheet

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
  const focusBs = focus.includes('balance') || frame >= sync.balanceSheetFrame

  const netCashM = bs?.netCashM ?? (bs?.cashM != null && bs?.debtM != null ? bs.cashM - bs.debtM : null)
  const netCashColor = netCashM == null ? EARNINGS_SILVER : netCashM >= 0 ? LONG_GRUEN : accent

  return (
    <AbsoluteFill style={{ padding: '80px 96px 56px', justifyContent: 'space-between', opacity: anim }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
            FORENSIC CASH, CAPITAL ALLOCATION &amp; BALANCE SHEET
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 52, color: LONG_TEXT, marginTop: 6 }}>
            Cash Conversion, Dilution &amp; Financial Fortress
          </div>
        </div>
        {cc?.fcfConversionPct != null && (
          <div
            style={{
              padding: '10px 20px',
              borderRadius: 14,
              background: mitAlpha(LONG_GRUEN, 0.14),
              border: `1px solid ${mitAlpha(LONG_GRUEN, 0.5)}`,
              textAlign: 'right',
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.4, color: LONG_MUTED }}>FCF CONVERSION</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 30, color: LONG_GRUEN }}>
              {cc.fcfConversionPct.toFixed(0)}%
            </div>
          </div>
        )}
      </div>

      {/* Zwei Panels: Links Cash Conversion (Income vs FCF vs CapEx), Rechts Buybacks vs SBC + Share Count */}
      <div style={{ display: 'flex', gap: 28, flex: 1, marginTop: 22, marginBottom: 16 }}>
        {/* Linke Karte */}
        <div
          style={{
            flex: 1,
            background: EARNINGS_CARD,
            border: `1px solid ${!focusCapAlloc && !focusBs ? mitAlpha(LONG_GRUEN, 0.6) : EARNINGS_BORDER}`,
            borderRadius: 20,
            padding: '24px 28px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: focusCapAlloc && !focus.includes('cash') ? 0.58 : 1,
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.7, color: LONG_MUTED }}>
            EARNINGS QUALITY · INCOME VS. FCF &amp; CAPEX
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
                  {bar.val != null ? formatMetricValue(bar.val, 'money_m', ex.currency) : '—'}
                </div>
                <div
                  style={{
                    width: '68%',
                    height: `${bar.val != null ? Math.max(14, Math.round((Math.abs(bar.val) / maxCashBar) * 135 * anim)) : 14}px`,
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

        {/* Rechte Karte: Capital Allocation (Buybacks vs SBC + Diluted Shares YoY) */}
        <div
          style={{
            flex: 1,
            background: EARNINGS_CARD,
            border: `1px solid ${focusCapAlloc ? mitAlpha(accent, 0.65) : EARNINGS_BORDER}`,
            borderRadius: 20,
            padding: '24px 28px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.7, color: LONG_MUTED }}>
              BUYBACKS VS. SBC DILUTION
            </span>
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

          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 36, height: 225, padding: '14px 24px 0' }}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: LONG_GRUEN, marginBottom: 8 }}>
                {ca?.buybacksM != null ? formatMetricValue(ca.buybacksM, 'money_m', ex.currency) : '—'}
              </div>
              <div
                style={{
                  width: '68%',
                  height: `${ca?.buybacksM != null ? Math.max(14, Math.round((Math.abs(buybacksM) / maxCapBar) * 135 * anim)) : 14}px`,
                  borderRadius: '10px 10px 4px 4px',
                  background: `linear-gradient(180deg, ${LONG_GRUEN} 0%, ${mitAlpha(LONG_GRUEN, 0.35)} 100%)`,
                  border: `1px solid ${mitAlpha(LONG_GRUEN, 0.68)}`,
                }}
              />
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_TEXT, marginTop: 10 }}>BUYBACKS</div>
            </div>

            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: LONG_ROT, marginBottom: 8 }}>
                {ca?.sbcM != null ? formatMetricValue(ca.sbcM, 'money_m', ex.currency) : '—'}
              </div>
              <div
                style={{
                  width: '68%',
                  height: `${ca?.sbcM != null ? Math.max(14, Math.round((Math.abs(sbcM) / maxCapBar) * 135 * anim)) : 14}px`,
                  borderRadius: '10px 10px 4px 4px',
                  background: `linear-gradient(180deg, ${LONG_ROT} 0%, ${mitAlpha(LONG_ROT, 0.35)} 100%)`,
                  border: `1px solid ${mitAlpha(LONG_ROT, 0.68)}`,
                }}
              />
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_TEXT, marginTop: 10 }}>STOCK-BASED COMP</div>
            </div>
          </div>

          <div style={{ borderTop: `1px solid ${EARNINGS_BORDER}`, paddingTop: 12, fontFamily: LONG_SANS, fontSize: 16, color: LONG_MUTED }}>
            {ca?.summary || 'Share count and stock-based compensation tracked against repurchases.'}
          </div>
        </div>
      </div>

      {/* Balance Sheet Pill */}
      <div
        style={{
          padding: '15px 24px',
          borderRadius: 16,
          background: EARNINGS_CARD,
          border: `1px solid ${focusBs ? mitAlpha(netCashColor, 0.72) : EARNINGS_BORDER}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span
            style={{
              padding: '5px 12px',
              borderRadius: 8,
              background: mitAlpha(netCashColor, 0.14),
              border: `1px solid ${mitAlpha(netCashColor, 0.45)}`,
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 12,
              letterSpacing: 1.4,
              color: netCashColor,
              flexShrink: 0,
            }}
          >
            BALANCE SHEET
          </span>
          <span style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_TEXT }}>
            {bs?.summary || 'Liquidity and balance sheet leverage assessed from quarterly filing.'}
          </span>
        </div>

        {bs && (bs.cashM != null || bs.debtM != null) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontFamily: LONG_MONO, fontSize: 14, flexShrink: 0 }}>
            {bs.cashM != null && (
              <span style={{ color: LONG_GRUEN }}>
                Cash {formatMetricValue(bs.cashM, 'money_m', ex.currency)}
              </span>
            )}
            {bs.debtM != null && (
              <span style={{ color: EARNINGS_SILVER }}>
                Debt {formatMetricValue(bs.debtM, 'money_m', ex.currency)}
              </span>
            )}
            {netCashM != null && (
              <span style={{ fontWeight: 800, color: netCashColor }}>
                {netCashM >= 0 ? 'Net Cash ' : 'Net Debt '}
                {formatMetricValue(Math.abs(netCashM), 'money_m', ex.currency)}
              </span>
            )}
          </div>
        )}
      </div>
    </AbsoluteFill>
  )
}
