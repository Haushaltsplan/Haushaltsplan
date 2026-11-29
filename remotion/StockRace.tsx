/** Stock Race, 9:16. Dieselbe Bildsprache wie Moat Check: Kopfzeile, Caption-Box, Pill, Stempel. */
import { loadFont as loadInter } from '@remotion/google-fonts/Inter'
import { loadFont as loadInterTight } from '@remotion/google-fonts/InterTight'
import { loadFont as loadMono } from '@remotion/google-fonts/JetBrainsMono'
import { Audio } from '@remotion/media'
import { useMemo } from 'react'
import { AbsoluteFill, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion'
import { gapText, pctKurz, usdKurz } from '@/lib/youtube/stock-race/stock-race-format'
import { logoPlaySrc } from '@/lib/youtube/moat-short-media-src'
import { berechneStockRaceTimeline, chartIndex } from '@/remotion/stock-race-timeline'
import {
  STOCK_RACE_BG,
  STOCK_RACE_CAPTION_YELLOW,
  STOCK_RACE_FPS,
  STOCK_RACE_HEIGHT,
  type StockRaceCaptionWort,
  type StockRaceChartTakt,
  type StockRaceProps,
} from '@/remotion/stock-race-types'

const { fontFamily: DISPLAY } = loadInterTight('normal', { weights: ['600', '800', '900'], subsets: ['latin'] })
const { fontFamily: SANS } = loadInter('normal', { weights: ['600', '700'], subsets: ['latin'] })
const { fontFamily: MONO } = loadMono('normal', { weights: ['500', '700'], subsets: ['latin'] })

const TEXT = '#F3F1EC'
const MUTED = 'rgba(243, 241, 236, 0.52)'
const SAFE_TOP = Math.round(STOCK_RACE_HEIGHT * 0.15)
const SAFE_X = Math.round(1080 * 0.15)
/** Kopf oben, Chart in der Mitte, Pokal darunter, Untertitel am unteren Rand. */
const BAR_TOP = SAFE_TOP - 28
const HEADER_TOP = SAFE_TOP
const SPLIT_TOP = SAFE_TOP + 62
const CHART_TOP = 548
const CHART_BOTTOM = 1288
const PLOT_LINKS = 176
const PLOT_RECHTS = 1080 - 156
const BAND_TOP = 1388
const CAPTION_TOP = 1648
const CAPTION_SIZE = 64
const CAPTION_LINE = 1.05
const MUSIK_MIN = 0.12
const MUSIK_MAX = 0.18

function logoSrc(url: string): string {
  if (/^(data:|blob:)/i.test(url)) return url
  const play = logoPlaySrc(url)
  if (play && (/^(data:|blob:|https?:)/i.test(play) || play.startsWith('/api/'))) return play
  const rel = (play ?? url).replace(/^\/+/, '')
  if (typeof window !== 'undefined' && !('remotion_staticBase' in window && window.remotion_staticBase)) {
    return `${window.location.origin}/${rel}`
  }
  return staticFile(rel)
}

function audioSrc(src: string): string {
  if (/^(blob:|data:|https?:)/i.test(src)) return src
  const pfad = src.startsWith('/') ? src : `/${src.replace(/^\/+/, '')}`
  if (typeof window !== 'undefined' && !('remotion_staticBase' in window && window.remotion_staticBase)) {
    return `${window.location.origin}${pfad}`
  }
  return staticFile(pfad.replace(/^\/+/, ''))
}

function musikPegel(frame: number, dauer: number, basis: number): number {
  const ein = Math.round(0.5 * STOCK_RACE_FPS)
  const aus = Math.round(1 * STOCK_RACE_FPS)
  let v = basis
  if (frame < ein) v *= frame / Math.max(1, ein)
  const rest = dauer - frame
  if (rest < aus) v *= Math.max(0, rest / Math.max(1, aus))
  return v
}

export const StockRace: React.FC<StockRaceProps> = (props) => {
  const frame = useCurrentFrame()
  const timeline = useMemo(() => berechneStockRaceTimeline(props), [props])
  const { durationInFrames, verdictFrom, chartTakt, captions } = timeline
  const fortschritt = frame / Math.max(1, durationInFrames - 1)

  return (
    <AbsoluteFill style={{ backgroundColor: STOCK_RACE_BG, color: TEXT, fontFamily: DISPLAY }}>
      {props.backgroundImageUrl ? <HintergrundBild src={props.backgroundImageUrl} dauer={durationInFrames} /> : null}
      <AbsoluteFill style={{ zIndex: 1, backgroundColor: 'transparent' }}>
        <Kopf fortschritt={fortschritt} logoA={props.logoA} logoB={props.logoB} />
        <SplitHeader
          nameA={props.nameA}
          nameB={props.nameB}
          tickerA={props.tickerA}
          tickerB={props.tickerB}
          logoA={props.logoA}
          logoB={props.logoB}
          farbeA={props.farbeA}
          farbeB={props.farbeB}
          label={props.zeitraumLabel}
          einsatz={props.investUsd}
        />
        <RennChart
          punkte={props.punkte}
          farbeA={props.farbeA}
          farbeB={props.farbeB}
          tickerA={props.tickerA}
          tickerB={props.tickerB}
          eventIndex={props.eventIndex}
          takt={chartTakt}
          einsatz={props.investUsd}
        />
        {frame < verdictFrom ? (
          <GapPill text={gapAmFrame(props, frame, chartTakt)} farbe={gapFarbe(props, frame, chartTakt)} top={BAND_TOP} />
        ) : null}
        {captions.map((c, i) => (
          <Sequence key={i} from={c.from} durationInFrames={c.duration} layout="none">
            <Caption text={c.text} woerter={c.woerter} top={CAPTION_TOP} />
          </Sequence>
        ))}
        <Sequence from={verdictFrom} durationInFrames={Math.max(1, durationInFrames - verdictFrom)} layout="none">
          <Verdict
            sieger={props.endA >= props.endB ? props.tickerA : props.tickerB}
            farbe={props.endA >= props.endB ? props.farbeA : props.farbeB}
            endA={props.endA}
            endB={props.endB}
            tickerA={props.tickerA}
            tickerB={props.tickerB}
          />
        </Sequence>
        <Koernung />
      </AbsoluteFill>
      <Ton
        musicSrc={props.musicSrc}
        musicGain={props.musicGain}
        voiceSrc={props.voiceSrc}
        stimmeTempo={props.stimmeTempo}
        dauer={durationInFrames}
        stimmeFrames={timeline.stimmeFrames}
      />
    </AbsoluteFill>
  )
}

function gapAmFrame(props: StockRaceProps, frame: number, takt: StockRaceChartTakt): string {
  const { a, b } = spitze(props.punkte, frame, props.eventIndex, takt)
  return gapText(props.tickerA, a, props.tickerB, b)
}

function gapFarbe(props: StockRaceProps, frame: number, takt: StockRaceChartTakt): string {
  const { a, b } = spitze(props.punkte, frame, props.eventIndex, takt)
  return a >= b ? props.farbeA : props.farbeB
}

function spitze(
  punkte: StockRaceProps['punkte'],
  frame: number,
  eventIndex: number,
  takt: StockRaceChartTakt,
): { a: number; b: number; index: number } {
  if (punkte.length < 2) return { a: punkte[0]?.a ?? 10_000, b: punkte[0]?.b ?? 10_000, index: 0 }
  const pos = chartIndex(frame, punkte.length, eventIndex, takt)
  const i = Math.min(punkte.length - 2, Math.floor(pos))
  const f = Math.min(1, Math.max(0, pos - i))
  const links = punkte[i]!
  const rechts = punkte[i + 1]!
  return {
    a: links.a + (rechts.a - links.a) * f,
    b: links.b + (rechts.b - links.b) * f,
    index: pos,
  }
}

function Kopf({
  fortschritt,
  logoA,
  logoB,
}: {
  fortschritt: number
  logoA: string | null
  logoB: string | null
}) {
  return (
    <>
      <div style={{ position: 'absolute', top: BAR_TOP, left: 0, right: 0, height: 8, background: 'rgba(243,241,236,0.1)' }}>
        <div style={{ width: `${Math.min(1, fortschritt) * 100}%`, height: '100%', background: '#F5A623' }} />
      </div>
      <div
        style={{
          position: 'absolute',
          top: HEADER_TOP,
          left: SAFE_X,
          right: SAFE_X,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontFamily: MONO,
          fontSize: 28,
          letterSpacing: 4,
          fontWeight: 700,
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ width: 14, height: 14, borderRadius: 7, background: '#F5A623' }} />
          STOCK RACE
        </span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <MiniLogo url={logoA} />
          <MiniLogo url={logoB} />
        </span>
      </div>
    </>
  )
}

function MiniLogo({ url }: { url: string | null }) {
  if (!url) return null
  return <Img src={logoSrc(url)} style={{ width: 40, height: 40, objectFit: 'contain', borderRadius: 8, background: '#FFFFFF', padding: 3 }} />
}

function SplitHeader(props: {
  nameA: string
  nameB: string
  tickerA: string
  tickerB: string
  logoA: string | null
  logoB: string | null
  farbeA: string
  farbeB: string
  label: string
  einsatz: number
}) {
  return (
    <div style={{ position: 'absolute', top: SPLIT_TOP, left: SAFE_X, right: SAFE_X }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Firma logo={props.logoA} ticker={props.tickerA} name={props.nameA} farbe={props.farbeA} />
        <div style={{ fontFamily: MONO, fontSize: 28, letterSpacing: 4, color: MUTED }}>VS</div>
        <Firma logo={props.logoB} ticker={props.tickerB} name={props.nameB} farbe={props.farbeB} rechts />
      </div>
      <div style={{ marginTop: 18, textAlign: 'center', fontFamily: MONO, fontSize: 26, letterSpacing: 1.5, color: MUTED }}>
        {usdKurz(props.einsatz)} invested · {props.label}
      </div>
    </div>
  )
}

function Firma({
  logo,
  ticker,
  name,
  farbe,
  rechts,
}: {
  logo: string | null
  ticker: string
  name: string
  farbe: string
  rechts?: boolean
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexDirection: rechts ? 'row-reverse' : 'row', textAlign: rechts ? 'right' : 'left' }}>
      {logo ? (
        <Img src={logoSrc(logo)} style={{ width: 64, height: 64, objectFit: 'contain', borderRadius: 14, background: '#FFFFFF', padding: 5 }} />
      ) : (
        <div style={{ width: 64, height: 64, borderRadius: 14, background: 'rgba(255,255,255,0.08)' }} />
      )}
      <div>
        <div style={{ fontSize: 36, fontWeight: 800, letterSpacing: -1, color: farbe }}>${ticker}</div>
        <div style={{ fontFamily: SANS, fontSize: 22, color: MUTED }}>{name}</div>
      </div>
    </div>
  )
}

