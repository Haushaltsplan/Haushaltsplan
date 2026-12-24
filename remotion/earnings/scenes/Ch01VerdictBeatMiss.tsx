/**
 * Kapitel 1 (00:00 – 01:15): The Verdict: Beat, Miss & Market Reaction
 * Breaking-News-Template ohne Intro-Card, mit ruhigen 250–350ms Ease-Out-Transitions,
 * strengem 1:1 Audio-Visual-Sync, Anti-Spoiler-Scoreboard und visuellen Quality-Charts:
 * - AKT 1 (~0–12s): Breaking-Earnings-Screen sofort ab Frame 0 (links Kurschart, rechts zentraler Kontrast).
 * - AKT 2: 1:1 synchronisierter Kennzahlen-Spotlight links + Step-by-Step Live-Scoreboard rechts (keine Spoiler).
 * - AKT 3: Visueller Earnings Quality Check (3 Daten-Karten mit synchronem Fokus: GAAP Bridge, FX, Core vs. Headline).
 * - AKT 4 (~letzte 10s): Sauberer 4er-Scorecard-Recap + einzeilige Leitfrage zu Kapitel 2.
 */
import { useMemo } from 'react'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import {
  computeEarningsCh01Sync,
  deriveCh01HookContrast,
  deriveCh01QualityCards,
  deriveCh01ReactionAnalysis,
  extractCh01GuidingQuestion,
  resolveMetricBeatMissStatus,
  type Ch01QualityCardsData,
} from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { BeatMissStatus, EarningsMetricRow, EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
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
import { EstimateVsActualCard } from '../components/EstimateVsActualCard'
import {
  EARNINGS_AMBER,
  EARNINGS_BLUE,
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
  resolveSemanticToneColor,
} from '../earnings-look'
import { activeEarningsBeatAt, type TimedEarningsBeat } from '../earnings-timeline'

function metricStatusColor(status: BeatMissStatus): string {
  return status === 'BEAT' ? LONG_GRUEN : status === 'MISS' ? LONG_ROT : EARNINGS_SILVER
}

function toneColor(tone: 'green' | 'red' | 'amber' | 'neutral'): string {
  return resolveSemanticToneColor(tone)
}

/**
 * Ruhiger, institutioneller After-Hours-Reaktionschart (ohne Oszillation oder Dauer-Pulsieren).
 */
function HeroReactionChart({
  pct,
  color,
  session,
  progress,
  embedded = false,
}: {
  pct: number | null
  color: string
  session: string
  progress: number
  embedded?: boolean
}) {
  const dir = pct == null ? 0 : pct > 0.2 ? 1 : pct < -0.2 ? -1 : 0
  const baseY = 188
  const pts: [number, number][] =
    dir > 0
      ? [
          [40, 194],
          [110, 190],
          [185, 192],
          [250, 187],
          [275, 184],
          [320, 128],
          [395, 102],
          [480, 114],
          [575, 78],
          [660, 68],
          [735, 58],
        ]
      : dir < 0
        ? [
            [40, 178],
            [110, 182],
            [185, 179],
            [250, 184],
            [275, 188],
            [320, 242],
            [395, 266],
            [480, 252],
            [575, 286],
            [660, 294],
            [735, 304],
          ]
        : [
            [40, 188],
            [140, 184],
            [250, 190],
            [275, 188],
            [360, 176],
            [470, 196],
            [595, 182],
            [735, 186],
          ]

  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]} ${p[1].toFixed(1)}`).join(' ')
  const areaD = `${lineD} L 735 335 L 40 335 Z`
  const totalLen = 960
  const clampedProg = Math.max(0, Math.min(1, progress))
  const dashOffset = totalLen * (1 - clampedProg)
  const endPt = pts[pts.length - 1]!
  const rawPctLabel = pct != null ? `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%` : 'PRINT'
  const animPctLabel = pct != null ? formatAnimatedDisplay(rawPctLabel, Math.min(1, clampedProg * 1.15)) : 'PRINT'

  const svgChart = (
    <svg width="100%" height={embedded ? 285 : 360} viewBox="0 0 775 345" style={{ display: 'block' }}>
      <defs>
        <linearGradient id="heroReactGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.32} />
          <stop offset="100%" stopColor={color} stopOpacity={0.0} />
        </linearGradient>
      </defs>

      {[80, 134, baseY, 242, 296].map((y, idx) => (
        <line
          key={y}
          x1={32}
          y1={y}
          x2={748}
          y2={y}
          stroke={idx === 2 ? 'rgba(243,241,236,0.28)' : 'rgba(243,241,236,0.06)'}
          strokeDasharray={idx === 2 ? '6 5' : undefined}
          strokeWidth={idx === 2 ? 1.4 : 1}
        />
      ))}

      <line x1={275} y1={24} x2={275} y2={326} stroke="rgba(243,241,236,0.34)" strokeDasharray="4 4" strokeWidth={1.5} />
      <text x={44} y={baseY - 12} fill="rgba(243,241,236,0.55)" fontFamily={LONG_MONO} fontSize={12}>
        REGULAR CLOSE
      </text>
      <text x={286} y={36} fill={color} fontFamily={LONG_MONO} fontSize={12} fontWeight={700}>
        EARNINGS RELEASE
      </text>

      <path d={areaD} fill="url(#heroReactGrad)" opacity={Math.max(0, Math.min(1, (clampedProg - 0.12) / 0.85))} />
      <path
        d={lineD}
        fill="none"
        stroke={color}
        strokeWidth={4.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={totalLen}
        strokeDashoffset={dashOffset}
      />

      {clampedProg >= 0.88 && (
        <g>
          <circle cx={endPt[0]} cy={endPt[1]} r={11} fill={mitAlpha(color, 0.24)} />
          <circle cx={endPt[0]} cy={endPt[1]} r={5.5} fill={color} stroke="#0A0A0C" strokeWidth={2} />
        </g>
      )}
    </svg>
  )

  if (embedded) return svgChart

  return (
    <div
      style={{
        background: EARNINGS_CARD,
        border: `1.5px solid ${mitAlpha(color, 0.55)}`,
        borderRadius: 22,
        padding: '26px 30px',
        boxShadow: '0 24px 64px rgba(0, 0, 0, 0.45)',
        position: 'relative',
        overflow: 'hidden',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <StaticStatusDot color={color} size={6} />
          <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.8, color: LONG_MUTED }}>
            {session.toUpperCase()} PRICE REACTION
          </span>
        </div>
        <div
          style={{
            padding: '6px 15px',
            borderRadius: 999,
            background: mitAlpha(color, 0.16),
            border: `1px solid ${mitAlpha(color, 0.5)}`,
            fontFamily: LONG_MONO,
            fontWeight: 800,
            fontSize: 20,
            color,
          }}
        >
          {animPctLabel}
        </div>
      </div>

      {svgChart}
    </div>
  )
}

function MiniReactionSparkline({ pct, color, progress }: { pct: number | null; color: string; progress: number }) {
  const dir = pct == null ? 0 : pct > 0.2 ? 1 : pct < -0.2 ? -1 : 0
  const points: [number, number][] =
    dir > 0
      ? [
          [4, 26],
          [26, 25],
          [44, 25],
          [56, 20],
          [68, 11],
          [84, 8],
          [104, 6],
        ]
      : dir < 0
        ? [
            [4, 8],
            [26, 9],
            [44, 10],
            [56, 17],
            [68, 24],
            [84, 27],
            [104, 29],
          ]
        : [
            [4, 18],
            [28, 18],
            [48, 16],
            [64, 20],
            [84, 17],
            [104, 18],
          ]
  const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]} ${p[1].toFixed(1)}`).join(' ')
  const dashLen = 140
  const offset = dashLen * (1 - Math.max(0, Math.min(1, progress)))
  const endPt = points[points.length - 1]!

  return (
    <svg width={104} height={32} viewBox="0 0 110 34" style={{ display: 'block' }}>
      <line x1={4} y1={18} x2={106} y2={18} stroke="rgba(243,241,236,0.14)" strokeDasharray="3 3" strokeWidth={1} />
      <path
        d={pathD}
        fill="none"
        stroke={color}
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={dashLen}
        strokeDashoffset={offset}
      />
      {progress >= 0.85 && <circle cx={endPt[0]} cy={endPt[1]} r={3.5} fill={color} />}
    </svg>
  )
}

/**
 * Spotlight-Visualisierung 0: Vorzeichenbewusster 2- oder 3-Säulen-Vergleich (ruhiger Ease-Out).
 */
