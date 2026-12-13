/**
 * Kapitel 6: Valuation & 5-Year Return Corridor (11:00 – 13:00)
 * - Zwei gestapelte Valuation-Corridor-Balken (Ticker A oben, Ticker B unten) gegen 10Y-Median
 * - Deterministisch berechnete Implied 5Y CAGR-Spanne (Base & Bull) für beide Aktien
 */
import { useMemo } from 'react'
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { computeCh06SyncPlan } from '../../../lib/youtube/duel/duel-scene-sync'
import type { DuelValuationBand, DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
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
  fmtMult,
  fmtPct,
  mitAlpha,
} from '../duel-look'
import { activeDuelBeatAt, type TimedDuelBeat } from '../duel-timeline'

function StackedCorridorRow({
  ticker,
  companyName,
  color,
  band,
  anim,
}: {
  ticker: string
  companyName: string
  color: string
  band: DuelValuationBand
  anim: number
}) {
  const vals = [...band.series.map((s) => s.value), band.current ?? 0, band.tenYearMedian ?? 0, band.p25 ?? 0, band.p75 ?? 0].filter((v) => v > 0)
  const minV = vals.length ? Math.max(2, Math.min(...vals) * 0.72) : 8
  const maxV = vals.length ? Math.max(...vals) * 1.15 : 45
  const span = Math.max(1, maxV - minV)
  const pctPos = (v: number) => Math.max(3, Math.min(97, ((v - minV) / span) * 100))

  const medPct = band.tenYearMedian != null ? pctPos(band.tenYearMedian) : 50
  const p25Pct = band.p25 != null ? pctPos(band.p25) : Math.max(12, medPct - 18)
  const p75Pct = band.p75 != null ? pctPos(band.p75) : Math.min(88, medPct + 18)
  const curPct = band.current != null ? pctPos(band.current) : medPct
  const discounted = band.isDiscounted === true

  return (
    <div
      style={{
        background: DUEL_CARD,
        border: `1.5px solid ${mitAlpha(color, 0.55)}`,
        borderRadius: 22,
        padding: '22px 30px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 30, color }}>{ticker}</span>
          <span style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_MUTED }}>{companyName}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <span style={{ fontFamily: LONG_MONO, fontSize: 15, color: LONG_MUTED }}>
            10Y Median: <strong style={{ color: LONG_TEXT }}>{fmtMult(band.tenYearMedian)}</strong>
          </span>
          <span style={{ fontFamily: LONG_MONO, fontSize: 15, color: LONG_MUTED }}>
            Current: <strong style={{ color, fontSize: 22 }}>{fmtMult(band.current)}</strong>
          </span>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 14,
              color: discounted ? LONG_GRUEN : LONG_ROT,
              background: mitAlpha(discounted ? LONG_GRUEN : LONG_ROT, 0.14),
              border: `1px solid ${discounted ? LONG_GRUEN : LONG_ROT}`,
              padding: '5px 12px',
              borderRadius: 999,
            }}
          >
            {band.deltaVsMedianPct != null ? `${fmtPct(band.deltaVsMedianPct, 1, true)} vs 10Y Med` : 'N/A'}
          </span>
        </div>
      </div>

      {/* Horizontaler Valuation-Corridor-Balken */}
      <div style={{ position: 'relative', height: 76, marginTop: 10 }}>
        {/* Hintergrund-Korridor */}
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 22,
            height: 28,
            borderRadius: 14,
            background: 'rgba(243,241,236,0.06)',
            overflow: 'hidden',
            display: 'flex',
          }}
        >
          <div style={{ width: `${medPct}%`, background: mitAlpha(LONG_GRUEN, 0.16) }} />
          <div style={{ flex: 1, background: mitAlpha(LONG_ROT, 0.16) }} />
        </div>

        {/* IQR P25–P75 Band */}
        <div
          style={{
            position: 'absolute',
            left: `${p25Pct}%`,
            width: `${Math.max(4, p75Pct - p25Pct) * anim}%`,
            top: 26,
            height: 20,
            borderRadius: 10,
            background: mitAlpha(color, 0.28),
            border: `1px solid ${mitAlpha(color, 0.55)}`,
          }}
        />

        {/* 10Y Median Marker */}
        <div
          style={{
            position: 'absolute',
            left: `${medPct}%`,
            top: 12,
            width: 3,
            height: 48,
            background: LONG_TEXT,
            transform: 'translateX(-1.5px)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: `${medPct}%`,
            top: 63,
            transform: 'translateX(-50%)',
            fontFamily: LONG_MONO,
            fontSize: 12,
            color: LONG_MUTED,
          }}
        >
          MED {fmtMult(band.tenYearMedian)}
        </div>

        {/* Aktueller Punkt */}
        <div
          style={{
            position: 'absolute',
            left: `${curPct}%`,
            top: 20,
            width: 32,
            height: 32,
            borderRadius: '50%',
            background: color,
            border: '3px solid #0A0A0C',
            transform: 'translateX(-16px)',
            boxShadow: `0 0 18px ${mitAlpha(color, 0.7)}`,
          }}
        />
      </div>
    </div>
  )
}

