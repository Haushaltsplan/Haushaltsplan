/**
 * Kapitel 2 (01:15 – 02:55): Growth Engine: Segments & Stock-Moving KPIs
 * Cleanes Dark-UI (#0A0A0C / EARNINGS_CARD) im exakten Stil von Kapitel 1:
 * - Ruhige Ease-Out-Transitions (250–350ms), kein Wackeln, kein Dauer-Pulsieren.
 * - Akt 1: 1:1 synchronisierter KPI-Spotlight (abwechselnd Trajectory-Bars & Radial-Arc-Gauge)
 *          + Anti-Spoiler Live-Driver-Rail (echte KPI-Namen mit UP NEXT statt DRIVER 02).
 * - Akt 2: Segment-Donut + horizontale Mix-Balken mit Live-Stimmen-Highlight pro Segment.
 * - Akt 3: Kompakter Demand-Durability-/Pull-Forward-Check (2 knappe Bullets + Chapter-03-Bridge).
 */
import { useMemo } from 'react'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { formatMetricValue } from '../../../lib/youtube/earnings/earnings-math'
import { computeEarningsCh02Sync, fitCleanBullet } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsFocusKpi, EarningsSegmentRow, EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
import { bereinigeFirmenname } from '../../../lib/youtube/longform/longform-sync'
import { EarningsCompanyLogo } from '../components/EarningsCompanyLogo'
import {
  AccentSheenOverlay,
  BeatProgressTrack,
  StaticStatusDot,
  TimelineStepPills,
  easeOutCubic,
  formatAnimatedDisplay,
  sceneOpacity,
} from '../components/EarningsMotion'
import {
  EARNINGS_BLUE,
  EARNINGS_BORDER,
  EARNINGS_CARD,
  EARNINGS_DONUT_PALETTE,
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
  resolveKpiSemanticColor,
  resolveYoYGrowthColor,
} from '../earnings-look'
import { activeEarningsBeatAt, type TimedEarningsBeat } from '../earnings-timeline'

