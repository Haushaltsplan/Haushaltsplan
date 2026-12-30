/**
 * Kapitel 6: Valuation & 5-Year Return Corridor
 * - Einheitliche horizontale Skala für Ticker A & Ticker B (absoluter Multiple-Vergleich auf einen Blick)
 * - Voiceover-synchroner Aufbau: Leerstart -> P/E A -> P/E B -> EV/EBITDA Reset/A/B -> Trade-Off -> Implied 5Y Base/Bull -> Ch07 Teaser
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { condenseForScreen } from '../../../lib/youtube/duel/duel-ch02-sync'
import { computeCh06SyncPlan } from '../../../lib/youtube/duel/duel-scene-sync'
import type { DuelValuationBand, DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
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
  fmtMult,
  fmtPct,
  mitAlpha,
} from '../duel-look'
import { activeDuelBeatAt, type TimedDuelBeat } from '../duel-timeline'

const CLEAN_MULT_STEPS = [2, 4, 5, 10, 20, 25, 50] as const

function computeSharedMultipleScale(
  bandA: DuelValuationBand,
  bandB: DuelValuationBand,
): { minV: number; maxV: number; ticks: number[] } {
  const vals = [
    bandA.current,
    bandA.tenYearMedian,
    bandA.p25,
    bandA.p75,
    ...bandA.series.map((s) => s.value),
    bandB.current,
    bandB.tenYearMedian,
    bandB.p25,
    bandB.p75,
    ...bandB.series.map((s) => s.value),
  ].filter((v): v is number => v != null && Number.isFinite(v) && v > 0)

  const lo = vals.length ? Math.max(2, Math.min(...vals) * 0.88) : 14
  const hi = vals.length ? Math.max(...vals) * 1.1 : 45

  for (const step of CLEAN_MULT_STEPS) {
    const start = Math.max(0, Math.floor(lo / step) * step)
    const end = Math.ceil(hi / step) * step
    const count = Math.round((end - start) / step) + 1
    if (count >= 4 && count <= 7) {
      const ticks: number[] = []
      for (let v = start; v <= end + 0.001; v += step) ticks.push(Math.round(v))
      return { minV: start, maxV: end, ticks }
    }
  }
  return {
    minV: Math.floor(lo),
    maxV: Math.ceil(hi),
    ticks: [Math.round(lo), Math.round((lo + hi) / 2), Math.round(hi)],
  }
}

function computeOwnMultipleScale(band: DuelValuationBand): { minV: number; maxV: number; ticks: number[] } {
  const vals = [
    band.current,
    band.tenYearMedian,
    band.p25,
    band.p75,
    ...band.series.map((s) => s.value),
  ].filter((v): v is number => v != null && Number.isFinite(v) && v > 0)
  const lo = vals.length ? Math.max(1, Math.min(...vals) * 0.82) : 4
  const hi = vals.length ? Math.max(...vals) * 1.15 : 20
  for (const step of [1, 2, 4, 5, 10, 20, 25, 50] as const) {
    const start = Math.max(0, Math.floor(lo / step) * step)
    const end = Math.ceil(hi / step) * step
    const count = Math.round((end - start) / step) + 1
    if (count >= 4 && count <= 7) {
      const ticks: number[] = []
      for (let v = start; v <= end + 0.001; v += step) ticks.push(Math.round(v))
      return { minV: start, maxV: end, ticks }
    }
  }
  return {
    minV: Math.floor(lo),
    maxV: Math.ceil(hi),
    ticks: [Math.round(lo), Math.round((lo + hi) / 2), Math.round(hi)],
  }
}

function StackedCorridorRow({
  ticker,
  companyName,
  logoUrl,
  color,
  band,
  sharedMinV,
  sharedMaxV,
  sharedTicks,
  ownScaleBadge,
  companionLabel,
  companionValue,
  medAt,
  curAt,
  badgeAt,
  focused,
  dimmed,
  idSuffix,
}: {
  ticker: string
  companyName: string
  logoUrl?: string | null
  color: string
  band: DuelValuationBand
  sharedMinV: number
  sharedMaxV: number
  sharedTicks: number[]
  ownScaleBadge?: boolean
  companionLabel?: string
  companionValue?: string | null
  medAt: number
  curAt: number
  badgeAt: number
  focused: boolean
  dimmed: boolean
  idSuffix: string
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()

  const medRevealed = frame >= medAt
  const curRevealed = frame >= curAt
  const badgeRevealed = frame >= badgeAt

  const medAnim = medRevealed
    ? spring({ frame: frame - medAt, fps, config: { damping: 18, mass: 0.85 } })
    : 0
  const curAnim = curRevealed
    ? spring({ frame: frame - curAt, fps, config: { damping: 16, mass: 0.8 } })
    : 0
  const badgeAnim = badgeRevealed
    ? spring({ frame: frame - badgeAt, fps, config: { damping: 16, mass: 0.8 } })
    : 0

  const span = Math.max(1, sharedMaxV - sharedMinV)
  const pctPos = (v: number) => Math.max(2, Math.min(98, ((v - sharedMinV) / span) * 100))

  const medPct = band.tenYearMedian != null ? pctPos(band.tenYearMedian) : 50
  const p25Pct = band.p25 != null ? pctPos(band.p25) : Math.max(10, medPct - 14)
  const p75Pct = band.p75 != null ? pctPos(band.p75) : Math.min(90, medPct + 14)
  const targetCurPct = band.current != null ? pctPos(band.current) : medPct
  const dotPct = curRevealed
    ? interpolate(curAnim, [0, 1], [medPct, targetCurPct])
    : medPct
  const discounted = band.isDiscounted === true

  const rowOpacity = !medRevealed ? 0.22 : dimmed ? 0.56 : 1

  return (
    <div
      style={{
        background: 'rgba(18,18,22,0.92)',
        border: `1.5px solid ${
          focused ? color : medRevealed ? mitAlpha(color, 0.45) : DUEL_BORDER
        }`,
        boxShadow: focused ? `0 0 26px ${mitAlpha(color, 0.14)}` : 'none',
        borderRadius: 20,
        padding: '18px 28px',
        opacity: rowOpacity,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <DuelBrandLogo ticker={ticker} companyName={companyName} logoUrl={logoUrl} color={color} size={28} idSuffix={idSuffix} />
          <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: medRevealed ? color : LONG_MUTED }}>
            {ticker}
          </span>
          <span style={{ fontFamily: LONG_SANS, fontSize: 17, color: LONG_MUTED }}>{companyName}</span>
          {ownScaleBadge && (
            <span
              style={{
                fontFamily: LONG_MONO,
                fontWeight: 700,
                fontSize: 11.5,
                letterSpacing: 1,
                color: LONG_MUTED,
                background: 'rgba(243,241,236,0.06)',
                border: `1px solid ${DUEL_BORDER}`,
                borderRadius: 999,
                padding: '2px 9px',
                whiteSpace: 'nowrap',
              }}
            >
              OWN 10Y SCALE
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          {companionLabel && companionValue && curRevealed && (
            <span
              style={{
                fontFamily: LONG_MONO,
                fontWeight: 700,
                fontSize: 13.5,
                color: LONG_TEXT,
                background: 'rgba(243,241,236,0.06)',
                border: `1px solid ${DUEL_BORDER}`,
                borderRadius: 999,
                padding: '4px 11px',
                whiteSpace: 'nowrap',
              }}
            >
              {companionLabel} {companionValue}
            </span>
          )}
          <span style={{ fontFamily: LONG_MONO, fontSize: 16.5, color: LONG_MUTED }}>
            10Y Median:{' '}
            <strong style={{ color: medRevealed ? LONG_TEXT : LONG_MUTED }}>
              {medRevealed ? fmtMult(band.tenYearMedian) : '—'}
            </strong>
          </span>
          <span style={{ fontFamily: LONG_MONO, fontSize: 16.5, color: LONG_MUTED }}>
            Current:{' '}
            <strong style={{ color: curRevealed ? color : LONG_MUTED, fontSize: 23 }}>
              {curRevealed ? fmtMult(band.current) : '—'}
            </strong>
          </span>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 15,
              color: discounted ? LONG_GRUEN : LONG_ROT,
              background: mitAlpha(discounted ? LONG_GRUEN : LONG_ROT, 0.14),
              border: `1px solid ${discounted ? LONG_GRUEN : LONG_ROT}`,
              padding: '5px 13px',
              borderRadius: 999,
              opacity: badgeRevealed ? badgeAnim : 0,
              transform: `scale(${badgeRevealed ? 0.9 + 0.1 * badgeAnim : 0.9})`,
            }}
          >
            {band.deltaVsMedianPct != null ? `${fmtPct(band.deltaVsMedianPct, 1, true)} vs 10Y Med` : 'N/A'}
          </span>
        </div>
      </div>

      {/* Horizontaler Valuation-Corridor-Balken auf gemeinsamer Skala */}
      <div style={{ position: 'relative', height: 96, marginTop: 10 }}>
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 30,
            height: 20,
            borderRadius: 10,
            background: 'rgba(243,241,236,0.05)',
            overflow: 'hidden',
            display: 'flex',
          }}
        >
          {medRevealed && (
            <>
              <div style={{ width: `${medPct}%`, background: mitAlpha(LONG_GRUEN, 0.16 * medAnim) }} />
              <div style={{ flex: 1, background: mitAlpha(LONG_ROT, 0.16 * medAnim) }} />
            </>
          )}
        </div>

        {/* IQR P25–P75 Band */}
        {medRevealed && (
          <div
            style={{
              position: 'absolute',
              left: `${p25Pct}%`,
              width: `${Math.max(3, p75Pct - p25Pct) * medAnim}%`,
              top: 32,
              height: 16,
              borderRadius: 8,
              background: mitAlpha(color, 0.28),
              border: `1px solid ${mitAlpha(color, 0.55)}`,
            }}
          />
        )}

        {/* 10Y Median Marker */}
        {medRevealed && (
          <>
            <div
              style={{
                position: 'absolute',
                left: `${medPct}%`,
                top: 20,
                width: 3,
                height: 40 * medAnim,
                background: LONG_TEXT,
                transform: 'translateX(-1.5px)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: `${medPct}%`,
                top: 62,
                transform: 'translateX(-50%)',
                fontFamily: LONG_MONO,
                fontSize: 14,
                fontWeight: 700,
                color: LONG_TEXT,
                opacity: medAnim,
                whiteSpace: 'nowrap',
              }}
            >
              MED {fmtMult(band.tenYearMedian)}
            </div>
          </>
        )}

        {/* Gemeinsame Achsen-Ticks ganz unten */}
        {sharedTicks.map((tv) => (
          <div
            key={tv}
            style={{
              position: 'absolute',
              left: `${pctPos(tv)}%`,
              top: 80,
              transform: 'translateX(-50%)',
              fontFamily: LONG_MONO,
              fontSize: 13.5,
              color: LONG_MUTED,
              opacity: 0.72,
            }}
          >
            {tv}x
          </div>
        ))}

        {/* Aktueller Punkt + Floating-Callout-Pill (gleitet vom Median auf Current ab curAt, weicht MED sauber aus) */}
        {curRevealed && (() => {
          const tooCloseToMed = Math.abs(dotPct - medPct) < 12
          const pillLeftPct = tooCloseToMed
            ? dotPct < medPct
              ? Math.max(8, dotPct - 6)
              : Math.min(92, dotPct + 6)
            : Math.max(8, Math.min(92, dotPct))
          return (
            <>
              <div
                style={{
                  position: 'absolute',
                  left: `${pillLeftPct}%`,
                  top: -2,
                  transform: 'translateX(-50%)',
                  fontFamily: LONG_MONO,
                  fontWeight: 800,
                  fontSize: 13.5,
                  color: '#0A0A0C',
                  background: color,
                  borderRadius: 999,
                  padding: '2px 10px',
                  boxShadow: `0 0 14px ${mitAlpha(color, 0.55)}`,
                  whiteSpace: 'nowrap',
                  opacity: curAnim,
                }}
              >
                {fmtMult(band.current)}
              </div>
              <div
                style={{
                  position: 'absolute',
                  left: `${dotPct}%`,
                  top: 25,
                  width: 30,
                  height: 30,
                  borderRadius: '50%',
                  background: color,
                  border: '3px solid #0A0A0C',
                  transform: 'translateX(-15px)',
                  boxShadow: `0 0 18px ${mitAlpha(color, 0.7)}`,
                  opacity: curAnim,
                }}
              />
            </>
          )
        })()}
      </div>
    </div>
  )
}

