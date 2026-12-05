/**
 * Reine QA-, Keyframe-Auswahl-, Audio-Auswertungs- und Wochenplan-Parser-Logik.
 * Ohne `server-only`, damit UI, Worker und Unit-Tests sie gemeinsam nutzen.
 */
import type {
  AgentAudioMessung,
  AgentAudioQaBericht,
  AgentContentQaBericht,
  AgentQaBericht,
  AgentQaZeitpunkt,
  AgentStilleLuecke,
  AgentVideoTyp,
  AgentVisionQaBericht,
  WochenplanEingabeEintrag,
} from '@/lib/youtube/agent/types'
import { berechneLongTimeline } from '@/remotion/longform/long-timeline'
import { LONG_FPS, type AktienAnalyseProps } from '@/remotion/longform/long-types'
import { berechneMoatShortTimeline } from '@/remotion/moat-short-timeline'
import { MOAT_SHORT_FPS, type MoatShortProps } from '@/remotion/moat-short-types'
import { berechneStockRaceTimeline } from '@/remotion/stock-race-timeline'
import { STOCK_RACE_FPS, type StockRaceProps } from '@/remotion/stock-race-types'

/** Wählt gleichmäßig über alle Szenen & Kapitel verteilte Prüf-Frames aus einem Longform-Video. */
export function waehleLongformQaZeitpunkte(props: AktienAnalyseProps, maxFrames = 22): AgentQaZeitpunkt[] {
  const tl = berechneLongTimeline(props)
  const bloecke = tl.bloecke.filter((b) => b.dauer > Math.round(LONG_FPS * 0.6))
  if (!bloecke.length) return []

  const anzahl = Math.max(1, Math.min(maxFrames, bloecke.length))
  const indizes: number[] = []
  if (anzahl === bloecke.length) {
    for (let i = 0; i < bloecke.length; i++) indizes.push(i)
  } else {
    for (let k = 0; k < anzahl; k++) {
      const idx = Math.min(bloecke.length - 1, Math.round((k * (bloecke.length - 1)) / Math.max(1, anzahl - 1)))
      if (!indizes.includes(idx)) indizes.push(idx)
    }
  }

  return indizes.map((idx, pos) => {
    const b = bloecke[idx]!
    // 55 % innerhalb des Blocks trifft stabile Animationen statt Fade-In auf Frame 0
    const frame = Math.max(1, Math.min(tl.durationInFrames - 2, Math.round(b.from + b.dauer * 0.55)))
    // Exakt den Satz wählen, der an diesem Frame gesprochen wird (verhindert Fehl-Vergleiche bei Multi-Chart-Blöcken)
    let aktivIdx =
      b.saetze.find((sIdx) => {
        const tz = tl.saetze[sIdx]
        return tz != null && frame >= tz.from && frame < tz.from + tz.dauer
      }) ?? null
    if (aktivIdx == null) {
      for (const sIdx of b.saetze) {
        const tz = tl.saetze[sIdx]
        if (tz != null && tz.from <= frame) aktivIdx = sIdx
      }
    }
    const textTeile = [aktivIdx, ...b.saetze.filter((x) => x !== aktivIdx).slice(0, 1)]
      .filter((x): x is number => x != null)
      .slice(0, aktivIdx != null ? 1 : 2)
      .map((sIdx) => props.saetze[sIdx]?.text?.trim() ?? '')
      .filter(Boolean)
    return {
      id: `lf-${pos + 1}`,
      label: `${b.abschnittId} · ${b.familie}`,
      sekunden: Number((frame / LONG_FPS).toFixed(2)),
      frame,
      kapitelId: b.abschnittId,
      szene: b.familie,
      erwarteterText: textTeile.join(' '),
    }
  })
}

