/**
 * Kapitel 3: Der 4-Säulen-Burggraben / Economic Moat (GEMINI.md).
 * - Links: Animiertes 4-Achsen-Radar-Chart (Spinnennetz)
 * - Rechts: 4 vertikale Score-Säulen, die sich nacheinander aufbauen
 * - Schwächste Säule mit ehrlicher Begründung + direktes Moat-Fazit (Wide / Narrow / None)
 */
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { BearVsBullSplit, QuoteCard, SourceBadge } from '../components/PatternInterrupts'
import { SAFE_ZONE, SMOOTH_SPRING_CONFIG, antiDeadAirCameraTransform, antiDeadAirSubFocus } from '../motion-safe'
import { activeBeatAt, type TimedBeat } from '../timeline-v2'
import { moatUrteilAusScore } from '../../../../lib/youtube/longform/longform-sync'
import type { MoatPillarId, VideoPlan } from '../../../../lib/youtube/longform-v2/types'
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_MONO,
  LONG_MUTED,
  LONG_PANEL,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  mitAlpha,
} from '../../long-look'

const PILLAR_ORDER: MoatPillarId[] = ['pricing_power', 'barriers_to_replication', 'switching_costs', 'market_control']

function pillarColor(score: number, accent: string): string {
  if (score >= 8) return LONG_GRUEN
  if (score <= 5) return LONG_ROT
  return accent
}

