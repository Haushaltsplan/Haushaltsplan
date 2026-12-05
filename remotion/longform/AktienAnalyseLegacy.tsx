/** Long-Form-Aktienanalyse 16:9: Szenenblöcke, satzweise Stimme, Musik mit Ducking, Abo-Einblendung. */
import { Audio } from '@remotion/media'
import { useEffect, useMemo } from 'react'
import { AbsoluteFill, Easing, Sequence, interpolate, prefetch, useCurrentFrame } from 'remotion'
import { Hintergrund, Korn, easeOut, oeffentlichSrc, type SzeneProps } from './long-bausteine'
import { bereinigeFirmenname } from '../../lib/youtube/longform/longform-sync'
import { LONG_MUSIK_UNTER_STIMME } from './long-look'
import { berechneLongTimeline, LONG_KAPITEL_REIHE, type LongBlock, type LongFamilie, type LongTimeline } from './long-timeline'
import type { AktienAnalyseProps } from './long-types'
import { SilentSubscribeBanner } from './v2/SilentSubscribeBanner'
import { LongBild, LongBumper, LongTitelKarte } from './LongBild'
import { LongKapitel } from './LongKapitel'
import { LongChart } from './LongChart'
import { LongEnde } from './LongEnde'
import { LongHook } from './LongHook'
import { LongJahresChart } from './LongJahresChart'
import { LongMoat } from './LongMoat'

function KornAbSekunde() {
  const frame = useCurrentFrame()
  if (frame < 90) return null
  return <Korn />
}

function Szene(sp: SzeneProps) {
  switch (sp.block.familie) {
    case 'hook':
      return <LongHook {...sp} />
    case 'chart':
      return <LongChart {...sp} />
    case 'moat':
      return <LongMoat {...sp} />
    case 'reihe':
      return <LongJahresChart {...sp} />
    case 'kapitel':
      return <LongKapitel {...sp} />
    case 'titel':
      return <LongTitelKarte {...sp} />
    case 'karte':
      return <LongEnde {...sp} />
    default:
      return <LongBild {...sp} />
  }
}

/** Fotos tragen ihre Fahrt selbst. Charts, Jahreslinien und Karten bleiben stehen. */
function Kamera({ children }: { children: React.ReactNode }) {
  return <AbsoluteFill>{children}</AbsoluteFill>
}

const SCHNITT = 5

function bildOderHook(f: LongFamilie): boolean {
  return f === 'bild' || f === 'hook'
}

function grafikFamilie(f: LongFamilie): boolean {
  return f === 'chart' || f === 'reihe' || f === 'moat' || f === 'kapitel'
}

function weicherSchnitt(a: LongFamilie, b: LongFamilie): boolean {
  return (bildOderHook(a) && (bildOderHook(b) || grafikFamilie(b))) || (grafikFamilie(a) && bildOderHook(b))
}

function szeneBei(p: AktienAnalyseProps, t: LongTimeline, frame: number): string | null {
  for (const z of t.saetze) {
    if (frame >= z.from && frame < z.from + z.dauer) return p.saetze[z.index]?.visual.szene ?? null
  }
  return null
}

function musikZiel(p: AktienAnalyseProps, t: LongTimeline, frame: number): number {
  if (t.bumper.some((b) => frame >= b.from && frame < b.from + b.dauer)) return LONG_MUSIK_UNTER_STIMME
  const szene = szeneBei(p, t, frame)
  if (!szene) return 0
  if (szene.startsWith('hook_') || szene === 'bild' || szene === 'abo_karte' || szene === 'schluss') return LONG_MUSIK_UNTER_STIMME
  // Erklärkapitel: leises Bett unter der Stimme, nicht tote Stille nach dem Bumper.
  if (szene.startsWith('moat_') || szene.startsWith('chart_') || szene === 'zahl_reihe' || szene === 'fazit_antwort') {
    return LONG_MUSIK_UNTER_STIMME
  }
  return LONG_MUSIK_UNTER_STIMME * 0.7
}

function musikVolumen(f: number, p: AktienAnalyseProps, t: LongTimeline, basis: number, von: number, bis: number): number {
  const jetzt = musikZiel(p, t, f)
  const satz = t.saetze.find((z) => f >= z.from && f < z.from + z.dauer)
  const vorher = satz ? t.saetze[t.saetze.indexOf(satz) - 1] : undefined
  const start = satz?.from ?? f
  const alt = vorher ? musikZiel(p, t, vorher.from) : 0
  const mischung = f - start >= 15 ? jetzt : alt + (jetzt - alt) * ((f - start) / 15)
  const kante = Math.min(1, (f - von) / 15, (bis - f) / 15)
  return Math.max(0, mischung * basis * Math.max(0, kante))
}

/** Satz beginnt, wenn der vorige zu Ende ist. Volle Lautstärke, kein Überlapp. */
function satzFenster(t: LongTimeline, i: number) {
  const z = t.saetze[i]!
  return { start: z.from, laenge: Math.max(1, z.dauer) }
}

