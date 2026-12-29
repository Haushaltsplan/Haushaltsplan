/** 10.000-$-Chart: Aktie (Total + Price), S&P, Sektor-ETF — Zahlen erst beim gesprochenen Fakt. */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, interpolateColors, useCurrentFrame } from 'remotion'
import { fitText } from '@remotion/layout-utils'
import { monatJahr, pct, usd } from '../../lib/youtube/longform/longform-format'
import { bereinigeFirmenname, ermittleChart10kHud, findeDrawdownIndizes } from '../../lib/youtube/longform/longform-sync'
import { LONGFORM_INVEST_USD } from '../../lib/youtube/longform/longform-types'
import { createTimeXScale, extractCleanYearTicks } from '../duel/duel-look'
import { aktiverSatz, ein, zaehleText, type SzeneProps } from './long-bausteine'
import { LongCompanyLogo } from './LongCompanyLogo'
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_PANEL,
  LONG_RAND_X,
  LONG_ROT,
  LONG_SERIF,
  LONG_SPY,
  LONG_TEXT,
  mitAlpha,
} from './long-look'

const X0 = LONG_RAND_X + 90
const X1 = 1920 - LONG_RAND_X - 260
const Y0 = 292
const Y1 = 980
const LONG_SEKTOR = 'rgba(120, 200, 180, 0.9)'
const LONG_PRICE = 'rgba(243, 241, 236, 0.55)'

function ersterFrame(sp: SzeneProps, szene: string): number | null {
  for (const i of sp.block.saetze) {
    if (sp.p.saetze[i]!.visual.szene === szene) {
      const z = sp.t.saetze[i]!
      return (z.betonungFrame ?? z.from + 6) - sp.block.from
    }
  }
  return null
}

function logSchritte(boden: number, max: number): number[] {
  const out: number[] = []
  const start = Math.pow(10, Math.floor(Math.log10(Math.max(boden, 1))))
  for (let v = start; v <= max * 1.05; v *= 10) {
    for (const m of [1, 2, 5]) {
      const t = v * m
      if (t >= boden * 0.98 && t <= max * 1.02) out.push(t)
    }
  }
  return out.length ? out : [boden, max]
}

function zahlGroesse(text: string): number {
  try {
    return Math.max(48, Math.min(128, fitText({ text, withinWidth: 680, fontFamily: LONG_DISPLAY, fontWeight: '900' }).fontSize))
  } catch {
    return text.length > 10 ? 64 : 96
  }
}

