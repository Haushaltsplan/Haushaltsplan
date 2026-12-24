/**
 * Kapitel 4 (04:25 – 05:55): Earnings Call Decoder
 * Cleanes Dark-UI (#0A0A0C / EARNINGS_CARD) im exakten Stil von Kapitel 1:
 * - Ruhige Ease-Out-Transitions (250–350ms), kein Wackeln, kein Dauer-Pulsieren.
 * - Akt 1 (Quote Cinema + Live Agenda Rail): Aktive Aussage links mit stimmsynchroner Hervorhebung
 *         und prägnantem 1-Zeilen-Takeaway; rechts echte Topic-Namen + UP NEXT (kein THEME 02!).
 * - Akt 2 (3-Card Executive Synthesis): Alle 3 CallDecoderCards + einzeiliger Tone-Shift-Footer → Chapter 05.
 */
import { useMemo } from 'react'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { computeEarningsCh04Sync, fitCleanBullet } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsCallInsight, EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
import { bereinigeFirmenname } from '../../../lib/youtube/longform/longform-sync'
import { CallDecoderCard } from '../components/CallDecoderCard'
import { EarningsCompanyLogo } from '../components/EarningsCompanyLogo'
import {
  AccentSheenOverlay,
  BeatProgressTrack,
  StaticStatusDot,
  TimelineStepPills,
  easeOutCubic,
  sceneOpacity,
} from '../components/EarningsMotion'
import {
  EARNINGS_AMBER,
  EARNINGS_BLUE,
  EARNINGS_BORDER,
  EARNINGS_CARD,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_SERIF_KURSIV,
  LONG_TEXT,
  mitAlpha,
} from '../earnings-look'
import { activeEarningsBeatAt, type TimedEarningsBeat } from '../earnings-timeline'

function extractQuoteKeyStat(insight: EarningsCallInsight): string | null {
  const src = `${insight.verbatimQuote || ''} ${insight.takeaway || ''}`
  const m =
    src.match(/[-+]?[$€£¥]\s*\d+(?:[.,]\d+)?\s*(?:billion|million|trillion|[BMK])\b/i) ??
    src.match(/\b\d{1,3}(?:,\d{3})+\s+(?:GPUs?|servers?|chips?|sites?|customers?|clients?|days?|hours?)\b/i) ??
    src.match(/\b\d+(?:\.\d+)?\s*(?:days?|hours?|percent|%)\b/i)
  if (!m) return null
  return m[0].replace(/\s+/g, ' ').replace(/\bpercent\b/i, '%').replace(/\bbillion\b/i, 'B').replace(/\bmillion\b/i, 'M').trim().toUpperCase()
}