function KpiTrajectoryBarSvg({ kpi, grow, localF, color, currency }: { kpi: EarningsFocusKpi; grow: number; localF: number; color: string; currency: string }) {
  const vals = [kpi.priorYearValue, kpi.consensusValue, kpi.actualValue].filter(
    (v): v is number => v != null && Number.isFinite(v),
  )
  const maxVal = Math.max(...vals.map((v) => Math.abs(v)), 0.0001)
  const baseY = 216
  const maxH = 124
  const hOf = (v: number | null | undefined) =>
    v != null && Number.isFinite(v) ? Math.max(20, (Math.abs(v) / maxVal) * maxH) : 0

  const priorDisp = kpi.priorYearValue != null ? formatMetricValue(kpi.priorYearValue, kpi.unit, currency) : ''
  const consDisp = kpi.consensusValue != null ? formatMetricValue(kpi.consensusValue, kpi.unit, currency) : ''

  const cols: Array<{ key: string; label: string; display: string; value: number | null; fill: string; x: number }> = []
  if (kpi.priorYearValue != null && kpi.consensusValue != null) {
    cols.push({ key: 'prior', label: 'PRIOR YEAR', display: priorDisp, value: kpi.priorYearValue, fill: 'rgba(243,241,236,0.24)', x: 76 })
    cols.push({ key: 'cons', label: 'CONSENSUS', display: consDisp, value: kpi.consensusValue, fill: 'rgba(243,241,236,0.44)', x: 244 })
    cols.push({ key: 'act', label: 'ACTUAL', display: kpi.actualDisplay, value: kpi.actualValue, fill: color, x: 412 })
  } else if (kpi.priorYearValue != null) {
    cols.push({ key: 'prior', label: 'PRIOR YEAR', display: priorDisp, value: kpi.priorYearValue, fill: 'rgba(243,241,236,0.3)', x: 140 })
    cols.push({ key: 'act', label: 'ACTUAL', display: kpi.actualDisplay, value: kpi.actualValue, fill: color, x: 360 })
  } else {
    cols.push({ key: 'act', label: 'ACTUAL', display: kpi.actualDisplay, value: kpi.actualValue ?? 1, fill: color, x: 246 })
  }

  const consH = hOf(kpi.consensusValue)
  const consY = baseY - consH
  const badgePop = easeOutCubic(localF, 5, 8)

  return (
    <svg width="100%" height={268} viewBox="0 0 600 268" style={{ display: 'block' }}>
      {[0.25, 0.5, 0.75, 1].map((r) => (
        <line key={r} x1={34} y1={baseY - maxH * r} x2={566} y2={baseY - maxH * r} stroke="rgba(243,241,236,0.06)" strokeWidth={1} />
      ))}
      <line x1={34} y1={baseY} x2={566} y2={baseY} stroke="rgba(243,241,236,0.24)" strokeWidth={1.6} />

      {cols.map((c, idx) => {
        const stag = Math.max(0, Math.min(1, grow * 1.12 - idx * 0.08))
        const h = hOf(c.value) * stag
        return (
          <g key={c.key}>
            <rect x={c.x} y={baseY - h} width={104} height={Math.max(0, h)} rx={10} fill={c.fill} />
            {c.display && (
              <text
                x={c.x + 52}
                y={baseY - h - 12}
                textAnchor="middle"
                fill={c.key === 'act' ? LONG_TEXT : 'rgba(243,241,236,0.72)'}
                fontFamily={LONG_DISPLAY}
                fontSize={c.key === 'act' ? 24 : 20}
                fontWeight={900}
              >
                {c.display}
              </text>
            )}
            <text
              x={c.x + 52}
              y={baseY + 28}
              textAnchor="middle"
              fill={c.key === 'act' ? color : 'rgba(243,241,236,0.68)'}
              fontFamily={LONG_MONO}
              fontSize={14.5}
              fontWeight={c.key === 'act' ? 800 : 700}
            >
              {c.label}
            </text>
          </g>
        )
      })}

      {kpi.consensusValue != null && (
        <g opacity={grow}>
          <line x1={50} y1={consY} x2={550} y2={consY} stroke="#F3F1EC" strokeDasharray="5 5" strokeWidth={1.8} opacity={0.55} />
        </g>
      )}
      {kpi.yoyDisplay && (
        <g opacity={badgePop}>
          <rect x={388} y={12} width={180} height={32} rx={16} fill={mitAlpha(color, 0.18)} stroke={color} strokeWidth={1.4} />
          <text x={478} y={33} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={14} fontWeight={800}>
            {kpi.yoyDisplay}
          </text>
        </g>
      )}
    </svg>
  )
}

function KpiMomentumArcSvg({ kpi, grow, localF, color, currency }: { kpi: EarningsFocusKpi; grow: number; localF: number; color: string; currency: string }) {
  const cx = 186
  const cy = 152
  const r = 104
  const startDeg = -205
  const spanDeg = 230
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
  const pop = easeOutCubic(localF, 4, 8)
  const compactReason = fitCleanBullet(kpi.whyItMovesStock, kpi.filingNote || 'Key forward operating driver.', { maxLen: 56 })
  const consDisp = kpi.consensusValue != null ? formatMetricValue(kpi.consensusValue, kpi.unit, currency) : null
  const priorDisp = kpi.priorYearValue != null ? formatMetricValue(kpi.priorYearValue, kpi.unit, currency) : null

  return (
    <svg width="100%" height={268} viewBox="0 0 600 268" style={{ display: 'block' }}>
      <path d={arcPath(startDeg + spanDeg)} fill="none" stroke="rgba(243,241,236,0.1)" strokeWidth={18} strokeLinecap="round" />
      <path d={arcPath(Math.max(startDeg + 4, actDeg))} fill="none" stroke={color} strokeWidth={18} strokeLinecap="round" />
      <circle cx={tip.x} cy={tip.y} r={8} fill="#F3F1EC" stroke={color} strokeWidth={3} opacity={grow} />

      <text x={cx} y={cy - 10} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={14} fontWeight={800}>
        {kpi.yoyDisplay || 'ACTUAL PRINT'}
      </text>
      <text x={cx} y={cy + 30} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontSize={36} fontWeight={900}>
        {formatAnimatedDisplay(kpi.actualDisplay, grow)}
      </text>

      {/* Kompakte visuelle Vergleichs-Karten rechts statt Textwand */}
      <g opacity={pop}>
        <rect x={326} y={32} width={246} height={92} rx={16} fill="rgba(243,241,236,0.035)" stroke="rgba(243,241,236,0.12)" />
        <text x={346} y={60} fill="rgba(243,241,236,0.62)" fontFamily={LONG_MONO} fontSize={13.5} fontWeight={700}>
          {consDisp ? 'VS. CONSENSUS' : priorDisp ? 'VS. PRIOR YEAR' : 'DRIVER SIGNAL'}
        </text>
        <text x={346} y={102} fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontSize={28} fontWeight={900}>
          {consDisp || priorDisp || kpi.status || 'KEY DRIVER'}
        </text>

        <rect x={326} y={138} width={246} height={104} rx={16} fill="rgba(243,241,236,0.035)" stroke={mitAlpha(color, 0.35)} />
        <text x={346} y={166} fill={color} fontFamily={LONG_MONO} fontSize={13.5} fontWeight={800}>
          STOCK CATALYST
        </text>
        <foreignObject x={344} y={174} width={210} height={62}>
          <div style={{ fontFamily: LONG_SANS, fontSize: 16, color: LONG_TEXT, lineHeight: 1.32, fontWeight: 600 }}>
            {compactReason}
          </div>
        </foreignObject>
      </g>
    </svg>
  )
}