/** Wählt die 5 wichtigsten Prüf-Frames eines MoatShorts (Hook, Kennzahl, Pfeiler, Verdict, Schluss). */
export function waehleShortQaZeitpunkte(props: MoatShortProps): AgentQaZeitpunkt[] {
  const tl = berechneMoatShortTimeline(props)
  const ziele: { beat: string; label: string; anteil: number }[] = [
    { beat: 'hook', label: 'Hook-Einstieg', anteil: 0.6 },
    { beat: 'proof', label: 'Kennzahl-Beweis', anteil: 0.65 },
    { beat: 'pillar1', label: 'Moat-Pfeiler', anteil: 0.55 },
    { beat: 'verdict', label: 'Verdict-Stempel', anteil: 0.65 },
    { beat: 'crack', label: 'Risiko / Crack', anteil: 0.55 },
  ]
  const out: AgentQaZeitpunkt[] = []
  for (const z of ziele) {
    const b = tl.beats.find((x) => x.id === z.beat)
    if (!b || b.duration <= 0) continue
    const frame = Math.max(1, Math.min(tl.durationInFrames - 2, Math.round(b.from + b.duration * z.anteil)))
    out.push({
      id: `short-${z.beat}`,
      label: z.label,
      sekunden: Number((frame / MOAT_SHORT_FPS).toFixed(2)),
      frame,
      szene: z.beat,
      erwarteterText: b.text,
    })
  }
  return out
}

/** Erkennt Stock-Race-Paare wie „GOOGL-VS-MSFT“, „GOOGL vs MSFT“ oder „SPGI vs. MCO“. */
export function parseStockRacePair(ticker: string): { tickerA: string; tickerB: string } | null {
  const m = String(ticker || '')
    .trim()
    .match(/^([A-Z0-9.]{1,10})(?:\s+VS\.?\s+|-VS-)([A-Z0-9.]{1,10})$/i)
  if (!m) return null
  const tickerA = m[1]!.trim().toUpperCase()
  const tickerB = m[2]!.trim().toUpperCase()
  if (!tickerA || !tickerB || tickerA === tickerB) return null
  return { tickerA, tickerB }
}

/** Wählt die 3 wichtigsten Prüf-Frames eines Stock-Race-Shorts (Start, Wendepunkt, Sieger). */
export function waehleStockRaceQaZeitpunkte(props: StockRaceProps): AgentQaZeitpunkt[] {
  const tl = berechneStockRaceTimeline(props)
  const startFrame = Math.max(1, Math.min(tl.durationInFrames - 2, Math.round(tl.durationInFrames * 0.14)))
  const turnFrame = Math.max(
    1,
    Math.min(tl.durationInFrames - 2, tl.chartTakt.wendeFrame + 10),
  )
  const verdictFrame = Math.max(
    1,
    Math.min(tl.durationInFrames - 2, Math.round((tl.verdictFrom + tl.durationInFrames) / 2)),
  )
  return [
    {
      id: 'race-start',
      label: 'Start ($10k)',
      sekunden: Number((startFrame / STOCK_RACE_FPS).toFixed(2)),
      frame: startFrame,
      szene: 'start',
      erwarteterText: props.start,
    },
    {
      id: 'race-turn',
      label: `Wendepunkt (${props.eventLabel})`,
      sekunden: Number((turnFrame / STOCK_RACE_FPS).toFixed(2)),
      frame: turnFrame,
      szene: 'turn',
      erwarteterText: props.turn,
    },
    {
      id: 'race-verdict',
      label: 'Sieger-Stempel',
      sekunden: Number((verdictFrame / STOCK_RACE_FPS).toFixed(2)),
      frame: verdictFrame,
      szene: 'finish',
      erwarteterText: props.finish,
    },
  ]
}

