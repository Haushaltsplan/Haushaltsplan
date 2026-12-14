/**
 * Kapitel 1 (00:00 – 01:15): The Verdict: Beat, Miss & Market Reaction
 * - Header mit Brand Logo + After-Hours-Kursreaktion-Hero inkl. animierter SVG-Kursimpuls-Sparkline.
 * - 2–3 EstimateVsActualCards mit progressivem Reveal, Consensus-vs-Actual-Balken & 30%-Dimming.
 * - Satz-synchronisiertes Forensic Earnings Quality Flag (FX / Tax / GAAP-vs-Non-GAAP).
 * - Market Takeaway Footer.
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { computeEarningsCh01Sync } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
import { DuelBrandLogo } from '../../duel/components/DuelBrandLogo'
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

function AfterHoursSparkline({ pct, color, progress }: { pct: number | null; color: string; progress: number }) {
  const dir = pct == null ? 0 : pct > 0.2 ? 1 : pct < -0.2 ? -1 : 0
  const points =
    dir > 0
      ? [
          [4, 28],
          [26, 27],
          [44, 27],
          [56, 22],
          [68, 12],
          [84, 9],
          [104, 6],
        ]
      : dir < 0
        ? [
            [4, 8],
            [26, 9],
            [44, 10],
            [56, 17],
            [68, 24],
            [84, 27],
            [104, 30],
          ]
        : [
            [4, 18],
            [28, 18],
            [48, 16],
            [64, 20],
            [84, 17],
            [104, 18],
          ]
  const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' ')
  const dashLen = 140
  const offset = dashLen * (1 - Math.max(0, Math.min(1, progress)))
  const endPt = points[points.length - 1]!

  return (
    <svg width={110} height={34} viewBox="0 0 110 34" style={{ display: 'block' }}>
      <line x1={4} y1={18} x2={106} y2={18} stroke="rgba(243,241,236,0.14)" strokeDasharray="3 3" strokeWidth={1} />
      <path
        d={pathD}
        fill="none"
        stroke={color}
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={dashLen}
        strokeDashoffset={offset}
      />
      {progress > 0.82 && <circle cx={endPt[0]} cy={endPt[1]} r={3.6} fill={color} />}
    </svg>
  )
}

export function Ch01VerdictBeatMiss({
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
    () => computeEarningsCh01Sync({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )

  const headerEnter = spring({ frame, fps, config: { damping: 18, mass: 0.7 } })
  const sparkProgress = interpolate(frame, [2, 26], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })

  const reaction = ex.stockReactionPct
  const reactionColor =
    reaction == null ? EARNINGS_SILVER : reaction > 0.2 ? LONG_GRUEN : reaction < -0.2 ? LONG_ROT : EARNINGS_SILVER
  const reactionText = reaction != null ? `${reaction > 0 ? '+' : ''}${reaction.toFixed(1)}%` : 'REACTION'

  const metrics = ex.headlineMetrics.slice(0, 3)
  const activeMetricId = sync.activeMetricIdAt(frame, focus)
  const anyMetricFocused = Boolean(activeMetricId)
  const eq = ex.forensicQuality?.earningsQuality
  const showQualityFlag = Boolean(eq && (eq.status === 'DISTORTED' || eq.status === 'MIXED'))
  const qualityFlagColor = eq?.status === 'DISTORTED' ? LONG_ROT : accent
  const qualityVisible =
    showQualityFlag && (frame >= sync.qualityFlagFrame || focus.includes('quality') || focus === 'verdict_summary')
  const qualityEnter = qualityVisible
    ? spring({ frame: Math.max(0, frame - sync.qualityFlagFrame), fps, config: { damping: 18, mass: 0.75 } })
    : 0

  return (
    <AbsoluteFill style={{ padding: '80px 96px 56px', justifyContent: 'space-between' }}>
      {/* Kopfzeile mit Brand-Logo & After-Hours-Kursimpuls */}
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <DuelBrandLogo ticker={ex.ticker} companyName={ex.companyName} color={accent} size={30} idSuffix="ch01" />
            <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2.2, color: accent }}>
              {ex.quarterLabel.toUpperCase()} · THE VERDICT: BEAT OR MISS?
            </div>
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 56, color: LONG_TEXT, marginTop: 8, lineHeight: 1.06 }}>
            {plan.verdictHeadline || `${ex.companyName} ${ex.quarterLabel} Results`}
          </div>
        </div>

        <div
          style={{
            padding: '14px 22px',
            borderRadius: 18,
            background: mitAlpha(reactionColor, 0.14),
            border: `1px solid ${mitAlpha(reactionColor, focus === 'reaction_hero' ? 0.85 : 0.5)}`,
            display: 'flex',
            alignItems: 'center',
            gap: 18,
            flexShrink: 0,
            boxShadow: focus === 'reaction_hero' ? `0 20px 50px ${mitAlpha(reactionColor, 0.22)}` : 'none',
          }}
        >
          <AfterHoursSparkline pct={reaction} color={reactionColor} progress={sparkProgress} />
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: LONG_MUTED }}>
              {ex.stockReactionSession.toUpperCase()} MOVE
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 42, color: reactionColor, marginTop: 2 }}>
              {reactionText}
            </div>
          </div>
        </div>
      </div>

      {/* Hauptbereich: 2–3 EstimateVsActualCards */}
      <div style={{ display: 'flex', gap: 26, alignItems: 'stretch', margin: '12px 0' }}>
        {metrics.map((m, idx) => {
          const isFocused = activeMetricId === m.id
          const isDimmed = Boolean(anyMetricFocused && !isFocused)
          return (
            <EstimateVsActualCard
              key={m.id}
              metric={m}
              index={idx}
              revealFrame={sync.metricRevealFrames[m.id] ?? 0}
              isFocused={isFocused}
              isDimmed={isDimmed}
              accentColor={accent}
            />
          )
        })}
      </div>

      {/* Forensisches Quality Flag (FX / Tax / GAAP vs Non-GAAP) */}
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
            border: `1px solid ${mitAlpha(qualityFlagColor, focus.includes('quality') ? 0.82 : 0.45)}`,
            marginBottom: 8,
            opacity: qualityVisible ? qualityEnter : 0.25,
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
              QUALITY CHECK{eq.flagLabel ? ` · ${eq.flagLabel.toUpperCase()}` : ''}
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

      {/* Market Takeaway Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 24,
          padding: '16px 24px',
          borderRadius: 16,
          background: EARNINGS_CARD,
          border: `1px solid ${focus === 'verdict_summary' ? mitAlpha(accent, 0.72) : EARNINGS_BORDER}`,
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
          <span style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 20, color: LONG_TEXT }}>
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
