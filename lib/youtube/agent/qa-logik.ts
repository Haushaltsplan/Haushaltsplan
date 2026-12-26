/**
 * Reine QA-, Keyframe-Auswahl-, Audio-Auswertungs- und Wochenplan-Parser-Logik für die 3 Longform-Modelle.
 * Ohne `server-only`, damit UI, Worker und Unit-Tests sie gemeinsam nutzen.
 */
import type {
  AgentAudioMessung,
  AgentAudioQaBericht,
  AgentContentQaBericht,
  AgentLongformModell,
  AgentQaBericht,
  AgentQaZeitpunkt,
  AgentStilleLuecke,
  AgentVisionQaBericht,
  WochenplanEingabeEintrag,
} from '@/lib/youtube/agent/types'
import {
  berechneNaechstenStartIso,
  normalisiereUhrzeit,
  normalisiereWochentag,
} from '@/lib/youtube/agent/zeitplan'
import { DUEL_FPS, type DuelVideoPlan } from '@/lib/youtube/duel/duel-types'
import { EARNINGS_FPS, type EarningsVideoPlan } from '@/lib/youtube/earnings/earnings-types'
import { computeDuelTimeline, splitSentencesWithFrames } from '@/remotion/duel/duel-timeline'
import { computeEarningsTimeline } from '@/remotion/earnings/earnings-timeline'
import { berechneLongTimeline } from '@/remotion/longform/long-timeline'
import { LONG_FPS, type AktienAnalyseProps } from '@/remotion/longform/long-types'

/** Wählt gleichmäßig über alle Szenen & Kapitel verteilte Prüf-Frames aus einem Aktienanalyse-Longform-Video. */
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
    const frame = Math.max(1, Math.min(tl.durationInFrames - 2, Math.round(b.from + b.dauer * 0.55)))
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

/** Wählt 3 gleichmäßig verteilte Prüf-Frames pro Kapitel (max. 21) für das Stock-Duel-Video. */
export function waehleDuelQaZeitpunkte(plan: DuelVideoPlan, maxFrames = 21): AgentQaZeitpunkt[] {
  const tl = computeDuelTimeline(plan)
  const out: AgentQaZeitpunkt[] = []
  const tempo = plan.wiedergabeTempo === 1 ? 1 : 1.1

  for (const tch of tl.chapters) {
    if (tch.durationInFrames < DUEL_FPS * 3) continue
    const rawCh = plan.chapters.find((c) => c.id === tch.id)
    const sentences = rawCh ? splitSentencesWithFrames(rawCh, tch.durationInFrames, tempo) : []
    for (const ratio of [0.2, 0.54, 0.82]) {
      const localFrame = Math.max(15, Math.min(tch.durationInFrames - 15, Math.round(tch.durationInFrames * ratio)))
      const globalFrame = Math.max(1, Math.min(tl.durationInFrames - 2, tch.from + localFrame))
      let aktivSatz = sentences[0]?.text ?? rawCh?.scriptText.slice(0, 180) ?? ''
      for (const s of sentences) {
        if (s.startFrame <= localFrame) aktivSatz = s.text
      }
      const beat = tch.beats.find((b) => localFrame >= b.localFrom && localFrame < b.localTo) ?? tch.beats[0]
      out.push({
        id: `dl-${tch.nummer}-${Math.round(ratio * 100)}`,
        label: `Kap. ${tch.nummer} · ${beat?.visualType ?? tch.titel}`,
        sekunden: Number((globalFrame / DUEL_FPS).toFixed(2)),
        frame: globalFrame,
        kapitelId: tch.id,
        szene: beat?.visualType ?? tch.id,
        erwarteterText: aktivSatz,
      })
      if (out.length >= maxFrames) return out
    }
  }
  return out
}

