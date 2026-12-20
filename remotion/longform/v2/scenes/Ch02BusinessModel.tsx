/**
 * Kapitel 2: Geschäftsmodell & Wachstumsmotoren (GEMINI.md).
 * - Teil A: Animiertes Wertschöpfungs-Flussdiagramm (Kunde -> Unternehmen -> Ergebnis inkl. Marge)
 * - Teil B: Sauberer horizontaler Stacked-Bar-Chart für Produktsegmente UND geografische Umsatzverteilung
 * - Anti-Monotonie: Aktiver Fokus bei 100 %, inaktive Knoten/Balken auf 30 % Deckkraft gedimmt.
 */
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { SourceBadge } from '../components/PatternInterrupts'
import { SAFE_ZONE, SMOOTH_SPRING_CONFIG, antiDeadAirCameraTransform, antiDeadAirSubFocus } from '../motion-safe'
import { activeBeatAt, type TimedBeat } from '../timeline-v2'
import {
  aktiverGeoIndexAusWoertern,
  aktiverSegmentIndexAusWoertern,
  bereinigeFirmenname,
  type WortZeit,
} from '../../../../lib/youtube/longform/longform-sync'
import { HIGHEND_FPS, type SegmentItem, type ValueFlowStep, type VideoPlan } from '../../../../lib/youtube/longform-v2/types'
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_PANEL,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from '../../long-look'

const PALETTE = ['#E9B44C', '#6FD39A', '#7FB3FF', '#C49BFF', '#F48C72']
const GEO_V2_CUE_RE = /\b(geograph\w*|by region|by geography|revenue by region|footprint|europe|emea|apac|asia|united states|latin america|other americas)\b/i

