/**
 * Kapitel 2: How They Make Money — Editorial-Cinema & Mobile-First Staging
 * (64 % Mobile, 33 % Desktop, 15 % Smart-TV):
 *  - Dezentes Dot-Grid & phasenreaktives Ambient-Licht + sanftes Kamera-Atmen (1.000 -> 1.014)
 *  - Phase 1: Shared Business Flow (dynamisch: Payment Rail / AI Silicon Value Chain / Cloud Platform / Universal)
 *  - Phase 2 & 3: 1-Focus-Per-Beat Company Spotlight Stage (links Hero-Donut mit echtem Logo & 20px+ Segment-Balken,
 *    rechts genau EIN aktiver Kino-Beat zur Zeit: 01 ENGINE -> 02 CATALYST -> 03 UPSIDE VS THE CATCH)
 *  - Phase 4: 50/50 Head-to-Head Recap + Gestapelter 100-%-Mix-Vergleichsbalken + Übergangsfrage in Kapitel 3
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import {
  buildSharedBusinessFlow,
  computeCh02PhasePlan,
  condenseForScreen,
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
  logoUrl,
  segments,
  palette,
  progress,
  activeIdx,
  color,
  size = 260,
  idSuffix = '0',
}: {
  ticker: string
  companyName: string
  logoUrl?: string | null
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
  const logoSize = Math.round(size * 0.25)

  let accOffset = 0
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <div
        style={{
          position: 'absolute',
          inset: Math.round(size * 0.12),
          borderRadius: 999,
          background: `radial-gradient(circle, ${mitAlpha(color, 0.18)} 0%, rgba(10,10,12,0) 70%)`,
          pointerEvents: 'none',
        }}
      />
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
            <g key={seg.name} opacity={isDimmed ? 0.26 : 1}>
              {isActive && dash > 0 && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="none"
                  stroke={mitAlpha(sliceColor, 0.38)}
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

      {/* Pflicht: echtes Firmenlogo immer zentriert im Donut */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          pointerEvents: 'none',
        }}
      >
        <DuelBrandLogo
          ticker={ticker}
          companyName={companyName}
          logoUrl={logoUrl}
          color={color}
          size={logoSize}
          idSuffix={`donut-${idSuffix}`}
          variant="donut"
        />
        {size >= 180 && activeIdx != null && segments[activeIdx] && (
          <span
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 900,
              fontSize: 14,
              color,
              letterSpacing: 1,
              background: 'rgba(10,10,14,0.88)',
              padding: '3px 10px',
              borderRadius: 999,
              border: `1px solid ${mitAlpha(color, 0.45)}`,
            }}
          >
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
  phaseEnd,
  flowStep,
}: {
  flow: SharedBusinessFlowModel
  plan: DuelVideoPlan
  colorA: string
  colorB: string
  frame: number
  fps: number
  phaseEnd: number
  flowStep: 0 | 1 | 2 | 3
}) {
  const a = plan.comparison.companyA
  const b = plan.comparison.companyB
  const dashOffset = -(frame * 2.6) % 36
  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.16)
  const phasePct = Math.max(0, Math.min(100, (frame / Math.max(1, phaseEnd)) * 100))

  const orbT1 = (frame * 0.018) % 1
  const orbT2 = ((frame * 0.018) + 0.5) % 1
  const orbLeftX = 325 + (615 - 325) * orbT1
  const orbLeftX2 = 325 + (615 - 325) * orbT2
  const orbRightX = 1040 + (1325 - 1040) * orbT1
  const orbRightX2 = 1040 + (1325 - 1040) * orbT2

  const qBez = (t: number) => {
    const u = 1 - t
    const x = u * u * 1490 + 2 * u * t * 828 + t * t * 170
    const y = u * u * 205 + 2 * u * t * 275 + t * t * 205
    return { x, y }
  }
  const retOrb = qBez((frame * 0.014) % 1)

  const nodeEntrance = (idx: number) =>
    spring({
      frame: Math.max(0, frame - idx * 7),
      fps,
      config: { damping: 16, mass: 0.85 },
    })

  const tollSpring = spring({
    frame: Math.max(0, frame - 14),
    fps,
    config: { damping: 15, mass: 0.9 },
  })
  const badgeSpring = spring({
    frame: Math.max(0, frame - (flowStep >= 3 ? 0 : 24)),
    fps,
    config: { damping: 14, mass: 0.8 },
  })

  const n0 = flow.nodes[0]!
  const n1 = flow.nodes[1]!
  const n2 = flow.nodes[2]!

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, flex: 1, minHeight: 0 }}>
      <div
        style={{
          background: 'rgba(18,18,22,0.9)',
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
            {flow.primaryBadge}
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
            <line x1={325} y1={142} x2={615} y2={142} stroke={mitAlpha(colorA, 0.6)} strokeWidth={4} strokeDasharray="10 8" strokeDashoffset={dashOffset} />
            <polygon points="615,134 631,142 615,150" fill={colorA} />
            <line x1={1040} y1={142} x2={1325} y2={142} stroke={mitAlpha(colorB, 0.6)} strokeWidth={4} strokeDasharray="10 8" strokeDashoffset={dashOffset} />
            <polygon points="1325,134 1341,142 1325,150" fill={colorB} />
            <path d="M 1490 205 Q 828 275 170 205" fill="none" stroke="rgba(243,241,236,0.22)" strokeWidth={2.5} strokeDasharray="7 7" strokeDashoffset={-dashOffset} />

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

          <div
            style={{
              width: 320,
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
            <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, letterSpacing: 1.8, color: colorA }}>STEP 01</div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 27, color: LONG_TEXT, marginTop: 6, lineHeight: 1.15 }}>
              {n0.title}
            </div>
            <div style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_MUTED, marginTop: 6 }}>{n0.subtitle}</div>
          </div>

          <div
            style={{
              width: 444,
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
            <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13.5, letterSpacing: 2, color: LONG_GRUEN }}>
              {flow.centerEyebrow}
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 22, marginTop: 12, marginBottom: 10 }}>
              <DuelBrandLogo ticker={plan.tickerA} companyName={a.companyName} logoUrl={a.logoUrl} color={colorA} size={48} idSuffix="flow-a" />
              <span style={{ fontFamily: LONG_MONO, fontSize: 16, color: LONG_MUTED }}>×</span>
              <DuelBrandLogo ticker={plan.tickerB} companyName={b.companyName} logoUrl={b.logoUrl} color={colorB} size={48} idSuffix="flow-b" />
            </div>
            <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 24, color: LONG_TEXT }}>
              {flow.centerTollLabel}
            </div>
            <div style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_MUTED, marginTop: 4 }}>
              {flow.centerTollSub}
            </div>
          </div>

          <div style={{ width: 332, display: 'flex', flexDirection: 'column', gap: 14, zIndex: 1 }}>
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
                <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 1.6, color: colorB }}>
                  STEP 0{idx + 2}
                </div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 23, color: LONG_TEXT, marginTop: 2 }}>
                  {nd.title}
                </div>
                <div style={{ fontFamily: LONG_SANS, fontSize: 18, color: LONG_MUTED, marginTop: 2 }}>{nd.subtitle}</div>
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
                  fontSize: 13.5,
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
          <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED, letterSpacing: 1 }}>
            UP NEXT · {a.ticker} SEGMENT SPOTLIGHT →
          </span>
        </div>
      </div>

      {/* Untere Start-Karten mit echten Logos */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        {[
          { co: a, color: colorA, id: 'start-a' },
          { co: b, color: colorB, id: 'start-b' },
        ].map(({ co, color, id }) => {
          const top = co.businessModel.segments[0]
          return (
            <div
              key={co.ticker}
              style={{
                background: 'rgba(18,18,22,0.9)',
                border: `1.5px solid ${mitAlpha(color, 0.48)}`,
                borderRadius: 18,
                padding: '15px 22px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 16,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} logoUrl={co.logoUrl} color={color} size={42} idSuffix={id} />
                <div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 700, fontSize: 23, color: LONG_TEXT }}>
                    {co.companyName}
                  </div>
                  <div style={{ fontFamily: LONG_SANS, fontSize: 17, color: LONG_MUTED }}>
                    {top ? `#1 Engine: ${top.name} (${top.sharePct.toFixed(1)}%)` : co.industry}
                  </div>
                </div>
              </div>
              <span
                style={{
                  fontFamily: LONG_MONO,
                  fontSize: 13,
                  fontWeight: 800,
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

      <div style={{ height: 4, width: '100%', background: 'rgba(243,241,236,0.07)', borderRadius: 999, overflow: 'hidden' }}>
        <div
          style={{
            height: '100%',
            width: `${phasePct}%`,
            background: `linear-gradient(90deg, ${colorA}, ${colorB})`,
            borderRadius: 999,
          }}
        />
      </div>
    </div>
  )
}

function CompanySpotlightStage({
  co,
  rival,
  color,
  rivalColor,
  palette,
  segments,
  activeSegIdx,
  donutProgress,
  filingStart,
  tradeoffStart,
  calloutBanner,
  tradeoff,
  segTimeline,
  phaseStart,
  phaseEnd,
  frame,
  fps,
  dockLabel,
  idSuffix,
}: {
  co: DuelCompanyData
  rival: DuelCompanyData
  color: string
  rivalColor: string
  palette: string[]
  segments: ResolvedSegmentDisplay[]
  activeSegIdx: number | null
  donutProgress: number
  filingStart: number
  tradeoffStart: number
  calloutBanner: string | null
  tradeoff: { pro: string; con: string }
  segTimeline: { index: number; startFrame: number }[]
  phaseStart: number
  phaseEnd: number
  frame: number
  fps: number
  dockLabel: string
  idSuffix: string
}) {
  const topSeg = segments[0]
  const rivalTop = rival.businessModel.segments[0]
  const phasePct = Math.max(0, Math.min(100, ((frame - phaseStart) / Math.max(1, phaseEnd - phaseStart)) * 100))

  // Subtiles Kamera-Atmen (1.000 -> 1.014 über die gesamte Spotlight-Phase)
  const breathScale = 1 + (phasePct / 100) * 0.014

  // Exakt EIN aktiver Kino-Beat rechts (kein 3-Boxen-Textfriedhof!)
  const activeBeat: 1 | 2 | 3 = frame >= tradeoffStart ? 3 : frame >= filingStart ? 2 : 1
  const X = 10
  const b1Op =
    frame >= filingStart - X / 2
      ? interpolate(frame, [filingStart - X / 2, filingStart + X / 2], [1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 1
  const b2In = interpolate(frame, [filingStart - X / 2, filingStart + X / 2], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const b2Out = interpolate(frame, [tradeoffStart - X / 2, tradeoffStart + X / 2], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const b2Op = b2In * b2Out
  const b3Op = interpolate(frame, [tradeoffStart - X / 2, tradeoffStart + X / 2], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const b1Spring = spring({
    frame: Math.max(0, frame - phaseStart),
    fps,
    config: { damping: 16, mass: 0.85 },
  })

  const capexSelf = co.growthProfitability.capexPctOfRev
  const capexRival = rival.growthProfitability.capexPctOfRev
  const showCapexPair = capexSelf != null && capexRival != null && Math.abs(capexSelf - capexRival) >= 4

  const summaryShort = condenseForScreen(co.businessModel.summary, 140)
  const filingHeadline = co.currentCatalyst ? co.currentCatalyst.headline : co.businessModel.filingInsight.headline
  const filingDetailShort = condenseForScreen(co.businessModel.filingInsight.detail, 145)
  const proShort = condenseForScreen(tradeoff.pro, 145)
  const conShort = condenseForScreen(tradeoff.con, 145)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1, minHeight: 0, transform: `scale(${breathScale})`, transformOrigin: 'center center' }}>
      <div style={{ display: 'flex', gap: 26, flex: 1, minHeight: 0 }}>
        {/* LINKE SPALTE (43%): Visueller Anker (Logo + 260px Donut + mobile-optimierte 20-22px Balken) */}
        <div
          style={{
            flex: '0 0 43%',
            background: 'rgba(18,18,22,0.88)',
            border: `1.5px solid ${mitAlpha(color, 0.72)}`,
            boxShadow: `0 0 38px ${mitAlpha(color, 0.14)}`,
            borderRadius: 24,
            padding: '22px 26px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 12,
            minWidth: 0,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
              <DuelBrandLogo
                ticker={co.ticker}
                companyName={co.companyName}
                logoUrl={co.logoUrl}
                color={color}
                size={46}
                idSuffix={`spot-hdr-${idSuffix}`}
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 30, color: LONG_TEXT, lineHeight: 1.05, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {co.companyName}
                </div>
                <div style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED, letterSpacing: 1.4, marginTop: 3 }}>
                  {co.ticker} · {co.businessModel.revenueModelTag.toUpperCase()}
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '4px 0' }}>
            <SegmentDonut
              ticker={co.ticker}
              companyName={co.companyName}
              logoUrl={co.logoUrl}
              segments={segments}
              palette={palette}
              progress={donutProgress}
              activeIdx={activeSegIdx}
              color={color}
              size={260}
              idSuffix={`spot-${idSuffix}`}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            {segments.slice(0, 4).map((seg, idx) => {
              const isHighlighted = activeSegIdx === idx
              const isSegDimmed = activeSegIdx != null && !isHighlighted
              const segColor = palette[idx % palette.length]!
              const growth = seg.resolvedGrowthPct
              const segStart = segTimeline[idx]?.startFrame ?? phaseStart
              const barGrow = interpolate(frame, [segStart, segStart + 22], [0.25, 1], {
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
                    gap: 6,
                    padding: isHighlighted ? '9px 14px' : '5px 8px',
                    borderRadius: 12,
                    background: isHighlighted ? mitAlpha(color, 0.14) : 'transparent',
                    borderLeft: `3.5px solid ${isHighlighted ? color : 'transparent'}`,
                    opacity: isSegDimmed ? 0.38 : 1,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                      <span style={{ width: 11, height: 11, borderRadius: 3, background: isHighlighted ? color : segColor, flexShrink: 0 }} />
                      <span
                        style={{
                          fontFamily: LONG_SANS,
                          fontWeight: isHighlighted ? 800 : 700,
                          fontSize: isHighlighted ? 22 : 20,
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
                            fontSize: 13.5,
                            color: growth >= 0 ? LONG_GRUEN : LONG_ROT,
                            fontWeight: 800,
                            background: mitAlpha(growth >= 0 ? LONG_GRUEN : LONG_ROT, 0.15),
                            padding: '2px 8px',
                            borderRadius: 6,
                          }}
                        >
                          {fmtPct(growth, 1, true)}
                        </span>
                      )}
                      {seg.operatingMarginPct != null && (
                        <span style={{ fontFamily: LONG_MONO, fontSize: 13.5, color: LONG_MUTED, fontWeight: 700 }}>
                          {fmtPct(seg.operatingMarginPct)} M
                        </span>
                      )}
                      <span style={{ fontFamily: LONG_MONO, fontWeight: 900, fontSize: 22, color }}>
                        {seg.sharePct.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div style={{ height: 8, borderRadius: 999, background: 'rgba(243,241,236,0.08)', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${barPct}%`,
                        borderRadius: 999,
                        background: isHighlighted ? color : segColor,
                        boxShadow: isHighlighted ? `0 0 12px ${mitAlpha(color, 0.6)}` : 'none',
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* RECHTE SPALTE (57%): Kino-Bühne mit genau 1 Fokus-Beat zur Zeit */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          {/* Beat-Fortschritts-Leiste */}
          <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
            {[
              { id: 1 as const, label: '01 ENGINE' },
              { id: 2 as const, label: '02 CATALYST' },
              { id: 3 as const, label: '03 UPSIDE VS CATCH' },
            ].map((item) => {
              const isAct = activeBeat === item.id
              const isPast = activeBeat > item.id
              return (
                <div
                  key={item.id}
                  style={{
                    fontFamily: LONG_MONO,
                    fontWeight: 900,
                    fontSize: 13,
                    letterSpacing: 1.5,
                    color: isAct ? '#0A0A0C' : isPast ? color : LONG_MUTED,
                    background: isAct ? color : isPast ? mitAlpha(color, 0.14) : 'rgba(243,241,236,0.04)',
                    border: `1.5px solid ${isAct || isPast ? mitAlpha(color, 0.65) : DUEL_BORDER}`,
                    padding: '7px 16px',
                    borderRadius: 999,
                  }}
                >
                  {item.label}
                </div>
              )
            })}
          </div>

          {/* Aktive Beat-Bühne */}
          <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
            {/* BEAT 01: HERO REVENUE ENGINE */}
            {frame < filingStart + X && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'rgba(18,18,22,0.9)',
                  border: `1.5px solid ${mitAlpha(color, 0.62)}`,
                  boxShadow: `0 0 40px ${mitAlpha(color, 0.14)}`,
                  borderRadius: 26,
                  padding: '38px 42px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  opacity: b1Op,
                  transform: `translateY(${(1 - b1Op) * -14}px)`,
                }}
              >
                <div>
                  <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, letterSpacing: 2.2, color }}>
                    #1 REVENUE ENGINE · {co.ticker}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 22, marginTop: 18 }}>
                    <span
                      style={{
                        fontFamily: LONG_DISPLAY,
                        fontWeight: 900,
                        fontSize: 92,
                        color,
                        lineHeight: 0.96,
                        fontVariantNumeric: 'tabular-nums',
                        letterSpacing: -2,
                      }}
                    >
                      {topSeg ? `${(topSeg.sharePct * Math.min(1, b1Spring)).toFixed(1)}%` : '—'}
                    </span>
                    <div style={{ fontFamily: LONG_SERIF, fontSize: 40, color: LONG_TEXT, lineHeight: 1.08 }}>
                      {topSeg ? topSeg.name : co.industry}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 22 }}>
                    {topSeg?.resolvedGrowthPct != null && (
                      <span
                        style={{
                          fontFamily: LONG_MONO,
                          fontWeight: 900,
                          fontSize: 16,
                          color: topSeg.resolvedGrowthPct >= 0 ? LONG_GRUEN : LONG_ROT,
                          background: mitAlpha(topSeg.resolvedGrowthPct >= 0 ? LONG_GRUEN : LONG_ROT, 0.15),
                          border: `1.5px solid ${mitAlpha(topSeg.resolvedGrowthPct >= 0 ? LONG_GRUEN : LONG_ROT, 0.5)}`,
                          borderRadius: 10,
                          padding: '6px 15px',
                        }}
                      >
                        YoY {fmtPct(topSeg.resolvedGrowthPct, 1, true)}
                      </span>
                    )}
                    {topSeg?.operatingMarginPct != null && (
                      <span
                        style={{
                          fontFamily: LONG_MONO,
                          fontWeight: 900,
                          fontSize: 16,
                          color: LONG_TEXT,
                          background: 'rgba(243,241,236,0.08)',
                          border: `1.5px solid ${DUEL_BORDER}`,
                          borderRadius: 10,
                          padding: '6px 15px',
                        }}
                      >
                        Op Margin {fmtPct(topSeg.operatingMarginPct)}
                      </span>
                    )}
                    {topSeg?.revenueUsdM != null && (
                      <span
                        style={{
                          fontFamily: LONG_MONO,
                          fontWeight: 800,
                          fontSize: 16,
                          color: LONG_MUTED,
                          background: 'rgba(243,241,236,0.05)',
                          border: `1px solid ${DUEL_BORDER}`,
                          borderRadius: 10,
                          padding: '6px 15px',
                        }}
                      >
                        ~{fmtMoneyM(topSeg.revenueUsdM, co.currency)}
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ fontFamily: LONG_SANS, fontSize: 23, color: LONG_TEXT, lineHeight: 1.42 }}>
                  {summaryShort}
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingTop: 18,
                    borderTop: `1px solid ${DUEL_BORDER}`,
                    fontFamily: LONG_MONO,
                    fontSize: 15,
                    fontWeight: 800,
                  }}
                >
                  <span style={{ color: LONG_MUTED }}>MODEL · {co.businessModel.revenueModelTag.toUpperCase()}</span>
                  {capexSelf != null && (
                    <span style={{ color }}>CAPEX / REV · {capexSelf.toFixed(1)}%</span>
                  )}
                </div>
              </div>
            )}

            {/* BEAT 02: LIVE CATALYST & FILING SPOTLIGHT */}
            {frame >= filingStart - X && frame < tradeoffStart + X && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'rgba(20,20,28,0.95)',
                  border: `1.5px solid ${mitAlpha(color, 0.78)}`,
                  boxShadow: `0 0 42px ${mitAlpha(color, 0.18)}`,
                  borderRadius: 26,
                  padding: '38px 42px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  opacity: b2Op,
                  transform: `translateY(${(1 - b2In) * 18 - (1 - b2Out) * 14}px)`,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                  <span style={{ fontFamily: LONG_MONO, fontWeight: 900, fontSize: 15, letterSpacing: 2, color }}>
                    {co.currentCatalyst
                      ? `WHAT IS HAPPENING NOW · ${co.currentCatalyst.sourceLabel.toUpperCase()}`
                      : `FILING INSIGHT · ${co.businessModel.filingInsight.sourceLabel.toUpperCase()}`}
                  </span>
                  <span
                    style={{
                      fontFamily: LONG_MONO,
                      fontWeight: 800,
                      fontSize: 13.5,
                      color: LONG_TEXT,
                      background: 'rgba(243,241,236,0.07)',
                      border: `1px solid ${DUEL_BORDER}`,
                      borderRadius: 999,
                      padding: '4px 12px',
                    }}
                  >
                    #1 {topSeg ? `${topSeg.name} ${topSeg.sharePct.toFixed(1)}%` : co.ticker}
                  </span>
                </div>

                <div>
                  {calloutBanner && (
                    <div
                      style={{
                        display: 'inline-block',
                        marginBottom: 20,
                        padding: '8px 18px',
                        borderRadius: 12,
                        background: mitAlpha(color, 0.2),
                        border: `1.5px solid ${mitAlpha(color, 0.8)}`,
                        fontFamily: LONG_MONO,
                        fontWeight: 900,
                        fontSize: 17,
                        letterSpacing: 1.1,
                        color,
                      }}
                    >
                      {calloutBanner}
                    </div>
                  )}
                  <div style={{ fontFamily: LONG_SERIF, fontSize: filingHeadline.length > 72 ? 32 : 38, color: LONG_TEXT, lineHeight: 1.18 }}>
                    {filingHeadline}
                  </div>
                </div>

                <div
                  style={{
                    fontFamily: LONG_SANS,
                    fontSize: 22,
                    color: LONG_MUTED,
                    lineHeight: 1.44,
                    paddingTop: 20,
                    borderTop: `1px solid ${DUEL_BORDER}`,
                  }}
                >
                  {filingDetailShort}
                </div>
              </div>
            )}

            {/* BEAT 03: FULL-WIDTH GESTAPELTE DUAL-IMPACT-MATRIZE (UPSIDE ↑ / THE CATCH ↓) */}
            {frame >= tradeoffStart - X && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 20,
                  opacity: b3Op,
                  transform: `translateY(${(1 - b3Op) * 18}px)`,
                }}
              >
                <div
                  style={{
                    flex: 1,
                    background: `linear-gradient(135deg, ${mitAlpha(LONG_GRUEN, 0.14)} 0%, rgba(16,20,18,0.95) 100%)`,
                    border: `2px solid ${mitAlpha(LONG_GRUEN, 0.58)}`,
                    boxShadow: `0 0 32px ${mitAlpha(LONG_GRUEN, 0.12)}`,
                    borderRadius: 24,
                    padding: '28px 34px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    gap: 12,
                  }}
                >
                  <div style={{ fontFamily: LONG_MONO, fontWeight: 900, fontSize: 16, letterSpacing: 2, color: LONG_GRUEN }}>
                    ↑ UPSIDE · {co.ticker}
                  </div>
                  <div style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 24, color: LONG_TEXT, lineHeight: 1.38 }}>
                    {proShort}
                  </div>
                </div>

                <div
                  style={{
                    flex: 1,
                    background: `linear-gradient(135deg, ${mitAlpha(LONG_ROT, 0.14)} 0%, rgba(22,16,16,0.95) 100%)`,
                    border: `2px solid ${mitAlpha(LONG_ROT, 0.58)}`,
                    boxShadow: `0 0 32px ${mitAlpha(LONG_ROT, 0.12)}`,
                    borderRadius: 24,
                    padding: '28px 34px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    gap: 12,
                  }}
                >
                  <div style={{ fontFamily: LONG_MONO, fontWeight: 900, fontSize: 16, letterSpacing: 2, color: LONG_ROT }}>
                    ↓ THE CATCH · {co.ticker}
                  </div>
                  <div style={{ fontFamily: LONG_SANS, fontWeight: 600, fontSize: 24, color: LONG_TEXT, lineHeight: 1.38 }}>
                    {conShort}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Schlankes Rival-Dock (Mobile-Safe Zone unten) + Phasen-Fortschritt */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div
          style={{
            height: 50,
            background: 'rgba(16,16,22,0.95)',
            border: `1px solid ${DUEL_BORDER}`,
            borderRadius: 14,
            padding: '0 22px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13.5, letterSpacing: 1.5, color: rivalColor }}>
              {dockLabel}
            </span>
            <DuelBrandLogo
              ticker={rival.ticker}
              companyName={rival.companyName}
              logoUrl={rival.logoUrl}
              color={rivalColor}
              size={28}
              idSuffix={`dock-${idSuffix}`}
            />
            <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 17, color: LONG_TEXT }}>
              {rival.companyName}
            </span>
            {rivalTop && (
              <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED }}>
                #1: {rivalTop.name} ({rivalTop.sharePct.toFixed(1)}%)
              </span>
            )}
          </div>

          {showCapexPair && (
            <div style={{ fontFamily: LONG_MONO, fontSize: 14, fontWeight: 800, display: 'flex', gap: 10, alignItems: 'center' }}>
              <span style={{ color: LONG_MUTED }}>CAPEX / REV:</span>
              <span style={{ color }}>{co.ticker} {capexSelf!.toFixed(1)}%</span>
              <span style={{ color: LONG_MUTED }}>vs</span>
              <span style={{ color: rivalColor }}>{rival.ticker} {capexRival!.toFixed(1)}%</span>
            </div>
          )}
        </div>
        <div style={{ height: 4, width: '100%', background: 'rgba(243,241,236,0.07)', borderRadius: 999, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${phasePct}%`, background: color, borderRadius: 999 }} />
        </div>
      </div>
    </div>
  )
}

function RecapCompanyCard({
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
        background: 'rgba(18,18,22,0.9)',
        border: `1.5px solid ${mitAlpha(color, 0.58)}`,
        borderRadius: 22,
        padding: '18px 24px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 12,
        height: '100%',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <DuelBrandLogo
            ticker={co.ticker}
            companyName={co.companyName}
            logoUrl={co.logoUrl}
            color={color}
            size={38}
            idSuffix={`recap-hdr-${idSuffix}`}
          />
          <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 26, color: LONG_TEXT }}>
            {co.companyName}
          </span>
        </div>
        <span
          style={{
            fontFamily: LONG_MONO,
            fontSize: 12.5,
            fontWeight: 800,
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
          ticker={co.ticker}
          companyName={co.companyName}
          logoUrl={co.logoUrl}
          segments={segments}
          palette={palette}
          progress={donutProgress}
          activeIdx={null}
          color={color}
          size={158}
          idSuffix={`recap-${idSuffix}`}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 9, flex: 1, minWidth: 0 }}>
          {segments.slice(0, 3).map((seg, idx) => {
            const segColor = palette[idx % palette.length]!
            return (
              <div key={seg.name} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 19, color: LONG_TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {seg.name}
                  </span>
                  <span style={{ fontFamily: LONG_MONO, fontWeight: 900, fontSize: 19, color, flexShrink: 0 }}>
                    {seg.sharePct.toFixed(1)}%
                  </span>
                </div>
                <div style={{ height: 7, borderRadius: 999, background: 'rgba(243,241,236,0.08)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${seg.sharePct}%`, background: segColor, borderRadius: 999 }} />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div
        style={{
          background: DUEL_CARD_ELEVATED,
          border: `1px solid ${mitAlpha(color, 0.42)}`,
          borderRadius: 13,
          padding: '11px 16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <span style={{ fontFamily: LONG_SANS, fontSize: 17, color: LONG_TEXT, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}>
          {co.businessModel.filingInsight.headline}
        </span>
        {calloutBanner && (
          <span style={{ fontFamily: LONG_MONO, fontWeight: 900, fontSize: 13, color, flexShrink: 0, whiteSpace: 'nowrap' }}>
            {calloutBanner}
          </span>
        )}
      </div>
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
  subtitle,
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
  subtitle: string
  progress: number
}) {
  const rows = [
    { co: a, segs: segmentsA, color: colorA, palette: paletteA, id: 'mix-a' },
    { co: b, segs: segmentsB, color: colorB, palette: paletteB, id: 'mix-b' },
  ]
  return (
    <div
      style={{
        background: 'rgba(18,18,22,0.9)',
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
        <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, letterSpacing: 1.8, color: LONG_MUTED }}>
          STRUCTURAL REVENUE MIX COMPARISON · 100% STACKED
        </span>
        <span style={{ fontFamily: LONG_MONO, fontSize: 13, color: LONG_MUTED }}>
          {subtitle}
        </span>
      </div>

      {rows.map(({ co, segs, color, palette, id }) => {
        const total = Math.max(1, segs.reduce((s, x) => s + x.sharePct, 0))
        return (
          <div key={co.ticker} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 152, display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
              <DuelBrandLogo ticker={co.ticker} companyName={co.companyName} logoUrl={co.logoUrl} color={color} size={28} idSuffix={id} />
              <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, color }}>{co.ticker}</span>
            </div>
            <div
              style={{
                flex: 1,
                height: 36,
                borderRadius: 10,
                background: 'rgba(243,241,236,0.06)',
                overflow: 'hidden',
                display: 'flex',
                gap: 2,
              }}
            >
              {segs.slice(0, 5).map((seg, idx) => {
                const wPct = (seg.sharePct / total) * 100 * progress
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
                      padding: '0 10px',
                      overflow: 'hidden',
                    }}
                  >
                    {seg.sharePct >= 14 && (
                      <span
                        style={{
                          fontFamily: LONG_MONO,
                          fontWeight: 900,
                          fontSize: 14,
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

  const segmentsA = useMemo(() => resolveSegmentDisplayMetrics(a.businessModel.segments), [a.businessModel.segments])
  const segmentsB = useMemo(() => resolveSegmentDisplayMetrics(b.businessModel.segments), [b.businessModel.segments])

  const tradeoffA = useMemo(() => resolveStrategicTradeoff(phasePlan.phaseTextA, a, b), [phasePlan.phaseTextA, a, b])
  const tradeoffB = useMemo(() => resolveStrategicTradeoff(phasePlan.phaseTextB, b, a), [phasePlan.phaseTextB, b, a])

  const calloutA = useMemo(() => extractFilingCalloutBanner(a.businessModel.filingInsight), [a.businessModel.filingInsight])
  const calloutB = useMemo(() => extractFilingCalloutBanner(b.businessModel.filingInsight), [b.businessModel.filingInsight])
  const transitionQuestion = useMemo(() => extractCh02TransitionQuestion(scriptText), [scriptText])

  const activePhase = phasePlan.activePhaseAt(frame)
  const flowStep = phasePlan.flowStepAt(frame)

  const X = 12
  const p1Opacity =
    frame >= phasePlan.phase2Start - X / 2
      ? interpolate(frame, [phasePlan.phase2Start - X / 2, phasePlan.phase2Start + X / 2], [1, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 1
  const p2In = interpolate(frame, [phasePlan.phase2Start - X / 2, phasePlan.phase2Start + X / 2], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const p2Out = interpolate(frame, [phasePlan.phase3Start - X / 2, phasePlan.phase3Start + X / 2], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const p2Opacity = p2In * p2Out

  const p3In = interpolate(frame, [phasePlan.phase3Start - X / 2, phasePlan.phase3Start + X / 2], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const p3Out = interpolate(frame, [phasePlan.phase4Start - X / 2, phasePlan.phase4Start + X / 2], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
  const p3Opacity = p3In * p3Out

  const p4In = interpolate(frame, [phasePlan.phase4Start - X / 2, phasePlan.phase4Start + X / 2], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })

  const donutAnimA = spring({ frame: Math.max(0, frame - phasePlan.phase2Start), fps, config: { damping: 18, mass: 0.9 } })
  const donutAnimB = spring({ frame: Math.max(0, frame - phasePlan.phase3Start), fps, config: { damping: 18, mass: 0.9 } })
  const toPhase4 = spring({ frame: Math.max(0, frame - phasePlan.phase4Start), fps, config: { damping: 17, mass: 0.85 } })

  const activeSegA = activePhase === 2 ? phasePlan.activeSegmentIdxA(frame) : null
  const activeSegB = activePhase === 3 ? phasePlan.activeSegmentIdxB(frame) : null

  const phaseLabel =
    activePhase === 1
      ? 'SHARED ECONOMICS'
      : activePhase === 2
        ? `${a.ticker} SPOTLIGHT`
        : activePhase === 3
          ? `${b.ticker} SPOTLIGHT`
          : 'HEAD-TO-HEAD RECAP'

  const effectiveFilingA = focus === 'filing_a' ? Math.min(phasePlan.filingStartA, frame) : phasePlan.filingStartA
  const effectiveFilingB = focus === 'filing_b' ? Math.min(phasePlan.filingStartB, frame) : phasePlan.filingStartB

  // Phasenreaktives Ambient-Licht (wandert sauber von Links -> Rechts -> Ausgewogen)
  const ambientBg =
    activePhase === 2
      ? `radial-gradient(ellipse 56% 52% at 22% 48%, ${mitAlpha(colorA, 0.14)} 0%, rgba(10,10,12,0) 70%), radial-gradient(ellipse 40% 40% at 86% 24%, ${mitAlpha(colorB, 0.04)} 0%, rgba(10,10,12,0) 70%)`
      : activePhase === 3
        ? `radial-gradient(ellipse 56% 52% at 22% 48%, ${mitAlpha(colorB, 0.14)} 0%, rgba(10,10,12,0) 70%), radial-gradient(ellipse 40% 40% at 86% 24%, ${mitAlpha(colorA, 0.04)} 0%, rgba(10,10,12,0) 70%)`
        : `radial-gradient(ellipse 50% 46% at 24% 36%, ${mitAlpha(colorA, 0.09)} 0%, rgba(10,10,12,0) 70%), radial-gradient(ellipse 50% 46% at 76% 36%, ${mitAlpha(colorB, 0.09)} 0%, rgba(10,10,12,0) 70%)`

  return (
    <AbsoluteFill>
      {/* Kino-Atmosphäre: ultrafeines Dot-Grid + phasenreaktives Ambient-Licht */}
      <AbsoluteFill
        style={{
          backgroundImage: 'radial-gradient(rgba(243,241,236,0.055) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
          pointerEvents: 'none',
        }}
      />
      <AbsoluteFill style={{ background: ambientBg, pointerEvents: 'none' }} />

      <AbsoluteFill style={{ padding: '50px 88px 46px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Kapitel-Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexShrink: 0 }}>
          <div>
            <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2.4, color: LONG_MUTED }}>
              HOW THEY MAKE MONEY · SEGMENT MIX &amp; CATALYSTS
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 46, color: LONG_TEXT, marginTop: 2, lineHeight: 1.05 }}>
              Business Model &amp; Revenue Engines
            </div>
          </div>
          <div
            style={{
              fontFamily: LONG_MONO,
              fontWeight: 800,
              fontSize: 13.5,
              letterSpacing: 1.6,
              color: activePhase === 2 ? colorA : activePhase === 3 ? colorB : LONG_TEXT,
              border: `1.5px solid ${activePhase === 2 ? mitAlpha(colorA, 0.55) : activePhase === 3 ? mitAlpha(colorB, 0.55) : DUEL_BORDER}`,
              background: DUEL_CARD,
              padding: '7px 15px',
              borderRadius: 999,
            }}
          >
            {phaseLabel}
          </div>
        </div>

        {/* Bühnen-Container mit weichem Crossfade + dezentem Slide */}
        <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
          {frame < phasePlan.phase2Start + X && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                opacity: p1Opacity,
                transform: `translateX(${(1 - p1Opacity) * -28}px)`,
              }}
            >
              <SharedBusinessFlowPhase
                flow={flow}
                plan={plan}
                colorA={colorA}
                colorB={colorB}
                frame={frame}
                fps={fps}
                phaseEnd={phasePlan.phase2Start}
                flowStep={flowStep}
              />
            </div>
          )}

          {frame >= phasePlan.phase2Start - X && frame < phasePlan.phase3Start + X && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                opacity: p2Opacity,
                transform: `translateX(${(1 - p2In) * 32 - (1 - p2Out) * 28}px)`,
              }}
            >
              <CompanySpotlightStage
                co={a}
                rival={b}
                color={colorA}
                rivalColor={colorB}
                palette={paletteA}
                segments={segmentsA}
                activeSegIdx={activeSegA}
                donutProgress={donutAnimA}
                filingStart={effectiveFilingA}
                tradeoffStart={phasePlan.tradeoffStartA}
                calloutBanner={calloutA}
                tradeoff={tradeoffA}
                segTimeline={phasePlan.segTimelineA}
                phaseStart={phasePlan.phase2Start}
                phaseEnd={phasePlan.phase3Start}
                frame={frame}
                fps={fps}
                dockLabel="UP NEXT →"
                idSuffix="a"
              />
            </div>
          )}

          {frame >= phasePlan.phase3Start - X && frame < phasePlan.phase4Start + X && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                opacity: p3Opacity,
                transform: `translateX(${(1 - p3In) * 32 - (1 - p3Out) * 28}px)`,
              }}
            >
              <CompanySpotlightStage
                co={b}
                rival={a}
                color={colorB}
                rivalColor={colorA}
                palette={paletteB}
                segments={segmentsB}
                activeSegIdx={activeSegB}
                donutProgress={donutAnimB}
                filingStart={effectiveFilingB}
                tradeoffStart={phasePlan.tradeoffStartB}
                calloutBanner={calloutB}
                tradeoff={tradeoffB}
                segTimeline={phasePlan.segTimelineB}
                phaseStart={phasePlan.phase3Start}
                phaseEnd={phasePlan.phase4Start}
                frame={frame}
                fps={fps}
                dockLabel="CONTRAST VS"
                idSuffix="b"
              />
            </div>
          )}

          {frame >= phasePlan.phase4Start - X && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
                opacity: p4In,
                transform: `translateY(${(1 - p4In) * 16}px)`,
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, flex: 1, minHeight: 0 }}>
                <RecapCompanyCard co={a} color={colorA} palette={paletteA} segments={segmentsA} donutProgress={toPhase4} calloutBanner={calloutA} idSuffix="a" />
                <RecapCompanyCard co={b} color={colorB} palette={paletteB} segments={segmentsB} donutProgress={toPhase4} calloutBanner={calloutB} idSuffix="b" />
              </div>

              <StackedMixComparisonBar
                a={a}
                b={b}
                segmentsA={segmentsA}
                segmentsB={segmentsB}
                colorA={colorA}
                colorB={colorB}
                paletteA={paletteA}
                paletteB={paletteB}
                subtitle={flow.mixComparisonSubtitle}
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
                }}
              >
                <span
                  style={{
                    fontFamily: LONG_MONO,
                    fontWeight: 800,
                    fontSize: 15,
                    letterSpacing: 2.0,
                    color: colorB,
                    flexShrink: 0,
                    whiteSpace: 'nowrap',
                    paddingRight: 20,
                    borderRight: `1px solid ${DUEL_BORDER}`,
                  }}
                >
                  NEXT · THE MOAT
                </span>
                <span
                  style={{
                    fontFamily: LONG_SERIF,
                    fontSize: transitionQuestion.length > 95 ? 23 : 27,
                    lineHeight: 1.22,
                    color: LONG_TEXT,
                    flex: 1,
                  }}
                >
                  {transitionQuestion}
                </span>
              </div>
            </div>
          )}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  )
}
