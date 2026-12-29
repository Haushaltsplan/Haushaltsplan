/**
 * Kapitel 4: Fundamentale Qualität & Cash-Maschine (GEMINI.md).
 * 3 kombinierte Multi-Charts (strikte Anti-Monotonie, keine monotonen Einzelbalken):
 *   - Chart A: Umsatz-Balken + FCF-Linie (Schätzjahre gestrichelt/halbtransparent)
 *   - Chart B: Dual-Line-Chart für Operating Margin & Net Margin
 *   - Chart C: Value-Spread-Flächendiagramm (WACC rote Basislinie, Fläche darüber bis ROIC leuchtend grün) + CapEx-Pill
 */
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { MetricSpotlight, SourceBadge } from '../components/PatternInterrupts'
import { SAFE_ZONE, SMOOTH_SPRING_CONFIG, antiDeadAirCameraTransform } from '../motion-safe'
import { activeBeatAt, fmtMoneyM, type TimedBeat } from '../timeline-v2'
import type { VideoPlan } from '../../../../lib/youtube/longform-v2/types'
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_PANEL,
  LONG_ROT,
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from '../../long-look'

const X0 = 170
const X1 = 1750
const Y0 = 280
const Y1 = 842 // Sicher oberhalb der 132px-Caption-Safe-Zone (1080 - 132 = 948)

