/**
 * Kapitel 3 (02:55 – 04:25): Margins, Cash Flow & Forensic Check
 * Cleanes Dark-UI (#0A0A0C / EARNINGS_CARD) im exakten Stil von Kapitel 1:
 * - Ruhige Ease-Out-Transitions (250–350ms), kein Wackeln, kein Dauer-Pulsieren.
 * - Akt 1: 1:1 synchronisierte Margin-Leiter (inkl. Prior-Year-Marker & bps) + kompakter Accounting-Bridge-Streifen.
 * - Akt 2: Cash Conversion Ring + Income/FCF/CapEx-Balken (links) vs. Buybacks vs. SBC (rechts) mit 1:1 Fokus-Wechsel.
 * - Akt 3: Balance Sheet Fortress (Net Cash/Debt + Share Count YoY Callout) → Bridge zu Chapter 04.
 */
import { useMemo } from 'react'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { formatMetricValue } from '../../../lib/youtube/earnings/earnings-math'
import { computeEarningsCh03Sync, fitCleanBullet } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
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
  resolveMarginDeltaColor,
} from '../earnings-look'
import { activeEarningsBeatAt, type TimedEarningsBeat } from '../earnings-timeline'

function ConversionRingSvg({ pct, progress, color }: { pct: number; progress: number; color: string }) {
  const r = 34
  const c = 2 * Math.PI * r
  const isNeg = pct < 0
  const visualPct = isNeg ? Math.min(85, Math.max(18, Math.abs(pct) * 0.18)) : Math.max(0, Math.min(100, pct))
  const dash = (visualPct / 100) * c * progress
  const roundedVal = Math.round(pct * progress)
  const fontSize = Math.abs(roundedVal) >= 1000 ? 10.5 : Math.abs(roundedVal) >= 100 ? 12 : 14.5
  return (
    <svg width={84} height={84} viewBox="0 0 84 84" style={{ display: 'block', flexShrink: 0 }}>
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
        transform={isNeg ? 'rotate(-90 42 42) scale(1 -1) translate(0 -84)' : 'rotate(-90 42 42)'}
      />
      <text x={42} y={47} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={fontSize} fontWeight={900}>
        {roundedVal}%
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
  const ex = plan.extraction
  const accent = plan.accentColor || '#E9B44C'
  const cleanCompany = bereinigeFirmenname(ex.companyName)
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
  // AKT 1: VOICE-SYNCED MARGIN LADDER + KOMPAKTE ACCOUNTING BRIDGE
  // =========================================================================
  if (!showCashPhase) {
    const enter = sceneOpacity(frame)
    const focusNote = (frame >= sync.accountingNoteFrame && frame < sync.accountingNoteEndFrame) || focus.includes('accounting')
    const activeMarginId = sync.activeMarginIdAt(frame, focus)
    const maxPct = Math.max(...visibleMargins.map((m) => Math.max(m.actualPct ?? 0, m.priorYearPct ?? 0)), 40)
    const phaseProg = Math.min(1, frame / Math.max(1, sync.cashPhaseStart))
    const noteReveal = easeOutCubic(frame, sync.accountingNoteFrame, 8)
    const conciseAccountingNote = fitCleanBullet(
      mc.oneTimeOrAccountingNote || ex.forensicQuality?.earningsQuality.gaapVsNonGaapNote,
      'No material non-recurring accounting distortions flagged.',
      { maxLen: 95 },
    )

    return (
      <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: enter }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={42} variant="badge" />
              <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 2, color: accent, fontWeight: 700 }}>
                CHAPTER 03 · PROFITABILITY &amp; ACCOUNTING QUALITY
              </div>
              <TimelineStepPills current={0} total={3} color={accent} />
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 6 }}>
              Margin Ladder &amp; Operating Leverage
            </div>
          </div>
          {beat?.highlightBadge && (
            <span
              style={{
                padding: '8px 16px',
                borderRadius: 999,
                background: mitAlpha(accent, 0.16),
                border: `1px solid ${mitAlpha(accent, 0.48)}`,
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 13.5,
                color: accent,
                flexShrink: 0,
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
            border: `1.5px solid ${!focusNote ? mitAlpha(accent, 0.52) : EARNINGS_BORDER}`,
            borderRadius: 22,
            padding: '26px 34px',
            marginTop: 16,
            marginBottom: 14,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 1.6, color: LONG_MUTED }}>
            <span>MARGIN PROFILE (ACTUAL VS. PRIOR YEAR MARKER)</span>
            <span>YOY DELTA IN BASIS POINTS</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginTop: 8 }}>
            {visibleMargins.map((m, idx) => {
              const rowRf = sync.marginRevealFrames[m.id] ?? idx * 8
              const rowLocalF = Math.max(0, frame - rowRf)
              const barGrow = easeOutCubic(frame, idx * 5, 24)
              const bps = m.diffBps ?? 0
              const bpsColor = resolveMarginDeltaColor(m.diffBps)
              const marginBarColor =
                m.diffBps != null && m.diffBps > 15
                  ? LONG_GRUEN
                  : m.diffBps != null && m.diffBps < -15
                    ? LONG_ROT
                    : EARNINGS_BLUE
              const actualW = Math.max(4, Math.min(100, ((m.actualPct ?? 0) / maxPct) * 92 * barGrow))
              const priorPos = m.priorYearPct != null ? Math.max(2, Math.min(96, (m.priorYearPct / maxPct) * 92)) : null
              const isRowFocused = activeMarginId === m.id
              const rowDim = Boolean(activeMarginId && !isRowFocused)
              const bpsPop = easeOutCubic(rowLocalF, 0, 12)

              return (
                <div
                  key={m.id}
                  style={{
                    padding: '10px 14px',
                    borderRadius: 14,
                    border: `1.5px solid ${isRowFocused ? mitAlpha(bpsColor, 0.72) : 'transparent'}`,
                    background: isRowFocused ? 'rgba(243,241,236,0.04)' : 'transparent',
                    opacity: rowDim ? 0.45 : 1,
                    transform: 'scale(1)',
                    position: 'relative',
                    overflow: 'hidden',
                  }}
                >
                  {isRowFocused && <AccentSheenOverlay localFrame={rowLocalF} startFrame={0} durationFrames={24} color={bpsColor} />}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 9 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {isRowFocused && <StaticStatusDot color={bpsColor} size={5} />}
                      <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 23, color: LONG_TEXT }}>
                        {m.label}
                      </span>
                      <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED }}>
                        ({m.accountingBasis})
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                      {m.priorYearPct != null && (
                        <span style={{ fontFamily: LONG_MONO, fontSize: 15, color: LONG_MUTED }}>
                          Prior: {m.priorYearPct.toFixed(1)}%
                        </span>
                      )}
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 29, color: LONG_TEXT }}>
                        {m.actualPct != null ? formatAnimatedDisplay(`${m.actualPct.toFixed(1)}%`, barGrow) : '—'}
                      </span>
                      {m.diffBpsDisplay && (
                        <span
                          style={{
                            padding: '5px 13px',
                            borderRadius: 8,
                            background: mitAlpha(bpsColor, 0.14),
                            border: `1px solid ${mitAlpha(bpsColor, 0.45)}`,
                            fontFamily: LONG_MONO,
                            fontWeight: 800,
                            fontSize: 14.5,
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
                        background: marginBarColor,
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
                          opacity: 0.78,
                        }}
                      />
                    )}
                  </div>
                </div>
              )
            })}
          </div>
          <BeatProgressTrack progress={phaseProg} color={accent} height={4} />
        </div>

        <div
          style={{
            padding: '15px 22px',
            borderRadius: 16,
            background: EARNINGS_CARD,
            border: `1.5px solid ${focusNote ? mitAlpha(accent, 0.78) : EARNINGS_BORDER}`,
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            opacity: 0.5 + 0.5 * noteReveal,
          }}
        >
          {focusNote && <StaticStatusDot color={accent} size={6} />}
          <span
            style={{
              padding: '5px 13px',
              borderRadius: 8,
              background: mitAlpha(accent, 0.14),
              border: `1px solid ${mitAlpha(accent, 0.45)}`,
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 13,
              letterSpacing: 1.3,
              color: accent,
              flexShrink: 0,
            }}
          >
            ACCOUNTING BRIDGE
          </span>
          <span style={{ fontFamily: LONG_SANS, fontSize: 19, color: LONG_TEXT, lineHeight: 1.32 }}>
            {conciseAccountingNote}
          </span>
        </div>
      </AbsoluteFill>
    )
  }

  const cc = ex.forensicQuality?.cashConversion
  const ca = ex.forensicQuality?.capitalAllocation
  const bs = ex.balanceSheet
  const netCashM = bs?.netCashM ?? (bs?.cashM != null && bs?.debtM != null ? bs.cashM - bs.debtM : null)
  const heavyNetDebt = Boolean(bs && bs.debtM != null && bs.cashM != null && bs.debtM > bs.cashM * 1.5)
  const netCashColor = netCashM == null ? EARNINGS_SILVER : netCashM >= 0 ? LONG_GRUEN : heavyNetDebt ? LONG_ROT : EARNINGS_AMBER
  const hasBalanceValues = Boolean(bs && (bs.cashM != null || bs.debtM != null))
  const showBalanceStage = hasBalanceValues && (frame >= sync.balanceSheetFrame || focus.includes('balance'))

  // =========================================================================
  // AKT 3: BALANCE SHEET FORTRESS & SHARE COUNT
  // =========================================================================
  if (showBalanceStage && bs) {
    const bsLocalF = Math.max(0, frame - sync.balanceSheetFrame)
    const bsEnter = sceneOpacity(bsLocalF)
    const barGrow = easeOutCubic(bsLocalF, 2, 30)
    const cashV = bs.cashM ?? 0
    const debtV = bs.debtM ?? 0
    const maxBs = Math.max(cashV, debtV, 1)
    const cashToDebt = debtV > 0 ? cashV / debtV : null
    const debtToCash = cashV > 0 && debtV > cashV * 2 ? debtV / cashV : null
    const isNegConvBs = cc?.fcfConversionPct != null && cc.fcfConversionPct < 0
    const convBadgeCol = isNegConvBs ? LONG_ROT : LONG_GRUEN
    const sweep = Math.min(1, bsLocalF / Math.max(24, durationInFrames - sync.balanceSheetFrame))
    const conciseBsSummary = fitCleanBullet(
      bs.summary,
      'Liquidity and debt maturity profile assessed against quarterly cash generation.',
      { maxLen: 94 },
    )

    return (
      <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: bsEnter }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 18 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={42} variant="badge" />
              <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 2, color: netCashColor, fontWeight: 700 }}>
                BALANCE SHEET FORTRESS · LIQUIDITY VS. LEVERAGE
              </div>
              <TimelineStepPills current={2} total={3} color={netCashColor} />
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 6 }}>
              Does the Balance Sheet Back the Thesis?
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            {debtToCash != null ? (
              <span
                style={{
                  padding: '8px 16px',
                  borderRadius: 12,
                  background: EARNINGS_CARD,
                  border: `1px solid ${mitAlpha(LONG_ROT, 0.55)}`,
                  fontFamily: LONG_MONO,
                  fontSize: 14,
                  color: LONG_ROT,
                  fontWeight: 800,
                }}
              >
                {debtToCash.toFixed(1)}× DEBT / CASH
              </span>
            ) : cashToDebt != null ? (
              <span
                style={{
                  padding: '8px 16px',
                  borderRadius: 12,
                  background: EARNINGS_CARD,
                  border: `1px solid ${mitAlpha(cashToDebt >= 1 ? LONG_GRUEN : accent, 0.45)}`,
                  fontFamily: LONG_MONO,
                  fontSize: 14,
                  color: cashToDebt >= 1 ? LONG_GRUEN : accent,
                  fontWeight: 800,
                }}
              >
                {cashToDebt.toFixed(1)}× CASH / DEBT
              </span>
            ) : null}
            {cc?.fcfConversionPct != null && (
              <span
                style={{
                  padding: '8px 16px',
                  borderRadius: 12,
                  background: EARNINGS_CARD,
                  border: `1px solid ${mitAlpha(convBadgeCol, 0.45)}`,
                  fontFamily: LONG_MONO,
                  fontSize: 14,
                  color: convBadgeCol,
                  fontWeight: 800,
                }}
              >
                {isNegConvBs ? 'FCF BURN' : 'FCF CONV.'} {cc.fcfConversionPct.toFixed(0)}%
              </span>
            )}
          </div>
        </div>

        <div
          style={{
            flex: 1,
            margin: '16px 0 12px',
            background: EARNINGS_CARD,
            border: `1.5px solid ${mitAlpha(netCashColor, 0.72)}`,
            borderRadius: 22,
            padding: '32px 38px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          <AccentSheenOverlay localFrame={bsLocalF} startFrame={2} durationFrames={28} color={netCashColor} />
          <div style={{ position: 'absolute', left: '50%', top: 18, transform: 'translateX(-50%)', pointerEvents: 'none' }}>
            <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={netCashColor} size={130} variant="watermark" />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <StaticStatusDot color={netCashColor} size={7} />
                <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 1.8, color: netCashColor, fontWeight: 800 }}>
                  {netCashM != null && netCashM >= 0 ? 'NET CASH POSITION' : 'NET DEBT POSITION'}
                </span>
              </div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 64, color: netCashColor, marginTop: 8, lineHeight: 1 }}>
                {netCashM != null
                  ? formatAnimatedDisplay(`${netCashM < 0 ? '-' : ''}${formatMetricValue(Math.abs(netCashM), 'money_m', ex.currency)}`, barGrow)
                  : 'SOLID'}
              </div>
            </div>

            {ca?.dilutedShareCountYoYPct != null && (
              <div
                style={{
                  padding: '14px 22px',
                  borderRadius: 16,
                  background: 'rgba(243,241,236,0.03)',
                  border: `1px solid ${EARNINGS_BORDER}`,
                  textAlign: 'right',
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontSize: 12.5, color: LONG_MUTED }}>DILUTED SHARES YOY</div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 30, color: ca.dilutedShareCountYoYPct <= 0 ? LONG_GRUEN : LONG_ROT, marginTop: 4 }}>
                  {ca.dilutedShareCountYoYPct > 0 ? '+' : ''}
                  {ca.dilutedShareCountYoYPct.toFixed(1)}% / yr
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 22, margin: '10px 0' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontFamily: LONG_MONO, fontSize: 15, color: LONG_GRUEN, fontWeight: 700 }}>CASH &amp; MARKETABLE SECURITIES</span>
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
                <span style={{ fontFamily: LONG_MONO, fontSize: 15, color: LONG_ROT, fontWeight: 700 }}>TOTAL DEBT</span>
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 16 }}>
              <span style={{ fontFamily: LONG_SANS, fontSize: 19, color: LONG_TEXT }}>• {conciseBsSummary}</span>
              <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 14, color: accent, flexShrink: 0 }}>NEXT: CHAPTER 04 →</span>
            </div>
            <BeatProgressTrack progress={sweep} color={netCashColor} height={4} />
          </div>
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // AKT 2: CASH CONVERSION RING + CAPITAL ALLOCATION (BUYBACKS VS. SBC)
  // =========================================================================
  const localF = Math.max(0, frame - sync.cashPhaseStart)
  const anim = sceneOpacity(localF)
  const barGrow = easeOutCubic(localF, 2, 32)

  const incM = cc?.incomeActualM ?? null
  const fcfM = cc?.fcfActualM ?? mc.fcfActualM ?? null
  const capexM = cc?.capexActualM ?? mc.capexActualM ?? null
  const isNegFcf = fcfM != null && fcfM < 0
  const isNegConv = cc?.fcfConversionPct != null && cc.fcfConversionPct < 0
  const fcfTone = isNegFcf ? LONG_ROT : LONG_GRUEN
  const convColor = isNegConv ? LONG_ROT : LONG_GRUEN
  const maxCashBar = Math.max(Math.abs(incM ?? 0), Math.abs(fcfM ?? 0), Math.abs(capexM ?? 0), 1)

  const buybacksM = ca?.buybacksM ?? 0
  const sbcM = ca?.sbcM ?? 0
  const maxCapBar = Math.max(Math.abs(buybacksM), Math.abs(sbcM), 1)
  const shareYoY = ca?.dilutedShareCountYoYPct
  const shareColor =
    shareYoY == null || Math.abs(shareYoY) < 0.05 ? EARNINGS_SILVER : shareYoY < 0 ? LONG_GRUEN : LONG_ROT
  const buybackBarColor = ca?.buybacksM != null && ca.buybacksM > 0 ? LONG_GRUEN : EARNINGS_SILVER
  const unOffsetDilution = buybacksM <= 0 && sbcM > 0
  const focusCapAlloc = frame >= sync.capitalAllocationFrame || focus.includes('capital')
  const sbcRatioPct = ca?.sbcToBuybacksPct ?? (buybacksM > 0 ? Math.min(100, (sbcM / buybacksM) * 100) : null)

  const conciseWcNote = fitCleanBullet(
    cc?.workingCapitalNote,
    'Operating cash conversion tracked cleanly against capital intensity.',
    { maxLen: 78 },
  )
  const conciseCapNote = fitCleanBullet(
    ca?.summary,
    'Share count and stock-based compensation tracked against repurchases.',
    { maxLen: 78 },
  )
  const conciseBsFooter = fitCleanBullet(
    bs?.summary,
    'Liquidity and balance sheet leverage assessed from quarterly filing.',
    { maxLen: 92 },
  )

  return (
    <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: anim }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={42} variant="badge" />
            <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 2, color: accent, fontWeight: 700 }}>
              FORENSIC CASH, CAPEX &amp; CAPITAL ALLOCATION
            </div>
            <TimelineStepPills current={1} total={3} color={accent} />
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 6 }}>
            Cash Machine vs. Share Dilution
          </div>
        </div>
        {cc?.fcfConversionPct != null && (
          <div
            style={{
              padding: '8px 18px',
              borderRadius: 16,
              background: mitAlpha(convColor, 0.12),
              border: `1px solid ${mitAlpha(convColor, 0.45)}`,
              display: 'flex',
              alignItems: 'center',
              gap: 14,
            }}
          >
            <ConversionRingSvg pct={cc.fcfConversionPct} progress={barGrow} color={convColor} />
            <div>
              <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.4, color: LONG_MUTED }}>
                {isNegConv ? 'FCF BURN / NI' : 'FCF CONVERSION'}
              </div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: convColor }}>
                {cc.fcfConversionPct.toFixed(1)}%
              </div>
            </div>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 26, flex: 1, marginTop: 16, marginBottom: 14 }}>
        {/* Linke Karte */}
        <div
          style={{
            flex: 1,
            background: EARNINGS_CARD,
            border: `1.5px solid ${!focusCapAlloc ? mitAlpha(fcfTone, 0.72) : EARNINGS_BORDER}`,
            borderRadius: 20,
            padding: '24px 28px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: focusCapAlloc ? 0.42 : 1,
            transform: 'scale(1)',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {!focusCapAlloc && <AccentSheenOverlay localFrame={localF} startFrame={0} durationFrames={26} color={fcfTone} />}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {!focusCapAlloc && <StaticStatusDot color={fcfTone} size={5} />}
              <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 1.6, color: !focusCapAlloc ? fcfTone : LONG_MUTED, fontWeight: 700 }}>
                CASH CONVERSION · INCOME VS. FCF &amp; CAPEX
              </span>
            </div>
            {isNegFcf && (
              <span
                style={{
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: mitAlpha(LONG_ROT, 0.16),
                  border: `1px solid ${mitAlpha(LONG_ROT, 0.5)}`,
                  fontFamily: LONG_MONO,
                  fontSize: 11.5,
                  fontWeight: 800,
                  color: LONG_ROT,
                }}
              >
                CASH BURN
              </span>
            )}
          </div>

          {isNegFcf ? (
            <svg width="100%" height={222} viewBox="0 0 540 222" style={{ display: 'block', marginTop: 6 }}>
              {/* Sign-aware zero baseline so negative FCF clearly drops BELOW zero */}
              <line x1={22} y1={114} x2={518} y2={114} stroke="rgba(243,241,236,0.34)" strokeWidth={1.6} />
              <text x={24} y={107} fill="rgba(243,241,236,0.5)" fontFamily={LONG_MONO} fontSize={10.5}>
                $0
              </text>
              {[
                { label: (cc?.incomeMetricLabel ?? 'Net Income').toUpperCase(), val: incM, col: EARNINGS_SILVER, cx: 105 },
                { label: 'FREE CASH FLOW', val: fcfM, col: LONG_ROT, cx: 270 },
                { label: 'CAPEX', val: capexM, col: EARNINGS_AMBER, cx: 435 },
              ].map((bar) => {
                const v = bar.val ?? 0
                const isNeg = v < 0
                const barH = bar.val != null ? Math.max(12, Math.round((Math.abs(v) / maxCashBar) * 66 * barGrow)) : 0
                const y = isNeg ? 114 : 114 - barH
                const valY = isNeg ? Math.min(204, 114 + barH + 20) : Math.max(22, 114 - barH - 8)
                const lblY = isNeg ? 98 : 134
                return (
                  <g key={bar.label}>
                    <rect
                      x={bar.cx - 46}
                      y={y}
                      width={92}
                      height={barH}
                      rx={8}
                      fill={bar.col}
                      fillOpacity={0.86}
                      stroke={mitAlpha(bar.col, 0.9)}
                      strokeWidth={1}
                    />
                    <text x={bar.cx} y={valY} textAnchor="middle" fill={bar.col} fontFamily={LONG_DISPLAY} fontSize={21} fontWeight={900}>
                      {bar.val != null ? formatAnimatedDisplay(formatMetricValue(bar.val, 'money_m', ex.currency), barGrow) : '—'}
                    </text>
                    <text x={bar.cx} y={lblY} textAnchor="middle" fill={isNeg ? LONG_ROT : LONG_TEXT} fontFamily={LONG_MONO} fontSize={11.5} fontWeight={800}>
                      {bar.label}
                    </text>
                  </g>
                )
              })}
            </svg>
          ) : (
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 26, height: 222, padding: '14px 8px 0' }}>
              {[
                { label: cc?.incomeMetricLabel ?? 'Net Income', val: incM, col: EARNINGS_SILVER },
                { label: 'Free Cash Flow', val: fcfM, col: fcfTone },
                { label: 'CapEx', val: capexM, col: EARNINGS_AMBER },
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
                  <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_TEXT, marginTop: 10, textAlign: 'center', fontWeight: 700 }}>
                    {bar.label.toUpperCase()}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div style={{ borderTop: `1px solid ${EARNINGS_BORDER}`, paddingTop: 12, fontFamily: LONG_SANS, fontSize: 18.5, color: LONG_MUTED, lineHeight: 1.35 }}>
            • {conciseWcNote}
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
            opacity: !focusCapAlloc ? 0.54 : 1,
            transform: 'scale(1)',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {focusCapAlloc && (
            <AccentSheenOverlay
              localFrame={Math.max(0, frame - sync.capitalAllocationFrame)}
              startFrame={0}
              durationFrames={26}
              color={accent}
            />
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {focusCapAlloc && <StaticStatusDot color={accent} size={5} />}
              <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 1.6, color: focusCapAlloc ? accent : LONG_MUTED, fontWeight: 700 }}>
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
                  fontSize: 13.5,
                  color: shareColor,
                }}
              >
                SHARES {shareYoY > 0 ? '+' : ''}
                {shareYoY.toFixed(1)}% YOY
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 36, height: 205, padding: '14px 24px 0' }}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: buybackBarColor, marginBottom: 8 }}>
                {ca?.buybacksM != null ? formatAnimatedDisplay(formatMetricValue(ca.buybacksM, 'money_m', ex.currency), barGrow) : '—'}
              </div>
              <div
                style={{
                  width: '68%',
                  height: `${ca?.buybacksM != null ? Math.max(14, Math.round((Math.abs(buybacksM) / maxCapBar) * 125 * barGrow)) : 14}px`,
                  borderRadius: '10px 10px 4px 4px',
                  background: `linear-gradient(180deg, ${buybackBarColor} 0%, ${mitAlpha(buybackBarColor, 0.35)} 100%)`,
                  border: `1px solid ${mitAlpha(buybackBarColor, 0.68)}`,
                }}
              />
              <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_TEXT, marginTop: 10, fontWeight: 700 }}>BUYBACKS</div>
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
              <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_TEXT, marginTop: 10, fontWeight: 700 }}>STOCK-BASED COMP</div>
            </div>
          </div>

          {unOffsetDilution ? (
            <div style={{ marginTop: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 12.5, color: LONG_MUTED, marginBottom: 4 }}>
                <span>SBC OFFSET OF BUYBACKS</span>
                <span style={{ color: LONG_ROT, fontWeight: 800 }}>100% UN-OFFSET BY BUYBACKS</span>
              </div>
              <BeatProgressTrack progress={barGrow} color={LONG_ROT} height={5} />
            </div>
          ) : sbcRatioPct != null ? (
            <div style={{ marginTop: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 12.5, color: LONG_MUTED, marginBottom: 4 }}>
                <span>SBC OFFSET OF BUYBACKS</span>
                <span style={{ color: sbcRatioPct > 70 ? LONG_ROT : sbcRatioPct > 40 ? EARNINGS_AMBER : LONG_GRUEN, fontWeight: 800 }}>{sbcRatioPct.toFixed(0)}%</span>
              </div>
              <BeatProgressTrack progress={Math.min(1, (sbcRatioPct / 100) * barGrow)} color={sbcRatioPct > 70 ? LONG_ROT : sbcRatioPct > 40 ? EARNINGS_AMBER : LONG_GRUEN} height={5} />
            </div>
          ) : null}

          <div style={{ borderTop: `1px solid ${EARNINGS_BORDER}`, paddingTop: 10, fontFamily: LONG_SANS, fontSize: 18.5, color: LONG_MUTED, lineHeight: 1.35 }}>
            • {conciseCapNote}
          </div>
        </div>
      </div>

      {/* Balance Sheet Summary Bar */}
      <div
        style={{
          padding: '14px 22px',
          borderRadius: 16,
          background: EARNINGS_CARD,
          border: `1.5px solid ${EARNINGS_BORDER}`,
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
            fontSize: 13,
            color: netCashColor,
            flexShrink: 0,
          }}
        >
          BALANCE SHEET
        </span>
        <span style={{ fontFamily: LONG_SANS, fontSize: 18.5, color: LONG_TEXT }}>
          {conciseBsFooter}
        </span>
      </div>
    </AbsoluteFill>
  )
}
