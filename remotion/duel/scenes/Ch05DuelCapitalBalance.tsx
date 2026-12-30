/**
 * Kapitel 5: Capital Efficiency & Balance Sheet
 * - Phase 1 (`roic`): Animierter ROIC-vs.-WACC Value Spread (Balken-Aufbau, WACC-Hurdle, Spread-Füllung, ? pp -> +XX.X pp)
 * - Phase 2 (`balance`): Balance Sheet Fortress (Total Debt vs. Cash + Net Debt + Dual Semi-Circle Leverage & Coverage Gauges)
 * - Phase 3 (`allocation`): 3-Kennzahlen-Showdown (CapEx, Dividend Yield, Annual Share Count Δ) + Fazit & Ch06-Teaser
 */
import { useMemo } from 'react'
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { computeCh05SyncPlan } from '../../../lib/youtube/duel/duel-scene-sync'
import type { DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
import { DuelBrandLogo } from '../components/DuelBrandLogo'
import { DuelCinemaBackdrop, cinemaBreathScale } from '../components/DuelCinemaBackdrop'
import {
  DUEL_BORDER,
  DUEL_BORDER_STRONG,
  DUEL_CARD,
  DUEL_CARD_ELEVATED,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  duelColorsOf,
  fmtMoneyM,
  fmtMult,
  fmtPct,
  mitAlpha,
} from '../duel-look'
import { type TimedDuelBeat } from '../duel-timeline'

function SemiGauge({
  label,
  valueText,
  progress,
  accentColor,
  anim,
  badge,
  subLabel,
}: {
  label: string
  valueText: string
  progress: number
  accentColor: string
  anim: number
  badge?: string | null
  subLabel?: string | null
}) {
  const clamped = Math.max(0.04, Math.min(1, progress)) * anim
  const r = 64
  const cx = 86
  const cy = 78
  const xStart = cx - r
  const yStart = cy
  const xEnd = cx + r
  const yEnd = cy
  const arcLen = Math.PI * r
  const dashOffset = arcLen * (1 - clamped)
  const angleRad = Math.PI * (1 - clamped)
  const nx = cx + (r - 10) * Math.cos(angleRad)
  const ny = cy - (r - 10) * Math.sin(angleRad)

  return (
    <div
      style={{
        background: DUEL_CARD_ELEVATED,
        border: `1px solid ${anim > 0.1 ? mitAlpha(accentColor, 0.35) : DUEL_BORDER}`,
        borderRadius: 16,
        padding: '16px 18px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        opacity: anim,
        transform: `translateY(${((1 - anim) * 14).toFixed(1)}px)`,
      }}
    >
      <div
        style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 6,
          marginBottom: 4,
        }}
      >
        <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED, letterSpacing: 1.1 }}>
          {label}
        </span>
        {badge && (
          <span
            style={{
              fontFamily: LONG_MONO,
              fontSize: 12.5,
              fontWeight: 800,
              color: LONG_GRUEN,
              background: mitAlpha(LONG_GRUEN, 0.14),
              border: `1px solid ${mitAlpha(LONG_GRUEN, 0.45)}`,
              borderRadius: 999,
              padding: '2px 9px',
              whiteSpace: 'nowrap',
            }}
          >
            {badge}
          </span>
        )}
      </div>

      <svg width={172} height={96} viewBox="0 0 172 96" style={{ overflow: 'visible' }}>
        <path
          d={`M ${xStart} ${yStart} A ${r} ${r} 0 0 1 ${xEnd} ${yEnd}`}
          fill="none"
          stroke="rgba(243,241,236,0.1)"
          strokeWidth={13}
          strokeLinecap="round"
        />
        <path
          d={`M ${xStart} ${yStart} A ${r} ${r} 0 0 1 ${xEnd} ${yEnd}`}
          fill="none"
          stroke={accentColor}
          strokeWidth={13}
          strokeLinecap="round"
          strokeDasharray={arcLen}
          strokeDashoffset={dashOffset}
        />
        <circle cx={nx} cy={ny} r={5} fill={LONG_TEXT} />
        <text
          x={cx}
          y={cy - 4}
          textAnchor="middle"
          fill={LONG_TEXT}
          fontFamily={LONG_DISPLAY}
          fontWeight={800}
          fontSize={30}
        >
          {valueText}
        </text>
      </svg>

      {subLabel && (
        <div style={{ fontFamily: LONG_MONO, fontSize: 14.5, color: LONG_MUTED, marginTop: 2 }}>
          {subLabel}
        </div>
      )}
    </div>
  )
}