/** Parst JSON aus `ffprobe` und stderr aus `ffmpeg` (`volumedetect` + `silencedetect`). */
export function parseFfmpegAudioAusgabe(ffprobeJson: string, ffmpegStderr: string): AgentAudioMessung {
  let dauerSek = 0
  let hatVideo = false
  let hatAudio = false
  try {
    const j = JSON.parse(ffprobeJson) as {
      format?: { duration?: string | number }
      streams?: { codec_type?: string }[]
    }
    dauerSek = Number(j.format?.duration ?? 0)
    if (!Number.isFinite(dauerSek) || dauerSek < 0) dauerSek = 0
    for (const s of j.streams ?? []) {
      if (s.codec_type === 'video') hatVideo = true
      if (s.codec_type === 'audio') hatAudio = true
    }
  } catch {
    /* ffprobe leer */
  }

  const meanMatch = ffmpegStderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i)
  const maxMatch = ffmpegStderr.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i)
  const meanVolumeDb = meanMatch ? Number(meanMatch[1]) : null
  const maxVolumeDb = maxMatch ? Number(maxMatch[1]) : null

  const luecken: AgentStilleLuecke[] = []
  let aktuellerStart: number | null = null
  for (const zeile of ffmpegStderr.split(/\r?\n/)) {
    const startM = zeile.match(/silence_start:\s*(\d+(?:\.\d+)?)/i)
    if (startM) {
      aktuellerStart = Number(startM[1])
      continue
    }
    const endM = zeile.match(/silence_end:\s*(\d+(?:\.\d+)?)\s*\|\s*silence_duration:\s*(\d+(?:\.\d+)?)/i)
    if (endM) {
      const endSek = Number(endM[1])
      const dauer = Number(endM[2])
      const startSek = aktuellerStart ?? Math.max(0, endSek - dauer)
      aktuellerStart = null
      // Rand-Stille ganz am Videoanfang (< 1.0 s) oder ganz am Abspann-Ende ignorieren
      const istAnfang = startSek < 1.0
      const istEnde = dauerSek > 0 && endSek > dauerSek - 1.2
      if (!istAnfang && !istEnde && Number.isFinite(dauer)) {
        luecken.push({
          startSek: Number(startSek.toFixed(2)),
          endSek: Number(endSek.toFixed(2)),
          dauerSek: Number(dauer.toFixed(2)),
        })
      }
    }
  }

  return {
    dauerSek: Number(dauerSek.toFixed(2)),
    hatVideo,
    hatAudio,
    meanVolumeDb: meanVolumeDb != null && Number.isFinite(meanVolumeDb) ? meanVolumeDb : null,
    maxVolumeDb: maxVolumeDb != null && Number.isFinite(maxVolumeDb) ? maxVolumeDb : null,
    stilleLuecken: luecken,
  }
}

/** Misst RMS- und Peak-Pegel (dBFS) direkt aus einer 16-bit-PCM-WAV-Datei (unabhängig vom ffmpeg-Filterset). */
export function berechnePcmLautstaerkeAusWav(wavBuf: Buffer): {
  meanVolumeDb: number | null
  maxVolumeDb: number | null
} {
  if (wavBuf.length < 44 || wavBuf.toString('ascii', 0, 4) !== 'RIFF') {
    return { meanVolumeDb: null, maxVolumeDb: null }
  }
  let pos = 12
  let dataStart = -1
  let dataEnd = wavBuf.length
  while (pos + 8 <= wavBuf.length) {
    const id = wavBuf.toString('ascii', pos, pos + 4)
    const size = wavBuf.readUInt32LE(pos + 4)
    if (id === 'data') {
      dataStart = pos + 8
      dataEnd = Math.min(wavBuf.length, dataStart + size)
      break
    }
    pos += 8 + size + (size % 2)
  }
  if (dataStart < 0 || dataEnd - dataStart < 2) {
    return { meanVolumeDb: null, maxVolumeDb: null }
  }

  let sumSq = 0
  let maxAbs = 0
  let count = 0
  for (let i = dataStart; i + 1 < dataEnd; i += 2) {
    const sample = wavBuf.readInt16LE(i)
    const abs = Math.abs(sample)
    if (abs > maxAbs) maxAbs = abs
    sumSq += sample * sample
    count += 1
  }
  if (!count) return { meanVolumeDb: null, maxVolumeDb: null }

  const rms = Math.sqrt(sumSq / count)
  const meanVolumeDb = rms > 0 ? Number((20 * Math.log10(rms / 32768)).toFixed(2)) : -96
  const maxVolumeDb = maxAbs > 0 ? Number((20 * Math.log10(maxAbs / 32768)).toFixed(2)) : -96
  return { meanVolumeDb, maxVolumeDb }
}