export function Ch04CallDecoder({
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
    () => computeEarningsCh04Sync({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )

  const rawInsights = ex.callInsights.slice(0, 3)
  const orderedInsights = sync.orderedInsightIds
    .map((id) => rawInsights.find((c) => c.id === id))
    .filter((c): c is EarningsCallInsight => Boolean(c))
  const insights = orderedInsights.length > 0 ? orderedInsights : rawInsights

  const noTranscript = ex.hasTranscript === false
  const isQaSummaryStage = frame >= sync.qaSummaryFrame || focus === 'qa_summary'
  const pqcIntro = ex.priorQuarterContext
  const inIntroContextAct =
    sync.hasIntroContextAct &&
    frame < sync.firstInsightFrame &&
    Boolean(pqcIntro && (pqcIntro.toneShiftNote?.trim() || (pqcIntro.promiseVsDelivery?.length ?? 0) > 0))

  // =========================================================================
  // AKT 0: PRIOR-QUARTER CREDIBILITY CHECK & TONE SHIFT
  // =========================================================================
  if (inIntroContextAct && pqcIntro) {
    const introSpan = Math.max(30, sync.firstInsightFrame)
    const introProg = Math.min(1, frame / introSpan)
    const introEnter = sceneOpacity(frame)
    const rightEnter = easeOutCubic(frame, Math.round(introSpan * 0.14), 14)
    const firstProm = pqcIntro.promiseVsDelivery?.[0]
    const promStatus = (firstProm?.deliveryStatus || 'DELIVERED').toUpperCase()
    const promColor = /MISS|SHORT|BELOW|SLIP/.test(promStatus) ? LONG_ROT : LONG_GRUEN
    const toneNote = fitCleanBullet(
      pqcIntro.toneShiftNote,
      'Management shifted from forward booking targets to physical execution proof.',
      { maxLen: 155 },
    )
    const promOutcome = fitCleanBullet(
      firstProm?.outcomeDetail,
      firstProm?.promise || 'Prior quarter commitments tracked cleanly against reported actuals.',
      { maxLen: 120 },
    )
    const promPromise = fitCleanBullet(
      firstProm?.promise,
      'Prior quarter outlook benchmark.',
      { maxLen: 95 },
    )

    return (
      <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: introEnter }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={42} variant="badge" />
              <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 2, color: accent, fontWeight: 700 }}>
                CHAPTER 04 · CREDIBILITY &amp; TONE SHIFT
              </div>
              <TimelineStepPills current={0} total={insights.length + 2} color={accent} />
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 6 }}>
              Promise vs. Delivery Entering This Call
            </div>
          </div>
          {firstProm && (
            <span
              style={{
                padding: '8px 18px',
                borderRadius: 999,
                background: mitAlpha(promColor, 0.16),
                border: `1.5px solid ${mitAlpha(promColor, 0.55)}`,
                fontFamily: LONG_MONO,
                fontWeight: 900,
                fontSize: 14,
                letterSpacing: 1.4,
                color: promColor,
                flexShrink: 0,
              }}
            >
              {promStatus}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 26, flex: 1, margin: '18px 0 14px', alignItems: 'stretch' }}>
          {/* Links: Prior-Quarter Promise vs Delivery */}
          <div
            style={{
              flex: 1.15,
              background: EARNINGS_CARD,
              border: `1.5px solid ${mitAlpha(promColor, 0.72)}`,
              borderRadius: 22,
              padding: '30px 34px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              position: 'relative',
              overflow: 'hidden',
              boxShadow: '0 24px 64px rgba(0, 0, 0, 0.42)',
            }}
          >
            <AccentSheenOverlay localFrame={frame} startFrame={2} durationFrames={26} color={promColor} />
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <StaticStatusDot color={promColor} size={6} />
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.8, color: promColor, fontWeight: 800 }}>
                    PRIOR QUARTER CREDIBILITY CHECK
                  </span>
                </div>
                <span style={{ fontFamily: LONG_MONO, fontSize: 12.5, color: LONG_MUTED }}>
                  {firstProm?.priorQuarterLabel?.toUpperCase() || 'PRIOR QUARTER'}
                </span>
              </div>

              <div style={{ marginTop: 22, padding: '18px 22px', borderRadius: 16, background: 'rgba(243,241,236,0.03)', border: `1px solid ${EARNINGS_BORDER}` }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.5, color: LONG_MUTED }}>PROMISED</div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 25, color: LONG_TEXT, marginTop: 6, lineHeight: 1.3 }}>
                  {promPromise}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', margin: '12px 0', fontFamily: LONG_MONO, fontSize: 18, color: promColor, fontWeight: 900 }}>
                ↓ DELIVERED
              </div>

              <div style={{ padding: '18px 22px', borderRadius: 16, background: mitAlpha(promColor, 0.08), border: `1px solid ${mitAlpha(promColor, 0.4)}` }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.5, color: promColor, fontWeight: 800 }}>
                  ACTUAL OUTCOME · {promStatus}
                </div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 25, color: LONG_TEXT, marginTop: 6, lineHeight: 1.3 }}>
                  {promOutcome}
                </div>
              </div>
            </div>
            <BeatProgressTrack progress={introProg} color={promColor} height={4} />
          </div>

          {/* Rechts: Management Tone Shift */}
          <div
            style={{
              flex: 1,
              background: EARNINGS_CARD,
              border: `1.5px solid ${mitAlpha(accent, 0.62)}`,
              borderRadius: 22,
              padding: '30px 34px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              opacity: 0.35 + 0.65 * rightEnter,
              transform: `translateY(${((1 - rightEnter) * 10).toFixed(2)}px)`,
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <div style={{ position: 'absolute', right: 24, bottom: 26, pointerEvents: 'none' }}>
              <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={132} variant="watermark" />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <StaticStatusDot color={accent} size={6} />
                <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.8, color: accent, fontWeight: 800 }}>
                  MANAGEMENT TONE SHIFT
                </span>
              </div>
              <div
                style={{
                  marginTop: 24,
                  paddingLeft: 20,
                  borderLeft: `3px solid ${mitAlpha(accent, 0.78)}`,
                  fontFamily: LONG_SERIF_KURSIV,
                  fontSize: 31,
                  color: LONG_TEXT,
                  lineHeight: 1.38,
                }}
              >
                {toneNote}
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 14, borderTop: `1px solid ${EARNINGS_BORDER}` }}>
              <span style={{ fontFamily: LONG_MONO, fontSize: 12.5, color: LONG_MUTED }}>
                {insights.length} CALL HIGHLIGHTS AHEAD
              </span>
              <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: accent, fontWeight: 800 }}>
                NEXT: FIRST REMARK →
              </span>
            </div>
          </div>
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // AKT 1: ACTIVE CALL QUOTE CINEMA + LIVE CALL AGENDA RAIL
  // =========================================================================
  if (!isQaSummaryStage && insights.length > 0) {
    const activeRange = sync.activeInsightRangeAt(frame, focus)
    const activeIdx = Math.max(0, insights.findIndex((c) => c.id === (activeRange?.id ?? insights[0]?.id)))
    const activeInsight = insights[activeIdx] ?? insights[0]!
    const revealedCount = Math.max(1, insights.filter((c) => frame >= (sync.revealFrames[c.id] ?? 0)).length)
    const keyStatChip = extractQuoteKeyStat(activeInsight)

    const startF = sync.revealFrames[activeInsight.id] ?? 0
    const localF = Math.max(0, frame - startF)
    const cardEnter = sceneOpacity(localF, 11, 0.72)
    const progress = activeRange?.progress ?? Math.min(1, localF / 95)
    const takeawayEnter = easeOutCubic(progress, 0.36, 0.22)

    const isQa = activeInsight.speakerRole.includes('Q&A')
    const roleColor = isQa ? EARNINGS_AMBER : EARNINGS_BLUE
    const conciseQuote = fitCleanBullet(activeInsight.verbatimQuote, activeInsight.takeaway, { maxLen: 145 })
    const conciseTakeaway = fitCleanBullet(activeInsight.takeaway, activeInsight.topic, { maxLen: 88 })
    const quoteWords = conciseQuote.split(/\s+/).filter(Boolean)
    const litCount = Math.max(1, Math.ceil(quoteWords.length * Math.min(1, progress * 1.15 + 0.08)))

    return (
      <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: sceneOpacity(localF) }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={42} variant="badge" />
              <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 2, color: accent, fontWeight: 700 }}>
                {noTranscript
                  ? `CHAPTER 04 · STRATEGIC RELEASE DECODER (${revealedCount}/${insights.length})`
                  : `CHAPTER 04 · EARNINGS CALL DECODER (${revealedCount}/${insights.length})`}
              </div>
              <TimelineStepPills current={activeIdx} total={insights.length + 1} color={roleColor} />
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 6 }}>
              {noTranscript
                ? 'What Management Signaled In The Filing'
                : 'Management Remarks vs. Analyst Pushback'}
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

        <div style={{ display: 'flex', gap: 26, flex: 1, margin: '16px 0 12px', alignItems: 'stretch' }}>
          {/* Links: Ruhige Quote-Bühne */}
          <div
            style={{
              flex: 1.72,
              background: EARNINGS_CARD,
              border: `1.5px solid ${mitAlpha(roleColor, 0.72)}`,
              borderRadius: 22,
              padding: '28px 34px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              opacity: cardEnter,
              transform: `translateY(${((1 - cardEnter) * 10).toFixed(2)}px) scale(1)`,
              boxShadow: '0 24px 64px rgba(0, 0, 0, 0.42)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <AccentSheenOverlay localFrame={localF} startFrame={0} durationFrames={26} color={roleColor} />
            <div style={{ position: 'absolute', right: 26, bottom: 90, pointerEvents: 'none' }}>
              <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={roleColor} size={118} variant="watermark" />
            </div>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <StaticStatusDot color={roleColor} size={6} />
                  <span
                    style={{
                      padding: '5px 13px',
                      borderRadius: 999,
                      background: mitAlpha(roleColor, 0.16),
                      border: `1px solid ${mitAlpha(roleColor, 0.48)}`,
                      fontFamily: LONG_MONO,
                      fontWeight: 800,
                      fontSize: 13,
                      letterSpacing: 1.3,
                      color: roleColor,
                    }}
                  >
                    {activeInsight.speakerRole}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {keyStatChip && (
                    <span
                      style={{
                        padding: '5px 13px',
                        borderRadius: 999,
                        background: mitAlpha(accent, 0.16),
                        border: `1px solid ${mitAlpha(accent, 0.5)}`,
                        fontFamily: LONG_MONO,
                        fontWeight: 900,
                        fontSize: 13,
                        color: accent,
                      }}
                    >
                      {keyStatChip}
                    </span>
                  )}
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED }}>
                    {isQa ? 'ANALYST PUSHBACK' : 'PREPARED REMARKS'} · 0{activeIdx + 1}/0{insights.length}
                  </span>
                </div>
              </div>

              <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 1.6, color: accent, marginTop: 18, fontWeight: 700 }}>
                {activeInsight.topic.toUpperCase()}
              </div>

              <div
                style={{
                  marginTop: 18,
                  paddingLeft: 22,
                  borderLeft: `3px solid ${mitAlpha(roleColor, 0.75)}`,
                  fontFamily: LONG_SERIF_KURSIV,
                  fontSize: quoteWords.length > 22 ? 29 : 34,
                  lineHeight: 1.35,
                }}
              >
                <span style={{ color: roleColor }}>“</span>
                {quoteWords.map((w, wIdx) => (
                  <span
                    key={wIdx}
                    style={{
                      color: wIdx < litCount ? '#F3F1EC' : 'rgba(243, 241, 236, 0.36)',
                    }}
                  >
                    {w}
                    {wIdx < quoteWords.length - 1 ? ' ' : ''}
                  </span>
                ))}
                <span style={{ color: roleColor }}>”</span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                style={{
                  padding: '16px 20px',
                  borderRadius: 14,
                  background: 'rgba(243,241,236,0.035)',
                  border: `1px solid ${EARNINGS_BORDER}`,
                  opacity: takeawayEnter,
                  transform: `translateY(${((1 - takeawayEnter) * 8).toFixed(2)}px)`,
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontSize: 12.5, letterSpacing: 1.4, color: roleColor, fontWeight: 800 }}>
                  SO WHAT? INVESTOR TAKEAWAY
                </div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 700, fontSize: 22, color: LONG_TEXT, marginTop: 6, lineHeight: 1.3 }}>
                  {conciseTakeaway}
                </div>
              </div>
              <BeatProgressTrack progress={progress} color={roleColor} height={4} />
            </div>
          </div>

          {/* Rechts: Call & Q&A Agenda (echte Themennamen mit UP NEXT statt THEME 02!) */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.8, color: LONG_MUTED, paddingLeft: 4 }}>
              CALL &amp; Q&amp;A AGENDA · {revealedCount} / {insights.length}
            </div>
            {insights.map((item) => {
              const rf = sync.revealFrames[item.id] ?? 0
              const revealed = frame >= rf
              const isAct = item.id === activeInsight.id
              const col = item.speakerRole.includes('Q&A') ? EARNINGS_AMBER : EARNINGS_BLUE
              const ent = revealed ? easeOutCubic(frame - rf, 0, 9) : 0

              if (!revealed) {
                return (
                  <div
                    key={item.id}
                    style={{
                      flex: 1,
                      borderRadius: 16,
                      padding: '16px 20px',
                      border: `1px dashed ${EARNINGS_BORDER}`,
                      background: 'rgba(243,241,236,0.015)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <span
                      style={{
                        fontFamily: LONG_SANS,
                        fontWeight: 600,
                        fontSize: 17.5,
                        color: 'rgba(243,241,236,0.72)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.topic}
                    </span>
                    <span
                      style={{
                        padding: '4px 11px',
                        borderRadius: 999,
                        background: 'rgba(243,241,236,0.05)',
                        border: `1px solid ${EARNINGS_BORDER}`,
                        fontFamily: LONG_MONO,
                        fontSize: 11.5,
                        fontWeight: 700,
                        letterSpacing: 1.1,
                        color: LONG_MUTED,
                        flexShrink: 0,
                      }}
                    >
                      UP NEXT
                    </span>
                  </div>
                )
              }

              return (
                <div
                  key={item.id}
                  style={{
                    flex: 1,
                    borderRadius: 16,
                    padding: '16px 20px',
                    background: EARNINGS_CARD,
                    border: `1.5px solid ${isAct ? mitAlpha(col, 0.85) : EARNINGS_BORDER}`,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    opacity: ent * (isAct ? 1 : 0.72),
                    transform: `translateY(${((1 - ent) * 8).toFixed(2)}px) scale(1)`,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {isAct && <StaticStatusDot color={col} size={5} />}
                      <span style={{ fontFamily: LONG_MONO, fontSize: 12.5, color: col, fontWeight: 800 }}>{item.speakerRole}</span>
                    </div>
                    {!isAct && <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_GRUEN, fontWeight: 800 }}>✓</span>}
                  </div>
                  <div style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 19, color: LONG_TEXT, marginTop: 6, lineHeight: 1.26 }}>
                    {item.topic}
                  </div>
                  {isAct && <BeatProgressTrack progress={progress} color={col} height={2.5} />}
                </div>
              )
            })}
          </div>
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // AKT 2: ALLE 3 KARTEN IM ÜBERBLICK + KOMPAKTER TONE SHIFT FOOTER
  // =========================================================================
  const sumLocalF = Math.max(0, frame - sync.qaSummaryFrame)
  const sumEnter = sceneOpacity(sumLocalF)
  const sweep = Math.min(1, sumLocalF / Math.max(24, durationInFrames - sync.qaSummaryFrame))
  const sweepCardIdx = insights.length > 0 ? Math.min(insights.length - 1, Math.floor(sweep * insights.length)) : 0

  const pqc = ex.priorQuarterContext
  const firstPromise = pqc?.promiseVsDelivery?.[0]
  const rawFooter = pqc?.toneShiftNote
    ? pqc.toneShiftNote
    : firstPromise
      ? `${firstPromise.priorQuarterLabel}: ${firstPromise.deliveryStatus} — ${firstPromise.outcomeDetail}`
      : null
  const conciseFooter = fitCleanBullet(
    rawFooter,
    'Management tone and analyst pushback now face forward guidance.',
    { maxLen: 92 },
  )

  return (
    <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: sumEnter }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={42} variant="badge" />
            <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 2, color: accent, fontWeight: 700 }}>
              {noTranscript
                ? 'STRATEGIC RELEASE DECODER · EXECUTIVE SYNTHESIS'
                : 'EARNINGS CALL DECODER · COMPLETE VERDICT'}
            </div>
            <TimelineStepPills current={insights.length} total={insights.length + 1} color={accent} />
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 6 }}>
            {noTranscript
              ? 'What Management Signaled In The Filing'
              : 'What Management Said — And What Analysts Pressed On'}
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
            }}
          >
            {beat.highlightBadge}
          </span>
        )}
      </div>

      <div style={{ display: 'flex', gap: 22, alignItems: 'stretch', flex: 1, marginTop: 18, marginBottom: 14 }}>
        {insights.map((item, idx) => (
          <CallDecoderCard
            key={item.id}
            insight={item}
            index={idx}
            revealFrame={sync.qaSummaryFrame}
            isFocused={idx === sweepCardIdx}
            isDimmed={false}
            accentColor={accent}
            noTranscript={noTranscript}
          />
        ))}
      </div>

      <div
        style={{
          padding: '15px 22px 12px',
          borderRadius: 16,
          background: EARNINGS_CARD,
          border: `1.5px solid ${mitAlpha(accent, 0.72)}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <StaticStatusDot color={accent} size={6} />
            <span
              style={{
                padding: '4px 11px',
                borderRadius: 8,
                background: mitAlpha(accent, 0.16),
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 12.5,
                letterSpacing: 1.3,
                color: accent,
                flexShrink: 0,
              }}
            >
              {rawFooter ? 'TONE SHIFT / CREDIBILITY' : 'INVESTOR SIGNAL'}
            </span>
            <span style={{ fontFamily: LONG_SANS, fontSize: 18.5, color: LONG_TEXT }}>
              {conciseFooter}
            </span>
          </div>
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 14, color: accent, flexShrink: 0 }}>
            NEXT: CHAPTER 05 →
          </span>
        </div>
        <BeatProgressTrack progress={sweep} color={accent} height={3} />
      </div>
    </AbsoluteFill>
  )
}
