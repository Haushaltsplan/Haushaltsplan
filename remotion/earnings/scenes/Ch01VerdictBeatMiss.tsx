/**
 * Kapitel 1 (00:00 – 01:30): The Verdict: Beat or Miss?
 * Kursreaktion-Hero + direkter Vergleich der Ist-Zahlen gegen Konsens-Schätzungen
 * via `EstimateVsActualCard` (Revenue, EPS, Free Cash Flow) + Markt-Reaktions-Leiste.
 */
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
import { EstimateVsActualCard } from '../components/EstimateVsActualCard'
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

export function Ch01VerdictBeatMiss({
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
  const accent = plan.accentColor || '#E9B44C'
  const { beat } = activeEarningsBeatAt(beats, frame)
  const focus = (beat?.focusTarget ?? '').toLowerCase()

  const headerEnter = spring({ frame, fps, config: { damping: 18, mass: 0.7 } })

  const reaction = ex.stockReactionPct
  const reactionColor =
    reaction == null ? EARNINGS_SILVER : reaction > 0.2 ? LONG_GRUEN : reaction < -0.2 ? LONG_ROT : EARNINGS_SILVER
  const reactionText =
    reaction != null ? `${reaction > 0 ? '+' : ''}${reaction.toFixed(1)}%` : 'REACTION'

  const metrics = ex.headlineMetrics.slice(0, 3)
  const anyMetricFocused = metrics.some((m) => focus === m.id.toLowerCase())
  const eq = ex.forensicQuality?.earningsQuality
  const showQualityFlag = Boolean(eq && (eq.status === 'DISTORTED' || eq.status === 'MIXED'))
  const qualityFlagColor = eq?.status === 'DISTORTED' ? LONG_ROT : accent

  return (
    <AbsoluteFill style={{ padding: '86px 96px 64px', justifyContent: 'space-between' }}>
      {/* Kopfzeile mit Kursreaktion-Pill */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 32,
          opacity: headerEnter,
          transform: `translateY(${(1 - headerEnter) * 14}px)`,
        }}
      >
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
            {ex.quarterLabel.toUpperCase()} · THE VERDICT: BEAT OR MISS?
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 58, color: LONG_TEXT, marginTop: 6, lineHeight: 1.05 }}>
            {plan.verdictHeadline || `${ex.companyName} ${ex.quarterLabel} Results`}
          </div>
        </div>

        {/* Stock Reaction Pill */}
        <div
          style={{
            padding: '16px 26px',
            borderRadius: 18,
            background: mitAlpha(reactionColor, 0.14),
            border: `1px solid ${mitAlpha(reactionColor, 0.55)}`,
            textAlign: 'right',
            flexShrink: 0,
            boxShadow: focus === 'reaction_hero' ? `0 20px 50px ${mitAlpha(reactionColor, 0.22)}` : 'none',
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.8, color: LONG_MUTED }}>
            {ex.stockReactionSession.toUpperCase()} MOVE
          </div>
          <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 44, color: reactionColor, marginTop: 2 }}>
            {reactionText}
          </div>
        </div>
      </div>

      {/* Hauptbereich: 2–3 EstimateVsActualCards */}
      <div style={{ display: 'flex', gap: 26, alignItems: 'stretch', margin: '14px 0' }}>
        {metrics.map((m, idx) => {
          const isFocused = focus === m.id.toLowerCase()
          const isDimmed = Boolean(beat?.dimOthers && anyMetricFocused && !isFocused)
          return (
            <EstimateVsActualCard
              key={m.id}
              metric={m}
              index={idx}
              isFocused={isFocused}
              isDimmed={isDimmed}
              accentColor={accent}
            />
          )
        })}
      </div>

      {/* Optionales EARNINGS QUALITY FLAG-Badge bei Einmaleffekten, Steuerquoten-Sprüngen oder FX-Effekten */}
      {showQualityFlag && eq ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 18,
            padding: '12px 22px',
            borderRadius: 14,
            background: mitAlpha(qualityFlagColor, 0.1),
            border: `1px solid ${mitAlpha(qualityFlagColor, 0.45)}`,
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 999,
                background: mitAlpha(qualityFlagColor, 0.18),
                border: `1px solid ${mitAlpha(qualityFlagColor, 0.55)}`,
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 12,
                letterSpacing: 1.3,
                color: qualityFlagColor,
                flexShrink: 0,
              }}
            >
              EARNINGS QUALITY FLAG{eq.flagLabel ? ` · ${eq.flagLabel.toUpperCase()}` : ''}
            </span>
            <span style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 17, color: LONG_TEXT }}>
              {eq.summary}
            </span>
          </div>
          {eq.constantCurrencyNote ? (
            <span style={{ fontFamily: LONG_MONO, fontSize: 12, color: qualityFlagColor, flexShrink: 0 }}>
              {eq.constantCurrencyNote}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Bottom Verdict Bar: Warum reagiert der Markt so? */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 24,
          padding: '18px 26px',
          borderRadius: 16,
          background: EARNINGS_CARD,
          border: `1px solid ${focus === 'verdict_summary' ? mitAlpha(accent, 0.6) : EARNINGS_BORDER}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <span
            style={{
              padding: '5px 12px',
              borderRadius: 8,
              background: mitAlpha(accent, 0.16),
              border: `1px solid ${mitAlpha(accent, 0.45)}`,
              fontFamily: LONG_MONO,
              fontWeight: 700,
              fontSize: 12,
              letterSpacing: 1.4,
              color: accent,
              flexShrink: 0,
            }}
          >
            MARKET TAKEAWAY
          </span>
          <span style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 21, color: LONG_TEXT }}>
            {ex.stockReactionSummary}
          </span>
        </div>

        {beat?.highlightBadge && (
          <span
            style={{
              padding: '6px 14px',
              borderRadius: 999,
              background: mitAlpha(LONG_GRUEN, 0.14),
              border: `1px solid ${mitAlpha(LONG_GRUEN, 0.4)}`,
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 13,
              color: LONG_GRUEN,
              whiteSpace: 'nowrap',
            }}
          >
            {beat.highlightBadge}
          </span>
        )}
      </div>
    </AbsoluteFill>
  )
}
