/**
 * Kapitel 1: The 10-Year Reality Check (00:00 – 01:45)
 * - Knackiger 20-Sekunden-Aufbau der 3 Kurven (Ticker A, Ticker B, S&P 500) + Live-Dollar-Counter
 * - Ab Sekunde ~20 synchronisierte Voiceover-Highlights: Endwert-Glow, Max-Drawdown-Marker & Return Attribution
 * - Saubere Achsen (Jahresleiste 2016–2026 & glatte Y-Dollar-Stufen), mobile-optimierte Typografie & überlappungsfreies Layout
 */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { computeCh01SyncPlan } from '../../../lib/youtube/duel/duel-scene-sync'
import type { DuelVideoPlan } from '../../../lib/youtube/duel/duel-types'
import {
  DUEL_BORDER,
  DUEL_CARD,
  DUEL_SPY,
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_ROT,
  LONG_SANS,
  LONG_SERIF,
  LONG_TEXT,
  computeCleanDollarScale,
  createTimeXScale,
  duelColorsOf,
  extractCleanYearTicks,
  fmtPct,
  fmtUsd,
  fmtUsdAxis,
  mitAlpha,
} from '../duel-look'
import { activeDuelBeatAt, type TimedDuelBeat } from '../duel-timeline'

const X0 = 152
const X1 = 1796
const Y0 = 224
const Y1_BASE = 984

