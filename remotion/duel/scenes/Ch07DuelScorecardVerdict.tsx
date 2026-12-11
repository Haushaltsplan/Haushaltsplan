/**
 * Kapitel 7: Dual Scorecard & Final Verdict (13:00 – 14:45)
 * - Teil A: Dual-Scorecard-Table (5 Kategorien à 20 Punkte = 100 Punkte)
 * - Teil B: Zweispaltige INVESTOR FIT & THESIS GUARDRAILS-Abschlusskarte
 */
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
import {
  DUEL_BORDER,
  DUEL_CARD,
  DUEL_CARD_ELEVATED,
  DUEL_COLOR_A,
  DUEL_COLOR_B,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from '../duel-look'
import { activeDuelBeatAt, type TimedDuelBeat } from '../duel-timeline'

export function Ch07DuelScorecardVerdict({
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
  const cmp = plan.comparison
  const a = cmp.companyA
  const b = cmp.companyB
  const { beat } = activeDuelBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const showGuardrails =
    beat?.visualType === 'investor_fit_guardrails' ||
    focus.includes('choose') ||
    focus.includes('guardrail') ||
    (!beat && frame >= durationInFrames * 0.48)

  const anim = spring({ frame, fps, config: { damping: 18, mass: 0.85 } })

  if (!showGuardrails) {
    return (
      <AbsoluteFill style={{ padding: '72px 96px 50px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 22 }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
              100-POINT FUNDAMENTAL SCORECARD · DETERMINISTIC TALLY
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 52, color: LONG_TEXT, marginTop: 4 }}>
              Head-to-Head Scorecard Table
            </div>
          </div>

          <div style={{ display: 'flex', gap: 18 }}>
            <div style={{ background: DUEL_CARD, border: `1.5px solid ${mitAlpha(DUEL_COLOR_A, 0.7)}`, borderRadius: 18, padding: '12px 24px', textAlign: 'center' }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: DUEL_COLOR_A }}>{a.ticker}</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 42, color: LONG_TEXT }}>
                {a.scorecard100.total}<span style={{ fontSize: 20, color: LONG_MUTED }}>/100</span>
              </div>
            </div>
            <div style={{ background: DUEL_CARD, border: `1.5px solid ${mitAlpha(DUEL_COLOR_B, 0.7)}`, borderRadius: 18, padding: '12px 24px', textAlign: 'center' }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: DUEL_COLOR_B }}>{b.ticker}</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 42, color: LONG_TEXT }}>
                {b.scorecard100.total}<span style={{ fontSize: 20, color: LONG_MUTED }}>/100</span>
              </div>
            </div>
          </div>
        </div>

        <div
          style={{
            background: DUEL_CARD,
            border: `1px solid ${DUEL_BORDER}`,
            borderRadius: 22,
            padding: '24px 32px',
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-around',
          }}
        >
          {a.scorecard100.categories.map((catA, idx) => {
            const catB = b.scorecard100.categories[idx]!
            const edgeA = catA.score > catB.score
            const edgeB = catB.score > catA.score
            return (
              <div
                key={catA.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '320px 1fr 180px',
                  alignItems: 'center',
                  gap: 24,
                  paddingBottom: idx < 4 ? 14 : 0,
                  borderBottom: idx < 4 ? `1px solid ${DUEL_BORDER}` : 'none',
                }}
              >
                <div>
                  <div style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 21, color: LONG_TEXT }}>{catA.label}</div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED, marginTop: 3 }}>
                    {a.ticker}: {catA.metricSummary} · {b.ticker}: {catB.metricSummary}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ height: 14, borderRadius: 6, background: 'rgba(243,241,236,0.06)' }}>
                    <div style={{ height: '100%', width: `${(catA.score / 20) * 100 * anim}%`, background: DUEL_COLOR_A, borderRadius: 6 }} />
                  </div>
                  <div style={{ height: 14, borderRadius: 6, background: 'rgba(243,241,236,0.06)' }}>
                    <div style={{ height: '100%', width: `${(catB.score / 20) * 100 * anim}%`, background: DUEL_COLOR_B, borderRadius: 6 }} />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 14 }}>
                  <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 22, color: edgeA ? DUEL_COLOR_A : LONG_TEXT }}>
                    {catA.score}
                  </span>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED }}>vs</span>
                  <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 22, color: edgeB ? DUEL_COLOR_B : LONG_TEXT }}>
                    {catB.score}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      </AbsoluteFill>
    )
  }

  // TEIL B: Zweispaltige INVESTOR FIT & THESIS GUARDRAILS-Abschlusskarte
  return (
    <AbsoluteFill style={{ padding: '72px 96px 50px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 24 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
            INVESTOR FIT &amp; THESIS GUARDRAILS · FINAL VERDICT
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 52, color: LONG_TEXT, marginTop: 4 }}>
            Choose {a.ticker} vs. Choose {b.ticker}
          </div>
        </div>

        <div
          style={{
            background: DUEL_CARD,
            border: `1px solid ${DUEL_BORDER}`,
            borderRadius: 14,
            padding: '10px 18px',
            fontFamily: LONG_MONO,
            fontSize: 16,
          }}
        >
          <span style={{ color: DUEL_COLOR_A, fontWeight: 800 }}>{a.ticker} {a.scorecard100.total}/100</span>
          <span style={{ color: LONG_MUTED }}> · </span>
          <span style={{ color: DUEL_COLOR_B, fontWeight: 800 }}>{b.ticker} {b.scorecard100.total}/100</span>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28, flex: 1 }}>
        {[
          { co: a, color: DUEL_COLOR_A, dimmed: focus.includes('choose_b') },
          { co: b, color: DUEL_COLOR_B, dimmed: focus.includes('choose_a') },
        ].map(({ co, color, dimmed }) => (
          <div
            key={co.ticker}
            style={{
              background: DUEL_CARD,
              border: `1.5px solid ${dimmed ? DUEL_BORDER : mitAlpha(color, 0.65)}`,
              borderRadius: 22,
              padding: '28px 30px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              opacity: dimmed ? 0.35 : 1,
            }}
          >
            <div>
              <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 14, letterSpacing: 1.8, color }}>
                CHOOSE {co.ticker} IF…
              </div>
              <div style={{ fontFamily: LONG_SERIF, fontSize: 32, color: LONG_TEXT, marginTop: 10, lineHeight: 1.24 }}>
                {co.guardrail.chooseIf}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div
                style={{
                  background: DUEL_CARD_ELEVATED,
                  border: `1px solid ${mitAlpha(LONG_GRUEN, 0.45)}`,
                  borderRadius: 14,
                  padding: '16px 20px',
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 12, letterSpacing: 1.5, color: LONG_GRUEN }}>
                  ✓ THESIS GUARDRAIL (HOLDS IF)
                </div>
                <div style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 19, color: LONG_TEXT, marginTop: 6 }}>
                  {co.guardrail.thesisHoldsIf}
                </div>
              </div>

              <div
                style={{
                  background: DUEL_CARD_ELEVATED,
                  border: `1px solid ${mitAlpha(LONG_ROT, 0.45)}`,
                  borderRadius: 14,
                  padding: '16px 20px',
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 12, letterSpacing: 1.5, color: LONG_ROT }}>
                  ▲ EXIT TRIGGER (REVIEW IF)
                </div>
                <div style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 19, color: LONG_TEXT, marginTop: 6 }}>
                  {co.guardrail.exitTriggerIf}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  )
}
