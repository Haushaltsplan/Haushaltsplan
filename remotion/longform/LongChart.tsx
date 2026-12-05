/** 10.000-$-Chart: Aktie (Total + Price), S&P, Sektor-ETF — Zahlen erst beim gesprochenen Fakt. */
import { useMemo } from 'react'
import { AbsoluteFill, interpolate, interpolateColors, useCurrentFrame, useVideoConfig } from 'remotion'
import { evolvePath, getLength, getPointAtLength } from '@remotion/paths'
import { fitText } from '@remotion/layout-utils'
import { dollarImText, monatJahr, pct, usd } from '../../lib/youtube/longform/longform-format'
import { bereinigeFirmenname } from '../../lib/youtube/longform/longform-sync'
import { LONGFORM_INVEST_USD } from '../../lib/youtube/longform/longform-types'
import { aktiverSatz, ein, zaehleText, type SzeneProps } from './long-bausteine'
import { feder } from './long-motion'
import {
  LONG_DISPLAY,
  LONG_GRUEN,
  LONG_LINIE,
  LONG_MONO,
  LONG_MUTED,
  LONG_RAND_X,
  LONG_ROT,
  LONG_SERIF,
  LONG_SPY,
  LONG_TEXT,
  mitAlpha,
} from './long-look'

const X0 = LONG_RAND_X + 90
const X1 = 1920 - LONG_RAND_X - 260
const Y0 = 300
const Y1 = 900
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

type HudZeile = { id: string; label: string; text: string; art: 'haupt' | 'neben' | 'pct' }

function pctFarbe(sp: SzeneProps, id: string): string {
  if (id === 'k10.drawdown') return LONG_ROT
  const wert = sp.p.fakten[id]?.wert
  return wert != null && wert < 0 ? LONG_ROT : LONG_GRUEN
}

