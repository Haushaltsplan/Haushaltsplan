/**
 * Kapitel 6: Bewertung & Historischer Fair-Value-Korridor (GEMINI.md).
 * - Zeigt die 3 aussagekräftigsten Multiples (Forward P/E, EV/EBITDA, FCF Yield — EV/Sales nur wenn unprofitabel).
 * - Bewertungs-Korridor-Chart:
 *     * Gestrichelte Mittellinie = eigener 10-Jahres-Durchschnitt
 *     * Günstiger Bereich leicht grün hinterlegt, teurer Bereich leicht rot
 *     * Aktueller Punkt pulsiert mit dynamischem Tag (z. B. "-17% vs. 10Y Avg")
 */
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { SourceBadge } from '../components/PatternInterrupts'
import { SAFE_ZONE, SMOOTH_SPRING_CONFIG, antiDeadAirCameraTransform } from '../motion-safe'
import { activeBeatAt, type TimedBeat } from '../timeline-v2'
import type { ValuationMetricSeries, VideoPlan } from '../../../../lib/youtube/longform-v2/types'
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_PANEL,
  LONG_ROT,
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from '../../long-look'

const X0 = 170
const X1 = 1720
const Y0 = 300
const Y1 = 842 // Sicher oberhalb der 132px-Caption-Safe-Zone (1080 - 132 = 948)

function fmtMetric(v: number | null, unit: 'x' | 'pct'): string {
  if (v == null) return '—'
  return unit === 'pct' ? `${v.toFixed(1)}%` : `${v.toFixed(1)}x`
}

