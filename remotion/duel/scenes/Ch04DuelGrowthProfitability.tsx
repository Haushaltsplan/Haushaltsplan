/**
 * Kapitel 4: Growth & Profitability Showdown
 * - Screen 1: 5Y & 10Y Revenue/EPS Compounding + 2Y Consensus (firmengetrennter Voiceover-Reveal)
 * - Screen 2: Margins, FCF Conversion & dynamischer Chart-Wechsel (getrennte Linien & Balken je Firma)
 * - Screen 3: Earnings Quality Audit (firmengetrennte CapEx-, SBC- & Forensic-Aufdeckung + Ch05 Outro)
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { buildProseCompanyNames, condenseForScreen } from '../../../lib/youtube/duel/duel-ch02-sync'
import {
  buildForensicCheckBullets,
  computeCh04SyncPlan,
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
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  duelColorsOf,
  fmtMoneyM,
  fmtPct,
  mitAlpha,
} from '../duel-look'
import { type TimedDuelBeat } from '../duel-timeline'

function shortRivalLabel(co: DuelCompanyData): string {
  const prose = buildProseCompanyNames(co)[0] ?? co.companyName ?? co.ticker
  const tokens = prose
    .trim()
    .split(/\s+/)
    .filter((w) => w.toLowerCase() !== 'the')
  return (tokens[0] || co.ticker).toUpperCase()
}

export function Ch04DuelGrowthProfitability({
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
  const excludeGrossMargin = Boolean(plan.comparison.directives?.excludeGrossMargin)
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB
  const ga = a.growthProfitability
  const gb = b.growthProfitability
  const shortA = shortRivalLabel(a)
  const shortB = shortRivalLabel(b)

  const sync = useMemo(
    () => computeCh04SyncPlan({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const mode = sync.modeAt(frame)

  // Legenden starten in Screen 1 neutral vor erster Firmennennung
  const firstCompanyRevealS1 = Math.min(sync.rev5yA, sync.rev5yB)
  const neutralLegendS1 = mode === 'cagr' && frame < firstCompanyRevealS1

  // Screen 1: 5 Zeilen mit firmengetrenntem Voiceover-Reveal
  const cagrRows = [
    {
      label: '5Y Revenue CAGR',
      va: ga.revCagr5yPct,
      vb: gb.revCagr5yPct,
      revealA: sync.rev5yA,
      revealB: sync.rev5yB,
      group: 'rev' as const,
    },
    {
      label: '10Y Revenue CAGR',
      va: ga.revCagr10yPct,
      vb: gb.revCagr10yPct,
      revealA: sync.rev10yA,
      revealB: sync.rev10yB,
      group: 'rev' as const,
    },
    {
      label: '5Y EPS CAGR',
      va: ga.epsCagr5yPct,
      vb: gb.epsCagr5yPct,
      revealA: sync.eps5yA,
      revealB: sync.eps5yB,
      group: 'eps' as const,
    },
    {
      label: '10Y EPS CAGR',
      va: ga.epsCagr10yPct,
      vb: gb.epsCagr10yPct,
      revealA: sync.eps10yA,
      revealB: sync.eps10yB,
      group: 'eps' as const,
    },
    {
      label: '2Y Consensus Growth',
      va: ga.consensusGrowth2yPct,
      vb: gb.consensusGrowth2yPct,
      revealA: sync.consensusA,
      revealB: sync.consensusB,
      group: 'consensus' as const,
    },
  ]
  const cagrScaleMax = Math.max(
    25,
    ...cagrRows.flatMap((r) => [Math.abs(r.va ?? 0), Math.abs(r.vb ?? 0)]),
  )
  const activeCagrGroup: 'intro' | 'rev' | 'eps' | 'consensus' =
    frame >= Math.min(sync.consensusA, sync.consensusB)
      ? 'consensus'
      : frame >= Math.min(sync.eps5yA, sync.eps5yB)
        ? 'eps'
        : frame >= firstCompanyRevealS1
          ? 'rev'
          : 'intro'
  const cagrIntroOpacity =
    frame < firstCompanyRevealS1
      ? interpolate(
          frame,
          [Math.max(0, firstCompanyRevealS1 - 10), firstCompanyRevealS1],
          [1, 0],
          { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
        )
      : 0

  // Screen 2: Gruppe 1 (Profitabilität) + Gruppe 2 (FCF Margin & Conversion, getrennt je Firma)
  const marginGroup1 = [
    ...(excludeGrossMargin
      ? []
      : [
          {
            label: 'Gross Margin',
            va: ga.grossMarginPct,
            vb: gb.grossMarginPct,
            revealA: sync.opNetMarginA,
            revealB: sync.opNetMarginB,
          },
        ]),
    {
      label: 'Operating Margin',
      va: ga.operatingMarginPct,
      vb: gb.operatingMarginPct,
      revealA: sync.opNetMarginA,
      revealB: sync.opNetMarginB,
    },
    {
      label: 'Net Margin',
      va: ga.netMarginPct,
      vb: gb.netMarginPct,
      revealA: sync.opNetMarginA,
      revealB: sync.opNetMarginB,
    },
  ]
  const marginGroup2 = [
    {
      label: 'FCF Margin',
      va: ga.fcfMarginPct,
      vb: gb.fcfMarginPct,
      revealA: sync.fcfMarginA,
      revealB: sync.fcfMarginB,
    },
    {
      label: 'FCF Conversion (FCF / NI)',
      va: ga.fcfConversionPct,
      vb: gb.fcfConversionPct,
      revealA: sync.fcfConvA,
      revealB: sync.fcfConvB,
    },
  ]
  const group1ScaleMax = Math.max(
    80,
    ...marginGroup1.flatMap((r) => [r.va ?? 0, r.vb ?? 0]),
  )
  const group2ScaleMax = Math.max(
    100,
    ...marginGroup2.flatMap((r) => [r.va ?? 0, r.vb ?? 0]),
  )

  const opGroupStart = Math.min(sync.opNetMarginA, sync.opNetMarginB)
  const showFcfRightPanel = frame >= sync.fcfRightPanelStart
  const fcfPanelAnim = showFcfRightPanel
    ? spring({ frame: frame - sync.fcfRightPanelStart, fps, config: { damping: 18, mass: 0.85 } })
    : 0
  const opRevealA =
    frame >= sync.opNetMarginA
      ? Math.min(1, Math.max(0.03, (frame - sync.opNetMarginA) / 42))
      : 0
  const opRevealB =
    frame >= sync.opNetMarginB
      ? Math.min(1, Math.max(0.03, (frame - sync.opNetMarginB) / 42))
      : 0
  const fcfLineRevealA =
    frame >= sync.fcfMarginA
      ? Math.min(1, Math.max(0.03, (frame - sync.fcfMarginA) / 36))
      : 0
  const fcfLineRevealB =
    frame >= sync.fcfMarginB
      ? Math.min(1, Math.max(0.03, (frame - sync.fcfMarginB) / 36))
      : 0

  // Operating-Margin-Zeitreihe auf gemeinsamer Y-Skala
  const opSeriesA = ga.series.filter((p) => p.operatingMarginPct != null).slice(-8)
  const opSeriesB = gb.series.filter((p) => p.operatingMarginPct != null).slice(-8)
  const opYears = [...new Set([...opSeriesA.map((x) => x.year), ...opSeriesB.map((x) => x.year)])].sort((x, y) => x - y)
  const opVals = [...opSeriesA.map((x) => x.operatingMarginPct!), ...opSeriesB.map((x) => x.operatingMarginPct!)]
  const opLineMax = Math.max(45, ...(opVals.length ? opVals : [30])) * 1.12
  const opLineMin = Math.min(0, ...(opVals.length ? opVals : [0]))

  // FCF-Margin-Zeitreihe
  const fcfSeriesA = ga.series.filter((p) => p.fcfMarginPct != null).slice(-6)
  const fcfSeriesB = gb.series.filter((p) => p.fcfMarginPct != null).slice(-6)
  const fcfYears = [...new Set([...fcfSeriesA.map((x) => x.year), ...fcfSeriesB.map((x) => x.year)])].sort((x, y) => x - y)
  const fcfVals = [...fcfSeriesA.map((x) => x.fcfMarginPct!), ...fcfSeriesB.map((x) => x.fcfMarginPct!)]
  const fcfLineMax = Math.max(40, ...(fcfVals.length ? fcfVals : [30])) * 1.12
  const fcfLineMin = Math.min(0, ...(fcfVals.length ? fcfVals : [0]))

  // Screen 3: Firmengetrennte Stufen
  const capexAnimA =
    frame >= sync.capexStartA
      ? spring({ frame: frame - sync.capexStartA, fps, config: { damping: 18, mass: 0.85 } })
      : 0
  const capexAnimB =
    frame >= sync.capexStartB
      ? spring({ frame: frame - sync.capexStartB, fps, config: { damping: 18, mass: 0.85 } })
      : 0
  const sbcAnimA =
    frame >= sync.sbcStartA
      ? spring({ frame: frame - sync.sbcStartA, fps, config: { damping: 18, mass: 0.85 } })
      : 0
  const sbcAnimB =
    frame >= sync.sbcStartB
      ? spring({ frame: frame - sync.sbcStartB, fps, config: { damping: 18, mass: 0.85 } })
      : 0
  const checkAnimA =
    frame >= sync.forensicCheckStartA
      ? spring({ frame: frame - sync.forensicCheckStartA, fps, config: { damping: 18, mass: 0.85 } })
      : 0
  const checkAnimB =
    frame >= sync.forensicCheckStartB
      ? spring({ frame: frame - sync.forensicCheckStartB, fps, config: { damping: 18, mass: 0.85 } })
      : 0
  const outroAnim =
    frame >= sync.outroTeaserStart
      ? spring({ frame: frame - sync.outroTeaserStart, fps, config: { damping: 16, mass: 0.9 } })
      : 0

  const bulletsA = useMemo(() => buildForensicCheckBullets(ga.oneTimeAnomalyNote), [ga.oneTimeAnomalyNote])
  const bulletsB = useMemo(() => buildForensicCheckBullets(gb.oneTimeAnomalyNote), [gb.oneTimeAnomalyNote])

  const ch04EdgePill = useMemo(() => {
    if (mode === 'cagr') {
      const va = ga.revCagr5yPct
      const vb = gb.revCagr5yPct
      if (va != null && vb != null && Math.abs(va - vb) >= 0.2) {
        const aLeads = va > vb
        return { text: `5Y REV EDGE: ${aLeads ? a.ticker : b.ticker} +${Math.abs(va - vb).toFixed(1)} pp`, color: aLeads ? colorA : colorB }
      }
      return { text: 'COMPOUNDING CHECK', color: colorA }
    }
    if (mode === 'margins') {
      const va = ga.fcfConversionPct
      const vb = gb.fcfConversionPct
      if (showFcfRightPanel && va != null && vb != null && Math.abs(va - vb) >= 1) {
        const aLeads = va > vb
        return { text: `FCF CONV. EDGE: ${aLeads ? a.ticker : b.ticker} +${Math.round(Math.abs(va - vb))} pp`, color: aLeads ? colorA : colorB }
      }
      const oma = ga.operatingMarginPct
      const omb = gb.operatingMarginPct
      if (oma != null && omb != null && Math.abs(oma - omb) >= 0.5) {
        const aLeads = oma > omb
        return { text: `OP. MARGIN EDGE: ${aLeads ? a.ticker : b.ticker} +${Math.abs(oma - omb).toFixed(1)} pp`, color: aLeads ? colorA : colorB }
      }
      return { text: 'PROFITABILITY CHECK', color: colorA }
    }
    return { text: 'FORENSIC QUALITY AUDIT', color: colorB }
  }, [mode, showFcfRightPanel, ga, gb, a.ticker, b.ticker, colorA, colorB])
  const ch04ProgressPct = Math.max(0, Math.min(100, (frame / Math.max(1, durationInFrames)) * 100))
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
        <div style={{ height: '100%', width: `${ch04ProgressPct}%`, background: `linear-gradient(90deg, ${colorA}, ${colorB})`, borderRadius: 2 }} />
      </div>
      {/* Header (ohne "· IDENTICAL SCALE") */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 20 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
              GROWTH &amp; PROFITABILITY SHOWDOWN
            </span>
            <span
              key={ch04EdgePill.text}
              style={{
                fontFamily: LONG_MONO,
                fontSize: 12.5,
                fontWeight: 800,
                letterSpacing: 1.1,
                color: ch04EdgePill.color,
                background: mitAlpha(ch04EdgePill.color, 0.14),
                border: `1px solid ${mitAlpha(ch04EdgePill.color, 0.45)}`,
                borderRadius: 999,
                padding: '3px 11px',
              }}
            >
              {ch04EdgePill.text}
            </span>
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 50, color: LONG_TEXT, marginTop: 4 }}>
            {mode === 'cagr'
              ? '5Y & 10Y Revenue and EPS Compounding'
              : mode === 'margins'
                ? 'Margins, FCF Conversion & Operating Trajectory'
                : 'Earnings Quality: CapEx, SBC & One-Time Checks'}
          </div>
        </div>

        {/* Legende mit SVG-Logos (startet vor erster Nennung in Screen 1 neutral) */}
        <div style={{ display: 'flex', gap: 14 }}>
          <div
            style={{
              background: 'rgba(18,18,22,0.92)',
              border: `1px solid ${neutralLegendS1 ? DUEL_BORDER : mitAlpha(colorA, 0.55)}`,
              borderRadius: 12,
              padding: '8px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              opacity: neutralLegendS1 ? 0.68 : 1,
            }}
          >
            <DuelBrandLogo ticker={a.ticker} companyName={a.companyName} logoUrl={a.logoUrl} color={colorA} size={20} idSuffix="ch04-leg-a" />
            <span
              style={{
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 16,
                color: neutralLegendS1 ? LONG_MUTED : colorA,
              }}
            >
              {a.ticker}
            </span>
          </div>
          <div
            style={{
              background: 'rgba(18,18,22,0.92)',
              border: `1px solid ${neutralLegendS1 ? DUEL_BORDER : mitAlpha(colorB, 0.55)}`,
              borderRadius: 12,
              padding: '8px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              opacity: neutralLegendS1 ? 0.68 : 1,
            }}
          >
            <DuelBrandLogo ticker={b.ticker} companyName={b.companyName} logoUrl={b.logoUrl} color={colorB} size={20} idSuffix="ch04-leg-b" />
            <span
              style={{
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 16,
                color: neutralLegendS1 ? LONG_MUTED : colorB,
              }}
            >
              {b.ticker}
            </span>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* SCREEN 1: 5Y & 10Y Revenue & EPS Compounding (getrennt je Firma)  */}
      {/* ================================================================= */}
      {mode === 'cagr' && (
        <div
          style={{
            background: 'rgba(18,18,22,0.92)',
            border: `1px solid ${DUEL_BORDER}`,
            borderRadius: 22,
            padding: '26px 34px',
            flex: 1,
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-around',
          }}
        >
          {cagrIntroOpacity > 0.01 && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 20,
                opacity: cagrIntroOpacity,
                pointerEvents: 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
                <DuelBrandLogo ticker={a.ticker} companyName={a.companyName} logoUrl={a.logoUrl} color={colorA} size={48} idSuffix="ch04-s1-a" />
                <span style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 3, color: LONG_MUTED }}>VS</span>
                <DuelBrandLogo ticker={b.ticker} companyName={b.companyName} logoUrl={b.logoUrl} color={colorB} size={48} idSuffix="ch04-s1-b" />
              </div>
              <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.8, color: LONG_MUTED }}>
                5Y &amp; 10Y REVENUE · EPS COMPOUNDING · 2Y CONSENSUS
              </div>
            </div>
          )}

          {cagrIntroOpacity <= 0.5 && ga.revCagr5yPct != null && gb.revCagr5yPct != null && Math.abs(ga.revCagr5yPct - gb.revCagr5yPct) >= 0.5 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 18px',
                borderRadius: 12,
                background: mitAlpha(ga.revCagr5yPct >= gb.revCagr5yPct ? colorA : colorB, 0.1),
                border: `1px solid ${mitAlpha(ga.revCagr5yPct >= gb.revCagr5yPct ? colorA : colorB, 0.4)}`,
                marginBottom: 4,
              }}
            >
              <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, letterSpacing: 1.5, color: LONG_MUTED }}>
                5Y COMPOUNDING SPREAD
              </span>
              <span
                style={{
                  fontFamily: LONG_MONO,
                  fontWeight: 900,
                  fontSize: 15,
                  color: ga.revCagr5yPct >= gb.revCagr5yPct ? colorA : colorB,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                ▲ {ga.revCagr5yPct >= gb.revCagr5yPct ? a.ticker : b.ticker} +
                {Math.abs(ga.revCagr5yPct - gb.revCagr5yPct).toFixed(1)} pp 5Y REVENUE LEAD
              </span>
            </div>
          )}

          {cagrRows.map((row) => {
            const firstAt = Math.min(row.revealA, row.revealB)
            const rowRevealed = frame >= firstAt
            const rowAppear = rowRevealed
              ? spring({ frame: frame - firstAt, fps, config: { damping: 18, mass: 0.85 } })
              : 0

            const revealedA = frame >= row.revealA
            const revealedB = frame >= row.revealB
            const animA = revealedA
              ? spring({ frame: frame - row.revealA, fps, config: { damping: 18, mass: 0.85 } })
              : 0
            const animB = revealedB
              ? spring({ frame: frame - row.revealB, fps, config: { damping: 18, mass: 0.85 } })
              : 0

            const wA = revealedA && row.va != null ? (Math.max(0, row.va) / cagrScaleMax) * 100 * animA : 0
            const wB = revealedB && row.vb != null ? (Math.max(0, row.vb) / cagrScaleMax) * 100 * animB : 0

            const isActiveGroup = activeCagrGroup === row.group
            const rowOpacity = !rowRevealed ? 0 : isActiveGroup ? rowAppear : rowAppear * 0.84

            const hasConsensusGap =
              row.group === 'consensus' &&
              row.va != null &&
              row.vb != null &&
              Math.abs(row.va - row.vb) >= 0.3
            const leaderIsA = hasConsensusGap && row.va! > row.vb!
            const showConsensusLead =
              hasConsensusGap && (leaderIsA ? revealedA : revealedB)
            const consensusLeaderShort = leaderIsA ? shortA : shortB

            return (
              <div
                key={row.label}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '320px 1fr 170px',
                  alignItems: 'center',
                  gap: 24,
                  opacity: rowOpacity,
                  transform: `translateY(${((1 - rowAppear) * 14).toFixed(1)}px)`,
                  padding: '10px 14px',
                  borderRadius: 14,
                  background:
                    rowRevealed && isActiveGroup ? 'rgba(243, 241, 236, 0.03)' : 'transparent',
                  borderLeft:
                    rowRevealed && isActiveGroup
                      ? `3px solid ${showConsensusLead ? LONG_GRUEN : 'rgba(243,241,236,0.35)'}`
                      : '3px solid transparent',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 22, color: LONG_TEXT }}>
                    {row.label}
                  </div>
                  {showConsensusLead && (
                    <div
                      style={{
                        alignSelf: 'flex-start',
                        fontFamily: LONG_MONO,
                        fontWeight: 800,
                        fontSize: 13,
                        letterSpacing: 1.3,
                        color: LONG_GRUEN,
                        background: mitAlpha(LONG_GRUEN, 0.14),
                        border: `1px solid ${mitAlpha(LONG_GRUEN, 0.45)}`,
                        borderRadius: 999,
                        padding: '3px 10px',
                      }}
                    >
                      ▲ {consensusLeaderShort} LEAD
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                  <div
                    style={{
                      height: 22,
                      borderRadius: 7,
                      background: revealedA ? 'rgba(243,241,236,0.06)' : 'rgba(243,241,236,0.03)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${wA}%`,
                        background: `linear-gradient(90deg, ${mitAlpha(colorA, 0.72)}, ${colorA})`,
                        boxShadow: revealedA ? `0 0 12px ${mitAlpha(colorA, 0.35)}` : 'none',
                        borderRadius: 7,
                      }}
                    />
                  </div>
                  <div
                    style={{
                      height: 22,
                      borderRadius: 7,
                      background: revealedB ? 'rgba(243,241,236,0.06)' : 'rgba(243,241,236,0.03)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${wB}%`,
                        background: `linear-gradient(90deg, ${mitAlpha(colorB, 0.72)}, ${colorB})`,
                        boxShadow: revealedB ? `0 0 12px ${mitAlpha(colorB, 0.35)}` : 'none',
                        borderRadius: 7,
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                  <span
                    style={{
                      fontFamily: LONG_MONO,
                      fontWeight: 800,
                      fontSize: 21,
                      color: revealedA ? colorA : LONG_MUTED,
                      opacity: revealedA ? 1 : 0.28,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {revealedA && row.va != null ? fmtPct(row.va * animA) : revealedA ? fmtPct(row.va) : '—'}
                  </span>
                  <span
                    style={{
                      fontFamily: LONG_MONO,
                      fontWeight: 800,
                      fontSize: 21,
                      color: revealedB ? colorB : LONG_MUTED,
                      opacity: revealedB ? 1 : 0.28,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {revealedB && row.vb != null ? fmtPct(row.vb * animB) : revealedB ? fmtPct(row.vb) : '—'}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ================================================================= */}
      {/* SCREEN 2: Margins, FCF Conversion & dynamischer Chart-Wechsel     */}
      {/* ================================================================= */}
      {mode === 'margins' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1.08fr 0.92fr', gap: 26, flex: 1 }}>
          {/* Links: Alle Zeilen starten bei 01:00 leer und fahren je Firma separat aus */}
          <div
            style={{
              background: 'rgba(18,18,22,0.92)',
              border: `1px solid ${DUEL_BORDER}`,
              borderRadius: 22,
              padding: '22px 28px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: excludeGrossMargin ? 24 : 16 }}>
              <div
                style={{
                  fontFamily: LONG_MONO,
                  fontSize: 13.5,
                  letterSpacing: 1.6,
                  color: showFcfRightPanel ? LONG_MUTED : LONG_TEXT,
                  opacity: frame >= opGroupStart ? 1 : 0,
                }}
              >
                PROFITABILITY MARGINS
              </div>

              {marginGroup1.map((row) => {
                const firstAt = Math.min(row.revealA, row.revealB)
                const rowRevealed = frame >= firstAt
                const rowAppear = rowRevealed
                  ? spring({ frame: frame - firstAt, fps, config: { damping: 18, mass: 0.85 } })
                  : 0
                const revealedA = frame >= row.revealA
                const revealedB = frame >= row.revealB
                const animA = revealedA
                  ? spring({ frame: frame - row.revealA, fps, config: { damping: 18, mass: 0.85 } })
                  : 0
                const animB = revealedB
                  ? spring({ frame: frame - row.revealB, fps, config: { damping: 18, mass: 0.85 } })
                  : 0

                return (
                  <div
                    key={row.label}
                    style={{
                      opacity: !rowRevealed ? 0 : showFcfRightPanel ? rowAppear * 0.82 : rowAppear,
                      transform: `translateY(${((1 - rowAppear) * 12).toFixed(1)}px)`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 20, color: LONG_TEXT }}>
                        {row.label}
                      </span>
                      <span style={{ fontFamily: LONG_MONO, fontSize: 18.5 }}>
                        <span style={{ color: revealedA ? colorA : LONG_MUTED, fontWeight: 800, opacity: revealedA ? 1 : 0.28 }}>
                          {revealedA ? fmtPct(row.va) : '—'}
                        </span>
                        <span style={{ color: LONG_MUTED }}> vs </span>
                        <span style={{ color: revealedB ? colorB : LONG_MUTED, fontWeight: 800, opacity: revealedB ? 1 : 0.28 }}>
                          {revealedB ? fmtPct(row.vb) : '—'}
                        </span>
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div
                        style={{
                          height: 15,
                          borderRadius: 5,
                          background: revealedA ? 'rgba(243,241,236,0.06)' : 'rgba(243,241,236,0.03)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${revealedA ? Math.min(100, Math.max(0, ((row.va ?? 0) / group1ScaleMax) * 100)) * animA : 0}%`,
                            background: colorA,
                            borderRadius: 5,
                          }}
                        />
                      </div>
                      <div
                        style={{
                          height: 15,
                          borderRadius: 5,
                          background: revealedB ? 'rgba(243,241,236,0.06)' : 'rgba(243,241,236,0.03)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${revealedB ? Math.min(100, Math.max(0, ((row.vb ?? 0) / group1ScaleMax) * 100)) * animB : 0}%`,
                            background: colorB,
                            borderRadius: 5,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            <div
              style={{
                borderTop: `1px solid ${frame >= sync.fcfRightPanelStart ? DUEL_BORDER : 'transparent'}`,
                paddingTop: 18,
                marginTop: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: excludeGrossMargin ? 20 : 14,
              }}
            >
              <div
                style={{
                  fontFamily: LONG_MONO,
                  fontSize: 13.5,
                  letterSpacing: 1.6,
                  color: LONG_GRUEN,
                  opacity: frame >= sync.fcfRightPanelStart ? 1 : 0,
                }}
              >
                FREE CASH FLOW &amp; CONVERSION
              </div>

              {marginGroup2.map((row) => {
                const firstAt = Math.min(row.revealA, row.revealB)
                const rowRevealed = frame >= firstAt
                const rowAppear = rowRevealed
                  ? spring({ frame: frame - firstAt, fps, config: { damping: 18, mass: 0.85 } })
                  : 0
                const revealedA = frame >= row.revealA
                const revealedB = frame >= row.revealB
                const animA = revealedA
                  ? spring({ frame: frame - row.revealA, fps, config: { damping: 18, mass: 0.85 } })
                  : 0
                const animB = revealedB
                  ? spring({ frame: frame - row.revealB, fps, config: { damping: 18, mass: 0.85 } })
                  : 0

                return (
                  <div
                    key={row.label}
                    style={{
                      opacity: rowRevealed ? rowAppear : 0,
                      transform: `translateY(${((1 - rowAppear) * 14).toFixed(1)}px)`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 20, color: LONG_TEXT }}>
                        {row.label}
                      </span>
                      <span style={{ fontFamily: LONG_MONO, fontSize: 18.5 }}>
                        <span style={{ color: revealedA ? colorA : LONG_MUTED, fontWeight: 800, opacity: revealedA ? 1 : 0.28 }}>
                          {revealedA ? fmtPct(row.va) : '—'}
                        </span>
                        <span style={{ color: LONG_MUTED }}> vs </span>
                        <span style={{ color: revealedB ? colorB : LONG_MUTED, fontWeight: 800, opacity: revealedB ? 1 : 0.28 }}>
                          {revealedB ? fmtPct(row.vb) : '—'}
                        </span>
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div
                        style={{
                          height: 15,
                          borderRadius: 5,
                          background: revealedA ? 'rgba(243,241,236,0.06)' : 'rgba(243,241,236,0.03)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${revealedA ? Math.min(100, Math.max(0, ((row.va ?? 0) / group2ScaleMax) * 100)) * animA : 0}%`,
                            background: colorA,
                            borderRadius: 5,
                          }}
                        />
                      </div>
                      <div
                        style={{
                          height: 15,
                          borderRadius: 5,
                          background: revealedB ? 'rgba(243,241,236,0.06)' : 'rgba(243,241,236,0.03)',
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${revealedB ? Math.min(100, Math.max(0, ((row.vb ?? 0) / group2ScaleMax) * 100)) * animB : 0}%`,
                            background: colorB,
                            borderRadius: 5,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Rechts: Operating Margin Trend (getrennte Linien) -> FCF Margin vs. Conversion */}
          <div
            style={{
              background: 'rgba(18,18,22,0.92)',
              border: `1px solid ${showFcfRightPanel ? mitAlpha(LONG_GRUEN, 0.35) : DUEL_BORDER}`,
              borderRadius: 22,
              padding: '24px 26px',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {!showFcfRightPanel ? (
              <>
                <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED, letterSpacing: 1.5, marginBottom: 10 }}>
                  OPERATING MARGIN TREND
                </div>
                <svg width={700} height={600} viewBox="0 0 700 600" style={{ width: '100%', height: '100%' }}>
                  <defs>
                    <clipPath id="ch04-op-clip-a">
                      <rect x={60} y={20} width={630 * opRevealA} height={540} />
                    </clipPath>
                    <clipPath id="ch04-op-clip-b">
                      <rect x={60} y={20} width={630 * opRevealB} height={540} />
                    </clipPath>
                    <linearGradient id="ch04-op-grad-a" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={colorA} stopOpacity="0.22" />
                      <stop offset="100%" stopColor={colorA} stopOpacity="0.0" />
                    </linearGradient>
                    <linearGradient id="ch04-op-grad-b" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={colorB} stopOpacity="0.22" />
                      <stop offset="100%" stopColor={colorB} stopOpacity="0.0" />
                    </linearGradient>
                  </defs>
                  {[0, 0.25, 0.5, 0.75, 1].map((t, idx) => {
                    const v = opLineMin + (opLineMax - opLineMin) * t
                    const yy = 540 - t * 480
                    return (
                      <g key={idx}>
                        <line x1={60} y1={yy} x2={670} y2={yy} stroke={LONG_LINIE} strokeWidth={1.2} />
                        <text x={50} y={yy + 5} textAnchor="end" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={15}>
                          {Math.round(v)}%
                        </text>
                      </g>
                    )
                  })}
                  {opYears.length >= 2 && (
                    <>
                      {opRevealA > 0 && (
                        <g clipPath="url(#ch04-op-clip-a)">
                          {(() => {
                            const coords = opSeriesA.map((p) => {
                              const xi = opYears.indexOf(p.year)
                              return {
                                x: 75 + (xi / Math.max(1, opYears.length - 1)) * 580,
                                y: 540 - ((p.operatingMarginPct! - opLineMin) / Math.max(1, opLineMax - opLineMin)) * 480,
                              }
                            })
                            const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
                            const areaD = coords.length >= 2
                              ? `${lineD} L ${coords[coords.length - 1]!.x.toFixed(1)} 540 L ${coords[0]!.x.toFixed(1)} 540 Z`
                              : ''
                            return (
                              <>
                                {areaD && <path d={areaD} fill="url(#ch04-op-grad-a)" />}
                                <path d={lineD} fill="none" stroke={colorA} strokeWidth={4.5} strokeLinecap="round" />
                              </>
                            )
                          })()}
                        </g>
                      )}
                      {opRevealB > 0 && (
                        <g clipPath="url(#ch04-op-clip-b)">
                          {(() => {
                            const coords = opSeriesB.map((p) => {
                              const xi = opYears.indexOf(p.year)
                              return {
                                x: 75 + (xi / Math.max(1, opYears.length - 1)) * 580,
                                y: 540 - ((p.operatingMarginPct! - opLineMin) / Math.max(1, opLineMax - opLineMin)) * 480,
                              }
                            })
                            const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
                            const areaD = coords.length >= 2
                              ? `${lineD} L ${coords[coords.length - 1]!.x.toFixed(1)} 540 L ${coords[0]!.x.toFixed(1)} 540 Z`
                              : ''
                            return (
                              <>
                                {areaD && <path d={areaD} fill="url(#ch04-op-grad-b)" />}
                                <path d={lineD} fill="none" stroke={colorB} strokeWidth={4.5} strokeLinecap="round" />
                              </>
                            )
                          })()}
                        </g>
                      )}
                      {[
                        { pts: opSeriesA, color: colorA, dy: 14, reveal: opRevealA },
                        { pts: opSeriesB, color: colorB, dy: -10, reveal: opRevealB },
                      ].map(({ pts, color, dy, reveal }, sIdx) => {
                        if (reveal <= 0.85) return null
                        const last = pts[pts.length - 1]
                        if (!last || last.operatingMarginPct == null) return null
                        const xi = opYears.indexOf(last.year)
                        const cx = 75 + (xi / Math.max(1, opYears.length - 1)) * 580
                        const cy = 540 - ((last.operatingMarginPct - opLineMin) / Math.max(1, opLineMax - opLineMin)) * 480
                        return (
                          <g key={sIdx}>
                            <circle cx={cx} cy={cy} r={7} fill={color} />
                            <rect
                              x={cx - 88}
                              y={cy + dy - 16}
                              width={78}
                              height={24}
                              rx={6}
                              fill="rgba(10,10,14,0.88)"
                              stroke={mitAlpha(color, 0.6)}
                              strokeWidth={1}
                            />
                            <text
                              x={cx - 49}
                              y={cy + dy + 1}
                              textAnchor="middle"
                              fill={color}
                              fontFamily={LONG_MONO}
                              fontWeight={800}
                              fontSize={16}
                            >
                              {fmtPct(last.operatingMarginPct)}
                            </text>
                          </g>
                        )
                      })}
                      {opYears.map((yr, idx) => (
                        <text
                          key={yr}
                          x={75 + (idx / Math.max(1, opYears.length - 1)) * 580}
                          y={576}
                          textAnchor="middle"
                          fill={LONG_MUTED}
                          fontFamily={LONG_MONO}
                          fontSize={15}
                        >
                          {yr}
                        </text>
                      ))}
                    </>
                  )}
                </svg>
              </>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  height: '100%',
                  gap: 18,
                  opacity: fcfPanelAnim,
                  transform: `translateY(${((1 - fcfPanelAnim) * 14).toFixed(1)}px)`,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_GRUEN, letterSpacing: 1.5 }}>
                    FCF MARGIN VS. CONVERSION
                  </div>
                  {ga.operatingMarginPct != null &&
                    gb.operatingMarginPct != null &&
                    ga.fcfMarginPct != null &&
                    gb.fcfMarginPct != null ? (
                      <div
                        style={{
                          fontFamily: LONG_MONO,
                          fontSize: 12,
                          fontWeight: 800,
                          color: LONG_TEXT,
                          background: mitAlpha(LONG_GRUEN, 0.14),
                          border: `1px solid ${mitAlpha(LONG_GRUEN, 0.45)}`,
                          borderRadius: 999,
                          padding: '3px 11px',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        OP GAP {Math.abs(ga.operatingMarginPct - gb.operatingMarginPct).toFixed(1)}pp → FCF GAP{' '}
                        {Math.abs(ga.fcfMarginPct - gb.fcfMarginPct).toFixed(1)}pp
                      </div>
                    ) : (
                      <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>
                        CASH REALITY CHECK
                      </div>
                    )}
                </div>

                {/* Top: Zwei Vergleichskarten mit firmengetrennter Freischaltung */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
                  {[
                    {
                      title: 'FCF MARGIN',
                      va: ga.fcfMarginPct,
                      vb: gb.fcfMarginPct,
                      revealA: sync.fcfMarginA,
                      revealB: sync.fcfMarginB,
                      subA: `${a.ticker} FCF / Rev`,
                      subB: `${b.ticker} FCF / Rev`,
                    },
                    {
                      title: 'FCF CONVERSION',
                      va: ga.fcfConversionPct,
                      vb: gb.fcfConversionPct,
                      revealA: sync.fcfConvA,
                      revealB: sync.fcfConvB,
                      subA: `${a.ticker}: $${((ga.fcfConversionPct ?? 0) / 100).toFixed(2)}/$1 NI`,
                      subB: `${b.ticker}: $${((gb.fcfConversionPct ?? 0) / 100).toFixed(2)}/$1 NI`,
                    },
                  ].map((card) => {
                    const revA = frame >= card.revealA
                    const revB = frame >= card.revealB
                    const animA = revA
                      ? spring({ frame: frame - card.revealA, fps, config: { damping: 18, mass: 0.85 } })
                      : 0
                    const animB = revB
                      ? spring({ frame: frame - card.revealB, fps, config: { damping: 18, mass: 0.85 } })
                      : 0
                    const cardVisible = revA || revB
                    const diff =
                      revA && revB && card.va != null && card.vb != null
                        ? Math.abs(card.va - card.vb)
                        : null
                    const leader =
                      revA && revB && card.va != null && card.vb != null && diff != null && diff >= 0.2
                        ? card.va > card.vb
                          ? shortA
                          : shortB
                        : null
                    const localMax = Math.max(100, card.va ?? 0, card.vb ?? 0)
                    return (
                      <div
                        key={card.title}
                        style={{
                          background: DUEL_CARD_ELEVATED,
                          border: `1px solid ${DUEL_BORDER}`,
                          borderRadius: 16,
                          padding: '16px 18px',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          gap: 10,
                          opacity: cardVisible ? 1 : 0.28,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, letterSpacing: 1.2 }}>
                            {card.title}
                          </span>
                          {leader && diff != null && (
                            <span
                              style={{
                                fontFamily: LONG_MONO,
                                fontSize: 12,
                                fontWeight: 800,
                                color: LONG_GRUEN,
                                background: mitAlpha(LONG_GRUEN, 0.14),
                                borderRadius: 999,
                                padding: '2px 8px',
                              }}
                            >
                              ▲ {leader} +{diff.toFixed(1)}pp
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 15.5, marginBottom: 4 }}>
                              <span style={{ color: revA ? colorA : LONG_MUTED, fontWeight: 800 }}>{a.ticker}</span>
                              <span style={{ color: revA ? LONG_TEXT : LONG_MUTED, fontWeight: 800, opacity: revA ? 1 : 0.35 }}>
                                {revA ? fmtPct(card.va) : '—'}
                              </span>
                            </div>
                            <div style={{ height: 12, borderRadius: 6, background: 'rgba(243,241,236,0.07)', overflow: 'hidden' }}>
                              <div
                                style={{
                                  height: '100%',
                                  width: `${revA ? Math.min(100, Math.max(0, ((card.va ?? 0) / localMax) * 100)) * animA : 0}%`,
                                  background: colorA,
                                  borderRadius: 6,
                                }}
                              />
                            </div>
                          </div>

                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 15.5, marginBottom: 4 }}>
                              <span style={{ color: revB ? colorB : LONG_MUTED, fontWeight: 800 }}>{b.ticker}</span>
                              <span style={{ color: revB ? LONG_TEXT : LONG_MUTED, fontWeight: 800, opacity: revB ? 1 : 0.35 }}>
                                {revB ? fmtPct(card.vb) : '—'}
                              </span>
                            </div>
                            <div style={{ height: 12, borderRadius: 6, background: 'rgba(243,241,236,0.07)', overflow: 'hidden' }}>
                              <div
                                style={{
                                  height: '100%',
                                  width: `${revB ? Math.min(100, Math.max(0, ((card.vb ?? 0) / localMax) * 100)) * animB : 0}%`,
                                  background: colorB,
                                  borderRadius: 6,
                                }}
                              />
                            </div>
                          </div>
                        </div>

                        <div style={{ fontFamily: LONG_SANS, fontSize: 14.5, color: LONG_MUTED }}>
                          {[revA ? card.subA : null, revB ? card.subB : null].filter(Boolean).join(' · ') || 'Awaiting company readout'}
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Bottom: Multi-Year FCF Margin Trajectory Sparkline mit getrennten Linien */}
                <div
                  style={{
                    background: DUEL_CARD_ELEVATED,
                    border: `1px solid ${DUEL_BORDER}`,
                    borderRadius: 16,
                    padding: '16px 18px',
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED, letterSpacing: 1.3, marginBottom: 8 }}>
                    MULTI-YEAR FCF MARGIN TRAJECTORY
                  </div>
                  {fcfYears.length >= 2 && fcfSeriesA.length >= 2 && fcfSeriesB.length >= 2 ? (
                    <svg width={640} height={260} viewBox="0 0 640 260" style={{ width: '100%', height: '100%' }}>
                      <defs>
                        <clipPath id="ch04-fcf-clip-a">
                          <rect x={54} y={12} width={570 * fcfLineRevealA} height={225} />
                        </clipPath>
                        <clipPath id="ch04-fcf-clip-b">
                          <rect x={54} y={12} width={570 * fcfLineRevealB} height={225} />
                        </clipPath>
                        <linearGradient id="ch04-fcf-grad-a" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={colorA} stopOpacity="0.22" />
                          <stop offset="100%" stopColor={colorA} stopOpacity="0.0" />
                        </linearGradient>
                        <linearGradient id="ch04-fcf-grad-b" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={colorB} stopOpacity="0.22" />
                          <stop offset="100%" stopColor={colorB} stopOpacity="0.0" />
                        </linearGradient>
                      </defs>
                      {[0, 0.5, 1].map((t, idx) => {
                        const v = fcfLineMin + (fcfLineMax - fcfLineMin) * t
                        const yy = 216 - t * 184
                        return (
                          <g key={idx}>
                            <line x1={54} y1={yy} x2={610} y2={yy} stroke={LONG_LINIE} strokeWidth={1.1} />
                            <text x={46} y={yy + 5} textAnchor="end" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={13.5}>
                              {Math.round(v)}%
                            </text>
                          </g>
                        )
                      })}
                      {fcfLineRevealA > 0 && (
                        <g clipPath="url(#ch04-fcf-clip-a)">
                          {(() => {
                            const coords = fcfSeriesA.map((p) => {
                              const xi = fcfYears.indexOf(p.year)
                              return {
                                x: 68 + (xi / Math.max(1, fcfYears.length - 1)) * 524,
                                y: 216 - ((p.fcfMarginPct! - fcfLineMin) / Math.max(1, fcfLineMax - fcfLineMin)) * 184,
                              }
                            })
                            const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
                            const areaD = coords.length >= 2
                              ? `${lineD} L ${coords[coords.length - 1]!.x.toFixed(1)} 216 L ${coords[0]!.x.toFixed(1)} 216 Z`
                              : ''
                            return (
                              <>
                                {areaD && <path d={areaD} fill="url(#ch04-fcf-grad-a)" />}
                                <path d={lineD} fill="none" stroke={colorA} strokeWidth={4} strokeLinecap="round" />
                                {fcfLineRevealA > 0.85 && coords.length > 0 && (
                                  <circle cx={coords[coords.length - 1]!.x} cy={coords[coords.length - 1]!.y} r={5.5} fill={colorA} />
                                )}
                              </>
                            )
                          })()}
                        </g>
                      )}
                      {fcfLineRevealB > 0 && (
                        <g clipPath="url(#ch04-fcf-clip-b)">
                          {(() => {
                            const coords = fcfSeriesB.map((p) => {
                              const xi = fcfYears.indexOf(p.year)
                              return {
                                x: 68 + (xi / Math.max(1, fcfYears.length - 1)) * 524,
                                y: 216 - ((p.fcfMarginPct! - fcfLineMin) / Math.max(1, fcfLineMax - fcfLineMin)) * 184,
                              }
                            })
                            const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
                            const areaD = coords.length >= 2
                              ? `${lineD} L ${coords[coords.length - 1]!.x.toFixed(1)} 216 L ${coords[0]!.x.toFixed(1)} 216 Z`
                              : ''
                            return (
                              <>
                                {areaD && <path d={areaD} fill="url(#ch04-fcf-grad-b)" />}
                                <path d={lineD} fill="none" stroke={colorB} strokeWidth={4} strokeLinecap="round" />
                                {fcfLineRevealB > 0.85 && coords.length > 0 && (
                                  <circle cx={coords[coords.length - 1]!.x} cy={coords[coords.length - 1]!.y} r={5.5} fill={colorB} />
                                )}
                              </>
                            )
                          })()}
                        </g>
                      )}
                      {fcfYears.map((yr, idx) => (
                        <text
                          key={yr}
                          x={68 + (idx / Math.max(1, fcfYears.length - 1)) * 524}
                          y={248}
                          textAnchor="middle"
                          fill={LONG_MUTED}
                          fontFamily={LONG_MONO}
                          fontSize={13.5}
                        >
                          {yr}
                        </text>
                      ))}
                    </svg>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, flex: 1, alignItems: 'center' }}>
                      {[
                        { co: a, gp: ga, color: colorA, rev: frame >= sync.fcfMarginA },
                        { co: b, gp: gb, color: colorB, rev: frame >= sync.fcfMarginB },
                      ].map(({ co, gp, color, rev }) => (
                        <div
                          key={co.ticker}
                          style={{
                            borderLeft: `3px solid ${rev ? color : LONG_MUTED}`,
                            paddingLeft: 14,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 4,
                            opacity: rev ? 1 : 0.25,
                          }}
                        >
                          <div style={{ fontFamily: LONG_MONO, fontSize: 13, fontWeight: 800, color: rev ? color : LONG_MUTED }}>
                            {co.ticker}
                          </div>
                          <div style={{ fontFamily: LONG_DISPLAY, fontSize: 28, fontWeight: 800, color: LONG_TEXT }}>
                            {rev ? `${fmtPct(gp.fcfMarginPct)} FCF Margin` : '—'}
                          </div>
                          <div style={{ fontFamily: LONG_SANS, fontSize: 14, color: LONG_MUTED }}>
                            {rev ? `Converts ${fmtPct(gp.fcfConversionPct, 0)} of GAAP earnings into free cash flow.` : 'Awaiting margin cue'}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SCREEN 3: Earnings Quality (getrennte Karten/Boxen je Firma)      */}
      {/* ================================================================= */}
      {mode === 'forensic' && (
        <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 28,
              flex: 1,
              opacity: 1 - outroAnim * 0.84,
            }}
          >
            {[
              {
                co: a,
                gp: ga,
                color: colorA,
                bullets: bulletsA,
                capexRevealed: frame >= sync.capexStartA,
                capexAnim: capexAnimA,
                sbcRevealed: frame >= sync.sbcStartA,
                sbcAnim: sbcAnimA,
                checkRevealed: frame >= sync.forensicCheckStartA,
                checkAnim: checkAnimA,
                capexAt: sync.capexStartA,
                sbcAt: sync.sbcStartA,
                checkAt: sync.forensicCheckStartA,
                rivalCheckAt: sync.forensicCheckStartB,
                idSuffix: 'ch04-f-a',
              },
              {
                co: b,
                gp: gb,
                color: colorB,
                bullets: bulletsB,
                capexRevealed: frame >= sync.capexStartB,
                capexAnim: capexAnimB,
                sbcRevealed: frame >= sync.sbcStartB,
                sbcAnim: sbcAnimB,
                checkRevealed: frame >= sync.forensicCheckStartB,
                checkAnim: checkAnimB,
                capexAt: sync.capexStartB,
                sbcAt: sync.sbcStartB,
                checkAt: sync.forensicCheckStartB,
                rivalCheckAt: sync.forensicCheckStartA,
                idSuffix: 'ch04-f-b',
              },
            ].map(({
              co,
              gp,
              color,
              bullets,
              capexRevealed,
              capexAnim,
              sbcRevealed,
              sbcAnim,
              checkRevealed,
              checkAnim,
              capexAt,
              sbcAt,
              checkAt,
              rivalCheckAt,
              idSuffix,
            }) => {
              const cardAwake = capexRevealed || sbcRevealed || checkRevealed
              const capexActiveNow = frame >= capexAt && frame < Math.min(sync.sbcStartA, sync.sbcStartB) && (
                (capexAt <= (co === a ? sync.capexStartB : sync.capexStartA) && frame < (co === a ? sync.capexStartB : sync.capexStartA)) ||
                capexAt > (co === a ? sync.capexStartB : sync.capexStartA)
              )
              const sbcActiveNow = frame >= sbcAt && frame < Math.min(sync.forensicCheckStartA, sync.forensicCheckStartB) && (
                (sbcAt <= (co === a ? sync.sbcStartB : sync.sbcStartA) && frame < (co === a ? sync.sbcStartB : sync.sbcStartA)) ||
                sbcAt > (co === a ? sync.sbcStartB : sync.sbcStartA)
              )
              const checkActiveNow =
                checkRevealed &&
                frame < sync.outroTeaserStart &&
                (checkAt >= rivalCheckAt || frame < rivalCheckAt)

              // Abgedimmter Startzustand bei 01:40; sanftes Abdunkeln bei One-Time-Fokus des Rivalen
              let cardOpacity = cardAwake ? 1 : 0.22
              if (
                frame < sync.outroTeaserStart &&
                (frame >= sync.forensicCheckStartA || frame >= sync.forensicCheckStartB) &&
                !checkActiveNow
              ) {
                cardOpacity = 0.58
              }

              const hasBorderGlow = capexActiveNow || sbcActiveNow || checkActiveNow
              const dollarCapex = fmtMoneyM(co.capitalBalance.capexTtmM, co.currency)
              const hasSbcPct = gp.sbcPctOfRev != null

              return (
                <div
                  key={co.ticker}
                  style={{
                    background: 'rgba(18,18,22,0.92)',
                    border: `1.5px solid ${
                      hasBorderGlow ? color : cardAwake ? mitAlpha(color, 0.45) : DUEL_BORDER
                    }`,
                    boxShadow: hasBorderGlow
                      ? `0 0 28px ${mitAlpha(color, 0.16)}`
                      : 'none',
                    borderRadius: 22,
                    padding: '26px 28px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 18,
                    opacity: cardOpacity,
                  }}
                >
                  <div>
                    {/* Header mit Brand Logo */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: 18,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                        <DuelBrandLogo
                          ticker={co.ticker}
                          companyName={co.companyName}
                          logoUrl={co.logoUrl}
                          color={color}
                          size={30}
                          idSuffix={idSuffix}
                        />
                        <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: cardAwake ? color : LONG_MUTED }}>
                          {co.ticker} · {shortRivalLabel(co)}
                        </div>
                      </div>
                      <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.4, color: LONG_MUTED }}>
                        EARNINGS QUALITY
                      </div>
                    </div>

                    {/* KPI-Kacheln: Step 1 (CapEx) & Step 2 (SBC / Share Count) jeweils firmengetrennt */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                      <div
                        style={{
                          background: DUEL_CARD_ELEVATED,
                          borderRadius: 16,
                          padding: '16px 20px',
                          border: `1px solid ${capexActiveNow ? mitAlpha(color, 0.65) : DUEL_BORDER}`,
                          opacity: capexRevealed ? capexAnim : 0,
                          transform: `translateY(${((1 - capexAnim) * 14).toFixed(1)}px)`,
                        }}
                      >
                        <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, letterSpacing: 1 }}>
                          CAPEX % OF REV / DOLLAR CAPEX
                        </div>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 6 }}>
                          <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 38, color: LONG_TEXT }}>
                            {fmtPct(gp.capexPctOfRev)}
                          </span>
                          <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 20, color }}>
                            {dollarCapex}
                          </span>
                        </div>
                        <div
                          style={{
                            fontFamily: LONG_MONO,
                            fontSize: 14.5,
                            color: (gp.capexYoYPct ?? 0) > 25 ? LONG_ROT : LONG_MUTED,
                            marginTop: 6,
                          }}
                        >
                          {gp.capexYoYPct != null
                            ? `TTM CapEx · YoY: ${fmtPct(gp.capexYoYPct, 1, true)}`
                            : 'TTM Capital Expenditures'}
                        </div>
                      </div>

                      <div
                        style={{
                          background: DUEL_CARD_ELEVATED,
                          borderRadius: 16,
                          padding: '16px 20px',
                          border: `1px solid ${sbcActiveNow ? mitAlpha(color, 0.65) : DUEL_BORDER}`,
                          opacity: sbcRevealed ? sbcAnim : 0,
                          transform: `translateY(${((1 - sbcAnim) * 14).toFixed(1)}px)`,
                        }}
                      >
                        <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, letterSpacing: 1 }}>
                          SBC % REV / SHARE COUNT
                        </div>
                        {hasSbcPct ? (
                          <>
                            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 38, color: LONG_TEXT, marginTop: 6 }}>
                              {fmtPct(gp.sbcPctOfRev)}
                            </div>
                            <div
                              style={{
                                fontFamily: LONG_MONO,
                                fontWeight: 700,
                                fontSize: 14.5,
                                color: (gp.shareCountCagrPct ?? 0) <= 0 ? LONG_GRUEN : LONG_ROT,
                                marginTop: 6,
                              }}
                            >
                              Net Share Δ: {fmtPct(gp.shareCountCagrPct, 1, true)}/yr
                            </div>
                          </>
                        ) : (
                          <>
                            <div
                              style={{
                                fontFamily: LONG_DISPLAY,
                                fontWeight: 800,
                                fontSize: 38,
                                color: (gp.shareCountCagrPct ?? 0) <= 0 ? LONG_GRUEN : LONG_ROT,
                                marginTop: 6,
                              }}
                            >
                              {fmtPct(gp.shareCountCagrPct, 1, true)}/yr
                            </div>
                            <div style={{ fontFamily: LONG_MONO, fontSize: 14.5, color: LONG_MUTED, marginTop: 6 }}>
                              Net Share Δ (Buybacks vs. SBC)
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Step 3: ONE-TIME & REPORTING CHECKS (ohne doppeltes Zitat, größere Bullets) */}
                  <div
                    style={{
                      background: DUEL_CARD_ELEVATED,
                      borderLeft: `4px solid ${color}`,
                      borderRadius: 16,
                      padding: '20px 24px',
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      opacity: checkRevealed ? checkAnim : 0,
                      transform: `translateY(${((1 - checkAnim) * 18).toFixed(1)}px)`,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 14,
                      }}
                    >
                      <span style={{ fontFamily: LONG_MONO, fontSize: 14, fontWeight: 800, color, letterSpacing: 1.4 }}>
                        ONE-TIME &amp; REPORTING CHECKS
                      </span>
                      {gp.anomalySourceLabel && (
                        <span style={{ fontFamily: LONG_MONO, fontSize: 12.5, color: LONG_MUTED }}>
                          {gp.anomalySourceLabel}
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {bullets.map((bullet, idx) => (
                        <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: 999,
                              background: color,
                              marginTop: 10,
                              flexShrink: 0,
                            }}
                          />
                          <div style={{ fontFamily: LONG_SANS, fontSize: 21, color: LONG_TEXT, lineHeight: 1.4 }}>
                            {condenseForScreen(bullet, 120)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* CapEx Trade-Off Callout Banner (verhindert 23s Stillstand zwischen CapEx-Reveal & SBC-Start) */}
          {sync.capexTradeoffFrame != null &&
            frame >= sync.capexTradeoffFrame &&
            frame < sync.sbcStart &&
            sync.capexTradeoffText && (() => {
              const tAnim = spring({
                frame: Math.max(0, frame - sync.capexTradeoffFrame),
                fps,
                config: { damping: 16, mass: 0.85 },
              })
              const capA = ga.capexPctOfRev
              const capB = gb.capexPctOfRev
              const hasRatio = capA != null && capB != null && Math.min(capA, capB) > 0.1
              const ratioLabel = hasRatio
                ? `${a.ticker} ${capA.toFixed(1)}% vs ${b.ticker} ${capB.toFixed(1)}% · ${(Math.max(capA, capB) / Math.min(capA, capB)).toFixed(1)}× CAPEX RATIO`
                : 'CAPITAL INTENSITY TRADE-OFF'
              return (
                <div
                  style={{
                    marginTop: 14,
                    background: 'rgba(22,22,28,0.95)',
                    border: `1.5px solid ${mitAlpha(colorA, 0.5)}`,
                    borderLeft: `5px solid ${colorA}`,
                    borderRadius: 16,
                    padding: '16px 26px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 24,
                    opacity: tAnim,
                    transform: `translateY(${((1 - tAnim) * 14).toFixed(1)}px)`,
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                    <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 12.5, letterSpacing: 1.5, color: colorA }}>
                      {ratioLabel}
                    </span>
                    <span style={{ fontFamily: LONG_SANS, fontSize: 19, color: LONG_TEXT, lineHeight: 1.32 }}>
                      {condenseForScreen(sync.capexTradeoffText, 125)}
                    </span>
                  </div>
                </div>
              )
            })()}

          {/* Step 4: Outro-Teaser für Kapitel 5 (Balance Sheet & Capital Efficiency) */}
          {frame >= sync.outroTeaserStart && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
                opacity: outroAnim,
                transform: `translateY(${((1 - outroAnim) * 20).toFixed(1)}px)`,
              }}
            >
              <div
                style={{
                  width: '100%',
                  maxWidth: 1180,
                  background: 'rgba(22,22,28,0.96)',
                  border: `1.5px solid ${DUEL_BORDER_STRONG}`,
                  boxShadow: '0 24px 64px rgba(0, 0, 0, 0.55)',
                  borderRadius: 24,
                  padding: '42px 48px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  gap: 20,
                }}
              >
                <div
                  style={{
                    fontFamily: LONG_MONO,
                    fontSize: 14.5,
                    fontWeight: 800,
                    letterSpacing: 2.6,
                    color: LONG_GRUEN,
                    background: mitAlpha(LONG_GRUEN, 0.14),
                    border: `1px solid ${mitAlpha(LONG_GRUEN, 0.45)}`,
                    borderRadius: 999,
                    padding: '6px 18px',
                  }}
                >
                  NEXT · CHAPTER 05
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
                  <DuelBrandLogo ticker={a.ticker} companyName={a.companyName} logoUrl={a.logoUrl} color={colorA} size={42} idSuffix="ch04-out-a" />
                  <span style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>VS</span>
                  <DuelBrandLogo ticker={b.ticker} companyName={b.companyName} logoUrl={b.logoUrl} color={colorB} size={42} idSuffix="ch04-out-b" />
                </div>

                <div style={{ fontFamily: LONG_SERIF, fontSize: 44, color: LONG_TEXT, lineHeight: 1.15 }}>
                  Balance Sheet &amp; Capital Efficiency
                </div>

                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                  {['ROIC vs. WACC Spread', 'Net Debt & Liquidity', 'Buybacks & Dividends'].map((pill) => (
                    <span
                      key={pill}
                      style={{
                        fontFamily: LONG_MONO,
                        fontSize: 14,
                        color: LONG_TEXT,
                        background: 'rgba(243, 241, 236, 0.06)',
                        border: `1px solid ${DUEL_BORDER}`,
                        borderRadius: 999,
                        padding: '6px 14px',
                      }}
                    >
                      {pill}
                    </span>
                  ))}
                </div>

                <div
                  style={{
                    fontFamily: LONG_SANS,
                    fontSize: 21,
                    color: LONG_MUTED,
                    lineHeight: 1.45,
                    maxWidth: 920,
                    marginTop: 4,
                  }}
                >
                  {sync.outroTeaserText ||
                    'Generating pristine cash margins is only half the equation — next we test how efficiently both compound capital.'}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