export function Ch01DuelRealityCheck({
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
  const cmp = plan.comparison
  const a = cmp.companyA
  const b = cmp.companyB
  const { beat } = activeDuelBeatAt(beats, frame)
  const focus = beat?.focusTarget ?? ''

  const pts = cmp.backtestPoints
  const n = pts.length

  const baseGeo = useMemo(() => {
    if (n < 2) return null
    const vals = pts
      .flatMap((p) => [p.stockAUsd, p.stockBUsd, p.spyUsd])
      .filter((v): v is number => v != null && v > 0)
    const rawMin = Math.min(...vals, 10_000)
    const rawMax = Math.max(...vals, 12_000)
    const scale = computeCleanDollarScale(rawMin, rawMax)
    const dates = pts.map((p) => p.date)
    const x = createTimeXScale(dates, X0, X1)
    const yearTicks = extractCleanYearTicks(dates, x, 95)
    return { scale, x, gridTicks: scale.ticks, yearTicks }
  }, [pts, n])

  // Knackiger 11-Sekunden-Aufbau (~11s bei 30fps) für stummes Browse-Autoplay
  const raceEndFrame = Math.min(
    Math.round(11 * fps),
    Math.max(Math.round(7 * fps), Math.round(durationInFrames * 0.28)),
  )
  const progress = interpolate(frame, [0, raceEndFrame], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })

  const curIdxFloat = progress * Math.max(0, n - 1)
  const curIdx = Math.min(n - 1, Math.floor(curIdxFloat))
  const nextIdx = Math.min(n - 1, curIdx + 1)
  const frac = curIdxFloat - curIdx

  const curA =
    n > 0 ? pts[curIdx]!.stockAUsd + (pts[nextIdx]!.stockAUsd - pts[curIdx]!.stockAUsd) * frac : 10_000
  const curB =
    n > 0 ? pts[curIdx]!.stockBUsd + (pts[nextIdx]!.stockBUsd - pts[curIdx]!.stockBUsd) * frac : 10_000
  const curSpy =
    n > 0 && pts[curIdx]!.spyUsd != null
      ? pts[curIdx]!.spyUsd! + ((pts[nextIdx]!.spyUsd ?? pts[curIdx]!.spyUsd!) - pts[curIdx]!.spyUsd!) * frac
      : null

  const raceFinished = frame >= raceEndFrame

  // Synchronisierte Beat- & Satzstart-Anker für Phase 2 (ab ~20s)
  const ch01Sync = useMemo(
    () => computeCh01SyncPlan({ plan, beats, durationInFrames, raceEndFrame }),
    [plan, beats, durationInFrames, raceEndFrame],
  )
  const { attrStart, ddStart, openLoopStart } = ch01Sync
  const ddBeat = beats.find(
    (x) =>
      (x.focusTarget ?? '').includes('drawdown') ||
      /drawdown|peak|trough|drop|slide|fall/i.test(x.anchorPhrase),
  )

  // Return Attribution & Open Loop bleiben sichtbar sobald einmal eingeblendet
  const showAttribution = frame >= attrStart || focus.includes('attribution')
  const showDrawdown = frame >= ddStart || focus.includes('drawdown')
  const inDrawdownBeat =
    focus.includes('drawdown') ||
    (frame >= ddStart &&
      (ddBeat ? frame < Math.max(ddBeat.localTo, ddStart + 120) : frame < Math.min(openLoopStart, ddStart + 150)))
  const showOpenLoop = frame >= openLoopStart || focus.includes('open_loop')

  const dimA = focus.includes('ticker_b') || focus.includes('spy')
  const dimB = focus.includes('ticker_a') || focus.includes('spy')
  const dimSpy = focus.includes('ticker_a') || focus.includes('ticker_b')

  const glowA = raceFinished && (focus.includes('ticker_a') || (!dimA && !inDrawdownBeat))
  const glowB = raceFinished && (focus.includes('ticker_b') || (!dimB && !inDrawdownBeat))
  const glowSpy = raceFinished && focus.includes('spy')

  const attrSpring = spring({
    frame: Math.max(0, frame - attrStart),
    fps,
    config: { damping: 16, mass: 0.8 },
  })
  const ddSpring = spring({
    frame: Math.max(0, frame - ddStart),
    fps,
    config: { damping: 16, mass: 0.85 },
  })
  const openLoopSpring = spring({
    frame: Math.max(0, frame - openLoopStart),
    fps,
    config: { damping: 16, mass: 0.8 },
  })
  const pulse = 0.5 + 0.5 * Math.sin(frame * 0.18)

  const questionText =
    plan.openLoopQuestion ||
    'Which compounder offers the stronger risk-adjusted return from today’s valuation?'

  // Dynamische Chart-Unterkante: füllt im Renn-Modus den Bildschirm weit nach unten aus und gleitet sauber für die Karten hoch
  const attrFactor = showAttribution ? attrSpring : 0
  const openFactor = showOpenLoop ? openLoopSpring : 0
  const longQuestion = questionText.length > 82
  const y1 = Y1_BASE - 72 * attrFactor - (longQuestion ? 102 : 82) * openFactor

  const geo = useMemo(() => {
    if (!baseGeo) return null
    const y = (v: number) =>
      y1 - ((y1 - Y0) * (v - baseGeo.scale.yMin)) / Math.max(1, baseGeo.scale.yMax - baseGeo.scale.yMin)
    return { ...baseGeo, y }
  }, [baseGeo, y1])

  const buildPath = (pick: (idx: number) => number | null, curVal: number | null) => {
    if (!geo || n < 2 || curVal == null) return ''
    const v0 = pick(0)
    if (v0 == null) return ''
    let s = `M ${geo.x(0).toFixed(1)} ${geo.y(v0).toFixed(1)}`
    for (let i = 1; i <= curIdx; i++) {
      const v = pick(i)
      if (v != null) s += ` L ${geo.x(i).toFixed(1)} ${geo.y(v).toFixed(1)}`
    }
    if (curIdx < n - 1) {
      s += ` L ${geo.x(curIdxFloat).toFixed(1)} ${geo.y(curVal).toFixed(1)}`
    }
    return s
  }

  const pathA = useMemo(() => buildPath((i) => pts[i]!.stockAUsd, curA), [geo, pts, n, curIdx, curIdxFloat, curA])
  const pathB = useMemo(() => buildPath((i) => pts[i]!.stockBUsd, curB), [geo, pts, n, curIdx, curIdxFloat, curB])
  const pathSpy = useMemo(() => buildPath((i) => pts[i]!.spyUsd, curSpy), [geo, pts, n, curIdx, curIdxFloat, curSpy])

  // Koordinaten für die beiden Max-Drawdown-Marker (mit Kollisionsvermeidung)
  const ddA = a.backtest.maxDrawdown
  const ddB = b.backtest.maxDrawdown
  const ddMarkerA =
    geo && ddA && ddA.troughIndex >= 0 && ddA.troughIndex < n
      ? {
          ticker: a.ticker,
          color: colorA,
          pct: ddA.pct,
          x: geo.x(ddA.troughIndex),
          y: geo.y(pts[ddA.troughIndex]!.stockAUsd),
        }
      : null
  const ddMarkerB =
    geo && ddB && ddB.troughIndex >= 0 && ddB.troughIndex < n
      ? {
          ticker: b.ticker,
          color: colorB,
          pct: ddB.pct,
          x: geo.x(ddB.troughIndex),
          y: geo.y(pts[ddB.troughIndex]!.stockBUsd),
        }
      : null
  const ddOverlap =
    ddMarkerA &&
    ddMarkerB &&
    Math.abs(ddMarkerA.x - ddMarkerB.x) < 190 &&
    Math.abs(ddMarkerA.y - ddMarkerB.y) < 52

  const axisStartYear = pts[0]?.date?.slice(0, 4) || cmp.startDate.slice(0, 4)
  const axisEndYear = pts[n - 1]?.date?.slice(0, 4) || cmp.endDate.slice(0, 4)

  const muteClashFade = interpolate(frame, [230, 260], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const showMuteClashBanner = frame <= 265 && !showOpenLoop && !showAttribution
  const fwdPeA = a.valuation.forwardPe.current
  const fwdPeB = b.valuation.forwardPe.current

  return (
    <AbsoluteFill style={{ padding: '62px 96px 36px' }}>
      {showMuteClashBanner && (
        <div
          style={{
            position: 'absolute',
            left: 96,
            right: 96,
            top: 178,
            zIndex: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 20,
            padding: '13px 22px',
            borderRadius: 16,
            background: 'linear-gradient(135deg, rgba(16,18,24,0.96) 0%, rgba(10,11,15,0.98) 100%)',
            border: `1.5px solid ${mitAlpha(colorA, 0.5)}`,
            boxShadow: '0 16px 40px rgba(0,0,0,0.58)',
            opacity: muteClashFade,
            pointerEvents: 'none',
          }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 12, letterSpacing: 2, color: colorA }}>
              HEAD-TO-HEAD DEBATE · {a.ticker} VS {b.ticker}
            </div>
            <div style={{ fontFamily: LONG_SERIF, fontSize: questionText.length > 84 ? 22 : 25, lineHeight: 1.18, color: LONG_TEXT, marginTop: 3 }}>
              {questionText}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
            <div style={{ background: mitAlpha(colorA, 0.14), border: `1px solid ${mitAlpha(colorA, 0.45)}`, borderRadius: 10, padding: '6px 12px', textAlign: 'right' }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 11, color: colorA, fontWeight: 800 }}>{a.ticker} 10Y</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontSize: 20, color: LONG_TEXT, fontWeight: 900 }}>
                {fmtPct(a.backtest.cagrPct)}{fwdPeA != null ? ` · ${fwdPeA.toFixed(1)}x` : ''}
              </div>
            </div>
            <div style={{ background: mitAlpha(colorB, 0.14), border: `1px solid ${mitAlpha(colorB, 0.45)}`, borderRadius: 10, padding: '6px 12px', textAlign: 'right' }}>
              <div style={{ fontFamily: LONG_MONO, fontSize: 11, color: colorB, fontWeight: 800 }}>{b.ticker} 10Y</div>
              <div style={{ fontFamily: LONG_DISPLAY, fontSize: 20, color: LONG_TEXT, fontWeight: 900 }}>
                {fmtPct(b.backtest.cagrPct)}{fwdPeB != null ? ` · ${fwdPeB.toFixed(1)}x` : ''}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Header + Live-KPI-Karten */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 20 }}>
        <div>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2.3, color: LONG_MUTED }}>
            10-YEAR REALITY CHECK · $10,000 INVESTED ({axisStartYear}–{axisEndYear})
          </div>
          <div style={{ fontFamily: LONG_SERIF, fontSize: 54, color: LONG_TEXT, marginTop: 4 }}>
            <span style={{ color: colorA }}>{a.ticker}</span> vs. <span style={{ color: colorB }}>{b.ticker}</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 16 }}>
          {[
            { co: a, val: curA, color: colorA, dimmed: dimA, glowing: glowA },
            { co: b, val: curB, color: colorB, dimmed: dimB, glowing: glowB },
          ].map(({ co, val, color, dimmed, glowing }) => (
            <div
              key={co.ticker}
              style={{
                background: DUEL_CARD,
                border: `1.5px solid ${
                  inDrawdownBeat
                    ? mitAlpha(LONG_ROT, 0.78)
                    : dimmed
                      ? DUEL_BORDER
                      : mitAlpha(color, glowing ? 0.95 : 0.7)
                }`,
                boxShadow: glowing ? `0 0 26px ${mitAlpha(color, 0.28)}` : 'none',
                borderRadius: 18,
                padding: '15px 22px',
                minWidth: 290,
                opacity: dimmed ? 0.35 : 1,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 18, color }}>{co.ticker}</span>
                <span style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 16, color: LONG_GRUEN }}>
                  {fmtPct(co.backtest.cagrPct)} CAGR
                </span>
              </div>
              <div
                style={{
                  fontFamily: LONG_DISPLAY,
                  fontWeight: 900,
                  fontSize: 44,
                  color: LONG_TEXT,
                  marginTop: 4,
                  lineHeight: 1.05,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {fmtUsd(val)}
              </div>
              <div
                style={{
                  fontFamily: LONG_MONO,
                  fontSize: 15,
                  fontWeight: inDrawdownBeat ? 800 : 600,
                  color: inDrawdownBeat ? LONG_ROT : LONG_MUTED,
                  marginTop: 5,
                }}
              >
                Max DD: <span style={{ color: LONG_ROT, fontWeight: 800 }}>{fmtPct(co.backtest.maxDrawdown?.pct)}</span>
              </div>
            </div>
          ))}

          {/* SPY Benchmark Pill */}
          {cmp.spyEndUsd != null && (
            <div
              style={{
                background: DUEL_CARD,
                border: `1.5px solid ${glowSpy ? 'rgba(243,241,236,0.55)' : DUEL_BORDER}`,
                borderRadius: 18,
                padding: '15px 20px',
                minWidth: 215,
                opacity: dimSpy ? 0.42 : 1,
              }}
            >
              <div style={{ fontFamily: LONG_MONO, fontWeight: 700, fontSize: 16, color: DUEL_SPY }}>S&amp;P 500</div>
              <div
                style={{
                  fontFamily: LONG_DISPLAY,
                  fontWeight: 800,
                  fontSize: 38,
                  color: LONG_TEXT,
                  marginTop: 6,
                  lineHeight: 1.05,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {fmtUsd(curSpy)}
              </div>
              <div style={{ fontFamily: LONG_MONO, fontWeight: 600, fontSize: 15, color: LONG_MUTED, marginTop: 6 }}>
                {fmtPct(cmp.spyCagrPct)} CAGR
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Überlagerter 10Y-Backtest-Linienchart mit sauberen Achsen & Drawdown-Markern */}
      <svg width={1920} height={1080} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>
        {/* Horizontale Y-Achsen-Gitterlinien (glatte Dollarstufen wie $10k, $30k, $50k, $70k) */}
        {geo?.gridTicks.map((val, i) => {
          const yy = geo.y(val)
          return (
            <g key={i}>
              <line x1={X0} y1={yy} x2={X1} y2={yy} stroke={LONG_LINIE} strokeWidth={1.3} />
              <text
                x={X0 - 16}
                y={yy + 6}
                textAnchor="end"
                fill={LONG_MUTED}
                fontFamily={LONG_MONO}
                fontWeight={600}
                fontSize={19}
              >
                {fmtUsdAxis(val)}
              </text>
            </g>
          )
        })}

        {/* Klare Jahres-Leiste unten (exakt äquidistante Jahresabstände) */}
        {geo && (
          <>
            <line x1={X0} y1={y1} x2={X1} y2={y1} stroke="rgba(243,241,236,0.18)" strokeWidth={1.4} />
            {geo.yearTicks.map((yt) => (
              <g key={yt.year}>
                <line x1={yt.x} y1={y1} x2={yt.x} y2={y1 + 7} stroke="rgba(243,241,236,0.22)" strokeWidth={1.3} />
                <text
                  x={yt.x}
                  y={y1 + 29}
                  textAnchor="middle"
                  fill={LONG_MUTED}
                  fontFamily={LONG_MONO}
                  fontWeight={600}
                  fontSize={19}
                >
                  {yt.year}
                </text>
              </g>
            ))}
          </>
        )}

        {/* $10,000 Basislinie */}
        {geo && (
          <line
            x1={X0}
            y1={geo.y(10_000)}
            x2={X1}
            y2={geo.y(10_000)}
            stroke="rgba(243,241,236,0.2)"
            strokeWidth={1.4}
            strokeDasharray="6 6"
          />
        )}

        {/* SPY Benchmark */}
        {pathSpy && (
          <path
            d={pathSpy}
            fill="none"
            stroke={DUEL_SPY}
            strokeWidth={glowSpy ? 4.2 : 3}
            strokeDasharray="8 7"
            opacity={dimSpy ? 0.35 : 0.9}
          />
        )}

        {/* Ticker A & Ticker B Linien */}
        {pathA && (
          <path
            d={pathA}
            fill="none"
            stroke={colorA}
            strokeWidth={dimA ? 2.8 : 5.2}
            opacity={dimA ? 0.35 : 1}
          />
        )}
        {pathB && (
          <path
            d={pathB}
            fill="none"
            stroke={colorB}
            strokeWidth={dimB ? 2.8 : 5.2}
            opacity={dimB ? 0.35 : 1}
          />
        )}

        {/* Synchronisierte Max-Drawdown-Marker (erscheinen beim Drawdown-Beat) */}
        {showDrawdown &&
          [
            ddMarkerA ? { ...ddMarkerA, offsetY: ddOverlap ? -42 : 0 } : null,
            ddMarkerB ? { ...ddMarkerB, offsetY: ddOverlap ? 26 : 0 } : null,
          ]
            .filter((m): m is NonNullable<typeof m> => Boolean(m))
            .map((m) => {
              const boxW = 152
              const boxH = 34
              const bx = Math.min(X1 - boxW - 8, Math.max(X0 + 8, m.x - boxW / 2))
              const by = Math.max(Y0 + 6, Math.min(y1 - boxH - 8, m.y + 18 + m.offsetY))
              const op = (inDrawdownBeat ? 1 : 0.48) * ddSpring
              return (
                <g key={`dd-${m.ticker}`} opacity={op}>
                  <line
                    x1={m.x}
                    y1={Y0}
                    x2={m.x}
                    y2={y1}
                    stroke={mitAlpha(LONG_ROT, 0.55)}
                    strokeWidth={1.6}
                    strokeDasharray="5 5"
                  />
                  <circle cx={m.x} cy={m.y} r={inDrawdownBeat ? 11 + pulse * 4 : 8} fill={mitAlpha(LONG_ROT, 0.25)} />
                  <circle cx={m.x} cy={m.y} r={7} fill={LONG_ROT} stroke="#0A0A0C" strokeWidth={2.5} />
                  <g transform={`translate(${bx}, ${by})`}>
                    <rect
                      width={boxW}
                      height={boxH}
                      rx={8}
                      fill="rgba(26, 12, 12, 0.94)"
                      stroke={LONG_ROT}
                      strokeWidth={1.4}
                    />
                    <text
                      x={boxW / 2}
                      y={22}
                      textAnchor="middle"
                      fill={LONG_TEXT}
                      fontFamily={LONG_MONO}
                      fontWeight={800}
                      fontSize={15}
                    >
                      {m.ticker} {fmtPct(m.pct)}
                    </text>
                  </g>
                </g>
              )
            })}

        {/* Endpunkte inkl. Aufleuchten nach Abschluss des 20s-Aufbaus */}
        {geo && n > 1 && (
          <>
            {raceFinished && !dimA && (
              <circle
                cx={geo.x(curIdxFloat)}
                cy={geo.y(curA)}
                r={13 + pulse * 8}
                fill={mitAlpha(colorA, glowA ? 0.3 : 0.16)}
              />
            )}
            {raceFinished && !dimB && (
              <circle
                cx={geo.x(curIdxFloat)}
                cy={geo.y(curB)}
                r={13 + pulse * 8}
                fill={mitAlpha(colorB, glowB ? 0.3 : 0.16)}
              />
            )}
            <circle cx={geo.x(curIdxFloat)} cy={geo.y(curA)} r={8} fill={colorA} opacity={dimA ? 0.35 : 1} />
            <circle cx={geo.x(curIdxFloat)} cy={geo.y(curB)} r={8} fill={colorB} opacity={dimB ? 0.35 : 1} />
          </>
        )}
      </svg>

      {/* Unterer Kartenblock bündig zum unteren Bildschirmrand (bottom: 36px, keine schwarze Leerfläche) */}
      {(showAttribution || showOpenLoop) && (
        <div
          style={{
            position: 'absolute',
            left: 96,
            right: 96,
            bottom: 36,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          {showAttribution && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 18,
                opacity: attrSpring,
                transform: `translateY(${(1 - attrSpring) * 14}px)`,
              }}
            >
              {[
                { co: a, color: colorA },
                { co: b, color: colorB },
              ].map(({ co, color }) => (
                <div
                  key={co.ticker}
                  style={{
                    background: 'rgba(18,18,22,0.95)',
                    border: `1.5px solid ${mitAlpha(color, 0.5)}`,
                    borderRadius: 15,
                    padding: '12px 20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 15, color, letterSpacing: 0.8 }}>
                      {co.ticker} RETURN ATTRIBUTION ({fmtPct(co.backtest.cagrPct)} TOTAL CAGR)
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontFamily: LONG_SANS, fontSize: 18, color: LONG_TEXT }}>
                    <span>
                      Earnings Growth:{' '}
                      <strong style={{ color: LONG_GRUEN }}>
                        {co.backtest.earningsCagr10yPct != null ? fmtPct(co.backtest.earningsCagr10yPct) : 'N/A'}
                      </strong>
                    </span>
                    <span>
                      Multiple Expansion:{' '}
                      <strong style={{ color: (co.backtest.multipleExpansionPp ?? 0) >= 0 ? color : LONG_ROT }}>
                        {co.backtest.multipleExpansionPp != null
                          ? `${co.backtest.multipleExpansionPp > 0 ? '+' : ''}${co.backtest.multipleExpansionPp.toFixed(1)} pp`
                          : 'N/A'}
                      </strong>
                    </span>
                    {co.backtest.dividendContributionPp != null && co.backtest.dividendContributionPp > 0 && (
                      <span>
                        Dividends: <strong>+{co.backtest.dividendContributionPp.toFixed(1)} pp</strong>
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {showOpenLoop && (
            <div
              style={{
                background: DUEL_CARD,
                border: `1.5px solid ${mitAlpha(colorA, 0.55)}`,
                borderLeft: `5px solid ${colorA}`,
                borderRadius: 15,
                padding: '13px 26px 13px 30px',
                display: 'flex',
                alignItems: 'center',
                gap: 24,
                opacity: openLoopSpring,
                transform: `translateY(${(1 - openLoopSpring) * 14}px)`,
              }}
            >
              <span
                style={{
                  fontFamily: LONG_MONO,
                  fontWeight: 800,
                  fontSize: 15,
                  letterSpacing: 2.2,
                  color: colorA,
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
                  fontSize: questionText.length > 95 ? 25 : 27,
                  lineHeight: 1.22,
                  color: LONG_TEXT,
                  flex: 1,
                }}
              >
                {questionText}
              </span>
            </div>
          )}
        </div>
      )}
    </AbsoluteFill>
  )
}
