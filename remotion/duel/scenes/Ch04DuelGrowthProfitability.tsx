/**
 * Kapitel 4: Growth & Profitability Showdown (06:30 – 09:00)
 * - Parallelisierte Balken- und Liniencharts auf IDENTISCHER SKALA (Ticker A Cyan vs. Ticker B Amber)
 * - Prüft auf Einmaleffekte, CapEx-Sprünge und SBC-Verwässerung
 */
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
import {
  DUEL_BORDER,
  DUEL_CARD,
  DUEL_CARD_ELEVATED,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  duelColorsOf,
  fmtPct,
  mitAlpha,
} from '../duel-look'
import { activeDuelBeatAt, type TimedDuelBeat } from '../duel-timeline'

export function Ch04DuelGrowthProfitability({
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
  const excludeGrossMargin = Boolean(plan.comparison.directives?.excludeGrossMargin)
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB
  const ga = a.growthProfitability
  const gb = b.growthProfitability
  const { beat } = activeDuelBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const mode: 'cagr' | 'margins' | 'forensic' =
    beat?.visualType === 'forensic_quality_check' || focus.includes('capex') || focus.includes('sbc') || focus.includes('anomaly')
      ? 'forensic'
      : beat?.visualType === 'margins_fcf_parallel' || focus.includes('margin') || focus.includes('fcf')
        ? 'margins'
        : frame > durationInFrames * 0.68
          ? 'forensic'
          : frame > durationInFrames * 0.34
            ? 'margins'
            : 'cagr'

  const anim = spring({ frame, fps, config: { damping: 18, mass: 0.85 } })

  // Gemeinsame Skala für Wachstums-Balken (0..maxGrowth)
  const cagrRows = [
    { label: '5Y Revenue CAGR', va: ga.revCagr5yPct, vb: gb.revCagr5yPct },
    { label: '10Y Revenue CAGR', va: ga.revCagr10yPct, vb: gb.revCagr10yPct },
    { label: '5Y EPS CAGR', va: ga.epsCagr5yPct, vb: gb.epsCagr5yPct },
    { label: '10Y EPS CAGR', va: ga.epsCagr10yPct, vb: gb.epsCagr10yPct },
    { label: '2Y Consensus Growth', va: ga.consensusGrowth2yPct, vb: gb.consensusGrowth2yPct },
  ]
  const cagrScaleMax = Math.max(
    25,
    ...cagrRows.flatMap((r) => [Math.abs(r.va ?? 0), Math.abs(r.vb ?? 0)]),
  )

  // Gemeinsame Skala für Margen- & FCF-Conversion-Balken
  const marginRows = [
    ...(excludeGrossMargin ? [] : [{ label: 'Gross Margin', va: ga.grossMarginPct, vb: gb.grossMarginPct }]),
    { label: 'Operating Margin', va: ga.operatingMarginPct, vb: gb.operatingMarginPct },
    { label: 'Net Margin', va: ga.netMarginPct, vb: gb.netMarginPct },
    { label: 'FCF Margin', va: ga.fcfMarginPct, vb: gb.fcfMarginPct },
    { label: 'FCF Conversion (FCF / NI)', va: ga.fcfConversionPct, vb: gb.fcfConversionPct },
  ]
  const marginScaleMax = Math.max(
    100,
    ...marginRows.flatMap((r) => [r.va ?? 0, r.vb ?? 0]),
  )

  // Gemeinsame Operating-Margin-Zeitreihe auf identischer Y-Skala
  const opSeriesA = ga.series.filter((p) => p.operatingMarginPct != null).slice(-8)
  const opSeriesB = gb.series.filter((p) => p.operatingMarginPct != null).slice(-8)
  const years = [...new Set([...opSeriesA.map((x) => x.year), ...opSeriesB.map((x) => x.year)])].sort((x, y) => x - y)
  const lineVals = [...opSeriesA.map((x) => x.operatingMarginPct!), ...opSeriesB.map((x) => x.operatingMarginPct!)]
  const lineMax = Math.max(45, ...(lineVals.length ? lineVals : [30])) * 1.12
  const lineMin = Math.min(0, ...(lineVals.length ? lineVals : [0]))

  return (
    <AbsoluteFill style={{ padding: '74px 96px 52px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 24 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
            GROWTH &amp; PROFITABILITY SHOWDOWN · IDENTICAL SCALE
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 52, color: LONG_TEXT, marginTop: 4 }}>
            {mode === 'cagr'
              ? '5Y & 10Y Revenue and EPS Compounding'
              : mode === 'margins'
                ? 'Margins, FCF Conversion & Operating Trajectory'
                : 'Earnings Quality: CapEx, SBC & One-Time Checks'}
          </div>
        </div>

        {/* Legende */}
        <div style={{ display: 'flex', gap: 16 }}>
          <div style={{ background: DUEL_CARD, border: `1px solid ${mitAlpha(colorA, 0.55)}`, borderRadius: 12, padding: '8px 16px' }}>
            <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, color: colorA }}>● {a.ticker}</span>
          </div>
          <div style={{ background: DUEL_CARD, border: `1px solid ${mitAlpha(colorB, 0.55)}`, borderRadius: 12, padding: '8px 16px' }}>
            <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, color: colorB }}>● {b.ticker}</span>
          </div>
        </div>
      </div>

      {mode === 'cagr' && (
        <div style={{ background: DUEL_CARD, border: `1px solid ${DUEL_BORDER}`, borderRadius: 22, padding: '28px 34px', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-around' }}>
          {cagrRows.map((row) => {
            const wA = row.va != null ? (Math.max(0, row.va) / cagrScaleMax) * 100 * anim : 0
            const wB = row.vb != null ? (Math.max(0, row.vb) / cagrScaleMax) * 100 * anim : 0
            return (
              <div key={row.label} style={{ display: 'grid', gridTemplateColumns: '260px 1fr 180px', alignItems: 'center', gap: 24 }}>
                <div style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 20, color: LONG_TEXT }}>{row.label}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ height: 18, borderRadius: 6, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${wA}%`, background: colorA, borderRadius: 6 }} />
                  </div>
                  <div style={{ height: 18, borderRadius: 6, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${wB}%`, background: colorB, borderRadius: 6 }} />
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                  <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 19, color: colorA }}>{fmtPct(row.va)}</span>
                  <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 19, color: colorB }}>{fmtPct(row.vb)}</span>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {mode === 'margins' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 0.9fr', gap: 26, flex: 1 }}>
          {/* Links: Parallele Balken auf identischer Skala */}
          <div style={{ background: DUEL_CARD, border: `1px solid ${DUEL_BORDER}`, borderRadius: 22, padding: '26px 30px', display: 'flex', flexDirection: 'column', justifyContent: 'space-around' }}>
            {marginRows.map((row) => (
              <div key={row.label}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 18, color: LONG_TEXT }}>{row.label}</span>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 16 }}>
                    <span style={{ color: colorA, fontWeight: 800 }}>{fmtPct(row.va)}</span>
                    <span style={{ color: LONG_MUTED }}> vs </span>
                    <span style={{ color: colorB, fontWeight: 800 }}>{fmtPct(row.vb)}</span>
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ height: 13, borderRadius: 5, background: 'rgba(243,241,236,0.06)' }}>
                    <div style={{ height: '100%', width: `${Math.min(100, ((row.va ?? 0) / marginScaleMax) * 100) * anim}%`, background: colorA, borderRadius: 5 }} />
                  </div>
                  <div style={{ height: 13, borderRadius: 5, background: 'rgba(243,241,236,0.06)' }}>
                    <div style={{ height: '100%', width: `${Math.min(100, ((row.vb ?? 0) / marginScaleMax) * 100) * anim}%`, background: colorB, borderRadius: 5 }} />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Rechts: Parallelisierter Operating-Margin-Linienchart (identische Skala) */}
          <div style={{ background: DUEL_CARD, border: `1px solid ${DUEL_BORDER}`, borderRadius: 22, padding: '24px 26px', display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, letterSpacing: 1.5, marginBottom: 10 }}>
              OPERATING MARGIN TREND (SHARED AXIS)
            </div>
            <svg width={700} height={600} style={{ width: '100%', height: '100%' }}>
              {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
                const v = lineMin + (lineMax - lineMin) * t
                const yy = 540 - t * 480
                return (
                  <g key={idx}>
                    <line x1={60} y1={yy} x2={670} y2={yy} stroke={LONG_LINIE} strokeWidth={1.2} />
                    <text x={50} y={yy + 5} textAnchor="end" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={14}>
                      {Math.round(v)}%
                    </text>
                  </g>
                )
              })}
              {years.length >= 2 && (
                <>
                  <path
                    d={opSeriesA
                      .map((p, i) => {
                        const xi = years.indexOf(p.year)
                        const x = 75 + (xi / Math.max(1, years.length - 1)) * 580
                        const y = 540 - ((p.operatingMarginPct! - lineMin) / Math.max(1, lineMax - lineMin)) * 480
                        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`
                      })
                      .join(' ')}
                    fill="none"
                    stroke={colorA}
                    strokeWidth={4.5}
                  />
                  <path
                    d={opSeriesB
                      .map((p, i) => {
                        const xi = years.indexOf(p.year)
                        const x = 75 + (xi / Math.max(1, years.length - 1)) * 580
                        const y = 540 - ((p.operatingMarginPct! - lineMin) / Math.max(1, lineMax - lineMin)) * 480
                        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`
                      })
                      .join(' ')}
                    fill="none"
                    stroke={colorB}
                    strokeWidth={4.5}
                  />
                  {years.map((yr, idx) => (
                    <text
                      key={yr}
                      x={75 + (idx / Math.max(1, years.length - 1)) * 580}
                      y={574}
                      textAnchor="middle"
                      fill={LONG_MUTED}
                      fontFamily={LONG_MONO}
                      fontSize={13}
                    >
                      {yr}
                    </text>
                  ))}
                </>
              )}
            </svg>
          </div>
        </div>
      )}

      {mode === 'forensic' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28, flex: 1 }}>
          {[
            { co: a, gp: ga, color: colorA },
            { co: b, gp: gb, color: colorB },
          ].map(({ co, gp, color }) => (
            <div
              key={co.ticker}
              style={{
                background: DUEL_CARD,
                border: `1.5px solid ${mitAlpha(color, 0.55)}`,
                borderRadius: 22,
                padding: '28px 30px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 30, color, marginBottom: 18 }}>
                  {co.ticker} · EARNINGS QUALITY AUDIT
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <div style={{ background: DUEL_CARD_ELEVATED, borderRadius: 16, padding: '16px 20px' }}>
                    <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>CAPEX % OF REVENUE</div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 34, color: LONG_TEXT, marginTop: 4 }}>
                      {fmtPct(gp.capexPctOfRev)}
                    </div>
                    <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: (gp.capexYoYPct ?? 0) > 25 ? LONG_ROT : LONG_MUTED, marginTop: 4 }}>
                      YoY CapEx: {fmtPct(gp.capexYoYPct, 1, true)}
                    </div>
                  </div>

                  <div style={{ background: DUEL_CARD_ELEVATED, borderRadius: 16, padding: '16px 20px' }}>
                    <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>SBC % REV / SHARE CAGR</div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 34, color: LONG_TEXT, marginTop: 4 }}>
                      {fmtPct(gp.sbcPctOfRev)}
                    </div>
                    <div
                      style={{
                        fontFamily: LONG_MONO,
                        fontSize: 13,
                        color: (gp.shareCountCagrPct ?? 0) <= 0 ? LONG_GRUEN : LONG_ROT,
                        marginTop: 4,
                      }}
                    >
                      Shares/yr: {fmtPct(gp.shareCountCagrPct, 1, true)}
                    </div>
                  </div>
                </div>
              </div>

              <div
                style={{
                  background: DUEL_CARD_ELEVATED,
                  borderLeft: `3px solid ${color}`,
                  borderRadius: 14,
                  padding: '18px 20px',
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontSize: 12, color, letterSpacing: 1.4, marginBottom: 6 }}>
                  ONE-TIME &amp; ACCOUNTING CHECK
                </div>
                <div style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_TEXT, lineHeight: 1.4 }}>
                  {gp.oneTimeAnomalyNote || 'No material GAAP-to-cash distortion flagged; verify ongoing CapEx intensity against FCF conversion.'}
                </div>
                {gp.anomalyEvidenceQuote && (
                  <div style={{ fontFamily: LONG_SANS, fontStyle: 'italic', fontSize: 14, color: LONG_MUTED, marginTop: 8 }}>
                    “{gp.anomalyEvidenceQuote}”
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </AbsoluteFill>
  )
}