function Ton({ p, t }: { p: AktienAnalyseProps; t: LongTimeline }) {
  const basis = Math.max(0, p.musik.pegel) / 50
  const tempo = p.wiedergabeTempo === 1.1 ? 1.1 : 1
  const musikTeile = useMemo(() => {
    if (!p.musik.aktiv) return []
    const teile: { src: string; von: number; bis: number; start: number }[] = []
    for (const a of t.abschnitte) {
      const track = p.musik.tracks.find((x) => x.abschnittId === a.id)
      if (!track) continue
      const letzter = teile[teile.length - 1]
      if (letzter && letzter.src === track.src && letzter.bis >= a.from - 2) letzter.bis = a.bis
      else teile.push({ src: track.src, von: Math.max(0, a.from - 10), bis: a.bis, start: track.startSek ?? 0 })
    }
    if (teile.length) teile[teile.length - 1]!.bis = t.durationInFrames
    return teile
  }, [p.musik, t])

  return (
    <>
      {p.saetze.map((s, i) => {
        const z = t.saetze[i]!
        if (!s.audioUrl) return null
        const fenster = satzFenster(t, i)
        return (
          <Sequence key={s.id} from={fenster.start} durationInFrames={fenster.laenge} premountFor={30} styleWhilePremounted={{ opacity: 0 }}>
            <Audio
              src={s.audioUrl}
              volume={1}
              playbackRate={tempo}
              preservePitch={tempo !== 1}
              disallowFallbackToHtml5Audio
            />
          </Sequence>
        )
      })}
      {musikTeile.map((m, k) => (
        <Sequence key={k} from={m.von} durationInFrames={Math.max(1, m.bis - m.von)} layout="none">
          <Audio
            src={oeffentlichSrc(m.src)}
            loop
            playbackRate={tempo}
            preservePitch={tempo !== 1}
            trimBefore={m.start > 0 ? Math.round(m.start * 30) : undefined}
            volume={(f) => musikVolumen(f + m.von, p, t, basis, m.von, m.bis)}
          />
        </Sequence>
      ))}
    </>
  )
}

function BlockBlende({ rein, raus, dauer, children }: { rein: boolean; raus: boolean; dauer: number; children: React.ReactNode }) {
  const frame = useCurrentFrame()
  const einblende = rein ? interpolate(frame, [0, SCHNITT], [0, 1], { easing: Easing.inOut(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 1
  const ausblende = raus
    ? interpolate(frame, [Math.max(0, dauer - SCHNITT), dauer], [1, 0], { easing: Easing.inOut(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    : 1
  return <AbsoluteFill style={{ opacity: Math.min(einblende, ausblende) }}>{children}</AbsoluteFill>
}

/** Während des laufenden Satzes das Foto des nächsten Bildsatzes dekodieren. */
function NaechstesBild({ p, t }: { p: AktienAnalyseProps; t: LongTimeline }) {
  const frame = useCurrentFrame()
  let url: string | null = null
  const jetzt = t.saetze.findIndex((z) => frame >= z.from && frame < z.from + z.dauer)
  for (let i = jetzt + 1; i < t.saetze.length; i++) {
    const kandidat = p.saetze[t.saetze[i]!.index]?.bildUrl
    if (kandidat) {
      url = kandidat
      break
    }
  }
  useEffect(() => {
    if (!url) return
    const job = prefetch(url)
    return () => job.free()
  }, [url])
  return null
}

export function AktienAnalyse(p: AktienAnalyseProps) {
  const bereinigt = useMemo(() => ({ ...p, firmenname: bereinigeFirmenname(p.firmenname) }), [p])
  const t = useMemo(() => berechneLongTimeline(bereinigt), [bereinigt])
  return (
    <AbsoluteFill style={{ background: '#0C0C0E' }}>
      <Hintergrund akzent={bereinigt.varianten.akzent} seed={bereinigt.varianten.kameraSeed} />
      <NaechstesBild p={bereinigt} t={t} />
      {t.bloecke.map((b: LongBlock, k) => {
        const vor = t.bloecke[k - 1]
        const nach = t.bloecke[k + 1]
        const rein = Boolean(vor && weicherSchnitt(vor.familie, b.familie))
        const raus = Boolean(nach && weicherSchnitt(b.familie, nach.familie))
        const from = Math.max(0, b.from - (rein ? SCHNITT : 0))
        const dauer = b.dauer + (rein ? SCHNITT : 0) + (raus ? SCHNITT : 0)
        return (
          <Sequence key={k} from={from} durationInFrames={Math.max(1, dauer)} premountFor={30} styleWhilePremounted={{ opacity: 0 }}>
            <BlockBlende rein={rein} raus={raus} dauer={dauer}>
              <Kamera>
                <Szene p={bereinigt} t={t} block={b} />
              </Kamera>
            </BlockBlende>
          </Sequence>
        )
      })}
      {t.bumper.map((b) => (
        <Sequence key={b.from} from={b.from} durationInFrames={b.dauer}>
          <LongBumper
            nummer={b.nummer}
            titel={bereinigt.abschnittTitel[b.abschnittId] ?? ''}
            akzent={bereinigt.varianten.akzent}
            gesamt={LONG_KAPITEL_REIHE.length}
            dauer={b.dauer}
          />
        </Sequence>
      ))}
      <KornAbSekunde />
      {t.silentBanner ? (
        <Sequence from={t.silentBanner.from} durationInFrames={t.silentBanner.dauer}>
          <SilentSubscribeBanner
            durationInFrames={t.silentBanner.dauer}
            kanalName={bereinigt.kanalName || 'DailyMoat'}
            kanalLogoUrl={null}
            accentColor={bereinigt.varianten.akzent}
          />
        </Sequence>
      ) : null}
      <Ton p={bereinigt} t={t} />
    </AbsoluteFill>
  )
}
