/**
 * Kapitel 2: How They Make Money (01:45 – 04:15)
 * Hochdynamische 4-Phasen-Choreografie synchron zum Voiceover:
 *  - Phase 1 (~00:00–00:31): Animierter Flow mit laufenden Licht-Impulsen, Stationen-Glow & ZERO CONSUMER CREDIT RISK
 *  - Phase 2 (~00:34–01:35): 70% / 30% Active Stage auf Ticker A (Donut, animierte Segment-Balken, Hero-KPI, voller Trade-Off)
 *  - Phase 3 (~01:35–02:11): Gleitender Bühnenwechsel auf 30% / 70% Active Stage für Ticker B (inkl. Hero-KPI & Trade-Off)
 *  - Phase 4 (~02:14–Ende): 50/50 Head-to-Head Recap + Gestapelter 100-%-Mix-Vergleichsbalken + QUESTION-Box
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import {
  buildSharedBusinessFlow,
  computeCh02PhasePlan,
  extractCh02TransitionQuestion,
  extractFilingCalloutBanner,
  resolveSegmentDisplayMetrics,
  resolveStrategicTradeoff,
  type ResolvedSegmentDisplay,
  type SharedBusinessFlowModel,
} from '../../../lib/youtube/duel/duel-ch02-sync'
import type { DuelCompanyData, DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
import { DuelBrandLogo } from '../components/DuelBrandLogo'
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
  buildColorPalette,
  duelColorsOf,
  fmtMoneyM,
  fmtPct,
  mitAlpha,
} from '../duel-look'
import { activeDuelBeatAt, type TimedDuelBeat } from '../duel-timeline'

function SegmentDonut({
  ticker,
  companyName,
  segments,
  palette,
  progress,
  activeIdx,
  color,
  size = 228,
  idSuffix = '0',
}: {
  ticker: string
  companyName: string
  segments: ResolvedSegmentDisplay[]
  palette: string[]
  progress: number
  activeIdx: number | null
  color: string
  size?: number
  idSuffix?: string
}) {
  const cx = size / 2
  const cy = size / 2
  const baseStrokeW = Math.round(size * 0.13)
  const r = size * 0.36
  const circ = 2 * Math.PI * r
  const total = Math.max(1, segments.reduce((s, x) => s + x.sharePct, 0))
  const logoSize = Math.round(size * 0.21)

  let accOffset = 0
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ overflow: 'visible', display: 'block' }}>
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
                  stroke={mitAlpha(sliceColor, 0.36)}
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
      </svg>

      {/* Echtes Firmen-SVG-Logo zentriert im Donut */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          pointerEvents: 'none',
        }}
      >
        <DuelBrandLogo ticker={ticker} companyName={companyName} color={color} size={logoSize} idSuffix={`donut-${idSuffix}`} />
        {size >= 170 && activeIdx != null && segments[activeIdx] && (
          <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 12, color, letterSpacing: 1 }}>
            {segments[activeIdx]!.sharePct.toFixed(1)}% MIX
          </span>
        )}
      </div>
    </div>
  )
}