function RennChart({
  punkte,
  farbeA,
  farbeB,
  tickerA,
  tickerB,
  eventIndex,
  takt,
  einsatz,
}: {
  punkte: StockRaceProps['punkte']
  farbeA: string
  farbeB: string
  tickerA: string
  tickerB: string
  eventIndex: number
  takt: StockRaceChartTakt
  einsatz: number
}) {
  const frame = useCurrentFrame()
  const n = punkte.length
  if (n < 2) return null
  const X0 = PLOT_LINKS
  const X1 = PLOT_RECHTS
  const Y0 = CHART_TOP
  const Y1 = CHART_BOTTOM
  const werte = punkte.flatMap((p) => [p.a, p.b, einsatz])
  const max = Math.max(...werte) * 1.06
  const min = Math.min(...werte, einsatz) * 0.94
  const x = (i: number) => X0 + ((X1 - X0) * i) / (n - 1)
  const y = (v: number) => Y1 - ((Y1 - Y0) * (v - min)) / Math.max(1, max - min)
  const pos = spitze(punkte, frame, eventIndex, takt).index
  const pfad = (key: 'a' | 'b') => {
    const last = Math.min(n - 2, Math.floor(pos))
    const frac = Math.min(1, Math.max(0, pos - last))
    let d = ''
    for (let i = 0; i <= last; i++) d += `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(punkte[i]![key]).toFixed(1)}`
    const x2 = x(last) + (x(last + 1) - x(last)) * frac
    const y2 = y(punkte[last]![key]) + (y(punkte[last + 1]![key]) - y(punkte[last]![key])) * frac
    return { d: `${d}L${x2.toFixed(1)},${y2.toFixed(1)}`, x: x2, y: y2, wert: punkte[last]![key] + (punkte[last + 1]![key] - punkte[last]![key]) * frac }
  }
  const a = pfad('a')
  const b = pfad('b')
  const stufen = yStufen(min, max, einsatz)
  const jahre = jahresMarken(punkte, x)
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0 }}>
        {stufen.map((v) => (
          <g key={v}>
            <line x1={X0} x2={X1} y1={y(v)} y2={y(v)} stroke={v === einsatz ? 'rgba(243,241,236,0.38)' : 'rgba(243,241,236,0.14)'} strokeDasharray={v === einsatz ? '7 8' : '0'} strokeWidth={v === einsatz ? 2 : 1} />
            <text x={X0 - 16} y={y(v) + 8} fill="#F3F1EC" fontFamily={MONO} fontSize={26} textAnchor="end">
              {achseGeld(v)}
            </text>
          </g>
        ))}
        <path d={a.d} fill="none" stroke="#0A0A0A" strokeWidth={14} strokeLinejoin="round" strokeLinecap="round" />
        <path d={b.d} fill="none" stroke="#0A0A0A" strokeWidth={14} strokeLinejoin="round" strokeLinecap="round" />
        <path d={a.d} fill="none" stroke={farbeA} strokeWidth={8} strokeLinejoin="round" strokeLinecap="round" />
        <path d={b.d} fill="none" stroke={farbeB} strokeWidth={8} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={a.x} cy={a.y} r={11} fill={farbeA} stroke="#0A0A0A" strokeWidth={3} />
        <circle cx={b.x} cy={b.y} r={11} fill={farbeB} stroke="#0A0A0A" strokeWidth={3} />
        {jahre.map((m, i) => (
          <text
            key={`${m.jahr}-${i}`}
            x={m.x}
            y={Y1 + 40}
            fill="#F3F1EC"
            fontFamily={MONO}
            fontSize={26}
            textAnchor={i === 0 ? 'start' : i === jahre.length - 1 ? 'end' : 'middle'}
          >
            {m.jahr}
          </text>
        ))}
      </svg>
      <Tip ticker={tickerA} wert={a.wert} farbe={farbeA} x={spitzenX(a.x, X0, X1)} y={spitzenY(a.y, b.y, true)} einsatz={einsatz} />
      <Tip ticker={tickerB} wert={b.wert} farbe={farbeB} x={spitzenX(b.x, X0, X1)} y={spitzenY(b.y, a.y, false)} einsatz={einsatz} />
    </div>
  )
}