function KpiDeltaTrackSvg({ kpi, grow, localF, color, currency }: { kpi: EarningsFocusKpi; grow: number; localF: number; color: string; currency: string }) {
  const vals = [kpi.priorYearValue, kpi.consensusValue, kpi.actualValue].filter(
    (v): v is number => v != null && Number.isFinite(v),
  )
  const minV = vals.length ? Math.min(...vals) * 0.8 : 0
  const maxV = vals.length ? Math.max(...vals) * 1.12 : 100
  const span = Math.max(maxV - minV, 1)
  const x0 = 56
  const trackW = 488
  const toX = (v: number) => x0 + Math.max(0.05, Math.min(0.95, (v - minV) / span)) * trackW

  const xPrior = kpi.priorYearValue != null ? toX(kpi.priorYearValue) : null
  const xCons = kpi.consensusValue != null ? toX(kpi.consensusValue) : null
  const xAct = kpi.actualValue != null ? toX(kpi.actualValue) : x0 + trackW * 0.72
  const anchorX = xPrior ?? xCons ?? x0
  const lineEnd = anchorX + (xAct - anchorX) * grow
  const pop = easeOutCubic(localF, 12, 12)
  const priorDisp = kpi.priorYearValue != null ? formatMetricValue(kpi.priorYearValue, kpi.unit, currency) : null
  const consDisp = kpi.consensusValue != null ? formatMetricValue(kpi.consensusValue, kpi.unit, currency) : null
  const priorLabelX = xPrior != null ? Math.min(502, Math.max(98, xPrior)) : null
  const rawEstX = xCons != null ? Math.min(502, Math.max(98, xCons)) : null
  const estLabelX =
    rawEstX != null
      ? Math.abs(rawEstX - lineEnd) < 90
        ? Math.min(502, Math.max(98, rawEstX < lineEnd ? rawEstX - 65 : rawEstX + 65))
        : rawEstX
      : null
  const deltaPillW = kpi.yoyDisplay ? Math.min(460, Math.max(220, (kpi.yoyDisplay.length + 8) * 10.5)) : 220

  return (
    <svg width="100%" height={268} viewBox="0 0 600 268" style={{ display: 'block' }}>
      {[0, 0.25, 0.5, 0.75, 1].map((r) => (
        <line key={r} x1={x0 + trackW * r} y1={84} x2={x0 + trackW * r} y2={176} stroke="rgba(243,241,236,0.06)" strokeWidth={1} />
      ))}
      <rect x={x0} y={120} width={trackW} height={18} rx={9} fill="rgba(243,241,236,0.08)" />

      {/* Delta span fill */}
      <rect
        x={Math.min(anchorX, lineEnd)}
        y={120}
        width={Math.max(8, Math.abs(lineEnd - anchorX))}
        height={18}
        rx={9}
        fill={color}
        opacity={0.85}
      />

      {xPrior != null && priorDisp && priorLabelX != null && (
        <g>
          <circle cx={xPrior} cy={129} r={9} fill="#121216" stroke="rgba(243,241,236,0.65)" strokeWidth={3} />
          <text x={priorLabelX} y={178} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={13.5} fontWeight={700}>
            PRIOR: {priorDisp}
          </text>
        </g>
      )}
      {xCons != null && consDisp && estLabelX != null && (
        <g>
          <line x1={xCons} y1={68} x2={xCons} y2={164} stroke="#F3F1EC" strokeWidth={2.4} strokeDasharray="4 4" />
          <text x={estLabelX} y={58} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_MONO} fontSize={13.5} fontWeight={700}>
            EST: {consDisp}
          </text>
        </g>
      )}

      <g opacity={grow}>
        <circle cx={lineEnd} cy={129} r={14} fill={mitAlpha(color, 0.24)} />
        <circle cx={lineEnd} cy={129} r={8} fill="#F3F1EC" stroke={color} strokeWidth={3.5} />
        <text x={Math.min(502, Math.max(98, lineEnd))} y={104} textAnchor="middle" fill={color} fontFamily={LONG_DISPLAY} fontSize={26} fontWeight={900}>
          {kpi.actualDisplay}
        </text>
      </g>

      {kpi.yoyDisplay && (
        <g opacity={pop}>
          <rect x={x0} y={204} width={deltaPillW} height={36} rx={18} fill={mitAlpha(color, 0.16)} stroke={color} strokeWidth={1.3} />
          <text x={x0 + deltaPillW / 2} y={228} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={15} fontWeight={800}>
            DELTA: {kpi.yoyDisplay}
          </text>
        </g>
      )}
    </svg>
  )
}

