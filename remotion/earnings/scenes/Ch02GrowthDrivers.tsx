/**
 * Kapitel 2 (01:15 – 02:55): Growth Engine: Segments & Stock-Moving KPIs
 * 3-Stufen Motion-Showcase ohne Standbilder:
 * - Stufe A (KPI Spotlight + Progressive KPI Rail): Links Wechsel zwischen Trajectory-Bar-SVG &
 *   220°-Momentum-Speedometer + Rolling Counter; rechts Live-KPI-Fortschrittsleiste (ohne Spoiler vorab).
 * - Stufe B (Segment Donut + Animated Mix Bars): SVG-Donut-Ring + animierte horizontale Balken.
 * - Stufe C (Demand Durability / Pull-Forward Detective Panel): Dedizierte Diagnose-Bühne + Chapter-03-Bridge.
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { computeEarningsCh02Sync } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsFocusKpi, EarningsSegmentRow, EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
import {
  BeatProgressTrack,
  LivePulseDot,
  computeLivingCameraStyle,
  formatAnimatedDisplay,
} from '../components/EarningsMotion'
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

function KpiTrajectoryBarSvg({ kpi, grow, localF, color }: { kpi: EarningsFocusKpi; grow: number; localF: number; color: string }) {
  const vals = [kpi.priorYearValue, kpi.consensusValue, kpi.actualValue].filter(
    (v): v is number => v != null && Number.isFinite(v),
  )
  const maxVal = Math.max(...vals.map((v) => Math.abs(v)), 0.0001)
  const baseY = 224
  const maxH = 166
  const hOf = (v: number | null | undefined) =>
    v != null && Number.isFinite(v) ? Math.max(18, (Math.abs(v) / maxVal) * maxH) : 0

  const cols: Array<{ key: string; label: string; value: number | null; fill: string; x: number }> = []
  if (kpi.priorYearValue != null && kpi.consensusValue != null) {
    cols.push({ key: 'prior', label: 'PRIOR YEAR', value: kpi.priorYearValue, fill: 'rgba(243,241,236,0.24)', x: 85 })
    cols.push({ key: 'cons', label: 'CONSENSUS', value: kpi.consensusValue, fill: 'rgba(243,241,236,0.46)', x: 250 })
    cols.push({ key: 'act', label: 'ACTUAL', value: kpi.actualValue, fill: color, x: 415 })
  } else if (kpi.priorYearValue != null) {
    cols.push({ key: 'prior', label: 'PRIOR YEAR', value: kpi.priorYearValue, fill: 'rgba(243,241,236,0.32)', x: 145 })
    cols.push({ key: 'act', label: 'ACTUAL', value: kpi.actualValue, fill: color, x: 365 })
  } else {
    cols.push({ key: 'act', label: 'ACTUAL', value: kpi.actualValue ?? 1, fill: color, x: 250 })
  }

  const consH = hOf(kpi.consensusValue)
  const consY = baseY - consH
  const badgePop = Math.max(0, Math.min(1, (localF - 14) / 10))

  return (
    <svg width="100%" height={264} viewBox="0 0 600 264" style={{ display: 'block' }}>
      {[0.25, 0.5, 0.75, 1].map((r) => (
        <line key={r} x1={36} y1={baseY - maxH * r} x2={564} y2={baseY - maxH * r} stroke="rgba(243,241,236,0.06)" strokeWidth={1} />
      ))}
      <line x1={36} y1={baseY} x2={564} y2={baseY} stroke="rgba(243,241,236,0.22)" strokeWidth={1.5} />

      {cols.map((c, idx) => {
        const stag = Math.max(0, Math.min(1, grow * 1.15 - idx * 0.1))
        const h = hOf(c.value) * stag
        return (
          <g key={c.key}>
            <rect x={c.x} y={baseY - h} width={96} height={Math.max(0, h)} rx={10} fill={c.fill} />
            <text
              x={c.x + 48}
              y={baseY + 24}
              textAnchor="middle"
              fill={c.key === 'act' ? color : 'rgba(243,241,236,0.62)'}
              fontFamily={LONG_MONO}
              fontSize={12}
              fontWeight={c.key === 'act' ? 800 : 600}
            >
              {c.label}
            </text>
          </g>
        )
      })}

      {kpi.consensusValue != null && (
        <g opacity={Math.min(1, grow * 1.3)}>
          <line x1={52} y1={consY} x2={548} y2={consY} stroke="#F3F1EC" strokeDasharray="5 5" strokeWidth={1.8} opacity={0.55} />
        </g>
      )}
      {kpi.yoyDisplay && (
        <g opacity={badgePop}>
          <rect x={428} y={14} width={144} height={28} rx={14} fill={mitAlpha(color, 0.18)} stroke={color} strokeWidth={1.3} />
          <text x={500} y={33} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={12} fontWeight={800}>
            {kpi.yoyDisplay}
          </text>
        </g>
      )}
    </svg>
  )
}

function KpiMomentumArcSvg({ kpi, grow, localF, color }: { kpi: EarningsFocusKpi; grow: number; localF: number; color: string }) {
  const cx = 190
  const cy = 148
  const r = 102
  const startDeg = -200
  const spanDeg = 220
  const polar = (deg: number) => {
    const rad = (deg * Math.PI) / 180
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) }
  }
  const arcPath = (degEnd: number) => {
    const s = polar(startDeg)
    const e = polar(degEnd)
    const largeArc = degEnd - startDeg > 180 ? 1 : 0
    return `M ${s.x.toFixed(1)} ${s.y.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${e.x.toFixed(1)} ${e.y.toFixed(1)}`
  }

  const baseRef = kpi.consensusValue ?? kpi.priorYearValue ?? kpi.actualValue ?? 1
  const act = kpi.actualValue ?? 1
  const ratio = baseRef !== 0 ? Math.max(0.25, Math.min(0.95, 0.65 * (Math.abs(act) / Math.abs(baseRef)))) : 0.74
  const actDeg = startDeg + spanDeg * ratio * grow
  const tip = polar(actDeg)
  const pop = Math.max(0, Math.min(1, (localF - 14) / 10))

  return (
    <svg width="100%" height={248} viewBox="0 0 600 248" style={{ display: 'block' }}>
      <path d={arcPath(startDeg + spanDeg)} fill="none" stroke="rgba(243,241,236,0.1)" strokeWidth={18} strokeLinecap="round" />
      <path d={arcPath(Math.max(startDeg + 4, actDeg))} fill="none" stroke={color} strokeWidth={18} strokeLinecap="round" />
      <circle cx={tip.x} cy={tip.y} r={8} fill="#F3F1EC" stroke={color} strokeWidth={3} opacity={grow} />

      <text x={cx} y={cy - 8} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={12} fontWeight={800}>
        {kpi.yoyDisplay || 'OPERATIONAL KPI'}
      </text>
      <text x={cx} y={cy + 28} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontSize={34} fontWeight={900}>
        {formatAnimatedDisplay(kpi.actualDisplay, grow)}
      </text>

      <g opacity={pop}>
        <rect x={338} y={38} width={236} height={164} rx={16} fill="rgba(243,241,236,0.03)" stroke="rgba(243,241,236,0.1)" />
        <text x={358} y={68} fill="rgba(243,241,236,0.55)" fontFamily={LONG_MONO} fontSize={11}>
          WHY IT MOVES THE STOCK
        </text>
        <foreignObject x={356} y={78} width={202} height={112}>
          <div style={{ fontFamily: LONG_SANS, fontSize: 15, color: LONG_TEXT, lineHeight: 1.38 }}>
            {kpi.whyItMovesStock}
          </div>
        </foreignObject>
      </g>
    </svg>
  )
}

function SegmentMixDonutSvg({
  segments,
  accent,
  progress,
  focusId,
}: {
  segments: EarningsSegmentRow[]
  accent: string
  progress: number
  focusId: string
}) {
  const r = 104
  const cx = 148
  const cy = 148
  const circ = 2 * Math.PI * r
  const palette = [accent, LONG_GRUEN, '#60A5FA', '#C084FC', EARNINGS_SILVER]
  const totalShare = segments.reduce((s, x) => s + Math.max(0, x.sharePct ?? 0), 0)
  const totalVal = segments.reduce((s, x) => s + Math.max(0, Math.abs(x.actualValue ?? 0)), 0) || 1

  let offsetFrac = 0
  const slices = segments.map((seg, idx) => {
    const rawFrac =
      totalShare > 0
        ? Math.max(0, seg.sharePct ?? 0) / Math.max(100, totalShare)
        : Math.max(0, Math.abs(seg.actualValue ?? 0)) / totalVal
    const startFrac = offsetFrac
    offsetFrac += rawFrac
    return { seg, rawFrac, startFrac, color: palette[idx % palette.length]! }
  })

  const activeSlice = slices.find((s) => s.seg.id.toLowerCase() === focusId) ?? slices[0]

  return (
    <svg width={296} height={296} viewBox="0 0 296 296" style={{ display: 'block' }}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(243,241,236,0.06)" strokeWidth={28} />
      {slices.map((sl) => {
        const dash = Math.max(0, sl.rawFrac * circ * progress - 3)
        const rot = -90 + sl.startFrac * 360
        const isHit = activeSlice?.seg.id === sl.seg.id
        return (
          <circle
            key={sl.seg.id}
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke={sl.color}
            strokeWidth={isHit ? 32 : 26}
            strokeDasharray={`${dash.toFixed(1)} ${circ.toFixed(1)}`}
            transform={`rotate(${rot.toFixed(1)} ${cx} ${cy})`}
            opacity={focusId && !isHit ? 0.38 : 1}
          />
        )
      })}
      {activeSlice && (
        <g>
          <text x={cx} y={cy - 10} textAnchor="middle" fill={activeSlice.color} fontFamily={LONG_MONO} fontSize={12} fontWeight={800}>
            {activeSlice.seg.sharePct != null ? `${activeSlice.seg.sharePct.toFixed(1)}% MIX` : 'SEGMENT MIX'}
          </text>
          <text x={cx} y={cy + 22} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontSize={26} fontWeight={900}>
            {formatAnimatedDisplay(activeSlice.seg.actualDisplay, progress)}
          </text>
        </g>
      )}
    </svg>
  )
}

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

  // =========================================================================
  // STUFE A: LIVE KPI SPOTLIGHT + PROGRESSIVE KPI RAIL
  // =========================================================================
  if (!showSegments) {
    const kpis = ex.focusKpis.slice(0, 3)
    const activeRange = sync.activeKpiRangeAt(frame, focus)
    const activeIdx = Math.max(0, kpis.findIndex((k) => k.id === (activeRange?.id ?? kpis[0]?.id)))
    const activeKpi = kpis[activeIdx] ?? kpis[0]
    const kpiStart = activeKpi ? (sync.kpiRevealFrames[activeKpi.id] ?? 0) : 0
    const localF = Math.max(0, frame - kpiStart)
    const stageEnter = spring({ frame, fps, config: { damping: 17, mass: 0.78 } })
    const kpiSpring = spring({ frame: localF, fps, config: { damping: 16, mass: 0.72 } })
    const grow = spring({ frame: Math.max(0, localF - 3), fps, config: { damping: 17, mass: 0.8 } })
    const kpiProg = activeRange?.progress ?? Math.min(1, localF / 85)
    const yoyUp = activeKpi?.yoyPct != null ? activeKpi.yoyPct >= 0 : true
    const kColor = activeKpi?.yoyPct == null ? accent : yoyUp ? LONG_GRUEN : LONG_ROT
    const noteReveal = Math.max(0, Math.min(1, (localF - 16) / 10))
    const camStyle = computeLivingCameraStyle(frame, Math.max(45, sync.segmentsStart), 1.016)

    return (
      <AbsoluteFill style={{ padding: '78px 96px 52px', justifyContent: 'space-between', opacity: stageEnter, ...camStyle }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
              AUTONOMOUS KPI RADAR · STOCK-MOVING ENGINE ({activeIdx + 1}/{kpis.length})
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 52, color: LONG_TEXT, marginTop: 4 }}>
              What Actually Moved {ex.ticker}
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

        {activeKpi && (
          <div style={{ display: 'flex', gap: 26, flex: 1, margin: '18px 0 12px', alignItems: 'stretch' }}>
            {/* Links: Aktive KPI-Bühne */}
            <div
              style={{
                flex: 1.85,
                background: EARNINGS_CARD,
                border: `1.5px solid ${mitAlpha(kColor, 0.72)}`,
                borderRadius: 22,
                padding: '26px 32px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                opacity: kpiSpring,
                transform: `translateY(${(1 - kpiSpring) * 14}px) scale(${(1 + 0.012 * kpiProg).toFixed(4)})`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <LivePulseDot color={kColor} frame={frame} size={6} />
                    <span style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: kColor, fontWeight: 700 }}>
                      FOCUS KPI 0{activeIdx + 1} · ACTIVE DRIVER
                    </span>
                  </div>
                  <div style={{ fontFamily: LONG_SERIF, fontSize: 40, color: LONG_TEXT, marginTop: 6 }}>
                    {activeKpi.name}
                  </div>
                </div>

                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 46, color: LONG_TEXT, lineHeight: 1 }}>
                    {formatAnimatedDisplay(activeKpi.actualDisplay, Math.min(1, localF / 20))}
                  </div>
                  {activeKpi.yoyDisplay && (
                    <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, color: kColor, marginTop: 6 }}>
                      {activeKpi.yoyDisplay}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '8px 0' }}>
                {activeIdx % 2 === 0 ? (
                  <KpiTrajectoryBarSvg kpi={activeKpi} grow={grow} localF={localF} color={kColor} />
                ) : (
                  <KpiMomentumArcSvg kpi={activeKpi} grow={grow} localF={localF} color={kColor} />
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 18,
                    paddingTop: 10,
                    borderTop: `1px solid ${EARNINGS_BORDER}`,
                    opacity: noteReveal,
                  }}
                >
                  <span style={{ fontFamily: LONG_SANS, fontSize: 17, color: 'rgba(243,241,236,0.86)' }}>
                    {activeKpi.filingNote || activeKpi.whyItMovesStock}
                  </span>
                </div>
                <BeatProgressTrack progress={kpiProg} color={kColor} height={4} />
              </div>
            </div>

            {/* Rechts: Progressive KPI-Rail */}
            <div style={{ flex: 0.95, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.8, color: LONG_MUTED }}>
                OPERATIONAL DRIVERS
              </div>
              {kpis.map((k, idx) => {
                const rf = sync.kpiRevealFrames[k.id] ?? 0
                const revealed = frame >= rf
                const isAct = k.id === activeKpi.id
                const col = k.yoyPct == null ? accent : k.yoyPct >= 0 ? LONG_GRUEN : LONG_ROT
                const ent = revealed ? spring({ frame: Math.max(0, frame - rf), fps, config: { damping: 16, mass: 0.72 } }) : 0

                if (!revealed) {
                  return (
                    <div
                      key={k.id}
                      style={{
                        flex: 1,
                        borderRadius: 16,
                        padding: '16px 20px',
                        border: `1px dashed ${EARNINGS_BORDER}`,
                        background: 'rgba(243,241,236,0.015)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>DRIVER 0{idx + 1}</span>
                      <span style={{ fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED, opacity: 0.6 }}>UPCOMING ···</span>
                    </div>
                  )
                }

                return (
                  <div
                    key={k.id}
                    style={{
                      flex: 1,
                      borderRadius: 16,
                      padding: '16px 20px',
                      background: EARNINGS_CARD,
                      border: `1.5px solid ${isAct ? mitAlpha(col, 0.85) : EARNINGS_BORDER}`,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      opacity: isAct ? ent : ent * 0.74,
                      transform: `scale(${isAct ? 1.02 : 1})`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {isAct && <LivePulseDot color={col} frame={frame} size={5} />}
                        <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 18, color: LONG_TEXT }}>{k.name}</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 8 }}>
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: LONG_TEXT }}>
                        {formatAnimatedDisplay(k.actualDisplay, Math.min(1, (frame - rf) / 16))}
                      </span>
                      {k.yoyDisplay && <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 13, color: col }}>{k.yoyDisplay}</span>}
                    </div>
                    {isAct && <BeatProgressTrack progress={kpiProg} color={col} height={2.5} />}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </AbsoluteFill>
    )
  }

  const segments = (ex.segments ?? []).slice(0, 5)
  const pf = ex.forensicQuality?.pullForward
  const pfColor = pf?.detected ? LONG_ROT : LONG_GRUEN
  const inPullForwardStage = frame >= sync.pullForwardFrame || focus.includes('pull_forward')

  // =========================================================================
  // STUFE C: DEMAND DURABILITY / PULL-FORWARD DETECTIVE STAGE
  // =========================================================================
  if (inPullForwardStage) {
    const pfLocalF = Math.max(0, frame - sync.pullForwardFrame)
    const pfEnter = spring({ frame: pfLocalF, fps, config: { damping: 17, mass: 0.76 } })
    const pfCam = computeLivingCameraStyle(pfLocalF, Math.max(45, durationInFrames - sync.pullForwardFrame), 1.016)
    const sweep = interpolate(pfLocalF, [0, 38], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })

    return (
      <AbsoluteFill style={{ padding: '78px 96px 52px', justifyContent: 'space-between', opacity: pfEnter, ...pfCam }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 18 }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2.2, color: pfColor }}>
              DEMAND DURABILITY &amp; PULL-FORWARD CHECK
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 50, color: LONG_TEXT, marginTop: 4 }}>
              Is This Growth Sustainable?
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {segments.slice(0, 3).map((s) => (
              <span
                key={s.id}
                style={{
                  padding: '6px 12px',
                  borderRadius: 10,
                  background: EARNINGS_CARD,
                  border: `1px solid ${EARNINGS_BORDER}`,
                  fontFamily: LONG_MONO,
                  fontSize: 12,
                  color: LONG_TEXT,
                }}
              >
                {s.name}: <strong style={{ color: accent }}>{s.actualDisplay}</strong>
              </span>
            ))}
          </div>
        </div>

        <div
          style={{
            flex: 1,
            margin: '20px 0 16px',
            background: EARNINGS_CARD,
            border: `1.5px solid ${mitAlpha(pfColor, 0.75)}`,
            borderRadius: 24,
            padding: '34px 40px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <LivePulseDot color={pfColor} frame={frame} size={8} />
              <span
                style={{
                  padding: '7px 16px',
                  borderRadius: 999,
                  background: mitAlpha(pfColor, 0.16),
                  border: `1px solid ${mitAlpha(pfColor, 0.55)}`,
                  fontFamily: LONG_MONO,
                  fontWeight: 900,
                  fontSize: 14,
                  letterSpacing: 1.5,
                  color: pfColor,
                }}
              >
                {pf?.detected ? '▲ PULL-FORWARD / TIMING WATCH' : '✓ ORGANIC DEMAND CONFIRMED'}
              </span>
            </div>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>CHANNEL &amp; ORDER AUDIT</span>
          </div>

          <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 34, color: LONG_TEXT, lineHeight: 1.32 }}>
            {pf?.summary || 'No material tariff pull-forward orders or calendar distortion flagged.'}
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontFamily: LONG_SANS, fontSize: 17, color: LONG_MUTED }}>
                {pf?.evidenceQuote ? `Filing Evidence: “${pf.evidenceQuote.slice(0, 120)}”` : 'Balanced segment demand vs. cyclical order timing'}
              </span>
              <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, color: accent }}>NEXT: CHAPTER 03 →</span>
            </div>
            <BeatProgressTrack progress={sweep} color={pfColor} height={4} />
          </div>
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // STUFE B: SEGMENT DONUT + ANIMIERTE MIX-BALKEN
  // =========================================================================
  const localF = Math.max(0, frame - sync.segmentsStart)
  const enter = spring({ frame: localF, fps, config: { damping: 17, mass: 0.78 } })
  const donutProg = spring({ frame: Math.max(0, localF - 3), fps, config: { damping: 18, mass: 0.85 } })
  const camSeg = computeLivingCameraStyle(localF, Math.max(45, sync.pullForwardFrame - sync.segmentsStart), 1.015)
  const maxSegShare = Math.max(...segments.map((s) => s.sharePct ?? 0), 1)
  const maxSegVal = Math.max(...segments.map((s) => Math.abs(s.actualValue ?? 0)), 1)
  const segSpan = Math.max(30, sync.pullForwardFrame - sync.segmentsStart)
  const segProgress = Math.min(1, localF / segSpan)

  return (
    <AbsoluteFill style={{ padding: '78px 96px 52px', justifyContent: 'space-between', opacity: enter, ...camSeg }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: accent }}>
            REVENUE ENGINE &amp; SEGMENT ARCHITECTURE
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 52, color: LONG_TEXT, marginTop: 4 }}>
            Where the Growth Came From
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

      <div style={{ display: 'flex', gap: 26, flex: 1, margin: '18px 0 12px', alignItems: 'stretch' }}>
        {/* Links: Donut-Ring */}
        {segments.length > 0 && (
          <div
            style={{
              flex: 0.78,
              background: EARNINGS_CARD,
              border: `1px solid ${EARNINGS_BORDER}`,
              borderRadius: 22,
              padding: '24px 26px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ width: '100%', fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.7, color: LONG_MUTED }}>
              REVENUE MIX SHARE
            </div>
            <SegmentMixDonutSvg segments={segments} accent={accent} progress={donutProg} focusId={focus} />
            <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>
              <span>{segments.length} SEGMENTS</span>
              <span style={{ color: accent }}>LIVE BREAKDOWN</span>
            </div>
          </div>
        )}

        {/* Rechts: Mix-Balken */}
        <div
          style={{
            flex: 1.5,
            background: EARNINGS_CARD,
            border: `1px solid ${mitAlpha(accent, 0.45)}`,
            borderRadius: 22,
            padding: '24px 30px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.8, color: LONG_MUTED }}>
            <span>SEGMENT &amp; GEOGRAPHY BREAKDOWN</span>
            <span>ACTUAL · MIX · YOY</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, margin: '10px 0' }}>
            {(segments.length > 0 ? segments : ex.focusKpis.map((k) => ({
              id: k.id,
              name: k.name,
              actualValue: k.actualValue,
              priorYearValue: k.priorYearValue,
              unit: k.unit,
              actualDisplay: k.actualDisplay,
              sharePct: null,
              yoyPct: k.yoyPct,
              yoyDisplay: k.yoyDisplay,
              note: k.whyItMovesStock,
              sourceDoc: k.sourceDoc,
              evidenceQuote: k.evidenceQuote,
              groundingStatus: k.groundingStatus,
            }))).map((seg, idx) => {
              const barGrow = spring({ frame: Math.max(0, localF - idx * 5), fps, config: { damping: 16, mass: 0.72 } })
              const ratio =
                seg.sharePct != null
                  ? Math.max(10, (seg.sharePct / maxSegShare) * 100)
                  : Math.max(10, (Math.abs(seg.actualValue ?? 0) / maxSegVal) * 100)
              const yoyUp = seg.yoyPct != null ? seg.yoyPct >= 0 : true
              const yoyColor = seg.yoyPct == null ? EARNINGS_SILVER : yoyUp ? LONG_GRUEN : LONG_ROT
              const isSegFocused = focus === seg.id.toLowerCase()

              return (
                <div
                  key={seg.id}
                  style={{
                    padding: '9px 14px',
                    borderRadius: 12,
                    background: isSegFocused ? 'rgba(243,241,236,0.05)' : 'transparent',
                    border: `1px solid ${isSegFocused ? mitAlpha(accent, 0.55) : 'transparent'}`,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 7 }}>
                    <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 20, color: LONG_TEXT }}>{seg.name}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexShrink: 0 }}>
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 24, color: LONG_TEXT }}>
                        {formatAnimatedDisplay(seg.actualDisplay, barGrow)}
                      </span>
                      {seg.sharePct != null && (
                        <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: accent }}>{seg.sharePct.toFixed(1)}%</span>
                      )}
                      {seg.yoyDisplay && (
                        <span
                          style={{
                            padding: '3px 9px',
                            borderRadius: 8,
                            background: mitAlpha(yoyColor, 0.14),
                            border: `1px solid ${mitAlpha(yoyColor, 0.42)}`,
                            fontFamily: LONG_MONO,
                            fontWeight: 800,
                            fontSize: 12,
                            color: yoyColor,
                          }}
                        >
                          {seg.yoyDisplay}
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ height: 9, borderRadius: 5, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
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

          <BeatProgressTrack progress={segProgress} color={accent} height={3} />
        </div>
      </div>
    </AbsoluteFill>
  )
}