function StackedBarRow({
  title,
  items,
  progress,
  dimmed,
  highlightIdx,
}: {
  title: string
  items: SegmentItem[]
  progress: number
  dimmed: boolean
  highlightIdx: number | null
}) {
  if (!items.length) return null
  const total = items.reduce((s, x) => s + x.sharePct, 0) || 100

  return (
    <div style={{ opacity: dimmed ? 0.3 : 1, transition: 'opacity 0.25s', marginBottom: 42 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
        <span style={{ fontFamily: LONG_MONO, fontSize: 18, letterSpacing: 2, color: LONG_MUTED }}>{title.toUpperCase()}</span>
        <span style={{ fontFamily: LONG_MONO, fontSize: 16, color: LONG_MUTED }}>100% OF REVENUE</span>
      </div>

      {/* Horizontal Stacked Bar */}
      <div
        style={{
          display: 'flex',
          width: '100%',
          height: 68,
          borderRadius: 16,
          overflow: 'hidden',
          background: 'rgba(243,241,236,0.06)',
          border: '1px solid rgba(243,241,236,0.1)',
        }}
      >
        {items.map((item, idx) => {
          const pctW = (item.sharePct / total) * 100 * progress
          const color = PALETTE[idx % PALETTE.length]!
          const isMuted = highlightIdx != null && highlightIdx !== idx
          return (
            <div
              key={item.name}
              style={{
                width: `${pctW}%`,
                height: '100%',
                background: color,
                opacity: isMuted ? 0.3 : 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRight: idx < items.length - 1 ? '2px solid #0C0C0E' : 'none',
                overflow: 'hidden',
              }}
            >
              {item.sharePct >= 11 && progress > 0.7 && (
                <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: item.sharePct >= 15 ? 21 : 17, color: '#0C0C0E', whiteSpace: 'nowrap' }}>
                  {item.sharePct.toFixed(1)}%
                </span>
              )}
            </div>
          )
        })}
      </div>

      {/* Legende mit Marge & Wachstum */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, marginTop: 18 }}>
        {items.map((item, idx) => {
          const color = PALETTE[idx % PALETTE.length]!
          const isMuted = highlightIdx != null && highlightIdx !== idx
          return (
            <div
              key={item.name}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '12px 18px',
                borderRadius: 14,
                background: LONG_PANEL,
                border: `1px solid ${isMuted ? 'rgba(243,241,236,0.06)' : mitAlpha(color, 0.55)}`,
                opacity: isMuted ? 0.3 : 1,
              }}
            >
              <div style={{ width: 14, height: 14, borderRadius: 4, background: color }} />
              <div>
                <div style={{ fontFamily: LONG_SANS, fontWeight: 700, fontSize: 20, color: LONG_TEXT }}>
                  {item.name} <span style={{ color, fontFamily: LONG_MONO }}>{item.sharePct.toFixed(1)}%</span>
                </div>
                {(item.operatingMarginPct != null || item.growthPct != null) && (
                  <div style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED, marginTop: 2 }}>
                    {item.operatingMarginPct != null ? `Op. Margin ${item.operatingMarginPct.toFixed(1)}%` : ''}
                    {item.operatingMarginPct != null && item.growthPct != null ? ' · ' : ''}
                    {item.growthPct != null ? `Growth ${item.growthPct > 0 ? '+' : ''}${item.growthPct.toFixed(1)}%` : ''}
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function Ch02BusinessModel({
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
  const d = plan.data.chapter2
  const firma = bereinigeFirmenname(plan.companyName)
  const accent = plan.accentColor || '#E9B44C'
  const { beat } = activeBeatAt(beats, frame)
  const ch2Woerter: WortZeit[] = (plan.chapters.find((c) => c.id === 'ch02_business_model')?.wordTimings ?? []).map((w) => ({
    text: w.text,
    from: Math.round((w.startMs / 1000) * HIGHEND_FPS),
    bis: Math.max(Math.round((w.startMs / 1000) * HIGHEND_FPS) + 1, Math.round((w.endMs / 1000) * HIGHEND_FPS)),
  }))

  const hasSegments = d.segments.length > 0 || d.geographies.length > 0
  const showStacked = hasSegments && (beat?.visualType === 'stacked_segments_geo' || (!beat && frame > durationInFrames * 0.5))
  const drift = antiDeadAirCameraTransform(frame, beat?.localFrom ?? 0, beat?.localTo ?? durationInFrames)

  const flow: ValueFlowStep[] =
    d.valueFlow && d.valueFlow.length >= 3
      ? d.valueFlow.map((s) => (s.stage === 'engine' ? { ...s, title: bereinigeFirmenname(s.title) || firma } : s))
      : [
          { stage: 'customer', title: 'End Customers', subtitle: `Demand across ${plan.data.industry || 'core markets'}`, metric: null },
          { stage: 'engine', title: firma, subtitle: 'Core operating platform & value creation', metric: d.grossMarginPct != null ? `${d.grossMarginPct}% Gross Margin` : null },
          { stage: 'profit', title: 'Operating Result', subtitle: 'Scalable earnings & free cash flow', metric: d.operatingMarginPct != null ? `${d.operatingMarginPct}% Op. Margin` : null },
        ]

  if (!showStacked) {
    // --- TEIL A: ANIMIERTES WERTSCHÖPFUNGS-FLUSSDIAGRAMM ---
    const focus = beat?.focusTarget ?? 'customer'
    const activeStageIdx = focus.includes('profit')
      ? 2
      : focus.includes('engine')
        ? 1
        : focus.includes('customer')
          ? 0
          : antiDeadAirSubFocus(frame, beat?.localFrom ?? 0, 3)
    const arrowProgress1 = interpolate(frame, [10, 36], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    const arrowProgress2 = interpolate(frame, [28, 54], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    const dashFlow = -(frame * 1.6)

    return (
      <AbsoluteFill style={{ padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom + 36}px`, justifyContent: 'space-between', transform: drift }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: accent }}>VALUE CREATION ENGINE</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 28 }}>
            <div style={{ fontFamily: LONG_SERIF, fontSize: 64, color: LONG_TEXT, marginTop: 8 }}>
              How {firma} Turns Activity Into Profit
            </div>
            {d.geographies.length > 0 && (
              <div
                style={{
                  background: LONG_PANEL,
                  border: `1px solid ${mitAlpha(accent, 0.3)}`,
                  borderRadius: 16,
                  padding: '12px 18px',
                  minWidth: 260,
                  marginTop: 8,
                }}
              >
                <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.8, color: LONG_MUTED, marginBottom: 6 }}>
                  GEO FOOTPRINT
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', fontFamily: LONG_MONO, fontSize: 14, color: LONG_TEXT }}>
                  {d.geographies.slice(0, 3).map((g) => (
                    <span key={g.name}>
                      {g.name} <strong style={{ color: accent }}>{g.sharePct.toFixed(0)}%</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 3-Knoten-Flussdiagramm */}
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 36, marginTop: 20 }}>
          {flow.map((step, idx) => {
            const appear = spring({ frame: Math.max(0, frame - idx * 5), fps, config: { damping: 16, mass: 0.7 } })
            const isActive = idx === activeStageIdx
            const nodeColor = idx === 2 ? LONG_GRUEN : idx === 1 ? accent : '#7FB3FF'
            const dimmed = frame > 50 && !isActive && (beat?.dimOthers ?? true)
            return (
              <div
                key={step.stage}
                style={{
                  flex: 1,
                  background: LONG_PANEL,
                  border: `2px solid ${isActive ? nodeColor : 'rgba(243,241,236,0.10)'}`,
                  borderRadius: 24,
                  padding: '34px 32px',
                  minHeight: 340,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  transform: `translateY(${(1 - appear) * 28}px) scale(${isActive ? 1.02 : 0.98})`,
                  opacity: appear * (dimmed ? 0.3 : 1),
                  boxShadow: isActive ? `0 22px 60px ${mitAlpha(nodeColor, 0.16)}` : 'none',
                }}
              >
                <div>
                  <div style={{ fontFamily: LONG_MONO, fontSize: 15, letterSpacing: 2, color: nodeColor }}>
                    0{idx + 1} · {step.stage.toUpperCase()}
                  </div>
                  <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 34, color: LONG_TEXT, marginTop: 14, lineHeight: 1.12 }}>
                    {step.title}
                  </div>
                  <div style={{ fontFamily: LONG_SANS, fontSize: 22, color: LONG_MUTED, marginTop: 16, lineHeight: 1.4 }}>
                    {step.subtitle}
                  </div>
                </div>
                {step.metric && (
                  <div
                    style={{
                      marginTop: 24,
                      alignSelf: 'flex-start',
                      padding: '10px 18px',
                      borderRadius: 12,
                      background: mitAlpha(nodeColor, 0.14),
                      border: `1px solid ${mitAlpha(nodeColor, 0.45)}`,
                      fontFamily: LONG_MONO,
                      fontWeight: 700,
                      fontSize: 22,
                      color: nodeColor,
                    }}
                  >
                    {step.metric}
                  </div>
                )}
              </div>
            )
          })}

          {/* Animierte Verbindungspfeile */}
          <svg
            width={1720}
            height={120}
            style={{ position: 'absolute', left: 0, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
          >
            <line
              x1={540}
              y1={60}
              x2={540 + 52 * arrowProgress1}
              y2={60}
              stroke={accent}
              strokeWidth={4}
              strokeDasharray="8 6"
              strokeDashoffset={dashFlow}
            />
            <polygon points="586,52 600,60 586,68" fill={accent} opacity={arrowProgress1} />
            <line
              x1={1130}
              y1={60}
              x2={1130 + 52 * arrowProgress2}
              y2={60}
              stroke={LONG_GRUEN}
              strokeWidth={4}
              strokeDasharray="8 6"
              strokeDashoffset={dashFlow}
            />
            <polygon points="1176,52 1190,60 1176,68" fill={LONG_GRUEN} opacity={arrowProgress2} />
          </svg>
        </div>

        {/* Margin-Durchlauf-Leiste unten */}
        <div
          style={{
            display: 'flex',
            gap: 24,
            background: 'rgba(243,241,236,0.03)',
            border: '1px solid rgba(243,241,236,0.08)',
            borderRadius: 18,
            padding: '20px 32px',
            justifyContent: 'space-around',
          }}
        >
          {[
            { label: 'GROSS MARGIN', val: d.grossMarginPct, color: '#7FB3FF' },
            { label: 'OPERATING MARGIN', val: d.operatingMarginPct, color: accent },
            { label: 'NET PROFIT MARGIN', val: d.netMarginPct, color: LONG_GRUEN },
          ].map((m) => (
            <div key={m.label} style={{ textAlign: 'center' }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2, color: LONG_MUTED }}>{m.label}</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 38, color: m.color, marginTop: 4 }}>
                {m.val != null ? `${m.val.toFixed(1)}%` : '—'}
              </div>
            </div>
          ))}
        </div>
        <SourceBadge source={beat?.source ?? beat?.sourceLabel ?? 'FY 10-K Segment Filing'} accent={accent} />
      </AbsoluteFill>
    )
  }

  // --- TEIL B: HORIZONTALER STACKED-BAR-CHART FÜR SEGMENTE (GEO ALS KOMPAKTES RAND-BADGE) ---
  const segBeatStart = beats.find((b) => b.visualType === 'stacked_segments_geo')?.localFrom ?? 0
  const barProgress = spring({ frame: Math.max(0, frame - segBeatStart), fps, config: SMOOTH_SPRING_CONFIG })
  const focusStr = (beat?.focusTarget ?? '').toLowerCase()
  const geoBeat = beats.find(
    (b) => b.visualType === 'stacked_segments_geo' && ((b.focusTarget ?? '').toLowerCase().includes('geo') || GEO_V2_CUE_RE.test(b.anchorPhrase)),
  )
  const isGeoFocus =
    d.segments.length === 0 &&
    d.geographies.length > 0 &&
    (geoBeat != null ? frame >= geoBeat.localFrom : focusStr.includes('geo') || GEO_V2_CUE_RE.test(beat?.anchorPhrase ?? ''))
  const isGrowthFocus = focusStr.includes('growth')
  const isCoreFocus = focusStr.includes('core')

  if (isGeoFocus && d.geographies.length > 0) {
    const geoStart = geoBeat?.localFrom ?? segBeatStart
    const geoProg = spring({ frame: Math.max(0, frame - geoStart), fps, config: { damping: 18, mass: 0.9 } })
    const cols = d.geographies.length <= 2 ? 2 : d.geographies.length === 3 ? 3 : 2
    const activeGeoIdx = aktiverGeoIndexAusWoertern({
      woerter: ch2Woerter.filter((w) => w.from >= geoStart),
      frameAbs: frame,
      geos: d.geographies,
      fallbackGeoIdx: null,
      monotonVorwaerts: true,
    })
    return (
      <AbsoluteFill style={{ padding: '100px 100px 72px' }}>
        <div style={{ marginBottom: 34 }}>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: accent }}>GEOGRAPHIC REVENUE FOOTPRINT</div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 60, color: LONG_TEXT, marginTop: 8 }}>Where the Revenue Comes From</div>
        </div>
        <StackedBarRow title="Geographic Distribution" items={d.geographies} progress={geoProg} dimmed={false} highlightIdx={activeGeoIdx} />
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 24 }}>
          {d.geographies.map((g, idx) => {
            const col = PALETTE[idx % PALETTE.length]!
            const isAct = activeGeoIdx === idx
            return (
              <div
                key={g.name}
                style={{
                  background: LONG_PANEL,
                  border: `1.5px solid ${isAct ? col : 'rgba(243,241,236,0.1)'}`,
                  borderRadius: 20,
                  padding: '24px 28px',
                  opacity: activeGeoIdx != null && !isAct ? 0.35 : 1,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span style={{ fontFamily: LONG_SERIF, fontSize: 32, color: LONG_TEXT }}>{g.name}</span>
                  <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 42, color: col }}>{g.sharePct.toFixed(1)}%</span>
                </div>
                <div style={{ marginTop: 16, height: 12, borderRadius: 6, background: 'rgba(243,241,236,0.08)', overflow: 'hidden' }}>
                  <div style={{ width: `${Math.min(100, g.sharePct) * geoProg}%`, height: '100%', background: col, borderRadius: 6 }} />
                </div>
              </div>
            )
          })}
        </div>
      </AbsoluteFill>
    )
  }

  const wordSegIdx = aktiverSegmentIndexAusWoertern({
    woerter: ch2Woerter.filter((w) => w.from >= segBeatStart),
    frameAbs: frame,
    segmente: d.segments,
    fallbackSegIdx: isCoreFocus ? 0 : isGrowthFocus && d.segments.length > 1 ? 1 : null,
    monotonVorwaerts: true,
  })

  return (
    <AbsoluteFill style={{ padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom + 28}px`, justifyContent: 'center', transform: drift }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 28, marginBottom: 42 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: accent }}>
            REVENUE MIX & PRODUCT SEGMENTS
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 60, color: LONG_TEXT, marginTop: 8 }}>
            Core Engine vs. High-Margin Growth Drivers
          </div>
        </div>
        {d.geographies.length > 0 && (
          <div
            style={{
              background: LONG_PANEL,
              border: `1px solid ${mitAlpha(accent, 0.35)}`,
              borderRadius: 16,
              padding: '14px 20px',
              minWidth: 280,
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontSize: 12, letterSpacing: 1.8, color: LONG_MUTED, marginBottom: 8 }}>
              GEOGRAPHIC FOOTPRINT
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {d.geographies.slice(0, 3).map((g) => (
                <div key={g.name} style={{ display: 'flex', justifyContent: 'space-between', gap: 18, fontFamily: LONG_MONO, fontSize: 15 }}>
                  <span style={{ color: LONG_MUTED }}>{g.name}</span>
                  <span style={{ color: LONG_TEXT, fontWeight: 700 }}>{g.sharePct.toFixed(1)}%</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <StackedBarRow
        title="Business Segments"
        items={d.segments}
        progress={barProgress}
        dimmed={false}
        highlightIdx={wordSegIdx}
      />
      <SourceBadge source={beat?.sourceLabel || 'FY 10-K Segment Filing'} accent={accent} />
    </AbsoluteFill>
  )
}