export function LongChart(sp: SzeneProps) {
  const frame = useCurrentFrame()
  const c = sp.p.chart
  const akzent = sp.p.varianten.akzent
  const flaeche = sp.p.varianten.chartStil === 'linie_flaeche'
  const erste = sp.block.saetze[0] ?? 0
  const schon = sp.p.saetze.slice(0, erste).some((s) => s.abschnittId === sp.p.saetze[erste]?.abschnittId && s.visual.szene.startsWith('chart_'))

  const geo = useMemo(() => {
    if (!c || c.punkte.length < 2) return null
    const werte = c.punkte.flatMap((q) => [q.aktie, q.kursOhneDiv, q.spy, q.sektor].filter((v): v is number => v != null && v > 0))
    const max = Math.max(...werte, LONGFORM_INVEST_USD) * 1.08
    const kleinst = Math.min(...werte, LONGFORM_INVEST_USD)
    const boden = Math.max(100, kleinst * 0.72)
    const log = (v: number) => Math.log(Math.max(v, boden))
    const dates = c.punkte.map((q) => q.d)
    const x = createTimeXScale(dates, X0, X1)
    const y = (v: number) => Y1 - ((Y1 - Y0) * (log(v) - log(boden))) / (log(max) - log(boden))
    const pfad = (wert: (i: number) => number | null) => {
      let d = ''
      c.punkte.forEach((_, i) => {
        const v = wert(i)
        if (v == null) return
        d += `${d ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
      })
      return d
    }
    const jahre = extractCleanYearTicks(dates, x, 95).map((yt) => ({ x: yt.x, label: yt.year }))
    const ddRaw = c.drawdown ? findeDrawdownIndizes(c.punkte, c.drawdown.hochDatum, c.drawdown.tiefDatum) : null
    return {
      max,
      x,
      y,
      aktie: pfad((i) => c.punkte[i]!.aktie),
      kursOhneDiv: c.punkte.some((q) => q.kursOhneDiv != null) ? pfad((i) => c.punkte[i]!.kursOhneDiv) : null,
      spy: c.punkte.some((q) => q.spy != null) ? pfad((i) => c.punkte[i]!.spy) : null,
      sektor: c.punkte.some((q) => q.sektor != null) ? pfad((i) => c.punkte[i]!.sektor) : null,
      jahre,
      schritte: logSchritte(boden, max),
      dd: ddRaw ? { a: ddRaw.peakIdx, b: ddRaw.troughIdx, troughWert: ddRaw.troughWert } : null,
    }
  }, [c])

  if (!c || !geo) {
    return (
      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', fontFamily: LONG_SERIF, fontSize: 64, color: LONG_MUTED }}>
        No price history available
      </AbsoluteFill>
    )
  }

  const i = aktiverSatz(sp, frame)
  const szene = sp.p.saetze[i]!.visual.szene
  const firma = bereinigeFirmenname(sp.p.firmenname)

  // Schnellerer Chart-Aufbau (~3.2s) mit kurzer 0,5s Drawdown-Pause für stummes Browse-Autoplay
  const ddFrac = geo.dd && c.punkte.length > 2 ? geo.dd.b / Math.max(1, c.punkte.length - 1) : 0
  let zeichnen = 1
  let inDrawdownPause = false
  if (!schon) {
    if (geo.dd && ddFrac > 0.12 && ddFrac < 0.88) {
      const tStart = 4
      const pauseLen = 14 // ~0,47 Sek. bei 30 fps
      const drawSpan = 96
      const preLen = Math.round(drawSpan * ddFrac)
      const pauseStart = tStart + preLen
      const pauseEnd = pauseStart + pauseLen
      const tEnd = pauseEnd + (drawSpan - preLen)
      if (frame < pauseStart) {
        zeichnen = interpolate(frame, [tStart, pauseStart], [0, ddFrac], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      } else if (frame < pauseEnd) {
        zeichnen = ddFrac
        inDrawdownPause = true
      } else {
        zeichnen = interpolate(frame, [pauseEnd, tEnd], [ddFrac, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      }
    } else {
      zeichnen = ein(frame, 4, 96)
    }
  }

  const curIdxFloat = zeichnen * Math.max(0, c.punkte.length - 1)
  const loIdx = Math.min(c.punkte.length - 1, Math.max(0, Math.floor(curIdxFloat)))
  const hiIdx = Math.min(c.punkte.length - 1, loIdx + 1)
  const frac = curIdxFloat - loIdx
  const liveStockUsd = c.punkte[loIdx]!.aktie + (c.punkte[hiIdx]!.aktie - c.punkte[loIdx]!.aktie) * frac
  const spyLo = c.punkte[loIdx]!.spy
  const spyHi = c.punkte[hiIdx]!.spy
  const liveSpyUsd = spyLo != null ? spyLo + ((spyHi ?? spyLo) - spyLo) * frac : null

  const fDd = ersterFrame(sp, 'chart_drawdown')
  const fSpy = ersterFrame(sp, 'chart_vergleich')
  const ddAktiv = (szene === 'chart_drawdown' || inDrawdownPause) && geo.dd
  const spyBeton = fSpy != null ? ein(frame, fSpy, 40) : szene === 'chart_vergleich' ? 1 : 0

  const ddMitte = geo.dd ? (geo.x(geo.dd.a) + geo.x(geo.dd.b)) / 2 : 960
  const ddIdx = sp.block.saetze.findIndex((k) => sp.p.saetze[k]!.visual.szene === 'chart_drawdown')
  const ddNaechster = ddIdx >= 0 ? sp.block.saetze[ddIdx + 1] : undefined
  const ddEnde = ddNaechster != null ? sp.t.saetze[ddNaechster]!.from - sp.block.from : sp.block.dauer
  const zoom =
    geo.dd && fDd != null && ddEnde > fDd + 30
      ? interpolate(frame, [fDd, fDd + 20, ddEnde - 6, ddEnde + 14], [1, 1.18, 1.18, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      : 1

  const satz = sp.p.saetze[i]!
  const zSatz = sp.t.saetze[i]!
  const frameAbs = sp.block.from + frame
  const istLetzterSatz = sp.block.saetze[sp.block.saetze.length - 1] === i
  const hudRes = ermittleChart10kHud({
    satzText: satz.text,
    faktIds: satz.faktIds,
    woerter: zSatz.woerter,
    satzFrom: zSatz.from,
    satzDauer: zSatz.dauer,
    betonFrame: zSatz.betonungFrame ?? zSatz.from + 6,
    frameAbs,
    istLetzterSatz,
    fakten: sp.p.fakten,
    endwertGesamt: c.endwertGesamt,
    endwertSpy: c.endwertSpy,
    endwertSektor: c.endwertSektor,
    sektorEtf: c.sektorEtf,
    troughWert: geo.dd?.troughWert ?? null,
  })
  const hudStartRel = hudRes ? hudRes.startFrame - sp.block.from : 0
  // Sanfter kubischer Ease-Out über 12 Frames -> erreicht exakt Endwert (z. B. -41.1%) ohne Zwischen-Stopp
  const hudEin = hudRes && frame >= hudStartRel ? ein(frame, hudStartRel, 12) : 0
  const ids = satz.faktIds
  const fokus: 'kurs' | 'spy' | 'sektor' | 'aktie' | 'dd' = ids.some((id) => id.includes('drawdown'))
    ? 'dd'
    : ids.some((id) => id.includes('sektor'))
      ? 'sektor'
      : ids.some((id) => id.includes('spy'))
        ? 'spy'
        : ids.includes('k10.nur_kurs')
          ? 'kurs'
          : 'aktie'
  const anSerie = (name: 'kurs' | 'spy' | 'sektor' | 'aktie' | 'dd') => zeichnen < 1 || fokus === name || (fokus === 'dd' && name === 'aktie')
  const strich = (an: boolean, farbe: string) => (an ? farbe : interpolateColors(0.7, [0, 1], [farbe, '#3a3a40']))
  const linie = (farbe: string, breite: number, dekor: string | null, an: boolean, basis: number) => ({
    stroke: strich(an, farbe),
    width: an ? breite + 1.4 : breite,
    dash: dekor ?? undefined,
    opacity: an ? basis : basis * 0.35,
  })

  const sektLabel = c.sektorEtf ?? 'Sector'
  const ddLabelX = geo.dd ? Math.min(Math.max(LONG_RAND_X, geo.x(geo.dd.b) - 40), 1180) : LONG_RAND_X
  const ddLabelY = Y0 + 14

  const catalystHeadline = sp.p.forensicInsights?.catalystInsight?.headlineMetric ?? null
  const muteBannerFadeOut = interpolate(frame, [240, 268], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const showMuteHookBanner = !schon && frame <= 270 && Boolean(sp.p.leitfrage?.trim()) && !(hudRes && hudEin > 0.65 && frame > 130)

  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: LONG_RAND_X, top: 68, maxWidth: 920 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18, opacity: ein(frame, 0, 18) }}>
          <LongCompanyLogo ticker={sp.p.ticker} companyName={firma} logoUrl={sp.p.logoUrl} color={akzent} size={54} variant="badge" />
          <div style={{ fontFamily: LONG_SERIF, fontSize: 60, color: LONG_TEXT, lineHeight: 1.05 }}>
            {usd(LONGFORM_INVEST_USD)} in {firma}
            {geo.spy ? <span style={{ color: LONG_MUTED, fontSize: 40 }}> vs S&amp;P 500{geo.sektor ? ` · ${sektLabel}` : ''}</span> : null}
          </div>
        </div>
        <div style={{ fontFamily: LONG_MONO, fontSize: 19, color: LONG_MUTED, marginTop: 8, marginLeft: 72, letterSpacing: 1, opacity: ein(frame, 8, 18) }}>
          {monatJahr(c.punkte[0]?.d || c.startDatum).toUpperCase()} – {monatJahr(c.punkte[c.punkte.length - 1]?.d || c.endDatum).toUpperCase()} · USD
        </div>
      </div>

      {/* Live-Portfolio-Zähler oben links ($10,000 -> $XX,XXX) */}
      <div
        style={{
          position: 'absolute',
          left: LONG_RAND_X,
          top: 234,
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          opacity: ein(frame, 8, 14),
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            gap: 10,
            padding: '7px 16px',
            borderRadius: 12,
            background: 'rgba(20,20,23,0.9)',
            border: `1.5px solid ${inDrawdownPause ? LONG_ROT : mitAlpha(akzent, 0.45)}`,
          }}
        >
          <span style={{ fontFamily: LONG_MONO, fontSize: 15, color: LONG_MUTED }}>$10,000 →</span>
          <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 28, color: inDrawdownPause ? LONG_ROT : akzent, fontVariantNumeric: 'tabular-nums' }}>
            ${Math.round(liveStockUsd).toLocaleString('en-US')}
          </span>
        </div>
        {liveSpyUsd != null ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: 8,
              padding: '7px 14px',
              borderRadius: 12,
              background: 'rgba(243,241,236,0.04)',
              border: '1px solid rgba(243,241,236,0.1)',
            }}
          >
            <span style={{ fontFamily: LONG_MONO, fontSize: 14, color: LONG_MUTED }}>S&amp;P 500</span>
            <span style={{ fontFamily: LONG_DISPLAY, fontWeight: 800, fontSize: 22, color: LONG_TEXT, fontVariantNumeric: 'tabular-nums' }}>
              ${Math.round(liveSpyUsd).toLocaleString('en-US')}
            </span>
          </div>
        ) : null}
        {inDrawdownPause && c.drawdown ? (
          <span
            style={{
              padding: '6px 12px',
              borderRadius: 999,
              background: mitAlpha(LONG_ROT, 0.18),
              border: `1px solid ${mitAlpha(LONG_ROT, 0.55)}`,
              fontFamily: LONG_MONO,
              fontWeight: 700,
              fontSize: 14,
              color: LONG_ROT,
            }}
          >
            {pct(c.drawdown.pct, { vorzeichen: true })} MAX DRAWDOWN
          </span>
        ) : null}
      </div>

      <div
        style={{
          position: 'absolute',
          left: LONG_RAND_X,
          top: 192,
          display: 'flex',
          gap: 22,
          flexWrap: 'wrap',
          opacity: ein(frame, 10, 16),
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 32, height: 4, borderRadius: 2, background: akzent }} />
          <span style={{ fontFamily: LONG_MONO, fontSize: 20, color: LONG_TEXT, letterSpacing: 1 }}>{sp.p.ticker}</span>
        </div>
        {geo.kursOhneDiv ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 32, height: 0, borderTop: `2px dashed ${LONG_PRICE}` }} />
            <span style={{ fontFamily: LONG_MONO, fontSize: 20, color: LONG_MUTED, letterSpacing: 1 }}>Price only</span>
          </div>
        ) : null}
        {geo.spy ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 32, height: 0, borderTop: `3px dashed ${LONG_SPY}` }} />
            <span style={{ fontFamily: LONG_MONO, fontSize: 20, color: LONG_MUTED, letterSpacing: 1 }}>S&P 500</span>
          </div>
        ) : null}
        {geo.sektor ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 32, height: 0, borderTop: `3px dotted ${LONG_SEKTOR}` }} />
            <span style={{ fontFamily: LONG_MONO, fontSize: 20, color: LONG_MUTED, letterSpacing: 1 }}>{sektLabel}</span>
          </div>
        ) : null}
      </div>

      <AbsoluteFill style={{ transform: `scale(${zoom})`, transformOrigin: `${ddMitte}px ${(Y0 + Y1) / 2}px` }}>
        <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
          <defs>
            <linearGradient id="lf-flaeche" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={akzent} stopOpacity={0.28} />
              <stop offset="100%" stopColor={akzent} stopOpacity={0} />
            </linearGradient>
            <clipPath id="lf-zeichnen">
              <rect x={0} y={0} width={zeichnen >= 0.999 ? 1920 : geo.x(curIdxFloat) + 1} height={1080} />
            </clipPath>
          </defs>
          {geo.schritte.map((v) => (
            <g key={v} opacity={ein(frame, 4, 20)}>
              <line x1={X0} x2={X1} y1={geo.y(v)} y2={geo.y(v)} stroke={LONG_LINIE} strokeWidth={1.5} />
              <text x={X0 - 18} y={geo.y(v) + 8} textAnchor="end" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={20}>
                {v >= 1000 ? `$${Math.round(v / 1000)}K` : `$${v}`}
              </text>
            </g>
          ))}
          {geo.jahre.map((j) => (
            <text key={j.label} x={j.x} y={Y1 + 34} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={20} opacity={ein(frame, 6, 20)}>
              {j.label}
            </text>
          ))}
          <line x1={X0} x2={X1} y1={geo.y(LONGFORM_INVEST_USD)} y2={geo.y(LONGFORM_INVEST_USD)} stroke={mitAlpha('#F3F1EC', 0.35)} strokeDasharray="6 8" strokeWidth={2} />

          {geo.dd && ((fDd != null && frame >= fDd) || inDrawdownPause) ? (
            <g opacity={ddAktiv ? (inDrawdownPause ? 1 : ein(frame, fDd ?? 0, 12)) : 0.38}>
              <rect
                x={geo.x(geo.dd.a)}
                y={Y0}
                width={Math.max(4, geo.x(geo.dd.b) - geo.x(geo.dd.a))}
                height={Y1 - Y0}
                fill={mitAlpha(LONG_ROT, 0.14)}
              />
              {/* Exaktes Tiefpunkt-Niveau zur Y-Achse */}
              <line
                x1={X0}
                x2={geo.x(geo.dd.b)}
                y1={geo.y(geo.dd.troughWert)}
                y2={geo.y(geo.dd.troughWert)}
                stroke={mitAlpha(LONG_ROT, 0.65)}
                strokeDasharray="6 5"
                strokeWidth={1.6}
              />
              <line x1={geo.x(geo.dd.b)} x2={geo.x(geo.dd.b)} y1={Y0} y2={Y1} stroke={LONG_ROT} strokeWidth={2} />
              <circle cx={geo.x(geo.dd.b)} cy={geo.y(geo.dd.troughWert)} r={ddAktiv ? 9 : 6} fill={LONG_ROT} stroke="#0C0C0E" strokeWidth={2.5} />
              {ddAktiv ? (
                <g transform={`translate(${Math.min(X1 - 155, geo.x(geo.dd.b) + 14)}, ${Math.min(Y1 - 36, Math.max(Y0 + 8, geo.y(geo.dd.troughWert) - 18))})`}>
                  <rect width={142} height={32} rx={8} fill="rgba(29, 14, 12, 0.94)" stroke={mitAlpha(LONG_ROT, 0.8)} strokeWidth={1.2} />
                  <text x={71} y={22} textAnchor="middle" fill={LONG_TEXT} fontFamily={LONG_MONO} fontSize={16} fontWeight={700}>
                    {usd(geo.dd.troughWert)}
                  </text>
                </g>
              ) : null}
            </g>
          ) : null}

          <g clipPath="url(#lf-zeichnen)">
            {geo.sektor ? (() => { const l = linie(LONG_SEKTOR, 2.4, '3 7', anSerie('sektor'), 0.7); return <path d={geo.sektor} fill="none" stroke={l.stroke} strokeWidth={l.width} strokeDasharray={l.dash} strokeLinejoin="round" opacity={l.opacity} /> })() : null}
            {geo.spy ? (() => { const l = linie(LONG_SPY, 2.8 + spyBeton * 1.4, '10 9', anSerie('spy'), 0.55 + spyBeton * 0.4); return <path d={geo.spy} fill="none" stroke={l.stroke} strokeWidth={l.width} strokeDasharray={l.dash} strokeLinejoin="round" opacity={l.opacity} /> })() : null}
            {geo.kursOhneDiv ? (() => { const l = linie(LONG_PRICE, 3, '7 8', anSerie('kurs'), 0.75); return <path d={geo.kursOhneDiv} fill="none" stroke={l.stroke} strokeWidth={l.width} strokeDasharray={l.dash} strokeLinejoin="round" opacity={l.opacity} /> })() : null}
            {flaeche ? <path d={`${geo.aktie}L${X1},${Y1}L${X0},${Y1}Z`} fill="url(#lf-flaeche)" /> : null}
            {(() => { const l = linie(akzent, flaeche ? 5 : 4, null, anSerie('aktie'), 1); return <path d={geo.aktie} fill="none" stroke={l.stroke} strokeWidth={l.width} strokeDasharray={l.dash} strokeLinejoin="round" /> })()}
          </g>
          {zeichnen > 0.02 ? (() => {
            const kopf =
              inDrawdownPause && geo.dd
                ? { x: geo.x(geo.dd.b), y: geo.y(geo.dd.troughWert) }
                : fokus === 'dd' && zeichnen >= 1 && geo.dd
                  ? { x: geo.x(geo.dd.b), y: geo.y(geo.dd.troughWert) }
                  : { x: geo.x(curIdxFloat), y: geo.y(liveStockUsd) }
            const punktFarbe = inDrawdownPause || (fokus === 'dd' && ddAktiv) ? LONG_ROT : akzent
            const pulse = 0.5 + 0.5 * Math.sin(frame * 0.16)
            return (
              <>
                {zeichnen >= 0.99 ? <circle cx={kopf.x} cy={kopf.y} r={12 + pulse * 10} fill={mitAlpha(punktFarbe, 0.25 * (1 - pulse * 0.5))} /> : null}
                <circle cx={kopf.x} cy={kopf.y} r={9} fill={punktFarbe} />
              </>
            )
          })() : null}
        </svg>

        {/* Kurven-Endpunkt-Medaillon: dezentes Markenlogo direkt rechts neben dem Endwert der Aktie */}
        {zeichnen >= 0.96 ? (() => {
          const endX = geo.x(c.punkte.length - 1)
          const endY = geo.y(c.punkte[c.punkte.length - 1]!.aktie)
          const medEin = ein(frame, Math.max(0, Math.min(frame, 1)), 12)
          return (
            <div
              style={{
                position: 'absolute',
                left: Math.min(1920 - LONG_RAND_X - 180, endX + 20),
                top: Math.max(Y0, Math.min(Y1 - 54, endY - 24)),
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '6px 12px 6px 6px',
                borderRadius: 999,
                background: 'rgba(12,12,14,0.92)',
                border: `1.5px solid ${mitAlpha(akzent, 0.55)}`,
                boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                opacity: medEin,
                pointerEvents: 'none',
              }}
            >
              <LongCompanyLogo ticker={sp.p.ticker} companyName={firma} logoUrl={sp.p.logoUrl} color={akzent} size={36} variant="medallion" />
              <div style={{ lineHeight: 1.05 }}>
                <div style={{ fontFamily: LONG_MONO, fontSize: 11, letterSpacing: 1.2, color: LONG_MUTED }}>{sp.p.ticker}</div>
                <div style={{ fontFamily: LONG_DISPLAY, fontWeight: 900, fontSize: 18, color: akzent, fontVariantNumeric: 'tabular-nums' }}>
                  {usd(c.endwertGesamt)}
                </div>
              </div>
            </div>
          )
        })() : null}

        {geo.dd && ddAktiv && c.drawdown ? (
          <div
            style={{
              position: 'absolute',
              left: ddLabelX,
              top: ddLabelY,
              padding: '10px 18px',
              borderRadius: 999,
              background: 'rgba(12,12,14,0.88)',
              border: `1px solid ${mitAlpha(LONG_ROT, 0.45)}`,
              fontFamily: LONG_DISPLAY,
              fontWeight: 800,
              fontSize: 42,
              color: LONG_ROT,
              opacity: ein(frame, (fDd ?? 0) + 10, 12),
              pointerEvents: 'none',
            }}
          >
            <span style={{ display: 'block', marginBottom: 4, fontFamily: LONG_MONO, fontWeight: 500, fontSize: 14, letterSpacing: 2, color: LONG_MUTED }}>
              {(sp.p.fakten['k10.drawdown']?.label ?? 'Drop from the high').toUpperCase()}
            </span>
            {pct(c.drawdown.pct, { vorzeichen: true })}
            <span style={{ marginLeft: 12, fontFamily: LONG_MONO, fontWeight: 500, fontSize: 16, color: LONG_MUTED }}>
              {monatJahr(c.drawdown.hochDatum)} → {monatJahr(c.drawdown.tiefDatum)}
            </span>
          </div>
        ) : null}
      </AbsoluteFill>

      {showMuteHookBanner ? (
        <div
          style={{
            position: 'absolute',
            right: LONG_RAND_X,
            top: 66,
            maxWidth: 720,
            padding: '14px 22px',
            borderRadius: 18,
            background: 'linear-gradient(135deg, rgba(16,18,24,0.96) 0%, rgba(10,11,15,0.98) 100%)',
            border: `1.5px solid ${mitAlpha(akzent, 0.58)}`,
            boxShadow: `0 18px 46px rgba(0,0,0,0.56), 0 0 28px ${mitAlpha(akzent, 0.14)}`,
            opacity: ein(frame, 0, 10) * muteBannerFadeOut,
            pointerEvents: 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, marginBottom: 6 }}>
            <span style={{ fontFamily: LONG_MONO, fontWeight: 800, fontSize: 13, letterSpacing: 2, color: akzent }}>
              THE REAL DEBATE · {sp.p.ticker}
            </span>
            {catalystHeadline ? (
              <span
                style={{
                  fontFamily: LONG_MONO,
                  fontWeight: 700,
                  fontSize: 11,
                  letterSpacing: 1,
                  color: LONG_TEXT,
                  background: mitAlpha(akzent, 0.18),
                  border: `1px solid ${mitAlpha(akzent, 0.45)}`,
                  borderRadius: 999,
                  padding: '2px 10px',
                }}
              >
                {catalystHeadline}
              </span>
            ) : null}
          </div>
          <div
            style={{
              fontFamily: LONG_SERIF,
              fontSize: (sp.p.leitfrage?.length ?? 0) > 88 ? 22 : (sp.p.leitfrage?.length ?? 0) > 66 ? 26 : 30,
              lineHeight: 1.18,
              color: LONG_TEXT,
            }}
          >
            {sp.p.leitfrage}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
            <span
              style={{
                fontFamily: LONG_MONO,
                fontWeight: 700,
                fontSize: 13,
                color: akzent,
                background: 'rgba(243,241,236,0.06)',
                borderRadius: 8,
                padding: '4px 10px',
              }}
            >
              $10K → {usd(c.endwertGesamt)}
            </span>
            {c.drawdown ? (
              <span
                style={{
                  fontFamily: LONG_MONO,
                  fontWeight: 700,
                  fontSize: 13,
                  color: LONG_ROT,
                  background: mitAlpha(LONG_ROT, 0.12),
                  borderRadius: 8,
                  padding: '4px 10px',
                }}
              >
                MAX DD {pct(c.drawdown.pct, { vorzeichen: true })}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {hudRes && hudEin > 0 && !showMuteHookBanner ? (() => {
        const h = hudRes.item
        const valColor =
          h.ton === 'gruen' ? LONG_GRUEN : h.ton === 'rot' ? LONG_ROT : h.ton === 'akzent' ? akzent : LONG_TEXT
        const lblColor =
          h.istFrage ? akzent : h.id.startsWith('k10.vs_') ? (h.ton === 'gruen' ? LONG_GRUEN : LONG_ROT) : LONG_MUTED
        const fullDisplay = h.suffix ? `${h.text} ${h.suffix}` : h.text
        return (
          <div
            style={{
              position: 'absolute',
              right: LONG_RAND_X,
              top: 76,
              textAlign: 'right',
              maxWidth: 720,
              padding: h.istFrage ? '18px 26px' : undefined,
              borderRadius: h.istFrage ? 20 : undefined,
              background: h.istFrage ? LONG_PANEL : undefined,
              border: h.istFrage ? `1.5px solid ${mitAlpha(akzent, 0.55)}` : undefined,
              boxShadow: h.istFrage ? `0 20px 56px ${mitAlpha(akzent, 0.16)}` : undefined,
              opacity: hudEin,
            }}
          >
            <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2, color: lblColor }}>{h.label}</div>
            <div
              style={{
                marginTop: 10,
                fontFamily: LONG_DISPLAY,
                fontWeight: 900,
                fontSize: zahlGroesse(fullDisplay),
                letterSpacing: -2,
                color: valColor,
                fontVariantNumeric: 'tabular-nums',
                lineHeight: 1,
                whiteSpace: 'nowrap',
              }}
            >
              {zaehleText(h.text, hudEin)}
              {h.suffix ? <span style={{ color: akzent, marginLeft: 10 }}>{h.suffix}</span> : null}
            </div>
          </div>
        )
      })() : null}
    </AbsoluteFill>
  )
}
