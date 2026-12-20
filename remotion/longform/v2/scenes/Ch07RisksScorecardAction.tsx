/**
 * Kapitel 7: Risiken, Quality Scorecard & Konkrete Kaufzone (GEMINI.md).
 * - Teil A: Split-Screen Bull- vs. Bear-Card (grüne Checkmarks links, rote Warn-Icons rechts)
 * - Teil B: Final Quality Scorecard (XX/40, einmalig) & Action-Zone-Card mit visuellem
 *           Bewertungs-/Preis-Schieberegler (Current Price vs. Target Accumulation Zone),
 *           klarem Fazit (BUY / HOLD – WAIT FOR PULLBACK / PASS) & dezenter Offenlegung.
 */
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { SourceBadge, ThesisBreakerCard } from '../components/PatternInterrupts'
import { SAFE_ZONE, SMOOTH_SPRING_CONFIG, antiDeadAirCameraTransform } from '../motion-safe'
import { activeBeatAt, fmtSharePrice, type TimedBeat } from '../timeline-v2'
import type { BullBearItem, VideoPlan } from '../../../../lib/youtube/longform-v2/types'
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_PANEL,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from '../../long-look'

export function Ch07RisksScorecardAction({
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
  const d = plan.data.chapter7
  const ccy = plan.data.currency
  const accent = plan.accentColor || '#E9B44C'
  const { beat } = activeBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const showScorecardAction =
    beat?.visualType === 'scorecard_action_zone' || (!beats.length && frame >= durationInFrames * 0.42)
  const showThesisBreaker = beat?.visualType === 'thesis_breaker_card'
  const drift = antiDeadAirCameraTransform(frame, beat?.localFrom ?? 0, beat?.localTo ?? durationInFrames)

  // =========================================================================
  // MUSTERUNTERBRECHUNG #2: THESIS-BREAKER-CARD (ABSCHLUSS)
  // =========================================================================
  if (showThesisBreaker) {
    const az = d.actionZone
    const verdictColor = az.verdict === 'BUY' ? LONG_GRUEN : az.verdict === 'PASS' ? LONG_ROT : accent
    const breakers = plan.thesisBreakers?.length
      ? plan.thesisBreakers
      : plan.deepResearch?.thesisBreakers?.length
        ? plan.deepResearch.thesisBreakers
        : [
            'Operating margin deterioration across two consecutive quarters without stabilization.',
            'Structural weakening in cash conversion or capital return discipline below cost of capital.',
          ]
    const zoneText = `${fmtSharePrice(Math.round(az.targetZoneLow), ccy, 0)} – ${fmtSharePrice(Math.round(az.targetZoneHigh), ccy, 0)}`
    return (
      <ThesisBreakerCard
        companyName={plan.companyName}
        verdict={az.verdict}
        verdictColor={verdictColor}
        targetZoneText={zoneText}
        breakers={breakers}
        source={beat?.source ?? beat?.sourceLabel ?? plan.deepResearch?.steelmanBearCase?.source ?? 'SEC 10-K & Valuation Model'}
        accent={accent}
        frame={Math.max(0, frame - (beat?.localFrom ?? 0))}
        fps={fps}
      />
    )
  }

  // =========================================================================
  // TEIL A: SPLIT-SCREEN BULL VS. BEAR CARD
  // =========================================================================
  if (!showScorecardAction) {
    const bulls: BullBearItem[] = d.bullPoints?.length
      ? d.bullPoints
      : [
          { title: 'Durable Compounding Engine', detail: 'High-margin core franchise backed by strong cash conversion.' },
          { title: 'High Returns on Capital', detail: 'Sustained ROIC well above cost of capital.' },
          { title: 'Disciplined Capital Allocation', detail: 'Consistent reinvestment and shareholder returns.' },
        ]
    const bears: BullBearItem[] = d.bearPoints?.length
      ? d.bearPoints
      : [
          { title: 'Competitive & Tech Disruption', detail: 'New entrants and structural industry shifts.' },
          { title: 'Regulatory Pressure', detail: 'Antitrust or pricing scrutiny on core margins.' },
          { title: 'Valuation & Macro Sensitivity', detail: 'Multiple compression risk if growth decelerates.' },
        ]

    const dimBear = focus.includes('bull_points')
    const dimBull = focus.includes('bear_points')

    return (
      <AbsoluteFill style={{ padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom + 24}px`, transform: drift }}>
        <div style={{ marginBottom: 36 }}>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: accent }}>RISK / REWARD BALANCE</div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 58, color: LONG_TEXT, marginTop: 6 }}>
            Bull Case vs. Key Risks
          </div>
        </div>

        <div style={{ display: 'flex', gap: 36, flex: 1 }}>
          {/* LINKS: BULL CASE (Grüne Checkmarks) */}
          <div
            style={{
              flex: 1,
              background: LONG_PANEL,
              border: `1.5px solid ${dimBull ? 'rgba(243,241,236,0.08)' : mitAlpha(LONG_GRUEN, 0.55)}`,
              borderRadius: 24,
              padding: '32px 34px',
              opacity: dimBull ? 0.3 : 1,
              transition: 'opacity 0.25s',
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontSize: 16, fontWeight: 700, letterSpacing: 2, color: LONG_GRUEN, marginBottom: 26 }}>
              ✓ 3 BULL ARGUMENTS
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
              {bulls.slice(0, 3).map((item, idx) => {
                const anim = spring({ frame: Math.max(0, frame - idx * 14), fps, config: { damping: 16, mass: 0.7 } })
                return (
                  <div
                    key={item.title}
                    style={{
                      display: 'flex',
                      gap: 18,
                      alignItems: 'flex-start',
                      opacity: anim,
                      transform: `translateX(${(1 - anim) * -20}px)`,
                    }}
                  >
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 12,
                        background: mitAlpha(LONG_GRUEN, 0.16),
                        border: `1px solid ${LONG_GRUEN}`,
                        color: LONG_GRUEN,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontFamily: LONG_SANS,
                        fontWeight: 900,
                        fontSize: 22,
                        flexShrink: 0,
                      }}
                    >
                      ✓
                    </div>
                    <div>
                      <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 27, color: LONG_TEXT }}>{item.title}</div>
                      <div style={{ fontFamily: LONG_SANS, fontSize: 20, color: LONG_MUTED, marginTop: 6, lineHeight: 1.35 }}>
                        {item.detail}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* RECHTS: BEAR RISKS (Rote Warn-Icons) */}
          <div
            style={{
              flex: 1,
              background: LONG_PANEL,
              border: `1.5px solid ${dimBear ? 'rgba(243,241,236,0.08)' : mitAlpha(LONG_ROT, 0.55)}`,
              borderRadius: 24,
              padding: '32px 34px',
              opacity: dimBear ? 0.3 : 1,
              transition: 'opacity 0.25s',
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontSize: 16, fontWeight: 700, letterSpacing: 2, color: LONG_ROT, marginBottom: 26 }}>
              ▲ 3 KEY RISKS
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
              {bears.slice(0, 3).map((item, idx) => {
                const anim = spring({ frame: Math.max(0, frame - 18 - idx * 14), fps, config: { damping: 16, mass: 0.7 } })
                return (
                  <div
                    key={item.title}
                    style={{
                      display: 'flex',
                      gap: 18,
                      alignItems: 'flex-start',
                      opacity: anim,
                      transform: `translateX(${(1 - anim) * 20}px)`,
                    }}
                  >
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 12,
                        background: mitAlpha(LONG_ROT, 0.16),
                        border: `1px solid ${LONG_ROT}`,
                        color: LONG_ROT,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontFamily: LONG_SANS,
                        fontWeight: 900,
                        fontSize: 22,
                        flexShrink: 0,
                      }}
                    >
                      !
                    </div>
                    <div>
                      <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 27, color: LONG_TEXT }}>{item.title}</div>
                      <div style={{ fontFamily: LONG_SANS, fontSize: 20, color: LONG_MUTED, marginTop: 6, lineHeight: 1.35 }}>
                        {item.detail}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
        <SourceBadge source={beat?.source ?? beat?.sourceLabel ?? plan.deepResearch?.steelmanBearCase?.source ?? 'SEC 10-K & Risk Factors'} accent={accent} />
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // TEIL B: FINAL QUALITY SCORECARD (XX/40) & ACTION-ZONE-SLIDER + VERDICT
  // =========================================================================
  const actionStart = beats.find((b) => b.visualType === 'scorecard_action_zone')?.localFrom ?? Math.round(durationInFrames * 0.42)
  const localF = Math.max(0, frame - actionStart)
  const grow = spring({ frame: localF, fps, config: SMOOTH_SPRING_CONFIG })

  const az = d.actionZone
  const sc = d.scorecard
  const span = Math.max(1, az.sliderMax - az.sliderMin)
  const posPct = (price: number) => Math.max(2, Math.min(98, ((price - az.sliderMin) / span) * 100))

  const zoneLeftPct = posPct(az.targetZoneLow)
  const zoneWidthPct = Math.max(8, posPct(az.targetZoneHigh) - zoneLeftPct)
  const curPricePct = posPct(az.currentPrice)
  const fairMidPct = posPct(az.fairValueMid)

  const verdictColor = az.verdict === 'BUY' ? LONG_GRUEN : az.verdict === 'PASS' ? LONG_ROT : accent
  const dimScorecard = focus === 'action_slider'
  const dimSlider = focus === 'scorecard_reveal'

  const disclosureText =
    plan.owned === true
      ? `Disclosure: I own shares of ${plan.companyName} (${plan.ticker}). Not financial advice.`
      : plan.owned === false
        ? `Disclosure: I do not own shares of ${plan.companyName} (${plan.ticker}). Not financial advice.`
        : 'Disclosure: Informational & educational analysis only. Not financial advice.'

  return (
    <AbsoluteFill style={{ padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom + 18}px`, justifyContent: 'space-between', transform: drift }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: accent }}>FINAL VERDICT & BUY ZONE</div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 56, color: LONG_TEXT, marginTop: 4 }}>
            {plan.companyName} ({plan.ticker}) Quality Scorecard
          </div>
        </div>

        {/* Verdict Stamp */}
        <div
          style={{
            padding: '18px 34px',
            borderRadius: 18,
            background: mitAlpha(verdictColor, 0.18),
            border: `2.5px solid ${verdictColor}`,
            boxShadow: `0 18px 50px ${mitAlpha(verdictColor, 0.22)}`,
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 2, color: LONG_MUTED }}>FINAL DECISION</div>
          <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 38, color: verdictColor, marginTop: 2 }}>
            {az.verdict}
          </div>
        </div>
      </div>

      {/* Mitte: Links Quality Scorecard (XX/40), Rechts Action-Zone-Schieberegler */}
      <div style={{ display: 'flex', gap: 36, alignItems: 'stretch' }}>
        {/* Quality Scorecard */}
        <div
          style={{
            flex: 1,
            background: LONG_PANEL,
            border: `1.5px solid ${dimScorecard ? 'rgba(243,241,236,0.08)' : mitAlpha(accent, 0.5)}`,
            borderRadius: 24,
            padding: '30px 34px',
            opacity: dimScorecard ? 0.32 : 1,
            transition: 'opacity 0.25s',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 24 }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2, color: LONG_MUTED }}>QUALITY SCORECARD</span>
            <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 48, color: accent }}>
              {sc.total}
              <span style={{ fontSize: 24, color: LONG_MUTED }}>/{sc.maxTotal}</span>
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {sc.categories.map((cat, idx) => {
              const barGrow = spring({ frame: Math.max(0, localF - idx * 8), fps, config: { damping: 16, mass: 0.7 } })
              const c = cat.score >= 8 ? LONG_GRUEN : cat.score <= 4 ? LONG_ROT : accent
              return (
                <div key={cat.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 22, color: LONG_TEXT }}>
                      {cat.label} <span style={{ fontFamily: LONG_MONO, fontSize: 16, color: LONG_MUTED }}>({cat.metricText})</span>
                    </span>
                    <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 22, color: c }}>{cat.score}/10</span>
                  </div>
                  <div style={{ height: 14, borderRadius: 7, background: 'rgba(243,241,236,0.07)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${(cat.score / 10) * 100 * barGrow}%`,
                        height: '100%',
                        background: c,
                        borderRadius: 7,
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Action-Zone-Card mit visuellem Bewertungs-/Preis-Schieberegler */}
        <div
          style={{
            flex: 1.15,
            background: LONG_PANEL,
            border: `1.5px solid ${dimSlider ? 'rgba(243,241,236,0.08)' : mitAlpha(verdictColor, 0.55)}`,
            borderRadius: 24,
            padding: '30px 36px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            opacity: dimSlider ? 0.32 : 1,
            transition: 'opacity 0.25s',
          }}
        >
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2, color: LONG_MUTED }}>
              ACTION ZONE · BASED ON {az.anchorMetricLabel.toUpperCase()}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 18 }}>
              <div>
                <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>CURRENT PRICE</div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 46, color: LONG_TEXT }}>
                  {fmtSharePrice(az.currentPrice, ccy, 2)}
                </div>
                {az.currentMultiple != null && (
                  <div style={{ fontFamily: LONG_MONO, fontSize: 16, color: LONG_MUTED }}>
                    {az.currentMultiple.toFixed(1)}x vs. {az.tenYearAvgMultiple?.toFixed(1) ?? '—'}x 10Y Avg
                  </div>
                )}
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_GRUEN }}>TARGET ACCUMULATION ZONE</div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 46, color: LONG_GRUEN }}>
                  {fmtSharePrice(Math.round(az.targetZoneLow), ccy, 0)} – {fmtSharePrice(Math.round(az.targetZoneHigh), ccy, 0)}
                </div>
                {az.targetMultipleLow != null && az.targetMultipleHigh != null && (
                  <div style={{ fontFamily: LONG_MONO, fontSize: 16, color: LONG_GRUEN }}>
                    {az.targetMultipleLow.toFixed(1)}x – {az.targetMultipleHigh.toFixed(1)}x {az.anchorMetricLabel}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Visueller Preis-Schieberegler (BUY / WATCH / EXPENSIVE) */}
          <div style={{ position: 'relative', height: 158, marginTop: 28 }}>
            <div style={{ position: 'absolute', left: 0, right: 0, top: 38, display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.8 }}>
              <span style={{ color: LONG_GRUEN }}>BUY</span>
              <span style={{ color: accent }}>WATCH</span>
              <span style={{ color: LONG_ROT }}>EXPENSIVE</span>
            </div>
            {/* Track */}
            <div
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: 64,
                height: 22,
                borderRadius: 11,
                background: 'linear-gradient(90deg, rgba(111,211,154,0.28) 0%, rgba(233,180,76,0.22) 55%, rgba(239,106,90,0.32) 100%)',
                border: '1px solid rgba(243,241,236,0.12)',
              }}
            />

            {/* Target Accumulation Zone Band */}
            <div
              style={{
                position: 'absolute',
                left: `${zoneLeftPct}%`,
                width: `${zoneWidthPct}%`,
                top: 56,
                height: 38,
                borderRadius: 12,
                background: mitAlpha(LONG_GRUEN, 0.34),
                border: `2px solid ${LONG_GRUEN}`,
                opacity: grow,
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: `${zoneLeftPct + zoneWidthPct / 2}%`,
                top: 106,
                transform: 'translateX(-50%)',
                fontFamily: LONG_MONO,
                fontSize: 13,
                fontWeight: 700,
                color: LONG_GRUEN,
                whiteSpace: 'nowrap',
              }}
            >
              ACCUMULATION ZONE
            </div>

            {/* 10Y Fair Value Mid Tick */}
            <div
              style={{
                position: 'absolute',
                left: `${fairMidPct}%`,
                top: 52,
                width: 2,
                height: 46,
                background: 'rgba(243,241,236,0.55)',
              }}
            />

            {/* Current Price Marker (gleitet animiert an Zielposition) */}
            <div
              style={{
                position: 'absolute',
                left: `${interpolate(grow, [0, 1], [50, curPricePct])}%`,
                top: 14,
                transform: 'translateX(-50%)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
              }}
            >
              <div
                style={{
                  padding: '5px 12px',
                  borderRadius: 8,
                  background: '#F3F1EC',
                  color: '#0C0C0E',
                  fontFamily: LONG_MONO,
                  fontWeight: 800,
                  fontSize: 14,
                  whiteSpace: 'nowrap',
                }}
              >
                NOW {fmtSharePrice(az.currentPrice, ccy, 0)}
              </div>
              <div style={{ width: 4, height: 42, background: '#F3F1EC', marginTop: 4, borderRadius: 2 }} />
            </div>
          </div>
        </div>
      </div>

      {/* Dezente Offenlegungszeile unten */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingTop: 14,
          borderTop: '1px solid rgba(243,241,236,0.08)',
          fontFamily: LONG_MONO,
          fontSize: 15,
          color: LONG_MUTED,
        }}
      >
        <span>{disclosureText}</span>
        <span>{(plan.kanalName || 'DailyMoat').toUpperCase()}</span>
      </div>
      <SourceBadge source={beat?.source ?? beat?.sourceLabel ?? 'Valuation Model & 10Y Historical Multiples'} accent={accent} />
    </AbsoluteFill>
  )
}
