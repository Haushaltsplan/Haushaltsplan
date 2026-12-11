/**
 * Kapitel 2 (01:30 – 03:45): Behind the Numbers & Key KPIs
 * - Teil A: `KeyKpiSpotlight` für die 2–3 autonom erkannten Fokus-KPIs.
 * - Teil B (Anti-Monotonie-Wechsel): Vektor-Panel für Margen (YoY in bps),
 *   CapEx vs. Free Cash Flow Balken und GAAP/Non-GAAP bzw. Einmaleffekt-Hinweis.
 */
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { formatMetricValue } from '../../../lib/youtube/earnings/earnings-math'
import type { EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
import { KeyKpiSpotlight } from '../components/KeyKpiSpotlight'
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

export function Ch02BehindTheNumbers({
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

  const showMarginsPanel =
    beat?.visualType === 'margins_cashflow_panel' || (!beat && frame >= durationInFrames * 0.55)

  // =========================================================================
  // TEIL A: AUTONOM ERKANNTE FOKUS-KPIS (KeyKpiSpotlight)
  // =========================================================================
  if (!showMarginsPanel) {
    const kpis = ex.focusKpis.slice(0, 3)
    const anyKpiFocused = kpis.some((k) => focus === k.id.toLowerCase())

    return (
      <AbsoluteFill style={{ padding: '86px 96px 64px', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
            AUTONOMOUS KPI RADAR · WHAT ACTUALLY MOVES {ex.ticker}
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 56, color: LONG_TEXT, marginTop: 6 }}>
            Behind the Numbers & Key Operational Drivers
          </div>
        </div>

        <div style={{ display: 'flex', gap: 26, alignItems: 'stretch', flex: 1, marginTop: 28, marginBottom: 16 }}>
          {kpis.map((kpi, idx) => {
            const isFocused = focus === kpi.id.toLowerCase()
            const isDimmed = Boolean(beat?.dimOthers && anyKpiFocused && !isFocused)
            return (
              <KeyKpiSpotlight
                key={kpi.id}
                kpi={kpi}
                index={idx}
                isFocused={isFocused}
                isDimmed={isDimmed}
                accentColor={accent}
              />
            )
          })}
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // TEIL B: MARGEN (BPS) & CAPEX / FCF VEKTOR-PANEL
  // =========================================================================
  const panelStart =
    beats.find((b) => b.visualType === 'margins_cashflow_panel')?.localFrom ?? Math.round(durationInFrames * 0.55)
  const localF = Math.max(0, frame - panelStart)
  const anim = spring({ frame: localF, fps, config: { damping: 17, mass: 0.78 } })
  const mc = ex.marginCashflow

  const focusCash = focus.includes('capex') || focus.includes('fcf')
  const focusNote = focus.includes('accounting') || focus.includes('note')

  const fcfVal = mc.fcfActualM ?? 0
  const capexVal = mc.capexActualM ?? 0
  const maxCf = Math.max(Math.abs(fcfVal), Math.abs(capexVal), 1)

  return (
    <AbsoluteFill style={{ padding: '86px 96px 60px', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
            QUALITY & ACCOUNTING CHECK
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 54, color: LONG_TEXT, marginTop: 6 }}>
            Margins, CapEx & Free Cash Flow Conversion
          </div>
        </div>
        {beat?.highlightBadge && (
          <div
            style={{
              padding: '8px 16px',
              borderRadius: 999,
              background: mitAlpha(accent, 0.16),
              border: `1px solid ${mitAlpha(accent, 0.5)}`,
              fontFamily: LONG_MONO,
              fontWeight: 700,
              fontSize: 13,
              color: accent,
            }}
          >
            {beat.highlightBadge}
          </div>
        )}
      </div>

      {/* Mitte: Links Margen-Balken + bps, Rechts CapEx vs FCF Vektor-Vergleich */}
      <div style={{ display: 'flex', gap: 30, flex: 1, marginTop: 26, marginBottom: 18 }}>
        {/* Linke Karte: Margen & bps-Delta */}
        <div
          style={{
            flex: 1.15,
            background: EARNINGS_CARD,
            border: `1px solid ${!focusCash && !focusNote ? mitAlpha(accent, 0.55) : EARNINGS_BORDER}`,
            borderRadius: 20,
            padding: '28px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: focusCash ? 0.35 : 1,
            transition: 'opacity 0.25s',
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 1.8, color: LONG_MUTED }}>
            PROFITABILITY PROFILE (YOY DELTA IN BPS)
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 22, marginTop: 18 }}>
            {mc.margins.slice(0, 4).map((m, idx) => {
              const barGrow = spring({ frame: Math.max(0, localF - idx * 6), fps, config: { damping: 16, mass: 0.7 } })
              const bps = m.diffBps ?? 0
              const bpsColor = m.diffBps == null ? EARNINGS_SILVER : bps >= 0 ? LONG_GRUEN : LONG_ROT
              const pctWidth = Math.max(4, Math.min(100, (m.actualPct ?? 0) * barGrow))

              return (
                <div key={m.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
                    <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 21, color: LONG_TEXT }}>
                      {m.label}{' '}
                      <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>
                        ({m.accountingBasis})
                      </span>
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 26, color: LONG_TEXT }}>
                        {m.actualPct != null ? `${m.actualPct.toFixed(1)}%` : '—'}
                      </span>
                      {m.diffBpsDisplay && (
                        <span
                          style={{
                            padding: '4px 10px',
                            borderRadius: 8,
                            background: mitAlpha(bpsColor, 0.14),
                            border: `1px solid ${mitAlpha(bpsColor, 0.42)}`,
                            fontFamily: LONG_MONO,
                            fontWeight: 800,
                            fontSize: 13,
                            color: bpsColor,
                          }}
                        >
                          {m.diffBpsDisplay}
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ height: 12, borderRadius: 6, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${pctWidth}%`,
                        height: '100%',
                        borderRadius: 6,
                        background: bps >= 0 ? LONG_GRUEN : accent,
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Rechte Karte: CapEx vs. Free Cash Flow */}
        <div
          style={{
            flex: 0.85,
            background: EARNINGS_CARD,
            border: `1px solid ${focusCash ? mitAlpha(LONG_GRUEN, 0.6) : EARNINGS_BORDER}`,
            borderRadius: 20,
            padding: '28px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: focusNote ? 0.4 : 1,
            transition: 'opacity 0.25s',
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 1.8, color: LONG_MUTED }}>
            CASH GENERATION VS. REINVESTMENT
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 36, height: 240, padding: '16px 12px 0' }}>
            {/* Free Cash Flow Balken */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 30, color: LONG_GRUEN, marginBottom: 8 }}>
                {mc.fcfActualM != null ? formatMetricValue(mc.fcfActualM, 'money_m', ex.currency) : '—'}
              </div>
              <div
                style={{
                  width: '72%',
                  height: `${Math.max(12, Math.round((Math.abs(fcfVal) / maxCf) * 145 * anim))}px`,
                  borderRadius: '12px 12px 4px 4px',
                  background: `linear-gradient(180deg, ${LONG_GRUEN} 0%, ${mitAlpha(LONG_GRUEN, 0.4)} 100%)`,
                  border: `1px solid ${mitAlpha(LONG_GRUEN, 0.7)}`,
                }}
              />
              <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_TEXT, marginTop: 12 }}>FREE CASH FLOW</div>
              {mc.fcfYoYPct != null && (
                <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_GRUEN, marginTop: 2 }}>
                  {mc.fcfYoYPct > 0 ? '+' : ''}
                  {mc.fcfYoYPct.toFixed(1)}% YoY
                </div>
              )}
            </div>

            {/* CapEx Balken */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 30, color: accent, marginBottom: 8 }}>
                {mc.capexActualM != null ? formatMetricValue(mc.capexActualM, 'money_m', ex.currency) : '—'}
              </div>
              <div
                style={{
                  width: '72%',
                  height: `${Math.max(12, Math.round((Math.abs(capexVal) / maxCf) * 145 * anim))}px`,
                  borderRadius: '12px 12px 4px 4px',
                  background: `linear-gradient(180deg, ${accent} 0%, ${mitAlpha(accent, 0.35)} 100%)`,
                  border: `1px solid ${mitAlpha(accent, 0.65)}`,
                }}
              />
              <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_TEXT, marginTop: 12 }}>CAPEX</div>
              {mc.capexYoYPct != null && (
                <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: accent, marginTop: 2 }}>
                  {mc.capexYoYPct > 0 ? '+' : ''}
                  {mc.capexYoYPct.toFixed(1)}% YoY
                </div>
              )}
            </div>
          </div>

          <div style={{ borderTop: `1px solid ${EARNINGS_BORDER}`, paddingTop: 12, fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>
            BASIS: {ex.accountingBasisDefault.toUpperCase()} · STRICT FILING CHECK
          </div>
        </div>
      </div>

      {/* Footer: One-Time / GAAP vs Non-GAAP Filing Note */}
      <div
        style={{
          padding: '16px 24px',
          borderRadius: 16,
          background: EARNINGS_CARD,
          border: `1px solid ${focusNote ? mitAlpha(accent, 0.72) : EARNINGS_BORDER}`,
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
          FILING & ACCOUNTING NOTE
        </span>
        <span style={{ fontFamily: LONG_SANS, fontSize: 19, color: LONG_TEXT }}>
          {mc.oneTimeOrAccountingNote || 'No material non-recurring adjustments or GAAP/Non-GAAP distortions flagged.'}
        </span>
      </div>
    </AbsoluteFill>
  )
}