function SharedBusinessFlowPhase({
  flow,
  plan,
  colorA,
  colorB,
  frame,
  fps,
  flowStep,
  opacity,
}: {
  flow: SharedBusinessFlowModel
  plan: DuelVideoPlan
  colorA: string
  colorB: string
  frame: number
  fps: number
  flowStep: 0 | 1 | 2 | 3
  opacity: number
}) {
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB
  const dashOffset = -(frame * 2.6) % 36
  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.16)

  // Laufende Lichtpunkte entlang der Pfade (0..1 zyklisch)
  const orbT1 = ((frame * 0.018) % 1)
  const orbT2 = (((frame * 0.018) + 0.5) % 1)
  const orbLeftX = 325 + (615 - 325) * orbT1
  const orbLeftX2 = 325 + (615 - 325) * orbT2
  const orbRightX = 1040 + (1325 - 1040) * orbT1
  const orbRightX2 = 1040 + (1325 - 1040) * orbT2

  // Rückfluss-Kurve Q-Bezier (1490,205 -> control 828,275 -> 170,205)
  const qBez = (t: number) => {
    const u = 1 - t
    const x = u * u * 1490 + 2 * u * t * 828 + t * t * 170
    const y = u * u * 205 + 2 * u * t * 275 + t * t * 205
    return { x, y }
  }
  const retOrb = qBez((frame * 0.014) % 1)

  const nodeEntrance = (idx: number) =>
    spring({
      frame: Math.max(0, frame - idx * 8),
      fps,
      config: { damping: 16, mass: 0.85 },
    })

  const tollSpring = spring({
    frame: Math.max(0, frame - 16),
    fps,
    config: { damping: 15, mass: 0.9 },
  })
  const badgeSpring = spring({
    frame: Math.max(0, frame - (flowStep >= 3 ? 0 : 28)),
    fps,
    config: { damping: 14, mass: 0.8 },
  })

  const n0 = flow.nodes[0]!
  const n1 = flow.nodes[1]!
  const n2 = flow.nodes[2]!

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, flex: 1, opacity }}>
      <div
        style={{
          background: DUEL_CARD,
          border: `1.5px solid ${DUEL_BORDER}`,
          borderRadius: 24,
          padding: '26px 36px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 20,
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
              background: mitAlpha(LONG_GRUEN, flowStep >= 3 ? 0.24 : 0.14),
              border: `2px solid ${mitAlpha(LONG_GRUEN, flowStep >= 3 ? 0.95 : 0.55)}`,
              borderRadius: 999,
              padding: '10px 24px',
              fontFamily: LONG_MONO,
              fontWeight: 900,
              fontSize: 17,
              letterSpacing: 1.5,
              color: LONG_GRUEN,
              boxShadow: flowStep >= 3 ? `0 0 ${28 + pulse * 14}px ${mitAlpha(LONG_GRUEN, 0.35)}` : 'none',
              opacity: flowStep >= 3 ? 1 : 0.72 * badgeSpring,
              transform: `scale(${flowStep >= 3 ? 1 + pulse * 0.03 : 0.94 + 0.06 * badgeSpring})`,
            }}
          >
            ✓ {flow.primaryBadge}
          </div>
        </div>

        {/* Animiertes Flussdiagramm mit Licht-Impulsen */}
        <div style={{ position: 'relative', height: 295, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20 }}>
          <svg
            width={1656}
            height={295}
            viewBox="0 0 1656 295"
            style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
          >
            <line
              x1={325}
              y1={142}
              x2={615}
              y2={142}
              stroke={mitAlpha(colorA, 0.6)}
              strokeWidth={4}
              strokeDasharray="10 8"
              strokeDashoffset={dashOffset}
            />
            <polygon points="615,134 631,142 615,150" fill={colorA} />
            <line
              x1={1040}
              y1={142}
              x2={1325}
              y2={142}
              stroke={mitAlpha(colorB, 0.6)}
              strokeWidth={4}
              strokeDasharray="10 8"
              strokeDashoffset={dashOffset}
            />
            <polygon points="1325,134 1341,142 1325,150" fill={colorB} />
            <path
              d="M 1490 205 Q 828 275 170 205"
              fill="none"
              stroke="rgba(243,241,236,0.22)"
              strokeWidth={2.5}
              strokeDasharray="7 7"
              strokeDashoffset={-dashOffset}
            />

            {/* Laufende Lichtpunkte / Zahlungsimpulse */}
            <circle cx={orbLeftX} cy={142} r={11} fill={mitAlpha(colorA, 0.28)} />
            <circle cx={orbLeftX} cy={142} r={5.5} fill="#FFFFFF" />
            <circle cx={orbLeftX2} cy={142} r={8} fill={mitAlpha(colorA, 0.2)} />
            <circle cx={orbLeftX2} cy={142} r={4} fill={colorA} />

            <circle cx={orbRightX} cy={142} r={11} fill={mitAlpha(colorB, 0.28)} />
            <circle cx={orbRightX} cy={142} r={5.5} fill="#FFFFFF" />
            <circle cx={orbRightX2} cy={142} r={8} fill={mitAlpha(colorB, 0.2)} />
            <circle cx={orbRightX2} cy={142} r={4} fill={colorB} />

            <circle cx={retOrb.x} cy={retOrb.y} r={9} fill={mitAlpha(LONG_GRUEN, 0.28)} />
            <circle cx={retOrb.x} cy={retOrb.y} r={4.5} fill={LONG_GRUEN} />
          </svg>

          {/* Station 1 */}
          <div
            style={{
              width: 315,
              background: DUEL_CARD_ELEVATED,
              border: `2px solid ${flowStep === 0 ? colorA : mitAlpha(colorA, 0.4)}`,
              boxShadow: flowStep === 0 ? `0 0 26px ${mitAlpha(colorA, 0.28)}` : 'none',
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

          {/* Zentrales NETWORK TOLLBOOTH mit echten Marken-SVGs */}
          <div
            style={{
              width: 430,
              background: `linear-gradient(135deg, ${mitAlpha(colorA, 0.16)} 0%, ${mitAlpha(colorB, 0.16)} 100%)`,
              border: `2px solid ${flowStep === 1 ? colorA : mitAlpha(colorA, 0.55 + pulse * 0.2)}`,
              boxShadow: `0 0 ${flowStep === 1 ? 36 : 20 + pulse * 12}px ${mitAlpha(colorA, flowStep === 1 ? 0.34 : 0.18)}`,
              borderRadius: 22,
              padding: '20px 26px',
              textAlign: 'center',
              zIndex: 2,
              opacity: tollSpring,
              transform: `scale(${(flowStep === 1 ? 1.03 : 1) * (0.92 + 0.08 * tollSpring)})`,
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, letterSpacing: 2, color: LONG_GRUEN }}>
              NETWORK TOLLBOOTH
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 22, marginTop: 12, marginBottom: 10 }}>
              <DuelBrandLogo ticker={plan.tickerA} companyName={a.companyName} color={colorA} size={40} idSuffix="flow-a" />
              <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED }}>×</span>
              <DuelBrandLogo ticker={plan.tickerB} companyName={b.companyName} color={colorB} size={36} idSuffix="flow-b" />
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 23, color: LONG_TEXT }}>
              {flow.centerTollLabel}
            </div>
            <div style={{ fontFamily: LONG_SANS, fontSize: 16, color: LONG_MUTED, marginTop: 4 }}>
              {flow.centerTollSub}
            </div>
          </div>

          {/* Rechte Stationen: Merchant & Issuing Bank */}
          <div style={{ width: 325, display: 'flex', flexDirection: 'column', gap: 14, zIndex: 1 }}>
            {[n1, n2].map((nd, idx) => (
              <div
                key={nd.title}
                style={{
                  background: DUEL_CARD_ELEVATED,
                  border: `2px solid ${flowStep === 2 ? colorB : mitAlpha(colorB, 0.4)}`,
                  boxShadow: flowStep === 2 ? `0 0 22px ${mitAlpha(colorB, 0.25)}` : 'none',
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
            NEXT: ACTIVE STAGE DEEP DIVE…
          </span>
        </div>
      </div>

      {/* Untere Start-Karten mit echten SVG-Logos */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 22 }}>
        {[
          { co: a, color: colorA, id: 'start-a' },
          { co: b, color: colorB, id: 'start-b' },
        ].map(({ co, color, id }) => {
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
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} color={color} size={36} idSuffix={id} />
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

function ActiveStageCompanyCard({
  co,
  color,
  palette,
  segments,
  activeSegIdx,
  donutProgress,
  showFiling,
  filingSpring,
  calloutBanner,
  tradeoff,
  showTradeoff,
  tradeoffSpring,
  frame,
  segTimeline,
  isRecap,
  idSuffix,
}: {
  co: DuelCompanyData
  color: string
  palette: string[]
  segments: ResolvedSegmentDisplay[]
  activeSegIdx: number | null
  donutProgress: number
  showFiling: boolean
  filingSpring: number
  calloutBanner: string | null
  tradeoff: { pro: string; con: string }
  showTradeoff: boolean
  tradeoffSpring: number
  frame: number
  segTimeline: { index: number; startFrame: number }[]
  isRecap: boolean
  idSuffix: string
}) {
  const heroPop = 0.9 + 0.1 * filingSpring
  return (
    <div
      style={{
        background: DUEL_CARD,
        border: `1.5px solid ${mitAlpha(color, isRecap ? 0.55 : 0.85)}`,
        boxShadow: isRecap ? 'none' : `0 0 32px ${mitAlpha(color, 0.16)}`,
        borderRadius: 22,
        padding: isRecap ? '16px 22px' : '22px 28px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: isRecap ? 10 : 14,
        height: '100%',
      }}
    >
      {/* Header mit SVG-Logo + Firmenname + Tag */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: isRecap ? 10 : 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} color={color} size={isRecap ? 32 : 40} idSuffix={`hdr-${idSuffix}`} />
            <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: isRecap ? 23 : 28, color: LONG_TEXT }}>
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

        {/* Donut + Animierte Segment-Balken */}
        <div style={{ display: 'flex', alignItems: 'center', gap: isRecap ? 18 : 26 }}>
          <SegmentDonut
            ticker={co.ticker}
            companyName={co.companyName}
            segments={segments}
            palette={palette}
            progress={donutProgress}
            activeIdx={activeSegIdx}
            color={color}
            size={isRecap ? 156 : 232}
            idSuffix={idSuffix}
          />

          <div style={{ display: 'flex', flexDirection: 'column', gap: isRecap ? 7 : 11, flex: 1, minWidth: 0 }}>
            {segments.slice(0, 5).map((seg, idx) => {
              const isHighlighted = activeSegIdx === idx
              const isSegDimmed = activeSegIdx != null && !isHighlighted
              const segColor = palette[idx % palette.length]!
              const growth = seg.resolvedGrowthPct
              const segStart = segTimeline[idx]?.startFrame ?? 0
              const barGrow = isRecap
                ? 1
                : interpolate(frame, [segStart, segStart + 24], [0.22, 1], {
                    extrapolateLeft: 'clamp',
                    extrapolateRight: 'clamp',
                  })
              const barPct = Math.max(4, Math.min(100, seg.sharePct * barGrow))

              return (
                <div
                  key={seg.name}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    padding: isHighlighted ? '7px 12px' : '4px 8px',
                    borderRadius: 10,
                    background: isHighlighted ? mitAlpha(color, 0.14) : 'transparent',
                    borderLeft: `3px solid ${isHighlighted ? color : 'transparent'}`,
                    opacity: isSegDimmed ? 0.35 : 1,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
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
                          fontSize: isRecap ? 16 : isHighlighted ? 21 : 18,
                          color: LONG_TEXT,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {seg.name}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      {growth != null && (
                        <span
                          style={{
                            fontFamily: LONG_MONO,
                            fontSize: 12,
                            color: growth >= 0 ? LONG_GRUEN : LONG_ROT,
                            fontWeight: 800,
                            background: mitAlpha(growth >= 0 ? LONG_GRUEN : LONG_ROT, 0.14),
                            padding: '2px 7px',
                            borderRadius: 6,
                          }}
                        >
                          YoY {fmtPct(growth, 1, true)}
                        </span>
                      )}
                      {seg.operatingMarginPct != null && !isRecap && (
                        <span style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>
                          OpM {fmtPct(seg.operatingMarginPct)}
                        </span>
                      )}
                      <span
                        style={{
                          fontFamily: LONG_MONO,
                          fontWeight: 800,
                          fontSize: isRecap ? 17 : isHighlighted ? 22 : 19,
                          color,
                        }}
                      >
                        {seg.sharePct.toFixed(1)}%
                      </span>
                    </div>
                  </div>

                  {/* Animierter horizontaler Segment-Balken */}
                  <div style={{ height: isRecap ? 5 : 7, borderRadius: 999, background: 'rgba(243,241,236,0.07)', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${barPct}%`,
                        borderRadius: 999,
                        background: isHighlighted ? color : segColor,
                        boxShadow: isHighlighted ? `0 0 10px ${mitAlpha(color, 0.6)}` : 'none',
                      }}
                    />
                  </div>

                  {!isRecap && growth == null && seg.revenueUsdM != null && (
                    <div style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>
                      ~{fmtMoneyM(seg.revenueUsdM, co.currency)} Revenue
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Unterer Block: Filing Insight (OHNE VERIFIED QUOTE) + KPI-Hero-Badge + komplette Trade-Off-Box */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: isRecap ? 8 : 11 }}>
        <div
          style={{
            background: DUEL_CARD_ELEVATED,
            border: `1.5px solid ${mitAlpha(color, showFiling ? 0.58 : 0.25)}`,
            borderRadius: 16,
            padding: isRecap ? '11px 16px' : '15px 20px',
            opacity: showFiling ? filingSpring : 0,
            transform: `translateY(${showFiling ? (1 - filingSpring) * 12 : 12}px)`,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 6 }}>
            <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, letterSpacing: 1.4, color }}>
              FILING INSIGHT · {co.businessModel.filingInsight.sourceLabel.toUpperCase()}
            </span>
            {calloutBanner && (
              <span
                style={{
                  padding: '4px 12px',
                  borderRadius: 8,
                  background: mitAlpha(color, 0.2),
                  border: `1.5px solid ${mitAlpha(color, 0.72)}`,
                  fontFamily: LONG_MONO,
                  fontWeight: 900,
                  fontSize: isRecap ? 12 : 14,
                  letterSpacing: 0.9,
                  color,
                  transform: `scale(${heroPop})`,
                }}
              >
                {calloutBanner}
              </span>
            )}
          </div>
          <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 700, fontSize: isRecap ? 18 : 22, color: LONG_TEXT }}>
            {co.businessModel.filingInsight.headline}
          </div>
          {!isRecap && (
            <div style={{ fontFamily: LONG_SANS, fontSize: 16, color: LONG_MUTED, marginTop: 4, lineHeight: 1.38 }}>
              {co.businessModel.filingInsight.detail}
            </div>
          )}
        </div>

        {/* Vollständige, nie abgeschnittene STRATEGIC TRADE-OFF Box (für beide Unternehmen) */}
        {!isRecap && (
          <div
            style={{
              background: 'rgba(20, 20, 26, 0.96)',
              border: `1px solid ${DUEL_BORDER}`,
              borderRadius: 14,
              padding: '13px 18px',
              opacity: showTradeoff ? tradeoffSpring : 0,
              transform: `translateY(${showTradeoff ? (1 - tradeoffSpring) * 10 : 10}px)`,
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 12, letterSpacing: 1.5, color, marginBottom: 7 }}>
              STRATEGIC TRADE-OFF
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <span
                  style={{
                    fontFamily: LONG_MONO,
                    fontWeight: 800,
                    fontSize: 11,
                    color: LONG_GRUEN,
                    background: mitAlpha(LONG_GRUEN, 0.14),
                    padding: '2px 8px',
                    borderRadius: 5,
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  PRO
                </span>
                <span style={{ fontFamily: LONG_SANS, fontSize: 15, color: LONG_TEXT, lineHeight: 1.38, whiteSpace: 'normal' }}>
                  {tradeoff.pro}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <span
                  style={{
                    fontFamily: LONG_MONO,
                    fontWeight: 800,
                    fontSize: 11,
                    color: LONG_ROT,
                    background: mitAlpha(LONG_ROT, 0.14),
                    padding: '2px 8px',
                    borderRadius: 5,
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  CON
                </span>
                <span style={{ fontFamily: LONG_SANS, fontSize: 15, color: LONG_TEXT, lineHeight: 1.38, whiteSpace: 'normal' }}>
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

function SidebarReferenceCard({
  co,
  color,
  palette,
  segments,
  donutProgress,
  calloutBanner,
  idSuffix,
}: {
  co: DuelCompanyData
  color: string
  palette: string[]
  segments: ResolvedSegmentDisplay[]
  donutProgress: number
  calloutBanner: string | null
  idSuffix: string
}) {
  return (
    <div
      style={{
        background: DUEL_CARD,
        border: `1.5px solid ${DUEL_BORDER}`,
        borderRadius: 22,
        padding: '20px 22px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 14,
        opacity: 0.62,
        height: '100%',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} color={color} size={28} idSuffix={`side-${idSuffix}`} />
            <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 700, fontSize: 20, color: LONG_TEXT, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
              {co.companyName}
            </span>
          </div>
          <span
            style={{
              fontFamily: LONG_MONO,
              fontSize: 11,
              fontWeight: 700,
              color,
              border: `1px solid ${mitAlpha(color, 0.4)}`,
              padding: '3px 9px',
              borderRadius: 999,
              flexShrink: 0,
            }}
          >
            BENCHMARK
          </span>
        </div>

        <SegmentDonut
          ticker={co.ticker}
          companyName={co.companyName}
          segments={segments}
          palette={palette}
          progress={donutProgress}
          activeIdx={null}
          color={color}
          size={148}
          idSuffix={`side-${idSuffix}`}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 9, width: '100%' }}>
          {segments.slice(0, 4).map((seg, idx) => {
            const segColor = palette[idx % palette.length]!
            return (
              <div key={seg.name} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontFamily: LONG_SANS, fontSize: 14, color: LONG_TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {seg.name}
                  </span>
                  <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 14, color, flexShrink: 0 }}>
                    {seg.sharePct.toFixed(1)}%
                  </span>
                </div>
                <div style={{ height: 4, borderRadius: 999, background: 'rgba(243,241,236,0.06)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${seg.sharePct}%`, background: segColor, borderRadius: 999 }} />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {calloutBanner && (
        <div
          style={{
            background: DUEL_CARD_ELEVATED,
            border: `1px solid ${mitAlpha(color, 0.38)}`,
            borderRadius: 12,
            padding: '10px 12px',
            textAlign: 'center',
            fontFamily: LONG_MONO,
            fontWeight: 800,
            fontSize: 12,
            color,
          }}
        >
          {calloutBanner}
        </div>
      )}
    </div>
  )
}

function StackedMixComparisonBar({
  a,
  b,
  segmentsA,
  segmentsB,
  colorA,
  colorB,
  paletteA,
  paletteB,
  progress,
}: {
  a: DuelCompanyData
  b: DuelCompanyData
  segmentsA: ResolvedSegmentDisplay[]
  segmentsB: ResolvedSegmentDisplay[]
  colorA: string
  colorB: string
  paletteA: string[]
  paletteB: string[]
  progress: number
}) {
  const rows = [
    { co: a, segs: segmentsA, color: colorA, palette: paletteA, id: 'mix-a' },
    { co: b, segs: segmentsB, color: colorB, palette: paletteB, id: 'mix-b' },
  ]
  return (
    <div
      style={{
        background: DUEL_CARD,
        border: `1.5px solid ${DUEL_BORDER}`,
        borderRadius: 18,
        padding: '14px 22px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        opacity: progress,
        transform: `translateY(${(1 - progress) * 12}px)`,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 12, letterSpacing: 1.8, color: LONG_MUTED }}>
          STRUCTURAL REVENUE MIX COMPARISON · 100% STACKED
        </span>
        <span style={{ fontFamily: LONG_MONO, fontSize: 12, color: LONG_MUTED }}>
          CORE NETWORK VS. DIVERSIFIED SERVICES
        </span>
      </div>

      {rows.map(({ co, segs, color, palette, id }) => {
        const total = Math.max(1, segs.reduce((s, x) => s + x.sharePct, 0))
        return (
          <div key={co.ticker} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 145, display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
              <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} color={color} size={24} idSuffix={id} />
              <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 14, color }}>{co.ticker}</span>
            </div>
            <div
              style={{
                flex: 1,
                height: 32,
                borderRadius: 10,
                background: 'rgba(243,241,236,0.06)',
                overflow: 'hidden',
                display: 'flex',
                gap: 2,
              }}
            >
              {segs.slice(0, 5).map((seg, idx) => {
                const wPct = ((seg.sharePct / total) * 100) * progress
                const bg = idx === 0 ? color : palette[idx % palette.length]!
                return (
                  <div
                    key={seg.name}
                    style={{
                      width: `${wPct}%`,
                      height: '100%',
                      background: bg,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '0 8px',
                      overflow: 'hidden',
                    }}
                  >
                    {seg.sharePct >= 14 && (
                      <span
                        style={{
                          fontFamily: LONG_MONO,
                          fontWeight: 800,
                          fontSize: 12,
                          color: idx === 0 ? '#0A0A0C' : LONG_TEXT,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {seg.name} {seg.sharePct.toFixed(1)}%
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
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
    () => resolveSegmentDisplayMetrics(a.businessModel.segments),
    [a.businessModel.segments],
  )
  const segmentsB = useMemo(
    () => resolveSegmentDisplayMetrics(b.businessModel.segments),
    [b.businessModel.segments],
  )

  const tradeoffA = useMemo(
    () => resolveStrategicTradeoff(phasePlan.phaseTextA, a, b),
    [phasePlan.phaseTextA, a, b],
  )
  const tradeoffB = useMemo(
    () => resolveStrategicTradeoff(phasePlan.phaseTextB, b, a),
    [phasePlan.phaseTextB, b, a],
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
  const flowStep = phasePlan.flowStepAt(frame)

  const transitionStart = Math.max(0, phasePlan.phase2Start - 10)
  const splitFadeIn = interpolate(frame, [transitionStart, phasePlan.phase2Start + 2], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const showPhase1Layer = frame < phasePlan.phase2Start + 2
  const phase1Opacity = 1 - splitFadeIn

  const donutAnim = spring({
    frame: Math.max(0, frame - phasePlan.phase2Start),
    fps,
    config: { damping: 18, mass: 0.9 },
  })

  // Gleitendes 70% / 30% Active-Stage-Sizing -> 30% / 70% -> 50% / 50% Recap
  const toPhase3 = spring({
    frame: Math.max(0, frame - phasePlan.phase3Start),
    fps,
    config: { damping: 18, mass: 0.9 },
  })
  const toPhase4 = spring({
    frame: Math.max(0, frame - phasePlan.phase4Start),
    fps,
    config: { damping: 17, mass: 0.85 },
  })
  const weightA = 70 - 40 * toPhase3 + 20 * toPhase4
  const weightB = 100 - weightA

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

  const showTradeoffA = frame >= phasePlan.tradeoffStartA
  const showTradeoffB = frame >= phasePlan.tradeoffStartB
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

  const showPhase4 = activePhase === 4
  const activeSegA = activePhase === 2 ? phasePlan.activeSegmentIdxA(frame) : null
  const activeSegB = activePhase === 3 ? phasePlan.activeSegmentIdxB(frame) : null

  const phaseLabel =
    activePhase === 1
      ? 'SHARED ECONOMICS'
      : activePhase === 2
        ? `${a.ticker} ACTIVE STAGE`
        : activePhase === 3
          ? `${b.ticker} ACTIVE STAGE`
          : 'HEAD-TO-HEAD RECAP'

  return (
    <AbsoluteFill style={{ padding: '56px 96px 32px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Kapitel-Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.4, color: LONG_MUTED }}>
            HOW THEY MAKE MONEY · SEGMENT MIX &amp; SEC FILINGS
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 48, color: LONG_TEXT, marginTop: 2, lineHeight: 1.05 }}>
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

      {/* Phase 1: Shared Business Flow */}
      {showPhase1Layer ? (
        <SharedBusinessFlowPhase
          flow={flow}
          plan={plan}
          colorA={colorA}
          colorB={colorB}
          frame={frame}
          fps={fps}
          flowStep={flowStep}
          opacity={phase1Opacity}
        />
      ) : null}

      {/* Phasen 2–4: Active Stage (70%/30%) -> 30%/70% -> 50/50 Recap + Stacked Mix Bar + Question */}
      {frame >= transitionStart && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            flex: 1,
            opacity: splitFadeIn,
            minHeight: 0,
            ...(showPhase1Layer
              ? {
                  position: 'absolute' as const,
                  left: 96,
                  right: 96,
                  top: 146,
                  bottom: 32,
                }
              : {}),
          }}
        >
          <div style={{ display: 'flex', gap: 20, flex: 1, minHeight: 0 }}>
            {/* Linker Slot (Ticker A) */}
            <div style={{ flex: weightA, minWidth: 0, height: '100%' }}>
              {activePhase === 3 ? (
                <SidebarReferenceCard
                  co={a}
                  color={colorA}
                  palette={paletteA}
                  segments={segmentsA}
                  donutProgress={donutAnim}
                  calloutBanner={calloutA}
                  idSuffix="a"
                />
              ) : (
                <ActiveStageCompanyCard
                  co={a}
                  color={colorA}
                  palette={paletteA}
                  segments={segmentsA}
                  activeSegIdx={activeSegA}
                  donutProgress={donutAnim}
                  showFiling={showFilingA || showPhase4}
                  filingSpring={showPhase4 ? 1 : filingSpringA}
                  calloutBanner={calloutA}
                  tradeoff={tradeoffA}
                  showTradeoff={showTradeoffA}
                  tradeoffSpring={tradeoffSpringA}
                  frame={frame}
                  segTimeline={phasePlan.segTimelineA}
                  isRecap={showPhase4}
                  idSuffix="a"
                />
              )}
            </div>

            {/* Rechter Slot (Ticker B) */}
            <div style={{ flex: weightB, minWidth: 0, height: '100%' }}>
              {activePhase === 2 ? (
                <SidebarReferenceCard
                  co={b}
                  color={colorB}
                  palette={paletteB}
                  segments={segmentsB}
                  donutProgress={donutAnim}
                  calloutBanner={calloutB}
                  idSuffix="b"
                />
              ) : (
                <ActiveStageCompanyCard
                  co={b}
                  color={colorB}
                  palette={paletteB}
                  segments={segmentsB}
                  activeSegIdx={activeSegB}
                  donutProgress={donutAnim}
                  showFiling={showFilingB || showPhase4}
                  filingSpring={showPhase4 ? 1 : filingSpringB}
                  calloutBanner={calloutB}
                  tradeoff={tradeoffB}
                  showTradeoff={showTradeoffB}
                  tradeoffSpring={tradeoffSpringB}
                  frame={frame}
                  segTimeline={phasePlan.segTimelineB}
                  isRecap={showPhase4}
                  idSuffix="b"
                />
              )}
            </div>
          </div>

          {/* Phase 4: Gestapelter 100-%-Mix-Vergleichsbalken + QUESTION-Box */}
          {showPhase4 && (
            <>
              <StackedMixComparisonBar
                a={a}
                b={b}
                segmentsA={segmentsA}
                segmentsB={segmentsB}
                colorA={colorA}
                colorB={colorB}
                paletteA={paletteA}
                paletteB={paletteB}
                progress={toPhase4}
              />

              <div
                style={{
                  background: DUEL_CARD,
                  border: `1.5px solid ${mitAlpha(colorB, 0.55)}`,
                  borderLeft: `5px solid ${colorB}`,
                  borderRadius: 15,
                  padding: '13px 26px 13px 30px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 24,
                  opacity: toPhase4,
                  transform: `translateY(${(1 - toPhase4) * 12}px)`,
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
            </>
          )}
        </div>
      )}
    </AbsoluteFill>
  )
}
