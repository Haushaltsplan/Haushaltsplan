/** Sätze mit Audio-Dauern → Frames, Szenenblöcke, Zwischentitel, Sprechpausen, Abo-Einblendung. */
import { enthaeltAboAufruf } from '../../lib/youtube/longform/longform-storytelling-regeln'
import { LONGFORM_ABSCHNITTE, type LongformAbschnittId } from '../../lib/youtube/longform/longform-types'
import { LONG_FPS, type AktienAnalyseProps, type LongSatzProps } from './long-types'

export type LongFamilie = 'hook' | 'chart' | 'moat' | 'bild' | 'titel' | 'reihe' | 'karte' | 'kapitel'

export type LongSatzZeit = {
  index: number
  from: number
  /** Frames mit Stimme. */
  dauer: number
  betonungFrame: number | null
  /** Absolute Frames der gesprochenen Wörter. */
  woerter: { text: string; from: number; bis: number }[]
}

export type LongBlock = {
  familie: LongFamilie
  abschnittId: LongformAbschnittId
  from: number
  dauer: number
  saetze: number[]
}

export type LongBumper = { abschnittId: LongformAbschnittId; from: number; dauer: number; nummer: number }

export type LongTimeline = {
  durationInFrames: number
  saetze: LongSatzZeit[]
  bloecke: LongBlock[]
  bumper: LongBumper[]
  abschnitte: { id: LongformAbschnittId; from: number; bis: number }[]
  sprechen: [number, number][]
  abos: { from: number; dauer: number }[]
  silentBanner: { from: number; dauer: number; nextChapterLabel?: string; spokenBridge?: boolean } | null
  ch06Banner?: { from: number; dauer: number; nextChapterLabel?: string; spokenBridge?: boolean } | null
  disclosure: { from: number; dauer: number } | null
}

/** 7 Kapitel gemäß GEMINI.md (ohne Hook). Legacy-IDs `risiken`/`scorecard` mappen sauber auf Kapitel 7. */
export const LONG_KAPITEL_REIHE: readonly LongformAbschnittId[] = [
  'chart10k',
  'geschaeft',
  'burggraben',
  'zahlen',
  'inhaber',
  'bewertung',
  'fazit',
]

function kapitelNummer(id: LongformAbschnittId): number {
  if (id === 'risiken' || id === 'scorecard') return 7
  const i = LONG_KAPITEL_REIHE.indexOf(id)
  return i < 0 ? 1 : i + 1
}

/** Wenig Luft vor dem ersten Wort — Cold Open soll sofort sitzen. */
const VORLAUF = 3
/** Keine Extra-Pause. Die Kapitelkarte ist die einzige Lücke. */
const LUECKE = 0
/** Kapitelkarte 1,1 Sekunden (nur Kap. 2–7; Kap. 1 startet direkt bei Frame 0 für Browse-Autoplay). */
const BUMPER = 33
export const LONG_ABSPANN = 15
export const LONG_ABO_DAUER = 150
export const LONG_DISCLAIMER_PAUSE = 18 // 0,6s dramatische Pause nach letztem Fazit-Satz vor Disclaimer

export function familieVon(s: LongSatzProps): LongFamilie {
  const sz = s.visual.szene
  if (sz.startsWith('hook_')) return 'hook'
  if (sz.startsWith('chart_')) return 'chart'
  if (sz.startsWith('moat_')) return 'moat'
  if (sz === 'zahl_reihe') return 'reihe'
  if (sz === 'inhaber_anteile' || sz === 'bewertung_zahl' || sz === 'risiko_karte' || sz === 'scorecard_spalten' || sz === 'fazit_antwort') return 'kapitel'
  if (sz === 'titel_karte') return 'titel'
  if (sz === 'abo_karte') return s.abschnittId === 'burggraben' ? 'moat' : 'karte'
  if (sz === 'disclaimer' || sz === 'schluss') return 'karte'
  return 'bild'
}

export function geschaetzteDauerMs(text: string): number {
  const woerter = text.trim().split(/\s+/).filter(Boolean).length
  // ~155 WPM + knappes Polster — näher an ElevenLabs-Tempo, weniger Fake-Pause in der Vorschau.
  return Math.round((woerter / 2.6) * 1000 + 180)
}

const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9$%.]/g, '')