export function Ch04CashMachine({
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
  const d = plan.data.chapter4
  const ccy = plan.data.currency
  const accent = plan.accentColor || '#E9B44C'
  const { beat } = activeBeatAt(beats, frame)

  const activeType =
    beat?.visualType ??
    (frame < durationInFrames * 0.36 ? 'combo_rev_fcf' : frame < durationInFrames * 0.68 ? 'dual_margin_lines' : 'roic_wacc_spread')

  const typeStart = beats.find((b) => b.visualType === activeType)?.localFrom ?? 0
  const localF = Math.max(0, frame - typeStart)
  const grow = spring({ frame: localF + 2, fps, config: SMOOTH_SPRING_CONFIG })
  const focus = beat?.focusTarget ?? ''
  const drift = antiDeadAirCameraTransform(frame, beat?.localFrom ?? 0, beat?.localTo ?? durationInFrames)

  // =========================================================================
  // MUSTERUNTERBRECHUNG: METRIC SPOTLIGHT (5–8s isolierte Wahrheit)
  // =========================================================================
  if (activeType === 'metric_spotlight') {
    const spot = plan.metricSpotlight ?? plan.deepResearch?.metricSpotlight
    const sbc = plan.data.chapter5.sbcTtmUsdM
    const fcf = d.fcfTtmUsdM
    const fallbackLabel =
      d.capexPctOfRevenue != null && d.capexPctOfRevenue >= 8
        ? 'CAPEX INTENSITY (% OF REVENUE)'
        : fcf != null && fcf > 0 && sbc != null && sbc > 0
          ? 'SBC AS % OF FREE CASH FLOW'
          : 'ROIC VS. WACC VALUE SPREAD'
    const fallbackPrimary =
      d.capexPctOfRevenue != null && d.capexPctOfRevenue >= 8
        ? `${d.capexPctOfRevenue.toFixed(1)}%`
        : fcf != null && fcf > 0 && sbc != null && sbc > 0
          ? `${((sbc / fcf) * 100).toFixed(1)}%`
          : d.valueSpreadPp != null
            ? `${d.valueSpreadPp > 0 ? '+' : ''}${d.valueSpreadPp.toFixed(1)} pp`
            : `${d.fcfConversionNetIncomePct?.toFixed(0) ?? '—'}%`
    return (
      <MetricSpotlight
        eyebrow="CASH TRUTH · SPOTLIGHT"
        label={spot?.label || fallbackLabel}
        primaryValue={spot?.primaryValue || fallbackPrimary}
        secondaryLabel={spot?.secondaryLabel || 'FCF MARGIN TTM'}
        secondaryValue={spot?.secondaryValue || (d.fcfMarginTtmPct != null ? `${d.fcfMarginTtmPct.toFixed(1)}%` : null)}
        caption={spot?.caption || 'True owner cash flow determines what shareholders actually keep.'}
        source={beat?.source ?? beat?.sourceLabel ?? spot?.source ?? 'SEC EDGAR 10-K / TTM'}
        accent={accent}
        tone={spot?.tone || (d.valueSpreadPp != null && d.valueSpreadPp > 0 ? 'green' : 'accent')}
        frame={localF}
        durationInFrames={Math.max(90, (beat?.localTo ?? 150) - (beat?.localFrom ?? 0))}
        fps={fps}
      />
    )
  }

  // =========================================================================
  // CHART A: UMSATZ-BALKEN + FREE-CASHFLOW-LINIE (SCHÄTZJAHRE GESTRICHELT)
  // =========================================================================
  if (activeType === 'combo_rev_fcf') {
    const rows = d.seriesRevFcf
    const n = rows.length
    const maxVal = Math.max(...rows.flatMap((r) => [r.revenueUsdM ?? 0, r.fcfUsdM ?? 0]), 100) * 1.15
    const minVal = Math.min(0, ...rows.map((r) => r.fcfUsdM ?? 0)) * 1.15
    const spanVal = Math.max(1, maxVal - minVal)
    const xSlot = (i: number) => X0 + ((X1 - X0) * (i + 0.5)) / Math.max(1, n)
    const barW = Math.min(76, ((X1 - X0) / Math.max(1, n)) * 0.54)
    const y = (v: number) => Y1 - ((Y1 - Y0) * (v - minVal)) / spanVal
    const zeroY = y(0)

    const fcfActual = rows
      .map((r, i) => ({ ...r, i }))
      .filter((r) => !r.isEstimate && r.fcfUsdM != null)
    const fcfEst = rows
      .map((r, i) => ({ ...r, i }))
      .filter((r) => r.isEstimate && r.fcfUsdM != null)

    const actualLine = fcfActual.map((r, idx) => `${idx === 0 ? 'M' : 'L'} ${xSlot(r.i).toFixed(1)} ${y(r.fcfUsdM!).toFixed(1)}`).join(' ')
    const estLine =
      fcfActual.length && fcfEst.length
        ? [fcfActual[fcfActual.length - 1]!, ...fcfEst]
            .map((r, idx) => `${idx === 0 ? 'M' : 'L'} ${xSlot(r.i).toFixed(1)} ${y(r.fcfUsdM!).toFixed(1)}`)
            .join(' ')
        : ''

    const focusEst = focus.includes('estimate')
    const focusFcf = focus.includes('fcf') || focus.includes('conversion')

    return (
      <AbsoluteFill style={{ padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom + 24}px`, transform: drift }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: accent }}>
              GROWTH & CASH CONVERSION · 10Y + 2Y ESTIMATES
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 58, color: LONG_TEXT, marginTop: 6 }}>
              Revenue Bars & Free Cash Flow Engine
            </div>
          </div>

          <div style={{ display: 'flex', gap: 16 }}>
            <div style={{ background: LONG_PANEL, border: `1px solid ${mitAlpha(accent, 0.4)}`, borderRadius: 16, padding: '14px 22px' }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>REV TTM / 10Y CAGR</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 30, color: accent, marginTop: 4 }}>
                {fmtMoneyM(d.revenueTtmUsdM, ccy)} · {d.revenueCagr10yPct != null ? `${d.revenueCagr10yPct.toFixed(1)}%` : '—'}
              </div>
            </div>
            <div style={{ background: LONG_PANEL, border: `1px solid ${mitAlpha(LONG_GRUEN, 0.5)}`, borderRadius: 16, padding: '14px 22px' }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>FCF TTM / CONVERSION</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 30, color: LONG_GRUEN, marginTop: 4 }}>
                {fmtMoneyM(d.fcfTtmUsdM, ccy)} · {d.fcfConversionNetIncomePct != null ? `${d.fcfConversionNetIncomePct.toFixed(0)}%` : '—'}
              </div>
            </div>
          </div>
        </div>

        <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
          {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
            const val = minVal + spanVal * t
            const yy = y(val)
            return (
              <g key={i}>
                <line x1={X0} y1={yy} x2={X1} y2={yy} stroke={LONG_LINIE} strokeWidth={1.3} />
                <text x={X0 - 18} y={yy + 6} textAnchor="end" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={17}>
                  {fmtMoneyM(val, ccy)}
                </text>
              </g>
            )
          })}

          {minVal < 0 && <line x1={X0} y1={zeroY} x2={X1} y2={zeroY} stroke="rgba(243,241,236,0.28)" strokeWidth={1.6} strokeDasharray="6 4" />}

          {/* Umsatz-Balken */}
          {rows.map((r, i) => {
            if (r.revenueUsdM == null) return null
            const h = Math.max(0, (zeroY - y(r.revenueUsdM)) * grow)
            const bx = xSlot(i) - barW / 2
            const by = zeroY - h
            const dimmed = (focusEst && !r.isEstimate) || (focusFcf && !r.isEstimate)
            return (
              <g key={r.year} opacity={dimmed ? 0.3 : 1}>
                <rect
                  x={bx}
                  y={by}
                  width={barW}
                  height={h}
                  rx={8}
                  fill={r.isEstimate ? mitAlpha(accent, 0.28) : mitAlpha(accent, 0.84)}
                  stroke={r.isEstimate ? accent : 'none'}
                  strokeWidth={r.isEstimate ? 2 : 0}
                  strokeDasharray={r.isEstimate ? '6 5' : undefined}
                />
                <text x={xSlot(i)} y={Y1 + 34} textAnchor="middle" fill={r.isEstimate ? accent : LONG_MUTED} fontFamily={LONG_MONO} fontSize={17}>
                  {r.year}
                  {r.isEstimate ? 'E' : ''}
                </text>
              </g>
            )
          })}

          {/* FCF-Linie (Ist) */}
          {actualLine && (
            <path
              d={actualLine}
              fill="none"
              stroke={LONG_GRUEN}
              strokeWidth={focusFcf ? 6 : 4.5}
              strokeLinejoin="round"
              opacity={interpolate(grow, [0.1, 1], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}
            />
          )}

          {/* FCF-Linie (Schätzjahre gestrichelt) */}
          {estLine && (
            <path
              d={estLine}
              fill="none"
              stroke={LONG_GRUEN}
              strokeWidth={4.5}
              strokeDasharray="10 7"
              opacity={0.75 * grow}
            />
          )}

          {/* FCF Punkte */}
          {rows.map((r, i) => {
            if (r.fcfUsdM == null) return null
            return (
              <circle
                key={`fcf-${r.year}`}
                cx={xSlot(i)}
                cy={y(r.fcfUsdM)}
                r={r.isEstimate ? 6 : 7}
                fill={r.isEstimate ? '#0C0C0E' : LONG_GRUEN}
                stroke={LONG_GRUEN}
                strokeWidth={3}
                opacity={grow}
              />
            )
          })}
        </svg>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // CHART B: DUAL-LINE-CHART FÜR OPERATING MARGIN & NET MARGIN
  // =========================================================================
  if (activeType === 'dual_margin_lines') {
    const rows = d.seriesMargins
    const n = rows.length
    const allVals = rows.flatMap((r) => [r.operatingMarginPct, r.netMarginPct].filter((v): v is number => v != null))
    const maxV = Math.max(...allVals, 20) * 1.18
    const minV = Math.min(0, ...allVals) * 1.1
    const x = (i: number) => X0 + ((X1 - X0) * i) / Math.max(1, n - 1)
    const y = (v: number) => Y1 - ((Y1 - Y0) * (v - minV)) / Math.max(1, maxV - minV)

    const opPts = rows.map((r, i) => (r.operatingMarginPct != null ? { i, v: r.operatingMarginPct, y: r.year } : null)).filter(Boolean) as {
      i: number
      v: number
      y: number
    }[]
    const netPts = rows.map((r, i) => (r.netMarginPct != null ? { i, v: r.netMarginPct, y: r.year } : null)).filter(Boolean) as {
      i: number
      v: number
      y: number
    }[]

    const opPath = opPts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ')
    const netPath = netPts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${x(p.i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ')

    const dimOp = focus.includes('net_margin') && !focus.includes('spread')
    const dimNet = focus.includes('operating_margin') && !focus.includes('spread')

    return (
      <AbsoluteFill style={{ padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom + 24}px`, transform: drift }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: accent }}>PROFITABILITY TRAJECTORY</div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 58, color: LONG_TEXT, marginTop: 6 }}>
              Operating Margin vs. Net Margin
            </div>
          </div>

          <div style={{ display: 'flex', gap: 18 }}>
            <div style={{ background: LONG_PANEL, border: `1.5px solid ${dimOp ? 'rgba(243,241,236,0.08)' : accent}`, borderRadius: 16, padding: '14px 24px', opacity: dimOp ? 0.3 : 1 }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>OPERATING MARGIN (TTM)</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 34, color: accent, marginTop: 4 }}>
                {d.operatingMarginTtmPct != null ? `${d.operatingMarginTtmPct.toFixed(1)}%` : '—'}
              </div>
            </div>
            <div style={{ background: LONG_PANEL, border: `1.5px solid ${dimNet ? 'rgba(243,241,236,0.08)' : LONG_GRUEN}`, borderRadius: 16, padding: '14px 24px', opacity: dimNet ? 0.3 : 1 }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>NET MARGIN (TTM)</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 34, color: LONG_GRUEN, marginTop: 4 }}>
                {d.netMarginTtmPct != null ? `${d.netMarginTtmPct.toFixed(1)}%` : '—'}
              </div>
            </div>
          </div>
        </div>

        <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
          {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
            const val = minV + (maxV - minV) * t
            const yy = y(val)
            return (
              <g key={i}>
                <line x1={X0} y1={yy} x2={X1} y2={yy} stroke={LONG_LINIE} strokeWidth={1.3} />
                <text x={X0 - 18} y={yy + 6} textAnchor="end" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={17}>
                  {val.toFixed(0)}%
                </text>
              </g>
            )
          })}

          {opPath && <path d={opPath} fill="none" stroke={accent} strokeWidth={5.5} strokeLinejoin="round" opacity={grow * (dimOp ? 0.3 : 1)} />}
          {netPath && <path d={netPath} fill="none" stroke={LONG_GRUEN} strokeWidth={5.5} strokeLinejoin="round" opacity={grow * (dimNet ? 0.3 : 1)} />}

          {opPts.map((p) => (
            <circle key={`op-${p.y}`} cx={x(p.i)} cy={y(p.v)} r={7} fill={accent} stroke="#0C0C0E" strokeWidth={3} opacity={grow * (dimOp ? 0.3 : 1)} />
          ))}
          {netPts.map((p) => (
            <circle key={`net-${p.y}`} cx={x(p.i)} cy={y(p.v)} r={7} fill={LONG_GRUEN} stroke="#0C0C0E" strokeWidth={3} opacity={grow * (dimNet ? 0.3 : 1)} />
          ))}

          {rows.map((r, i) => (
            <text key={r.year} x={x(i)} y={Y1 + 36} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={17}>
              {r.year}
            </text>
          ))}
        </svg>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // CHART C: VALUE-SPREAD-FLÄCHENDIAGRAMM (ROIC ÜBER ROTER WACC-BASISLINIE)
  // =========================================================================
  const roicRows = d.seriesRoic
  const n = roicRows.length
  const wacc = d.waccPct
  const maxR = Math.max(...roicRows.map((r) => r.roicPct), wacc + 10, 25) * 1.15
  const minR = Math.min(0, ...roicRows.map((r) => r.roicPct))
  const x = (i: number) => X0 + ((X1 - X0) * i) / Math.max(1, n - 1)
  const y = (v: number) => Y1 - ((Y1 - Y0) * (v - minR)) / Math.max(1, maxR - minR)
  const waccY = y(wacc)

  const roicLine = roicRows.map((r, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(r.roicPct).toFixed(1)}`).join(' ')
  const spreadArea =
    n >= 2
      ? `${roicLine} L ${x(n - 1).toFixed(1)} ${waccY.toFixed(1)} L ${x(0).toFixed(1)} ${waccY.toFixed(1)} Z`
      : ''

  return (
    <AbsoluteFill style={{ padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom + 24}px`, transform: drift }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: LONG_GRUEN }}>
            CAPITAL EFFICIENCY · VALUE CREATION SPREAD
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 58, color: LONG_TEXT, marginTop: 6 }}>
            ROIC vs. Cost of Capital (WACC)
          </div>
        </div>

        <div style={{ display: 'flex', gap: 16 }}>
          <div style={{ background: mitAlpha(LONG_GRUEN, 0.14), border: `1.5px solid ${LONG_GRUEN}`, borderRadius: 16, padding: '14px 24px' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_GRUEN }}>VALUE SPREAD (ROIC − WACC)</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 34, color: LONG_GRUEN, marginTop: 4 }}>
              {d.valueSpreadPp != null ? `${d.valueSpreadPp > 0 ? '+' : ''}${d.valueSpreadPp.toFixed(1)} pp` : '—'}
            </div>
          </div>

          <div style={{ background: LONG_PANEL, border: '1px solid rgba(243,241,236,0.14)', borderRadius: 16, padding: '14px 24px' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>CAPEX INTENSITY</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 34, color: LONG_TEXT, marginTop: 4 }}>
              {d.capexPctOfRevenue != null ? `${d.capexPctOfRevenue.toFixed(1)}% of Rev` : '—'}
            </div>
          </div>
        </div>
      </div>

      <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
        <defs>
          <linearGradient id="roicSpreadGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={LONG_GRUEN} stopOpacity="0.48" />
            <stop offset="100%" stopColor={LONG_GRUEN} stopOpacity="0.08" />
          </linearGradient>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
          const val = minR + (maxR - minR) * t
          const yy = y(val)
          return (
            <g key={i}>
              <line x1={X0} y1={yy} x2={X1} y2={yy} stroke={LONG_LINIE} strokeWidth={1.3} />
              <text x={X0 - 18} y={yy + 6} textAnchor="end" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={17}>
                {val.toFixed(0)}%
              </text>
            </g>
          )
        })}

        {/* Leuchtend grüne Value-Spread-Fläche über WACC */}
        {spreadArea && <path d={spreadArea} fill="url(#roicSpreadGrad)" opacity={grow} />}

        {/* Rote WACC-Basislinie */}
        <line x1={X0} y1={waccY} x2={X1} y2={waccY} stroke={LONG_ROT} strokeWidth={3.5} strokeDasharray="10 7" />
        <rect x={X1 - 210} y={waccY - 38} width={210} height={32} rx={8} fill="#1D0E0C" stroke={LONG_ROT} strokeWidth={1.2} />
        <text x={X1 - 105} y={waccY - 17} textAnchor="middle" fill={LONG_ROT} fontFamily={LONG_MONO} fontWeight={700} fontSize={15}>
          WACC BASELINE · {wacc.toFixed(1)}%
        </text>

        {/* ROIC Kurve */}
        {roicLine && <path d={roicLine} fill="none" stroke={LONG_GRUEN} strokeWidth={5.5} strokeLinejoin="round" opacity={grow} />}
        {roicRows.map((r, i) => (
          <g key={r.year}>
            <circle cx={x(i)} cy={y(r.roicPct)} r={7} fill={LONG_GRUEN} stroke="#0C0C0E" strokeWidth={3} opacity={grow} />
            <text x={x(i)} y={Y1 + 36} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={17}>
              {r.year}
            </text>
          </g>
        ))}
      </svg>
      {localF > Math.round(14 * fps) && (
        <div
          style={{
            position: 'absolute',
            right: SAFE_ZONE.marginX,
            bottom: SAFE_ZONE.captionReserveBottom + 10,
            padding: '6px 14px',
            borderRadius: 999,
            background: 'rgba(18,20,26,0.92)',
            border: `1px solid ${mitAlpha(d.valueSpreadPp != null && d.valueSpreadPp >= 0 ? LONG_GRUEN : accent, 0.5)}`,
            fontFamily: LONG_MONO,
            fontWeight: 700,
            fontSize: 13,
            color: d.valueSpreadPp != null && d.valueSpreadPp >= 0 ? LONG_GRUEN : accent,
          }}
        >
          {d.valueSpreadPp != null
            ? `ROIC–WACC SPREAD ${d.valueSpreadPp >= 0 ? '+' : ''}${d.valueSpreadPp.toFixed(1)} PP`
            : d.fcfMarginTtmPct != null
              ? `FCF MARGIN ${d.fcfMarginTtmPct.toFixed(1)}%`
              : 'OWNER CASH CHECK'}
        </div>
      )}
      <SourceBadge source={beat?.source ?? beat?.sourceLabel ?? 'SEC EDGAR 10-K / TTM'} accent={accent} />
    </AbsoluteFill>
  )
}