/** Wählt 3 gleichmäßig verteilte Prüf-Frames pro Kapitel (15 gesamt bei 5 Kapiteln) für Quarterly Earnings. */
export function waehleEarningsQaZeitpunkte(plan: EarningsVideoPlan, maxFrames = 15): AgentQaZeitpunkt[] {
  const tl = computeEarningsTimeline(plan)
  const out: AgentQaZeitpunkt[] = []

  for (const tch of tl.chapters) {
    if (tch.durationInFrames < EARNINGS_FPS * 3) continue
    const rawCh = plan.chapters.find((c) => c.id === tch.id)
    const sentences = rawCh?.scriptText.split(/(?<=[.!?])\s+/).filter(Boolean) ?? []
    for (const ratio of [0.22, 0.55, 0.82]) {
      const localFrame = Math.max(15, Math.min(tch.durationInFrames - 15, Math.round(tch.durationInFrames * ratio)))
      const globalFrame = Math.max(1, Math.min(tl.durationInFrames - 2, tch.from + localFrame))
      const sIdx = sentences.length
        ? Math.min(sentences.length - 1, Math.floor(ratio * sentences.length))
        : 0
      const beat = tch.beats.find((b) => localFrame >= b.localFrom && localFrame < b.localTo) ?? tch.beats[0]
      out.push({
        id: `qe-${tch.nummer}-${Math.round(ratio * 100)}`,
        label: `Kap. ${tch.nummer} · ${beat?.visualType ?? tch.titel}`,
        sekunden: Number((globalFrame / EARNINGS_FPS).toFixed(2)),
        frame: globalFrame,
        kapitelId: tch.id,
        szene: beat?.visualType ?? tch.id,
        erwarteterText: sentences[sIdx] ?? rawCh?.scriptText.slice(0, 180) ?? '',
      })
      if (out.length >= maxFrames) return out
    }
  }
  return out
}

