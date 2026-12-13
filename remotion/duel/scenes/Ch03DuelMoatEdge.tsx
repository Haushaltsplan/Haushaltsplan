/**
 * Kapitel 3: Moat & Competitive Edge (04:15 – 06:30)
 * Spannungsbogen ohne Spoiler:
 *  - Startet mit `SCORE · ? / 10` & 4 eingeklappten Kriterien-Zeilen
 *  - Baut Runden 1 → 4 synchron zum Voiceover beidseitig Schritt für Schritt auf (max. 2 kurze Daten-Bullets)
 *  - Löst erst am Ende die Gesamt-Scores + Winner-Highlight auf
 *  - EVIDENCE-Box ohne technisches `VERBATIM` / `KPI GROUNDED`-Label
 */
import { useMemo } from 'react'
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import {
  buildCompactMoatPillarBullets,
  computeCh03SyncPlan,
} from '../../../lib/youtube/duel/duel-scene-sync'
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
  const excludeGrossMargin = Boolean(cmp.directives?.excludeGrossMargin)
  const { beat } = activeDuelBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const sync = useMemo(
    () => computeCh03SyncPlan({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const activePillar = sync.activePillarAt(frame, focus)
  const activeCompany = sync.activeCompanyAt(frame, focus)
  const roundLabel = sync.activeRoundLabelAt(frame)

  const finalRevealed = sync.isFinalRevealedAt(frame)
  const finalSpring = spring({
    frame: Math.max(0, frame - sync.finalRevealFrame),
    fps,
    config: { damping: 16, mass: 0.85 },
  })
  const evidenceSpring = spring({
    frame: Math.max(0, frame - sync.evidenceRevealFrame),
    fps,
    config: { damping: 17, mass: 0.85 },
  })
  const showEvidence = frame >= sync.evidenceRevealFrame

  const bulletsMapA = useMemo(
    () =>
      Object.fromEntries(
        a.moat.pillars.map((pil) => [
          pil.id,
          buildCompactMoatPillarBullets({
            company: a,
            pillar: pil,
            evidenceQuote: a.moat.evidenceQuote,
            excludeGrossMargin,
          }),
        ]),
      ),
    [a, excludeGrossMargin],
  )
  const bulletsMapB = useMemo(
    () =>
      Object.fromEntries(
        b.moat.pillars.map((pil) => [
          pil.id,
          buildCompactMoatPillarBullets({
            company: b,
            pillar: pil,
            evidenceQuote: b.moat.evidenceQuote,
            excludeGrossMargin,
          }),
        ]),
      ),
    [b, excludeGrossMargin],
  )

  const aWins = a.moat.averageScore > b.moat.averageScore + 0.04
  const bWins = b.moat.averageScore > a.moat.averageScore + 0.04

  const cols = [
    {
      co: a,
      rival: b,
      color: colorA,
      bulletsMap: bulletsMapA,
      isWinner: aWins,
      isLoser: bWins,
      dimmed: activeCompany === 'b',
      idSuffix: 'a',
    },
    {
      co: b,
      rival: a,
      color: colorB,
      bulletsMap: bulletsMapB,
      isWinner: bWins,
      isLoser: aWins,
      dimmed: activeCompany === 'a',
      idSuffix: 'b',
    },
  ]

  const activeRoundColor = finalRevealed
    ? aWins
      ? colorA
      : bWins
        ? colorB
        : LONG_GRUEN
    : LONG_TEXT

  return (
    <AbsoluteFill style={{ padding: '54px 96px 34px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header + Live-Round-Badge + kompakter Overlap-Chip */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 24 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2.4, color: LONG_MUTED }}>
            ECONOMIC MOAT &amp; COMPETITIVE EDGE · 4-PILLAR SHOWDOWN
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 50, color: LONG_TEXT, marginTop: 2, lineHeight: 1.06 }}>
            Where Their Moats Collide &amp; Diverge
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8, maxWidth: 660 }}>
          <div
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 13,
              letterSpacing: 1.6,
              color: activeRoundColor,
              background: finalRevealed ? mitAlpha(activeRoundColor, 0.14) : DUEL_CARD,
              border: `1px solid ${finalRevealed ? mitAlpha(activeRoundColor, 0.65) : DUEL_BORDER}`,
              padding: '6px 14px',
              borderRadius: 999,
            }}
          >
            {roundLabel}
          </div>
          <div
            style={{
              background: DUEL_CARD,
              border: `1px solid ${DUEL_BORDER}`,
              borderRadius: 12,
              padding: '8px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <span style={{ fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED, letterSpacing: 1.3, flexShrink: 0 }}>
              OVERLAP
            </span>
            <span
              style={{
                fontFamily: LONG_SANS,
                fontSize: 14,
                color: LONG_TEXT,
                lineHeight: 1.25,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {cmp.competitiveOverlapNote}
            </span>
          </div>
        </div>
      </div>

      {/* Zweispaltige Moat-Showdown-Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 26, flex: 1, minHeight: 0 }}>
        {cols.map(({ co, rival, color, bulletsMap, isWinner, isLoser, dimmed: dimCard, idSuffix }) => {
          const winnerActive = finalRevealed && isWinner
          const loserSoft = finalRevealed && isLoser
          const cardOpacity = dimCard ? 0.52 : loserSoft ? 1 - 0.16 * finalSpring : 1
          const displayAvg = (co.moat.averageScore * finalSpring).toFixed(1)

          return (
            <div
              key={co.ticker}
              style={{
                background: DUEL_CARD,
                border: `1.5px solid ${
                  winnerActive
                    ? color
                    : dimCard
                      ? DUEL_BORDER
                      : mitAlpha(color, 0.52)
                }`,
                boxShadow: winnerActive ? `0 0 32px ${mitAlpha(color, 0.28 * finalSpring)}` : 'none',
                borderRadius: 22,
                padding: '20px 24px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 14,
                opacity: cardOpacity,
                minHeight: 0,
              }}
            >
              {/* Firmen-Header + No-Spoiler Score-Badge */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <DuelBrandLogo
                    ticker={co.ticker}
                    companyName={co.companyName}
                    color={color}
                    size={38}
                    idSuffix={`ch03-${idSuffix}`}
                  />
                  <div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color }}>{co.ticker}</span>
                      <span style={{ fontFamily: LONG_SANS, fontSize: 17, color: LONG_MUTED }}>{co.companyName}</span>
                    </div>
                  </div>
                </div>

                {!finalRevealed ? (
                  <div
                    style={{
                      fontFamily: LONG_MONO,
                      fontWeight: 800,
                      fontSize: 14,
                      letterSpacing: 1.2,
                      color: LONG_MUTED,
                      background: 'rgba(243,241,236,0.05)',
                      border: `1px solid ${DUEL_BORDER}`,
                      padding: '7px 15px',
                      borderRadius: 999,
                    }}
                  >
                    SCORE · ? / 10
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {isWinner && (
                      <div
                        style={{
                          fontFamily: LONG_MONO,
                          fontWeight: 800,
                          fontSize: 12,
                          letterSpacing: 1.2,
                          color: LONG_GRUEN,
                          background: mitAlpha(LONG_GRUEN, 0.16),
                          border: `1px solid ${mitAlpha(LONG_GRUEN, 0.65)}`,
                          padding: '6px 12px',
                          borderRadius: 999,
                          opacity: finalSpring,
                        }}
                      >
                        ★ MOAT WINNER
                      </div>
                    )}
                    <div
                      style={{
                        fontFamily: LONG_MONO,
                        fontWeight: 800,
                        fontSize: 15,
                        color,
                        background: mitAlpha(color, isWinner ? 0.22 : 0.14),
                        border: `1.5px solid ${mitAlpha(color, isWinner ? 0.85 : 0.5)}`,
                        padding: '6px 15px',
                        borderRadius: 999,
                        transform: `scale(${0.92 + 0.08 * finalSpring})`,
                      }}
                    >
                      {co.moat.verdict.toUpperCase()} · {displayAvg} / 10
                    </div>
                  </div>
                )}
              </div>

              {/* 4 Kriterien Schritt-für-Schritt (starten eingeklappt mit ? / 10) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, flex: 1, justifyContent: 'space-between' }}>
                {co.moat.pillars.map((pil, idx) => {
                  const revealFrame = sync.pillarRevealFrames[pil.id]
                  const isRevealed = frame >= revealFrame
                  const rowSpring = spring({
                    frame: Math.max(0, frame - revealFrame),
                    fps,
                    config: { damping: 16, mass: 0.8 },
                  })

                  if (!isRevealed) {
                    return (
                      <div
                        key={pil.id}
                        style={{
                          background: 'rgba(243,241,236,0.025)',
                          border: `1px solid ${DUEL_BORDER}`,
                          borderRadius: 14,
                          padding: '10px 14px',
                          opacity: 0.36,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 16, color: LONG_MUTED }}>
                            0{idx + 1} · {pil.label}
                          </span>
                          <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 14, color: LONG_MUTED }}>
                            ? / 10
                          </span>
                        </div>
                        <div style={{ height: 7, borderRadius: 5, background: 'rgba(243,241,236,0.06)' }} />
                      </div>
                    )
                  }

                  const rivalPil = rival.moat.pillars.find((p) => p.id === pil.id) ?? rival.moat.pillars[idx]
                  const scoreDiff = rivalPil ? pil.score - rivalPil.score : 0
                  const isCurrentFocus =
                    !finalRevealed &&
                    (activePillar === pil.id || (activePillar == null && idx === 0 && frame < sync.pillarRevealFrames.barriers_to_replication))
                  const anyPillarActive = !finalRevealed && activePillar != null
                  const rowOpacity = anyPillarActive && !isCurrentFocus ? 0.68 : 1
                  const bullets = bulletsMap[pil.id] ?? []

                  return (
                    <div
                      key={pil.id}
                      style={{
                        background: isCurrentFocus ? mitAlpha(color, 0.08) : DUEL_CARD_ELEVATED,
                        border: `1px solid ${isCurrentFocus ? mitAlpha(color, 0.72) : DUEL_BORDER}`,
                        borderRadius: 14,
                        padding: '11px 15px',
                        opacity: rowOpacity * rowSpring,
                        transform: `translateY(${(1 - rowSpring) * 6}px)`,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 17, color: LONG_TEXT }}>
                          0{idx + 1} · {pil.label}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {scoreDiff > 0 && (
                            <span
                              style={{
                                fontFamily: LONG_MONO,
                                fontWeight: 800,
                                fontSize: 11,
                                color: LONG_GRUEN,
                                background: mitAlpha(LONG_GRUEN, 0.14),
                                border: `1px solid ${mitAlpha(LONG_GRUEN, 0.45)}`,
                                padding: '2px 7px',
                                borderRadius: 999,
                              }}
                            >
                              +{scoreDiff} EDGE
                            </span>
                          )}
                          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 18, color }}>
                            {pil.score}/10
                          </span>
                        </div>
                      </div>

                      <div style={{ height: 8, borderRadius: 5, background: 'rgba(243,241,236,0.08)', overflow: 'hidden' }}>
                        <div
                          style={{
                            height: '100%',
                            width: `${(pil.score / 10) * 100 * rowSpring}%`,
                            background: color,
                            borderRadius: 5,
                          }}
                        />
                      </div>

                      {bullets.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 18px', marginTop: 7 }}>
                          {bullets.map((b) => (
                            <span
                              key={b}
                              style={{
                                fontFamily: LONG_SANS,
                                fontWeight: 600,
                                fontSize: 14.5,
                                color: LONG_MUTED,
                                lineHeight: 1.25,
                              }}
                            >
                              <span style={{ color, marginRight: 6 }}>•</span>
                              {b}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Beleg-Zitat (OHNE VERBATIM / KPI GROUNDED-Label) */}
              <div
                style={{
                  background: DUEL_CARD_ELEVATED,
                  borderLeft: `3px solid ${color}`,
                  borderRadius: 12,
                  padding: '12px 16px',
                  opacity: showEvidence ? evidenceSpring : 0,
                  transform: `translateY(${showEvidence ? (1 - evidenceSpring) * 8 : 8}px)`,
                }}
              >
                <div style={{ marginBottom: 4 }}>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 11, color, letterSpacing: 1.4 }}>
                    EVIDENCE · {co.moat.sourceLabel.toUpperCase()}
                  </span>
                </div>
                <div style={{ fontFamily: LONG_SANS, fontStyle: 'italic', fontSize: 14.5, color: LONG_TEXT, lineHeight: 1.34 }}>
                  “{co.moat.evidenceQuote}”
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}
