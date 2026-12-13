/**
 * Kapitel 7: Dual Scorecard & Final Verdict
 * - Teil A: Zero-Spoiler 100-Point Scorecard (Zeile-für-Zeile & Firma-für-Firma, Totals & ★ WINNER erst bei totalRevealStart)
 * - Teil B: Investor Fit & Thesis Guardrails (streng pro Firma & Punkt: Choose -> Holds If -> Exit Trigger, Neutralität bei Disclosure)
 */
import { useMemo } from 'react'
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { computeCh07SyncPlan } from '../../../lib/youtube/duel/duel-scene-sync'
import type { DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
import { DuelBrandLogo } from '../components/DuelBrandLogo'
import {
  DUEL_BORDER,
  DUEL_CARD,
  DUEL_CARD_ELEVATED,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  duelColorsOf,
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
  const { colorA, colorB } = duelColorsOf(plan)
  const cmp = plan.comparison
  const a = cmp.companyA
  const b = cmp.companyB
  const { beat } = activeDuelBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const sync = useMemo(
    () => computeCh07SyncPlan({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const showGuardrails = sync.showGuardrailsAt(frame)
  const activeCo = sync.activeCompanyAt(frame, focus)

  const totalRevealed = frame >= sync.totalRevealStart
  const totalAnim = totalRevealed
    ? spring({ frame: frame - sync.totalRevealStart, fps, config: { damping: 16, mass: 0.85 } })
    : 0

  const totalA = a.scorecard100.total
  const totalB = b.scorecard100.total
  const winnerKey: 'a' | 'b' | 'tie' =
    totalA > totalB ? 'a' : totalB > totalA ? 'b' : 'tie'

  // Letzte aktuell aktive Kategorie vor totalRevealStart bestimmen
  const activeCatIdx = sync.categoryReveals.reduce((acc, r, i) => {
    return frame >= Math.min(r.revealA, r.revealB) ? i : acc
  }, -1)

  if (!showGuardrails) {
    return (
      <AbsoluteFill style={{ padding: '70px 96px 46px', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 20 }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
              100-POINT FUNDAMENTAL SCORECARD · DETERMINISTIC TALLY
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 50, color: LONG_TEXT, marginTop: 4 }}>
              Head-to-Head Scorecard Table
            </div>
          </div>

          {/* Total-Boxen: ? / 100 bis sync.totalRevealStart, danach Winner-Highlight + Glow */}
          <div style={{ display: 'flex', gap: 16 }}>
            {[
              { key: 'a' as const, co: a, total: totalA, color: colorA, idSuffix: 'ch07-tot-a' },
              { key: 'b' as const, co: b, total: totalB, color: colorB, idSuffix: 'ch07-tot-b' },
            ].map(({ key, co, total, color, idSuffix }) => {
              const isWinner = totalRevealed && winnerKey === key
              const displayTotal = totalRevealed ? Math.round(total * totalAnim) : null
              return (
                <div
                  key={co.ticker}
                  style={{
                    background: DUEL_CARD,
                    border: `1.5px solid ${
                      isWinner
                        ? color
                        : totalRevealed
                          ? mitAlpha(color, 0.55)
                          : DUEL_BORDER
                    }`,
                    boxShadow: isWinner ? `0 0 28px ${mitAlpha(color, 0.25)}` : 'none',
                    borderRadius: 18,
                    padding: '10px 22px',
                    minWidth: 180,
                    textAlign: 'center',
                    transform: `scale(${isWinner ? 1 + 0.04 * totalAnim : 1})`,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} color={color} size={16} idSuffix={idSuffix} />
                    <span style={{ fontFamily: LONG_MONO, fontSize: 13, fontWeight: 800, color: totalRevealed ? color : LONG_MUTED }}>
                      {co.ticker}
                    </span>
                    {isWinner && (
                      <span
                        style={{
                          fontFamily: LONG_MONO,
                          fontSize: 10,
                          fontWeight: 800,
                          color: LONG_GRUEN,
                          background: mitAlpha(LONG_GRUEN, 0.16),
                          border: `1px solid ${mitAlpha(LONG_GRUEN, 0.5)}`,
                          borderRadius: 999,
                          padding: '1px 7px',
                        }}
                      >
                        ★ WINNER
                      </span>
                    )}
                    {totalRevealed && winnerKey === 'tie' && (
                      <span
                        style={{
                          fontFamily: LONG_MONO,
                          fontSize: 10,
                          fontWeight: 800,
                          color: LONG_TEXT,
                          background: 'rgba(243,241,236,0.12)',
                          borderRadius: 999,
                          padding: '1px 7px',
                        }}
                      >
                        TIE
                      </span>
                    )}
                  </div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 40, color: totalRevealed ? LONG_TEXT : LONG_MUTED, marginTop: 2 }}>
                    {displayTotal != null ? displayTotal : '?'}
                    <span style={{ fontSize: 19, color: LONG_MUTED }}>/100</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div
          style={{
            background: DUEL_CARD,
            border: `1px solid ${DUEL_BORDER}`,
            borderRadius: 22,
            padding: '22px 32px',
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-around',
          }}
        >
          {a.scorecard100.categories.map((catA, idx) => {
            const catB = b.scorecard100.categories[idx]!
            const rev = sync.categoryReveals.find((r) => r.id === catA.id) ?? sync.categoryReveals[idx]
            const revealAtA = rev?.revealA ?? 0
            const revealAtB = rev?.revealB ?? 0
            const rowFirstAt = Math.min(revealAtA, revealAtB)

            const rowOpened = frame >= rowFirstAt
            const revA = frame >= revealAtA
            const revB = frame >= revealAtB
            const bothRev = revA && revB

            const animA = revA
              ? spring({ frame: frame - revealAtA, fps, config: { damping: 18, mass: 0.85 } })
              : 0
            const animB = revB
              ? spring({ frame: frame - revealAtB, fps, config: { damping: 18, mass: 0.85 } })
              : 0

            const isActiveRow = !totalRevealed && idx === activeCatIdx
            const rowOpacity = totalRevealed
              ? 1
              : !rowOpened
                ? 0.24
                : isActiveRow
                  ? 1
                  : 0.86

            const edgeA = bothRev && catA.score > catB.score
            const edgeB = bothRev && catB.score > catA.score

            const metricParts = [
              revA ? `${a.ticker}: ${catA.metricSummary}` : null,
              revB ? `${b.ticker}: ${catB.metricSummary}` : null,
            ].filter(Boolean)

            return (
              <div
                key={catA.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '340px 1fr 190px',
                  alignItems: 'center',
                  gap: 24,
                  padding: '8px 14px',
                  borderRadius: 12,
                  background: isActiveRow ? 'rgba(243,241,236,0.035)' : 'transparent',
                  borderLeft: isActiveRow ? '3px solid rgba(243,241,236,0.45)' : '3px solid transparent',
                  borderBottom: idx < 4 ? `1px solid ${DUEL_BORDER}` : 'none',
                  opacity: rowOpacity,
                }}
              >
                <div>
                  <div style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 21, color: rowOpened ? LONG_TEXT : LONG_MUTED }}>
                    {catA.label}
                  </div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED, marginTop: 3 }}>
                    {metricParts.length > 0 ? metricParts.join(' · ') : 'Awaiting category verdict…'}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div
                    style={{
                      height: 14,
                      borderRadius: 6,
                      background: revA ? 'rgba(243,241,236,0.06)' : 'rgba(243,241,236,0.03)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${revA ? (catA.score / 20) * 100 * animA : 0}%`,
                        background: colorA,
                        borderRadius: 6,
                      }}
                    />
                  </div>
                  <div
                    style={{
                      height: 14,
                      borderRadius: 6,
                      background: revB ? 'rgba(243,241,236,0.06)' : 'rgba(243,241,236,0.03)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${revB ? (catB.score / 20) * 100 * animB : 0}%`,
                        background: colorB,
                        borderRadius: 6,
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12 }}>
                  <span
                    style={{
                      fontFamily: LONG_MONO,
                      fontWeight: 800,
                      fontSize: 22,
                      color: revA ? (edgeA ? colorA : LONG_TEXT) : LONG_MUTED,
                      opacity: revA ? 1 : 0.35,
                    }}
                  >
                    {revA ? catA.score : '?'}
                  </span>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>vs</span>
                  <span
                    style={{
                      fontFamily: LONG_MONO,
                      fontWeight: 800,
                      fontSize: 22,
                      color: revB ? (edgeB ? colorB : LONG_TEXT) : LONG_MUTED,
                      opacity: revB ? 1 : 0.35,
                    }}
                  >
                    {revB ? catB.score : '?'}
                  </span>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>/20</span>
                </div>
              </div>
            )
          })}
        </div>
      </AbsoluteFill>
    )
  }

  // TEIL B: Zweispaltige INVESTOR FIT & THESIS GUARDRAILS-Abschlusskarte (streng firmen- & bullet-synchron)
  const inDisclosure = sync.disclosureStart != null && frame >= sync.disclosureStart

  return (
    <AbsoluteFill style={{ padding: '70px 96px 46px', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 22 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
            INVESTOR FIT &amp; THESIS GUARDRAILS · FINAL VERDICT
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 50, color: LONG_TEXT, marginTop: 4 }}>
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
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <span style={{ color: colorA, fontWeight: 800 }}>{a.ticker} {totalA}/100</span>
          <span style={{ color: LONG_MUTED }}>·</span>
          <span style={{ color: colorB, fontWeight: 800 }}>{b.ticker} {totalB}/100</span>
          {winnerKey !== 'tie' && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: LONG_GRUEN,
                background: mitAlpha(LONG_GRUEN, 0.14),
                borderRadius: 999,
                padding: '2px 9px',
              }}
            >
              ★ {winnerKey === 'a' ? a.ticker : b.ticker}
            </span>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28, flex: 1 }}>
        {[
          {
            key: 'a' as const,
            co: a,
            color: colorA,
            fitAt: sync.fitStartA,
            holdsAt: sync.holdsIfStartA,
            exitAt: sync.exitTriggerStartA,
            idSuffix: 'ch07-fit-a',
          },
          {
            key: 'b' as const,
            co: b,
            color: colorB,
            fitAt: sync.fitStartB,
            holdsAt: sync.holdsIfStartB,
            exitAt: sync.exitTriggerStartB,
            idSuffix: 'ch07-fit-b',
          },
        ].map(({ key, co, color, fitAt, holdsAt, exitAt, idSuffix }) => {
          const fitRevealed = frame >= fitAt || inDisclosure
          const holdsRevealed = frame >= holdsAt || inDisclosure
          const exitRevealed = frame >= exitAt || inDisclosure

          const fitAnim = fitRevealed
            ? spring({ frame: Math.max(0, frame - fitAt), fps, config: { damping: 18, mass: 0.85 } })
            : 0
          const holdsAnim = holdsRevealed
            ? spring({ frame: Math.max(0, frame - holdsAt), fps, config: { damping: 18, mass: 0.85 } })
            : 0
          const exitAnim = exitRevealed
            ? spring({ frame: Math.max(0, frame - exitAt), fps, config: { damping: 18, mass: 0.85 } })
            : 0

          const rivalActive = activeCo !== 'both' && activeCo !== key
          const focused = inDisclosure ? true : fitRevealed && !rivalActive
          const cardOpacity = inDisclosure
            ? 1
            : !fitRevealed
              ? 0.22
              : rivalActive
                ? 0.44
                : 1

          return (
            <div
              key={co.ticker}
              style={{
                background: DUEL_CARD,
                border: `1.5px solid ${
                  focused ? color : fitRevealed ? mitAlpha(color, 0.45) : DUEL_BORDER
                }`,
                boxShadow: focused && !inDisclosure ? `0 0 28px ${mitAlpha(color, 0.15)}` : 'none',
                borderRadius: 22,
                padding: '26px 30px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                opacity: cardOpacity,
              }}
            >
              {/* Bullet 1: Choose IF */}
              <div
                style={{
                  opacity: fitRevealed ? fitAnim : 0.3,
                  transform: `translateY(${((1 - (fitRevealed ? fitAnim : 1)) * 12).toFixed(1)}px)`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} color={color} size={22} idSuffix={idSuffix} />
                  <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 14, letterSpacing: 1.8, color: fitRevealed ? color : LONG_MUTED }}>
                    CHOOSE {co.ticker} IF…
                  </span>
                </div>
                <div style={{ fontFamily: LONG_SERIF, fontSize: 31, color: LONG_TEXT, marginTop: 12, lineHeight: 1.24 }}>
                  {fitRevealed ? co.guardrail.chooseIf : 'Awaiting investor fit summary…'}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* Bullet 2: Thesis Guardrail (Holds If) */}
                <div
                  style={{
                    background: DUEL_CARD_ELEVATED,
                    border: `1px solid ${mitAlpha(LONG_GRUEN, holdsRevealed ? 0.5 : 0.15)}`,
                    borderRadius: 14,
                    padding: '16px 20px',
                    opacity: holdsRevealed ? holdsAnim : 0,
                    transform: `translateY(${((1 - holdsAnim) * 14).toFixed(1)}px)`,
                  }}
                >
                  <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 12, letterSpacing: 1.5, color: LONG_GRUEN }}>
                    ✓ THESIS GUARDRAIL (HOLDS IF)
                  </div>
                  <div style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 19, color: LONG_TEXT, marginTop: 6 }}>
                    {co.guardrail.thesisHoldsIf}
                  </div>
                </div>

                {/* Bullet 3: Exit Trigger (Review If) */}
                <div
                  style={{
                    background: DUEL_CARD_ELEVATED,
                    border: `1px solid ${mitAlpha(LONG_ROT, exitRevealed ? 0.5 : 0.15)}`,
                    borderRadius: 14,
                    padding: '16px 20px',
                    opacity: exitRevealed ? exitAnim : 0,
                    transform: `translateY(${((1 - exitAnim) * 14).toFixed(1)}px)`,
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
          )
        })}
      </div>
    </AbsoluteFill>
  )
}