function VerticalComparisonChartSvg({
  metric,
  grow,
  localF,
  color,
}: {
  metric: EarningsMetricRow
  grow: number
  localF: number
  color: string
}) {
  const vals = [metric.priorYearValue, metric.consensusValue, metric.actualValue].filter(
    (v): v is number => v != null && Number.isFinite(v),
  )
  const hasNegative = vals.some((v) => v < 0)
  const maxVal = Math.max(...vals.map((v) => Math.abs(v)), 0.0001)
  const badgePop = easeOutCubic(localF, 5, 8)

  const cols: Array<{ key: string; label: string; display: string; value: number | null; fill: string; x: number }> = []
  if (metric.priorYearValue != null) {
    cols.push({ key: 'prior', label: 'PRIOR YEAR', display: metric.priorYearValue.toFixed(Math.abs(metric.priorYearValue) >= 100 ? 0 : 2), value: metric.priorYearValue, fill: 'rgba(243,241,236,0.22)', x: 85 })
    cols.push({ key: 'cons', label: 'CONSENSUS', display: metric.consensusDisplay, value: metric.consensusValue, fill: 'rgba(243,241,236,0.44)', x: 250 })
    cols.push({ key: 'act', label: 'ACTUAL', display: metric.actualDisplay, value: metric.actualValue, fill: color, x: 415 })
  } else {
    cols.push({ key: 'cons', label: 'CONSENSUS', display: metric.consensusDisplay, value: metric.consensusValue, fill: 'rgba(243,241,236,0.44)', x: 145 })
    cols.push({ key: 'act', label: 'ACTUAL', display: metric.actualDisplay, value: metric.actualValue, fill: color, x: 365 })
  }

  // Vorheriges Jahr sauber mit Vorzeichen/Einheit aus actualDisplay ableiten (ohne Mathe)
  const formatPriorDisplay = (v: number): string => {
    const unitPrefix = metric.actualDisplay.match(/^[-+]?([$€£¥])/)?.[1] ?? ''
    const unitSuffix = metric.actualDisplay.match(/([BMK%])$/)?.[1] ?? ''
    const sign = v < 0 ? '-' : ''
    const abs = Math.abs(v)
    const numStr = unitSuffix === '%' ? abs.toFixed(1) : abs >= 100 ? abs.toFixed(0) : abs.toFixed(2)
    return `${sign}${unitPrefix}${numStr}${unitSuffix}`
  }

  if (hasNegative) {
    const zeroY = 148
    const halfH = 76
    const hOf = (v: number | null | undefined) =>
      v != null && Number.isFinite(v) ? Math.max(14, (Math.abs(v) / maxVal) * halfH) : 0
    const consY =
      metric.consensusValue != null
        ? metric.consensusValue >= 0
          ? zeroY - hOf(metric.consensusValue)
          : zeroY + hOf(metric.consensusValue)
        : zeroY

    return (
      <svg width="100%" height={272} viewBox="0 0 600 272" style={{ display: 'block' }}>
        {[-1, -0.5, 0.5, 1].map((r) => (
          <line
            key={r}
            x1={32}
            y1={zeroY - halfH * r}
            x2={568}
            y2={zeroY - halfH * r}
            stroke="rgba(243,241,236,0.06)"
            strokeWidth={1}
          />
        ))}
        <line x1={32} y1={zeroY} x2={568} y2={zeroY} stroke="rgba(243,241,236,0.32)" strokeWidth={1.6} />

        {cols.map((c) => {
          const val = c.value ?? 0
          const h = hOf(val) * grow
          const isNeg = val < 0
          const y = isNeg ? zeroY : zeroY - h
          const barValLabel = c.key === 'prior' && c.value != null ? formatPriorDisplay(c.value) : c.display
          const valY = isNeg ? Math.min(262, zeroY + h + 22) : Math.max(24, zeroY - h - 10)
          return (
            <g key={c.key}>
              <rect x={c.x} y={y} width={96} height={Math.max(0, h)} rx={8} fill={c.fill} />
              <text
                x={c.x + 48}
                y={valY}
                textAnchor="middle"
                fill={c.key === 'act' ? LONG_TEXT : 'rgba(243,241,236,0.82)'}
                fontFamily={LONG_DISPLAY}
                fontSize={c.key === 'act' ? 20 : 17}
                fontWeight={c.key === 'act' ? 900 : 700}
                opacity={Math.min(1, grow * 1.15)}
              >
                {barValLabel}
              </text>
              <text
                x={c.x + 48}
                y={isNeg ? zeroY - 12 : zeroY + 24}
                textAnchor="middle"
                fill={c.key === 'act' ? color : 'rgba(243,241,236,0.72)'}
                fontFamily={LONG_MONO}
                fontSize={14}
                fontWeight={c.key === 'act' ? 800 : 600}
              >
                {c.label}
              </text>
            </g>
          )
        })}

        {metric.consensusValue != null && (
          <g opacity={grow}>
            <line x1={48} y1={consY} x2={552} y2={consY} stroke="#F3F1EC" strokeDasharray="5 5" strokeWidth={1.6} opacity={0.55} />
            <rect
              x={418}
              y={10}
              width={150}
              height={30}
              rx={15}
              fill={mitAlpha(color, 0.2)}
              stroke={color}
              strokeWidth={1.3}
              opacity={badgePop}
            />
            <text x={493} y={30} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={15} fontWeight={800} opacity={badgePop}>
              {metric.deltaDisplay}
            </text>
          </g>
        )}
      </svg>
    )
  }

  const baseY = 230
  const maxH = 136
  const hOf = (v: number | null | undefined) =>
    v != null && Number.isFinite(v) ? Math.max(18, (Math.abs(v) / maxVal) * maxH) : 0
  const consH = hOf(metric.consensusValue)
  const consY = baseY - consH

  return (
    <svg width="100%" height={272} viewBox="0 0 600 272" style={{ display: 'block' }}>
      {[0.25, 0.5, 0.75, 1].map((r) => (
        <line
          key={r}
          x1={32}
          y1={baseY - maxH * r}
          x2={568}
          y2={baseY - maxH * r}
          stroke="rgba(243,241,236,0.06)"
          strokeWidth={1}
        />
      ))}
      <line x1={32} y1={baseY} x2={568} y2={baseY} stroke="rgba(243,241,236,0.22)" strokeWidth={1.5} />

      {cols.map((c) => {
        const h = hOf(c.value) * grow
        const y = baseY - h
        const barValLabel = c.key === 'prior' && c.value != null ? formatPriorDisplay(c.value) : c.display
        return (
          <g key={c.key}>
            <rect x={c.x} y={y} width={96} height={Math.max(0, h)} rx={10} fill={c.fill} />
            <text
              x={c.x + 48}
              y={Math.max(44, y - 10)}
              textAnchor="middle"
              fill={c.key === 'act' ? LONG_TEXT : 'rgba(243,241,236,0.82)'}
              fontFamily={LONG_DISPLAY}
              fontSize={c.key === 'act' ? 21 : 18}
              fontWeight={c.key === 'act' ? 900 : 700}
              opacity={Math.min(1, grow * 1.15)}
            >
              {barValLabel}
            </text>
            <text
              x={c.x + 48}
              y={baseY + 26}
              textAnchor="middle"
              fill={c.key === 'act' ? color : 'rgba(243,241,236,0.68)'}
              fontFamily={LONG_MONO}
              fontSize={14}
              fontWeight={c.key === 'act' ? 800 : 600}
            >
              {c.label}
            </text>
          </g>
        )
      })}

      {metric.consensusValue != null && (
        <g opacity={grow}>
          <line x1={48} y1={consY} x2={552} y2={consY} stroke="#F3F1EC" strokeDasharray="5 5" strokeWidth={1.8} opacity={0.55} />
          <rect
            x={418}
            y={8}
            width={150}
            height={30}
            rx={15}
            fill={mitAlpha(color, 0.2)}
            stroke={color}
            strokeWidth={1.4}
            opacity={badgePop}
          />
          <text
            x={493}
            y={28}
            textAnchor="middle"
            fill={color}
            fontFamily={LONG_MONO}
            fontSize={15}
            fontWeight={800}
            opacity={badgePop}
          >
            {metric.deltaDisplay}
          </text>
        </g>
      )}
    </svg>
  )
}

/**
 * Spotlight-Visualisierung 1: Präzisions-Horizontal-Bullet-Gauge (Ease-Out).
 */
function BulletGaugeChartSvg({
  metric,
  grow,
  localF,
  color,
}: {
  metric: EarningsMetricRow
  grow: number
  localF: number
  color: string
}) {
  const vals = [metric.priorYearValue, metric.consensusValue, metric.actualValue].filter(
    (v): v is number => v != null && Number.isFinite(v),
  )
  const maxVal = Math.max(...vals.map((v) => Math.abs(v)), 0.0001)
  const x0 = 44
  const trackW = 508
  const xOf = (v: number | null | undefined) =>
    v != null && Number.isFinite(v) ? x0 + Math.max(0.08, Math.min(0.95, Math.abs(v) / (maxVal * 1.1))) * trackW : null

  const xAct = xOf(metric.actualValue) ?? x0 + trackW * 0.7
  const xCon = xOf(metric.consensusValue)
  const xPri = xOf(metric.priorYearValue)
  const actFillW = Math.max(16, (xAct - x0) * grow)
  const pop = easeOutCubic(localF, 5, 8)
  const resolvedStatus = resolveMetricBeatMissStatus(metric)

  return (
    <svg width="100%" height={240} viewBox="0 0 600 240" style={{ display: 'block' }}>
      {[0, 0.25, 0.5, 0.75, 1].map((r) => {
        const tx = x0 + trackW * r
        return <line key={r} x1={tx} y1={72} x2={tx} y2={166} stroke="rgba(243,241,236,0.08)" strokeWidth={1} />
      })}

      <rect x={x0} y={96} width={trackW} height={42} rx={12} fill="rgba(243,241,236,0.06)" />

      {xPri != null && (
        <g>
          <rect x={x0} y={108} width={Math.max(8, (xPri - x0) * grow)} height={18} rx={6} fill="rgba(243,241,236,0.18)" />
          <line x1={xPri} y1={82} x2={xPri} y2={152} stroke="rgba(243,241,236,0.45)" strokeWidth={2} strokeDasharray="3 3" />
          <text x={Math.min(522, Math.max(78, xPri))} y={178} textAnchor="middle" fill="rgba(243,241,236,0.65)" fontFamily={LONG_MONO} fontSize={14}>
            PRIOR YEAR
          </text>
        </g>
      )}

      <rect x={x0} y={104} width={actFillW} height={26} rx={8} fill={color} />
      <circle cx={x0 + actFillW} cy={117} r={6} fill="#F3F1EC" stroke={color} strokeWidth={3} opacity={grow} />

      {xCon != null && (
        <g>
          <line x1={xCon} y1={64} x2={xCon} y2={164} stroke="#F3F1EC" strokeWidth={3} />
          <text x={Math.min(482, Math.max(118, xCon))} y={48} textAnchor="middle" fill="#F3F1EC" fontFamily={LONG_MONO} fontSize={15} fontWeight={700}>
            CONSENSUS: {metric.consensusDisplay}
          </text>
        </g>
      )}

      <g opacity={pop}>
        <rect x={x0} y={190} width={276} height={36} rx={18} fill={mitAlpha(color, 0.16)} stroke={color} strokeWidth={1.3} />
        <text x={x0 + 138} y={214} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={16} fontWeight={800}>
          {resolvedStatus} · {metric.deltaDisplay}
        </text>
      </g>
    </svg>
  )
}