function betonungInFrames(s: LongSatzProps, dauer: number): number | null {
  const b = s.visual.betonung?.trim()
  if (!b) return null
  const erster = b.split(/\s+/)[0] ?? ''
  const ziel = norm(erster)
  if (!ziel) return null
  if (s.woerter.length) {
    // Wenn Betonung z. B. "7.4%" oder "55.7%" ist, spricht ElevenLabs ["7", "point", "4", "percent"]
    const decMatch = /^(\d+)\.(\d+)/.exec(erster.replace(/[$€£,+-]/g, ''))
    if (decMatch) {
      const whole = decMatch[1]!
      const dec = decMatch[2]!
      for (let k = 0; k < s.woerter.length; k++) {
        const w0 = norm(s.woerter[k]!.text)
        const w1 = norm(s.woerter[k + 1]?.text ?? '')
        const w2 = norm(s.woerter[k + 2]?.text ?? '')
        if (w0 === whole && w1 === 'point' && w2.startsWith(dec)) {
          return Math.round((s.woerter[k]!.startMs / 1000) * LONG_FPS)
        }
      }
      const wWhole = s.woerter.find((x) => norm(x.text) === whole)
      if (wWhole) return Math.round((wWhole.startMs / 1000) * LONG_FPS)
    }
    const w = s.woerter.find((x) => norm(x.text).startsWith(ziel))
    return w ? Math.round((w.startMs / 1000) * LONG_FPS) : null
  }
  const i = s.text.toLowerCase().indexOf(b.toLowerCase())
  return i < 0 ? null : Math.round((i / Math.max(1, s.text.length)) * dauer)
}

