/**
 * Kapitel 1 (00:00 – 01:15): The Verdict: Beat, Miss & Market Reaction
 * 4-Akt Motion-Showcase ohne jede Standbild-Phase, exakt stimm-synchronisiert:
 * - AKT 1 (Live Tape Reaction): Hero-SVG mit Regular Close, Impact-Ripple-Ring am Release, Count-Up & Live-Ticking.
 * - AKT 2 (Multi-Visual Spotlight + Live Scoreboard Rail): Jede Metrik bekommt ein eigenes Chart-Design
 *   (3-Säulen-SVG → Horizontal-Bullet-Gauge → 240°-Radial-Arc) + Rolling Counter + Live-Scoreboard-Stack.
 * - AKT 3 (Forensic Quality X-Ray): Dedizierte Diagnose-Bühne für Accounting Bridge, FX / Constant Currency & Cash Quality.
 * - AKT 4 (Full Scoreboard & Master Question Finale): Staggered Scoreboard-Überblick + Takeaway-Sweep → Kapitel 2.
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { computeEarningsCh01Sync } from '../../../lib/youtube/earnings/earnings-scene-sync'
import type { EarningsMetricRow, EarningsVideoPlan } from '../../../lib/youtube/earnings/earnings-types'
import { DuelBrandLogo } from '../../duel/components/DuelBrandLogo'
import {
  BeatProgressTrack,
  LivePulseDot,
  computeLivingCameraStyle,
  formatAnimatedDisplay,
} from '../components/EarningsMotion'
import { EstimateVsActualCard } from '../components/EstimateVsActualCard'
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

function metricStatusColor(status: EarningsMetricRow['status']): string {
  return status === 'BEAT' ? LONG_GRUEN : status === 'MISS' ? LONG_ROT : EARNINGS_SILVER
}

function AfterHoursSparkline({
  pct,
  color,
  progress,
  frame,
}: {
  pct: number | null
  color: string
  progress: number
  frame: number
}) {
  const dir = pct == null ? 0 : pct > 0.2 ? 1 : pct < -0.2 ? -1 : 0
  const tipOsc = Math.sin(frame * 0.28) * 1.4
  const points: [number, number][] =
    dir > 0
      ? [
          [4, 28],
          [26, 27],
          [44, 27],
          [56, 22],
          [68, 12],
          [84, 9],
          [104, 6 + tipOsc],
        ]
      : dir < 0
        ? [
            [4, 8],
            [26, 9],
            [44, 10],
            [56, 17],
            [68, 24],
            [84, 27],
            [104, 30 + tipOsc],
          ]
        : [
            [4, 18],
            [28, 18],
            [48, 16],
            [64, 20],
            [84, 17],
            [104, 18 + tipOsc],
          ]
  const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]} ${p[1].toFixed(1)}`).join(' ')
  const dashLen = 140
  const offset = dashLen * (1 - Math.max(0, Math.min(1, progress)))
  const endPt = points[points.length - 1]!

  return (
    <svg width={110} height={34} viewBox="0 0 110 34" style={{ display: 'block' }}>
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
      {progress > 0.8 && <circle cx={endPt[0]} cy={endPt[1]} r={3.6} fill={color} />}
    </svg>
  )
}

function HeroReactionChart({
  pct,
  color,
  session,
  progress,
  frame,
}: {
  pct: number | null
  color: string
  session: string
  progress: number
  frame: number
}) {
  const dir = pct == null ? 0 : pct > 0.2 ? 1 : pct < -0.2 ? -1 : 0
  const baseY = 188
  const liveOsc = progress > 0.78 ? Math.sin(frame * 0.32) * 3.8 : 0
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
          [575, 76],
          [660, 68],
          [735, 58 + liveOsc],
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
            [735, 304 + liveOsc],
          ]
        : [
            [40, 188],
            [140, 184],
            [250, 190],
            [275, 188],
            [360, 176],
            [470, 196],
            [595, 182],
            [735, 186 + liveOsc],
          ]

  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]} ${p[1].toFixed(1)}`).join(' ')
  const areaD = `${lineD} L 735 335 L 40 335 Z`
  const totalLen = 960
  const dashOffset = totalLen * (1 - Math.max(0, Math.min(1, progress)))
  const endPt = pts[pts.length - 1]!
  const impactProg = Math.max(0, Math.min(1, (progress - 0.25) / 0.35))
  const rippleR = 8 + impactProg * 42
  const rippleOp = impactProg > 0 && impactProg < 1 ? (1 - impactProg) * 0.68 : 0
  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.24)
  const rawPctLabel = pct != null ? `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%` : 'PRINT'
  const animPctLabel = pct != null ? formatAnimatedDisplay(rawPctLabel, Math.min(1, progress * 1.12)) : 'PRINT'

  return (
    <div
      style={{
        background: EARNINGS_CARD,
        border: `1.5px solid ${mitAlpha(color, 0.55)}`,
        borderRadius: 24,
        padding: '28px 32px',
        boxShadow: `0 28px 72px ${mitAlpha(color, 0.14)}`,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <LivePulseDot color={color} frame={frame} size={6} />
          <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.8, color: LONG_MUTED }}>
            INITIAL TAPE REACTION · {session.toUpperCase()}
          </span>
        </div>
        <div
          style={{
            padding: '6px 14px',
            borderRadius: 999,
            background: mitAlpha(color, 0.16),
            border: `1px solid ${mitAlpha(color, 0.5)}`,
            fontFamily: LONG_MONO,
            fontWeight: 800,
            fontSize: 18,
            color,
          }}
        >
          {animPctLabel}
        </div>
      </div>

      <svg width="100%" height={345} viewBox="0 0 775 345" style={{ display: 'block' }}>
        <defs>
          <linearGradient id="heroReactGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.36} />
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

        {/* Regular Close vs Earnings Print Divider */}
        <line x1={275} y1={24} x2={275} y2={326} stroke="rgba(243,241,236,0.34)" strokeDasharray="4 4" strokeWidth={1.5} />
        <text x={44} y={baseY - 12} fill="rgba(243,241,236,0.55)" fontFamily={LONG_MONO} fontSize={12}>
          REGULAR CLOSE
        </text>
        <text x={286} y={36} fill={color} fontFamily={LONG_MONO} fontSize={12} fontWeight={700}>
          EARNINGS RELEASE
        </text>

        {rippleOp > 0 && (
          <circle cx={275} cy={pts[4]![1]} r={rippleR} fill="none" stroke={color} strokeWidth={2.4} opacity={rippleOp} />
        )}

        <path d={areaD} fill="url(#heroReactGrad)" opacity={Math.max(0, Math.min(1, (progress - 0.14) / 0.82))} />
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

        {progress > 0.78 && (
          <g>
            <circle cx={endPt[0]} cy={endPt[1]} r={11 + pulse * 6} fill={mitAlpha(color, 0.24)} />
            <circle cx={endPt[0]} cy={endPt[1]} r={5.8} fill={color} stroke="#0A0A0C" strokeWidth={2} />
          </g>
        )}
      </svg>
    </div>
  )
}

