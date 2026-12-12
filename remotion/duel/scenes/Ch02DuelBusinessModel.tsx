/**
 * Kapitel 2: How They Make Money (01:45 – 04:15)
 * Dynamische 4-Phasen-Choreografie synchron zum Voiceover:
 *  - Phase 1 (~00:00–00:30): Shared Business Model Flow (z. B. Payment Rail Tollbooth + ZERO CONSUMER CREDIT RISK)
 *  - Phase 2 (~00:30–01:35): Ticker A Deep Focus — Segment-für-Segment-Glow, Filing Insight & Strategic Trade-Off (PRO/CON)
 *  - Phase 3 (~01:35–02:20): Ticker B Deep Focus — Segment-für-Segment-Glow inkl. YoY-Wachstum & Q1-Call-Highlight
 *  - Phase 4 (~02:20–02:32): Side-by-Side Recap + QUESTION-Übergangsbox in Kapitel 3 (Moat)
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import {
  buildSharedBusinessFlow,
  computeCh02PhasePlan,
  extractCh02TransitionQuestion,
  extractFilingCalloutBanner,
  extractStrategicTradeoff,
  resolveSegmentDisplayMetrics,
  type ResolvedSegmentDisplay,
  type SharedBusinessFlowModel,
} from '../../../lib/youtube/duel/duel-ch02-sync'
import type { DuelCompanyData, DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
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
  badgeTextColor,
  buildColorPalette,
  duelColorsOf,
  fmtMoneyM,
  fmtPct,
  mitAlpha,
} from '../duel-look'
import { activeDuelBeatAt, type TimedDuelBeat } from '../duel-timeline'

function SegmentDonut({
  segments,
  palette,
  progress,
  centerLabel,
  activeIdx,
  color,
}: {
  segments: ResolvedSegmentDisplay[]
  palette: string[]
  progress: number
  centerLabel: string
  activeIdx: number | null
  color: string
}) {
  const size = 228
  const cx = size / 2
  const cy = size / 2
  const r = 82
  const baseStrokeW = 30
  const circ = 2 * Math.PI * r
  const total = Math.max(1, segments.reduce((s, x) => s + x.sharePct, 0))

  let accOffset = 0
  return (
    <svg width={size} height={size} style={{ flexShrink: 0, overflow: 'visible' }}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(243,241,236,0.06)" strokeWidth={baseStrokeW} />
      {segments.map((seg, idx) => {
        const frac = (seg.sharePct / total) * progress
        const dash = Math.max(0, frac * circ)
        const offset = -accOffset * circ
        accOffset += seg.sharePct / total
        const isActive = activeIdx === idx
        const isDimmed = activeIdx != null && !isActive
        const sliceColor = palette[idx % palette.length]!
        return (
          <g key={seg.name} opacity={isDimmed ? 0.28 : 1}>
            {isActive && dash > 0 && (
              <circle
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={mitAlpha(sliceColor, 0.34)}
                strokeWidth={baseStrokeW + 14}
                strokeDasharray={`${dash} ${circ}`}
                strokeDashoffset={offset}
                transform={`rotate(-90 ${cx} ${cy})`}
              />
            )}
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke={isActive ? color : sliceColor}
              strokeWidth={isActive ? baseStrokeW + 6 : baseStrokeW}
              strokeDasharray={`${dash} ${circ}`}
              strokeDashoffset={offset}
              transform={`rotate(-90 ${cx} ${cy})`}
            />
          </g>
        )
      })}
      <text x={cx} y={cy - 4} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_DISPLAY} fontWeight={900} fontSize={26}>
        {centerLabel}
      </text>
      <text x={cx} y={cy + 18} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={12} letterSpacing={1.2}>
        {activeIdx != null && segments[activeIdx] ? `${segments[activeIdx]!.sharePct.toFixed(1)}% MIX` : 'REVENUE MIX'}
      </text>
    </svg>
  )
}

function SharedBusinessFlowPhase({
  flow,
  plan,
  colorA,
  colorB,
  frame,
  fps,
  opacity,
}: {
  flow: SharedBusinessFlowModel
  plan: DuelVideoPlan
  colorA: string
  colorB: string
  frame: number
  fps: number
  opacity: number
}) {
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB
  const dashOffset = -(frame * 2.2) % 32
  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.14)

  const nodeEntrance = (idx: number) =>
    spring({
      frame: Math.max(0, frame - idx * 8),
      fps,
      config: { damping: 16, mass: 0.85 },
    })

  const tollSpring = spring({
    frame: Math.max(0, frame - 18),
    fps,
    config: { damping: 15, mass: 0.9 },
  })
  const badgeSpring = spring({
    frame: Math.max(0, frame - 34),
    fps,
    config: { damping: 16, mass: 0.8 },
  })

  const n0 = flow.nodes[0]!
  const n1 = flow.nodes[1]!
  const n2 = flow.nodes[2]!

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, flex: 1, opacity }}>
      {/* Haupt-Flow-Panel */}
      <div
        style={{
          background: DUEL_CARD,
          border: `1.5px solid ${DUEL_BORDER}`,
          borderRadius: 24,
          padding: '28px 36px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 24,
          flex: 1,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.2, color: colorA }}>
              {flow.eyebrow}
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 40, color: LONG_TEXT, marginTop: 4 }}>
              {flow.title}
            </div>
          </div>

          <div
            style={{
              background: mitAlpha(LONG_GRUEN, 0.16),
              border: `1.5px solid ${mitAlpha(LONG_GRUEN, 0.72)}`,
              borderRadius: 999,
              padding: '10px 22px',
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 16,
              letterSpacing: 1.5,
              color: LONG_GRUEN,
              boxShadow: `0 0 24px ${mitAlpha(LONG_GRUEN, 0.22)}`,
              opacity: badgeSpring,
              transform: `scale(${0.92 + 0.08 * badgeSpring})`,
            }}
          >
            ✓ {flow.primaryBadge}
          </div>
        </div>

        {/* Animiertes Flussdiagramm (SVG Pfeile + 3 Endpunkte + zentraler Netzwerk-Toll) */}
        <div style={{ position: 'relative', height: 280, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20 }}>
          <svg
            width={1656}
            height={280}
            viewBox="0 0 1656 280"
            style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
          >
            {/* Linker Endpunkt -> Zentraler Tollbooth */}
            <line
              x1={325}
              y1={140}
              x2={615}
              y2={140}
              stroke={mitAlpha(colorA, 0.65)}
              strokeWidth={4}
              strokeDasharray="10 8"
              strokeDashoffset={dashOffset}
            />
            <polygon points="615,132 631,140 615,148" fill={colorA} />
            {/* Zentraler Tollbooth -> Mitte/Merchant */}
            <line
              x1={1040}
              y1={140}
              x2={1325}
              y2={140}
              stroke={mitAlpha(colorB, 0.65)}
              strokeWidth={4}
              strokeDasharray="10 8"
              strokeDashoffset={dashOffset}
            />
            <polygon points="1325,132 1341,140 1325,148" fill={colorB} />
            {/* Unterer Rückfluss: Toll-Gebühr sammelt Bruchteil ein */}
            <path
              d="M 1490 205 Q 828 272 170 205"
              fill="none"
              stroke="rgba(243,241,236,0.22)"
              strokeWidth={2.5}
              strokeDasharray="7 7"
              strokeDashoffset={-dashOffset}
            />
          </svg>

          {/* Knoten 1 */}
          <div
            style={{
              width: 315,
              background: DUEL_CARD_ELEVATED,
              border: `1.5px solid ${mitAlpha(colorA, 0.45)}`,
              borderRadius: 18,
              padding: '22px 24px',
              zIndex: 1,
              opacity: nodeEntrance(0),
              transform: `translateY(${(1 - nodeEntrance(0)) * 18}px)`,
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.8, color: colorA }}>STEP 01</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 28, color: LONG_TEXT, marginTop: 6 }}>
              {n0.title}
            </div>
            <div style={{ fontFamily: LONG_SANS, fontSize: 17, color: LONG_MUTED, marginTop: 6 }}>{n0.subtitle}</div>
          </div>

          {/* Zentrales Netzwerk-Tollbooth (zwischen Knoten 1 und Knoten 2/3) */}
          <div
            style={{
              width: 420,
              background: `linear-gradient(135deg, ${mitAlpha(colorA, 0.16)} 0%, ${mitAlpha(colorB, 0.16)} 100%)`,
              border: `2px solid ${mitAlpha(colorA, 0.65 + pulse * 0.25)}`,
              boxShadow: `0 0 ${24 + pulse * 16}px ${mitAlpha(colorA, 0.22)}`,
              borderRadius: 22,
              padding: '22px 26px',
              textAlign: 'center',
              zIndex: 2,
              opacity: tollSpring,
              transform: `scale(${0.92 + 0.08 * tollSpring})`,
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 14, letterSpacing: 2, color: LONG_GRUEN }}>
              NETWORK TOLLBOOTH
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 27, color: LONG_TEXT, marginTop: 8 }}>
              {flow.centerTollLabel}
            </div>
            <div style={{ fontFamily: LONG_SANS, fontSize: 17, color: LONG_MUTED, marginTop: 6 }}>
              {flow.centerTollSub}
            </div>
            <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center', gap: 10 }}>
              <span
                style={{
                  fontFamily: LONG_MONO,
                  fontSize: 13,
                  fontWeight: 700,
                  color: badgeTextColor(colorA),
                  background: colorA,
                  padding: '4px 12px',
                  borderRadius: 999,
                }}
              >
                {plan.tickerA}
              </span>
              <span
                style={{
                  fontFamily: LONG_MONO,
                  fontSize: 13,
                  fontWeight: 700,
                  color: badgeTextColor(colorB),
                  background: colorB,
                  padding: '4px 12px',
                  borderRadius: 999,
                }}
              >
                {plan.tickerB}
              </span>
            </div>
          </div>

          {/* Rechte Seite: Knoten 2 & 3 gestapelt */}
          <div style={{ width: 325, display: 'flex', flexDirection: 'column', gap: 14, zIndex: 1 }}>
            {[n1, n2].map((nd, idx) => (
              <div
                key={nd.title}
                style={{
                  background: DUEL_CARD_ELEVATED,
                  border: `1.5px solid ${mitAlpha(colorB, 0.45)}`,
                  borderRadius: 16,
                  padding: '15px 20px',
                  opacity: nodeEntrance(idx + 1),
                  transform: `translateY(${(1 - nodeEntrance(idx + 1)) * 16}px)`,
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.6, color: colorB }}>
                  STEP 0{idx + 2}
                </div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 22, color: LONG_TEXT, marginTop: 2 }}>
                  {nd.title}
                </div>
                <div style={{ fontFamily: LONG_SANS, fontSize: 15, color: LONG_MUTED, marginTop: 2 }}>{nd.subtitle}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Sekundäre Badges + kurze Vorschau beider Kontrahenten */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', gap: 10 }}>
            {flow.secondaryBadges.map((bg) => (
              <span
                key={bg}
                style={{
                  fontFamily: LONG_MONO,
                  fontSize: 13,
                  fontWeight: 700,
                  letterSpacing: 1.2,
                  color: LONG_TEXT,
                  background: 'rgba(243,241,236,0.06)',
                  border: `1px solid ${DUEL_BORDER}`,
                  borderRadius: 999,
                  padding: '6px 14px',
                }}
              >
                {bg}
              </span>
            ))}
          </div>
          <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED, letterSpacing: 1 }}>
            TRANSITIONING TO SEGMENT MIX DEEP DIVE…
          </span>
        </div>
      </div>

      {/* Kompakte Dual-Vorschau unten (eliminiert Leerfläche im Intro-Panel) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 22 }}>
        {[
          { co: a, color: colorA },
          { co: b, color: colorB },
        ].map(({ co, color }) => {
          const top = co.businessModel.segments[0]
          return (
            <div
              key={co.ticker}
              style={{
                background: DUEL_CARD,
                border: `1.5px solid ${mitAlpha(color, 0.48)}`,
                borderRadius: 18,
                padding: '16px 24px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 16,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span
                  style={{
                    fontFamily: LONG_MONO,
                    fontWeight: 800,
                    fontSize: 16,
                    color: badgeTextColor(color),
                    background: color,
                    padding: '4px 12px',
                    borderRadius: 8,
                  }}
                >
                  {co.ticker}
                </span>
                <div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 700, fontSize: 22, color: LONG_TEXT }}>
                    {co.companyName}
                  </div>
                  <div style={{ fontFamily: LONG_SANS, fontSize: 15, color: LONG_MUTED }}>
                    {top ? `#1 Engine: ${top.name} (${top.sharePct.toFixed(1)}%)` : co.industry}
                  </div>
                </div>
              </div>
              <span
                style={{
                  fontFamily: LONG_MONO,
                  fontSize: 13,
                  fontWeight: 700,
                  color,
                  border: `1px solid ${mitAlpha(color, 0.45)}`,
                  background: mitAlpha(color, 0.1),
                  padding: '5px 12px',
                  borderRadius: 999,
                }}
              >
                {co.businessModel.revenueModelTag.toUpperCase()}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function DuelCompanySegmentCard({
  co,
  color,
  palette,
  segments,
  activeSegIdx,
  dimmed,
  donutProgress,
  showFiling,
  filingSpring,
  calloutBanner,
  tradeoff,
  showTradeoff,
  tradeoffSpring,
  compactBottom,
}: {
  co: DuelCompanyData
  color: string
  palette: string[]
  segments: ResolvedSegmentDisplay[]
  activeSegIdx: number | null
  dimmed: boolean
  donutProgress: number
  showFiling: boolean
  filingSpring: number
  calloutBanner: string | null
  tradeoff: { pro: string; con: string } | null
  showTradeoff: boolean
  tradeoffSpring: number
  compactBottom: boolean
}) {
  return (
    <div
      style={{
        background: DUEL_CARD,
        border: `1.5px solid ${dimmed ? DUEL_BORDER : mitAlpha(color, 0.72)}`,
        boxShadow: dimmed ? 'none' : `0 0 28px ${mitAlpha(color, 0.14)}`,
        borderRadius: 22,
        padding: compactBottom ? '18px 24px' : '22px 26px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: compactBottom ? 10 : 14,
        opacity: dimmed ? 0.3 : 1,
      }}
    >
      {/* Oberer Bereich: Header + Donut & interaktive Segment-Legende */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span
              style={{
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 16,
                color: badgeTextColor(color),
                background: color,
                padding: '4px 12px',
                borderRadius: 8,
              }}
            >
              {co.ticker}
            </span>
            <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 700, fontSize: 25, color: LONG_TEXT }}>
              {co.companyName}
            </span>
          </div>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontSize: 13,
              fontWeight: 700,
              color,
              border: `1px solid ${mitAlpha(color, 0.45)}`,
              background: mitAlpha(color, 0.1),
              padding: '4px 12px',
              borderRadius: 999,
            }}
          >
            {co.businessModel.revenueModelTag.toUpperCase()}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
          <SegmentDonut
            segments={segments}
            palette={palette}
            progress={donutProgress}
            centerLabel={co.ticker}
            activeIdx={activeSegIdx}
            color={color}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
            {segments.slice(0, 5).map((seg, idx) => {
              const isHighlighted = activeSegIdx === idx
              const isSegDimmed = activeSegIdx != null && !isHighlighted
              const segColor = palette[idx % palette.length]!
              const growth = seg.resolvedGrowthPct
              const hasMetrics = growth != null || seg.operatingMarginPct != null || seg.revenueUsdM != null
              return (
                <div
                  key={seg.name}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                    padding: isHighlighted ? '7px 12px' : '4px 8px',
                    borderRadius: 10,
                    background: isHighlighted ? mitAlpha(color, 0.14) : 'transparent',
                    borderLeft: `3px solid ${isHighlighted ? color : 'transparent'}`,
                    opacity: isSegDimmed ? 0.36 : 1,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <span
                        style={{
                          width: 11,
                          height: 11,
                          borderRadius: 3,
                          background: isHighlighted ? color : segColor,
                          display: 'inline-block',
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          fontFamily: LONG_SANS,
                          fontWeight: isHighlighted ? 800 : 600,
                          fontSize: isHighlighted ? 20 : 18,
                          color: LONG_TEXT,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {seg.name}
                      </span>
                    </div>
                    <span
                      style={{
                        fontFamily: LONG_MONO,
                        fontWeight: 800,
                        fontSize: isHighlighted ? 21 : 18,
                        color,
                        flexShrink: 0,
                      }}
                    >
                      {seg.sharePct.toFixed(1)}%
                    </span>
                  </div>

                  {hasMetrics && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                        fontFamily: LONG_MONO,
                        fontSize: 13,
                        paddingLeft: 19,
                      }}
                    >
                      {growth != null && (
                        <span
                          style={{
                            color: growth >= 0 ? LONG_GRUEN : LONG_ROT,
                            fontWeight: 800,
                            background: mitAlpha(growth >= 0 ? LONG_GRUEN : LONG_ROT, 0.12),
                            padding: '1px 7px',
                            borderRadius: 6,
                          }}
                        >
                          YoY {fmtPct(growth, 1, true)}
                        </span>
                      )}
                      {seg.operatingMarginPct != null && (
                        <span style={{ color: LONG_MUTED }}>OpM {fmtPct(seg.operatingMarginPct)}</span>
                      )}
                      {growth == null && seg.operatingMarginPct == null && seg.revenueUsdM != null && (
                        <span style={{ color: LONG_MUTED }}>~{fmtMoneyM(seg.revenueUsdM, co.currency)} Rev</span>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Unterer Bereich: Filing Insight + Callout Banner + optionaler Strategic Trade-Off */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div
          style={{
            background: DUEL_CARD_ELEVATED,
            border: `1.5px solid ${mitAlpha(color, showFiling ? 0.55 : 0.25)}`,
            borderRadius: 16,
            padding: compactBottom ? '12px 16px' : '15px 18px',
            opacity: showFiling ? filingSpring : 0,
            transform: `translateY(${showFiling ? (1 - filingSpring) * 14 : 14}px)`,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, letterSpacing: 1.4, color }}>
              FILING INSIGHT · {co.businessModel.filingInsight.sourceLabel.toUpperCase()}
            </span>
            <span
              style={{
                fontFamily: LONG_MONO,
                fontSize: 12,
                fontWeight: 700,
                color: co.businessModel.filingInsight.groundingStatus === 'verified' ? LONG_GRUEN : LONG_MUTED,
              }}
            >
              {co.businessModel.filingInsight.groundingStatus === 'verified' ? '✓ VERIFIED QUOTE' : 'KPI GROUNDED'}
            </span>
          </div>

          {calloutBanner && (
            <div
              style={{
                display: 'inline-block',
                marginBottom: 7,
                padding: '4px 12px',
                borderRadius: 8,
                background: mitAlpha(color, 0.16),
                border: `1px solid ${mitAlpha(color, 0.58)}`,
                fontFamily: LONG_MONO,
                fontWeight: 800,
                fontSize: 14,
                letterSpacing: 1,
                color,
              }}
            >
              {calloutBanner}
            </div>
          )}

          <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 700, fontSize: compactBottom ? 19 : 21, color: LONG_TEXT }}>
            {co.businessModel.filingInsight.headline}
          </div>
          <div
            style={{
              fontFamily: LONG_SANS,
              fontSize: compactBottom ? 14 : 16,
              color: LONG_MUTED,
              marginTop: 4,
              lineHeight: 1.35,
            }}
          >
            {co.businessModel.filingInsight.detail}
          </div>
        </div>

        {/* Strategic Trade-Off (PRO vs CON), eingeblendet beim "On one hand / On the other hand"-Beat */}
        {tradeoff && (
          <div
            style={{
              background: 'rgba(20, 20, 26, 0.96)',
              border: `1px solid ${DUEL_BORDER}`,
              borderRadius: 14,
              padding: compactBottom ? '10px 14px' : '12px 16px',
              opacity: showTradeoff ? tradeoffSpring : 0,
              transform: `translateY(${showTradeoff ? (1 - tradeoffSpring) * 12 : 12}px)`,
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 12, letterSpacing: 1.5, color, marginBottom: 6 }}>
              STRATEGIC TRADE-OFF
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7 }}>
                <span
                  style={{
                    fontFamily: LONG_MONO,
                    fontWeight: 800,
                    fontSize: 11,
                    color: LONG_GRUEN,
                    background: mitAlpha(LONG_GRUEN, 0.14),
                    padding: '2px 7px',
                    borderRadius: 5,
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  PRO
                </span>
                <span style={{ fontFamily: LONG_SANS, fontSize: 14, color: LONG_TEXT, lineHeight: 1.3 }}>
                  {tradeoff.pro}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7 }}>
                <span
                  style={{
                    fontFamily: LONG_MONO,
                    fontWeight: 800,
                    fontSize: 11,
                    color: LONG_ROT,
                    background: mitAlpha(LONG_ROT, 0.14),
                    padding: '2px 7px',
                    borderRadius: 5,
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  CON
                </span>
                <span style={{ fontFamily: LONG_SANS, fontSize: 14, color: LONG_TEXT, lineHeight: 1.3 }}>
                  {tradeoff.con}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export function Ch02DuelBusinessModel({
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
  const paletteA = useMemo(() => buildColorPalette(colorA, 5), [colorA])
  const paletteB = useMemo(() => buildColorPalette(colorB, 5), [colorB])
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB

  const ch02 = plan.chapters.find((c) => c.id === 'ch02_business_model')
  const scriptText = ch02?.scriptText ?? ''
  const { beat } = activeDuelBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const phasePlan = useMemo(
    () => computeCh02PhasePlan({ plan, beats, durationInFrames }),
    [plan, beats, durationInFrames],
  )
  const flow = useMemo(() => buildSharedBusinessFlow(plan), [plan])

  const segmentsA = useMemo(
    () =>
      resolveSegmentDisplayMetrics(
        a.businessModel.segments,
        phasePlan.phaseTextA || scriptText,
        a.businessModel.filingInsight,
      ),
    [a.businessModel.segments, phasePlan.phaseTextA, scriptText, a.businessModel.filingInsight],
  )
  const segmentsB = useMemo(
    () =>
      resolveSegmentDisplayMetrics(
        b.businessModel.segments,
        phasePlan.phaseTextB || scriptText,
        b.businessModel.filingInsight,
      ),
    [b.businessModel.segments, phasePlan.phaseTextB, scriptText, b.businessModel.filingInsight],
  )

  const tradeoffA = useMemo(
    () => extractStrategicTradeoff(phasePlan.phaseTextA),
    [phasePlan.phaseTextA],
  )
  const tradeoffB = useMemo(
    () => extractStrategicTradeoff(phasePlan.phaseTextB),
    [phasePlan.phaseTextB],
  )

  const calloutA = useMemo(
    () => extractFilingCalloutBanner(a.businessModel.filingInsight),
    [a.businessModel.filingInsight],
  )
  const calloutB = useMemo(
    () => extractFilingCalloutBanner(b.businessModel.filingInsight),
    [b.businessModel.filingInsight],
  )
  const transitionQuestion = useMemo(
    () => extractCh02TransitionQuestion(scriptText),
    [scriptText],
  )

  const activePhase = phasePlan.activePhaseAt(frame)

  // Überblende von Phase 1 (Shared Flow) -> Phase 2 (Split Deep-Dive)
  const transitionStart = Math.max(0, phasePlan.phase2Start - 15)
  const splitFadeIn = interpolate(frame, [transitionStart, phasePlan.phase2Start], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const showPhase1Layer = frame < phasePlan.phase2Start
  const phase1Opacity = 1 - splitFadeIn

  const donutAnim = spring({
    frame: Math.max(0, frame - phasePlan.phase2Start),
    fps,
    config: { damping: 18, mass: 0.9 },
  })

  const showFilingA = frame >= phasePlan.filingStartA || focus === 'filing_a'
  const showFilingB = frame >= phasePlan.filingStartB || focus === 'filing_b'
  const filingSpringA = spring({
    frame: Math.max(0, frame - phasePlan.filingStartA),
    fps,
    config: { damping: 16, mass: 0.8 },
  })
  const filingSpringB = spring({
    frame: Math.max(0, frame - phasePlan.filingStartB),
    fps,
    config: { damping: 16, mass: 0.8 },
  })

  const showTradeoffA = Boolean(tradeoffA) && frame >= phasePlan.tradeoffStartA
  const showTradeoffB = Boolean(tradeoffB) && frame >= phasePlan.tradeoffStartB
  const tradeoffSpringA = spring({
    frame: Math.max(0, frame - phasePlan.tradeoffStartA),
    fps,
    config: { damping: 16, mass: 0.8 },
  })
  const tradeoffSpringB = spring({
    frame: Math.max(0, frame - phasePlan.tradeoffStartB),
    fps,
    config: { damping: 16, mass: 0.8 },
  })

  const showPhase4Question = activePhase === 4
  const phase4Spring = spring({
    frame: Math.max(0, frame - phasePlan.phase4Start),
    fps,
    config: { damping: 16, mass: 0.8 },
  })

  const activeSegA = activePhase === 2 ? phasePlan.activeSegmentIdxA(frame) : null
  const activeSegB = activePhase === 3 ? phasePlan.activeSegmentIdxB(frame) : null
  const dimA = activePhase === 3
  const dimB = activePhase === 2

  const phaseLabel =
    activePhase === 1
      ? 'SHARED ECONOMICS'
      : activePhase === 2
        ? `${a.ticker} DEEP DIVE`
        : activePhase === 3
          ? `${b.ticker} DEEP DIVE`
          : 'HEAD-TO-HEAD RECAP'

  return (
    <AbsoluteFill style={{ padding: '62px 96px 36px', display: 'flex', flexDirection: 'column' }}>
      {/* Kapitel-Kopfzeile mit dynamischem Phasen-Indikator */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 18 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.4, color: LONG_MUTED }}>
            HOW THEY MAKE MONEY · SEGMENT MIX &amp; SEC FILINGS
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 50, color: LONG_TEXT, marginTop: 4, lineHeight: 1.05 }}>
            Business Model &amp; Revenue Engines
          </div>
        </div>
        <div
          style={{
            fontFamily: LONG_MONO,
            fontWeight: 800,
            fontSize: 13,
            letterSpacing: 1.6,
            color: activePhase === 2 ? colorA : activePhase === 3 ? colorB : LONG_TEXT,
            border: `1px solid ${activePhase === 2 ? mitAlpha(colorA, 0.55) : activePhase === 3 ? mitAlpha(colorB, 0.55) : DUEL_BORDER}`,
            background: DUEL_CARD,
            padding: '7px 14px',
            borderRadius: 999,
          }}
        >
          {phaseLabel}
        </div>
      </div>

      {/* Phase 1: Shared Business Model Tollbooth / Flywheel */}
      {showPhase1Layer ? (
        <SharedBusinessFlowPhase
          flow={flow}
          plan={plan}
          colorA={colorA}
          colorB={colorB}
          frame={frame}
          fps={fps}
          opacity={phase1Opacity}
        />
      ) : null}

      {/* Phasen 2–4: Dynamischer Dual-Segment-Vergleich + Filing Insights + Trade-Off + Bottom Question */}
      {frame >= transitionStart && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 24,
            flex: 1,
            opacity: splitFadeIn,
            marginBottom: showPhase4Question ? 88 * phase4Spring : 0,
            ...(showPhase1Layer
              ? {
                  position: 'absolute' as const,
                  left: 96,
                  right: 96,
                  top: 156,
                  bottom: 36,
                }
              : {}),
          }}
        >
          <DuelCompanySegmentCard
            co={a}
            color={colorA}
            palette={paletteA}
            segments={segmentsA}
            activeSegIdx={activeSegA}
            dimmed={dimA}
            donutProgress={donutAnim}
            showFiling={showFilingA}
            filingSpring={filingSpringA}
            calloutBanner={calloutA}
            tradeoff={tradeoffA}
            showTradeoff={showTradeoffA}
            tradeoffSpring={tradeoffSpringA}
            compactBottom={showPhase4Question}
          />
          <DuelCompanySegmentCard
            co={b}
            color={colorB}
            palette={paletteB}
            segments={segmentsB}
            activeSegIdx={activeSegB}
            dimmed={dimB}
            donutProgress={donutAnim}
            showFiling={showFilingB}
            filingSpring={filingSpringB}
            calloutBanner={calloutB}
            tradeoff={tradeoffB}
            showTradeoff={showTradeoffB}
            tradeoffSpring={tradeoffSpringB}
            compactBottom={showPhase4Question}
          />
        </div>
      )}

      {/* Phase 4: Transition QUESTION Callout Box bündig unten */}
      {showPhase4Question && (
        <div
          style={{
            position: 'absolute',
            left: 96,
            right: 96,
            bottom: 36,
            background: DUEL_CARD,
            border: `1.5px solid ${mitAlpha(colorB, 0.55)}`,
            borderLeft: `5px solid ${colorB}`,
            borderRadius: 15,
            padding: '13px 26px 13px 30px',
            display: 'flex',
            alignItems: 'center',
            gap: 24,
            opacity: phase4Spring,
            transform: `translateY(${(1 - phase4Spring) * 14}px)`,
          }}
        >
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 15,
              letterSpacing: 2.2,
              color: colorB,
              flexShrink: 0,
              whiteSpace: 'nowrap',
              paddingRight: 20,
              borderRight: `1px solid ${DUEL_BORDER}`,
            }}
          >
            QUESTION
          </span>
          <span
            style={{
              fontFamily: LONG_SERIF,
              fontSize: transitionQuestion.length > 95 ? 24 : 27,
              lineHeight: 1.22,
              color: LONG_TEXT,
              flex: 1,
            }}
          >
            {transitionQuestion}
          </span>
        </div>
      )}
    </AbsoluteFill>
  )
}