export function Ch06DuelValuationCorridor({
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
  const { beat } = activeDuelBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const sync = useMemo(
    () => computeCh06SyncPlan({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const useEv = sync.useEvAt(frame, focus)
  const showImplied = sync.showImpliedAt(frame)

  const anim = spring({ frame, fps, config: { damping: 18, mass: 0.85 } })
  const impliedSpring = spring({
    frame: Math.max(0, frame - sync.impliedStart),
    fps,
    config: { damping: 17, mass: 0.85 },
  })
  const bandA = useEv ? a.valuation.evEbitda : a.valuation.forwardPe
  const bandB = useEv ? b.valuation.evEbitda : b.valuation.forwardPe

  return (
    <AbsoluteFill style={{ padding: '74px 96px 50px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 20 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.5, color: LONG_MUTED }}>
            VALUATION &amp; 5-YEAR RETURN CORRIDOR · 10Y MEDIAN BENCHMARK
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 52, color: LONG_TEXT, marginTop: 4 }}>
            {bandA.label} Corridor &amp; Implied 5Y CAGR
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

      {/* Zwei gestapelte Valuation-Corridor-Balken (Ticker A oben, Ticker B unten) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <StackedCorridorRow
          ticker={a.ticker}
          companyName={a.companyName}
          color={colorA}
          band={bandA}
          anim={anim}
        />
        <StackedCorridorRow
          ticker={b.ticker}
          companyName={b.companyName}
          color={colorB}
          band={bandB}
          anim={anim}
        />
      </div>

      {/* Deterministische Implied 5Y CAGR-Spanne */}
      <div
        style={{
          marginTop: 20,
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 24,
          opacity: showImplied ? 0.45 + 0.55 * impliedSpring : 0.45,
          transform: showImplied ? `translateY(${(1 - impliedSpring) * 8}px)` : 'none',
        }}
      >
        {[
          { co: a, color: colorA },
          { co: b, color: colorB },
        ].map(({ co, color }) => {
          const i5 = co.valuation.implied5y
          return (
            <div
              key={co.ticker}
              style={{
                background: DUEL_CARD_ELEVATED,
                border: `1px solid ${mitAlpha(color, showImplied ? 0.6 : 0.25)}`,
                borderRadius: 18,
                padding: '18px 24px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <div style={{ fontFamily: LONG_MONO, fontSize: 12, color, letterSpacing: 1.5 }}>
                  {co.ticker} IMPLIED 5Y TOTAL RETURN
                </div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 34, color: LONG_TEXT, marginTop: 4 }}>
                  {i5 ? `${i5.baseCagrPct.toFixed(1)}% – ${i5.bullCagrPct.toFixed(1)}% p.a.` : 'N/A'}
                </div>
                {i5 && (
                  <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, marginTop: 4 }}>
                    Exit {fmtMult(i5.baseExitMultiple)}–{fmtMult(i5.bullExitMultiple)} {i5.multipleBasisLabel} · {i5.growthSource}: {fmtPct(i5.growthCagrPct)}
                  </div>
                )}
              </div>
              {i5 && (
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>DIV YIELD</div>
                  <div style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 20, color: LONG_GRUEN }}>
                    +{i5.divYieldPct.toFixed(1)}%
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </AbsoluteFill>
  )
}