/**
 * Spotlight-Visualisierung 2: 240°-Radial-Performance-Arc (Ease-Out).
 */
function RadialArcGaugeSvg({
  metric,
  grow,
  localF,
  color,
}: {
  metric: EarningsMetricRow
  grow: number
  localF: number
  color: string
}) {
  const cx = 190
  const cy = 148
  const r = 104
  const startDeg = -210
  const spanDeg = 240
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

  const con = metric.consensusValue ?? metric.priorYearValue ?? metric.actualValue ?? 1
  const act = metric.actualValue ?? 1
  const ratio = con !== 0 ? Math.max(0.2, Math.min(0.96, 0.68 * (Math.abs(act) / Math.abs(con)))) : 0.72
  const consDeg = startDeg + spanDeg * 0.68
  const actDeg = startDeg + spanDeg * ratio * grow
  const actTip = polar(actDeg)
  const consTick = polar(consDeg)
  const pop = easeOutCubic(localF, 4, 8)
  const resolvedStatus = resolveMetricBeatMissStatus(metric)

  return (
    <svg width="100%" height={248} viewBox="0 0 600 248" style={{ display: 'block' }}>
      <path d={arcPath(startDeg + spanDeg)} fill="none" stroke="rgba(243,241,236,0.1)" strokeWidth={18} strokeLinecap="round" />
      <path d={arcPath(Math.max(startDeg + 4, actDeg))} fill="none" stroke={color} strokeWidth={18} strokeLinecap="round" />

      <circle cx={consTick.x} cy={consTick.y} r={7} fill="#0A0A0C" stroke="#F3F1EC" strokeWidth={2.5} />
      <circle cx={actTip.x} cy={actTip.y} r={8} fill="#F3F1EC" stroke={color} strokeWidth={3} opacity={grow} />

      <text x={cx} y={cy - 4} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={16} fontWeight={800}>
        {resolvedStatus}
      </text>
      <text x={cx} y={cy + 30} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontSize={34} fontWeight={900}>
        {formatAnimatedDisplay(metric.actualDisplay, Math.min(1, localF / 10))}
      </text>

      <g opacity={pop}>
        <rect x={342} y={40} width={232} height={160} rx={16} fill="rgba(243,241,236,0.03)" stroke="rgba(243,241,236,0.1)" />
        <text x={364} y={70} fill="rgba(243,241,236,0.62)" fontFamily={LONG_MONO} fontSize={14}>
          CONSENSUS TARGET
        </text>
        <text x={364} y={102} fill="#F3F1EC" fontFamily={LONG_DISPLAY} fontSize={28} fontWeight={800}>
          {metric.consensusDisplay}
        </text>
        <line x1={364} y1={120} x2={554} y2={120} stroke="rgba(243,241,236,0.1)" />
        <text x={364} y={148} fill="rgba(243,241,236,0.62)" fontFamily={LONG_MONO} fontSize={14}>
          SURPRISE &amp; YOY
        </text>
        <text x={364} y={179} fill={color} fontFamily={LONG_MONO} fontSize={21} fontWeight={800}>
          {metric.deltaDisplay}
        </text>
      </g>
    </svg>
  )
}

/**
 * Spotlight-Visualisierung 3: Wasserfall-Delta-Bridge (Consensus -> Surprise -> Actual).
 */
function WaterfallDeltaSvg({
  metric,
  grow,
  localF,
  color,
}: {
  metric: EarningsMetricRow
  grow: number
  localF: number
  color: string
}) {
  const con = metric.consensusValue ?? 0
  const act = metric.actualValue ?? 0
  const diff = act - con
  const minV = Math.min(0, con, act)
  const maxV = Math.max(0, con, act)
  const span = Math.max(maxV - minV, Math.abs(maxV) * 0.2, 0.01)
  const topY = 48
  const botY = minV < 0 ? 186 : 210
  const toY = (v: number) => botY - ((v - minV) / span) * (botY - topY)
  const zeroY = toY(0)
  const conY = toY(con)
  const actY = toY(act)

  const g1 = easeOutCubic(localF, 0, 14)
  const g2 = easeOutCubic(localF, 8, 14)
  const g3 = easeOutCubic(localF, 16, 14)
  const conH = Math.max(8, Math.abs(zeroY - conY)) * g1
  const conTop = con >= 0 ? zeroY - conH : zeroY
  const bridgeTop = Math.min(conY, actY)
  const bridgeH = Math.max(10, Math.abs(actY - conY)) * g2
  const actH = Math.max(8, Math.abs(zeroY - actY)) * g3
  const actTop = act >= 0 ? zeroY - actH : zeroY
  const badgePop = easeOutCubic(localF, 14, 12)

  return (
    <svg width="100%" height={260} viewBox="0 0 600 260" style={{ display: 'block' }}>
      {[0.25, 0.5, 0.75, 1].map((r) => (
        <line
          key={r}
          x1={34}
          y1={botY - (botY - topY) * r}
          x2={566}
          y2={botY - (botY - topY) * r}
          stroke="rgba(243,241,236,0.06)"
          strokeWidth={1}
        />
      ))}
      <line x1={34} y1={zeroY} x2={566} y2={zeroY} stroke="rgba(243,241,236,0.28)" strokeWidth={1.6} />

      {/* Consensus */}
      <rect x={68} y={conTop} width={104} height={conH} rx={8} fill="rgba(243,241,236,0.34)" />
      <text x={120} y={con >= 0 ? conTop - 10 : Math.min(224, conTop + conH + 20)} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontSize={20} fontWeight={800}>
        {metric.consensusDisplay}
      </text>
      <text x={120} y={248} textAnchor="middle" fill="rgba(243,241,236,0.68)" fontFamily={LONG_MONO} fontSize={14} fontWeight={700}>
        CONSENSUS
      </text>

      {/* Connector 1 */}
      <line x1={172} y1={conY} x2={248} y2={conY} stroke="rgba(243,241,236,0.45)" strokeDasharray="4 4" strokeWidth={1.6} opacity={g2} />

      {/* Delta Bridge */}
      <rect x={248} y={bridgeTop} width={104} height={bridgeH} rx={8} fill={color} opacity={0.92 * grow + 0.08} />
      <text x={300} y={Math.max(28, bridgeTop - 12)} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={16} fontWeight={900} opacity={badgePop}>
        {diff >= 0 ? '▲ ' : '▼ '}
        {metric.deltaDisplay}
      </text>
      <text x={300} y={248} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={14} fontWeight={800}>
        SURPRISE
      </text>

      {/* Connector 2 */}
      <line x1={352} y1={actY} x2={428} y2={actY} stroke={color} strokeDasharray="4 4" strokeWidth={1.6} opacity={g3} />

      {/* Actual */}
      <rect x={428} y={actTop} width={104} height={actH} rx={8} fill={color} />
      <text x={480} y={act >= 0 ? actTop - 10 : Math.min(224, actTop + actH + 20)} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontSize={22} fontWeight={900} opacity={g3}>
        {metric.actualDisplay}
      </text>
      <text x={480} y={248} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={14} fontWeight={800}>
        ACTUAL
      </text>
    </svg>
  )
}

/**
 * Akt 3 Visual 1: GAAP vs. Non-GAAP Bridge Stufen-/Säulenvergleich.
 */
