/**
 * Kapitel 4 (04:25 – 05:55): Earnings Call Decoder
 * Zeigt die 3 wichtigsten Erkenntnisse aus Management-Remarks & Analysten-Q&A
 * (bzw. strategische Filing-Highlights, falls kein Transkript vorliegt)
 * mit progressivem Reveal, 30%-Dimming & aktivem Takeaway-Footer.
 */
import { useMemo } from 'react'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { computeEarningsCh04Sync } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
import { CallDecoderCard } from '../components/CallDecoderCard'
import { EARNINGS_BORDER, EARNINGS_CARD, LONG_MONO, LONG_SANS, LONG_SERIF, LONG_TEXT, mitAlpha } from '../earnings-look'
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
  const ex = plan.extraction
  const accent = plan.accentColor || '#E9B44C'
  const { beat } = activeEarningsBeatAt(beats, frame)
  const focus = (beat?.focusTarget ?? '').toLowerCase()

  const sync = useMemo(
    () => computeEarningsCh04Sync({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )

  const insights = ex.callInsights.slice(0, 3)
  const activeId = sync.activeInsightIdAt(frame, focus)
  const anyFocused = Boolean(activeId)
  const noTranscript = ex.hasTranscript === false
  const activeInsight = insights.find((c) => c.id === activeId)
  const pqc = ex.priorQuarterContext
  const showPriorFooter = Boolean(pqc && (focus === 'qa_summary' || !activeInsight))
  const firstPromise = pqc?.promiseVsDelivery?.[0]
  const priorFooterText = pqc?.toneShiftNote
    ? pqc.toneShiftNote
    : firstPromise
      ? `${firstPromise.priorQuarterLabel}: ${firstPromise.deliveryStatus} — ${firstPromise.outcomeDetail}`
      : null

  return (
    <AbsoluteFill style={{ padding: '80px 96px 56px', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
            {noTranscript
              ? 'STRATEGIC RELEASE DECODER · KEY MANAGEMENT SIGNALS'
              : 'EARNINGS CALL DECODER · MANAGEMENT & ANALYST Q&A'}
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 54, color: LONG_TEXT, marginTop: 6 }}>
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

      <div style={{ display: 'flex', gap: 26, alignItems: 'stretch', flex: 1, marginTop: 24, marginBottom: 14 }}>
        {insights.map((item, idx) => {
          const isFocused = activeId === item.id
          const isDimmed = Boolean(anyFocused && !isFocused)
          return (
            <CallDecoderCard
              key={item.id}
              insight={item}
              index={idx}
              revealFrame={sync.revealFrames[item.id] ?? 0}
              isFocused={isFocused}
              isDimmed={isDimmed}
              accentColor={accent}
            />
          )
        })}
      </div>

      <div
        style={{
          padding: '14px 22px',
          borderRadius: 14,
          background: EARNINGS_CARD,
          border: `1px solid ${focus === 'qa_summary' ? mitAlpha(accent, 0.68) : EARNINGS_BORDER}`,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
        }}
      >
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
          {showPriorFooter && priorFooterText ? 'TONE SHIFT / CREDIBILITY' : 'INVESTOR SIGNAL'}
        </span>
        <span style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_TEXT }}>
          {showPriorFooter && priorFooterText
            ? priorFooterText
            : activeInsight
              ? `${activeInsight.topic}: ${activeInsight.takeaway}`
              : 'Management commentary and analyst pushback together frame the forward outlook.'}
        </span>
      </div>
    </AbsoluteFill>
  )
}
