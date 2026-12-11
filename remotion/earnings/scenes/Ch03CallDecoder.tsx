/**
 * Kapitel 3 (03:45 – 06:00): Earnings Call Decoder
 * Zeigt die 3 wichtigsten Erkenntnisse aus Management-Remarks und Analysten-Q&A
 * via `CallDecoderCard` mit Fokus-Wechsel & 30%-Dimming.
 */
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import type { EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
import { CallDecoderCard } from '../components/CallDecoderCard'
import { LONG_MONO, LONG_SERIF, LONG_TEXT } from '../earnings-look'
import { activeEarningsBeatAt, type TimedEarningsBeat } from '../earnings-timeline'

export function Ch03CallDecoder({
  plan,
  beats,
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

  const insights = ex.callInsights.slice(0, 3)
  const anyFocused = insights.some((c) => focus === c.id.toLowerCase())

  return (
    <AbsoluteFill style={{ padding: '86px 96px 64px', justifyContent: 'space-between' }}>
      <div>
        <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
          EARNINGS CALL DECODER · MANAGEMENT & ANALYST Q&A
        </div>
        <div style={{ fontFamily: LONG_SERIF, fontSize: 56, color: LONG_TEXT, marginTop: 6 }}>
          What Management Said — And What Analysts Pressed On
        </div>
      </div>

      <div style={{ display: 'flex', gap: 26, alignItems: 'stretch', flex: 1, marginTop: 28, marginBottom: 12 }}>
        {insights.map((item, idx) => {
          const isFocused = focus === item.id.toLowerCase()
          const isDimmed = Boolean(beat?.dimOthers && anyFocused && !isFocused)
          return (
            <CallDecoderCard
              key={item.id}
              insight={item}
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