export function berechneLongTimeline(p: AktienAnalyseProps): LongTimeline {
  const saetze: LongSatzZeit[] = []
  const bumper: LongBumper[] = []
  const abschnitte: LongTimeline['abschnitte'] = []
  const sprechen: [number, number][] = []
  let f = VORLAUF
  let aktuell: LongformAbschnittId | null = null

  p.saetze.forEach((s, index) => {
    if (s.abschnittId !== aktuell) {
      if (abschnitte.length) abschnitte[abschnitte.length - 1]!.bis = f
      aktuell = s.abschnittId
      if (s.abschnittId !== 'hook') {
        const isFirstFullIntro = abschnitte.length === 0 && p.filmStartFrame == null && kapitelNummer(s.abschnittId) === 1
        if (!isFirstFullIntro) {
          bumper.push({ abschnittId: s.abschnittId, from: f, dauer: BUMPER, nummer: kapitelNummer(s.abschnittId) })
          abschnitte.push({ id: s.abschnittId, from: f, bis: f })
          f += BUMPER
        } else {
          abschnitte.push({ id: s.abschnittId, from: 0, bis: f })
        }
      } else {
        abschnitte.push({ id: s.abschnittId, from: 0, bis: f })
      }
    }
    const dauer = satzDauerFrames(s)
    const bf = betonungInFrames(s, dauer)
    saetze.push({
      index,
      from: f,
      dauer,
      betonungFrame: bf != null ? f + bf : null,
      woerter: s.woerter.map((w) => ({
        text: w.text,
        from: f + Math.round((w.startMs / 1000) * LONG_FPS),
        bis: f + Math.max(Math.round((w.startMs / 1000) * LONG_FPS) + 1, Math.round((w.endMs / 1000) * LONG_FPS)),
      })),
    })
    sprechen.push([f, f + dauer])
    const naechster = p.saetze[index + 1]
    const disclaimerPause = naechster && naechster.visual.szene === 'disclaimer' && s.visual.szene !== 'disclaimer' ? LONG_DISCLAIMER_PAUSE : 0
    f += dauer + disclaimerPause + (naechster && naechster.abschnittId === s.abschnittId ? 0 : LUECKE)
  })
  const letzterSatz = saetze[saetze.length - 1]
  const letztesWortEnde = letzterSatz?.woerter.length ? Math.max(...letzterSatz.woerter.map((w) => w.bis)) : null
  const sprachEnde = letztesWortEnde != null ? Math.min(f, letztesWortEnde) : f
  if (abschnitte.length) abschnitte[abschnitte.length - 1]!.bis = sprachEnde
  const disclosure = null
  const durationInFrames = Math.max(LONG_FPS * 3, sprachEnde + LONG_ABSPANN)

  const bloecke: LongBlock[] = []
  for (const z of saetze) {
    const s = p.saetze[z.index]!
    const fam = familieVon(s)
    const letzter = bloecke[bloecke.length - 1]
    const vorher = letzter ? p.saetze[letzter.saetze[letzter.saetze.length - 1]!]! : null
    const moatBruch =
      fam === 'moat' &&
      vorher != null &&
      (vorher.visual.szene !== s.visual.szene ||
        (s.visual.szene === 'moat_pfeiler' && (vorher.visual.fokus ?? '') !== (s.visual.fokus ?? '')))
    const gleich =
      letzter &&
      letzter.familie === fam &&
      letzter.abschnittId === s.abschnittId &&
      !moatBruch &&
      fam !== 'titel' &&
      (fam !== 'bild' || (vorher?.bildUrl ?? null) === (s.bildUrl ?? null))
    if (gleich) {
      letzter.saetze.push(z.index)
    } else {
      bloecke.push({ familie: fam, abschnittId: s.abschnittId, from: z.from, dauer: 0, saetze: [z.index] })
    }
  }
  bloecke.forEach((b, i) => {
    const naechster = bloecke[i + 1]
    const ende = naechster
      ? (bumper.find((x) => x.from >= b.from && x.from < naechster.from)?.from ?? naechster.from)
      : durationInFrames
    b.dauer = Math.max(1, ende - b.from)
  })
  // Kapitelkarte ab Frame 0; Stimme und Szene starten danach. Ohne Karte beginnt der Block bei 0.
  if (bloecke[0]) {
    const fuehrend = bumper.filter((b) => b.from <= bloecke[0]!.from).sort((a, b) => a.from - b.from)[0]
    if (fuehrend) {
      const versatz = fuehrend.from
      fuehrend.from = 0
      fuehrend.dauer += versatz
    } else {
      bloecke[0].dauer += bloecke[0].from
      bloecke[0].from = 0
    }
  }

  const abos = saetze
    .filter((z) => p.saetze[z.index]?.visual.szene === 'abo_karte')
    .map((z) => ({ from: z.from, dauer: z.dauer }))

  const targetBannerFrame = 390 * LONG_FPS // 06:30 Fallback für Legacy-Projekte ohne gesprochenen Mid-Roll-Übergang
  let silentBanner: LongTimeline['silentBanner'] = null
  const moatAboSatz = saetze.find((z) => {
    const s = p.saetze[z.index]
    if (!s || s.abschnittId !== 'burggraben') return false
    return s.visual.szene === 'abo_karte' || enthaeltAboAufruf(s.text)
  })
  if (moatAboSatz) {
    const from = Math.max(0, moatAboSatz.from - 6)
    const dauer = Math.min(Math.max(LONG_ABO_DAUER, Math.min(200, moatAboSatz.dauer + 12)), Math.max(LONG_FPS * 3, durationInFrames - from))
    if (dauer >= LONG_FPS * 2) {
      silentBanner = { from, dauer, nextChapterLabel: 'UP NEXT · 04 THE CASH MACHINE', spokenBridge: true }
    }
  } else if (p.filmStartFrame == null) {
    if (durationInFrames >= LONG_FPS * 90) {
      const bannerFrom =
        durationInFrames > targetBannerFrame + LONG_ABO_DAUER + 90
          ? targetBannerFrame
          : Math.max(LONG_FPS * 10, Math.round(durationInFrames * 0.43))
      silentBanner = { from: bannerFrom, dauer: LONG_ABO_DAUER }
    }
  } else if (p.filmStartFrame >= 0) {
    const rel = targetBannerFrame - p.filmStartFrame
    if (rel >= 0 && rel + LONG_ABO_DAUER <= durationInFrames) {
      silentBanner = { from: rel, dauer: LONG_ABO_DAUER }
    }
  }

  let ch06Banner: LongTimeline['ch06Banner'] = null
  const valAbs = abschnitte.find((a) => a.id === 'bewertung')
  const hasMoatAbs = abschnitte.some((a) => a.id === 'burggraben')
  if (valAbs && hasMoatAbs && p.filmStartFrame == null && valAbs.bis - valAbs.from >= LONG_FPS * 12) {
    const startCandidate = valAbs.from + LONG_FPS * 3
    const overlapsSilent =
      silentBanner != null &&
      startCandidate < silentBanner.from + silentBanner.dauer + LONG_FPS * 10 &&
      startCandidate + LONG_ABO_DAUER > silentBanner.from - LONG_FPS * 10
    if (!overlapsSilent && startCandidate + LONG_ABO_DAUER <= durationInFrames) {
      ch06Banner = {
        from: startCandidate,
        dauer: LONG_ABO_DAUER,
        nextChapterLabel: 'VALUATION & BUY ZONE · SUBSCRIBE',
        spokenBridge: false,
      }
    }
  }

  return { durationInFrames, saetze, bloecke, bumper, abschnitte, sprechen, abos, silentBanner, ch06Banner, disclosure }
}

/** Volle Datei, wenn die Länge bekannt ist. Alte Takes enden am letzten Wort und bekommen den Ausklang dazu. */
function satzDauerFrames(s: LongSatzProps): number {
  const ms = s.dauerMs > 0 ? s.dauerMs : geschaetzteDauerMs(s.text)
  const letztesEnde = s.woerter.reduce((m, w) => Math.max(m, w.endMs), 0)
  const abgeschnitten = Boolean(s.audioUrl) && letztesEnde > 0 && ms <= letztesEnde + 90
  const mindest = s.visual.szene === 'abo_karte' ? (LONG_ABO_DAUER / LONG_FPS) * 1000 : 0
  const gesamt = Math.max(abgeschnitten ? letztesEnde + 280 : ms, mindest)
  return Math.max(18, Math.ceil((gesamt / 1000) * LONG_FPS))
}