export function Ch06DuelValuationCorridor({
  plan,
  beats,
  durationInFrames,
  bannerRange,
}: {
  plan: DuelVideoPlan
  beats: TimedDuelBeat[]
  durationInFrames: number
  bannerRange?: { localFrom: number; localTo: number } | null
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const { colorA, colorB } = duelColorsOf(plan)
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB
  const { beat } = activeDuelBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const sync = useMemo(
    () => computeCh06SyncPlan({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const useEv = sync.useEvAt(frame, focus)
  const showImpliedContainer = sync.showImpliedAt(frame)
  const isOverviewOutro = frame >= sync.overviewOutroStart
  const isTradeoffCompare = frame >= sync.tradeoffCompareStart

  const impliedContainerAnim = showImpliedContainer
    ? spring({
        frame: Math.max(0, frame - sync.impliedStart),
        fps,
        config: { damping: 18, mass: 0.85 },
      })
    : 0

  const bandA = useEv ? a.valuation.evEbitda : a.valuation.forwardPe
  const bandB = useEv ? b.valuation.evEbitda : b.valuation.forwardPe
  const sharedScale = useMemo(
    () => computeSharedMultipleScale(bandA, bandB),
    [bandA, bandB],
  )
  // Anti-Crush-Skala: Weicht das 10Y-Maximum um >= 2,5× ab (z. B. MU 8.9x vs NVDA 54.9x), erhält jede Zeile eine eigene saubere Skala.
  const maxBandA = Math.max(1, bandA.current ?? 0, bandA.tenYearMedian ?? 0, bandA.p75 ?? 0)
  const maxBandB = Math.max(1, bandB.current ?? 0, bandB.tenYearMedian ?? 0, bandB.p75 ?? 0)
  const useOwnScales = Math.max(maxBandA, maxBandB) / Math.max(1, Math.min(maxBandA, maxBandB)) >= 2.5
  const scaleA = useMemo(() => (useOwnScales ? computeOwnMultipleScale(bandA) : sharedScale), [useOwnScales, bandA, sharedScale])
  const scaleB = useMemo(() => (useOwnScales ? computeOwnMultipleScale(bandB) : sharedScale), [useOwnScales, bandB, sharedScale])

  const companionLabel = useEv ? 'Fwd P/E' : 'EV/EBITDA'
  const companionValA = useEv
    ? a.valuation.forwardPe.current != null
      ? fmtMult(a.valuation.forwardPe.current)
      : null
    : a.valuation.evEbitda.current != null
      ? fmtMult(a.valuation.evEbitda.current)
      : null
  const companionValB = useEv
    ? b.valuation.forwardPe.current != null
      ? fmtMult(b.valuation.forwardPe.current)
      : null
    : b.valuation.evEbitda.current != null
      ? fmtMult(b.valuation.evEbitda.current)
      : null

  // Sanfte Freistellung des unteren Bereichs während ch06Banner (z. B. 3s–8s)
  const bannerFadeIn = bannerRange
    ? interpolate(frame, [bannerRange.localFrom - 8, bannerRange.localFrom + 4], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0
  const bannerFadeOut = bannerRange
    ? interpolate(frame, [bannerRange.localTo - 4, bannerRange.localTo + 8], [1, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0
  const bannerClear = bannerFadeIn * bannerFadeOut

  // Aktiver Story-Beat für das untere Panel vor `impliedStart` (beseitigt 60–86s schwarzen Leer-Raum!)
  const activeValBeat = useMemo(() => {
    const list = sync.valuationBeats
    if (!list.length) return null
    for (let i = list.length - 1; i >= 0; i--) {
      if (frame >= list[i]!.startFrame) return list[i]!
    }
    return list[0]!
  }, [sync.valuationBeats, frame])
  const valBeatSpring = activeValBeat
    ? spring({
        frame: Math.max(0, frame - activeValBeat.startFrame),
        fps,
        config: { damping: 18, mass: 0.85 },
      })
    : 0

  const aMedAt = useEv ? sync.evStartA : sync.peStartA
  const aCurAt = useEv ? sync.evCurA : sync.peCurA
  const aBadgeAt = useEv ? sync.evBadgeA : sync.peBadgeA
  const bMedAt = useEv ? sync.evStartB : sync.peStartB
  const bCurAt = useEv ? sync.evCurB : sync.peCurB
  const bBadgeAt = useEv ? sync.evBadgeB : sync.peBadgeB

  const aTookOver = aMedAt > bMedAt && frame >= aMedAt
  const bTookOver = bMedAt > aMedAt && frame >= bMedAt
  const focusedA = isTradeoffCompare ? true : frame >= aMedAt && !bTookOver
  const dimmedA = !isTradeoffCompare && bTookOver
  const focusedB = isTradeoffCompare ? true : frame >= bMedAt && !aTookOver
  const dimmedB = !isTradeoffCompare && aTookOver

  // Dynamischer Vergleich für `▲ HIGHER IMPLIED RETURN`
  const i5A = a.valuation.implied5y
  const i5B = b.valuation.implied5y
  const maxBullReturn = Math.max(
    20,
    i5A?.bullCagrPct ?? 15,
    i5B?.bullCagrPct ?? 15,
  ) * 1.1
  const higherReturnKey: 'a' | 'b' | null =
    i5A && i5B && Math.abs(i5A.baseCagrPct - i5B.baseCagrPct) >= 0.4
      ? i5A.baseCagrPct > i5B.baseCagrPct
        ? 'a'
        : 'b'
      : null

  const ch06FocusSide: 'a' | 'b' | 'both' =
    focusedA && !focusedB ? 'a' : focusedB && !focusedA ? 'b' : 'both'
  const ch06ProgressPct = Math.max(0, Math.min(100, (frame / Math.max(1, durationInFrames)) * 100))
  const breathScale = cinemaBreathScale(frame, durationInFrames, 0.01)

  return (
    <AbsoluteFill>
      <DuelCinemaBackdrop colorA={colorA} colorB={colorB} focusSide={ch06FocusSide} />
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
        <div style={{ height: '100%', width: `${ch06ProgressPct}%`, background: `linear-gradient(90deg, ${colorA}, ${colorB})`, borderRadius: 2 }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 14 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
            VALUATION &amp; 5-YEAR RETURN CORRIDOR · 10Y MEDIAN BENCHMARK
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 50, color: LONG_TEXT, marginTop: 4, wordSpacing: 3 }}>
            {`${useEv ? 'EV / EBITDA' : 'Forward P/E'} Corridor & Implied 5Y CAGR`}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12 }}>
          {[
            { label: 'FORWARD P/E', active: !useEv },
            { label: 'EV / EBITDA', active: useEv },
          ].map((tab) => (
            <div
              key={tab.label}
              style={{
                fontFamily: LONG_MONO,
                fontWeight: 700,
                fontSize: 14,
                padding: '8px 16px',
                borderRadius: 12,
                background: tab.active ? 'rgba(243,241,236,0.12)' : DUEL_CARD,
                border: `1px solid ${tab.active ? 'rgba(243,241,236,0.3)' : DUEL_BORDER}`,
                color: tab.active ? LONG_TEXT : LONG_MUTED,
              }}
            >
              {tab.label}
            </div>
          ))}
        </div>
      </div>

      {/* Zwei gestapelte Valuation-Corridor-Balken (eigene Skala bei >= 2,5× Divergenz gegen Quetschung) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <StackedCorridorRow
          key={`${a.ticker}-${useEv ? 'ev' : 'pe'}`}
          ticker={a.ticker}
          companyName={a.companyName}
          logoUrl={a.logoUrl}
          color={colorA}
          band={bandA}
          sharedMinV={scaleA.minV}
          sharedMaxV={scaleA.maxV}
          sharedTicks={scaleA.ticks}
          ownScaleBadge={useOwnScales}
          companionLabel={companionLabel}
          companionValue={companionValA}
          medAt={aMedAt}
          curAt={aCurAt}
          badgeAt={aBadgeAt}
          focused={focusedA}
          dimmed={dimmedA}
          idSuffix="ch06-row-a"
        />
        <StackedCorridorRow
          key={`${b.ticker}-${useEv ? 'ev' : 'pe'}`}
          ticker={b.ticker}
          companyName={b.companyName}
          logoUrl={b.logoUrl}
          color={colorB}
          band={bandB}
          sharedMinV={scaleB.minV}
          sharedMaxV={scaleB.maxV}
          sharedTicks={scaleB.ticks}
          ownScaleBadge={useOwnScales}
          companionLabel={companionLabel}
          companionValue={companionValB}
          medAt={bMedAt}
          curAt={bCurAt}
          badgeAt={bBadgeAt}
          focused={focusedB}
          dimmed={dimmedB}
          idSuffix="ch06-row-b"
        />
      </div>

      {/* Untere Bühne: Vor `impliedStart` Voice-synchronisierte Story-Beats, ab `impliedStart` Implied 5Y Total Return */}
      {!showImpliedContainer && activeValBeat && (() => {
        const beatCo = activeValBeat.company === 'a' ? a : activeValBeat.company === 'b' ? b : null
        const beatColor = activeValBeat.company === 'a' ? colorA : activeValBeat.company === 'b' ? colorB : LONG_GRUEN
        const beatBand = activeValBeat.company === 'a' ? bandA : activeValBeat.company === 'b' ? bandB : null
        return (
          <div
            style={{
              marginTop: 18,
              flex: 1,
              background: 'rgba(18,18,22,0.92)',
              border: `1.5px solid ${mitAlpha(beatColor, 0.45)}`,
              borderLeft: `5px solid ${beatColor}`,
              boxShadow: `0 0 28px ${mitAlpha(beatColor, 0.12)}`,
              borderRadius: 20,
              padding: '26px 34px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 16,
              opacity: valBeatSpring * Math.max(0, 1 - bannerClear),
              transform: `translateY(${((1 - valBeatSpring) * 14 + bannerClear * 12).toFixed(1)}px)`,
              minHeight: 0,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {beatCo ? (
                  <DuelBrandLogo ticker={beatCo.ticker} companyName={beatCo.companyName} logoUrl={beatCo.logoUrl} color={beatColor} size={32} idSuffix="ch06-vbeat" />
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <DuelBrandLogo ticker={a.ticker} companyName={a.companyName} logoUrl={a.logoUrl} color={colorA} size={26} idSuffix="ch06-vbeat-a" />
                    <DuelBrandLogo ticker={b.ticker} companyName={b.companyName} logoUrl={b.logoUrl} color={colorB} size={26} idSuffix="ch06-vbeat-b" />
                  </div>
                )}
                <span
                  style={{
                    fontFamily: LONG_MONO,
                    fontWeight: 900,
                    fontSize: 13.5,
                    letterSpacing: 1.8,
                    color: beatColor,
                    background: mitAlpha(beatColor, 0.14),
                    border: `1px solid ${mitAlpha(beatColor, 0.45)}`,
                    borderRadius: 999,
                    padding: '4px 13px',
                  }}
                >
                  {activeValBeat.kicker}
                </span>
              </div>

              {beatBand && (
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, background: 'rgba(243,241,236,0.05)', borderRadius: 999, padding: '4px 12px' }}>
                    CUR <strong style={{ color: beatColor }}>{fmtMult(beatBand.current)}</strong>
                  </span>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, background: 'rgba(243,241,236,0.05)', borderRadius: 999, padding: '4px 12px' }}>
                    10Y MED <strong style={{ color: LONG_TEXT }}>{fmtMult(beatBand.tenYearMedian)}</strong>
                  </span>
                  {beatBand.deltaVsMedianPct != null && (
                    <span
                      style={{
                        fontFamily: LONG_MONO,
                        fontWeight: 800,
                        fontSize: 13,
                        color: beatBand.isDiscounted ? LONG_GRUEN : LONG_ROT,
                        background: mitAlpha(beatBand.isDiscounted ? LONG_GRUEN : LONG_ROT, 0.14),
                        borderRadius: 999,
                        padding: '4px 12px',
                      }}
                    >
                      {fmtPct(beatBand.deltaVsMedianPct, 1, true)}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div style={{ fontFamily: LONG_SERIF, fontSize: 34, lineHeight: 1.24, color: LONG_TEXT, maxWidth: 1520 }}>
              {condenseForScreen(activeValBeat.headline, 135)}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>
              <span>{beatCo ? `${beatCo.ticker} · ${beatCo.companyName}` : `${a.ticker} VS ${b.ticker} · VALUATION SNAPSHOT`}</span>
              <span>UP NEXT · IMPLIED 5-YEAR TOTAL RETURN CORRIDOR →</span>
            </div>
          </div>
        )
      })()}

      {/* Phase C: Deterministische Implied 5Y CAGR-Spanne (erst sichtbar ab sync.impliedStart) */}
      {showImpliedContainer && (
      <div
        style={{
          marginTop: 16,
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 24,
          opacity: impliedContainerAnim,
          transform: `translateY(${((1 - impliedContainerAnim) * 18).toFixed(1)}px)`,
        }}
      >
        {[
          {
            key: 'a' as const,
            co: a,
            color: colorA,
            baseAt: sync.impliedStartA,
            bullAt: sync.impliedBullStartA,
            rivalBaseAt: sync.impliedStartB,
            idSuffix: 'ch06-imp-a',
          },
          {
            key: 'b' as const,
            co: b,
            color: colorB,
            baseAt: sync.impliedStartB,
            bullAt: sync.impliedBullStartB,
            rivalBaseAt: sync.impliedStartA,
            idSuffix: 'ch06-imp-b',
          },
        ].map(({ key, co, color, baseAt, bullAt, rivalBaseAt, idSuffix }) => {
          const i5 = co.valuation.implied5y
          const baseRevealed = frame >= baseAt
          const bullRevealed = frame >= bullAt
          const rivalStarted = rivalBaseAt > baseAt && frame >= rivalBaseAt
          const cardFocused = isOverviewOutro || (baseRevealed && !rivalStarted)
          const cardOpacity = !baseRevealed ? 0.24 : !isOverviewOutro && rivalStarted ? 0.58 : 1

          const baseAnim = baseRevealed
            ? spring({ frame: frame - baseAt, fps, config: { damping: 18, mass: 0.85 } })
            : 0
          const bullAnim = bullRevealed
            ? spring({ frame: frame - bullAt, fps, config: { damping: 16, mass: 0.85 } })
            : 0

          const showHigherBadge =
            higherReturnKey === key &&
            bullRevealed &&
            frame >= Math.min(sync.impliedStartA, sync.impliedStartB) &&
            frame >= Math.max(sync.impliedStartA, sync.impliedStartB)

          const basePct = i5 ? Math.max(4, (Math.max(0, i5.baseCagrPct) / maxBullReturn) * 100) : 0
          const bullPct = i5 ? Math.max(basePct, (Math.max(0, i5.bullCagrPct) / maxBullReturn) * 100) : 0
          const spanEndPct = bullRevealed
            ? basePct + (bullPct - basePct) * bullAnim
            : basePct * baseAnim

          return (
            <div
              key={co.ticker}
              style={{
                background: 'rgba(22,22,28,0.92)',
                border: `1.5px solid ${
                  cardFocused ? color : baseRevealed ? mitAlpha(color, 0.45) : DUEL_BORDER
                }`,
                boxShadow: cardFocused ? `0 0 24px ${mitAlpha(color, 0.15)}` : 'none',
                borderRadius: 18,
                padding: '16px 22px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 10,
                opacity: cardOpacity,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} logoUrl={co.logoUrl} color={color} size={22} idSuffix={idSuffix} />
                    <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, fontWeight: 800, color: baseRevealed ? color : LONG_MUTED, letterSpacing: 1.4 }}>
                      {co.ticker} IMPLIED 5Y TOTAL RETURN
                    </span>
                    {showHigherBadge && (
                      <span
                        style={{
                          fontFamily: LONG_MONO,
                          fontSize: 12,
                          fontWeight: 800,
                          color: LONG_GRUEN,
                          background: mitAlpha(LONG_GRUEN, 0.14),
                          border: `1px solid ${mitAlpha(LONG_GRUEN, 0.45)}`,
                          borderRadius: 999,
                          padding: '2px 9px',
                        }}
                      >
                        ▲ HIGHER IMPLIED RETURN
                      </span>
                    )}
                  </div>

                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 38, color: baseRevealed ? LONG_TEXT : LONG_MUTED, marginTop: 6 }}>
                    {!baseRevealed
                      ? '—'
                      : i5
                        ? bullRevealed
                          ? `${i5.baseCagrPct.toFixed(1)}% – ${i5.bullCagrPct.toFixed(1)}% p.a.`
                          : `${i5.baseCagrPct.toFixed(1)}% p.a. (Base)`
                        : 'N/A'}
                  </div>
                </div>

                {i5 && baseRevealed && (
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED }}>DIV YIELD</div>
                    <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 22, color: LONG_GRUEN }}>
                      +{i5.divYieldPct.toFixed(1)}%
                    </div>
                  </div>
                )}
              </div>

              {/* Visueller Base -> Bull Return-Korridor-Balken */}
              <div style={{ height: 12, borderRadius: 6, background: 'rgba(243,241,236,0.06)', position: 'relative', overflow: 'hidden' }}>
                {baseRevealed && (
                  <>
                    <div
                      style={{
                        position: 'absolute',
                        left: 0,
                        top: 0,
                        bottom: 0,
                        width: `${basePct * baseAnim}%`,
                        background: color,
                        borderRadius: 6,
                      }}
                    />
                    {bullRevealed && (
                      <div
                        style={{
                          position: 'absolute',
                          left: `${basePct}%`,
                          top: 0,
                          bottom: 0,
                          width: `${Math.max(0, spanEndPct - basePct)}%`,
                          background: mitAlpha(LONG_GRUEN, 0.75),
                          borderRadius: '0 6px 6px 0',
                        }}
                      />
                    )}
                  </>
                )}
              </div>

              <div style={{ fontFamily: LONG_MONO, fontSize: 15, color: LONG_MUTED }}>
                {!baseRevealed
                  ? 'Awaiting entry multiple projection…'
                  : i5
                    ? bullRevealed
                      ? `Exit ${fmtMult(i5.baseExitMultiple)}–${fmtMult(i5.bullExitMultiple)} ${i5.multipleBasisLabel} · ${i5.growthSource}: ${fmtPct(i5.growthCagrPct)}`
                      : `Base Exit ${fmtMult(i5.baseExitMultiple)} ${i5.multipleBasisLabel} · ${i5.growthSource}: ${fmtPct(i5.growthCagrPct)}`
                    : ''}
              </div>
            </div>
          )
        })}
      </div>
      )}

      {/* Teaser-Banner für Kapitel 7 ab sync.overviewOutroStart */}
      {isOverviewOutro && (
        <div
          style={{
            marginTop: 14,
            background: 'rgba(22,22,28,0.96)',
            border: `1.5px solid ${DUEL_BORDER_STRONG}`,
            borderRadius: 16,
            padding: '12px 24px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ fontFamily: LONG_SANS, fontSize: 17.5, color: LONG_MUTED }}>
            Bringing all five categories together on the 100-point scorecard…
          </span>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontSize: 13.5,
              fontWeight: 800,
              letterSpacing: 1.6,
              color: LONG_GRUEN,
              background: mitAlpha(LONG_GRUEN, 0.14),
              border: `1px solid ${mitAlpha(LONG_GRUEN, 0.45)}`,
              borderRadius: 999,
              padding: '5px 16px',
            }}
          >
            NEXT: FINAL SCORECARD &amp; VERDICT
          </span>
        </div>
      )}
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
