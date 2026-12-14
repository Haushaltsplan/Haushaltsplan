/**
 * Kapitel 2 (01:15 – 02:55): Growth Engine: Segments & Stock-Moving KPIs
 * - Phase A: `KeyKpiSpotlight` für die 2–3 autonom erkannten kursbewegenden KPIs.
 * - Phase B (Anti-Monotonie-Wechsel): Horizontaler SVG-Segment-Mix- & YoY-Wachstumschart
 *   + Pull-Forward / Demand-Durability-Check-Banner.
 */
import { useMemo } from 'react'
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { computeEarningsCh02Sync } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
import { KeyKpiSpotlight } from '../components/KeyKpiSpotlight'
import {
  EARNINGS_BORDER,
  EARNINGS_CARD,
  EARNINGS_SILVER,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from '../earnings-look'
import { activeEarningsBeatAt, type TimedEarningsBeat } from '../earnings-timeline'

export function Ch02GrowthDrivers({
  plan,
  beats,
  durationInFrames,
}: {
  plan: EarningsVideoPlan
  beats: TimedEarningsBeat[]
  durationInFrames: number
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const ex = plan.extraction
  const accent = plan.accentColor || '#E9B44C'
  const { beat } = activeEarningsBeatAt(beats, frame)
  const focus = (beat?.focusTarget ?? '').toLowerCase()

  const sync = useMemo(
    () => computeEarningsCh02Sync({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const showSegments = sync.showSegmentsAt(frame, beat?.visualType)

  if (!showSegments) {
    const kpis = ex.focusKpis.slice(0, 3)
    const activeKpiId = sync.activeKpiIdAt(frame, focus)
    const anyKpiFocused = Boolean(activeKpiId)

    return (
      <AbsoluteFill style={{ padding: '80px 96px 56px', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
              AUTONOMOUS KPI RADAR · WHAT ACTUALLY MOVES {ex.ticker}
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 54, color: LONG_TEXT, marginTop: 6 }}>
              Stock-Moving Operational KPIs
            </div>
          </div>
          {beat?.highlightBadge && (
            <span
              style={{
                padding: '7px 15px',
                borderRadius: 999,
                background: mitAlpha(accent, 0.16),
                border: `1px solid ${mitAlpha(accent, 0.48)}`,
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 13,
                color: accent,
              }}
            >
              {beat.highlightBadge}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 26, alignItems: 'stretch', flex: 1, marginTop: 24, marginBottom: 12 }}>
          {kpis.map((kpi, idx) => {
            const isFocused = activeKpiId === kpi.id
            const isDimmed = Boolean(anyKpiFocused && !isFocused)
            return (
              <KeyKpiSpotlight
                key={kpi.id}
                kpi={kpi}
                index={idx}
                revealFrame={sync.kpiRevealFrames[kpi.id] ?? 0}
                isFocused={isFocused}
                isDimmed={isDimmed}
                accentColor={accent}
              />
            )
          })}
        </div>
      </AbsoluteFill>
    )
  }

  // Phase B: Segment Mix & Pull-Forward Check
  const localF = Math.max(0, frame - sync.segmentsStart)
  const enter = spring({ frame: localF, fps, config: { damping: 17, mass: 0.78 } })
  const segments = (ex.segments ?? []).slice(0, 5)
  const pf = ex.forensicQuality?.pullForward
  const pfColor = pf?.detected ? LONG_ROT : LONG_GRUEN
  const focusPullForward = focus.includes('pull_forward')
  const maxSegShare = Math.max(...segments.map((s) => s.sharePct ?? 0), 1)
  const maxSegVal = Math.max(...segments.map((s) => Math.abs(s.actualValue ?? 0)), 1)

  return (
    <AbsoluteFill style={{ padding: '80px 96px 56px', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
            REVENUE ENGINE &amp; DEMAND DURABILITY
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 54, color: LONG_TEXT, marginTop: 6 }}>
            Segment Breakdown &amp; Growth Quality
          </div>
        </div>
        {beat?.highlightBadge && (
          <span
            style={{
              padding: '7px 15px',
              borderRadius: 999,
              background: mitAlpha(accent, 0.16),
              border: `1px solid ${mitAlpha(accent, 0.48)}`,
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 13,
              color: accent,
            }}
          >
            {beat.highlightBadge}
          </span>
        )}
      </div>

      {/* Segment Mix Card */}
      <div
        style={{
          flex: 1,
          background: EARNINGS_CARD,
          border: `1px solid ${!focusPullForward ? mitAlpha(accent, 0.45) : EARNINGS_BORDER}`,
          borderRadius: 20,
          padding: '26px 32px',
          marginTop: 22,
          marginBottom: 18,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          opacity: focusPullForward ? 0.38 : enter,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.8, color: LONG_MUTED }}>
          <span>SEGMENT &amp; GEOGRAPHY MIX</span>
          <span>ACTUAL · MIX SHARE · YOY GROWTH</span>
        </div>

        {segments.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18, marginTop: 14 }}>
            {segments.map((seg, idx) => {
              const barGrow = spring({ frame: Math.max(0, localF - idx * 5), fps, config: { damping: 16, mass: 0.72 } })
              const ratio =
                seg.sharePct != null
                  ? Math.max(8, (seg.sharePct / maxSegShare) * 100)
                  : Math.max(8, (Math.abs(seg.actualValue ?? 0) / maxSegVal) * 100)
              const yoyUp = seg.yoyPct != null ? seg.yoyPct >= 0 : true
              const yoyColor = seg.yoyPct == null ? EARNINGS_SILVER : yoyUp ? LONG_GRUEN : LONG_ROT
              const isSegFocused = focus === seg.id.toLowerCase()

              return (
                <div
                  key={seg.id}
                  style={{
                    padding: '10px 14px',
                    borderRadius: 12,
                    background: isSegFocused ? 'rgba(243,241,236,0.05)' : 'transparent',
                    border: `1px solid ${isSegFocused ? mitAlpha(accent, 0.55) : 'transparent'}`,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
                    <div>
                      <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 22, color: LONG_TEXT }}>
                        {seg.name}
                      </span>
                      {seg.note && (
                        <span style={{ fontFamily: LONG_SANS, fontSize: 15, color: LONG_MUTED, marginLeft: 12 }}>
                          — {seg.note}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexShrink: 0 }}>
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 25, color: LONG_TEXT }}>
                        {seg.actualDisplay}
                      </span>
                      {seg.sharePct != null && (
                        <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: accent }}>
                          {seg.sharePct.toFixed(1)}% mix
                        </span>
                      )}
                      {seg.yoyDisplay && (
                        <span
                          style={{
                            padding: '4px 10px',
                            borderRadius: 8,
                            background: mitAlpha(yoyColor, 0.14),
                            border: `1px solid ${mitAlpha(yoyColor, 0.42)}`,
                            fontFamily: LONG_MONO,
                            fontWeight: 800,
                            fontSize: 13,
                            color: yoyColor,
                          }}
                        >
                          {seg.yoyDisplay}
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ height: 10, borderRadius: 5, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.min(100, ratio * barGrow)}%`,
                        height: '100%',
                        borderRadius: 5,
                        background: idx === 0 ? accent : yoyUp ? LONG_GRUEN : EARNINGS_SILVER,
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '18px 0' }}>
            {ex.focusKpis.map((k) => (
              <div key={k.id} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: `1px solid ${EARNINGS_BORDER}`, paddingBottom: 12 }}>
                <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 21, color: LONG_TEXT }}>{k.name}</span>
                <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 24, color: accent }}>
                  {k.actualDisplay} {k.yoyDisplay ? `(${k.yoyDisplay})` : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pull-Forward & Demand Durability Banner */}
      <div
        style={{
          padding: '16px 24px',
          borderRadius: 16,
          background: mitAlpha(pfColor, 0.08),
          border: `1px solid ${mitAlpha(pfColor, focusPullForward ? 0.85 : 0.42)}`,
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          opacity: frame >= sync.pullForwardFrame || focusPullForward ? 1 : 0.55,
        }}
      >
        <span
          style={{
            padding: '5px 12px',
            borderRadius: 999,
            background: mitAlpha(pfColor, 0.18),
            border: `1px solid ${mitAlpha(pfColor, 0.55)}`,
            fontFamily: LONG_MONO,
            fontWeight: 800,
            fontSize: 12,
            letterSpacing: 1.4,
            color: pfColor,
            flexShrink: 0,
          }}
        >
          {pf?.detected ? 'PULL-FORWARD WATCH' : 'ORGANIC DEMAND CHECK'}
        </span>
        <span style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 19, color: LONG_TEXT }}>
          {pf?.summary || 'No material pull-forward orders or calendar distortion flagged.'}
        </span>
      </div>
    </AbsoluteFill>
  )
}