function GaapBridgeSvg({
  data,
  grow,
  accent,
}: {
  data: Ch01QualityCardsData['gaapBridge']
  grow: number
  accent: string
}) {
  const gVal = data.gaapValue
  const nVal = data.nonGaapValue
  const vals = [gVal, nVal].filter((v): v is number => v != null && Number.isFinite(v))
  const maxV = vals.length ? Math.max(...vals.map((v) => Math.abs(v)), 0.01) : 1
  const baseY = 176
  const maxH = 112
  const h1 = gVal != null ? Math.max(22, (Math.abs(gVal) / maxV) * maxH) * grow : 76 * grow
  const h2 = nVal != null ? Math.max(22, (Math.abs(nVal) / maxV) * maxH) * grow : 76 * grow
  const diff = gVal != null && nVal != null ? Math.abs(nVal - gVal) : 0
  const hasGap = diff > 0.02

  return (
    <svg width="100%" height={214} viewBox="0 0 440 216" style={{ display: 'block' }}>
      <line x1={26} y1={baseY} x2={414} y2={baseY} stroke="rgba(243,241,236,0.22)" strokeWidth={1.4} />

      {/* GAAP Säule */}
      <rect x={68} y={baseY - h1} width={98} height={Math.max(0, h1)} rx={9} fill="rgba(243,241,236,0.38)" />
      <text x={117} y={baseY - h1 - 12} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontSize={26} fontWeight={900}>
        {data.gaapDisplay}
      </text>
      <text x={117} y={baseY + 26} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={14} fontWeight={700}>
        {data.gaapLabel.toUpperCase()}
      </text>

      {/* Bridge-Connector bei Abweichung */}
      {hasGap && (
        <g opacity={grow}>
          <line x1={166} y1={baseY - h1} x2={274} y2={baseY - h2} stroke={EARNINGS_AMBER} strokeDasharray="4 4" strokeWidth={1.8} />
          <rect x={174} y={Math.max(8, baseY - Math.max(h1, h2) - 34)} width={92} height={24} rx={12} fill={mitAlpha(EARNINGS_AMBER, 0.2)} stroke={EARNINGS_AMBER} strokeWidth={1} />
          <text x={220} y={Math.max(8, baseY - Math.max(h1, h2) - 34) + 17} textAnchor="middle" fill={EARNINGS_AMBER} fontFamily={LONG_MONO} fontSize={13} fontWeight={800}>
            {nVal! >= gVal! ? '+' : '-'}${diff.toFixed(2)}
          </text>
        </g>
      )}

      {/* Non-GAAP / Reported Säule */}
      <rect x={274} y={baseY - h2} width={98} height={Math.max(0, h2)} rx={9} fill={hasGap ? EARNINGS_AMBER : LONG_GRUEN} />
      <text x={323} y={baseY - h2 - 12} textAnchor="middle" fill={hasGap ? EARNINGS_AMBER : LONG_GRUEN} fontFamily={LONG_DISPLAY} fontSize={26} fontWeight={900}>
        {data.nonGaapDisplay}
      </text>
      <text x={323} y={baseY + 26} textAnchor="middle" fill={hasGap ? EARNINGS_AMBER : LONG_GRUEN} fontFamily={LONG_MONO} fontSize={14} fontWeight={800}>
        {data.nonGaapLabel.toUpperCase()}
      </text>
    </svg>
  )
}

/**
 * Akt 3 Visual 2: Reported vs. Constant Currency Doppelbalken-Vergleich.
 */
function FxComparisonSvg({
  data,
  grow,
  statusColor,
  accent,
}: {
  data: Ch01QualityCardsData['fxComparison']
  grow: number
  statusColor: string
  accent: string
}) {
  const rep = data.reportedPct ?? 10
  const cc = data.constantCurrencyPct ?? rep
  const maxAbs = Math.max(Math.abs(rep), Math.abs(cc), 1)
  const baseY = 176
  const maxH = 112
  const hRep = Math.max(20, (Math.abs(rep) / maxAbs) * maxH) * grow
  const hCc = Math.max(20, (Math.abs(cc) / maxAbs) * maxH) * grow

  return (
    <svg width="100%" height={214} viewBox="0 0 440 216" style={{ display: 'block' }}>
      <line x1={26} y1={baseY} x2={414} y2={baseY} stroke="rgba(243,241,236,0.22)" strokeWidth={1.4} />

      <rect x={78} y={baseY - hRep} width={98} height={Math.max(0, hRep)} rx={9} fill={EARNINGS_BLUE} />
      <text x={127} y={baseY - hRep - 12} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontSize={27} fontWeight={900}>
        {data.reportedDisplay}
      </text>
      <text x={127} y={baseY + 26} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={14} fontWeight={700}>
        REPORTED
      </text>

      <rect x={264} y={baseY - hCc} width={98} height={Math.max(0, hCc)} rx={9} fill={statusColor} />
      <text x={313} y={baseY - hCc - 12} textAnchor="middle" fill={statusColor} fontFamily={LONG_DISPLAY} fontSize={27} fontWeight={900}>
        {data.constantCurrencyDisplay}
      </text>
      <text x={313} y={baseY + 26} textAnchor="middle" fill={statusColor} fontFamily={LONG_MONO} fontSize={14} fontWeight={800}>
        CONSTANT FX
      </text>
    </svg>
  )
}

/**
 * Akt 3 Visual 3: Headline vs. Core EPS Kontrast-Balken (mit Nulllinie bei Vorzeichenwechsel).
 */
function OneOffContrastSvg({
  data,
  grow,
  accent,
}: {
  data: Ch01QualityCardsData['oneOffComparison']
  grow: number
  accent: string
}) {
  const hVal = data.headlineValue
  const cVal = data.coreValue
  const hasSigns = hVal != null && cVal != null && ((hVal < 0 && cVal > 0) || (hVal > 0 && cVal < 0))
  const maxAbs = Math.max(Math.abs(hVal ?? 10), Math.abs(cVal ?? 10), 1)

  if (hasSigns && hVal != null && cVal != null) {
    const zeroY = 114
    const halfH = 62
    const h1 = Math.max(16, (Math.abs(hVal) / maxAbs) * halfH) * grow
    const h2 = Math.max(16, (Math.abs(cVal) / maxAbs) * halfH) * grow
    const y1 = hVal < 0 ? zeroY : zeroY - h1
    const y2 = cVal < 0 ? zeroY : zeroY - h2

    return (
      <svg width="100%" height={214} viewBox="0 0 440 216" style={{ display: 'block' }}>
        <line x1={22} y1={zeroY} x2={418} y2={zeroY} stroke="rgba(243,241,236,0.34)" strokeWidth={1.6} />

        <rect x={64} y={y1} width={104} height={Math.max(0, h1)} rx={8} fill={hVal < 0 ? LONG_ROT : LONG_GRUEN} />
        <text
          x={116}
          y={hVal < 0 ? zeroY + h1 + 26 : zeroY - h1 - 12}
          textAnchor="middle"
          fill={hVal < 0 ? LONG_ROT : LONG_GRUEN}
          fontFamily={LONG_DISPLAY}
          fontSize={26}
          fontWeight={900}
        >
          {data.headlineDisplay}
        </text>
        <text x={116} y={hVal < 0 ? zeroY - 12 : zeroY + 24} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={13.5} fontWeight={700}>
          {data.headlineLabel.toUpperCase()}
        </text>

        <rect x={272} y={y2} width={104} height={Math.max(0, h2)} rx={8} fill={cVal >= 0 ? LONG_GRUEN : LONG_ROT} />
        <text
          x={324}
          y={cVal < 0 ? zeroY + h2 + 26 : zeroY - h2 - 12}
          textAnchor="middle"
          fill={cVal >= 0 ? LONG_GRUEN : LONG_ROT}
          fontFamily={LONG_DISPLAY}
          fontSize={26}
          fontWeight={900}
        >
          {data.coreDisplay}
        </text>
        <text x={324} y={cVal < 0 ? zeroY - 12 : zeroY + 24} textAnchor="middle" fill={cVal >= 0 ? LONG_GRUEN : LONG_ROT} fontFamily={LONG_MONO} fontSize={13.5} fontWeight={800}>
          {data.coreLabel.toUpperCase()}
        </text>
      </svg>
    )
  }

  const baseY = 176
  const maxH = 112
  const h1 = Math.max(22, (Math.abs(hVal ?? 12) / maxAbs) * maxH) * grow
  const h2 = Math.max(22, (Math.abs(cVal ?? 14) / maxAbs) * maxH) * grow
  const hBarColor = hVal != null && hVal < 0 ? LONG_ROT : EARNINGS_BLUE
  const cBarColor = cVal != null && cVal < 0 ? LONG_ROT : LONG_GRUEN

  return (
    <svg width="100%" height={214} viewBox="0 0 440 216" style={{ display: 'block' }}>
      <line x1={22} y1={baseY} x2={418} y2={baseY} stroke="rgba(243,241,236,0.22)" strokeWidth={1.4} />

      <rect x={64} y={baseY - h1} width={104} height={Math.max(0, h1)} rx={9} fill={hBarColor} />
      <text x={116} y={baseY - h1 - 12} textAnchor="middle" fill={hVal != null && hVal < 0 ? LONG_ROT : LONG_TEXT} fontFamily={LONG_DISPLAY} fontSize={26} fontWeight={900}>
        {data.headlineDisplay}
      </text>
      <text x={116} y={baseY + 26} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={13.5} fontWeight={700}>
        {data.headlineLabel.toUpperCase()}
      </text>

      <rect x={272} y={baseY - h2} width={104} height={Math.max(0, h2)} rx={9} fill={cBarColor} />
      <text x={324} y={baseY - h2 - 12} textAnchor="middle" fill={cBarColor} fontFamily={LONG_DISPLAY} fontSize={26} fontWeight={900}>
        {data.coreDisplay}
      </text>
      <text x={324} y={baseY + 26} textAnchor="middle" fill={cBarColor} fontFamily={LONG_MONO} fontSize={13.5} fontWeight={800}>
        {data.coreLabel.toUpperCase()}
      </text>
    </svg>
  )
}