export function Ch03EconomicMoat({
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
  const d = plan.data.chapter3
  const accent = plan.accentColor || '#E9B44C'
  const { beat, index: beatIdx } = activeBeatAt(beats, frame)

  const focus = beat?.focusTarget ?? 'overview'
  const isPatternInterrupt = beat?.visualType === 'quote_card' || beat?.visualType === 'bear_vs_bull_split'
  const isVerdict = focus === 'verdict' || (!beats.length && !isPatternInterrupt && frame >= durationInFrames - 90)
  const isWeakestCallout = focus === 'weakest_callout'
  const drift = antiDeadAirCameraTransform(frame, beat?.localFrom ?? 0, beat?.localTo ?? durationInFrames)

  // Musterunterbrechung #1: Verifizierte QuoteCard (NUR mit belegtem Zitat & Quelle) oder BearVsBullSplit
  if (beat?.visualType === 'quote_card' && plan.verifiedQuote?.quote?.trim() && plan.verifiedQuote?.source?.trim()) {
    return (
      <QuoteCard
        quote={plan.verifiedQuote.quote}
        speaker={plan.verifiedQuote.speaker}
        source={plan.verifiedQuote.source}
        accent={accent}
        frame={Math.max(0, frame - beat.localFrom)}
        durationInFrames={Math.max(90, beat.localTo - beat.localFrom)}
        fps={fps}
      />
    )
  }

  if (isPatternInterrupt) {
    const strongest = [...d.pillars].sort((a, b) => b.score - a.score)[0]
    const weakest = d.pillars.find((p) => p.id === d.weakestPillarId) ?? [...d.pillars].sort((a, b) => a.score - b.score)[0]
    const drMoat = plan.deepResearch?.realWorldMoat
    return (
      <BearVsBullSplit
        eyebrow="PATTERN INTERRUPT · MOAT STRESS TEST"
        title="Strongest Defense vs. Biggest Attack Point"
        bullLabel={`STRONGEST PILLAR · ${strongest?.score ?? d.averageScore}/10`}
        bullTitle={strongest?.label || 'Core Franchise Defense'}
        bullDetail={drMoat?.mechanism || strongest?.reason || 'Durable competitive positioning supporting high capital returns.'}
        bearLabel={`MOST VULNERABLE · ${weakest?.score ?? '—'}/10`}
        bearTitle={weakest?.label || 'Key Vulnerability'}
        bearDetail={drMoat?.vulnerability || weakest?.weaknessNote || weakest?.reason || 'Structural risk requiring ongoing monitoring.'}
        source={beat?.source ?? beat?.sourceLabel ?? drMoat?.source ?? 'SEC 10-K & Fundamental Analysis'}
        accent={accent}
        frame={Math.max(0, frame - (beat?.localFrom ?? 0))}
        fps={fps}
      />
    )
  }
  const highestOrderIdx = beats.reduce((best, b) => {
    if (b.localFrom > frame) return best
    const id = PILLAR_ORDER.findIndex((pid) => (b.focusTarget ?? '').includes(pid))
    return id > best ? id : best
  }, -1)
  const rawPillarId: MoatPillarId | null = isWeakestCallout
    ? d.weakestPillarId
    : PILLAR_ORDER.find((id) => focus.includes(id)) ?? null
  const rawOrderIdx = rawPillarId ? PILLAR_ORDER.indexOf(rawPillarId) : -1
  // Strikte Vorwärtsprogression während des 4-Säulen-Walkthroughs (kein Zurückspringen)
  const activeOrderIdx =
    isVerdict
      ? 3
      : isWeakestCallout
        ? Math.max(highestOrderIdx, rawOrderIdx)
        : rawOrderIdx >= 0
          ? Math.max(highestOrderIdx, rawOrderIdx)
          : Math.max(highestOrderIdx, Math.min(3, beatIdx))
  const activePillarId: MoatPillarId | null = isWeakestCallout
    ? d.weakestPillarId
    : rawOrderIdx >= 0
      ? PILLAR_ORDER[Math.max(highestOrderIdx, rawOrderIdx)]!
      : PILLAR_ORDER[antiDeadAirSubFocus(frame, beat?.localFrom ?? 0, 4)]!

  const cx = 395
  const cy = 540
  const maxR = 210
  const angles = [-Math.PI / 2, 0, Math.PI / 2, Math.PI] // Top, Right, Bottom, Left

  const radarPoints = d.pillars.map((p, i) => {
    const unlocked = i <= activeOrderIdx || isVerdict
    const grow = unlocked
      ? spring({ frame: Math.max(0, frame - i * 18), fps, config: { damping: 15, mass: 0.7 } })
      : 0.08
    const r = (p.score / 10) * maxR * grow
    const a = angles[i % 4]!
    return {
      x: cx + Math.cos(a) * r,
      y: cy + Math.sin(a) * r,
      labelX: cx + Math.cos(a) * (maxR + 48),
      labelY: cy + Math.sin(a) * (maxR + 42),
      pillar: p,
      unlocked,
    }
  })

  const polyStr = radarPoints.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ')
  const verdictLabel = moatUrteilAusScore(d.averageScore)
  const verdictColor = d.averageScore >= 7 ? LONG_GRUEN : d.averageScore >= 5 ? accent : LONG_ROT
  const verdictSpring = spring({
    frame: Math.max(0, frame - (beats.find((b) => b.focusTarget === 'verdict')?.localFrom ?? durationInFrames - 90)),
    fps,
    config: SMOOTH_SPRING_CONFIG,
  })

  const focusedPillar = d.pillars.find((p) => p.id === activePillarId) ?? d.pillars[d.pillars.length - 1]

  return (
    <AbsoluteFill style={{ padding: `${SAFE_ZONE.marginTop}px ${SAFE_ZONE.marginX}px ${SAFE_ZONE.captionReserveBottom + 28}px`, transform: drift }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.5, color: accent }}>4-PILLAR ECONOMIC MOAT</div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 60, color: LONG_TEXT, marginTop: 6 }}>
            Competitive Advantage Breakdown
          </div>
        </div>

        {/* Moat-Fazit Badge */}
        <div
          style={{
            padding: '16px 28px',
            borderRadius: 16,
            background: mitAlpha(verdictColor, isVerdict ? 0.2 : 0.08),
            border: `2px solid ${mitAlpha(verdictColor, isVerdict ? 0.9 : 0.3)}`,
            transform: `scale(${isVerdict ? 0.92 + verdictSpring * 0.12 : 0.95})`,
          }}
        >
          <div style={{ fontFamily: LONG_MONO, fontSize: 13, letterSpacing: 2, color: LONG_MUTED }}>MOAT VERDICT</div>
          <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 34, color: verdictColor, marginTop: 2 }}>
            {verdictLabel} · {d.averageScore.toFixed(1)}/10
          </div>
        </div>
      </div>

      {/* Links: 4-Achsen-Radar-Chart (Spinnennetz) */}
      <svg width={980} height={860} style={{ position: 'absolute', left: 30, top: 140 }}>
        {[2, 4, 6, 8, 10].map((lvl) => {
          const r = (lvl / 10) * maxR
          const pts = angles.map((a) => `${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`).join(' ')
          return <polygon key={lvl} points={pts} fill="none" stroke="rgba(243,241,236,0.12)" strokeWidth={1.2} />
        })}

        {angles.map((a, idx) => (
          <line
            key={idx}
            x1={cx}
            y1={cy}
            x2={cx + Math.cos(a) * maxR}
            y2={cy + Math.sin(a) * maxR}
            stroke="rgba(243,241,236,0.18)"
            strokeWidth={1.2}
          />
        ))}

        {/* Spinnennetz-Polygon */}
        <polygon points={polyStr} fill={mitAlpha(accent, 0.22)} stroke={accent} strokeWidth={3.5} strokeLinejoin="round" />

        {radarPoints.map((pt, idx) => {
          const isFocused = activePillarId === pt.pillar.id
          const col = pillarColor(pt.pillar.score, accent)
          const align = idx === 1 ? 'start' : idx === 3 ? 'end' : 'middle'
          return (
            <g key={pt.pillar.id} opacity={activePillarId && !isFocused && !isVerdict ? 0.3 : 1}>
              <circle cx={pt.x} cy={pt.y} r={isFocused ? 11 : 7} fill={col} stroke="#0C0C0E" strokeWidth={3} />
              <text
                x={pt.labelX}
                y={pt.labelY}
                textAnchor={align}
                fill={isFocused ? LONG_TEXT : LONG_MUTED}
                fontFamily={LONG_MONO}
                fontWeight={700}
                fontSize={16}
              >
                {pt.pillar.label.toUpperCase()}
              </text>
              <text
                x={pt.labelX}
                y={pt.labelY + 22}
                textAnchor={align}
                fill={col}
                fontFamily={LONG_DISPLAY}
                fontWeight={800}
                fontSize={22}
              >
                {pt.pillar.score}/10
              </text>
            </g>
          )
        })}
      </svg>

      {/* Rechts: 4 vertikale Score-Säulen + Begründung */}
      <div
        style={{
          position: 'absolute',
          right: 96,
          top: 260,
          width: 820,
          display: 'flex',
          flexDirection: 'column',
          gap: 28,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: 24,
            height: 410,
            padding: '28px 34px',
            borderRadius: 24,
            background: LONG_PANEL,
            border: '1px solid rgba(243,241,236,0.10)',
          }}
        >
          {d.pillars.map((p, idx) => {
            const unlocked = idx <= activeOrderIdx || isVerdict
            const anim = unlocked
              ? spring({ frame: Math.max(0, frame - idx * 14), fps, config: { damping: 16, mass: 0.7 } })
              : 0
            const barH = interpolate(anim, [0, 1], [0, (p.score / 10) * 280])
            const col = pillarColor(p.score, accent)
            const isFocused = activePillarId === p.id
            const dimmed = Boolean(activePillarId) && !isFocused && !isVerdict
            const isWeakest = p.id === d.weakestPillarId

            return (
              <div
                key={p.id}
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  opacity: dimmed ? 0.3 : 1,
                  transition: 'opacity 0.25s',
                }}
              >
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 34, color: col, marginBottom: 10 }}>
                  {unlocked ? `${p.score}` : '—'}
                  <span style={{ fontSize: 18, color: LONG_MUTED }}>/10</span>
                </div>
                <div
                  style={{
                    width: '100%',
                    maxWidth: 112,
                    height: 280,
                    borderRadius: 14,
                    background: 'rgba(243,241,236,0.05)',
                    display: 'flex',
                    alignItems: 'flex-end',
                    overflow: 'hidden',
                    border: isFocused ? `2px solid ${col}` : '1px solid rgba(243,241,236,0.08)',
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      height: barH,
                      background: `linear-gradient(180deg, ${col}, ${mitAlpha(col, 0.55)})`,
                      borderRadius: '10px 10px 0 0',
                    }}
                  />
                </div>
                <div
                  style={{
                    marginTop: 14,
                    textAlign: 'center',
                    fontFamily: LONG_MONO,
                    fontSize: 13,
                    fontWeight: 700,
                    color: isWeakest ? accent : LONG_TEXT,
                    minHeight: 34,
                  }}
                >
                  {p.label.toUpperCase()}
                </div>
              </div>
            )
          })}
        </div>

        {/* Aktive Säulen-Begründung / Glaubwürdigkeits-Hinweis */}
        {focusedPillar && (
          <div
            style={{
              background: LONG_PANEL,
              border: `1.5px solid ${focusedPillar.id === d.weakestPillarId ? mitAlpha(accent, 0.65) : 'rgba(243,241,236,0.12)'}`,
              borderRadius: 20,
              padding: '24px 30px',
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontSize: 14, letterSpacing: 2, color: focusedPillar.id === d.weakestPillarId ? accent : LONG_GRUEN }}>
              {focusedPillar.id === d.weakestPillarId ? 'REALITY CHECK · WEAKEST PILLAR' : focusedPillar.label.toUpperCase()}
            </div>
            <div style={{ fontFamily: LONG_SANS, fontSize: 24, color: LONG_TEXT, marginTop: 10, lineHeight: 1.38 }}>
              {focusedPillar.weaknessNote || focusedPillar.reason || `${focusedPillar.label}: ${focusedPillar.score}/10`}
            </div>
          </div>
        )}
      </div>
      <SourceBadge source={beat?.source ?? beat?.sourceLabel ?? plan.deepResearch?.realWorldMoat?.source ?? 'SEC 10-K & Fundamental Analysis'} accent={accent} />
    </AbsoluteFill>
  )
}