function yStufen(min: number, max: number, einsatz: number): number[] {
  const spanne = Math.max(1, max - min)
  const roh = spanne / 4
  const potenz = Math.pow(10, Math.floor(Math.log10(roh)))
  const schritt = [1, 2, 2.5, 5, 10].map((s) => s * potenz).find((s) => s >= roh * 0.9) ?? roh
  const out: number[] = []
  for (let v = Math.ceil(min / schritt) * schritt; v <= max + schritt * 0.01 && out.length < 5; v += schritt) {
    if (v >= min - schritt * 0.05 && v <= max) out.push(Math.round(v))
  }
  if (!out.some((v) => Math.abs(v - einsatz) < schritt * 0.35)) out.push(einsatz)
  return out.sort((a, b) => a - b)
}

function achseGeld(v: number): string {
  const abs = Math.abs(v)
  if (abs >= 1000) {
    const k = v / 1000
    const text = Math.abs(k - Math.round(k)) < 0.05 ? String(Math.round(k)) : (Math.round(k * 10) / 10).toFixed(1)
    return `$${text}k`
  }
  return usdKurz(v)
}

function jahresMarken(punkte: StockRaceProps['punkte'], x: (i: number) => number): { jahr: string; x: number }[] {
  const erste = Number(punkte[0]!.d.slice(0, 4))
  const letzte = Number(punkte[punkte.length - 1]!.d.slice(0, 4))
  const schritt = letzte - erste > 8 ? 2 : 1
  const roh: { i: number; jahr: string }[] = []
  let gesehen = ''
  for (let i = 0; i < punkte.length; i++) {
    const jahr = punkte[i]!.d.slice(0, 4)
    if (jahr === gesehen) continue
    gesehen = jahr
    if ((Number(jahr) - erste) % schritt === 0) roh.push({ i, jahr })
  }
  const ende = punkte.length - 1
  const endJahr = punkte[ende]!.d.slice(0, 4)
  if (!roh.some((m) => m.jahr === endJahr)) roh.push({ i: ende, jahr: endJahr })
  const sichtbar: { jahr: string; x: number }[] = []
  for (const m of roh) {
    const px = x(m.i)
    const vorher = sichtbar[sichtbar.length - 1]
    const istEnde = m.i === ende
    if (vorher && px - vorher.x < 84) {
      if (istEnde) sichtbar.pop()
      else continue
    }
    sichtbar.push({ jahr: m.jahr, x: px })
  }
  return sichtbar
}