export function Ch01VerdictBeatMiss({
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
    () => computeEarningsCh01Sync({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const hookContrast = useMemo(() => deriveCh01HookContrast(ex), [ex])
  const reactionAnalysis = useMemo(() => deriveCh01ReactionAnalysis(ex), [ex])
  const qualityCards = useMemo(() => deriveCh01QualityCards(plan), [plan])
  const guidingQuestion = useMemo(() => extractCh01GuidingQuestion(plan), [plan])

  const reaction = ex.stockReactionPct
  const reactionColor =
    reaction == null ? EARNINGS_SILVER : reaction > 0.2 ? LONG_GRUEN : reaction < -0.2 ? LONG_ROT : EARNINGS_SILVER
  const reactionText = reaction != null ? `${reaction > 0 ? '+' : ''}${reaction.toFixed(1)}%` : 'REACTION'

  const metrics = ex.headlineMetrics.slice(0, 4)
  const orderedMetrics = useMemo(() => {
    const byId = new Map(metrics.map((m) => [m.id, m]))
    const list = sync.orderedMetricIds.map((id) => byId.get(id)).filter((m): m is EarningsMetricRow => Boolean(m))
    return list.length > 0 ? list : metrics
  }, [metrics, sync.orderedMetricIds])

  const headlineText = plan.verdictHeadline || `${cleanCompany} ${ex.quarterLabel} Results`

  // =========================================================================
  // AKT 1A & 1B: BREAKING-EARNINGS HOOK -> AFTER-HOURS REACTION DECODER
  // =========================================================================
  if (frame < sync.scoreboardStartFrame) {
    const inReactionDrivers =
      sync.reactionDriversFrame != null && frame >= sync.reactionDriversFrame

    if (inReactionDrivers && sync.reactionDriversFrame != null) {
      const rxLocalF = Math.max(0, frame - sync.reactionDriversFrame)
      const rxEnter = sceneOpacity(rxLocalF)
      const rxSpan = Math.max(30, sync.scoreboardStartFrame - sync.reactionDriversFrame)
      const rxProg = Math.min(1, rxLocalF / rxSpan)
      const miniChartProg = easeOutCubic(rxLocalF, 0, 30)
      const hyps = reactionAnalysis.hypotheses.slice(0, 3)

      return (
        <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: rxEnter }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
              <EarningsCompanyLogo
                ticker={ex.ticker}
                companyName={cleanCompany}
                logoUrl={plan.logoUrl}
                color={accent}
                size={56}
                variant="hero"
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 12.5, letterSpacing: 1.8, color: reactionColor, fontWeight: 800 }}>
                    WHY THE MARKET REACTED · {ex.stockReactionSession.toUpperCase()}
                  </span>
                  <TimelineStepPills current={1} total={4} color={accent} />
                </div>
                <div style={{ fontFamily: LONG_SERIF, fontSize: 44, color: LONG_TEXT, marginTop: 4, lineHeight: 1.08 }}>
                  What Likely Moved {cleanCompany} {reactionText}
                </div>
              </div>
            </div>

            <span
              style={{
                padding: '9px 18px',
                borderRadius: 999,
                background: mitAlpha(reactionColor, 0.16),
                border: `1.5px solid ${mitAlpha(reactionColor, 0.55)}`,
                fontFamily: LONG_MONO,
                fontWeight: 900,
                fontSize: 14,
                letterSpacing: 1.4,
                color: reactionColor,
                flexShrink: 0,
              }}
            >
              {reactionAnalysis.marketSignalBadge}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 26, flex: 1, margin: '18px 0 12px', alignItems: 'stretch' }}>
            {/* Links: Kompakter After-Hours Chart + Signal Summary */}
            <div
              style={{
                flex: 0.92,
                background: EARNINGS_CARD,
                border: `1.5px solid ${mitAlpha(reactionColor, 0.52)}`,
                borderRadius: 22,
                padding: '22px 26px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                position: 'relative',
                overflow: 'hidden',
              }}
            >
              <AccentSheenOverlay localFrame={rxLocalF} startFrame={2} durationFrames={28} color={reactionColor} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontFamily: LONG_MONO, fontSize: 12.5, letterSpacing: 1.5, color: LONG_MUTED }}>
                  INITIAL MARKET SIGNAL
                </span>
                <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 34, color: reactionColor }}>
                  {reactionText}
                </span>
              </div>

              <div style={{ margin: '10px 0' }}>
                <HeroReactionChart
                  pct={reaction}
                  color={reactionColor}
                  session={ex.stockReactionSession}
                  progress={miniChartProg}
                  embedded
                />
              </div>

              <div style={{ fontFamily: LONG_SANS, fontSize: 17.5, color: 'rgba(243,241,236,0.88)', lineHeight: 1.35 }}>
                • {reactionAnalysis.verdictSummary}
              </div>
            </div>

            {/* Rechts: 2–3 gestaffelte Hypothesen-Karten */}
            <div style={{ flex: 1.28, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 4px' }}>
                <span style={{ fontFamily: LONG_MONO, fontSize: 12.5, letterSpacing: 1.8, color: LONG_MUTED }}>
                  ANALYST HYPOTHESES · KEY DRIVERS
                </span>
                <span style={{ fontFamily: LONG_MONO, fontSize: 12, color: accent, fontWeight: 700 }}>
                  {hyps.length} FORCES
                </span>
              </div>

              {hyps.map((h, idx) => {
                const startStagger = idx * Math.min(28, Math.max(12, Math.round(rxSpan * 0.18)))
                const hEnter = easeOutCubic(rxLocalF, startStagger, 12)
                const isCardActive = rxLocalF >= startStagger && (idx === hyps.length - 1 || rxLocalF < (idx + 1) * Math.min(28, Math.max(12, Math.round(rxSpan * 0.18))))
                const hColor = h.impact === 'BULLISH' ? LONG_GRUEN : h.impact === 'BEARISH' ? LONG_ROT : EARNINGS_AMBER
                const arrow = h.impact === 'BULLISH' ? '▲' : h.impact === 'BEARISH' ? '▼' : '◆'
                return (
                  <div
                    key={h.id}
                    style={{
                      flex: 1,
                      background: EARNINGS_CARD,
                      border: `1.5px solid ${mitAlpha(hColor, isCardActive ? 0.88 : hEnter > 0.2 ? 0.56 : 0.16)}`,
                      borderRadius: 18,
                      padding: '18px 24px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      opacity: 0.25 + 0.75 * hEnter,
                      transform: `translateX(${((1 - hEnter) * 20).toFixed(2)}px)`,
                      boxShadow: isCardActive ? `0 16px 40px ${mitAlpha(hColor, 0.14)}` : 'none',
                      position: 'relative',
                      overflow: 'hidden',
                    }}
                  >
                    <AccentSheenOverlay localFrame={rxLocalF} startFrame={startStagger + 1} durationFrames={22} color={hColor} />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <span
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 8,
                            background: mitAlpha(hColor, 0.18),
                            border: `1px solid ${mitAlpha(hColor, 0.52)}`,
                            fontFamily: LONG_MONO,
                            fontSize: 12,
                            fontWeight: 900,
                            color: hColor,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          0{idx + 1}
                        </span>
                        <span
                          style={{
                            padding: '4px 10px',
                            borderRadius: 999,
                            background: mitAlpha(hColor, 0.16),
                            border: `1px solid ${mitAlpha(hColor, 0.5)}`,
                            fontFamily: LONG_MONO,
                            fontSize: 11.5,
                            fontWeight: 800,
                            color: hColor,
                            flexShrink: 0,
                          }}
                        >
                          {arrow} {h.weightLabel}
                        </span>
                        <span
                          style={{
                            fontFamily: LONG_DISPLAY,
                            fontWeight: 800,
                            fontSize: 22,
                            color: LONG_TEXT,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {h.driverTitle}
                        </span>
                      </div>

                      <span
                        style={{
                          padding: '4px 11px',
                          borderRadius: 8,
                          background: 'rgba(243,241,236,0.06)',
                          border: `1px solid ${EARNINGS_BORDER}`,
                          fontFamily: LONG_MONO,
                          fontSize: 12.5,
                          fontWeight: 800,
                          color: hColor,
                          flexShrink: 0,
                        }}
                      >
                        {h.evidenceAnchor}
                      </span>
                    </div>

                    <div style={{ fontFamily: LONG_SANS, fontSize: 19, color: 'rgba(243,241,236,0.9)', lineHeight: 1.32, marginTop: 8 }}>
                      {h.explanation}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <BeatProgressTrack progress={rxProg} color={reactionColor} height={4} />
        </AbsoluteFill>
      )
    }

    const enter = easeOutCubic(frame, 0, 11)
    const chartProgress = easeOutCubic(frame, 1, 38)
    const tile1Reveal = easeOutCubic(frame, 6, 12)
    const vsReveal = easeOutCubic(frame, 14, 10)
    const tile2Reveal = easeOutCubic(frame, 20, 12)
    const metricColor = toneColor(hookContrast.metricTone)
    const reactBadgeColor = toneColor(hookContrast.reactionTone)
    const headlineSize = headlineText.length > 46 ? 44 : 52

    return (
      <AbsoluteFill
        style={{
          padding: '82px 96px 46px',
          justifyContent: 'space-between',
          opacity: 1,
        }}
      >
        {/* Breaking-Earnings Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, minWidth: 0, flex: 1 }}>
            <EarningsCompanyLogo
              ticker={ex.ticker}
              companyName={cleanCompany}
              logoUrl={plan.logoUrl}
              color={accent}
              size={62}
              variant="hero"
            />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span
                  style={{
                    padding: '4px 12px',
                    borderRadius: 999,
                    background: mitAlpha(accent, 0.14),
                    border: `1px solid ${mitAlpha(accent, 0.45)}`,
                    fontFamily: LONG_MONO,
                    fontSize: 12,
                    letterSpacing: 1.8,
                    color: accent,
                    fontWeight: 800,
                  }}
                >
                  BREAKING EARNINGS · {ex.quarterLabel.toUpperCase()}
                </span>
                <TimelineStepPills current={0} total={4} color={accent} />
              </div>
              <div
                style={{
                  fontFamily: LONG_SERIF,
                  fontSize: headlineSize,
                  color: LONG_TEXT,
                  marginTop: 8,
                  lineHeight: 1.06,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {headlineText}
              </div>
            </div>
          </div>
        </div>

        {/* 2-Spalten-Breaking-Stage: Links Kurschart (~54%), Rechts Erster Zentraler Kontrast (~46%) */}
        <div style={{ display: 'flex', gap: 32, flex: 1, margin: '18px 0 14px', alignItems: 'stretch' }}>
          <div style={{ flex: 1.16, minWidth: 0, position: 'relative' }}>
            <HeroReactionChart
              pct={reaction}
              color={reactionColor}
              session={ex.stockReactionSession}
              progress={chartProgress}
            />
            <div style={{ position: 'absolute', left: 32, bottom: 26, pointerEvents: 'none' }}>
              <EarningsCompanyLogo
                ticker={ex.ticker}
                companyName={cleanCompany}
                logoUrl={plan.logoUrl}
                color={accent}
                size={120}
                variant="watermark"
              />
            </div>
          </div>

          <div
            style={{
              flex: 0.96,
              minWidth: 0,
              background: EARNINGS_CARD,
              border: `1.5px solid ${mitAlpha(accent, 0.52)}`,
              borderRadius: 22,
              padding: '28px 32px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              position: 'relative',
              overflow: 'hidden',
              boxShadow: '0 24px 64px rgba(0, 0, 0, 0.45)',
            }}
          >
            <AccentSheenOverlay localFrame={frame} startFrame={6} durationFrames={30} color={accent} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <StaticStatusDot color={accent} size={6} />
              <span style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.8, color: accent, fontWeight: 800 }}>
                {hookContrast.eyebrow}
              </span>
            </div>

            {/* Kontrast-Tile 1: Zentrale Kennzahl */}
            <div
              style={{
                padding: '20px 24px',
                borderRadius: 16,
                background: mitAlpha(metricColor, 0.1),
                border: `1.5px solid ${mitAlpha(metricColor, 0.48)}`,
                opacity: tile1Reveal,
                transform: `translateY(${((1 - tile1Reveal) * 14).toFixed(2)}px)`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.5, color: LONG_MUTED, fontWeight: 700 }}>
                  {hookContrast.metricLabel}
                </span>
                <span
                  style={{
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: mitAlpha(metricColor, 0.18),
                    color: metricColor,
                    fontFamily: LONG_MONO,
                    fontWeight: 800,
                    fontSize: 11,
                  }}
                >
                  {hookContrast.metricBadge}
                </span>
              </div>
              <div
                style={{
                  fontFamily: LONG_DISPLAY,
                  fontWeight: 900,
                  fontSize: 54,
                  color: metricColor,
                  marginTop: 8,
                  lineHeight: 1,
                }}
              >
                {formatAnimatedDisplay(hookContrast.metricDisplay, chartProgress)}
              </div>
            </div>

            {/* Ruhiger VS-Trenner */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, opacity: vsReveal }}>
              <div style={{ flex: 1, height: 1, background: EARNINGS_BORDER }} />
              <span
                style={{
                  padding: '4px 12px',
                  borderRadius: 999,
                  border: `1px solid ${EARNINGS_BORDER}`,
                  fontFamily: LONG_MONO,
                  fontSize: 12,
                  fontWeight: 800,
                  color: LONG_MUTED,
                  letterSpacing: 1.6,
                }}
              >
                VS
              </span>
              <div style={{ flex: 1, height: 1, background: EARNINGS_BORDER }} />
            </div>

            {/* Kontrast-Tile 2: Kursreaktion */}
            <div
              style={{
                padding: '20px 24px',
                borderRadius: 16,
                background: mitAlpha(reactBadgeColor, 0.12),
                border: `1.5px solid ${mitAlpha(reactBadgeColor, 0.55)}`,
                opacity: tile2Reveal,
                transform: `translateY(${((1 - tile2Reveal) * 14).toFixed(2)}px)`,
              }}
            >
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.5, color: LONG_MUTED, fontWeight: 700 }}>
                {hookContrast.reactionLabel}
              </div>
              <div
                style={{
                  fontFamily: LONG_DISPLAY,
                  fontWeight: 900,
                  fontSize: 56,
                  color: reactBadgeColor,
                  marginTop: 8,
                  lineHeight: 1,
                }}
              >
                {formatAnimatedDisplay(hookContrast.reactionDisplay, chartProgress)}
              </div>
            </div>
          </div>
        </div>

        {/* Clean Footer ohne Spoiler-Cycling */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 22px',
            borderRadius: 14,
            background: EARNINGS_CARD,
            border: `1px solid ${EARNINGS_BORDER}`,
          }}
        >
          <span style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: accent, fontWeight: 700 }}>
            {reactionAnalysis.marketSignalBadge} · {metrics.length} HEADLINE METRICS
          </span>
          <span style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.2, color: LONG_MUTED }}>
            NEXT: WHY {ex.ticker} MOVED →
          </span>
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // Phasen-Bestimmung für Akt 2–4
  // =========================================================================
  const eq = ex.forensicQuality?.earningsQuality
  const isQualityStage =
    frame >= sync.qualityFlagFrame &&
    frame < sync.verdictSummaryFrame &&
    !focus.includes('verdict') &&
    !focus.includes('summary')
  const isVerdictStage =
    frame >= sync.verdictSummaryFrame || focus.includes('verdict') || focus.includes('summary')

  // =========================================================================
  // AKT 2: STRENGER 1:1 METRIC-SPOTLIGHT + ZERO-SPOILER LIVE SCOREBOARD
  // =========================================================================
  if (!isQualityStage && !isVerdictStage) {
    const activeRange = sync.activeMetricRangeAt(frame, focus)
    const rawActiveIdx = Math.max(
      0,
      orderedMetrics.findIndex((m) => m.id === (activeRange?.id ?? orderedMetrics[0]?.id)),
    )
    const revealedCount = orderedMetrics.filter((m) => frame >= (sync.metricRevealFrames[m.id] ?? 0)).length
    const displayStep = Math.max(
      1,
      Math.min(orderedMetrics.length, revealedCount > 0 ? revealedCount : rawActiveIdx + 1),
    )
    const activeIdx = Math.min(Math.max(0, orderedMetrics.length - 1), displayStep - 1)
    const activeMetric = orderedMetrics[activeIdx] ?? orderedMetrics[0]
    const stageLocalF = Math.max(0, frame - sync.scoreboardStartFrame)
    const stageEnter = sceneOpacity(stageLocalF)
    const metricStart = activeMetric ? (sync.metricRevealFrames[activeMetric.id] ?? sync.scoreboardStartFrame) : sync.scoreboardStartFrame
    const metricLocalF = Math.max(0, frame - metricStart)
    const metricEnter = sceneOpacity(metricLocalF, 11, 0.72)
    const chartGrow = easeOutCubic(metricLocalF, 2, 28)
    const metricProgress = activeRange?.progress ?? Math.min(1, metricLocalF / 90)
    const activeStatus = activeMetric ? resolveMetricBeatMissStatus(activeMetric) : 'IN-LINE'
    const mColor = activeMetric ? metricStatusColor(activeStatus) : accent
    const chartVariant = activeIdx % 4
    const yoyReveal = easeOutCubic(metricLocalF, 20, 12)
    const miniSparkProg = easeOutCubic(stageLocalF, 0, 26)

    return (
      <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: stageEnter }}>
        {/* Kompakte Kopfzeile */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={42} variant="badge" />
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 2, color: accent, fontWeight: 700 }}>
                {ex.quarterLabel.toUpperCase()} · HEADLINE SCORECARD ({displayStep}/{orderedMetrics.length})
              </div>
              <TimelineStepPills current={1} total={4} color={accent} />
            </div>
            <div
              style={{
                fontFamily: LONG_SERIF,
                fontSize: headlineText.length > 46 ? 40 : 46,
                color: LONG_TEXT,
                marginTop: 6,
                lineHeight: 1.06,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {headlineText}
            </div>
          </div>

          <div
            style={{
              padding: '9px 16px',
              borderRadius: 14,
              background: mitAlpha(reactionColor, 0.14),
              border: `1px solid ${mitAlpha(reactionColor, 0.45)}`,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexShrink: 0,
            }}
          >
            <MiniReactionSparkline pct={reaction} color={reactionColor} progress={miniSparkProg} />
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 10, letterSpacing: 1.4, color: LONG_MUTED }}>
                {ex.stockReactionSession.toUpperCase()}
              </div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 30, color: reactionColor }}>{reactionText}</div>
            </div>
          </div>
        </div>

        {/* Hauptbühne: Links 1:1 Fokus-Chart (~62%), Rechts Schritt-für-Schritt Live Scoreboard (~38%) */}
        {activeMetric && (
          <div style={{ display: 'flex', gap: 26, flex: 1, margin: '16px 0 12px', alignItems: 'stretch' }}>
            <div
              style={{
                flex: 1.72,
                background: EARNINGS_CARD,
                border: `1.5px solid ${mitAlpha(mColor, 0.72)}`,
                borderRadius: 22,
                padding: '26px 32px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: '0 24px 64px rgba(0, 0, 0, 0.42)',
                position: 'relative',
                overflow: 'hidden',
                opacity: metricEnter,
                transform: `translateY(${((1 - metricEnter) * 10).toFixed(2)}px)`,
              }}
            >
              <AccentSheenOverlay localFrame={metricLocalF} startFrame={0} durationFrames={26} color={mColor} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <StaticStatusDot color={mColor} size={6} />
                    <span style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: mColor, fontWeight: 700 }}>
                      METRIC {displayStep}/{orderedMetrics.length} · {activeMetric.accountingBasis.toUpperCase()}
                    </span>
                  </div>
                  <div style={{ fontFamily: LONG_SERIF, fontSize: 40, color: LONG_TEXT, marginTop: 6 }}>{activeMetric.label}</div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED }}>ACTUAL PRINT</div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 44, color: LONG_TEXT, lineHeight: 1 }}>
                      {formatAnimatedDisplay(activeMetric.actualDisplay, Math.min(1, metricLocalF / 10))}
                    </div>
                  </div>
                  <div
                    style={{
                      padding: '8px 16px',
                      borderRadius: 999,
                      background: mitAlpha(mColor, 0.18),
                      border: `1.5px solid ${mitAlpha(mColor, 0.6)}`,
                      fontFamily: LONG_MONO,
                      fontWeight: 900,
                      fontSize: 15,
                      color: mColor,
                    }}
                  >
                    {activeStatus}
                  </div>
                </div>
              </div>

              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '8px 0' }}>
                {chartVariant === 0 ? (
                  <VerticalComparisonChartSvg metric={activeMetric} grow={chartGrow} localF={metricLocalF} color={mColor} />
                ) : chartVariant === 1 ? (
                  <BulletGaugeChartSvg metric={activeMetric} grow={chartGrow} localF={metricLocalF} color={mColor} />
                ) : chartVariant === 2 ? (
                  <RadialArcGaugeSvg metric={activeMetric} grow={chartGrow} localF={metricLocalF} color={mColor} />
                ) : (
                  <WaterfallDeltaSvg metric={activeMetric} grow={chartGrow} localF={metricLocalF} color={mColor} />
                )}
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 17, color: LONG_MUTED }}>
                    CONSENSUS: <strong style={{ color: LONG_TEXT }}>{activeMetric.consensusDisplay}</strong> · SURPRISE:{' '}
                    <strong style={{ color: mColor }}>{activeMetric.deltaDisplay}</strong>
                  </span>
                  {activeMetric.yoyDisplay && (
                    <span
                      style={{
                        padding: '5px 14px',
                        borderRadius: 8,
                        background: mitAlpha(mColor, 0.14),
                        border: `1px solid ${mitAlpha(mColor, 0.4)}`,
                        fontFamily: LONG_MONO,
                        fontWeight: 800,
                        fontSize: 17,
                        color: mColor,
                        opacity: yoyReveal,
                      }}
                    >
                      {activeMetric.yoyDisplay}
                    </span>
                  )}
                </div>
                <BeatProgressTrack progress={metricProgress} color={mColor} height={4} />
              </div>
            </div>

            {/* Rechte Scoreboard-Schiene (Zero Spoilers vor Sprachnennung!) */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.8, color: LONG_MUTED, paddingLeft: 4 }}>
                LIVE SCOREBOARD · {displayStep} / {orderedMetrics.length}
              </div>
              {orderedMetrics.map((m) => {
                const rf = sync.metricRevealFrames[m.id] ?? sync.scoreboardStartFrame
                const revealed = frame >= rf
                const isActive = m.id === activeMetric.id
                const mStatus = resolveMetricBeatMissStatus(m)
                const col = metricStatusColor(mStatus)
                const enterM = revealed ? easeOutCubic(frame - rf, 0, 9) : 0

                if (!revealed) {
                  return (
                    <div
                      key={m.id}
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
                          fontSize: 17,
                          color: 'rgba(243,241,236,0.68)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {m.label}
                      </span>
                      <span
                        style={{
                          padding: '3px 10px',
                          borderRadius: 999,
                          background: 'rgba(243,241,236,0.05)',
                          border: `1px solid ${EARNINGS_BORDER}`,
                          fontFamily: LONG_MONO,
                          fontSize: 11,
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
                    key={m.id}
                    style={{
                      flex: 1,
                      borderRadius: 16,
                      padding: '16px 20px',
                      background: EARNINGS_CARD,
                      border: `1.5px solid ${isActive ? mitAlpha(col, 0.85) : EARNINGS_BORDER}`,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      opacity: isActive ? enterM : enterM * 0.72,
                      transform: `translateY(${((1 - enterM) * 8).toFixed(2)}px)`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        {isActive && <StaticStatusDot color={col} size={5} />}
                        <span
                          style={{
                            fontFamily: LONG_SANS,
                            fontWeight: 700,
                            fontSize: 18,
                            color: LONG_TEXT,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {m.label}
                        </span>
                      </div>
                      <span
                        style={{
                          padding: '3px 10px',
                          borderRadius: 999,
                          background: mitAlpha(col, 0.16),
                          color: col,
                          fontFamily: LONG_MONO,
                          fontWeight: 800,
                          fontSize: 12,
                          flexShrink: 0,
                        }}
                      >
                        {mStatus}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 6 }}>
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: LONG_TEXT }}>
                        {formatAnimatedDisplay(m.actualDisplay, Math.min(1, (frame - rf) / 10))}
                      </span>
                      <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 15, color: col }}>{m.deltaDisplay}</span>
                    </div>
                    {isActive && <BeatProgressTrack progress={metricProgress} color={col} height={2.5} />}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // AKT 3: VISUELLER EARNINGS QUALITY CHECK (3 Daten-Karten synchron zur Stimme)
  // =========================================================================
  if (isQualityStage) {
    const qLocalF = Math.max(0, frame - sync.qualityFlagFrame)
    const qEnter = sceneOpacity(qLocalF)
    const qColor = eq?.status === 'DISTORTED' ? LONG_ROT : eq?.status === 'MIXED' ? EARNINGS_AMBER : LONG_GRUEN
    const activeCardIdx = sync.activeQualityCardAt(frame)

    const cardOpacity = (idx: 0 | 1 | 2): number => {
      const cardStart = sync.qualityCardFrames[idx]
      const baseEnter = 0.68 + 0.32 * easeOutCubic(qLocalF, idx * 2, 9)
      if (idx === activeCardIdx) {
        const focusUp = easeOutCubic(Math.max(0, frame - cardStart), 0, 8)
        return baseEnter * (0.5 + 0.5 * focusUp)
      }
      return baseEnter * 0.48
    }

    const fxStatusColor = toneColor(qualityCards.fxComparison.badgeTone)
    const oneOffStatusColor = toneColor(qualityCards.oneOffComparison.badgeTone)

    return (
      <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: qEnter }}>
        {/* Header + kompakte Headline-Leiste */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={42} variant="badge" />
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 2, color: qColor, fontWeight: 800 }}>
              EARNINGS QUALITY CHECK
            </span>
            <TimelineStepPills current={2} total={4} color={qColor} />
            <span
              style={{
                padding: '4px 12px',
                borderRadius: 999,
                background: mitAlpha(qColor, 0.16),
                border: `1px solid ${mitAlpha(qColor, 0.5)}`,
                fontFamily: LONG_MONO,
                fontSize: 12,
                fontWeight: 800,
                color: qColor,
              }}
            >
              {eq?.status ?? 'CLEAN'}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {orderedMetrics.map((m) => {
              const mStatus = resolveMetricBeatMissStatus(m)
              const col = metricStatusColor(mStatus)
              return (
                <span
                  key={m.id}
                  style={{
                    padding: '5px 11px',
                    borderRadius: 8,
                    background: EARNINGS_CARD,
                    border: `1px solid ${mitAlpha(col, 0.4)}`,
                    fontFamily: LONG_MONO,
                    fontSize: 12,
                    color: LONG_TEXT,
                  }}
                >
                  {m.label}: <strong style={{ color: col }}>{m.actualDisplay}</strong>
                </span>
              )
            })}
          </div>
        </div>

        {/* Sektionstitel */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 40, color: LONG_TEXT, lineHeight: 1.1 }}>
            Looking Beneath the Headline Numbers
          </div>
          <span style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED, letterSpacing: 1.4 }}>
            CHECK 0{activeCardIdx + 1} / 03
          </span>
        </div>

        {/* 3 kompakte visuelle Daten-Karten */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 22, flex: 1, margin: '14px 0 8px' }}>
          {/* Karte 1: GAAP vs Non-GAAP Bridge */}
          {(() => {
            const isActive = activeCardIdx === 0
            const borderCol = isActive ? mitAlpha(EARNINGS_AMBER, 0.85) : EARNINGS_BORDER
            const cardF = Math.max(0, frame - sync.qualityCardFrames[0])
            const grow = isActive ? easeOutCubic(cardF, 0, 26) : easeOutCubic(qLocalF, 2, 20)
            return (
              <div
                style={{
                  background: EARNINGS_CARD,
                  border: `1.5px solid ${borderCol}`,
                  borderRadius: 20,
                  padding: '22px 24px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  position: 'relative',
                  overflow: 'hidden',
                  opacity: cardOpacity(0),
                  boxShadow: isActive ? `0 20px 54px ${mitAlpha(EARNINGS_AMBER, 0.14)}` : 'none',
                }}
              >
                {isActive && <AccentSheenOverlay localFrame={cardF} startFrame={0} durationFrames={26} color={EARNINGS_AMBER} />}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 1.4, color: isActive ? EARNINGS_AMBER : LONG_MUTED, fontWeight: 800 }}>
                    01 · {qualityCards.gaapBridge.title}
                  </span>
                  {isActive && <StaticStatusDot color={EARNINGS_AMBER} size={5} />}
                </div>

                <div style={{ margin: '6px 0' }}>
                  <GaapBridgeSvg data={qualityCards.gaapBridge} grow={grow} accent={accent} />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {qualityCards.gaapBridge.drivers.length > 0 && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {qualityCards.gaapBridge.drivers.map((drv) => (
                        <span
                          key={drv.label}
                          style={{
                            padding: '5px 11px',
                            borderRadius: 8,
                            background: 'rgba(243,241,236,0.05)',
                            border: `1px solid ${EARNINGS_BORDER}`,
                            fontFamily: LONG_MONO,
                            fontSize: 14.5,
                            color: LONG_TEXT,
                            fontWeight: 700,
                          }}
                        >
                          {drv.label}: <strong style={{ color: accent }}>{drv.amountDisplay}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                  <div style={{ fontFamily: LONG_SANS, fontSize: 20, color: LONG_MUTED, lineHeight: 1.38 }}>
                    • {qualityCards.gaapBridge.bullet}
                  </div>
                </div>
              </div>
            )
          })()}

          {/* Karte 2: Reported vs Constant Currency */}
          {(() => {
            const isActive = activeCardIdx === 1
            const borderCol = isActive ? mitAlpha(fxStatusColor, 0.85) : EARNINGS_BORDER
            const cardF = Math.max(0, frame - sync.qualityCardFrames[1])
            const grow = isActive ? easeOutCubic(cardF, 0, 26) : easeOutCubic(qLocalF, 4, 20)
            return (
              <div
                style={{
                  background: EARNINGS_CARD,
                  border: `1.5px solid ${borderCol}`,
                  borderRadius: 20,
                  padding: '22px 24px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  position: 'relative',
                  overflow: 'hidden',
                  opacity: cardOpacity(1),
                  boxShadow: isActive ? `0 20px 54px ${mitAlpha(fxStatusColor, 0.14)}` : 'none',
                }}
              >
                {isActive && <AccentSheenOverlay localFrame={cardF} startFrame={0} durationFrames={26} color={fxStatusColor} />}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 1.4, color: isActive ? fxStatusColor : LONG_MUTED, fontWeight: 800 }}>
                    02 · {qualityCards.fxComparison.title}
                  </span>
                  {isActive && <StaticStatusDot color={fxStatusColor} size={5} />}
                </div>

                <div style={{ margin: '6px 0' }}>
                  <FxComparisonSvg
                    data={qualityCards.fxComparison}
                    grow={grow}
                    statusColor={fxStatusColor}
                    accent={accent}
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '5px 13px',
                        borderRadius: 999,
                        background: mitAlpha(fxStatusColor, 0.16),
                        border: `1px solid ${mitAlpha(fxStatusColor, 0.5)}`,
                        fontFamily: LONG_MONO,
                        fontSize: 14.5,
                        fontWeight: 800,
                        color: fxStatusColor,
                      }}
                    >
                      {qualityCards.fxComparison.statusBadge}
                    </span>
                  </div>
                  <div style={{ fontFamily: LONG_SANS, fontSize: 20, color: LONG_MUTED, lineHeight: 1.38 }}>
                    • {qualityCards.fxComparison.bullet}
                  </div>
                </div>
              </div>
            )
          })()}

          {/* Karte 3: Headline vs Core EPS (One-Off Check) */}
          {(() => {
            const isActive = activeCardIdx === 2
            const borderCol = isActive ? mitAlpha(oneOffStatusColor, 0.85) : EARNINGS_BORDER
            const cardF = Math.max(0, frame - sync.qualityCardFrames[2])
            const grow = isActive ? easeOutCubic(cardF, 0, 26) : easeOutCubic(qLocalF, 6, 20)
            return (
              <div
                style={{
                  background: EARNINGS_CARD,
                  border: `1.5px solid ${borderCol}`,
                  borderRadius: 20,
                  padding: '22px 24px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  position: 'relative',
                  overflow: 'hidden',
                  opacity: cardOpacity(2),
                  boxShadow: isActive ? `0 20px 54px ${mitAlpha(oneOffStatusColor, 0.14)}` : 'none',
                }}
              >
                {isActive && <AccentSheenOverlay localFrame={cardF} startFrame={0} durationFrames={26} color={oneOffStatusColor} />}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 1.4, color: isActive ? oneOffStatusColor : LONG_MUTED, fontWeight: 800 }}>
                    03 · {qualityCards.oneOffComparison.title}
                  </span>
                  {isActive && <StaticStatusDot color={oneOffStatusColor} size={5} />}
                </div>

                <div style={{ margin: '6px 0' }}>
                  <OneOffContrastSvg data={qualityCards.oneOffComparison} grow={grow} accent={accent} />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '5px 13px',
                        borderRadius: 999,
                        background: mitAlpha(oneOffStatusColor, 0.16),
                        border: `1px solid ${mitAlpha(oneOffStatusColor, 0.5)}`,
                        fontFamily: LONG_MONO,
                        fontSize: 14.5,
                        fontWeight: 800,
                        color: oneOffStatusColor,
                      }}
                    >
                      {qualityCards.oneOffComparison.statusBadge}
                    </span>
                  </div>
                  <div style={{ fontFamily: LONG_SANS, fontSize: 20, color: LONG_MUTED, lineHeight: 1.38 }}>
                    • {qualityCards.oneOffComparison.bullet}
                  </div>
                </div>
              </div>
            )
          })()}
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // AKT 4: SAUBERER 4ER-SCORECARD-RECAP & EINZEILIGE LEITFRAGE (~letzte 10s)
  // =========================================================================
  const vLocalF = Math.max(0, frame - sync.verdictSummaryFrame)
  const vEnter = sceneOpacity(vLocalF)
  const vSpan = Math.max(30, durationInFrames - sync.verdictSummaryFrame)
  const vSweep = Math.min(1, vLocalF / vSpan)
  const sweepIdx = orderedMetrics.length > 0 ? Math.min(orderedMetrics.length - 1, Math.floor(vSweep * orderedMetrics.length)) : 0
  const miniSparkProg = easeOutCubic(vLocalF, 1, 26)
  const questionFontSize = guidingQuestion.length > 105 ? 17 : guidingQuestion.length > 82 ? 19 : 21

  return (
    <AbsoluteFill style={{ padding: '82px 96px 46px', justifyContent: 'space-between', opacity: vEnter }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 24 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <EarningsCompanyLogo ticker={ex.ticker} companyName={cleanCompany} logoUrl={plan.logoUrl} color={accent} size={42} variant="badge" />
            <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 2, color: accent, fontWeight: 700 }}>
              {ex.quarterLabel.toUpperCase()} · FULL SCORECARD
            </div>
            <TimelineStepPills current={3} total={4} color={accent} />
          </div>
          <div
            style={{
              fontFamily: LONG_SERIF,
              fontSize: headlineText.length > 46 ? 40 : 46,
              color: LONG_TEXT,
              marginTop: 6,
              lineHeight: 1.06,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {headlineText}
          </div>
        </div>

        <div
          style={{
            padding: '9px 16px',
            borderRadius: 14,
            background: mitAlpha(reactionColor, 0.14),
            border: `1px solid ${mitAlpha(reactionColor, 0.5)}`,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            flexShrink: 0,
          }}
        >
          <MiniReactionSparkline pct={reaction} color={reactionColor} progress={miniSparkProg} />
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 10, letterSpacing: 1.4, color: LONG_MUTED }}>
              {ex.stockReactionSession.toUpperCase()}
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 30, color: reactionColor }}>{reactionText}</div>
          </div>
        </div>
      </div>

      {/* Alle Kennzahlen nebeneinander in gleich breiten Spalten */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${Math.max(1, orderedMetrics.length)}, minmax(0, 1fr))`,
          gap: orderedMetrics.length >= 4 ? 18 : 24,
          alignItems: 'stretch',
          margin: '14px 0',
          flex: 1,
        }}
      >
        {orderedMetrics.map((m, idx) => (
          <EstimateVsActualCard
            key={m.id}
            metric={m}
            index={idx}
            revealFrame={sync.verdictSummaryFrame}
            isFocused={idx === sweepIdx}
            isDimmed={false}
            accentColor={accent}
            compact={orderedMetrics.length >= 4}
          />
        ))}
      </div>

      {/* Einzeilige, gut lesbare Leitfrage als Übergang zu Kapitel 2 (kein Absatz-Text) */}
      <div
        style={{
          padding: '15px 24px 12px',
          borderRadius: 16,
          background: EARNINGS_CARD,
          border: `1.5px solid ${mitAlpha(accent, 0.72)}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
            <StaticStatusDot color={accent} size={6} />
            <span
              style={{
                padding: '4px 10px',
                borderRadius: 8,
                background: mitAlpha(accent, 0.15),
                border: `1px solid ${mitAlpha(accent, 0.4)}`,
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 11,
                letterSpacing: 1.4,
                color: accent,
                flexShrink: 0,
              }}
            >
              KEY QUESTION
            </span>
            <span
              style={{
                fontFamily: LONG_SANS,
                fontWeight: 700,
                fontSize: questionFontSize,
                color: LONG_TEXT,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {guidingQuestion}
            </span>
          </div>

          <span
            style={{
              padding: '6px 14px',
              borderRadius: 999,
              background: mitAlpha(accent, 0.16),
              border: `1px solid ${mitAlpha(accent, 0.45)}`,
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 12,
              color: accent,
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            NEXT: CHAPTER 02 →
          </span>
        </div>
        <BeatProgressTrack progress={vSweep} color={accent} height={3} />
      </div>
    </AbsoluteFill>
  )
}