export function Ch05DuelCapitalBalance({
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
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB

  const sync = useMemo(
    () => computeCh05SyncPlan({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const phase = sync.phaseAt(frame)

  const maxRoicScale =
    Math.max(
      35,
      a.capitalBalance.roicPct ?? 20,
      b.capitalBalance.roicPct ?? 20,
      ...a.capitalBalance.roicSeries.map((x) => x.roicPct),
      ...b.capitalBalance.roicSeries.map((x) => x.roicPct),
    ) * 1.15

  const maxDebtCash =
    Math.max(
      1,
      a.capitalBalance.totalDebtUsdM,
      a.capitalBalance.cashUsdM,
      b.capitalBalance.totalDebtUsdM,
      b.capitalBalance.cashUsdM,
    ) * 1.12

  const maxInterestCov = Math.max(
    45,
    a.capitalBalance.interestCoverage ?? 15,
    b.capitalBalance.interestCoverage ?? 15,
  )

  const absBuybackA = Math.abs(Math.min(0, a.growthProfitability.shareCountCagrPct ?? 0))
  const absBuybackB = Math.abs(Math.min(0, b.growthProfitability.shareCountCagrPct ?? 0))
  const maxAbsBuyback = Math.max(2, absBuybackA, absBuybackB)

  // Dynamische Fazit-Tags für Phase 3 (Spread-Leader vs. Buyback-Speed-Leader)
  const spreadA = a.capitalBalance.valueSpreadPp ?? 0
  const spreadB = b.capitalBalance.valueSpreadPp ?? 0
  const spreadLeader = spreadA >= spreadB ? { co: a, val: spreadA, color: colorA } : { co: b, val: spreadB, color: colorB }
  const buybackLeader =
    absBuybackB >= absBuybackA
      ? { co: b, val: b.growthProfitability.shareCountCagrPct, color: colorB }
      : { co: a, val: a.growthProfitability.shareCountCagrPct, color: colorA }

  const eyebrow =
    phase === 'roic'
      ? 'CAPITAL EFFICIENCY · VALUE SPREAD'
      : phase === 'balance'
        ? 'BALANCE SHEET STRENGTH & LEVERAGE'
        : 'CAPITAL ALLOCATION & BUYBACK SPEED'

  const headline =
    phase === 'roic'
      ? 'ROIC vs. WACC Value Spread'
      : phase === 'balance'
        ? 'Balance Sheet Strength & Leverage'
        : 'Capital Allocation & Buyback Speed'

  const phaseSteps: { id: 'roic' | 'balance' | 'allocation'; label: string }[] = [
    { id: 'roic', label: '01 ROIC' },
    { id: 'balance', label: '02 BALANCE' },
    { id: 'allocation', label: '03 ALLOCATION' },
  ]

  const isPhaseTransition =
    (phase === 'balance' && frame - sync.balanceStart < 15) ||
    (phase === 'allocation' && frame - sync.allocationStart < 15)
  const phaseSpring =
    phase === 'balance'
      ? spring({ frame: Math.max(0, frame - sync.balanceStart), fps, config: { damping: 18, mass: 0.85 } })
      : phase === 'allocation'
        ? spring({ frame: Math.max(0, frame - sync.allocationStart), fps, config: { damping: 18, mass: 0.85 } })
        : 1

  const cards = [
    { key: 'a' as const, co: a, rival: b, color: colorA, idSuffix: 'ch05-a' },
    { key: 'b' as const, co: b, rival: a, color: colorB, idSuffix: 'ch05-b' },
  ]

  const ch05EdgePill =
    phase === 'roic'
      ? { text: `ROIC SPREAD LEADER: ${spreadLeader.co.ticker} ${spreadLeader.val >= 0 ? '+' : ''}${spreadLeader.val.toFixed(1)} pp`, color: spreadLeader.color }
      : phase === 'balance'
        ? {
            text:
              a.capitalBalance.netDebtUsdM <= b.capitalBalance.netDebtUsdM
                ? `STRONGER BALANCE SHEET: ${a.ticker}`
                : `STRONGER BALANCE SHEET: ${b.ticker}`,
            color: a.capitalBalance.netDebtUsdM <= b.capitalBalance.netDebtUsdM ? colorA : colorB,
          }
        : { text: `BUYBACK LEADER: ${buybackLeader.co.ticker}`, color: buybackLeader.color }
  const ch05ProgressPct = Math.max(0, Math.min(100, (frame / Math.max(1, durationInFrames)) * 100))
  const breathScale = cinemaBreathScale(frame, durationInFrames, 0.01)

  return (
    <AbsoluteFill>
      <DuelCinemaBackdrop colorA={colorA} colorB={colorB} focusSide="both" />
      <AbsoluteFill
        style={{
          padding: '58px 88px 46px',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 1,
          transform: `scale(${breathScale.toFixed(4)})`,
          transformOrigin: 'center center',
        }}
      >
      <div style={{ position: 'absolute', left: 88, right: 88, top: 46, height: 2, background: 'rgba(243,241,236,0.08)', borderRadius: 2 }}>
        <div style={{ height: '100%', width: `${ch05ProgressPct}%`, background: `linear-gradient(90deg, ${colorA}, ${colorB})`, borderRadius: 2 }} />
      </div>
      {/* Dynamischer Header + 3-Phasen-Indikator */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 20 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
              {eyebrow}
            </span>
            <span
              key={ch05EdgePill.text}
              style={{
                fontFamily: LONG_MONO,
                fontSize: 12.5,
                fontWeight: 800,
                letterSpacing: 1.1,
                color: ch05EdgePill.color,
                background: mitAlpha(ch05EdgePill.color, 0.14),
                border: `1px solid ${mitAlpha(ch05EdgePill.color, 0.45)}`,
                borderRadius: 999,
                padding: '3px 11px',
              }}
            >
              {ch05EdgePill.text}
            </span>
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 50, color: LONG_TEXT, marginTop: 4 }}>
            {headline}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, background: 'rgba(18,18,22,0.92)', border: `1px solid ${DUEL_BORDER}`, borderRadius: 12, padding: '6px 8px' }}>
          {phaseSteps.map((st) => {
            const active = phase === st.id
            return (
              <div
                key={st.id}
                style={{
                  fontFamily: LONG_MONO,
                  fontSize: 13,
                  fontWeight: 800,
                  letterSpacing: 1.2,
                  color: active ? LONG_TEXT : LONG_MUTED,
                  background: active ? 'rgba(243,241,236,0.1)' : 'transparent',
                  borderRadius: 8,
                  padding: '6px 12px',
                }}
              >
                {st.label}
              </div>
            )
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* PHASE 1: ROIC vs. WACC Value Spread                               */}
      {/* ================================================================= */}
      {phase === 'roic' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28, flex: 1 }}>
          {cards.map(({ key, co, color, idSuffix }) => {
            const cb = co.capitalBalance
            const roicAt = key === 'a' ? sync.roicStartA : sync.roicStartB
            const waccAt = key === 'a' ? sync.waccStartA : sync.waccStartB
            const spreadAt = key === 'a' ? sync.spreadStartA : sync.spreadStartB
            const rivalRoicAt = key === 'a' ? sync.roicStartB : sync.roicStartA

            const roicActive = frame >= roicAt
            const rivalTookOver = rivalRoicAt > roicAt && frame >= rivalRoicAt
            const cardFocused = roicActive && !rivalTookOver
            const cardOpacity = !roicActive ? 0.24 : rivalTookOver ? 0.56 : 1

            const roicAnim = roicActive
              ? spring({ frame: frame - roicAt, fps, config: { damping: 18, mass: 0.85 } })
              : 0
            const waccAnim =
              frame >= waccAt
                ? spring({ frame: frame - waccAt, fps, config: { damping: 18, mass: 0.85 } })
                : 0
            const spreadAnim =
              frame >= spreadAt
                ? spring({ frame: frame - spreadAt, fps, config: { damping: 16, mass: 0.8 } })
                : 0

            const spreadRevealed = frame >= spreadAt
            const spread = cb.valueSpreadPp
            const spreadPositive = (spread ?? 0) >= 0
            const countedRoic = cb.roicPct != null ? cb.roicPct * roicAnim : null

            const pts = cb.roicSeries.slice(-6)
            const chartBaseY = 340
            const chartHeight = 290
            const waccY = chartBaseY - (cb.waccPct / maxRoicScale) * chartHeight
            const latestRoic = pts[pts.length - 1]?.roicPct ?? cb.roicPct ?? 0
            const roicY = chartBaseY - (latestRoic / maxRoicScale) * chartHeight
            const showGoodwillChip =
              sync.goodwillCalloutFrame != null &&
              sync.goodwillTarget === key &&
              frame >= sync.goodwillCalloutFrame
            const gwAnim = showGoodwillChip
              ? spring({
                  frame: frame - sync.goodwillCalloutFrame!,
                  fps,
                  config: { damping: 18, mass: 0.85 },
                })
              : 0

            return (
              <div
                key={co.ticker}
                style={{
                  background: 'rgba(18,18,22,0.92)',
                  border: `1.5px solid ${cardFocused ? color : roicActive ? mitAlpha(color, 0.45) : DUEL_BORDER}`,
                  boxShadow: cardFocused ? `0 0 28px ${mitAlpha(color, 0.16)}` : 'none',
                  borderRadius: 22,
                  padding: '26px 28px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  opacity: cardOpacity,
                }}
              >
                {/* Karten-Header + SPREAD Badge (? pp -> +XX.X pp) */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <DuelBrandLogo
                      ticker={co.ticker}
                      companyName={co.companyName}
                      logoUrl={co.logoUrl}
                      color={color}
                      size={28}
                      idSuffix={`${idSuffix}-p1`}
                    />
                    <div>
                      <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: roicActive ? color : LONG_MUTED }}>
                        {co.ticker}
                      </div>
                      <div style={{ fontFamily: LONG_SANS, fontSize: 15, color: LONG_MUTED }}>
                        {co.companyName}
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      background: spreadRevealed
                        ? mitAlpha(spreadPositive ? LONG_GRUEN : LONG_ROT, 0.16)
                        : 'rgba(243,241,236,0.05)',
                      border: `1.5px solid ${
                        spreadRevealed
                          ? spreadPositive
                            ? LONG_GRUEN
                            : LONG_ROT
                          : DUEL_BORDER
                      }`,
                      boxShadow:
                        spreadRevealed && frame - spreadAt < 45
                          ? `0 0 22px ${mitAlpha(spreadPositive ? LONG_GRUEN : LONG_ROT, 0.35)}`
                          : 'none',
                      color: spreadRevealed
                        ? spreadPositive
                          ? LONG_GRUEN
                          : LONG_ROT
                        : LONG_MUTED,
                      fontFamily: LONG_MONO,
                      fontWeight: 800,
                      fontSize: 16,
                      padding: '7px 16px',
                      borderRadius: 999,
                      transform: `scale(${spreadRevealed ? 0.94 + 0.06 * spreadAnim : 1})`,
                    }}
                  >
                    {spreadRevealed && spread != null
                      ? `SPREAD: ${spread > 0 ? '+' : ''}${spread.toFixed(1)} pp`
                      : 'SPREAD: ? pp'}
                  </div>
                </div>

                {/* ROIC & WACC Kennzahlen-Zeile + animiertes Balkendiagramm */}
                <div
                  style={{
                    background: DUEL_CARD_ELEVATED,
                    border: `1px solid ${cardFocused ? mitAlpha(color, 0.45) : DUEL_BORDER}`,
                    borderRadius: 18,
                    padding: '22px 24px',
                    flex: 1,
                    marginTop: 20,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <div>
                      <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, letterSpacing: 1.2 }}>
                        ROIC{' '}
                      </span>
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 38, color: roicActive ? color : LONG_MUTED }}>
                        {roicActive && countedRoic != null ? `${countedRoic.toFixed(1)}%` : '—'}
                      </span>
                    </div>
                    <div style={{ opacity: frame >= waccAt ? waccAnim : 0.25 }}>
                      <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_ROT, letterSpacing: 1.2 }}>
                        WACC HURDLE:{' '}
                      </span>
                      <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 20, color: LONG_ROT }}>
                        {fmtPct(cb.waccPct)}
                      </span>
                    </div>
                  </div>

                  <svg width={760} height={385} viewBox="0 0 760 385" style={{ width: '100%', flex: 1, marginTop: 8 }}>
                    {/* Horizontale Hilfslinien */}
                    {[0.25, 0.5, 0.75, 1].map((t, idx) => (
                      <line
                        key={idx}
                        x1={25}
                        y1={chartBaseY - t * chartHeight}
                        x2={735}
                        y2={chartBaseY - t * chartHeight}
                        stroke={LONG_LINIE}
                        strokeWidth={1}
                      />
                    ))}

                    {/* Value Spread Fläche zwischen WACC und ROIC ab spreadStart */}
                    {spreadRevealed && roicY < waccY && (
                      <rect
                        x={25}
                        y={roicY + (waccY - roicY) * (1 - spreadAnim)}
                        width={710}
                        height={Math.max(0, (waccY - roicY) * spreadAnim)}
                        rx={8}
                        fill={mitAlpha(LONG_GRUEN, 0.14 * spreadAnim)}
                      />
                    )}

                    {/* 6 ROIC Balken bauen sich nacheinander von links nach rechts auf */}
                    {pts.map((p, idx) => {
                      const slotW = 690 / Math.max(1, pts.length)
                      const barW = Math.min(68, slotW * 0.56)
                      const cx = 42 + slotW * (idx + 0.5)
                      const barDelay = idx * 4
                      const barAnim = roicActive
                        ? spring({
                            frame: Math.max(0, frame - (roicAt + barDelay)),
                            fps,
                            config: { damping: 16, mass: 0.8 },
                          })
                        : 0
                      const h = (Math.max(0, p.roicPct) / maxRoicScale) * chartHeight * barAnim
                      const yTop = chartBaseY - h
                      return (
                        <g key={p.year}>
                          <rect
                            x={cx - barW / 2}
                            y={yTop}
                            width={barW}
                            height={h}
                            rx={7}
                            fill={p.roicPct >= cb.waccPct ? mitAlpha(color, 0.88) : mitAlpha(LONG_ROT, 0.7)}
                          />
                          {barAnim > 0.35 && (
                            <text
                              x={cx}
                              y={yTop - 8}
                              textAnchor="middle"
                              fill={LONG_TEXT}
                              fontFamily={LONG_MONO}
                              fontWeight={800}
                              fontSize={16}
                              opacity={barAnim}
                            >
                              {p.roicPct.toFixed(1)}%
                            </text>
                          )}
                          <text
                            x={cx}
                            y={368}
                            textAnchor="middle"
                            fill={LONG_MUTED}
                            fontFamily={LONG_MONO}
                            fontSize={15.5}
                          >
                            {p.year}
                          </text>
                        </g>
                      )
                    })}

                    {/* Gestrichelte WACC-Hurdle-Linie leuchtet bei waccStart auf */}
                    {frame >= waccAt && (
                      <line
                        x1={25}
                        y1={waccY}
                        x2={25 + 710 * waccAnim}
                        y2={waccY}
                        stroke={LONG_ROT}
                        strokeWidth={3}
                        strokeDasharray="8 6"
                      />
                    )}
                  </svg>

                  {/* Optionaler Goodwill Denominator Effect Callout */}
                  {showGoodwillChip && (
                    <div
                      style={{
                        alignSelf: 'flex-start',
                        marginTop: 8,
                        background: mitAlpha(color, 0.14),
                        border: `1px solid ${mitAlpha(color, 0.5)}`,
                        borderRadius: 999,
                        padding: '6px 14px',
                        fontFamily: LONG_MONO,
                        fontSize: 13,
                        fontWeight: 700,
                        color,
                        opacity: gwAnim,
                        transform: `translateY(${((1 - gwAnim) * 10).toFixed(1)}px)`,
                      }}
                    >
                      Goodwill Denominator Effect
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* PHASE 2: Balance Sheet Fortress (Neues Layout: Bars + Dual Gauges) */}
      {/* ================================================================= */}
      {phase === 'balance' && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 28,
            flex: 1,
            opacity: isPhaseTransition ? phaseSpring : 1,
            transform: isPhaseTransition ? `translateY(${((1 - phaseSpring) * 18).toFixed(1)}px)` : 'none',
          }}
        >
          {cards.map(({ key, co, rival, color, idSuffix }) => {
            const cb = co.capitalBalance
            const rivalCb = rival.capitalBalance
            const debtAt = key === 'a' ? sync.debtStartA : sync.debtStartB
            const levAt = key === 'a' ? sync.leverageStartA : sync.leverageStartB
            const covAt = key === 'a' ? sync.coverageStartA : sync.coverageStartB
            const rivalDebtAt = key === 'a' ? sync.debtStartB : sync.debtStartA

            const debtActive = frame >= debtAt
            const rivalTookOver = rivalDebtAt > debtAt && frame >= rivalDebtAt
            const cardFocused = debtActive && !rivalTookOver
            const cardOpacity = !debtActive ? 0.22 : rivalTookOver ? 0.52 : 1

            const debtAnim = debtActive
              ? spring({ frame: frame - debtAt, fps, config: { damping: 18, mass: 0.85 } })
              : 0
            const levAnim =
              frame >= levAt
                ? spring({ frame: frame - levAt, fps, config: { damping: 18, mass: 0.85 } })
                : 0
            const covAnim =
              frame >= covAt
                ? spring({ frame: frame - covAt, fps, config: { damping: 18, mass: 0.85 } })
                : 0

            const debtPct = Math.min(100, Math.max(4, (cb.totalDebtUsdM / maxDebtCash) * 100)) * debtAnim
            const cashPct = Math.min(100, Math.max(4, (cb.cashUsdM / maxDebtCash) * 100)) * debtAnim
            const isNetCash = cb.netDebtUsdM <= 0

            const ndVal = cb.netDebtToEbitda
            const ndColor =
              isNetCash || (ndVal ?? 99) < 1.5
                ? LONG_GRUEN
                : (ndVal ?? 0) <= 3
                  ? '#FBBF24'
                  : LONG_ROT
            const levProgress =
              ndVal == null ? 0.1 : Math.min(1, Math.max(0.12, ndVal / 2.2))

            const covVal = cb.interestCoverage
            const covColor = (covVal ?? 0) >= 8 ? LONG_GRUEN : '#FBBF24'
            const covProgress =
              covVal == null ? 0.2 : Math.min(1, Math.max(0.18, covVal / maxInterestCov))

            const hasLowerLeverage =
              frame >= levAt &&
              frame >= Math.min(sync.leverageStartA, sync.leverageStartB) &&
              ndVal != null &&
              rivalCb.netDebtToEbitda != null &&
              ndVal <= rivalCb.netDebtToEbitda - 0.05

            return (
              <div
                key={co.ticker}
                style={{
                  background: 'rgba(18,18,22,0.92)',
                  border: `1.5px solid ${cardFocused ? color : debtActive ? mitAlpha(color, 0.45) : DUEL_BORDER}`,
                  boxShadow: cardFocused ? `0 0 28px ${mitAlpha(color, 0.16)}` : 'none',
                  borderRadius: 22,
                  padding: '26px 28px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 20,
                  opacity: cardOpacity,
                }}
              >
                {/* Header + Net Debt / Net Cash Badge */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <DuelBrandLogo
                      ticker={co.ticker}
                      companyName={co.companyName}
                      logoUrl={co.logoUrl}
                      color={color}
                      size={28}
                      idSuffix={`${idSuffix}-p2`}
                    />
                    <div>
                      <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: debtActive ? color : LONG_MUTED }}>
                        {co.ticker}
                      </div>
                      <div style={{ fontFamily: LONG_SANS, fontSize: 15, color: LONG_MUTED }}>
                        {co.companyName}
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      opacity: debtActive ? debtAnim : 0,
                      background: mitAlpha(isNetCash ? LONG_GRUEN : color, 0.14),
                      border: `1px solid ${mitAlpha(isNetCash ? LONG_GRUEN : color, 0.55)}`,
                      color: isNetCash ? LONG_GRUEN : LONG_TEXT,
                      fontFamily: LONG_MONO,
                      fontWeight: 800,
                      fontSize: 15,
                      padding: '6px 14px',
                      borderRadius: 999,
                    }}
                  >
                    {isNetCash
                      ? `Net Cash: ${fmtMoneyM(Math.abs(cb.netDebtUsdM), co.currency)}`
                      : `Net Debt: ${fmtMoneyM(cb.netDebtUsdM, co.currency)}`}
                  </div>
                </div>

                {/* Balkenvergleich Total Debt vs Cash */}
                <div
                  style={{
                    background: DUEL_CARD_ELEVATED,
                    border: `1px solid ${DUEL_BORDER}`,
                    borderRadius: 18,
                    padding: '22px 24px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 18,
                    opacity: debtActive ? debtAnim : 0,
                  }}
                >
                  <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 1.5, color: LONG_MUTED }}>
                    DEBT VS. LIQUIDITY POSITION
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 19, color: LONG_TEXT }}>
                        Total Debt
                      </span>
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 28, color: LONG_ROT }}>
                        {fmtMoneyM(cb.totalDebtUsdM, co.currency)}
                      </span>
                    </div>
                    <div style={{ height: 22, borderRadius: 8, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${debtPct}%`, background: LONG_ROT, borderRadius: 8 }} />
                    </div>
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 19, color: LONG_TEXT }}>
                        Cash &amp; Equivalents
                      </span>
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 28, color: LONG_GRUEN }}>
                        {fmtMoneyM(cb.cashUsdM, co.currency)}
                      </span>
                    </div>
                    <div style={{ height: 22, borderRadius: 8, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${cashPct}%`, background: LONG_GRUEN, borderRadius: 8 }} />
                    </div>
                  </div>
                </div>

                {/* Dual SVG Gauges: Leverage (Net Debt / EBITDA) & Interest Coverage */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, flex: 1 }}>
                  <SemiGauge
                    label={isNetCash ? 'NET CASH FORTRESS' : 'NET DEBT / EBITDA'}
                    valueText={isNetCash ? fmtMoneyM(Math.abs(cb.netDebtUsdM), co.currency) : fmtMult(ndVal)}
                    progress={isNetCash ? 0.92 : levProgress}
                    accentColor={ndColor}
                    anim={levAnim}
                    badge={hasLowerLeverage ? '▲ LOWER LEVERAGE' : null}
                    subLabel={isNetCash ? 'Zero Net Leverage' : `${fmtMult(ndVal)} Leverage`}
                  />

                  <SemiGauge
                    label="INTEREST COVERAGE"
                    valueText={covVal != null ? `${covVal.toFixed(1)}x` : '—'}
                    progress={covProgress}
                    accentColor={covColor}
                    anim={covAnim}
                    subLabel={covVal != null && covVal >= 10 ? 'Fortress EBIT Coverage' : 'EBIT / Interest'}
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* PHASE 3: Capital Allocation & Buyback Speed + Fazit / Ch06-Teaser */}
      {/* ================================================================= */}
      {phase === 'allocation' && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
            flex: 1,
            opacity: isPhaseTransition ? phaseSpring : 1,
            transform: isPhaseTransition ? `translateY(${((1 - phaseSpring) * 18).toFixed(1)}px)` : 'none',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28, flex: 1 }}>
            {cards.map(({ key, co, rival, color, idSuffix }) => {
              const cb = co.capitalBalance
              const gp = co.growthProfitability
              const capAt = key === 'a' ? sync.allocCapexStartA : sync.allocCapexStartB
              const divAt = key === 'a' ? sync.allocDivStartA : sync.allocDivStartB
              const buyAt = key === 'a' ? sync.allocBuybackStartA : sync.allocBuybackStartB
              const rivalCapAt = key === 'a' ? sync.allocCapexStartB : sync.allocCapexStartA

              const isFinalSummary = frame >= sync.finalSummaryStart
              const cardAwake = frame >= capAt || isFinalSummary
              const rivalTookOver = rivalCapAt > capAt && frame >= rivalCapAt && !isFinalSummary
              const cardFocused = cardAwake && (!rivalTookOver || isFinalSummary)
              const cardOpacity = isFinalSummary
                ? 1
                : !cardAwake
                  ? 0.24
                  : rivalTookOver
                    ? 0.55
                    : 1

              const capAnim =
                frame >= capAt
                  ? spring({ frame: frame - capAt, fps, config: { damping: 18, mass: 0.85 } })
                  : 0
              const divAnim =
                frame >= divAt
                  ? spring({ frame: frame - divAt, fps, config: { damping: 18, mass: 0.85 } })
                  : 0
              const buyAnim =
                frame >= buyAt
                  ? spring({ frame: frame - buyAt, fps, config: { damping: 18, mass: 0.85 } })
                  : 0

              const myAbsBuy = key === 'a' ? absBuybackA : absBuybackB
              const rivalAbsBuy = key === 'a' ? absBuybackB : absBuybackA
              const buyRatio = rivalAbsBuy > 0.1 ? myAbsBuy / rivalAbsBuy : 1
              const showFasterBadge =
                frame >= Math.max(sync.allocBuybackStartA, sync.allocBuybackStartB) &&
                buyRatio >= 1.3 &&
                myAbsBuy > rivalAbsBuy
              const buyBarPct = (myAbsBuy / maxAbsBuyback) * 100 * buyAnim
              // Dynamisches Fokus-Highlighting auf die zuletzt ausgelöste Kachel (funktioniert auch bei Share-Count-First-Skripten!)
              const latestAllocCue = [
                { id: 'cap' as const, at: capAt },
                { id: 'div' as const, at: divAt },
                { id: 'buy' as const, at: buyAt },
              ]
                .filter((x) => frame >= x.at)
                .sort((x, y) => y.at - x.at)[0]?.id ?? null

              return (
                <div
                  key={co.ticker}
                  style={{
                    background: 'rgba(18,18,22,0.92)',
                    border: `1.5px solid ${cardFocused ? color : cardAwake ? mitAlpha(color, 0.45) : DUEL_BORDER}`,
                    boxShadow: cardFocused ? `0 0 26px ${mitAlpha(color, 0.14)}` : 'none',
                    borderRadius: 22,
                    padding: '22px 26px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 14,
                    opacity: cardOpacity,
                  }}
                >
                  {/* Firmen-Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <DuelBrandLogo
                        ticker={co.ticker}
                        companyName={co.companyName}
                        logoUrl={co.logoUrl}
                        color={color}
                        size={26}
                        idSuffix={`${idSuffix}-p3`}
                      />
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 26, color: cardAwake ? color : LONG_MUTED }}>
                        {co.ticker}
                      </span>
                      <span style={{ fontFamily: LONG_SANS, fontSize: 16, color: LONG_MUTED }}>
                        {co.companyName}
                      </span>
                    </div>
                    <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 1.4, color: LONG_MUTED }}>
                      CAPITAL DEPLOYMENT
                    </span>
                  </div>

                  {/* Kachel 1: CapEx */}
                  <div
                    style={{
                      background: DUEL_CARD_ELEVATED,
                      border: `1px solid ${latestAllocCue === 'cap' ? mitAlpha(color, 0.72) : DUEL_BORDER}`,
                      boxShadow: latestAllocCue === 'cap' ? `0 0 18px ${mitAlpha(color, 0.14)}` : 'none',
                      borderRadius: 16,
                      padding: '16px 20px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      opacity: frame >= capAt ? capAnim : 0,
                      transform: `translateY(${((1 - capAnim) * 12).toFixed(1)}px)`,
                    }}
                  >
                    <div>
                      <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED, letterSpacing: 1.3 }}>
                        CAPEX (TTM REINVESTMENT)
                      </div>
                      <div style={{ fontFamily: LONG_SANS, fontSize: 16.5, color: LONG_MUTED, marginTop: 4 }}>
                        {fmtPct(gp.capexPctOfRev)} of Revenue
                      </div>
                    </div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 38, color: LONG_TEXT }}>
                      {fmtMoneyM(cb.capexTtmM, co.currency)}
                    </div>
                  </div>

                  {/* Kachel 2: Dividend Yield */}
                  <div
                    style={{
                      background: DUEL_CARD_ELEVATED,
                      border: `1px solid ${latestAllocCue === 'div' ? mitAlpha(color, 0.72) : DUEL_BORDER}`,
                      boxShadow: latestAllocCue === 'div' ? `0 0 18px ${mitAlpha(color, 0.14)}` : 'none',
                      borderRadius: 16,
                      padding: '16px 20px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      opacity: frame >= divAt ? divAnim : 0,
                      transform: `translateY(${((1 - divAnim) * 12).toFixed(1)}px)`,
                    }}
                  >
                    <div>
                      <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED, letterSpacing: 1.3 }}>
                        DIVIDEND YIELD
                      </div>
                      <div style={{ fontFamily: LONG_SANS, fontSize: 16.5, color: LONG_MUTED, marginTop: 4 }}>
                        Paid {fmtMoneyM(cb.dividendsPaidTtmM, co.currency)} TTM
                      </div>
                    </div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 38, color }}>
                      {cb.dividendYieldPct != null ? `${cb.dividendYieldPct.toFixed(2)}%` : '0.00%'}
                    </div>
                  </div>

                  {/* Kachel 3: Annual Share Count Δ + Vergleichsbalken */}
                  <div
                    style={{
                      background: DUEL_CARD_ELEVATED,
                      border: `1px solid ${latestAllocCue === 'buy' ? mitAlpha(color, 0.72) : DUEL_BORDER}`,
                      boxShadow: latestAllocCue === 'buy' ? `0 0 18px ${mitAlpha(color, 0.14)}` : 'none',
                      borderRadius: 16,
                      padding: '16px 20px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      opacity: frame >= buyAt ? buyAnim : 0,
                      transform: `translateY(${((1 - buyAnim) * 12).toFixed(1)}px)`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED, letterSpacing: 1.3 }}>
                            ANNUAL SHARE COUNT Δ
                          </span>
                          {showFasterBadge && (
                            <span
                              style={{
                                fontFamily: LONG_MONO,
                                fontSize: 12.5,
                                fontWeight: 800,
                                color: LONG_GRUEN,
                                background: mitAlpha(LONG_GRUEN, 0.14),
                                border: `1px solid ${mitAlpha(LONG_GRUEN, 0.45)}`,
                                borderRadius: 999,
                                padding: '2px 10px',
                              }}
                            >
                              ▲ {buyRatio.toFixed(1)}x FASTER BUYBACKS
                            </span>
                          )}
                        </div>
                        {sync.slowedValuationNoteTarget === key && (
                          <div style={{ fontFamily: LONG_SANS, fontSize: 15, color: LONG_MUTED, marginTop: 4 }}>
                            Slowed by High Valuation
                          </div>
                        )}
                      </div>

                      <div
                        style={{
                          fontFamily: LONG_DISPLAY,
                          fontWeight: 900,
                          fontSize: 38,
                          color: (gp.shareCountCagrPct ?? 0) <= 0 ? LONG_GRUEN : LONG_ROT,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {fmtPct(gp.shareCountCagrPct, 1, true)} / yr
                      </div>
                    </div>

                    <div style={{ height: 14, borderRadius: 7, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
                      <div
                        style={{
                          height: '100%',
                          width: `${Math.min(100, Math.max(4, buyBarPct))}%`,
                          background: (gp.shareCountCagrPct ?? 0) <= 0 ? color : LONG_ROT,
                          borderRadius: 7,
                        }}
                      />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Finales Fazit & Übergang zu Kapitel 6 */}
          {frame >= sync.finalSummaryStart && (
            <div
              style={{
                background: 'rgba(22,22,28,0.96)',
                border: `1.5px solid ${DUEL_BORDER_STRONG}`,
                borderRadius: 18,
                padding: '16px 26px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 20,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
                <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 17, color: spreadLeader.color }}>
                  {spreadLeader.co.ticker}: {spreadLeader.val > 0 ? '+' : ''}
                  {spreadLeader.val.toFixed(1)} pp Value Spread
                </span>
                <span style={{ fontFamily: LONG_MONO, fontSize: 15, color: LONG_MUTED }}>vs.</span>
                <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 17, color: buybackLeader.color }}>
                  {buybackLeader.co.ticker}: {fmtPct(buybackLeader.val, 1, true)} / yr Share Reduction
                </span>
              </div>

              <div
                style={{
                  fontFamily: LONG_MONO,
                  fontSize: 13.5,
                  fontWeight: 800,
                  letterSpacing: 1.6,
                  color: LONG_GRUEN,
                  background: mitAlpha(LONG_GRUEN, 0.14),
                  border: `1px solid ${mitAlpha(LONG_GRUEN, 0.45)}`,
                  borderRadius: 999,
                  padding: '6px 16px',
                  whiteSpace: 'nowrap',
                }}
              >
                NEXT: VALUATION &amp; IMPLIED 5-YEAR RETURN
              </div>
            </div>
          )}
        </div>
      )}
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