/** Standard-Musikpegel (in % des Studio-Sliders) für autonom produzierte Shorts. */
export const SHORT_AGENT_MUSIK_PEGEL_STANDARD = 15

/** Berechnet lineares `musicGain` aus Track-Gain und gewünschtem Slider-Pegel (0..100). */
export function berechneShortAgentMusikGain(
  trackGain: number | null | undefined,
  pegelProzent = SHORT_AGENT_MUSIK_PEGEL_STANDARD,
): number {
  const basis = trackGain != null && Number.isFinite(trackGain) ? Math.max(0, trackGain) : 1
  const prozent = Number.isFinite(pegelProzent) ? Math.min(100, Math.max(0, pegelProzent)) : SHORT_AGENT_MUSIK_PEGEL_STANDARD
  return Number((basis * (prozent / 100)).toFixed(4))
}

export function bewerteAudioMessung(messung: AgentAudioMessung, typ: AgentVideoTyp): AgentAudioQaBericht {
  const kritischeFehler: string[] = []
  const warnungen: string[] = []

  if (!messung.hatVideo) kritischeFehler.push('Video-Stream fehlt in der gerenderten MP4.')
  if (!messung.hatAudio) kritischeFehler.push('Audio-Stream fehlt in der gerenderten MP4.')

  if (messung.meanVolumeDb == null) {
    kritischeFehler.push('Durchschnittliche Audio-Lautstärke konnte nicht gemessen werden.')
  } else if (messung.meanVolumeDb < -45) {
    kritischeFehler.push(`Audio ist faktisch stumm (mean_volume: ${messung.meanVolumeDb.toFixed(1)} dB).`)
  } else if (messung.meanVolumeDb < -34) {
    warnungen.push(`Audio ist sehr leise (mean_volume: ${messung.meanVolumeDb.toFixed(1)} dB).`)
  }

  if (messung.maxVolumeDb != null && messung.maxVolumeDb > -0.1) {
    warnungen.push(`Mögliches Audio-Clipping erkannt (max_volume: ${messung.maxVolumeDb.toFixed(1)} dB).`)
  }

  const langeSchwelle = typ === 'longform' ? 2.8 : 1.8
  const sehrLangeSchwelle = typ === 'longform' ? 4.2 : 3.5
  const maxLangeLuecken = typ === 'longform' ? 3 : 2
  const langeLuecken = messung.stilleLuecken.filter((l) => l.dauerSek > langeSchwelle)
  const sehrLangeLuecken = messung.stilleLuecken.filter((l) => l.dauerSek > sehrLangeSchwelle)
  if (sehrLangeLuecken.length > 0 || langeLuecken.length > maxLangeLuecken) {
    kritischeFehler.push(
      `Zu lange Stille-Lücken im Audio: ${langeLuecken.map((l) => `${l.startSek}s–${l.endSek}s (${l.dauerSek}s)`).join(', ')}.`,
    )
  } else if (langeLuecken.length > 0) {
    warnungen.push(
      `Kurze Stille-Lücke > ${langeSchwelle}s: ${langeLuecken.map((l) => `${l.startSek}s (${l.dauerSek}s)`).join(', ')}.`,
    )
  }

  if (typ === 'short') {
    if (messung.dauerSek < 12) {
      kritischeFehler.push(`Short ist zu kurz (${messung.dauerSek.toFixed(1)}s < 12s).`)
    } else if (messung.dauerSek > 59.8) {
      kritischeFehler.push(`Short überschreitet 60s YouTube-Limit (${messung.dauerSek.toFixed(1)}s).`)
    }
  } else {
    if (messung.dauerSek < 120) {
      kritischeFehler.push(`Longform-Video ist viel zu kurz (${(messung.dauerSek / 60).toFixed(1)} Min.).`)
    } else if (messung.dauerSek > 1500) {
      kritischeFehler.push(`Longform-Video ist ungewöhnlich lang (${(messung.dauerSek / 60).toFixed(1)} Min. > 25 Min.).`)
    } else if (messung.dauerSek < 720 || messung.dauerSek > 1020) {
      warnungen.push(
        `Laufzeit liegt außerhalb des 12–17-Minuten-Zielkorridors (${(messung.dauerSek / 60).toFixed(1)} Min.).`,
      )
    }
  }

  return {
    ok: kritischeFehler.length === 0,
    messung,
    kritischeFehler,
    warnungen,
  }
}

