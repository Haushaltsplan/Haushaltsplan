/**
 * Kapitel 4 (06:00 – 07:30): Guidance & Thesis Check
 * - Oben: Guidance-Vergleich (RAISED / REAFFIRMED / LOWERED vs. Consensus) + Forward Multiple.
 * - Unten: Split-Screen Thesis Guardrails (`THESIS INTACT IF` vs. `WARNING SIGN IF`) + Offenlegung.
 */
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { classifyGuidanceVerdict, getGuidanceBannerPresentation } from '../../../lib/youtube/earnings/earnings-math'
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

export function Ch04GuidanceThesis({
  plan,
  beats,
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

  const anim = spring({ frame, fps, config: { damping: 17, mass: 0.78 } })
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
  const bannerColor =
    banner.tone === 'green' ? LONG_GRUEN : banner.tone === 'red' ? LONG_ROT : accent

  const dimGuidance = focus === 'thesis_intact' || focus === 'warning_sign'
  const dimGuardrails = focus === 'guidance_box' || focus === 'forward_multiple'
  const dimWarning = focus === 'thesis_intact'
  const dimIntact = focus === 'warning_sign'

  const disclosureText =
    plan.owned === true
      ? `Disclosure: I own shares of ${plan.companyName} (${plan.ticker}). Not financial advice.`
      : plan.owned === false
        ? `Disclosure: I do not own shares of ${plan.companyName} (${plan.ticker}). Not financial advice.`
        : 'Disclosure: Informational & educational analysis only. Not financial advice.'

  return (
    <AbsoluteFill style={{ padding: '82px 96px 52px', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
            OUTLOOK & THESIS GUARDRAILS
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 54, color: LONG_TEXT, marginTop: 4 }}>
            Forward Guidance & What To Watch Next
          </div>
        </div>

        <div
          style={{
            padding: '12px 24px',
            borderRadius: 16,
            background: mitAlpha(dirColor, 0.16),
            border: `1.5px solid ${mitAlpha(dirColor, 0.6)}`,
            fontFamily: LONG_DISPLAY,
            fontWeight: 900,
            fontSize: 28,
            color: dirColor,
            letterSpacing: 1,
          }}
        >
          GUIDANCE: {g.direction}
        </div>
      </div>

      {/* Obere Reihe: Guidance vs. Consensus + Forward Multiple */}
      <div
        style={{
          display: 'flex',
          gap: 24,
          marginTop: 18,
          opacity: dimGuidance ? 0.34 : anim,
          transition: 'opacity 0.25s',
        }}
      >
        <div
          style={{
            flex: 1.45,
            background: EARNINGS_CARD,
            border: `1px solid ${focus === 'guidance_box' ? mitAlpha(dirColor, 0.72) : EARNINGS_BORDER}`,
            borderRadius: 20,
            padding: '22px 28px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 24,
          }}
        >
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: LONG_MUTED }}>
              {g.periodLabel.toUpperCase()} · {g.metricLabel.toUpperCase()} OUTLOOK
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 40, color: LONG_TEXT, marginTop: 6 }}>
              {g.guidanceDisplay}
            </div>
            <div style={{ fontFamily: LONG_SANS, fontSize: 17, color: LONG_MUTED, marginTop: 6 }}>
              {g.summaryNote}
            </div>
          </div>

          <div
            style={{
              textAlign: 'right',
              paddingLeft: 24,
              borderLeft: `1px solid ${EARNINGS_BORDER}`,
              flexShrink: 0,
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.5, color: LONG_MUTED }}>CONSENSUS</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 32, color: 'rgba(243,241,236,0.78)', marginTop: 4 }}>
              {g.consensusDisplay}
            </div>
            {g.deltaDisplay && (
              <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, color: dirColor, marginTop: 4 }}>
                {g.deltaDisplay}
              </div>
            )}
          </div>
        </div>

        <div
          style={{
            flex: 0.75,
            background: EARNINGS_CARD,
            border: `1px solid ${focus === 'forward_multiple' ? mitAlpha(accent, 0.72) : EARNINGS_BORDER}`,
            borderRadius: 20,
            padding: '22px 26px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: LONG_MUTED }}>
            {(g.forwardMultipleLabel || 'FORWARD VALUATION').toUpperCase()}
          </div>
          <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 44, color: accent, marginTop: 4 }}>
            {g.forwardMultipleValue != null ? `${g.forwardMultipleValue.toFixed(1)}x` : 'N/A'}
          </div>
          <div style={{ fontFamily: LONG_SANS, fontSize: 16, color: LONG_MUTED, marginTop: 6, lineHeight: 1.35 }}>
            {g.forwardMultipleNote || `Updated valuation post-${ex.quarterLabel} results.`}
          </div>
        </div>
      </div>

      {/* Klassifiziertes Guidance-Urteil direkt über den Thesis Guardrails */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 18,
          marginTop: 14,
          padding: '12px 24px',
          borderRadius: 16,
          background: mitAlpha(bannerColor, 0.14),
          border: `1.5px solid ${mitAlpha(bannerColor, 0.58)}`,
          opacity: dimGuardrails ? 0.5 : 1,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span
            style={{
              padding: '5px 14px',
              borderRadius: 999,
              background: bannerColor,
              color: '#0A0A0C',
              fontFamily: LONG_MONO,
              fontWeight: 900,
              fontSize: 13,
              letterSpacing: 1.4,
            }}
          >
            {banner.badge}
          </span>
          <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 19, color: LONG_TEXT }}>
            {banner.detail}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontFamily: LONG_MONO, fontSize: 13 }}>
          {g.deltaDisplay ? <span style={{ color: bannerColor, fontWeight: 700 }}>{g.periodLabel}: {g.deltaDisplay}</span> : null}
          {g.fullYearDisplay ? (
            <span style={{ color: LONG_TEXT }}>
              {g.fullYearPeriodLabel || 'FY'}: {g.fullYearDisplay}
              {g.fullYearDeltaDisplay ? ` (${g.fullYearDeltaDisplay})` : ''}
            </span>
          ) : null}
        </div>
      </div>

      {/* Untere Reihe: Thesis Guardrails */}
      <div
        style={{
          display: 'flex',
          gap: 24,
          marginTop: 12,
          marginBottom: 12,
          opacity: dimGuardrails ? 0.34 : 1,
          transition: 'opacity 0.25s',
        }}
      >
        {/* THESIS INTACT IF */}
        <div
          style={{
            flex: 1,
            background: EARNINGS_CARD,
            border: `1px solid ${dimIntact ? EARNINGS_BORDER : mitAlpha(LONG_GRUEN, 0.55)}`,
            borderRadius: 20,
            padding: '22px 26px',
            opacity: dimIntact ? 0.3 : 1,
            transition: 'opacity 0.25s',
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 14, letterSpacing: 1.8, color: LONG_GRUEN, marginBottom: 16 }}>
            ✓ THESIS INTACT IF
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {g.thesisIntactIf.slice(0, 2).map((item, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    background: mitAlpha(LONG_GRUEN, 0.16),
                    border: `1px solid ${LONG_GRUEN}`,
                    color: LONG_GRUEN,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: LONG_SANS,
                    fontWeight: 900,
                    fontSize: 15,
                    flexShrink: 0,
                  }}
                >
                  ✓
                </span>
                <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 21, color: LONG_TEXT, lineHeight: 1.3 }}>
                  {item}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* WARNING SIGN IF */}
        <div
          style={{
            flex: 1,
            background: EARNINGS_CARD,
            border: `1px solid ${dimWarning ? EARNINGS_BORDER : mitAlpha(LONG_ROT, 0.55)}`,
            borderRadius: 20,
            padding: '22px 26px',
            opacity: dimWarning ? 0.3 : 1,
            transition: 'opacity 0.25s',
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 14, letterSpacing: 1.8, color: LONG_ROT, marginBottom: 16 }}>
            ▲ WARNING SIGN IF
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {g.warningSignIf.slice(0, 2).map((item, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    background: mitAlpha(LONG_ROT, 0.16),
                    border: `1px solid ${LONG_ROT}`,
                    color: LONG_ROT,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: LONG_SANS,
                    fontWeight: 900,
                    fontSize: 15,
                    flexShrink: 0,
                  }}
                >
                  !
                </span>
                <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 21, color: LONG_TEXT, lineHeight: 1.3 }}>
                  {item}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Offenlegungszeile */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingTop: 12,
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
