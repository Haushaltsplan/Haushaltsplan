/** Long-Form-Aktienanalyse 16:9: Szenenblöcke, satzweise Stimme, Musik mit Ducking, Abo-Einblendung. */
import { Audio } from '@remotion/media'
import { useEffect, useMemo } from 'react'
import { AbsoluteFill, Easing, Sequence, interpolate, prefetch, useCurrentFrame } from 'remotion'
import { Hintergrund, Korn, easeOut, oeffentlichSrc, type SzeneProps } from './long-bausteine'
import { berechneMusikDuckingVolumen, bereinigeFirmenname, planeMusikSegmente } from '../../lib/youtube/longform/longform-sync'
import { LONG_MUSIK_FREI, LONG_MUSIK_UNTER_STIMME } from './long-look'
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

/** Satz beginnt, wenn der vorige zu Ende ist. Volle Lautstärke, kein Überlapp. */
function satzFenster(t: LongTimeline, i: number) {
  const z = t.saetze[i]!
  return { start: z.from, laenge: Math.max(1, z.dauer) }
}

function Ton({ p, t }: { p: AktienAnalyseProps; t: LongTimeline }) {
  const pegelNorm = p.musik.pegel > 0 ? (p.musik.pegel <= 2 ? p.musik.pegel * 100 : p.musik.pegel) : 50
  const basis = Math.max(0, pegelNorm) / 50
  const tempo = p.wiedergabeTempo === 1.1 ? 1.1 : 1
  const musikTeile = useMemo(() => {
    if (!p.musik.aktiv) return []
    const fallbackSrc = p.musik.tracks[0]?.src ?? '/youtube-music/know-myself.mp3'
    const abschnitteMitTrack = t.abschnitte.flatMap((a) => {
      const track = p.musik.tracks.find((x) => x.abschnittId === a.id) ?? p.musik.tracks[0]
      const src = track?.src || fallbackSrc
      return src ? [{ from: a.from, bis: a.bis, src, startSek: track?.startSek ?? 0 }] : []
    })
    return planeMusikSegmente({
      abschnitte: abschnitteMitTrack,
      totalFrames: t.durationInFrames,
      maxDauerFrames: 5400,
      crossfadeFrames: 15,
    })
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
        <Sequence key={`${m.src}-${k}`} from={m.von} durationInFrames={Math.max(1, m.bis - m.von)} layout="none">
          <Audio
            src={oeffentlichSrc(m.src)}
            loop
            playbackRate={tempo}
            preservePitch={tempo !== 1}
            trimBefore={m.start > 0 ? Math.round(m.start * 30) : undefined}
            volume={(f) =>
              berechneMusikDuckingVolumen({
                frame: f + m.von,
                sprechen: t.sprechen,
                von: m.von,
                bis: m.bis,
                basis,
                unterStimme: LONG_MUSIK_UNTER_STIMME,
                frei: LONG_MUSIK_FREI,
                fadeFrames: 15,
              })
            }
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
