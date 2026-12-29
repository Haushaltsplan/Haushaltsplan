/**
 * Kapitel 3: Moat & Competitive Edge (04:15 – 06:30)
 * Hochwertige 3-Akt-Dramaturgie ohne Spoiler:
 *  - 00:00 – r1 (~00:30): Zentrierte Moat-Showdown-Intro-Bühne (Firmenlogos vs. + 4 Säulen-Chips)
 *  - r1 – Finale (~00:31 – 01:58): Live `RUNNING SCORE` Tug-of-War-Tracker + schrittweiser 4-Runden-Aufbau
 *    mit vertikalen Daten-Bullets, Operating-Margin-Mini-Bar in Runde 1 & ~75%-Scoreboard-Lesbarkeit
 *  - Ab Runde 4 / Finale: `EVIDENCE`-Zitate (ohne `VERBATIM`) + einheitliches 100-%-Finale mit Hero-Score-Glow
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import {
  buildCompactMoatPillarBullets,
  computeCh03RunningScore,
  computeCh03SyncPlan,
} from '../../../lib/youtube/duel/duel-scene-sync'
import { condenseForScreen } from '../../../lib/youtube/duel/duel-ch02-sync'
import type { DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
import { bereinigeFirmenname } from '../../../lib/youtube/longform/longform-sync'
import { DuelBrandLogo } from '../components/DuelBrandLogo'
import { DuelCinemaBackdrop, cinemaBreathScale } from '../components/DuelCinemaBackdrop'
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

const INTRO_PILLARS = [
  { num: '01', label: 'Pricing Power', sub: 'Margin & Take-Rate Power' },
  { num: '02', label: 'Barriers to Replication', sub: 'Scale & CapEx Wall' },
  { num: '03', label: 'Switching Costs', sub: 'Ecosystem Lock-In' },
  { num: '04', label: 'Market Control', sub: 'Network Flywheel & Share' },
] as const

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
  const r1 = sync.pillarRevealFrames.pricing_power
  const activePillar = sync.activePillarAt(frame, focus)
  const activeCompany = sync.activeCompanyAt(frame, focus)
  const roundLabel = sync.activeRoundLabelAt(frame)

  const finalRevealed = sync.isFinalRevealedAt(frame)
  const finalSpring = spring({
    frame: Math.max(0, frame - sync.finalRevealFrame),
    fps,
    config: { damping: 15, mass: 0.85 },
  })
  const glowBurst = finalRevealed
    ? interpolate(frame - sync.finalRevealFrame, [0, 10, 34], [0, 1, 0.38], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0

  const showEvidence = frame >= sync.evidenceRevealFrame
  const evidenceSpring = spring({
    frame: Math.max(0, frame - sync.evidenceRevealFrame),
    fps,
    config: { damping: 17, mass: 0.85 },
  })

  // Übergang Intro-Bühne (00:00 – r1) -> Zweispaltige Scorecard (ab r1)
  const introFadeOutStart = Math.max(0, r1 - 12)
  const introOpacity = interpolate(frame, [introFadeOutStart, r1 + 2], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const boardFadeInStart = Math.max(0, r1 - 10)
  const boardOpacity = interpolate(frame, [boardFadeInStart, r1 + 4], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const showIntroStage = frame < r1 + 2
  const showScoreboardLayer = frame >= boardFadeInStart

  // Live Running Score & Tug-of-War Balken
  const running = computeCh03RunningScore(plan, sync, frame)
  const latestRoundStart =
    [
      sync.pillarRevealFrames.market_control,
      sync.pillarRevealFrames.switching_costs,
      sync.pillarRevealFrames.barriers_to_replication,
      sync.pillarRevealFrames.pricing_power,
    ].find((f) => frame >= f) ?? r1
  const prevRunning = computeCh03RunningScore(plan, sync, Math.max(0, latestRoundStart - 1))
  const tugSpring = spring({
    frame: Math.max(0, frame - latestRoundStart),
    fps,
    config: { damping: 17, mass: 0.85 },
  })
  const animatedBarPctA =
    prevRunning.barPctA + (running.barPctA - prevRunning.barPctA) * tugSpring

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

  const shortName = (co: typeof a) => {
    const clean = bereinigeFirmenname(co.companyName).trim()
    return (clean.length > 0 && clean.length <= 10 ? clean : co.ticker).toUpperCase()
  }

  const cols = [
    {
      co: a,
      rival: b,
      color: colorA,
      bulletsMap: bulletsMapA,
      isWinner: aWins,
      isLoser: bWins,
      cardHighlighted: activeCompany === 'a',
      shortLabel: shortName(a),
      idSuffix: 'a',
    },
    {
      co: b,
      rival: a,
      color: colorB,
      bulletsMap: bulletsMapB,
      isWinner: bWins,
      isLoser: aWins,
      cardHighlighted: activeCompany === 'b',
      shortLabel: shortName(b),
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

  const isSameIndustry =
    a.industry.trim().toLowerCase() === b.industry.trim().toLowerCase() && Boolean(a.industry.trim())
  const introStageEyebrow = isSameIndustry
    ? 'DUOPOLY MOAT SHOWDOWN · 4-PILLAR TEST'
    : 'HEAD-TO-HEAD MOAT SHOWDOWN · 4-PILLAR TEST'
  const introActiveChipIdx = Math.min(3, Math.floor((frame / Math.max(1, r1)) * 4))
  const introPulse = 0.5 + 0.5 * Math.sin(frame * 0.14)

  const opA = a.growthProfitability.operatingMarginPct
  const opB = b.growthProfitability.operatingMarginPct
  const showRound1MarginMiniBar = !showEvidence && opA != null && opB != null
  const opScaleMax = Math.max(75, opA ?? 0, opB ?? 0)

  const breathScale = cinemaBreathScale(frame, durationInFrames, 0.01)
  const ch03ProgressPct = Math.max(0, Math.min(100, (frame / Math.max(1, durationInFrames)) * 100))

  return (
    <AbsoluteFill>
      <DuelCinemaBackdrop colorA={colorA} colorB={colorB} focusSide={activeCompany} />
      <AbsoluteFill
        style={{
          padding: '54px 88px 46px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          zIndex: 1,
          transform: `scale(${breathScale.toFixed(4)})`,
          transformOrigin: 'center center',
        }}
      >
      <div style={{ position: 'absolute', left: 88, right: 88, top: 44, height: 2, background: 'rgba(243,241,236,0.08)', borderRadius: 2 }}>
        <div style={{ height: '100%', width: `${ch03ProgressPct}%`, background: `linear-gradient(90deg, ${colorA}, ${colorB})`, borderRadius: 2 }} />
      </div>
      {/* Header als sauberes 2-Spalten-Grid (vollständiger Umbruch ohne Abschneiden links/rechts) */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          gap: 32,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2.4, color: LONG_MUTED }}>
            ECONOMIC MOAT &amp; COMPETITIVE EDGE · 4-PILLAR SHOWDOWN
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 2, lineHeight: 1.06 }}>
            Where Their Moats Collide &amp; Diverge
          </div>
        </div>

        <div
          style={{
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 13,
              letterSpacing: 1.6,
              color: activeRoundColor,
              background: finalRevealed ? mitAlpha(activeRoundColor, 0.14) : DUEL_CARD,
              border: `1px solid ${finalRevealed ? mitAlpha(activeRoundColor, 0.65) : DUEL_BORDER}`,
              padding: '7px 16px',
              borderRadius: 999,
              whiteSpace: 'nowrap',
            }}
          >
            {roundLabel}
          </div>
        </div>
      </div>

      {/* Hauptbühne (Intro-Stage 00:00–r1 & Scorecard ab r1 sauber überblenden) */}
      <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {/* AKT 1 (00:00 – ~00:30): Zentrierte Showdown-Intro-Bühne statt leerer Karten */}
        {showIntroStage && (
          <div
            style={{
              position: showScoreboardLayer ? 'absolute' : 'relative',
              inset: showScoreboardLayer ? 0 : undefined,
              flex: showScoreboardLayer ? undefined : 1,
              opacity: introOpacity,
              transform: `scale(${0.98 + 0.02 * introOpacity})`,
              background: 'rgba(18,18,22,0.92)',
              border: `1px solid ${DUEL_BORDER}`,
              borderRadius: 24,
              padding: '32px 44px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: `radial-gradient(ellipse 46% 52% at 24% 46%, ${mitAlpha(colorA, 0.12)} 0%, rgba(10,10,12,0) 70%), radial-gradient(ellipse 46% 52% at 76% 46%, ${mitAlpha(colorB, 0.12)} 0%, rgba(10,10,12,0) 70%)`,
                pointerEvents: 'none',
              }}
            />

            <div style={{ position: 'relative', textAlign: 'center' }}>
              <span
                style={{
                  fontFamily: LONG_MONO,
                  fontWeight: 800,
                  fontSize: 13,
                  letterSpacing: 2.2,
                  color: LONG_MUTED,
                }}
              >
                {introStageEyebrow}
              </span>
            </div>

            {/* Zentrierte VS-Gegenüberstellung der beiden Markenlogos */}
            <div
              style={{
                position: 'relative',
                display: 'grid',
                gridTemplateColumns: '1fr auto 1fr',
                alignItems: 'center',
                gap: 32,
              }}
            >
              {[
                { co: a, color: colorA, align: 'flex-end' as const, suffix: 'intro-a' },
                null,
                { co: b, color: colorB, align: 'flex-start' as const, suffix: 'intro-b' },
              ].map((item, slotIdx) => {
                if (!item) {
                  return (
                    <div
                      key="vs-center"
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <div
                        style={{
                          width: 84,
                          height: 84,
                          borderRadius: '50%',
                          background: DUEL_CARD_ELEVATED,
                          border: `2px solid ${mitAlpha(LONG_TEXT, 0.28 + 0.16 * introPulse)}`,
                          boxShadow: `0 0 ${18 + 14 * introPulse}px rgba(243,241,236,0.1)`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontFamily: LONG_DISPLAY,
                          fontWeight: 900,
                          fontSize: 28,
                          color: LONG_TEXT,
                          letterSpacing: 1.5,
                        }}
                      >
                        VS
                      </div>
                      <span
                        style={{
                          fontFamily: LONG_MONO,
                          fontSize: 11,
                          letterSpacing: 1.5,
                          color: LONG_MUTED,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        WINNER REVEALED AT END
                      </span>
                    </div>
                  )
                }

                const enterSpring = spring({
                  frame: Math.max(0, frame - slotIdx * 4),
                  fps,
                  config: { damping: 16, mass: 0.85 },
                })
                return (
                  <div
                    key={item.co.ticker}
                    style={{
                      background: DUEL_CARD_ELEVATED,
                      border: `1.5px solid ${mitAlpha(item.color, 0.55)}`,
                      boxShadow: `0 0 28px ${mitAlpha(item.color, 0.14)}`,
                      borderRadius: 22,
                      padding: '28px 34px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 14,
                      opacity: enterSpring,
                      transform: `translateY(${(1 - enterSpring) * 14}px)`,
                    }}
                  >
                    <DuelBrandLogo
                      ticker={item.co.ticker}
                      companyName={item.co.companyName}
                      logoUrl={item.co.logoUrl}
                      color={item.color}
                      size={74}
                      idSuffix={item.suffix}
                    />
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontFamily: LONG_SERIF, fontSize: 34, color: LONG_TEXT, lineHeight: 1.1 }}>
                        {bereinigeFirmenname(item.co.companyName)}
                      </div>
                      <div
                        style={{
                          fontFamily: LONG_MONO,
                          fontWeight: 800,
                          fontSize: 14,
                          color: item.color,
                          letterSpacing: 1.8,
                          marginTop: 4,
                        }}
                      >
                        {item.co.ticker} · {item.co.businessModel.revenueModelTag.toUpperCase()}
                      </div>
                    </div>
                    <div
                      style={{
                        fontFamily: LONG_MONO,
                        fontWeight: 800,
                        fontSize: 13,
                        letterSpacing: 1.3,
                        color: LONG_MUTED,
                        background: 'rgba(243,241,236,0.05)',
                        border: `1px solid ${DUEL_BORDER}`,
                        padding: '6px 16px',
                        borderRadius: 999,
                      }}
                    >
                      SCORE · ? / 10
                    </div>
                  </div>
                )
              })}
            </div>

            {/* 4 Bewertungs-Säulen als Vorschau-Chips */}
            <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
              {INTRO_PILLARS.map((chip, idx) => {
                const chipSpring = spring({
                  frame: Math.max(0, frame - 8 - idx * 8),
                  fps,
                  config: { damping: 16, mass: 0.8 },
                })
                const isActiveChip = introActiveChipIdx === idx
                const chipAccent = idx % 2 === 0 ? colorA : colorB
                return (
                  <div
                    key={chip.num}
                    style={{
                      background: isActiveChip ? mitAlpha(chipAccent, 0.1) : DUEL_CARD_ELEVATED,
                      border: `1px solid ${isActiveChip ? mitAlpha(chipAccent, 0.65) : DUEL_BORDER}`,
                      borderRadius: 16,
                      padding: '14px 18px',
                      opacity: chipSpring,
                      transform: `translateY(${(1 - chipSpring) * 10}px)`,
                    }}
                  >
                    <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, color: chipAccent, letterSpacing: 1.5 }}>
                      PILLAR {chip.num}
                    </div>
                    <div style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 20, color: LONG_TEXT, marginTop: 4 }}>
                      {chip.label}
                    </div>
                    <div style={{ fontFamily: LONG_SANS, fontSize: 15.5, color: LONG_MUTED, marginTop: 3 }}>
                      {chip.sub}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* AKT 2 & 3 (ab r1 ~00:31): Live Running Score Bar + Zweispaltige Scorecard */}
        {showScoreboardLayer && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              flex: 1,
              minHeight: 0,
              opacity: boardOpacity,
            }}
          >
            {/* Live Running Score Tracker & Dual-Color Tug-of-War Balken */}
            <div
              style={{
                background: 'rgba(18,18,22,0.92)',
                border: `1px solid ${
                  running.leader === 'a'
                    ? mitAlpha(colorA, 0.55)
                    : running.leader === 'b'
                      ? mitAlpha(colorB, 0.55)
                      : DUEL_BORDER
                }`,
                borderRadius: 16,
                padding: '9px 22px',
                display: 'flex',
                alignItems: 'center',
                gap: 22,
                flexShrink: 0,
              }}
            >
              {/* Linke Punktzahl (Company A) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 165 }}>
                <DuelBrandLogo ticker={a.ticker} companyName={a.companyName} logoUrl={a.logoUrl} color={colorA} size={24} idSuffix="run-a" />
                <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, color: colorA }}>{a.ticker}</span>
                <span
                  style={{
                    fontFamily: LONG_DISPLAY,
                    fontWeight: 900,
                    fontSize: 26,
                    color: LONG_TEXT,
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1,
                  }}
                >
                  {running.scoreA}
                </span>
                <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>/ 40</span>
              </div>

              {/* Mittiger Tug-of-War-Balken */}
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 13, letterSpacing: 1.4, color: LONG_MUTED }}>
                    RUNNING SCORE · ROUND {running.completedRounds} OF 4
                  </span>
                  <span
                    style={{
                      fontFamily: LONG_MONO,
                      fontWeight: 800,
                      fontSize: 13,
                      letterSpacing: 1.3,
                      color:
                        running.leader === 'a'
                          ? colorA
                          : running.leader === 'b'
                            ? colorB
                            : LONG_MUTED,
                    }}
                  >
                    {running.leader === 'tie'
                      ? `TIED ${running.scoreA} – ${running.scoreB}`
                      : `${running.leader === 'a' ? shortName(a) : shortName(b)} LEADS +${Math.abs(running.scoreA - running.scoreB)}`}
                  </span>
                </div>

                <div
                  style={{
                    position: 'relative',
                    height: 12,
                    borderRadius: 999,
                    background: 'rgba(243,241,236,0.08)',
                    overflow: 'hidden',
                    display: 'flex',
                  }}
                >
                  <div style={{ width: `${animatedBarPctA}%`, height: '100%', background: colorA }} />
                  <div style={{ flex: 1, height: '100%', background: colorB }} />
                  <div
                    style={{
                      position: 'absolute',
                      left: '50%',
                      top: 0,
                      bottom: 0,
                      width: 2,
                      background: '#0A0A0C',
                      transform: 'translateX(-1px)',
                    }}
                  />
                </div>
              </div>

              {/* Rechte Punktzahl (Company B) */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, minWidth: 165 }}>
                <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>/ 40</span>
                <span
                  style={{
                    fontFamily: LONG_DISPLAY,
                    fontWeight: 900,
                    fontSize: 26,
                    color: LONG_TEXT,
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1,
                  }}
                >
                  {running.scoreB}
                </span>
                <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, color: colorB }}>{b.ticker}</span>
                <DuelBrandLogo ticker={b.ticker} companyName={b.companyName} logoUrl={b.logoUrl} color={colorB} size={24} idSuffix="run-b" />
              </div>
            </div>

            {/* Zweispaltige Moat-Showdown-Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 26, flex: 1, minHeight: 0 }}>
              {cols.map(({ co, rival, color, bulletsMap, isWinner, isLoser, cardHighlighted, shortLabel, idSuffix }) => {
                const winnerActive = finalRevealed && isWinner
                const loserSoft = finalRevealed && isLoser
                const cardOpacity = loserSoft ? 1 - 0.14 * finalSpring : 1
                const displayAvg = (co.moat.averageScore * finalSpring).toFixed(1)

                const cardBoxShadow = winnerActive
                  ? `0 0 ${26 + 34 * glowBurst}px ${mitAlpha(color, 0.34 + 0.32 * glowBurst)}`
                  : finalRevealed
                    ? `0 0 ${14 + 16 * glowBurst}px ${mitAlpha(color, 0.18 + 0.18 * glowBurst)}`
                    : cardHighlighted
                      ? `0 0 22px ${mitAlpha(color, 0.18)}`
                      : 'none'

                return (
                  <div
                    key={co.ticker}
                    style={{
                      background: 'rgba(18,18,22,0.92)',
                      border: `1.5px solid ${
                        winnerActive
                          ? color
                          : cardHighlighted
                            ? mitAlpha(color, 0.82)
                            : mitAlpha(color, 0.52)
                      }`,
                      boxShadow: cardBoxShadow,
                      borderRadius: 22,
                      padding: showEvidence ? '14px 20px' : '16px 22px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: showEvidence ? 10 : 12,
                      opacity: cardOpacity,
                      minHeight: 0,
                    }}
                  >
                    {/* Firmen-Header + No-Spoiler Score / Großer Final-Score mit Highlight-Glow */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                        <DuelBrandLogo
                          ticker={co.ticker}
                          companyName={co.companyName}
                          logoUrl={co.logoUrl}
                          color={color}
                          size={38}
                          idSuffix={`ch03-${idSuffix}`}
                        />
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, minWidth: 0 }}>
                          <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 27, color }}>{co.ticker}</span>
                          <span
                            style={{
                              fontFamily: LONG_SANS,
                              fontSize: 17,
                              color: LONG_MUTED,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {co.companyName}
                          </span>
                        </div>
                      </div>

                      {!finalRevealed ? (
                        <div
                          style={{
                            fontFamily: LONG_MONO,
                            fontWeight: 800,
                            fontSize: 13.5,
                            letterSpacing: 1.2,
                            color: LONG_MUTED,
                            background: 'rgba(243,241,236,0.05)',
                            border: `1px solid ${DUEL_BORDER}`,
                            padding: '7px 15px',
                            borderRadius: 999,
                            flexShrink: 0,
                          }}
                        >
                          SCORE · ? / 10
                        </div>
                      ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                          {isWinner && (
                            <div
                              style={{
                                fontFamily: LONG_MONO,
                                fontWeight: 800,
                                fontSize: 12,
                                letterSpacing: 1.3,
                                color: LONG_GRUEN,
                                background: mitAlpha(LONG_GRUEN, 0.16 + 0.1 * glowBurst),
                                border: `1.5px solid ${mitAlpha(LONG_GRUEN, 0.72)}`,
                                boxShadow: `0 0 ${16 + 20 * glowBurst}px ${mitAlpha(LONG_GRUEN, 0.25 + 0.35 * glowBurst)}`,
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
                              display: 'flex',
                              alignItems: 'baseline',
                              gap: 8,
                              background: mitAlpha(color, isWinner ? 0.24 + 0.12 * glowBurst : 0.15),
                              border: `1.5px solid ${mitAlpha(color, isWinner ? 0.92 : 0.58)}`,
                              boxShadow: `0 0 ${isWinner ? 24 + 32 * glowBurst : 12 + 14 * glowBurst}px ${mitAlpha(
                                color,
                                (isWinner ? 0.36 : 0.2) + 0.34 * glowBurst,
                              )}`,
                              padding: '5px 15px',
                              borderRadius: 999,
                              transform: `scale(${(isWinner ? 0.88 + 0.12 * finalSpring : 0.92 + 0.08 * finalSpring) + (isWinner ? 0.03 * glowBurst : 0)})`,
                            }}
                          >
                            <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 11, letterSpacing: 1.1, color }}>
                              {co.moat.verdict.toUpperCase()}
                            </span>
                            <span
                              style={{
                                fontFamily: LONG_DISPLAY,
                                fontWeight: 900,
                                fontSize: isWinner ? 31 : 26,
                                lineHeight: 1,
                                color: LONG_TEXT,
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {displayAvg}
                            </span>
                            <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 15, color: LONG_MUTED }}>
                              / 10
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 4 Kriterien Schritt-für-Schritt (Scoreboard-Effekt: ~75 % Helligkeit, im Finale 100 %) */}
                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: showEvidence ? 9 : 11,
                        flex: 1,
                        justifyContent: 'space-between',
                      }}
                    >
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
                                padding: showEvidence ? '9px 14px' : '11px 16px',
                                opacity: 0.38,
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'center',
                                gap: 8,
                                flex: showEvidence ? undefined : 1,
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span
                                  style={{
                                    fontFamily: LONG_SANS,
                                    fontWeight: 700,
                                    fontSize: showEvidence ? 16 : 17.5,
                                    color: LONG_MUTED,
                                  }}
                                >
                                  0{idx + 1} · {pil.label}
                                </span>
                                <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 15, color: LONG_MUTED }}>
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
                          (activePillar === pil.id ||
                            (activePillar == null && idx === 0 && frame < sync.pillarRevealFrames.barriers_to_replication))
                        const anyPillarActive = !finalRevealed && activePillar != null
                        // Während der Runden 1–4 bleiben erledigte Zeilen bei ~75 % klar ablesbar; im Finale leuchten alle 4 mit 100 %
                        const rowOpacity = finalRevealed ? 1 : anyPillarActive && !isCurrentFocus ? 0.76 : 1
                        const rowBorder = finalRevealed
                          ? `1px solid ${mitAlpha(color, isWinner ? 0.38 : 0.22)}`
                          : `1px solid ${isCurrentFocus ? mitAlpha(color, 0.78) : DUEL_BORDER}`
                        const bullets = bulletsMap[pil.id] ?? []

                        return (
                          <div
                            key={pil.id}
                            style={{
                              background: isCurrentFocus ? mitAlpha(color, 0.085) : DUEL_CARD_ELEVATED,
                              border: rowBorder,
                              borderRadius: 14,
                              padding: showEvidence ? '9px 14px' : '11px 16px',
                              opacity: rowOpacity * rowSpring,
                              transform: `translateY(${(1 - rowSpring) * 6}px)`,
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'center',
                              flex: showEvidence ? undefined : 1,
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                              <span
                                style={{
                                  fontFamily: LONG_SANS,
                                  fontWeight: 700,
                                  fontSize: showEvidence ? 17.5 : 19,
                                  color: LONG_TEXT,
                                }}
                              >
                                0{idx + 1} · {pil.label}
                              </span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                {scoreDiff > 0 ? (
                                  <span
                                    style={{
                                      fontFamily: LONG_MONO,
                                      fontWeight: 800,
                                      fontSize: 12,
                                      color: LONG_GRUEN,
                                      background: mitAlpha(LONG_GRUEN, 0.16),
                                      border: `1px solid ${mitAlpha(LONG_GRUEN, 0.58)}`,
                                      padding: '2px 9px',
                                      borderRadius: 999,
                                    }}
                                  >
                                    ▲ {shortLabel} EDGE
                                  </span>
                                ) : scoreDiff === 0 ? (
                                  <span
                                    style={{
                                      fontFamily: LONG_MONO,
                                      fontWeight: 700,
                                      fontSize: 12,
                                      color: LONG_MUTED,
                                      background: 'rgba(243,241,236,0.06)',
                                      border: `1px solid ${DUEL_BORDER}`,
                                      padding: '2px 9px',
                                      borderRadius: 999,
                                    }}
                                  >
                                    = TIE
                                  </span>
                                ) : null}
                                <span
                                  style={{
                                    fontFamily: LONG_MONO,
                                    fontWeight: 800,
                                    fontSize: showEvidence ? 19 : 20,
                                    color,
                                  }}
                                >
                                  {pil.score}/10
                                </span>
                              </div>
                            </div>

                            <div style={{ height: 7.5, borderRadius: 5, background: 'rgba(243,241,236,0.08)', overflow: 'hidden' }}>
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
                              <div
                                style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: showEvidence ? 3 : 5,
                                  marginTop: showEvidence ? 6 : 8,
                                }}
                              >
                                {bullets.map((b) => (
                                  <div
                                    key={b}
                                    style={{
                                      fontFamily: LONG_SANS,
                                      fontWeight: 500,
                                      fontSize: showEvidence ? 15.5 : 17,
                                      color: 'rgba(243,241,236,0.9)',
                                      lineHeight: 1.26,
                                    }}
                                  >
                                    <span style={{ color, fontWeight: 800, marginRight: 8 }}>•</span>
                                    {condenseForScreen(b, showEvidence ? 105 : 120)}
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Visuelle Mikro-Abwechslung in Runde 1 (01 · Pricing Power): kompakter Operating-Margin-Vergleich */}
                            {pil.id === 'pricing_power' && showRound1MarginMiniBar && (
                              <div
                                style={{
                                  marginTop: 8,
                                  paddingTop: 7,
                                  borderTop: `1px solid ${DUEL_BORDER}`,
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 4,
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <span style={{ fontFamily: LONG_MONO, fontSize: 12.5, letterSpacing: 1.2, color: LONG_MUTED }}>
                                    OPERATING MARGIN BENCHMARK
                                  </span>
                                  <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 13, color: LONG_TEXT }}>
                                    <span style={{ color: colorA }}>{a.ticker} {opA.toFixed(1)}%</span>
                                    <span style={{ color: LONG_MUTED }}> vs </span>
                                    <span style={{ color: colorB }}>{b.ticker} {opB.toFixed(1)}%</span>
                                  </span>
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                                  {[
                                    { tk: a.ticker, val: opA, col: colorA },
                                    { tk: b.ticker, val: opB, col: colorB },
                                  ].map((m) => (
                                    <div
                                      key={m.tk}
                                      style={{
                                        height: 6,
                                        borderRadius: 4,
                                        background: 'rgba(243,241,236,0.08)',
                                        overflow: 'hidden',
                                      }}
                                    >
                                      <div
                                        style={{
                                          height: '100%',
                                          width: `${Math.min(100, (Math.max(0, m.val) / opScaleMax) * 100) * rowSpring}%`,
                                          background: m.col,
                                          borderRadius: 4,
                                        }}
                                      />
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>

                    {/* Beleg-Zitat: erscheint erst thematisch passend ab Runde 4 / Finale (ohne VERBATIM-Label) */}
                    {showEvidence && (
                      <div
                        style={{
                          background: DUEL_CARD_ELEVATED,
                          borderLeft: `3px solid ${color}`,
                          borderRadius: 12,
                          padding: '10px 15px',
                          maxHeight: Math.round(140 * evidenceSpring),
                          opacity: evidenceSpring,
                          overflow: 'hidden',
                        }}
                      >
                        <div style={{ marginBottom: 3 }}>
                          <span style={{ fontFamily: LONG_MONO, fontSize: 12.5, color, letterSpacing: 1.4 }}>
                            EVIDENCE · {co.moat.sourceLabel.toUpperCase()}
                          </span>
                        </div>
                        <div style={{ fontFamily: LONG_SANS, fontStyle: 'italic', fontSize: 16, color: LONG_TEXT, lineHeight: 1.3 }}>
                          “{condenseForScreen(co.moat.evidenceQuote, 145)}”
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