/**
 * Spotlight-Visualisierung 0: Vertikaler 3-Säulen-Vergleich (Prior Year -> Consensus -> Actual + Target-Linie).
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
  const maxVal = Math.max(...vals.map((v) => Math.abs(v)), 0.0001)
  const baseY = 230
  const maxH = 175
  const hOf = (v: number | null | undefined) =>
    v != null && Number.isFinite(v) ? Math.max(18, (Math.abs(v) / maxVal) * maxH) : 0

  const cols: Array<{ key: string; label: string; value: number | null; fill: string; x: number }> = []
  if (metric.priorYearValue != null) {
    cols.push({ key: 'prior', label: 'PRIOR YEAR', value: metric.priorYearValue, fill: 'rgba(243,241,236,0.22)', x: 85 })
    cols.push({ key: 'cons', label: 'CONSENSUS', value: metric.consensusValue, fill: 'rgba(243,241,236,0.44)', x: 250 })
    cols.push({ key: 'act', label: 'ACTUAL', value: metric.actualValue, fill: color, x: 415 })
  } else {
    cols.push({ key: 'cons', label: 'CONSENSUS', value: metric.consensusValue, fill: 'rgba(243,241,236,0.44)', x: 145 })
    cols.push({ key: 'act', label: 'ACTUAL', value: metric.actualValue, fill: color, x: 365 })
  }

  const consH = hOf(metric.consensusValue)
  const consY = baseY - consH
  const badgePop = Math.max(0, Math.min(1, (localF - 14) / 10))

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

      {cols.map((c, idx) => {
        const stag = Math.max(0, Math.min(1, grow * 1.15 - idx * 0.1))
        const h = hOf(c.value) * stag
        const y = baseY - h
        return (
          <g key={c.key}>
            <rect x={c.x} y={y} width={96} height={Math.max(0, h)} rx={10} fill={c.fill} />
            <text
              x={c.x + 48}
              y={baseY + 24}
              textAnchor="middle"
              fill={c.key === 'act' ? color : 'rgba(243,241,236,0.6)'}
              fontFamily={LONG_MONO}
              fontSize={12}
              fontWeight={c.key === 'act' ? 800 : 600}
            >
              {c.label}
            </text>
          </g>
        )
      })}

      {metric.consensusValue != null && (
        <g opacity={Math.min(1, grow * 1.4)}>
          <line x1={48} y1={consY} x2={552} y2={consY} stroke="#F3F1EC" strokeDasharray="5 5" strokeWidth={1.8} opacity={0.55} />
          <rect x={442} y={Math.max(10, consY - 32)} width={126} height={26} rx={13} fill={mitAlpha(color, 0.2)} stroke={color} strokeWidth={1.4} opacity={badgePop} />
          <text
            x={505}
            y={Math.max(27, consY - 15)}
            textAnchor="middle"
            fill={color}
            fontFamily={LONG_MONO}
            fontSize={12}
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
 * Spotlight-Visualisierung 1: Präzisions-Horizontal-Bullet-Gauge mit Target-Marker & Prior-Anker.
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
  const pop = Math.max(0, Math.min(1, (localF - 14) / 10))

  return (
    <svg width="100%" height={240} viewBox="0 0 600 240" style={{ display: 'block' }}>
      {/* Skalen-Tics */}
      {[0, 0.25, 0.5, 0.75, 1].map((r) => {
        const tx = x0 + trackW * r
        return <line key={r} x1={tx} y1={72} x2={tx} y2={166} stroke="rgba(243,241,236,0.08)" strokeWidth={1} />
      })}

      {/* Hintergrund-Schiene */}
      <rect x={x0} y={96} width={trackW} height={42} rx={12} fill="rgba(243,241,236,0.06)" />

      {/* Prior-Year Ghost Track */}
      {xPri != null && (
        <g>
          <rect x={x0} y={108} width={Math.max(8, (xPri - x0) * grow)} height={18} rx={6} fill="rgba(243,241,236,0.18)" />
          <line x1={xPri} y1={82} x2={xPri} y2={152} stroke="rgba(243,241,236,0.45)" strokeWidth={2} strokeDasharray="3 3" />
          <text x={xPri} y={176} textAnchor="middle" fill="rgba(243,241,236,0.55)" fontFamily={LONG_MONO} fontSize={11}>
            PRIOR YEAR
          </text>
        </g>
      )}

      {/* Actual Fill Bar */}
      <rect x={x0} y={104} width={actFillW} height={26} rx={8} fill={color} />
      <circle cx={x0 + actFillW} cy={117} r={6} fill="#F3F1EC" stroke={color} strokeWidth={3} opacity={grow} />

      {/* Consensus Target Crossbar */}
      {xCon != null && (
        <g>
          <line x1={xCon} y1={64} x2={xCon} y2={164} stroke="#F3F1EC" strokeWidth={3} />
          <text x={xCon} y={50} textAnchor="middle" fill="#F3F1EC" fontFamily={LONG_MONO} fontSize={12} fontWeight={700}>
            CONSENSUS: {metric.consensusDisplay}
          </text>
        </g>
      )}

      {/* Surprise Callout unten */}
      <g opacity={pop}>
        <rect x={x0} y={192} width={220} height={32} rx={16} fill={mitAlpha(color, 0.16)} stroke={color} strokeWidth={1.3} />
        <text x={x0 + 110} y={213} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={13} fontWeight={800}>
          {metric.status} · {metric.deltaDisplay}
        </text>
      </g>
    </svg>
  )
}

