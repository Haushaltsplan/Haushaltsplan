/**
 * Kapitel 7: Dual Scorecard & Final Verdict
 * - Teil A: Zero-Spoiler 100-Point Scorecard (Totals springen ohne Zwischenzahl direkt auf Endscore + ★ WINNER)
 * - Teil B: 3-Stufen-Entscheidungsarchitektur (These + 2 KPI-Badges -> grüne Bull/Guardrail-Box -> rote Exit-Trigger-Box)
 *   + elegante Portfolio-Disclosure- & Subscribe-Leiste am Ende (ab sync.disclosureStart)
 */
import { useMemo } from 'react'
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { buildProseCompanyNames, condenseForScreen } from '../../../lib/youtube/duel/duel-ch02-sync'
import {
  buildCh07CompanyKpiBadges,
  buildGuardrailBullets,
  computeCh07SyncPlan,
  resolvePortfolioDisclosureLine,
} from '../../../lib/youtube/duel/duel-scene-sync'
import type { DuelCompanyData, DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
import { DuelBrandLogo } from '../components/DuelBrandLogo'
import { DuelCinemaBackdrop, cinemaBreathScale } from '../components/DuelCinemaBackdrop'
import {
  DUEL_BORDER,
  DUEL_BORDER_STRONG,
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

function displayCompanyTitle(co: DuelCompanyData): string {
  const first = buildProseCompanyNames(co)[0]?.trim()
  return first || co.ticker
}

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

  const activeCatIdx = sync.categoryReveals.reduce((acc, r, i) => {
    return frame >= Math.min(r.revealA, r.revealB) ? i : acc
  }, -1)

  const kpisA = useMemo(() => buildCh07CompanyKpiBadges(a, b), [a, b])
  const kpisB = useMemo(() => buildCh07CompanyKpiBadges(b, a), [b, a])
  const holdsBulletsA = useMemo(() => buildGuardrailBullets(a.guardrail.thesisHoldsIf), [a.guardrail.thesisHoldsIf])
  const exitBulletsA = useMemo(() => buildGuardrailBullets(a.guardrail.exitTriggerIf), [a.guardrail.exitTriggerIf])
  const holdsBulletsB = useMemo(() => buildGuardrailBullets(b.guardrail.thesisHoldsIf), [b.guardrail.thesisHoldsIf])
  const exitBulletsB = useMemo(() => buildGuardrailBullets(b.guardrail.exitTriggerIf), [b.guardrail.exitTriggerIf])

  const ch07Script = plan.chapters.find((c) => c.id === 'ch07_scorecard_verdict')?.scriptText
  const disclosureLine = useMemo(
    () =>
      resolvePortfolioDisclosureLine({
        tickerA: a.ticker,
        tickerB: b.ticker,
        ownedA: a.owned,
        ownedB: b.owned,
        ch07ScriptText: ch07Script,
      }),
    [a.ticker, b.ticker, a.owned, b.owned, ch07Script],
  )

  const ch07ProgressPct = Math.max(0, Math.min(100, (frame / Math.max(1, durationInFrames)) * 100))
  const breathScale = cinemaBreathScale(frame, durationInFrames, 0.01)

  const inRiskSpotlight =
    sync.riskSpotlightStart != null &&
    frame >= sync.riskSpotlightStart &&
    !showGuardrails

  // Optionaler Akt 2: Core Bet & Vulnerability Spotlight (verhindert 42s eingefrorene Scorecard)
  if (inRiskSpotlight) {
    const rStart = sync.riskSpotlightStart!
    const rStartA = sync.riskSpotlightA ?? rStart
    const rStartB = sync.riskSpotlightB ?? rStart
    const rSpring = spring({
      frame: Math.max(0, frame - rStart),
      fps,
      config: { damping: 16, mass: 0.85 },
    })
    const activeRiskSide: 'a' | 'b' | 'both' =
      rStartA <= rStartB
        ? frame >= rStartB
          ? 'b'
          : 'a'
        : frame >= rStartA
          ? 'a'
          : 'b'

    const fmtRiskMoney = (m: number | null | undefined, cur?: string) => {
      if (m == null || !Number.isFinite(m)) return '—'
      const sym = cur === 'EUR' ? '€' : '$'
      return m >= 1000 ? `${sym}${(m / 1000).toFixed(1)}B` : `${sym}${Math.round(m)}M`
    }

    return (
      <AbsoluteFill>
        <DuelCinemaBackdrop colorA={colorA} colorB={colorB} focusSide={activeRiskSide} />
        <AbsoluteFill
          style={{
            padding: '56px 88px 46px',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            zIndex: 1,
            opacity: rSpring,
            transform: `scale(${breathScale.toFixed(4)})`,
            transformOrigin: 'center center',
          }}
        >
          <div style={{ position: 'absolute', left: 88, right: 88, top: 46, height: 2, background: 'rgba(243,241,236,0.08)', borderRadius: 2 }}>
            <div style={{ height: '100%', width: `${ch07ProgressPct}%`, background: `linear-gradient(90deg, ${colorA}, ${colorB})`, borderRadius: 2 }} />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <div>
              <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2.4, color: LONG_MUTED }}>
                FINAL VERDICT · CORE BET &amp; VULNERABILITY
              </div>
              <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 2 }}>
                What Must Hold — And What Can Break
              </div>
            </div>

            <div
              style={{
                background: 'rgba(18,18,22,0.92)',
                border: `1px solid ${DUEL_BORDER}`,
                borderRadius: 14,
                padding: '9px 18px',
                fontFamily: LONG_MONO,
                fontSize: 15,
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
                    fontSize: 12,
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

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 26, flex: 1, minHeight: 0 }}>
            {[
              {
                side: 'a' as const,
                co: a,
                color: colorA,
                text: sync.riskTextA || a.guardrail.exitTriggerIf,
                idSuffix: 'ch07-risk-a',
              },
              {
                side: 'b' as const,
                co: b,
                color: colorB,
                text: sync.riskTextB || b.guardrail.exitTriggerIf,
                idSuffix: 'ch07-risk-b',
              },
            ].map(({ side, co, color, text, idSuffix }) => {
              const isFocused = activeRiskSide === side
              const gp = co.growthProfitability
              const cb = co.capitalBalance
              const fwdPe = co.valuation.forwardPe.current
              return (
                <div
                  key={co.ticker}
                  style={{
                    background: 'rgba(18,18,22,0.92)',
                    border: `1.5px solid ${isFocused ? color : mitAlpha(color, 0.35)}`,
                    boxShadow: isFocused ? `0 0 32px ${mitAlpha(color, 0.18)}` : 'none',
                    borderRadius: 22,
                    padding: '28px 32px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 20,
                    opacity: isFocused ? 1 : 0.62,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                      <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} logoUrl={co.logoUrl} color={color} size={42} idSuffix={idSuffix} />
                      <div>
                        <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color }}>
                          {co.ticker}
                        </div>
                        <div style={{ fontFamily: LONG_SANS, fontSize: 16, color: LONG_MUTED }}>
                          {co.companyName}
                        </div>
                      </div>
                    </div>
                    <span
                      style={{
                        fontFamily: LONG_MONO,
                        fontWeight: 800,
                        fontSize: 12.5,
                        letterSpacing: 1.4,
                        color: LONG_ROT,
                        background: mitAlpha(LONG_ROT, 0.14),
                        border: `1px solid ${mitAlpha(LONG_ROT, 0.45)}`,
                        borderRadius: 999,
                        padding: '4px 12px',
                      }}
                    >
                      CORE RISK
                    </span>
                  </div>

                  <div style={{ fontFamily: LONG_SERIF, fontSize: 24, lineHeight: 1.32, color: LONG_TEXT, flex: 1, display: 'flex', alignItems: 'center' }}>
                    {condenseForScreen(text, 185)}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                    <div style={{ background: DUEL_CARD_ELEVATED, border: `1px solid ${DUEL_BORDER}`, borderRadius: 12, padding: '12px 14px' }}>
                      <div style={{ fontFamily: LONG_MONO, fontSize: 11.5, color: LONG_MUTED, letterSpacing: 1 }}>CAPEX / REV</div>
                      <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 24, color: LONG_TEXT, marginTop: 4 }}>
                        {gp.capexPctOfRev != null ? `${gp.capexPctOfRev.toFixed(1)}%` : '—'}
                      </div>
                      <div style={{ fontFamily: LONG_MONO, fontSize: 11.5, color: LONG_MUTED, marginTop: 2 }}>
                        {fmtRiskMoney(cb.capexTtmM, co.currency)} TTM
                      </div>
                    </div>
                    <div style={{ background: DUEL_CARD_ELEVATED, border: `1px solid ${DUEL_BORDER}`, borderRadius: 12, padding: '12px 14px' }}>
                      <div style={{ fontFamily: LONG_MONO, fontSize: 11.5, color: LONG_MUTED, letterSpacing: 1 }}>ROIC</div>
                      <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 24, color, marginTop: 4 }}>
                        {cb.roicPct != null ? `${cb.roicPct.toFixed(1)}%` : '—'}
                      </div>
                      <div style={{ fontFamily: LONG_MONO, fontSize: 11.5, color: LONG_MUTED, marginTop: 2 }}>
                        Capital Return
                      </div>
                    </div>
                    <div style={{ background: DUEL_CARD_ELEVATED, border: `1px solid ${DUEL_BORDER}`, borderRadius: 12, padding: '12px 14px' }}>
                      <div style={{ fontFamily: LONG_MONO, fontSize: 11.5, color: LONG_MUTED, letterSpacing: 1 }}>FWD P/E</div>
                      <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 24, color: LONG_TEXT, marginTop: 4 }}>
                        {fwdPe != null ? `${fwdPe.toFixed(1)}x` : '—'}
                      </div>
                      <div style={{ fontFamily: LONG_MONO, fontSize: 11.5, color: LONG_MUTED, marginTop: 2 }}>
                        Score {co.scorecard100.total}/100
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </AbsoluteFill>
      </AbsoluteFill>
    )
  }

  if (!showGuardrails) {
    return (
      <AbsoluteFill>
        <DuelCinemaBackdrop colorA={colorA} colorB={colorB} focusSide="both" />
        <AbsoluteFill
          style={{
            padding: '56px 88px 46px',
            display: 'flex',
            flexDirection: 'column',
            zIndex: 1,
            transform: `scale(${breathScale.toFixed(4)})`,
            transformOrigin: 'center center',
          }}
        >
        <div style={{ position: 'absolute', left: 88, right: 88, top: 46, height: 2, background: 'rgba(243,241,236,0.08)', borderRadius: 2 }}>
          <div style={{ height: '100%', width: `${ch07ProgressPct}%`, background: `linear-gradient(90deg, ${colorA}, ${colorB})`, borderRadius: 2 }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 18 }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
              100-POINT FUNDAMENTAL SCORECARD · DETERMINISTIC TALLY
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 50, color: LONG_TEXT, marginTop: 4 }}>
              Head-to-Head Scorecard Table
            </div>
          </div>

          {/* Total-Boxen: ? / 100 bis totalRevealStart, dann direkt End-Score ohne Zwischen-Count-Up */}
          <div style={{ display: 'flex', gap: 16 }}>
            {[
              { key: 'a' as const, co: a, total: totalA, color: colorA, idSuffix: 'ch07-tot-a' },
              { key: 'b' as const, co: b, total: totalB, color: colorB, idSuffix: 'ch07-tot-b' },
            ].map(({ key, co, total, color, idSuffix }) => {
              const isWinner = totalRevealed && winnerKey === key
              return (
                <div
                  key={co.ticker}
                  style={{
                    background: 'rgba(18,18,22,0.92)',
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
                    minWidth: 184,
                    textAlign: 'center',
                    transform: `scale(${isWinner ? 0.96 + 0.08 * totalAnim : 1})`,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} logoUrl={co.logoUrl} color={color} size={20} idSuffix={idSuffix} />
                    <span style={{ fontFamily: LONG_MONO, fontSize: 15, fontWeight: 800, color: totalRevealed ? color : LONG_MUTED }}>
                      {co.ticker}
                    </span>
                    {isWinner && (
                      <span
                        style={{
                          fontFamily: LONG_MONO,
                          fontSize: 12.5,
                          fontWeight: 800,
                          color: LONG_GRUEN,
                          background: mitAlpha(LONG_GRUEN, 0.16),
                          border: `1px solid ${mitAlpha(LONG_GRUEN, 0.5)}`,
                          borderRadius: 999,
                          padding: '1px 8px',
                        }}
                      >
                        ★ WINNER
                      </span>
                    )}
                    {totalRevealed && winnerKey === 'tie' && (
                      <span
                        style={{
                          fontFamily: LONG_MONO,
                          fontSize: 12.5,
                          fontWeight: 800,
                          color: LONG_TEXT,
                          background: 'rgba(243,241,236,0.12)',
                          borderRadius: 999,
                          padding: '1px 8px',
                        }}
                      >
                        TIE
                      </span>
                    )}
                  </div>
                  <div
                    style={{
                      fontFamily: LONG_DISPLAY,
                      fontWeight: 900,
                      fontSize: 40,
                      color: totalRevealed ? LONG_TEXT : LONG_MUTED,
                      marginTop: 2,
                      opacity: totalRevealed ? 0.2 + 0.8 * totalAnim : 1,
                    }}
                  >
                    {totalRevealed ? total : '?'}
                    <span style={{ fontSize: 19, color: LONG_MUTED }}>/100</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div
          style={{
            background: 'rgba(18,18,22,0.92)',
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
                  <div style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 23, color: rowOpened ? LONG_TEXT : LONG_MUTED }}>
                    {catA.label}
                  </div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 15, color: LONG_MUTED, marginTop: 3 }}>
                    {metricParts.length > 0 ? metricParts.join(' · ') : 'Awaiting category verdict…'}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div
                    style={{
                      height: 16,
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
                      height: 16,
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
                      fontSize: 26,
                      color: revA ? (edgeA ? colorA : LONG_TEXT) : LONG_MUTED,
                      opacity: revA ? 1 : 0.35,
                    }}
                  >
                    {revA ? catA.score : '?'}
                  </span>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED }}>vs</span>
                  <span
                    style={{
                      fontFamily: LONG_MONO,
                      fontWeight: 800,
                      fontSize: 26,
                      color: revB ? (edgeB ? colorB : LONG_TEXT) : LONG_MUTED,
                      opacity: revB ? 1 : 0.35,
                    }}
                  >
                    {revB ? catB.score : '?'}
                  </span>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED }}>/20</span>
                </div>
              </div>
            )
          })}
        </div>
        </AbsoluteFill>
      </AbsoluteFill>
    )
  }

  // TEIL B: 3-Stufen-Entscheidungskarten (These + 2 KPI-Badges -> Grüne Guardrail-Box -> Rote Exit-Box) + Disclosure-Leiste
  const inDisclosure = sync.disclosureStart != null && frame >= sync.disclosureStart
  const disclosureAnim = inDisclosure
    ? spring({ frame: frame - sync.disclosureStart!, fps, config: { damping: 18, mass: 0.85 } })
    : 0
  const nameA = displayCompanyTitle(a)
  const nameB = displayCompanyTitle(b)

  const partBFocusSide: 'a' | 'b' | 'both' =
    inDisclosure ? 'both' : activeCo === 'a' ? 'a' : activeCo === 'b' ? 'b' : 'both'

  return (
    <AbsoluteFill>
      <DuelCinemaBackdrop colorA={colorA} colorB={colorB} focusSide={partBFocusSide} />
      <AbsoluteFill
        style={{
          padding: '56px 88px 46px',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 1,
          transform: `scale(${breathScale.toFixed(4)})`,
          transformOrigin: 'center center',
        }}
      >
      <div style={{ position: 'absolute', left: 88, right: 88, top: 46, height: 2, background: 'rgba(243,241,236,0.08)', borderRadius: 2 }}>
        <div style={{ height: '100%', width: `${ch07ProgressPct}%`, background: `linear-gradient(90deg, ${colorA}, ${colorB})`, borderRadius: 2 }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 14 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2.5, color: LONG_MUTED }}>
            INVESTOR FIT &amp; THESIS GUARDRAILS · FINAL VERDICT
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 2 }}>
            Choose {nameA} vs. Choose {nameB}
          </div>
        </div>

        <div
          style={{
            background: DUEL_CARD,
            border: `1px solid ${DUEL_BORDER}`,
            borderRadius: 14,
            padding: '9px 18px',
            fontFamily: LONG_MONO,
            fontSize: 15,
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

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 26, flex: 1 }}>
        {[
          {
            key: 'a' as const,
            co: a,
            displayName: nameA,
            color: colorA,
            kpis: kpisA,
            holdsBullets: holdsBulletsA,
            exitBullets: exitBulletsA,
            fitAt: sync.fitStartA,
            holdsAt: sync.holdsIfStartA,
            exitAt: sync.exitTriggerStartA,
            idSuffix: 'ch07-fit-a',
          },
          {
            key: 'b' as const,
            co: b,
            displayName: nameB,
            color: colorB,
            kpis: kpisB,
            holdsBullets: holdsBulletsB,
            exitBullets: exitBulletsB,
            fitAt: sync.fitStartB,
            holdsAt: sync.holdsIfStartB,
            exitAt: sync.exitTriggerStartB,
            idSuffix: 'ch07-fit-b',
          },
        ].map(({ key, co, displayName, color, kpis, holdsBullets, exitBullets, fitAt, holdsAt, exitAt, idSuffix }) => {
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
                background: 'rgba(18,18,22,0.92)',
                border: `1.5px solid ${
                  focused ? color : fitRevealed ? mitAlpha(color, 0.45) : DUEL_BORDER
                }`,
                boxShadow: focused && !inDisclosure ? `0 0 28px ${mitAlpha(color, 0.15)}` : 'none',
                borderRadius: 22,
                padding: '20px 26px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 14,
                opacity: cardOpacity,
              }}
            >
              {/* Stufe 1: Kern-These + 2 große KPI-Badges */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                  opacity: fitRevealed ? fitAnim : 0.3,
                  transform: `translateY(${((1 - (fitRevealed ? fitAnim : 1)) * 10).toFixed(1)}px)`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} logoUrl={co.logoUrl} color={color} size={26} idSuffix={idSuffix} />
                    <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, letterSpacing: 1.6, color: fitRevealed ? color : LONG_MUTED }}>
                      CHOOSE {displayName.toUpperCase()} IF…
                    </span>
                  </div>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED }}>
                    ${co.ticker}
                  </span>
                </div>

                <div style={{ fontFamily: LONG_SERIF, fontSize: 25, color: LONG_TEXT, lineHeight: 1.24 }}>
                  {fitRevealed ? condenseForScreen(co.guardrail.chooseIf, 125) : 'Awaiting investor fit summary…'}
                </div>

                {/* 2 KPI-Kacheln füllen die obere Entscheidungshälfte */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 2 }}>
                  {kpis.map((kpi, kIdx) => (
                    <div
                      key={kIdx}
                      style={{
                        background: DUEL_CARD_ELEVATED,
                        border: `1px solid ${fitRevealed ? mitAlpha(color, 0.4) : DUEL_BORDER}`,
                        borderRadius: 12,
                        padding: '10px 14px',
                        opacity: fitRevealed ? 1 : 0,
                      }}
                    >
                      <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 27, color }}>
                        {kpi.value}
                      </div>
                      <div style={{ fontFamily: LONG_SANS, fontSize: 15, color: LONG_MUTED, marginTop: 2 }}>
                        {kpi.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Stufe 2: Grüne BULL CASE / THESIS GUARDRAIL-Box */}
              <div
                style={{
                  background: mitAlpha(LONG_GRUEN, 0.06),
                  border: `1.5px solid ${mitAlpha(LONG_GRUEN, holdsRevealed ? 0.55 : 0.15)}`,
                  borderRadius: 14,
                  padding: '13px 18px',
                  opacity: holdsRevealed ? holdsAnim : 0,
                  transform: `translateY(${((1 - holdsAnim) * 12).toFixed(1)}px)`,
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13.5, letterSpacing: 1.5, color: LONG_GRUEN, marginBottom: 6 }}>
                  ✓ BULL CASE / THESIS GUARDRAIL
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {(holdsBullets.length ? holdsBullets : [co.guardrail.thesisHoldsIf]).map((bText, bIdx) => (
                    <div key={bIdx} style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
                      <span style={{ width: 6, height: 6, borderRadius: 999, background: LONG_GRUEN, marginTop: 10, flexShrink: 0 }} />
                      <span style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 19.5, color: LONG_TEXT, lineHeight: 1.3 }}>
                        {condenseForScreen(bText, 115)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Stufe 3: Rote EXIT TRIGGER / RISK-Box */}
              <div
                style={{
                  background: mitAlpha(LONG_ROT, 0.06),
                  border: `1.5px solid ${mitAlpha(LONG_ROT, exitRevealed ? 0.55 : 0.15)}`,
                  borderRadius: 14,
                  padding: '13px 18px',
                  opacity: exitRevealed ? exitAnim : 0,
                  transform: `translateY(${((1 - exitAnim) * 12).toFixed(1)}px)`,
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13.5, letterSpacing: 1.5, color: LONG_ROT, marginBottom: 6 }}>
                  ▲ EXIT TRIGGER / RISK
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  {(exitBullets.length ? exitBullets : [co.guardrail.exitTriggerIf]).map((bText, bIdx) => (
                    <div key={bIdx} style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
                      <span style={{ width: 6, height: 6, borderRadius: 999, background: LONG_ROT, marginTop: 10, flexShrink: 0 }} />
                      <span style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 19.5, color: LONG_TEXT, lineHeight: 1.3 }}>
                        {condenseForScreen(bText, 115)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Elegante zentrierte Disclosure- & Subscribe-Leiste am Kapitelende */}
      {inDisclosure && (
        <div
          style={{
            marginTop: 14,
            background: 'rgba(22,22,28,0.96)',
            border: `1.5px solid ${DUEL_BORDER_STRONG}`,
            borderRadius: 16,
            padding: '11px 22px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 18,
            opacity: disclosureAnim,
            transform: `translateY(${((1 - disclosureAnim) * 12).toFixed(1)}px)`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <span
              style={{
                fontFamily: LONG_MONO,
                fontSize: 12.5,
                fontWeight: 800,
                letterSpacing: 1.4,
                color: LONG_GRUEN,
                background: mitAlpha(LONG_GRUEN, 0.14),
                border: `1px solid ${mitAlpha(LONG_GRUEN, 0.4)}`,
                borderRadius: 999,
                padding: '3px 10px',
                flexShrink: 0,
              }}
            >
              PORTFOLIO DISCLOSURE
            </span>
            <span style={{ fontFamily: LONG_SANS, fontSize: 17, color: LONG_TEXT, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {disclosureLine}
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: 'rgba(243, 241, 236, 0.08)',
              border: `1px solid ${mitAlpha(colorA, 0.55)}`,
              borderRadius: 999,
              padding: '6px 16px',
              flexShrink: 0,
            }}
          >
            <span style={{ width: 7, height: 7, borderRadius: 999, background: LONG_GRUEN }} />
            <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13.5, letterSpacing: 1.2, color: LONG_TEXT }}>
              {plan.kanalName || 'DailyMoat'} · Subscribe
            </span>
          </div>
        </div>
      )}
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