function hudAusSatz(sp: SzeneProps, satzIndex: number): HudZeile[] {
  const s = sp.p.saetze[satzIndex]!
  const ids = s.faktIds.length ? s.faktIds : []
  const zeilen: HudZeile[] = []
  const push = (id: string, art: HudZeile['art'] = 'haupt') => {
    const f = sp.p.fakten[id]
    if (!f || zeilen.some((z) => z.id === id)) return
    zeilen.push({ id, label: f.label, text: dollarImText(f.text, f.wert), art })
  }
  // Priorität: Betonung → explizite Kern-IDs → erstes $-/%-Fakt
  const kern = ['k10.nur_kurs', 'k10.dividenden_usd', 'k10.endwert', 'k10.rendite', 'k10.cagr', 'k10.spy_endwert', 'k10.spy_rendite', 'k10.vs_spy', 'k10.sektor_endwert', 'k10.sektor_rendite', 'k10.vs_sektor', 'k10.drawdown', 'k10.drawdown_wert']
  for (const id of ids) {
    if (kern.includes(id)) {
      const art: HudZeile['art'] = id.includes('rendite') || id.includes('cagr') || id === 'k10.drawdown' ? 'pct' : id.includes('dividenden') || id.startsWith('k10.vs_') ? 'neben' : 'haupt'
      push(id, art)
    }
  }
  if (!zeilen.length) {
    for (const id of ids) {
      const f = sp.p.fakten[id]
      if (!f) continue
      if (/[$%]/.test(f.text) || f.wert != null) {
        push(id, /%/.test(f.text) ? 'pct' : 'haupt')
        break
      }
    }
  }
  return zeilen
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
  const { fps } = useVideoConfig()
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
    const n = c.punkte.length
    const x = (i: number) => X0 + ((X1 - X0) * i) / (n - 1)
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
    const jahre: { x: number; label: string }[] = []
    let letztesJahr = ''
    c.punkte.forEach((q, i) => {
      const j = q.d.slice(0, 4)
      if (j !== letztesJahr && i > 0) jahre.push({ x: x(i), label: j })
      letztesJahr = j
    })
    const idx = (d: string) => {
      const i = c.punkte.findIndex((q) => q.d >= d)
      return i < 0 ? n - 1 : i
    }
    return {
      max,
      x,
      y,
      aktie: pfad((i) => c.punkte[i]!.aktie),
      kursOhneDiv: c.punkte.some((q) => q.kursOhneDiv != null) ? pfad((i) => c.punkte[i]!.kursOhneDiv) : null,
      spy: c.punkte.some((q) => q.spy != null) ? pfad((i) => c.punkte[i]!.spy) : null,
      sektor: c.punkte.some((q) => q.sektor != null) ? pfad((i) => c.punkte[i]!.sektor) : null,
      jahre: jahre.filter((_, k) => jahre.length <= 12 || k % 2 === 0),
      schritte: logSchritte(boden, max),
      dd: c.drawdown ? { a: idx(c.drawdown.hochDatum), b: idx(c.drawdown.tiefDatum) } : null,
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

  // Synchrones Chart-Wachstum mit kurzer 0,5s Drawdown-Pause am größten historischen Rücksetzer
  const ddFrac = geo.dd && c.punkte.length > 2 ? geo.dd.b / Math.max(1, c.punkte.length - 1) : 0
  let zeichnen = 1
  let inDrawdownPause = false
  if (!schon) {
    if (geo.dd && ddFrac > 0.12 && ddFrac < 0.88) {
      const tStart = 8
      const pauseLen = 16 // ~0,53 Sek. bei 30 fps
      const drawSpan = 124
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
      zeichnen = ein(frame, 8, 125)
    }
  }

  const curIdx = Math.min(c.punkte.length - 1, Math.max(0, Math.round(zeichnen * (c.punkte.length - 1))))
  const liveStockUsd = c.punkte[curIdx]?.aktie ?? LONGFORM_INVEST_USD
  const liveSpyUsd = c.punkte[curIdx]?.spy ?? null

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

  const satzHud = hudAusSatz(sp, i)
  const zSatz = sp.t.saetze[i]!
  const betonRel = (zSatz.betonungFrame ?? zSatz.from + 8) - sp.block.from
  const hudEin = frame >= betonRel ? feder(frame, fps, betonRel) : 0
  const ids = sp.p.saetze[i]!.faktIds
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
  const linie = (d: string, farbe: string, breite: number, dekor: string | null, an: boolean, basis: number) => {
    const evo = evolvePath(Math.max(0.001, Math.min(1, zeichnen)), d)
    const fertig = zeichnen >= 0.999
    return { stroke: strich(an, farbe), width: an ? breite + 1.4 : breite, dash: fertig && dekor ? dekor : evo.strokeDasharray, offset: fertig && dekor ? 0 : evo.strokeDashoffset, opacity: an ? basis : basis * 0.35 }
  }

  const sektLabel = c.sektorEtf ?? 'Sector'
  const ddLabelX = geo.dd ? Math.min(Math.max(LONG_RAND_X, geo.x(geo.dd.b) - 40), 1180) : LONG_RAND_X
  const ddLabelY = Y0 + 14

  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: LONG_RAND_X, top: 68, maxWidth: 920 }}>
        <div style={{ fontFamily: LONG_SERIF, fontSize: 60, color: LONG_TEXT, opacity: ein(frame, 0, 18) }}>
          {usd(LONGFORM_INVEST_USD)} in {firma}
          {geo.spy ? <span style={{ color: LONG_MUTED, fontSize: 40 }}> vs S&amp;P 500{geo.sektor ? ` · ${sektLabel}` : ''}</span> : null}
        </div>
        <div style={{ fontFamily: LONG_MONO, fontSize: 19, color: LONG_MUTED, marginTop: 8, letterSpacing: 1, opacity: ein(frame, 8, 18) }}>
          {monatJahr(c.startDatum).toUpperCase()} – {monatJahr(c.endDatum).toUpperCase()} · USD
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
              <rect x={0} y={0} width={X0 + (X1 - X0) * zeichnen + 2} height={1080} />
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
            <text key={j.label} x={j.x} y={Y1 + 40} textAnchor="middle" fill={LONG_MUTED} fontFamily={LONG_MONO} fontSize={20} opacity={ein(frame, 6, 20)}>
              {j.label}
            </text>
          ))}
          <line x1={X0} x2={X1} y1={geo.y(LONGFORM_INVEST_USD)} y2={geo.y(LONGFORM_INVEST_USD)} stroke={mitAlpha('#F3F1EC', 0.35)} strokeDasharray="6 8" strokeWidth={2} />

          {geo.dd && ((fDd != null && frame >= fDd) || inDrawdownPause) ? (
            <g opacity={ddAktiv ? (inDrawdownPause ? 1 : ein(frame, fDd ?? 0, 12)) : 0.35}>
              <rect
                x={geo.x(geo.dd.a)}
                y={Y0}
                width={Math.max(4, geo.x(geo.dd.b) - geo.x(geo.dd.a))}
                height={Y1 - Y0}
                fill={mitAlpha(LONG_ROT, 0.14)}
              />
              <line x1={geo.x(geo.dd.b)} x2={geo.x(geo.dd.b)} y1={Y0} y2={Y1} stroke={LONG_ROT} strokeWidth={2} />
            </g>
          ) : null}

          <g>
            {geo.sektor ? (() => { const l = linie(geo.sektor, LONG_SEKTOR, 2.4, '3 7', anSerie('sektor'), 0.7); return <path d={geo.sektor} fill="none" stroke={l.stroke} strokeWidth={l.width} strokeDasharray={l.dash} strokeDashoffset={l.offset} strokeLinejoin="round" opacity={l.opacity} /> })() : null}
            {geo.spy ? (() => { const l = linie(geo.spy, LONG_SPY, 2.8 + spyBeton * 1.4, '10 9', anSerie('spy'), 0.55 + spyBeton * 0.4); return <path d={geo.spy} fill="none" stroke={l.stroke} strokeWidth={l.width} strokeDasharray={l.dash} strokeDashoffset={l.offset} strokeLinejoin="round" opacity={l.opacity} /> })() : null}
            {geo.kursOhneDiv ? (() => { const l = linie(geo.kursOhneDiv, LONG_PRICE, 3, '7 8', anSerie('kurs'), 0.75); return <path d={geo.kursOhneDiv} fill="none" stroke={l.stroke} strokeWidth={l.width} strokeDasharray={l.dash} strokeDashoffset={l.offset} strokeLinejoin="round" opacity={l.opacity} /> })() : null}
            {flaeche ? <path d={`${geo.aktie}L${X1},${Y1}L${X0},${Y1}Z`} fill="url(#lf-flaeche)" opacity={zeichnen} /> : null}
            {(() => { const l = linie(geo.aktie, akzent, flaeche ? 5 : 4, null, anSerie('aktie'), 1); return <path d={geo.aktie} fill="none" stroke={l.stroke} strokeWidth={l.width} strokeDasharray={l.dash} strokeDashoffset={l.offset} strokeLinejoin="round" /> })()}
          </g>
          {zeichnen > 0.02 ? (() => {
            const laenge = getLength(geo.aktie)
            const kopf = fokus === 'dd' && zeichnen >= 1 && geo.dd
              ? { x: geo.x(geo.dd.b), y: geo.y(c.punkte[geo.dd.b]!.aktie) }
              : getPointAtLength(geo.aktie, laenge * Math.max(0.001, zeichnen))
            if (!kopf) return null
            const pulse = 0.5 + 0.5 * Math.sin(frame * 0.16)
            return (
              <>
                {zeichnen >= 0.99 ? <circle cx={kopf.x} cy={kopf.y} r={12 + pulse * 10} fill={mitAlpha(akzent, 0.25 * (1 - pulse * 0.5))} /> : null}
                <circle cx={kopf.x} cy={kopf.y} r={9} fill={akzent} />
              </>
            )
          })() : null}
        </svg>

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

      {satzHud[0] && hudEin > 0 ? (
        <div style={{ position: 'absolute', right: LONG_RAND_X, top: 88, textAlign: 'right', width: 680 }}>
          <div style={{ fontFamily: LONG_MONO, fontSize: 16, letterSpacing: 2, color: LONG_MUTED }}>{satzHud[0].label.toUpperCase()}</div>
          <div
            style={{
              marginTop: 12,
              fontFamily: LONG_DISPLAY,
              fontWeight: 900,
              fontSize: zahlGroesse(satzHud[0].text),
              letterSpacing: -2,
              color: satzHud[0].art === 'pct' ? pctFarbe(sp, satzHud[0].id) : LONG_TEXT,
              fontVariantNumeric: 'tabular-nums',
              lineHeight: 1,
              opacity: hudEin,
            }}
          >
            {zaehleText(satzHud[0].text, hudEin)}
          </div>
        </div>
      ) : null}
    </AbsoluteFill>
  )
}