/** Erkennt Aktien-Duell-Paare wie „GOOGL-VS-MSFT“, „GOOGL vs MSFT“ oder „SPGI vs. MCO“. */
export function parseDuelPair(ticker: string): { tickerA: string; tickerB: string } | null {
  const m = String(ticker || '')
    .trim()
    .match(/^([A-Z0-9.]{1,10})(?:\s+VS\.?\s+|-VS-)([A-Z0-9.]{1,10})$/i)
  if (!m) return null
  const tickerA = m[1]!.trim().toUpperCase()
  const tickerB = m[2]!.trim().toUpperCase()
  if (!tickerA || !tickerB || tickerA === tickerB) return null
  return { tickerA, tickerB }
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

/** Misst RMS- und Peak-Pegel (dBFS) direkt aus einer 16-bit-PCM-WAV-Datei. */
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

export function bewerteAudioMessung(messung: AgentAudioMessung, typ: AgentLongformModell): AgentAudioQaBericht {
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

  const istEarnings = typ === 'quarterly_earnings'
  const langeSchwelle = istEarnings ? 2.5 : 2.8
  const sehrLangeSchwelle = istEarnings ? 4.0 : 4.2
  const maxLangeLuecken = istEarnings ? 2 : 3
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

  if (istEarnings) {
    if (messung.dauerSek < 120) {
      kritischeFehler.push(`Quarterly-Earnings-Video ist viel zu kurz (${(messung.dauerSek / 60).toFixed(1)} Min.).`)
    } else if (messung.dauerSek > 540) {
      kritischeFehler.push(`Quarterly-Earnings-Video ist zu lang (${(messung.dauerSek / 60).toFixed(1)} Min. > 9 Min.).`)
    } else if (messung.dauerSek < 330 || messung.dauerSek > 495) {
      warnungen.push(
        `Laufzeit liegt außerhalb des 6–8-Minuten-Zielkorridors (${(messung.dauerSek / 60).toFixed(1)} Min.).`,
      )
    }
  } else {
    if (messung.dauerSek < 180) {
      kritischeFehler.push(`Longform-Video ist viel zu kurz (${(messung.dauerSek / 60).toFixed(1)} Min.).`)
    } else if (messung.dauerSek > 1500) {
      kritischeFehler.push(`Longform-Video ist ungewöhnlich lang (${(messung.dauerSek / 60).toFixed(1)} Min. > 25 Min.).`)
    } else if (messung.dauerSek < 660 || messung.dauerSek > 1020) {
      warnungen.push(
        `Laufzeit liegt außerhalb des 11–17-Minuten-Zielkorridors (${(messung.dauerSek / 60).toFixed(1)} Min.).`,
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

export const AGENT_MANUELL_GESTOPPT_TEXT = 'Manuell vom Nutzer gestoppt.'

export function istManuellGestoppt(
  auftrag: { status?: string | null; fehler?: string | null } | null | undefined,
): boolean {
  return (
    auftrag?.status === 'fehler' &&
    Boolean(auftrag.fehler && /manuell vom nutzer gestoppt/i.test(auftrag.fehler))
  )
}

/**
 * Erkennt vorübergehende API-/Netzwerk-/Rate-Limit-Fehler, bei denen sich der Agent
 * nach kurzer Pause automatisch selbst neu einreihen darf (Self-Healing).
 */
export function istTransienterAgentFehler(msg: string): boolean {
  const s = String(msg || '')
  if (/Manuell vom Nutzer gestoppt|QA gestoppt|QA vorab gestoppt|OAuth|Refresh-Token|nicht.*verbunden|Ungültiger.*Ticker|nicht.*konfiguriert|Daten-Audit blockiert/i.test(s)) {
    return false
  }
  return /(\b429\b|\b500\b|\b502\b|\b503\b|\b504\b|Internal Server Error|Service Unavailable|Bad Gateway|overloaded|over capacity|ResourceExhausted|DEADLINE_EXCEEDED|TooManyRequests|RateExceeded|Throttling|rate limit|Quota|temporarily unavailable|timeout|timed out|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EPIPE|EPROTO|socket hang up|fetch failed|network|aborted|Unterminated string|Unexpected end|Unexpected token|\bJSON\b|SyntaxError|leere Antwort|wurde leer generiert|Script-Critic fehlgeschlagen|Vision-QA fehlgeschlagen|Remotion Lambda fehlgeschlagen)/i.test(
    s,
  )
}

function erkenneLongformModell(s: string): AgentLongformModell | null {
  const l = s.toLowerCase()
  if (l.includes('duel') || l.includes('duell') || l.includes('vs')) return 'aktienduell'
  if (l.includes('earning') || l.includes('quartal') || l === 'qe') return 'quarterly_earnings'
  if (l.includes('analyse') || l.includes('long') || l.includes('deep') || l === 'l') return 'aktienanalyse'
  return null
}

/**
 * Parst Batch-Zeilen für die 3 Longform-Modelle mit optionalem Wochentag + Uhrzeit + Thema + Hinweisen, z. B.:
 * `Dienstag 18:00 | Aktienduell | MSFT vs GOOGL | Cloud & KI-Moat | Bruttomarge weglassen`
 * `Donnerstag 09:30 | Aktienanalyse | SPGI | Preismacht & Rating-Monopol`
 * `Freitag 16:00 | Earnings | ASML | Q4 2025 Fokus Net Bookings`
 */
export function parseWochenplanText(text: string): WochenplanEingabeEintrag[] {
  const out: WochenplanEingabeEintrag[] = []
  for (const rohZeile of text.split(/\r?\n/)) {
    const zeile = rohZeile.trim()
    if (!zeile || zeile.startsWith('#')) continue
    const teile = (zeile.includes('|') ? zeile.split('|') : zeile.split(',')).map((t) => t.trim()).filter(Boolean)
    if (teile.length < 2) continue

    const zeitTeil = teile[0]!
    const wdMatch = zeitTeil.match(/\b(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|mo|di|mi|do|fr|sa|so)\b/i)
    const timeMatch = zeitTeil.match(/\b(\d{1,2}:\d{2})\b/)
    const wochentag = normalisiereWochentag(wdMatch?.[1])
    const uhrzeit = normalisiereUhrzeit(timeMatch?.[1]) ?? (wochentag ? '18:00' : null)

    let typ: AgentLongformModell = 'aktienanalyse'
    let rohTicker = ''
    let thema = ''
    let hinweise = ''

    const t0 = erkenneLongformModell(teile[0]!)
    const t1 = erkenneLongformModell(teile[1]!)
    const t2 = teile[2] ? erkenneLongformModell(teile[2]) : null

    if (teile.length === 2 && t0) {
      typ = t0
      rohTicker = teile[1]!
    } else if (t1) {
      typ = t1
      rohTicker = teile[2] ?? ''
      thema = teile[3] ?? ''
      hinweise = teile.slice(4).join(' · ')
    } else if (t2) {
      rohTicker = teile[1]!
      typ = t2
      thema = teile[3] ?? ''
      hinweise = teile.slice(4).join(' · ')
    } else {
      rohTicker = teile[1]!
      thema = teile[2] ?? ''
      hinweise = teile.slice(3).join(' · ')
    }

    const pair = parseDuelPair(rohTicker)
    if (pair) typ = 'aktienduell'

    const ticker = (pair ? pair.tickerA : rohTicker)
      .toUpperCase()
      .replace(/[^A-Z0-9.\-]/g, '')
      .slice(0, 20)
    const tickerB = pair ? pair.tickerB.slice(0, 20) : null
    if (!ticker || (typ === 'aktienduell' && !tickerB)) continue

    let startAm: string | null = null
    let geplantFuer = zeitTeil
    if (wochentag && uhrzeit) {
      const calc = berechneNaechstenStartIso({ wochentag, uhrzeit })
      startAm = calc.startAmIso
      geplantFuer = calc.geplantFuerKurz
    }

    out.push({
      geplantFuer,
      typ,
      ticker,
      tickerB,
      wochentag,
      uhrzeit,
      startAm,
      thema,
      hinweise,
    })
  }
  return out
}