function spitzenX(x: number, x0: number, x1: number): number {
  if (x > x1 - 200) return Math.max(x0, x - 200)
  return Math.min(x + 16, x1 - 180)
}

function spitzenY(y: number, andere: number, obenBevorzugt: boolean): number {
  const oben = CHART_TOP + 8
  const unten = CHART_BOTTOM - 108
  let top = Math.min(Math.max(y - 52, oben), unten)
  if (Math.abs(y - andere) < 108) top = obenBevorzugt ? Math.max(oben, top - 96) : Math.min(unten, top + 96)
  return Math.min(Math.max(top, oben), unten)
}

function Tip({ ticker, wert, farbe, x, y, einsatz }: { ticker: string; wert: number; farbe: string; x: number; y: number; einsatz: number }) {
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        fontFamily: MONO,
        color: farbe,
        textAlign: 'left',
      }}
    >
      <div style={{ fontSize: 28, fontWeight: 700 }}>{usdKurz(wert)}</div>
      <div style={{ fontSize: 22, color: TEXT }}>{pctKurz((wert / einsatz - 1) * 100)}</div>
      <div style={{ fontSize: 18, letterSpacing: 1, color: MUTED }}>${ticker}</div>
    </div>
  )
}

function GapPill({ text, farbe, top }: { text: string; farbe: string; top: number }) {
  return (
    <div style={{ position: 'absolute', top, left: SAFE_X, right: SAFE_X, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
      <div
        style={{
          borderRadius: 999,
          background: 'rgba(11, 11, 11, 0.9)',
          border: '1px solid rgba(255, 255, 255, 0.22)',
          boxShadow: '0 8px 28px rgba(0,0,0,0.45)',
          padding: '14px 30px',
          fontFamily: MONO,
          fontSize: 32,
          letterSpacing: 1.2,
          fontVariantNumeric: 'tabular-nums',
          color: farbe,
        }}
      >
        {text}
      </div>
    </div>
  )
}

function aktivesWort(woerter: StockRaceCaptionWort[], frame: number): number {
  const treffer = woerter.findIndex((w) => frame >= w.start && frame < w.end)
  if (treffer >= 0) return treffer
  let last = 0
  for (let i = 0; i < woerter.length; i++) if (frame >= woerter[i]!.start) last = i
  return last
}

/** Gleiche Caption-Box wie MoatShort: zentriert, dunkel, weiß, aktives Wort gelb. */
function Caption({ text, woerter, top }: { text: string; woerter: StockRaceCaptionWort[]; top: number }) {
  const frame = useCurrentFrame()
  const aktiv = aktivesWort(woerter, frame)
  return (
    <div
      style={{
        position: 'absolute',
        top,
        left: SAFE_X,
        right: SAFE_X,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
      }}
    >
      <div style={{ maxWidth: '100%', textAlign: 'center', background: 'rgba(0, 0, 0, 0.72)', padding: '10px 22px 16px', borderRadius: 18 }}>
        <span
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            columnGap: '0.32em',
            width: '100%',
            fontFamily: SANS,
            fontSize: CAPTION_SIZE,
            fontWeight: 800,
            letterSpacing: -0.5,
            lineHeight: CAPTION_LINE,
            textAlign: 'center',
          }}
        >
          {text
            .trim()
            .split(/\s+/)
            .map((w, i) => (
              <span key={i} style={{ color: i === aktiv ? STOCK_RACE_CAPTION_YELLOW : TEXT, lineHeight: CAPTION_LINE, paddingBottom: 8 }}>
                {w}
              </span>
            ))}
        </span>
      </div>
    </div>
  )
}

