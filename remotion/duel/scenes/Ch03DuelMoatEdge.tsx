/**
 * Kapitel 3: Moat & Competitive Edge (04:15 – 06:30)
 * - Zweispaltige Moat-Comparison-Cards (Cyan links / Amber rechts)
 * - 4 Säulen im Direktvergleich + Overlap-Abgrenzungs-Streifen + verifizierte Beleg-Zitate
 */
import { useMemo } from 'react'
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { computeCh03SyncPlan } from '../../../lib/youtube/duel/duel-scene-sync'
import type { DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
import {
  DUEL_BORDER,
  DUEL_CARD,
  DUEL_CARD_ELEVATED,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  duelColorsOf,
  mitAlpha,
} from '../duel-look'
import { activeDuelBeatAt, type TimedDuelBeat } from '../duel-timeline'

export function Ch03DuelMoatEdge({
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
  const cmp = plan.comparison
  const a = cmp.companyA
  const b = cmp.companyB
  const { beat } = activeDuelBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const sync = useMemo(
    () => computeCh03SyncPlan({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const activePillar = sync.activePillarAt(frame, focus)
  const activeCompany = sync.activeCompanyAt(frame, focus)

  const cols = [
    { co: a, color: colorA, dimmed: activeCompany === 'b' },
    { co: b, color: colorB, dimmed: activeCompany === 'a' },
  ]

  return (
    <AbsoluteFill style={{ padding: '74px 96px 50px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 22 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
            ECONOMIC MOAT &amp; COMPETITIVE EDGE · 4-PILLAR COMPARISON
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 52, color: LONG_TEXT, marginTop: 4 }}>
            Where Their Moats Collide &amp; Diverge
          </div>
        </div>

        <div
          style={{
            background: DUEL_CARD,
            border: `1px solid ${DUEL_BORDER}`,
            borderRadius: 14,
            padding: '10px 18px',
            maxWidth: 640,
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED, letterSpacing: 1.5 }}>COMPETITIVE OVERLAP</div>
          <div style={{ fontFamily: LONG_SANS, fontSize: 15, color: LONG_TEXT, marginTop: 3 }}>
            {cmp.competitiveOverlapNote}
          </div>
        </div>
      </div>

      {/* Zweispaltige Moat-Comparison-Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28, flex: 1 }}>
        {cols.map(({ co, color, dimmed: dimCard }) => (
          <div
            key={co.ticker}
            style={{
              background: DUEL_CARD,
              border: `1.5px solid ${dimCard ? DUEL_BORDER : mitAlpha(color, 0.55)}`,
              borderRadius: 22,
              padding: '24px 28px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              opacity: dimCard ? 0.52 : 1,
            }}
          >
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 32, color }}>{co.ticker}</span>
                  <span style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_MUTED }}>{co.companyName}</span>
                </div>
                <div
                  style={{
                    fontFamily: LONG_MONO,
                    fontWeight: 800,
                    fontSize: 15,
                    color,
                    background: mitAlpha(color, 0.14),
                    border: `1px solid ${mitAlpha(color, 0.5)}`,
                    padding: '6px 14px',
                    borderRadius: 999,
                  }}
                >
                  {co.moat.verdict.toUpperCase()} · {co.moat.averageScore.toFixed(1)}/10
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {co.moat.pillars.map((pil, idx) => {
                  const isFocused = activePillar === pil.id || focus.includes(pil.id)
                  const anyPillarFocus =
                    activePillar != null || co.moat.pillars.some((x) => focus.includes(x.id))
                  const dimmed = anyPillarFocus && !isFocused
                  const barAnim = spring({ frame: Math.max(0, frame - idx * 8), fps, config: { damping: 17, mass: 0.75 } })
                  return (
                    <div key={pil.id} style={{ opacity: dimmed ? 0.32 : 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 5 }}>
                        <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 18, color: LONG_TEXT }}>
                          {pil.label}
                        </span>
                        <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 18, color }}>
                          {pil.score}/10
                        </span>
                      </div>
                      <div style={{ height: 10, borderRadius: 6, background: 'rgba(243,241,236,0.08)', overflow: 'hidden' }}>
                        <div
                          style={{
                            height: '100%',
                            width: `${(pil.score / 10) * 100 * barAnim}%`,
                            background: color,
                            borderRadius: 6,
                          }}
                        />
                      </div>
                      <div style={{ fontFamily: LONG_SANS, fontSize: 14, color: LONG_MUTED, marginTop: 4 }}>
                        {pil.note}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Verifiziertes Beleg-Zitat */}
            <div
              style={{
                background: DUEL_CARD_ELEVATED,
                borderLeft: `3px solid ${color}`,
                borderRadius: 12,
                padding: '14px 18px',
                marginTop: 18,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontFamily: LONG_MONO, fontSize: 11, color, letterSpacing: 1.4 }}>
                  EVIDENCE · {co.moat.sourceLabel.toUpperCase()}
                </span>
                <span style={{ fontFamily: LONG_MONO, fontSize: 11, color: co.moat.groundingStatus === 'verified' ? LONG_GRUEN : LONG_MUTED }}>
                  {co.moat.groundingStatus === 'verified' ? '✓ VERBATIM' : 'KPI GROUNDED'}
                </span>
              </div>
              <div style={{ fontFamily: LONG_SANS, fontStyle: 'italic', fontSize: 15, color: LONG_TEXT, lineHeight: 1.35 }}>
                “{co.moat.evidenceQuote}”
              </div>
            </div>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  )
}
