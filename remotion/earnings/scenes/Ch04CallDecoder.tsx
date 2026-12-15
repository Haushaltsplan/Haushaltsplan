/**
 * Kapitel 4 (04:25 – 05:55): Earnings Call Decoder
 * 2-Stufen Motion-Showcase ohne Standbilder:
 * - Stufe A (Quote Cinema + Progressive Topic Rail): Aktive Aussage links mit Wort-für-Wort-Zitat-Aufhellung,
 *   verzögertem Investor-Takeaway-Panel & rechts Live-Agenda-Rail (uneröffnete Themen noch verborgen).
 * - Stufe B (Full Decoder & Credibility Signal): Zoom-Out auf alle 3 Glass-Karten + TONE SHIFT / INVESTOR SIGNAL.
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { computeEarningsCh04Sync } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
import { CallDecoderCard } from '../components/CallDecoderCard'
import { BeatProgressTrack, LivePulseDot, computeLivingCameraStyle } from '../components/EarningsMotion'
import {
  EARNINGS_BORDER,
  EARNINGS_CARD,
  EARNINGS_GLASS,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_SANS,
  LONG_SERIF,
  LONG_SERIF_KURSIV,
  LONG_TEXT,
  mitAlpha,
} from '../earnings-look'
import { activeEarningsBeatAt, type TimedEarningsBeat } from '../earnings-timeline'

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
  const { fps } = useVideoConfig()
  const ex = plan.extraction
  const accent = plan.accentColor || '#E9B44C'
  const { beat } = activeEarningsBeatAt(beats, frame)
  const focus = (beat?.focusTarget ?? '').toLowerCase()

  const sync = useMemo(
    () => computeEarningsCh04Sync({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )

  const insights = ex.callInsights.slice(0, 3)
  const noTranscript = ex.hasTranscript === false
  const isQaSummaryStage = frame >= sync.qaSummaryFrame || focus === 'qa_summary'

  // =========================================================================
  // STUFE A: ACTIVE CALL QUOTE CINEMA + PROGRESSIVE TOPIC RAIL
  // =========================================================================
  if (!isQaSummaryStage && insights.length > 0) {
    const activeRange = sync.activeInsightRangeAt(frame, focus)
    const activeIdx = Math.max(0, insights.findIndex((c) => c.id === (activeRange?.id ?? insights[0]?.id)))
    const activeInsight = insights[activeIdx] ?? insights[0]!
    const startF = sync.revealFrames[activeInsight.id] ?? 0
    const localF = Math.max(0, frame - startF)
    const cardSpring = spring({ frame: localF, fps, config: { damping: 16, mass: 0.74 } })
    const takeawaySpring = spring({ frame: Math.max(0, localF - 14), fps, config: { damping: 17, mass: 0.78 } })
    const camStyle = computeLivingCameraStyle(frame, Math.max(45, sync.qaSummaryFrame), 1.016)
    const progress = activeRange?.progress ?? Math.min(1, localF / 95)

    const isQa = activeInsight.speakerRole.includes('Q&A')
    const roleColor = isQa ? accent : LONG_GRUEN
    const quoteWords = activeInsight.verbatimQuote.split(/\s+/).filter(Boolean)
    const litCount = Math.max(1, Math.ceil(quoteWords.length * Math.min(1, progress * 1.18 + 0.08)))

    return (
      <AbsoluteFill style={{ padding: '78px 96px 52px', justifyContent: 'space-between', ...camStyle }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
              {noTranscript
                ? `STRATEGIC RELEASE DECODER · SIGNAL (${activeIdx + 1}/${insights.length})`
                : `EARNINGS CALL DECODER · INSIDE THE ROOM (${activeIdx + 1}/${insights.length})`}
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 50, color: LONG_TEXT, marginTop: 4 }}>
              {noTranscript
                ? 'What Management Signaled In The Filing'
                : 'Management Remarks vs. Analyst Pushback'}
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

        <div style={{ display: 'flex', gap: 26, flex: 1, margin: '18px 0 12px', alignItems: 'stretch' }}>
          {/* Links: Quote Cinema */}
          <div
            style={{
              flex: 1.85,
              background: EARNINGS_GLASS,
              border: `1.5px solid ${mitAlpha(roleColor, 0.72)}`,
              borderRadius: 24,
              padding: '30px 36px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              opacity: cardSpring,
              transform: `translateY(${(1 - cardSpring) * 16}px) scale(${(1 + 0.01 * progress).toFixed(4)})`,
              boxShadow: `0 26px 70px ${mitAlpha(roleColor, 0.16)}`,
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <LivePulseDot color={roleColor} frame={frame} size={6} />
                  <span
                    style={{
                      padding: '5px 12px',
                      borderRadius: 999,
                      background: mitAlpha(roleColor, 0.16),
                      border: `1px solid ${mitAlpha(roleColor, 0.45)}`,
                      fontFamily: LONG_MONO,
                      fontWeight: 800,
                      fontSize: 12,
                      letterSpacing: 1.3,
                      color: roleColor,
                    }}
                  >
                    {activeInsight.speakerRole}
                  </span>
                </div>
                <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>
                  TOPIC 0{activeIdx + 1} / 0{insights.length}
                </span>
              </div>

              <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 1.6, color: accent, marginTop: 18 }}>
                {activeInsight.topic.toUpperCase()}
              </div>

              {/* Progressives Wort-für-Wort-Zitat */}
              <div
                style={{
                  marginTop: 18,
                  paddingLeft: 22,
                  borderLeft: `3px solid ${mitAlpha(roleColor, 0.75)}`,
                  fontFamily: LONG_SERIF_KURSIV,
                  fontSize: quoteWords.length > 26 ? 28 : 34,
                  lineHeight: 1.34,
                }}
              >
                <span style={{ color: roleColor }}>“</span>
                {quoteWords.map((w, wIdx) => (
                  <span
                    key={wIdx}
                    style={{
                      color: wIdx < litCount ? '#F3F1EC' : 'rgba(243, 241, 236, 0.34)',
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
                  opacity: takeawaySpring,
                  transform: `translateY(${(1 - takeawaySpring) * 10}px)`,
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.5, color: roleColor, fontWeight: 800 }}>
                  SO WHAT? INVESTOR TAKEAWAY
                </div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 700, fontSize: 22, color: LONG_TEXT, marginTop: 6, lineHeight: 1.3 }}>
                  {activeInsight.takeaway}
                </div>
              </div>
              <BeatProgressTrack progress={progress} color={roleColor} height={4} />
            </div>
          </div>

          {/* Rechts: Progressive 3-Themen-Agenda */}
          <div style={{ flex: 0.95, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.8, color: LONG_MUTED }}>
              CALL &amp; Q&amp;A AGENDA
            </div>
            {insights.map((item, idx) => {
              const rf = sync.revealFrames[item.id] ?? 0
              const revealed = frame >= rf
              const isAct = item.id === activeInsight.id
              const col = item.speakerRole.includes('Q&A') ? accent : LONG_GRUEN
              const ent = revealed ? spring({ frame: Math.max(0, frame - rf), fps, config: { damping: 16, mass: 0.72 } }) : 0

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
                    }}
                  >
                    <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>THEME 0{idx + 1}</span>
                    <span style={{ fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED, opacity: 0.6 }}>UPCOMING ···</span>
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
                    opacity: isAct ? ent : ent * 0.72,
                    transform: `scale(${isAct ? 1.02 : 1})`,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontFamily: LONG_MONO, fontSize: 11, color: col, fontWeight: 700 }}>{item.speakerRole}</span>
                    {!isAct && <span style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_GRUEN }}>✓</span>}
                  </div>
                  <div style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 19, color: LONG_TEXT, marginTop: 6, lineHeight: 1.25 }}>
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
  // STUFE B: ALLE 3 KARTEN IM ÜBERBLICK + CREDIBILITY / TONE SHIFT FOOTER
  // =========================================================================
  const sumLocalF = Math.max(0, frame - sync.qaSummaryFrame)
  const sumEnter = spring({ frame: sumLocalF, fps, config: { damping: 17, mass: 0.78 } })
  const sumCam = computeLivingCameraStyle(sumLocalF, Math.max(45, durationInFrames - sync.qaSummaryFrame), 1.015)
  const sweep = interpolate(sumLocalF, [2, 36], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })

  const pqc = ex.priorQuarterContext
  const firstPromise = pqc?.promiseVsDelivery?.[0]
  const priorFooterText = pqc?.toneShiftNote
    ? pqc.toneShiftNote
    : firstPromise
      ? `${firstPromise.priorQuarterLabel}: ${firstPromise.deliveryStatus} — ${firstPromise.outcomeDetail}`
      : null

  return (
    <AbsoluteFill style={{ padding: '78px 96px 52px', justifyContent: 'space-between', opacity: sumEnter, ...sumCam }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
            {noTranscript
              ? 'STRATEGIC RELEASE DECODER · FULL TAKEAWAYS'
              : 'EARNINGS CALL DECODER · COMPLETE VERDICT'}
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 50, color: LONG_TEXT, marginTop: 4 }}>
            {noTranscript
              ? 'What Management Signaled In The Filing'
              : 'What Management Said — And What Analysts Pressed On'}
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

      <div style={{ display: 'flex', gap: 24, alignItems: 'stretch', flex: 1, marginTop: 20, marginBottom: 14 }}>
        {insights.map((item, idx) => (
          <CallDecoderCard
            key={item.id}
            insight={item}
            index={idx}
            revealFrame={sync.qaSummaryFrame}
            isFocused={false}
            isDimmed={false}
            accentColor={accent}
          />
        ))}
      </div>

      <div
        style={{
          padding: '14px 22px 12px',
          borderRadius: 16,
          background: EARNINGS_CARD,
          border: `1.5px solid ${mitAlpha(accent, 0.72)}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <LivePulseDot color={accent} frame={frame} size={6} />
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 8,
                background: mitAlpha(accent, 0.16),
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 12,
                letterSpacing: 1.3,
                color: accent,
                flexShrink: 0,
              }}
            >
              {priorFooterText ? 'TONE SHIFT / CREDIBILITY' : 'INVESTOR SIGNAL'}
            </span>
            <span style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_TEXT }}>
              {priorFooterText || 'Management commentary and analyst pushback now face the reality of forward guidance.'}
            </span>
          </div>
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, color: accent, flexShrink: 0 }}>
            NEXT: CHAPTER 05 →
          </span>
        </div>
        <BeatProgressTrack progress={sweep} color={accent} height={3} />
      </div>
    </AbsoluteFill>
  )
}