function Verdict({
  sieger,
  farbe,
  endA,
  endB,
  tickerA,
  tickerB,
}: {
  sieger: string
  farbe: string
  endA: number
  endB: number
  tickerA: string
  tickerB: string
}) {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const stempel = spring({ frame, fps, config: { damping: 12, mass: 0.45, stiffness: 220 } })
  const aufprall = Math.max(0, 1 - Math.abs(frame - 9) / 4)
  const wackeln = aufprall * Math.sin(frame * 2.3) * 4
  const zeile = spring({ frame: frame - 12, fps, config: { damping: 16, mass: 0.55, stiffness: 140 } })
  return (
    <div style={{ position: 'absolute', top: BAND_TOP, left: SAFE_X, right: SAFE_X, textAlign: 'center', transform: `translateX(${wackeln}px)` }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
        <div style={{ transform: `scale(${interpolate(stempel, [0, 1], [1.18, 1])})` }}>
          <Pokal farbe={farbe} />
        </div>
        <div style={{ textAlign: 'left' }}>
          <div style={{ fontFamily: MONO, fontSize: 22, letterSpacing: 4, color: MUTED }}>WINNER</div>
          <div style={{ fontSize: 48, fontWeight: 900, letterSpacing: -1, color: farbe, lineHeight: 1 }}>${sieger}</div>
          <div style={{ marginTop: 8, fontFamily: MONO, fontSize: 26, fontWeight: 700 }}>
            {usdKurz(endA)} vs {usdKurz(endB)}
          </div>
          <div style={{ marginTop: 2, fontFamily: MONO, fontSize: 18, color: MUTED }}>
            ${tickerA} vs ${tickerB}
          </div>
        </div>
      </div>
      <div
        style={{
          marginTop: 14,
          display: 'inline-flex',
          opacity: interpolate(zeile, [0, 1], [0, 1]),
          padding: '8px 16px',
          borderRadius: 999,
          border: '1px solid #262626',
          background: 'rgba(10, 10, 10, 0.9)',
          fontFamily: MONO,
          fontSize: 20,
          letterSpacing: 1.4,
          textTransform: 'uppercase',
          color: '#E5E5E5',
        }}
      >
        •• Subscribe for daily stock races
      </div>
    </div>
  )
}

function Pokal({ farbe }: { farbe: string }) {
  return (
    <svg width={92} height={92} viewBox="0 0 92 92" aria-hidden>
      <path d="M24 14h44v24c0 14-9 24-22 24S24 52 24 38V14z" fill={farbe} />
      <path d="M24 20H12c0 14 6 20 14 20" fill="none" stroke={farbe} strokeWidth={6} strokeLinecap="round" />
      <path d="M68 20h12c0 14-6 20-14 20" fill="none" stroke={farbe} strokeWidth={6} strokeLinecap="round" />
      <path d="M40 62h12v8H40z" fill={farbe} />
      <path d="M28 70h36v8H28z" fill={farbe} />
      <path d="M46 28l3 7h7l-6 4 2 7-6-4-6 4 2-7-6-4h7z" fill="#0A0A0A" />
    </svg>
  )
}

function Ton({
  musicSrc,
  musicGain,
  voiceSrc,
  stimmeTempo,
  dauer,
  stimmeFrames,
}: {
  musicSrc: string | null
  musicGain: number
  voiceSrc: string | null
  stimmeTempo: number
  dauer: number
  stimmeFrames: number | null
}) {
  const pegel = Math.max(MUSIK_MIN, Math.min(MUSIK_MAX, musicGain || 0.15))
  const stimmeBis = Math.max(1, Math.min(dauer, stimmeFrames ?? dauer))
  const tempo = Math.max(1, stimmeTempo || 1)
  return (
    <>
      {musicSrc ? (
        <Sequence durationInFrames={dauer} layout="none">
          <Audio src={audioSrc(musicSrc)} volume={(f) => musikPegel(f, dauer, pegel)} />
        </Sequence>
      ) : null}
      {voiceSrc ? (
        <Sequence durationInFrames={stimmeBis} layout="none">
          <Audio src={audioSrc(voiceSrc)} volume={1} playbackRate={tempo} preservePitch />
        </Sequence>
      ) : null}
    </>
  )
}

function HintergrundBild({ src, dauer }: { src: string; dauer: number }) {
  const frame = useCurrentFrame()
  const zoom = interpolate(frame, [0, Math.max(1, dauer - 1)], [1, 1.06], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  const zone = Math.round(STOCK_RACE_HEIGHT * 0.38)
  return (
    <AbsoluteFill style={{ zIndex: 0, pointerEvents: 'none', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: zone, overflow: 'hidden' }}>
        <Img
          src={logoSrc(src)}
          style={{
            position: 'absolute',
            inset: -8,
            width: 'calc(100% + 16px)',
            height: 'calc(100% + 16px)',
            objectFit: 'cover',
            opacity: 0.22,
            transform: `scale(${zoom})`,
          }}
        />
        <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '42%', background: 'linear-gradient(to bottom, #0A0A0A 0%, rgba(10,10,10,0.72) 45%, rgba(10,10,10,0) 100%)' }} />
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '28%', background: 'linear-gradient(to bottom, rgba(10,10,10,0) 0%, rgba(10,10,10,0.55) 55%, #0A0A0A 100%)' }} />
      </div>
    </AbsoluteFill>
  )
}

function Koernung() {
  const frame = useCurrentFrame()
  const { durationInFrames } = useVideoConfig()
  const amJoin = frame < 2 || frame >= durationInFrames - 2
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 42%, rgba(0,0,0,0) 42%, rgba(0,0,0,0.62) 100%)' }} />
      <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0, opacity: 0.07, mixBlendMode: 'overlay' }}>
        <filter id="stock-race-korn">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={amJoin ? 0 : Math.floor(frame / 2) % 6} stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#stock-race-korn)" />
      </svg>
    </AbsoluteFill>
  )
}