export function Ch06ValuationCorridor({
  plan,
  beats,
  durationInFrames,
}: {
  plan: VideoPlan
  beats: TimedBeat[]
  durationInFrames: number
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const d = plan.data.chapter6
  const accent = plan.accentColor || '#E9B44C'
  const { beat } = activeBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const metrics = d.metrics
  let activeIdx = metrics.findIndex((m) => focus.includes(m.id))
  if (activeIdx < 0) {
    const third = Math.max(1, Math.floor(durationInFrames / Math.max(1, metrics.length)))
    activeIdx = Math.min(metrics.length - 1, Math.floor(frame / third))
  }
  const active: ValuationMetricSeries | undefined = metrics[activeIdx] ?? metrics[0]
  if (!active) return null

  const switchFrame = beats.find((b) => (b.focusTarget ?? '').includes(active.id))?.localFrom ?? 0
  const grow = spring({ frame: Math.max(0, frame - switchFrame), fps, config: SMOOTH_SPRING_CONFIG })
  const drift = antiDeadAirCameraTransform(frame, beat?.localFrom ?? 0, beat?.localTo ?? durationInFrames)

  const pts = active.series
  const n = pts.length
  const allVals = [...pts.map((p) => p.value), active.current ?? 0, active.tenYearAvg ?? 0].filter((v) => v > 0)
  const maxV = Math.max(...allVals, 10) * 1.18
  const minV = Math.max(0, Math.min(...allVals, maxV) * 0.72)

  // +1 Slot rechts für den aktuellen pulsierenden Punkt ("NOW")
  const totalSlots = Math.max(2, n + 1)
  const x = (i: number) => X0 + ((X1 - X0) * i) / (totalSlots - 1)
  const y = (v: number) => Y1 - ((Y1 - Y0) * (v - minV)) / Math.max(0.1, maxV - minV)

  const avgY = active.tenYearAvg != null ? y(active.tenYearAvg) : (Y0 + Y1) / 2
  const curVal = active.current ?? pts[pts.length - 1]?.value ?? active.tenYearAvg ?? 0
  const curX = x(totalSlots - 1)
  const curY = y(curVal)

  const histPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ')
  const connectToNow =
    n > 0 ? `M ${x(n - 1).toFixed(1)} ${y(pts[n - 1]!.value).toFixed(1)} L ${curX.toFixed(1)} ${curY.toFixed(1)}` : ''

  // Pulsieren des aktuellen Datenpunkts
  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.16)
  const isCheaper = active.isCheaperThanAvg === true
  const tagColor = isCheaper ? LONG_GRUEN : LONG_ROT
  const deltaText =
    active.deltaVsAvgPct != null
      ? `${active.deltaVsAvgPct > 0 ? '+' : ''}${Math.round(active.deltaVsAvgPct)}% vs. 10Y Avg`
      : 'Current'

  // Bei FCF Yield ist oberhalb des 10Y-Schnitts günstiger (Grün), bei P/E und EV/EBITDA unterhalb (Grün)
  const topZoneColor = active.higherIsCheaper ? LONG_GRUEN : LONG_ROT
  const bottomZoneColor = active.higherIsCheaper ? LONG_ROT : LONG_GRUEN

  return (
    <AbsoluteFill style={{ padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom + 24}px`, transform: drift }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: accent }}>
            HISTORICAL FAIR-VALUE CORRIDOR · 10Y OWN HISTORY
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 58, color: LONG_TEXT, marginTop: 6 }}>
            {active.label} vs. 10-Year Average
          </div>
        </div>

        {/* 3-Multiples-Tab-Leiste oben rechts (inaktive gedimmt auf 30 %) */}
        <div style={{ display: 'flex', gap: 14 }}>
          {metrics.map((m, idx) => {
            const isSel = idx === activeIdx
            const c = m.isCheaperThanAvg ? LONG_GRUEN : LONG_ROT
            return (
              <div
                key={m.id}
                style={{
                  background: LONG_PANEL,
                  border: `1.5px solid ${isSel ? c : 'rgba(243,241,236,0.10)'}`,
                  borderRadius: 16,
                  padding: '12px 20px',
                  opacity: isSel ? 1 : 0.3,
                  minWidth: 185,
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>{m.label.toUpperCase()}</div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 28, color: isSel ? c : LONG_TEXT, marginTop: 4 }}>
                  {fmtMetric(m.current, m.unit)}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Korridor SVG */}
      <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
        {/* Obere & Untere Korridor-Hinterlegung */}
        <rect x={X0} y={Y0} width={X1 - X0} height={Math.max(0, avgY - Y0)} fill={mitAlpha(topZoneColor, 0.08)} />
        <rect x={X0} y={avgY} width={X1 - X0} height={Math.max(0, Y1 - avgY)} fill={mitAlpha(bottomZoneColor, 0.09)} />

        {/* Zonen-Labels */}
        <text x={X0 + 18} y={Y0 + 30} fill={mitAlpha(topZoneColor, 0.72)} fontFamily={LONG_MONO} fontSize={14} fontWeight={700}>
          {active.higherIsCheaper ? 'ATTRACTIVE YIELD ZONE (ABOVE 10Y AVG)' : 'PREMIUM ZONE (ABOVE 10Y AVG)'}
        </text>
        <text x={X0 + 18} y={Y1 - 18} fill={mitAlpha(bottomZoneColor, 0.78)} fontFamily={LONG_MONO} fontSize={14} fontWeight={700}>
          {active.higherIsCheaper ? 'COMPRESSED YIELD ZONE (BELOW 10Y AVG)' : 'DISCOUNT ZONE (BELOW 10Y AVG)'}
        </text>

        {/* Y-Achse Ticks */}
        {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
          const val = minV + (maxV - minV) * t
          const yy = y(val)
          return (
            <g key={i}>
              <line x1={X0} y1={yy} x2={X1} y2={yy} stroke={LONG_LINIE} strokeWidth={1.2} />
              <text x={X0 - 18} y={yy + 6} textAnchor="end" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={17}>
                {fmtMetric(val, active.unit)}
              </text>
            </g>
          )
        })}

        {/* 10-Jahres-Durchschnitt als gestrichelte Mittellinie */}
        {active.tenYearAvg != null && (
          <g>
            <line x1={X0} y1={avgY} x2={X1} y2={avgY} stroke="#F3F1EC" strokeWidth={2.5} strokeDasharray="10 8" opacity={0.8} />
            <rect x={X0 + 18} y={avgY - 36} width={240} height={30} rx={8} fill="#141417" stroke="rgba(243,241,236,0.3)" />
            <text x={X0 + 138} y={avgY - 16} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_MONO} fontWeight={700} fontSize={15}>
              10Y AVG · {fmtMetric(active.tenYearAvg, active.unit)}
            </text>
          </g>
        )}

        {/* Historische Kurve */}
        {histPath && <path d={histPath} fill="none" stroke={accent} strokeWidth={4.5} strokeLinejoin="round" opacity={grow} />}
        {connectToNow && <path d={connectToNow} fill="none" stroke={tagColor} strokeWidth={4} strokeDasharray="6 5" opacity={grow} />}

        {pts.map((p, i) => (
          <g key={p.year}>
            <circle cx={x(i)} cy={y(p.value)} r={6} fill={accent} stroke="#0C0C0E" strokeWidth={2.5} opacity={grow} />
            <text x={x(i)} y={Y1 + 36} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={17}>
              {p.year}
            </text>
          </g>
        ))}

        {/* Pulsierender aktueller Punkt ("NOW") + Tag */}
        <circle cx={curX} cy={curY} r={14 + pulse * 14} fill={mitAlpha(tagColor, 0.25 * (1 - pulse * 0.5))} />
        <circle cx={curX} cy={curY} r={11} fill={tagColor} stroke="#0C0C0E" strokeWidth={3.5} />
        <text x={curX} y={Y1 + 36} textAnchor="middle" fill={tagColor} fontFamily={LONG_MONO} fontWeight={800} fontSize={18}>
          NOW
        </text>

        {/* Floating Tag am aktuellen Punkt */}
        <g transform={`translate(${curX - 270}, ${Math.max(Y0 + 16, Math.min(Y1 - 110, curY - 46))})`}>
          <rect width={250} height={82} rx={16} fill="#121216" stroke={tagColor} strokeWidth={2} />
          <text x={20} y={32} fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontWeight={900} fontSize={28}>
            {fmtMetric(active.current, active.unit)}
          </text>
          <text x={20} y={62} fill={tagColor} fontFamily={LONG_MONO} fontWeight={700} fontSize={17}>
            {deltaText}
          </text>
        </g>
      </svg>
      <SourceBadge source={beat?.source ?? beat?.sourceLabel ?? '10Y Historical Multiples & TTM Data'} accent={accent} />
    </AbsoluteFill>
  )
}