/**
 * Spotlight-Visualisierung 2: Animierter 240°-Radial-Performance-Arc + Delta-Pill.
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
  const pop = Math.max(0, Math.min(1, (localF - 14) / 10))

  return (
    <svg width="100%" height={248} viewBox="0 0 600 248" style={{ display: 'block' }}>
      <path d={arcPath(startDeg + spanDeg)} fill="none" stroke="rgba(243,241,236,0.1)" strokeWidth={18} strokeLinecap="round" />
      <path d={arcPath(Math.max(startDeg + 4, actDeg))} fill="none" stroke={color} strokeWidth={18} strokeLinecap="round" />

      {/* Consensus-Marker auf dem Bogen */}
      <circle cx={consTick.x} cy={consTick.y} r={7} fill="#0A0A0C" stroke="#F3F1EC" strokeWidth={2.5} />
      <circle cx={actTip.x} cy={actTip.y} r={8} fill="#F3F1EC" stroke={color} strokeWidth={3} opacity={grow} />

      <text x={cx} y={cy - 4} textAnchor="middle" fill={color} fontFamily={LONG_MONO} fontSize={13} fontWeight={800}>
        {metric.status}
      </text>
      <text x={cx} y={cy + 30} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontSize={32} fontWeight={900}>
        {formatAnimatedDisplay(metric.actualDisplay, grow)}
      </text>

      {/* Rechte Detail-Box im SVG */}
      <g opacity={pop}>
        <rect x={346} y={42} width={226} height={156} rx={16} fill="rgba(243,241,236,0.03)" stroke="rgba(243,241,236,0.1)" />
        <text x={368} y={72} fill="rgba(243,241,236,0.55)" fontFamily={LONG_MONO} fontSize={11}>
          CONSENSUS TARGET
        </text>
        <text x={368} y={102} fill="#F3F1EC" fontFamily={LONG_DISPLAY} fontSize={26} fontWeight={800}>
          {metric.consensusDisplay}
        </text>
        <line x1={368} y1={120} x2={550} y2={120} stroke="rgba(243,241,236,0.1)" />
        <text x={368} y={146} fill="rgba(243,241,236,0.55)" fontFamily={LONG_MONO} fontSize={11}>
          SURPRISE &amp; YOY
        </text>
        <text x={368} y={176} fill={color} fontFamily={LONG_MONO} fontSize={18} fontWeight={800}>
          {metric.deltaDisplay}
        </text>
      </g>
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
  const { fps } = useVideoConfig()
  const ex = plan.extraction
  const accent = plan.accentColor || '#E9B44C'
  const { beat } = activeEarningsBeatAt(beats, frame)
  const focus = (beat?.focusTarget ?? '').toLowerCase()

  const sync = useMemo(
    () => computeEarningsCh01Sync({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )

  const reaction = ex.stockReactionPct
  const reactionColor =
    reaction == null ? EARNINGS_SILVER : reaction > 0.2 ? LONG_GRUEN : reaction < -0.2 ? LONG_ROT : EARNINGS_SILVER
  const reactionText = reaction != null ? `${reaction > 0 ? '+' : ''}${reaction.toFixed(1)}%` : 'REACTION'

  const metrics = ex.headlineMetrics.slice(0, 4)
  const headlineText = plan.verdictHeadline || `${ex.companyName} ${ex.quarterLabel} Results`

  // =========================================================================
  // AKT 1: LIVE TAPE REACTION STAGE (frame < sync.scoreboardStartFrame)
  // =========================================================================
  if (frame < sync.scoreboardStartFrame) {
    const heroEnter = spring({ frame, fps, config: { damping: 17, mass: 0.78 } })
    const chartProgress = interpolate(frame, [2, Math.max(24, Math.min(42, sync.scoreboardStartFrame - 4))], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    })
    const camStyle = computeLivingCameraStyle(frame, Math.max(45, sync.scoreboardStartFrame), 1.022)
    const activeChipIdx = metrics.length > 0 ? Math.floor(frame / 18) % metrics.length : -1
    const headlineSize = headlineText.length > 42 ? 50 : 60
    const animReactionBig =
      reaction != null ? formatAnimatedDisplay(reactionText, Math.min(1, chartProgress * 1.12)) : 'REACTION'

    return (
      <AbsoluteFill style={{ padding: '86px 96px 56px', justifyContent: 'space-between', opacity: heroEnter, ...camStyle }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 48, flex: 1 }}>
          <div style={{ flex: 0.92, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <DuelBrandLogo ticker={ex.ticker} companyName={ex.companyName} color={accent} size={36} idSuffix="ch01-hero" />
              <span
                style={{
                  fontFamily: LONG_MONO,
                  fontSize: 14,
                  letterSpacing: 2.2,
                  color: accent,
                  fontWeight: 700,
                }}
              >
                {ex.quarterLabel.toUpperCase()} · {ex.stockReactionSession.toUpperCase()} OPENING MOVE
              </span>
            </div>

            <div style={{ fontFamily: LONG_SERIF, fontSize: headlineSize, color: LONG_TEXT, marginTop: 18, lineHeight: 1.06 }}>
              {headlineText}
            </div>

            <div
              style={{
                marginTop: 24,
                display: 'inline-flex',
                alignItems: 'baseline',
                gap: 16,
                padding: '14px 22px',
                borderRadius: 16,
                background: mitAlpha(reactionColor, 0.12),
                border: `1px solid ${mitAlpha(reactionColor, 0.45)}`,
                alignSelf: 'flex-start',
              }}
            >
              <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 48, color: reactionColor, lineHeight: 1 }}>
                {animReactionBig}
              </span>
              <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.6, color: LONG_MUTED }}>
                INITIAL {ex.stockReactionSession.toUpperCase()} TAPE
              </span>
            </div>

            <div style={{ fontFamily: LONG_SANS, fontSize: 21, color: 'rgba(243,241,236,0.82)', marginTop: 22, lineHeight: 1.42 }}>
              {ex.stockReactionNote || ex.stockReactionSummary}
            </div>
          </div>

          <div style={{ flex: 1.08 }}>
            <HeroReactionChart
              pct={reaction}
              color={reactionColor}
              session={ex.stockReactionSession}
              progress={chartProgress}
              frame={frame}
            />
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 22px',
            borderRadius: 14,
            background: EARNINGS_CARD,
            border: `1px solid ${EARNINGS_BORDER}`,
          }}
        >
          <span style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: accent }}>
            SCORECARD COMING UP
          </span>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {metrics.map((m, idx) => (
              <span
                key={m.id}
                style={{
                  padding: '5px 12px',
                  borderRadius: 999,
                  border: `1px solid ${idx === activeChipIdx ? mitAlpha(accent, 0.65) : EARNINGS_BORDER}`,
                  background: idx === activeChipIdx ? mitAlpha(accent, 0.12) : 'transparent',
                  fontFamily: LONG_MONO,
                  fontSize: 12,
                  color: idx === activeChipIdx ? accent : LONG_MUTED,
                }}
              >
                {m.label.toUpperCase()}
              </span>
            ))}
          </div>
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // AKT 2: MULTI-VISUAL SPOTLIGHT + LIVE SCOREBOARD RAIL
  // =========================================================================
  const eq = ex.forensicQuality?.earningsQuality
  const isQualityStage =
    frame >= sync.qualityFlagFrame &&
    frame < sync.verdictSummaryFrame &&
    !focus.includes('verdict') &&
    !focus.includes('summary')
  const isVerdictStage =
    frame >= sync.verdictSummaryFrame || focus.includes('verdict') || focus.includes('summary')

  if (!isQualityStage && !isVerdictStage) {
    const activeRange = sync.activeMetricRangeAt(frame, focus)
    const activeIdx = Math.max(
      0,
      metrics.findIndex((m) => m.id === (activeRange?.id ?? metrics[0]?.id)),
    )
    const activeMetric = metrics[activeIdx] ?? metrics[0]
    const stageLocalF = Math.max(0, frame - sync.scoreboardStartFrame)
    const stageEnter = spring({ frame: stageLocalF, fps, config: { damping: 18, mass: 0.75 } })
    const metricStart = activeMetric ? (sync.metricRevealFrames[activeMetric.id] ?? sync.scoreboardStartFrame) : sync.scoreboardStartFrame
    const metricLocalF = Math.max(0, frame - metricStart)
    const metricSpring = spring({ frame: metricLocalF, fps, config: { damping: 16, mass: 0.72 } })
    const chartGrow = spring({ frame: Math.max(0, metricLocalF - 3), fps, config: { damping: 17, mass: 0.8 } })
    const metricProgress = activeRange?.progress ?? Math.min(1, metricLocalF / 90)
    const spotScale = 1 + 0.012 * metricProgress
    const mColor = activeMetric ? metricStatusColor(activeMetric.status) : accent
    const chartVariant = activeIdx % 3
    const yoyReveal = Math.max(0, Math.min(1, (metricLocalF - 18) / 10))
    const miniSparkProg = interpolate(stageLocalF, [2, 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })

    return (
      <AbsoluteFill style={{ padding: '78px 96px 52px', justifyContent: 'space-between', opacity: stageEnter }}>
        {/* Kopfzeile */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 28 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <DuelBrandLogo ticker={ex.ticker} companyName={ex.companyName} color={accent} size={30} idSuffix="ch01-spot" />
              <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2.2, color: accent }}>
                {ex.quarterLabel.toUpperCase()} · LIVE METRIC SPOTLIGHT ({activeIdx + 1}/{metrics.length})
              </div>
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: headlineText.length > 44 ? 44 : 52, color: LONG_TEXT, marginTop: 6, lineHeight: 1.06 }}>
              {headlineText}
            </div>
          </div>

          <div
            style={{
              padding: '10px 18px',
              borderRadius: 16,
              background: mitAlpha(reactionColor, 0.14),
              border: `1px solid ${mitAlpha(reactionColor, 0.45)}`,
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              flexShrink: 0,
            }}
          >
            <AfterHoursSparkline pct={reaction} color={reactionColor} progress={miniSparkProg} frame={frame} />
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.5, color: LONG_MUTED }}>
                {ex.stockReactionSession.toUpperCase()}
              </div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 34, color: reactionColor }}>{reactionText}</div>
            </div>
          </div>
        </div>

        {/* Hauptbühne: Links Multi-Visual Spotlight (~65%), Rechts Progressive Scoreboard Rail (~35%) */}
        {activeMetric && (
          <div style={{ display: 'flex', gap: 26, flex: 1, margin: '18px 0 14px', alignItems: 'stretch' }}>
            <div
              style={{
                flex: 1.85,
                background: EARNINGS_CARD,
                border: `1.5px solid ${mitAlpha(mColor, 0.72)}`,
                borderRadius: 22,
                padding: '26px 32px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                boxShadow: `0 26px 70px ${mitAlpha(mColor, 0.16)}`,
                opacity: metricSpring,
                transform: `translateY(${(1 - metricSpring) * 16}px) scale(${spotScale.toFixed(4)})`,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <LivePulseDot color={mColor} frame={frame} size={6} />
                    <span style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: mColor, fontWeight: 700 }}>
                      SPEAKING NOW · {activeMetric.accountingBasis.toUpperCase()}
                    </span>
                  </div>
                  <div style={{ fontFamily: LONG_SERIF, fontSize: 42, color: LONG_TEXT, marginTop: 6 }}>
                    {activeMetric.label}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED }}>ACTUAL PRINT</div>
                    <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 44, color: LONG_TEXT, lineHeight: 1 }}>
                      {formatAnimatedDisplay(activeMetric.actualDisplay, Math.min(1, metricLocalF / 20))}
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
                    {activeMetric.status}
                  </div>
                </div>
              </div>

              {/* Dynamischer Chart-Typ-Wechsel je Metrik */}
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '8px 0' }}>
                {chartVariant === 0 ? (
                  <VerticalComparisonChartSvg metric={activeMetric} grow={chartGrow} localF={metricLocalF} color={mColor} />
                ) : chartVariant === 1 ? (
                  <BulletGaugeChartSvg metric={activeMetric} grow={chartGrow} localF={metricLocalF} color={mColor} />
                ) : (
                  <RadialArcGaugeSvg metric={activeMetric} grow={chartGrow} localF={metricLocalF} color={mColor} />
                )}
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED }}>
                    CONSENSUS: <strong style={{ color: LONG_TEXT }}>{activeMetric.consensusDisplay}</strong> · SURPRISE:{' '}
                    <strong style={{ color: mColor }}>{activeMetric.deltaDisplay}</strong>
                  </span>
                  {activeMetric.yoyDisplay && (
                    <span
                      style={{
                        padding: '5px 12px',
                        borderRadius: 8,
                        background: mitAlpha(mColor, 0.14),
                        border: `1px solid ${mitAlpha(mColor, 0.4)}`,
                        fontFamily: LONG_MONO,
                        fontWeight: 800,
                        fontSize: 14,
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

            {/* Rechte Scoreboard-Schiene */}
            <div style={{ flex: 0.95, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.8, color: LONG_MUTED, paddingLeft: 4 }}>
                LIVE SCOREBOARD ({metrics.filter((m) => frame >= (sync.metricRevealFrames[m.id] ?? 0)).length}/{metrics.length} REVEALED)
              </div>
              {metrics.map((m) => {
                const rf = sync.metricRevealFrames[m.id] ?? sync.scoreboardStartFrame
                const revealed = frame >= rf
                const isActive = m.id === activeMetric.id
                const col = metricStatusColor(m.status)
                const enterM = revealed ? spring({ frame: Math.max(0, frame - rf), fps, config: { damping: 16, mass: 0.72 } }) : 0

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
                      }}
                    >
                      <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>{m.label.toUpperCase()}</span>
                      <span style={{ fontFamily: LONG_MONO, fontSize: 11, color: LONG_MUTED, opacity: 0.6 }}>UPCOMING ···</span>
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
                      opacity: isActive ? enterM : enterM * 0.74,
                      transform: `scale(${isActive ? 1.02 : 1})`,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {isActive && <LivePulseDot color={col} frame={frame} size={5} />}
                        <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 18, color: LONG_TEXT }}>{m.label}</span>
                      </div>
                      <span
                        style={{
                          padding: '3px 9px',
                          borderRadius: 999,
                          background: mitAlpha(col, 0.16),
                          color: col,
                          fontFamily: LONG_MONO,
                          fontWeight: 800,
                          fontSize: 11,
                        }}
                      >
                        {m.status}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 8 }}>
                      <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: LONG_TEXT }}>
                        {formatAnimatedDisplay(m.actualDisplay, Math.min(1, (frame - rf) / 16))}
                      </span>
                      <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 14, color: col }}>{m.deltaDisplay}</span>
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
  // AKT 3: FORENSIC QUALITY X-RAY STAGE (qualityFlagFrame -> verdictSummaryFrame)
  // =========================================================================
  if (isQualityStage) {
    const qLocalF = Math.max(0, frame - sync.qualityFlagFrame)
    const qEnter = spring({ frame: qLocalF, fps, config: { damping: 17, mass: 0.76 } })
    const qCam = computeLivingCameraStyle(qLocalF, Math.max(45, sync.verdictSummaryFrame - sync.qualityFlagFrame), 1.016)
    const qColor = eq?.status === 'DISTORTED' ? LONG_ROT : eq?.status === 'MIXED' ? accent : LONG_GRUEN
    const scanSweep = interpolate(qLocalF, [0, 36], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })

    const c1 = spring({ frame: qLocalF, fps, config: { damping: 16, mass: 0.72 } })
    const c2 = spring({ frame: Math.max(0, qLocalF - 10), fps, config: { damping: 16, mass: 0.72 } })
    const c3 = spring({ frame: Math.max(0, qLocalF - 20), fps, config: { damping: 16, mass: 0.72 } })

    const fxNums = (eq?.constantCurrencyNote ?? '').match(/[-+]?\d+(?:[.,]\d+)?\s*%/g) ?? []

    return (
      <AbsoluteFill style={{ padding: '78px 96px 52px', justifyContent: 'space-between', opacity: qEnter, ...qCam }}>
        {/* Kompakte Scoreboard-Zusammenfassung oben */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <DuelBrandLogo ticker={ex.ticker} companyName={ex.companyName} color={accent} size={28} idSuffix="ch01-qual" />
            <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 2, color: qColor, fontWeight: 800 }}>
              FORENSIC EARNINGS QUALITY X-RAY
            </span>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {metrics.map((m) => {
              const col = metricStatusColor(m.status)
              return (
                <span
                  key={m.id}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 10,
                    background: EARNINGS_CARD,
                    border: `1px solid ${mitAlpha(col, 0.42)}`,
                    fontFamily: LONG_MONO,
                    fontSize: 12,
                    color: LONG_TEXT,
                  }}
                >
                  {m.label}: <strong style={{ color: col }}>{m.actualDisplay} ({m.status})</strong>
                </span>
              )
            })}
          </div>
        </div>

        {/* Haupt-Diagnosekarte */}
        <div
          style={{
            flex: 1,
            margin: '18px 0 14px',
            background: EARNINGS_CARD,
            border: `1.5px solid ${mitAlpha(qColor, 0.72)}`,
            borderRadius: 24,
            padding: '32px 36px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <LivePulseDot color={qColor} frame={frame} size={7} />
                <span style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.8, color: qColor, fontWeight: 800 }}>
                  {eq?.status === 'CLEAN'
                    ? '✓ CLEAN GAAP & OPERATING PRINT'
                    : `QUALITY ALERT${eq?.flagLabel ? ` · ${eq.flagLabel.toUpperCase()}` : ''}`}
                </span>
              </div>
              <div style={{ fontFamily: LONG_SERIF, fontSize: 46, color: LONG_TEXT, marginTop: 8 }}>
                Looking Beneath the Headline Numbers
              </div>
            </div>
            <div
              style={{
                padding: '10px 18px',
                borderRadius: 999,
                background: mitAlpha(qColor, 0.16),
                border: `1.5px solid ${mitAlpha(qColor, 0.55)}`,
                fontFamily: LONG_MONO,
                fontWeight: 900,
                fontSize: 15,
                color: qColor,
              }}
            >
              STATUS: {eq?.status ?? 'CLEAN'}
            </div>
          </div>

          <BeatProgressTrack progress={scanSweep} color={qColor} height={3} />

          {/* 3 Diagnose-Karten */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 22, marginTop: 12 }}>
            <div
              style={{
                background: 'rgba(243,241,236,0.03)',
                border: `1px solid ${EARNINGS_BORDER}`,
                borderRadius: 16,
                padding: '22px 24px',
                opacity: c1,
                transform: `translateY(${(1 - c1) * 16}px)`,
              }}
            >
              <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: accent }}>01 · ACCOUNTING BRIDGE</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 22, color: LONG_TEXT, marginTop: 10 }}>
                {ex.accountingBasisDefault} Baseline
              </div>
              <div style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_MUTED, marginTop: 10, lineHeight: 1.45 }}>
                {eq?.gaapVsNonGaapNote || 'Reported headline metrics align cleanly without material restructuring distortions.'}
              </div>
            </div>

            <div
              style={{
                background: 'rgba(243,241,236,0.03)',
                border: `1px solid ${EARNINGS_BORDER}`,
                borderRadius: 16,
                padding: '22px 24px',
                opacity: c2,
                transform: `translateY(${(1 - c2) * 16}px)`,
              }}
            >
              <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: accent }}>02 · FX / CONSTANT CURRENCY</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 22, color: LONG_TEXT, marginTop: 10 }}>
                Currency Impact Check
              </div>
              <div style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_MUTED, marginTop: 10, lineHeight: 1.45 }}>
                {eq?.constantCurrencyNote || 'Currency swings had minimal impact relative to underlying constant-currency volume.'}
              </div>
              {fxNums.length >= 2 && (
                <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {fxNums.slice(0, 2).map((nStr, i) => {
                    const num = Math.abs(parseFloat(nStr.replace(',', '.'))) || 10
                    return (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ width: 64, fontFamily: LONG_MONO, fontSize: 12, color: LONG_TEXT }}>{nStr}</span>
                        <div style={{ flex: 1, height: 8, borderRadius: 4, background: 'rgba(243,241,236,0.08)', overflow: 'hidden' }}>
                          <div style={{ width: `${Math.min(100, Math.max(18, num * 2.2)) * c2}%`, height: '100%', background: i === 0 ? accent : qColor }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            <div
              style={{
                background: mitAlpha(qColor, 0.08),
                border: `1px solid ${mitAlpha(qColor, 0.45)}`,
                borderRadius: 16,
                padding: '22px 24px',
                opacity: c3,
                transform: `translateY(${(1 - c3) * 16}px)`,
              }}
            >
              <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: qColor }}>03 · FORENSIC VERDICT</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 22, color: LONG_TEXT, marginTop: 10 }}>
                Does Quality Hold Up?
              </div>
              <div style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_TEXT, marginTop: 10, lineHeight: 1.45 }}>
                {eq?.summary || 'Operating print confirms core fundamental momentum.'}
              </div>
            </div>
          </div>
        </div>
      </AbsoluteFill>
    )
  }

  // =========================================================================
  // AKT 4: FULL SCOREBOARD FINALE & MASTER QUESTION (frame >= verdictSummaryFrame)
  // =========================================================================
  const vLocalF = Math.max(0, frame - sync.verdictSummaryFrame)
  const vEnter = spring({ frame: vLocalF, fps, config: { damping: 17, mass: 0.78 } })
  const vCam = computeLivingCameraStyle(vLocalF, Math.max(45, durationInFrames - sync.verdictSummaryFrame), 1.015)
  const takeawayProgress = interpolate(vLocalF, [4, 38], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const miniSparkProg = interpolate(vLocalF, [2, 22], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })

  return (
    <AbsoluteFill style={{ padding: '78px 96px 52px', justifyContent: 'space-between', opacity: vEnter, ...vCam }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 28 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <DuelBrandLogo ticker={ex.ticker} companyName={ex.companyName} color={accent} size={30} idSuffix="ch01-final" />
            <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2.2, color: accent }}>
              {ex.quarterLabel.toUpperCase()} · FULL SCORECARD &amp; NEXT QUESTION
            </div>
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: headlineText.length > 44 ? 44 : 52, color: LONG_TEXT, marginTop: 6, lineHeight: 1.06 }}>
            {headlineText}
          </div>
        </div>

        <div
          style={{
            padding: '10px 18px',
            borderRadius: 16,
            background: mitAlpha(reactionColor, 0.14),
            border: `1px solid ${mitAlpha(reactionColor, 0.5)}`,
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            flexShrink: 0,
          }}
        >
          <AfterHoursSparkline pct={reaction} color={reactionColor} progress={miniSparkProg} frame={frame} />
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.5, color: LONG_MUTED }}>
              {ex.stockReactionSession.toUpperCase()}
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 34, color: reactionColor }}>{reactionText}</div>
          </div>
        </div>
      </div>

      {/* Alle 2-4 Scoreboard-Karten im sauberen Gesamtüberblick */}
      <div style={{ display: 'flex', gap: metrics.length >= 4 ? 18 : 26, alignItems: 'stretch', margin: '10px 0' }}>
        {metrics.map((m, idx) => (
          <EstimateVsActualCard
            key={m.id}
            metric={m}
            index={idx}
            revealFrame={sync.verdictSummaryFrame}
            isFocused={false}
            isDimmed={false}
            accentColor={accent}
            compact={metrics.length >= 4}
          />
        ))}
      </div>

      {/* Animiertes Market Takeaway & Bridge Footer */}
      <div
        style={{
          padding: '16px 24px 12px',
          borderRadius: 16,
          background: EARNINGS_CARD,
          border: `1.5px solid ${mitAlpha(accent, 0.78)}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
            <LivePulseDot color={accent} frame={frame} size={6} />
            <span
              style={{
                padding: '5px 12px',
                borderRadius: 8,
                background: mitAlpha(accent, 0.16),
                border: `1px solid ${mitAlpha(accent, 0.45)}`,
                fontFamily: LONG_MONO,
                fontWeight: 700,
                fontSize: 12,
                letterSpacing: 1.4,
                color: accent,
                flexShrink: 0,
              }}
            >
              MARKET TAKEAWAY
            </span>
            <span style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 19, color: LONG_TEXT }}>
              {ex.stockReactionSummary}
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
              fontSize: 13,
              color: accent,
              whiteSpace: 'nowrap',
            }}
          >
            {beat?.highlightBadge ? `${beat.highlightBadge} · ` : ''}NEXT: CHAPTER 02 →
          </span>
        </div>
        <BeatProgressTrack progress={takeawayProgress} color={accent} height={3} />
      </div>
    </AbsoluteFill>
  )
}