function SegmentMixDonutSvg({
  segments,
  accent,
  progress,
  activeIdx,
}: {
  segments: EarningsSegmentRow[]
  accent: string
  progress: number
  activeIdx: number
}) {
  const r = 104
  const cx = 148
  const cy = 148
  const circ = 2 * Math.PI * r
  const palette = EARNINGS_DONUT_PALETTE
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
    return { seg, idx, rawFrac, startFrac, color: palette[idx % palette.length]! }
  })

  const activeSlice = (activeIdx >= 0 ? slices[activeIdx] : undefined) ?? slices[0]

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
            strokeWidth={isHit ? 32 : 25}
            strokeDasharray={`${dash.toFixed(1)} ${circ.toFixed(1)}`}
            transform={`rotate(${rot.toFixed(1)} ${cx} ${cy})`}
            opacity={activeSlice && !isHit ? 0.36 : 1}
          />
        )
      })}
      {activeSlice && (
        <g>
          <text x={cx} y={cy - 10} textAnchor="middle" fill={activeSlice.color} fontFamily={LONG_MONO} fontSize={14} fontWeight={800}>
            {activeSlice.seg.sharePct != null ? `${activeSlice.seg.sharePct.toFixed(1)}% MIX` : 'SEGMENT MIX'}
          </text>
          <text x={cx} y={cy + 22} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontSize={27} fontWeight={900}>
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
  const ex = plan.extraction
  const accent = plan.accentColor || '#E9B44C'
  const cleanCompany = bereinigeFirmenname(ex.companyName)
  const { beat } = activeEarningsBeatAt(beats, frame)
  const focus = (beat?.focusTarget ?? '').toLowerCase()

  const sync = useMemo(
    () => computeEarningsCh02Sync({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const showSegments = sync.showSegmentsAt(frame, beat?.visualType)

  // =========================================================================
  // AKT 1: 1:1 SYNCHRONISIERTER KPI SPOTLIGHT + LIVE DRIVER RAIL
  // =========================================================================
  if (!showSegments) {
    const rawKpis = ex.focusKpis.slice(0, 4)
    const orderedKpis = sync.orderedKpiIds
      .map((id) => rawKpis.find((k) => k.id === id))
      .filter((k): k is EarningsFocusKpi => Boolean(k))
    const kpis = orderedKpis.length > 0 ? orderedKpis : rawKpis

    const activeRange = sync.activeKpiRangeAt(frame, focus)
    const activeIdx = Math.max(0, kpis.findIndex((k) => k.id === (activeRange?.id ?? kpis[0]?.id)))
    const activeKpi = kpis[activeIdx] ?? kpis[0]
    const revealedCount = Math.max(1, kpis.filter((k) => frame >= (sync.kpiRevealFrames[k.id] ?? 0)).length)

    const kpiStart = activeKpi ? (sync.kpiRevealFrames[activeKpi.id] ?? 0) : 0
    const localF = Math.max(0, frame - kpiStart)
    const stageEnter = sceneOpacity(frame)
    const kpiEnter = sceneOpacity(localF, 11, 0.72)
    const grow = easeOutCubic(localF, 2, 28)
    const noteReveal = easeOutCubic(localF, 16, 12)
    const kpiProg = activeRange?.progress ?? Math.min(1, localF / 85)
    const kColor = activeKpi ? resolveKpiSemanticColor(activeKpi) : EARNINGS_BLUE
    const conciseKpiNote = activeKpi
      ? fitCleanBullet(
          activeKpi.filingNote || activeKpi.whyItMovesStock,
          `${activeKpi.name} printed ${activeKpi.actualDisplay}.`,
          { maxLen: 88 },
        )
      : ''

    return (
      <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: stageEnter }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={42} variant="badge" />
              <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 2, color: accent, fontWeight: 700 }}>
                CHAPTER 02 · OPERATIONAL DRIVERS ({revealedCount}/{kpis.length})
              </div>
              <TimelineStepPills current={0} total={3} color={accent} />
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 6, lineHeight: 1.06 }}>
              What Actually Moved {ex.ticker}
            </div>
          </div>
          {beat?.highlightBadge && (
            <span
              style={{
                padding: '8px 16px',
                borderRadius: 999,
                background: mitAlpha(accent, 0.16),
                border: `1px solid ${mitAlpha(accent, 0.48)}`,
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 13.5,
                color: accent,
                flexShrink: 0,
              }}
            >
              {beat.highlightBadge}
            </span>
          )}
        </div>

        {activeKpi && (
          <div style={{ display: 'flex', gap: 26, flex: 1, margin: '16px 0 12px', alignItems: 'stretch' }}>
            {/* Links: Aktive KPI-Bühne */}
            <div
              style={{
                flex: 1.72,
                background: EARNINGS_CARD,
                border: `1.5px solid ${mitAlpha(kColor, 0.72)}`,
                borderRadius: 22,
                padding: '26px 32px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: '0 24px 64px rgba(0, 0, 0, 0.42)',
                position: 'relative',
                overflow: 'hidden',
                opacity: kpiEnter,
                transform: `translateY(${((1 - kpiEnter) * 10).toFixed(2)}px)`,
              }}
            >
              <AccentSheenOverlay localFrame={localF} startFrame={0} durationFrames={26} color={kColor} />
              <div style={{ position: 'absolute', right: 20, bottom: 54, pointerEvents: 'none' }}>
                <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={kColor} size={108} variant="watermark" />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <StaticStatusDot color={kColor} size={6} />
                    <span style={{ fontFamily: LONG_MONO, fontSize: 12.5, letterSpacing: 1.6, color: kColor, fontWeight: 700 }}>
                      DRIVER {activeIdx + 1}/{kpis.length} · ACTIVE SPOTLIGHT
                    </span>
                  </div>
                  <div style={{ fontFamily: LONG_SERIF, fontSize: 40, color: LONG_TEXT, marginTop: 6 }}>
                    {activeKpi.name}
                  </div>
                </div>

                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>ACTUAL PRINT</div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 44, color: LONG_TEXT, lineHeight: 1.05 }}>
                    {formatAnimatedDisplay(activeKpi.actualDisplay, Math.min(1, localF / 12))}
                  </div>
                  {activeKpi.yoyDisplay && (
                    <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 16, color: kColor, marginTop: 4 }}>
                      {activeKpi.yoyDisplay}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '8px 0' }}>
                {activeIdx % 3 === 0 ? (
                  <KpiTrajectoryBarSvg kpi={activeKpi} grow={grow} localF={localF} color={kColor} currency={ex.currency} />
                ) : activeIdx % 3 === 1 ? (
                  <KpiMomentumArcSvg kpi={activeKpi} grow={grow} localF={localF} color={kColor} currency={ex.currency} />
                ) : (
                  <KpiDeltaTrackSvg kpi={activeKpi} grow={grow} localF={localF} color={kColor} currency={ex.currency} />
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  style={{
                    paddingTop: 12,
                    borderTop: `1px solid ${EARNINGS_BORDER}`,
                    opacity: noteReveal,
                    fontFamily: LONG_SANS,
                    fontSize: 19,
                    color: 'rgba(243,241,236,0.9)',
                    lineHeight: 1.35,
                  }}
                >
                  • {conciseKpiNote}
                </div>
                <BeatProgressTrack progress={kpiProg} color={kColor} height={4} />
              </div>
            </div>

            {/* Rechts: Schritt-für-Schritt Live Driver Rail (Zero Spoiler vor Sprachnennung!) */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.8, color: LONG_MUTED, paddingLeft: 4 }}>
                OPERATIONAL DRIVERS · {revealedCount} / {kpis.length}
              </div>
              {kpis.map((k) => {
                const rf = sync.kpiRevealFrames[k.id] ?? 0
                const revealed = frame >= rf
                const isAct = k.id === activeKpi.id
                const col = resolveKpiSemanticColor(k)
                const ent = revealed ? easeOutCubic(frame - rf, 0, 9) : 0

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
                        gap: 10,
                      }}
                    >
                      <span
                        style={{
                          fontFamily: LONG_SANS,
                          fontWeight: 600,
                          fontSize: 17.5,
                          color: 'rgba(243,241,236,0.72)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {k.name}
                      </span>
                      <span
                        style={{
                          padding: '4px 11px',
                          borderRadius: 999,
                          background: 'rgba(243,241,236,0.05)',
                          border: `1px solid ${EARNINGS_BORDER}`,
                          fontFamily: LONG_MONO,
                          fontSize: 11.5,
                          fontWeight: 700,
                          letterSpacing: 1.1,
                          color: LONG_MUTED,
                          flexShrink: 0,
                        }}
                      >
                        UP NEXT
                      </span>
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
                      opacity: ent * (isAct ? 1 : 0.72),
                      transform: `translateY(${((1 - ent) * 8).toFixed(2)}px) scale(1)`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        {isAct && <StaticStatusDot color={col} size={5} />}
                        <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 18.5, color: LONG_TEXT }}>{k.name}</span>
                      </div>
                      {k.yoyDisplay && (
                        <span
                          style={{
                            padding: '4px 10px',
                            borderRadius: 999,
                            background: mitAlpha(col, 0.16),
                            fontFamily: LONG_MONO,
                            fontWeight: 800,
                            fontSize: 12.5,
                            color: col,
                            flexShrink: 0,
                          }}
                        >
                          {k.yoyDisplay}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 8 }}>
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: LONG_TEXT }}>
                        {formatAnimatedDisplay(k.actualDisplay, Math.min(1, (frame - rf) / 10))}
                      </span>
                      <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 12.5, color: isAct ? col : LONG_MUTED }}>
                        {isAct ? 'IN FOCUS' : '✓ COVERED'}
                      </span>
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
  // AKT 3: DEMAND DURABILITY / PULL-FORWARD CHECK (KEINE TEXTWAND)
  // =========================================================================
  if (inPullForwardStage) {
    const pfLocalF = Math.max(0, frame - sync.pullForwardFrame)
    const pfEnter = sceneOpacity(pfLocalF)
    const auditStep1 = easeOutCubic(pfLocalF, 4, 14)
    const auditStep2 = easeOutCubic(pfLocalF, 18, 14)
    const sweep = Math.max(0, Math.min(1, pfLocalF / Math.max(24, durationInFrames - sync.pullForwardFrame)))
    const headlineVerdict = fitCleanBullet(
      pf?.summary,
      pf?.detected
        ? 'Potential demand pull-forward flagged in order timing.'
        : 'Organic demand confirmed without pull-forward distortion.',
      { maxLen: 92 },
    )
    const subBullet = fitCleanBullet(
      pf?.evidenceQuote,
      'Channel inventory and segment mix track cleanly.',
      { maxLen: 88 },
    )

    return (
      <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: pfEnter }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 18 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={42} variant="badge" />
              <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 2, color: pfColor, fontWeight: 700 }}>
                DEMAND DURABILITY · PULL-FORWARD CHECK
              </div>
              <TimelineStepPills current={2} total={3} color={pfColor} />
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 6 }}>
              Is This Growth Sustainable?
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {segments.slice(0, 3).map((s) => (
              <span
                key={s.id}
                style={{
                  padding: '6px 13px',
                  borderRadius: 10,
                  background: EARNINGS_CARD,
                  border: `1px solid ${EARNINGS_BORDER}`,
                  fontFamily: LONG_MONO,
                  fontSize: 13,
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
            margin: '14px 0 108px',
            background: EARNINGS_CARD,
            border: `1.5px solid ${mitAlpha(pfColor, 0.72)}`,
            borderRadius: 22,
            padding: '32px 38px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          <AccentSheenOverlay localFrame={pfLocalF} startFrame={2} durationFrames={28} color={pfColor} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <StaticStatusDot color={pfColor} size={7} />
              <span
                style={{
                  padding: '7px 18px',
                  borderRadius: 999,
                  background: mitAlpha(pfColor, 0.16),
                  border: `1px solid ${mitAlpha(pfColor, 0.55)}`,
                  fontFamily: LONG_MONO,
                  fontWeight: 900,
                  fontSize: 15,
                  letterSpacing: 1.4,
                  color: pfColor,
                }}
              >
                {pf?.detected ? '▲ PULL-FORWARD / TIMING WATCH' : '✓ ORGANIC DEMAND CONFIRMED'}
              </span>
            </div>
            <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED }}>CHANNEL &amp; ORDER AUDIT</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: 28, alignItems: 'center', margin: '12px 0' }}>
            {/* Visueller Signal-Meter statt nur Text */}
            <div
              style={{
                padding: '24px 26px',
                borderRadius: 18,
                background: 'rgba(243,241,236,0.03)',
                border: `1px solid ${EARNINGS_BORDER}`,
              }}
            >
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, letterSpacing: 1.4 }}>
                DEMAND QUALITY SIGNAL
              </div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 38, color: pfColor, marginTop: 8 }}>
                {pf?.detected ? 'WATCH TIMING' : 'DURABLE'}
              </div>
              <div style={{ marginTop: 16 }}>
                <BeatProgressTrack progress={pf?.detected ? 0.52 * auditStep1 : 0.92 * auditStep1} color={pfColor} height={8} />
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div
                style={{
                  fontFamily: LONG_DISPLAY,
                  fontWeight: 800,
                  fontSize: 28,
                  color: LONG_TEXT,
                  lineHeight: 1.32,
                  opacity: auditStep1,
                  transform: `translateY(${((1 - auditStep1) * 10).toFixed(2)}px)`,
                }}
              >
                {headlineVerdict}
              </div>
              <div
                style={{
                  fontFamily: LONG_SANS,
                  fontSize: 19,
                  color: LONG_MUTED,
                  lineHeight: 1.38,
                  opacity: auditStep2,
                  transform: `translateY(${((1 - auditStep2) * 10).toFixed(2)}px)`,
                }}
              >
                • {subBullet}
              </div>
            </div>
          </div>

          {/* Kollisionsschutz: NEXT-Hinweis links unten statt rechts unten (frei für SilentSubscribeBanner!) */}
          <div style={{ paddingBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 10 }}>
              <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 14, color: accent }}>NEXT: CHAPTER 03 →</span>
              <span style={{ fontFamily: LONG_SANS, fontSize: 17, color: LONG_MUTED }}>
                Margins, Cash Flow &amp; Balance Sheet Check
              </span>
            </div>
            <div style={{ maxWidth: 960 }}>
              <BeatProgressTrack progress={sweep} color={pfColor} height={4} />
            </div>
          </div>
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // AKT 2: SEGMENT DONUT + ANIMIERTE MIX-BALKEN MIT 1:1 STIMMEN-HIGHLIGHT
  // =========================================================================
  const localF = Math.max(0, frame - sync.segmentsStart)
  const enter = sceneOpacity(localF)
  const donutProg = easeOutCubic(localF, 2, 34)
  const maxSegShare = Math.max(...segments.map((s) => s.sharePct ?? 0), 1)
  const maxSegVal = Math.max(...segments.map((s) => Math.abs(s.actualValue ?? 0)), 1)
  const segSpan = Math.max(30, sync.pullForwardFrame - sync.segmentsStart)
  const segProgress = Math.min(1, localF / segSpan)
  const activeSegIdx = sync.activeSegmentIndexAt(frame, focus)

  const displayRows =
    segments.length > 0
      ? segments
      : ex.focusKpis.map((k) => ({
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
        }))

  return (
    <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: enter }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={42} variant="badge" />
            <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 2, color: accent, fontWeight: 700 }}>
              REVENUE ENGINE &amp; SEGMENT MIX
            </div>
            <TimelineStepPills current={1} total={3} color={accent} />
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 6 }}>
            Where the Growth Came From
          </div>
        </div>
        {beat?.highlightBadge && (
          <span
            style={{
              padding: '8px 16px',
              borderRadius: 999,
              background: mitAlpha(accent, 0.16),
              border: `1px solid ${mitAlpha(accent, 0.48)}`,
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 13.5,
              color: accent,
            }}
          >
            {beat.highlightBadge}
          </span>
        )}
      </div>

      <div style={{ display: 'flex', gap: 26, flex: 1, margin: '16px 0 12px', alignItems: 'stretch' }}>
        {segments.length > 0 && (
          <div
            style={{
              flex: 0.78,
              background: EARNINGS_CARD,
              border: `1.5px solid ${EARNINGS_BORDER}`,
              borderRadius: 22,
              padding: '24px 26px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ width: '100%', fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.6, color: LONG_MUTED }}>
              REVENUE MIX SHARE
            </div>
            <SegmentMixDonutSvg segments={segments} accent={accent} progress={donutProg} activeIdx={activeSegIdx} />
            <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>
              <span>{segments.length} SEGMENTS</span>
              <span
                style={{
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: mitAlpha(accent, 0.14),
                  border: `1px solid ${mitAlpha(accent, 0.4)}`,
                  color: accent,
                  fontWeight: 800,
                  fontSize: 12,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: 210,
                }}
              >
                {segments[activeSegIdx]?.name?.toUpperCase() || 'ACTIVE MIX'}
                {segments[activeSegIdx]?.yoyDisplay ? ` · ${segments[activeSegIdx]!.yoyDisplay}` : ''}
              </span>
            </div>
          </div>
        )}

        <div
          style={{
            flex: 1.5,
            background: EARNINGS_CARD,
            border: `1.5px solid ${mitAlpha(accent, 0.5)}`,
            borderRadius: 22,
            padding: '24px 30px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.6, color: LONG_MUTED }}>
            <span>SEGMENT &amp; GEOGRAPHY BREAKDOWN</span>
            <span>ACTUAL · MIX · YOY</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, margin: '10px 0' }}>
            {displayRows.map((seg, idx) => {
              const barGrow = easeOutCubic(localF, idx * 6, 22)
              const ratio =
                seg.sharePct != null
                  ? Math.max(10, (seg.sharePct / maxSegShare) * 100)
                  : Math.max(10, (Math.abs(seg.actualValue ?? 0) / maxSegVal) * 100)
              const yoyColor = resolveYoYGrowthColor(seg.yoyPct)
              const segBarColor =
                seg.yoyPct == null
                  ? EARNINGS_BLUE
                  : seg.yoyPct > 0.1
                    ? LONG_GRUEN
                    : seg.yoyPct < -0.1
                      ? LONG_ROT
                      : EARNINGS_SILVER
              const isSegFocused = activeSegIdx === idx

              return (
                <div
                  key={seg.id}
                  style={{
                    padding: '10px 14px',
                    borderRadius: 12,
                    background: isSegFocused ? 'rgba(243,241,236,0.05)' : 'transparent',
                    border: `1.5px solid ${isSegFocused ? mitAlpha(accent, 0.65) : 'transparent'}`,
                    opacity: activeSegIdx >= 0 && !isSegFocused ? 0.45 : 1,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 7 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {isSegFocused && <StaticStatusDot color={accent} size={5} />}
                      <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 21, color: LONG_TEXT }}>{seg.name}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexShrink: 0 }}>
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 24, color: LONG_TEXT }}>
                        {formatAnimatedDisplay(seg.actualDisplay, barGrow)}
                      </span>
                      {seg.sharePct != null && (
                        <span style={{ fontFamily: LONG_MONO, fontSize: 14.5, color: accent, fontWeight: 700 }}>{seg.sharePct.toFixed(1)}%</span>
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
                            fontSize: 13.5,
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
                        background: segBarColor,
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>

          <BeatProgressTrack progress={segProgress} color={accent} height={4} />
        </div>
      </div>
    </AbsoluteFill>
  )
}