export function fasseQaBerichtZusammen(opts: {
  content: AgentContentQaBericht
  audio: AgentAudioQaBericht
  vision: AgentVisionQaBericht
  datenStand?: string
}): AgentQaBericht {
  const hatKritisch = !opts.content.ok || !opts.audio.ok || !opts.vision.ok || opts.vision.kritischeAnzahl > 0
  const hatWarnung =
    opts.content.warnungen.length > 0 || opts.audio.warnungen.length > 0 || opts.vision.warnungenAnzahl > 0

  return {
    gesamtStatus: hatKritisch ? 'FAIL' : hatWarnung ? 'WARN' : 'PASS',
    uploadErlaubt: !hatKritisch,
    geprueftAm: new Date().toISOString(),
    datenStand: opts.datenStand ?? new Date().toISOString(),
    content: opts.content,
    audio: opts.audio,
    vision: opts.vision,
  }
}

/** Parst Zeilen wie „Montag | Short | MSFT“ oder „Mittwoch | Longform | V | Fokus auf Preismacht“. */
export function parseWochenplanText(text: string): WochenplanEingabeEintrag[] {
  const out: WochenplanEingabeEintrag[] = []
  for (const rohZeile of text.split(/\r?\n/)) {
    const zeile = rohZeile.trim()
    if (!zeile || zeile.startsWith('#')) continue
    const teile = (zeile.includes('|') ? zeile.split('|') : zeile.split(',')).map((t) => t.trim()).filter(Boolean)
    if (teile.length < 2) continue

    let geplantFuer = 'Diese Woche'
    let typ: AgentVideoTyp = 'longform'
    let ticker = ''
    let thema = ''

    const findeTyp = (s: string): AgentVideoTyp | null => {
      const l = s.toLowerCase()
      if (l.includes('short') || l.includes('race') || l.includes('kurs') || l.includes('vergleich') || l === 's') return 'short'
      if (l.includes('long') || l.includes('lang') || l === 'l') return 'longform'
      return null
    }

    if (teile.length === 2) {
      const t0 = findeTyp(teile[0]!)
      if (t0) {
        typ = t0
        ticker = teile[1]!.toUpperCase()
      } else {
        geplantFuer = teile[0]!
        ticker = teile[1]!.toUpperCase()
      }
    } else {
      geplantFuer = teile[0]!
      const t1 = findeTyp(teile[1]!)
      const t2 = findeTyp(teile[2]!)
      if (t1) {
        typ = t1
        ticker = teile[2]!.toUpperCase()
        thema = teile.slice(3).join(' · ')
      } else if (t2) {
        ticker = teile[1]!.toUpperCase()
        typ = t2
        thema = teile.slice(3).join(' · ')
      } else {
        ticker = teile[1]!.toUpperCase()
        thema = teile.slice(2).join(' · ')
      }
    }

    const sauberTicker = ticker
      .replace(/\s+VS\.?\s+/gi, '-VS-')
      .toUpperCase()
      .replace(/[^A-Z0-9.\-]/g, '')
      .slice(0, 20)
    if (!sauberTicker) continue
    out.push({ geplantFuer, typ, ticker: sauberTicker, thema })
  }
  return out
}
