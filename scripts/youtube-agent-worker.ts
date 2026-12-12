#!/usr/bin/env tsx
/**
 * Autonomer YouTube-Produktions-Agent (Wochenplan-Worker).
 *
 * Aufrufe:
 *   npm run youtube:agent                                      -> Arbeitet alle wartenden Aufträge aus Supabase ab
 *   npm run youtube:agent:watch                                -> Dauerbetrieb (pollt alle 60s auf neue Wochenplan-Jobs)
 *   npm run youtube:agent -- --ticker=MSFT --typ=longform      -> Direkter Einzellauf (legt Job an oder läuft direkt)
 *   npm run youtube:agent -- --plan=wochenplan.json            -> Importiert Plan-Datei & arbeitet sie ab
 *
 * Optionale Flags:
 *   --privacy=private|unlisted|public  (Standard: private)
 *   --skip-upload                      MP4 lokal rendern & QA prüfen, ohne YouTube-Upload
 *   --skip-vision                      Vision-Keyframe-Check überspringen (z. B. ohne Gemini-Key)
 *   --force-upload                     Trotz kritischer QA-Befunde hochladen (nur Debug)
 */
import { promises as fs } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { runWithPrimaeremOwner } from '@/lib/request-owner'
import { holeFrischeUnternehmensdaten } from '@/lib/youtube/agent/frische-daten-server'
import { pruefeVideoAudio } from '@/lib/youtube/agent/audio-qa-server'
import {
  berechneShortAgentMusikGain,
  fasseQaBerichtZusammen,
  parseStockRacePair,
  SHORT_AGENT_MUSIK_PEGEL_STANDARD,
  waehleLongformQaZeitpunkte,
  waehleShortQaZeitpunkte,
  waehleStockRaceQaZeitpunkte,
} from '@/lib/youtube/agent/qa-logik'
import {
  aktualisiereAgentAuftrag,
  legeAgentAuftraegeAn,
  listeOffeneAgentAuftraege,
} from '@/lib/youtube/agent/queue-server'
import type {
  AgentAuftrag,
  AgentContentQaBericht,
  AgentQaBericht,
  AgentVideoTyp,
  AgentVisionQaBericht,
} from '@/lib/youtube/agent/types'
import { pruefeCompositionVorabVisuell, pruefeVideoVisuell } from '@/lib/youtube/agent/vision-qa-server'
import { pruefeDatenQualitaetFaktenblatt } from '@/lib/youtube/longform-v2/data-quality-gate'
import {
  ladeLongformVideoAufYoutubeHoch,
  pruefeDepotPositionCli,
} from '@/lib/youtube/longform-v2/youtube-cli-upload'
import { ladeProjekt, ladeVerlauf, mitUrls, speichereProjekt } from '@/lib/youtube/longform/longform-db-server'
import { extrahiereForensicInsights } from '@/lib/youtube/longform/longform-forensic-server'
import { moatTexteEnglisch } from '@/lib/youtube/longform/longform-moat-en-server'
import { erzeugeNaechstesBett, aktuellerMusikModus, offeneMusikAbschnitte } from '@/lib/youtube/longform/longform-musik-bett'
import { ladeMusikKatalog } from '@/lib/youtube/longform/longform-musik-server'
import {
  ergaenzeKapitelAusExport,
  erstelleProjekt,
  ladeDokumente,
} from '@/lib/youtube/longform/longform-projekt-server'
import { baueAnalyseProps } from '@/lib/youtube/longform/longform-props'
import { pruefeSkript } from '@/lib/youtube/longform/longform-pruefung'
import {
  erzeugeLeitfrage,
  erzeugeSkript,
  haengeLikeAnMoat,
  haengeSchlussAn,
  setzeFazit,
} from '@/lib/youtube/longform/longform-skript-server'
import { sprichSatz, stimmeFingerprint } from '@/lib/youtube/longform/longform-stimme-server'
import {
  LONGFORM_ABSCHNITTE,
  LONGFORM_AKTIVE_ABSCHNITTE,
  LONGFORM_STANDARD_TEMPO,
  type LongformAbschnittId,
  type LongformProjektZustand,
  type LongformSatzStimme,
  type LongformSkript,
} from '@/lib/youtube/longform/longform-types'
import {
  baueLongformYoutubeBeschreibung,
  baueLongformYoutubeTags,
  baueLongformYoutubeTitel,
} from '@/lib/youtube/longform/longform-youtube-meta'
import { MOAT_SHORT_KATALOG_PFADE, musikTrack, trackZumUrteil } from '@/lib/youtube/moat-short-musik'
import { erzeugeStockRaceMusik } from '@/lib/youtube/elevenlabs-musik-server'
import { rendereAktienAnalyse, rendereMoatShort, rendereStockRace } from '@/lib/youtube/moat-short-render-server'
import { berechneAgentGesamtFortschritt, formatiereRenderSchritt, type RenderFortschritt } from '@/lib/youtube/render-progress'
import { generiereMoatShort } from '@/lib/youtube/moat-short-script-server'
import { STOCK_RACE_MUSIK_VOLUME } from '@/lib/youtube/stock-race/stock-race-musik'
import { generiereStockRace } from '@/lib/youtube/stock-race/stock-race-script-server'
import { erzeugeStockRaceStimme } from '@/lib/youtube/stock-race/stock-race-voice-server'
import { moatShortSprechzeilen } from '@/lib/youtube/moat-short-voice'
import { erzeugeMoatShortStimme, MOAT_STIMME_SPEED } from '@/lib/youtube/moat-short-voice-server'
import { youtubeShortsUrl, youtubeWatchUrl } from '@/lib/youtube/youtube-upload-client'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'
import { MOAT_SHORT_FPS, type MoatShortProps } from '@/remotion/moat-short-types'
import type { StockRaceProps } from '@/remotion/stock-race-types'

function ladeEnvLocal() {
  try {
    process.loadEnvFile(path.join(process.cwd(), '.env.local'))
  } catch {
    /* Env kommt bereits aus Shell/Umgebung */
  }
}

type WorkerOpts = {
  watch: boolean
  ticker: string | null
  typ: AgentVideoTyp
  thema: string
  planDatei: string | null
  projektId: string | null
  auftragId: string | null
  refreshForensic: boolean
  refreshKapitel: LongformAbschnittId[]
  scriptOnly: boolean
  privacy: YoutubePrivacy
  skipUpload: boolean
  skipVision: boolean
  forceUpload: boolean
}

function parseArgs(argv: string[]): WorkerOpts {
  let watch = false
  let ticker: string | null = null
  let typ: AgentVideoTyp = 'longform'
  let thema = ''
  let planDatei: string | null = null
  let projektId: string | null = null
  let auftragId: string | null = null
  let refreshForensic = false
  let refreshKapitel: LongformAbschnittId[] = []
  let scriptOnly = false
  let privacy: YoutubePrivacy = 'private'
  let skipUpload = false
  let skipVision = false
  let forceUpload = false

  const erlaubteKapitel = new Set<string>(LONGFORM_AKTIVE_ABSCHNITTE)

  for (const arg of argv) {
    if (arg === '--watch') watch = true
    else if (arg === '--skip-upload') skipUpload = true
    else if (arg === '--skip-vision') skipVision = true
    else if (arg === '--force-upload') forceUpload = true
    else if (arg === '--refresh-forensic') refreshForensic = true
    else if (arg === '--script-only') scriptOnly = true
    else if (arg.startsWith('--ticker=')) ticker = arg.slice('--ticker='.length).trim().toUpperCase() || null
    else if (arg.startsWith('--typ=')) typ = arg.slice('--typ='.length).trim().toLowerCase() === 'short' ? 'short' : 'longform'
    else if (arg.startsWith('--thema=')) thema = arg.slice('--thema='.length).trim()
    else if (arg.startsWith('--plan=')) planDatei = arg.slice('--plan='.length).trim() || null
    else if (arg.startsWith('--projekt=')) projektId = arg.slice('--projekt='.length).trim() || null
    else if (arg.startsWith('--auftrag=')) auftragId = arg.slice('--auftrag='.length).trim() || null
    else if (arg.startsWith('--refresh-kapitel=')) {
      refreshKapitel = arg
        .slice('--refresh-kapitel='.length)
        .split(',')
        .map((s) => s.trim())
        .filter((s): s is LongformAbschnittId => erlaubteKapitel.has(s))
    } else if (arg.startsWith('--privacy=')) {
      const p = arg.slice('--privacy='.length).trim().toLowerCase()
      if (p === 'private' || p === 'unlisted' || p === 'public') privacy = p
    }
  }
  return {
    watch,
    ticker,
    typ,
    thema,
    planDatei,
    projektId,
    auftragId,
    refreshForensic,
    refreshKapitel,
    scriptOnly,
    privacy,
    skipUpload,
    skipVision,
    forceUpload,
  }
}

function log(msg: string) {
  process.stdout.write(`[${new Date().toISOString().slice(11, 19)}] ${msg}\n`)
}

async function schrittUpdate(id: string | null, schritt: string, fortschritt: number, extra?: Record<string, unknown>) {
  log(`${schritt} (${fortschritt}%)`)
  if (!id) return
  await aktualisiereAgentAuftrag(id, { schritt, fortschritt, ...extra })
}

function offeneStimmenZaehlen(z: LongformProjektZustand): { offenSaetze: number; gesamtSaetze: number; zeichen: number } {
  const saetze = z.skript?.abschnitte.flatMap((a) => a.saetze) ?? []
  const offen = saetze.filter((s, i) => {
    const vorher = saetze[i - 1]?.text ?? ''
    const nachher = saetze[i + 1]?.text ?? ''
    const st = z.stimme.saetze[s.id]
    const aktiv = st?.takes.find((t) => t.id === st.aktiv)
    const e = st?.einstellungen ?? z.stimme.global
    return !aktiv || aktiv.fp !== stimmeFingerprint(s.text, e, { vorher, nachher })
  })
  const zeichen = offen.reduce((sum, s) => sum + s.text.length, 0)
  return { offenSaetze: offen.length, gesamtSaetze: saetze.length, zeichen }
}

function erstelleRenderProgressHandler(
  aid: string | null,
  prefix: string,
  startPct: number,
  endPct: number,
): (p: RenderFortschritt) => void {
  let letzterUpdateMs = 0
  let letztePhase: RenderFortschritt['phase'] | null = null
  let laufenderUpdate = false

  return (p) => {
    const jetzt = Date.now()
    const phasenWechsel = letztePhase !== p.phase || (p.prozent === 100 && letztePhase != null)
    if (!phasenWechsel && jetzt - letzterUpdateMs < 5000) return
    if (laufenderUpdate && !phasenWechsel) return

    letzterUpdateMs = jetzt
    letztePhase = p.phase
    const schritt = formatiereRenderSchritt(p, prefix)
    const fortschritt = berechneAgentGesamtFortschritt(p, startPct, endPct)
    log(`${schritt} (${fortschritt}%)`)
    if (!aid) return

    laufenderUpdate = true
    void aktualisiereAgentAuftrag(aid, { schritt, fortschritt })
      .catch(() => undefined)
      .finally(() => {
        laufenderUpdate = false
      })
  }
}

async function bereiteStimmenFuerLongform(id: string, zustand: LongformProjektZustand): Promise<LongformProjektZustand> {
  let z = zustand
  const saetze = z.skript?.abschnitte.flatMap((a) => a.saetze) ?? []
  const offen = saetze
    .map((s, i) => ({ s, vorher: saetze[i - 1]?.text ?? '', nachher: saetze[i + 1]?.text ?? '' }))
    .filter(({ s, vorher, nachher }) => {
      const st = z.stimme.saetze[s.id]
      const aktiv = st?.takes.find((t) => t.id === st.aktiv)
      const e = st?.einstellungen ?? z.stimme.global
      return !aktiv || aktiv.fp !== stimmeFingerprint(s.text, e, { vorher, nachher })
    })

  for (let i = 0; i < offen.length; i++) {
    const { s, vorher, nachher } = offen[i]!
    const alt: LongformSatzStimme = z.stimme.saetze[s.id] ?? { aktiv: null, takes: [] }
    const einstellungen = alt.einstellungen ?? z.stimme.global
    const take = await sprichSatz({ projektId: id, satzId: s.id, text: s.text, vorher, nachher, einstellungen })
    const takes = [take, ...alt.takes].slice(0, 5)
    z = { ...z, stimme: { ...z.stimme, saetze: { ...z.stimme.saetze, [s.id]: { ...alt, takes, aktiv: take.id } } } }
    if ((i + 1) % 8 === 0 || i === offen.length - 1) {
      await speichereProjekt(id, z)
    }
  }
  return z
}

async function bereiteMusikFuerLongform(id: string, zustand: LongformProjektZustand): Promise<LongformProjektZustand> {
  const modus = aktuellerMusikModus()
  let z = { ...zustand, musik: { ...zustand.musik, aktiv: true } }
  let runde = 0
  while (offeneMusikAbschnitte(z, modus).length > 0 && runde < 14) {
    runde += 1
    const res = await erzeugeNaechstesBett(id, z, { modus })
    if (!res) break
    z = res.zustand
    await speichereProjekt(id, z)
    if (res.offen === 0) break
    if (!res.erzeugtFuer && modus !== 'bibliothek') break
  }
  return z
}

async function starteAudioServer(mp3: Buffer): Promise<{ url: string; schliessen: () => Promise<void> }> {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, {
      'Content-Type': 'audio/mpeg',
      'Content-Length': String(mp3.length),
      'Accept-Ranges': 'bytes',
    })
    res.end(mp3)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw new Error('Lokaler Audio-Server konnte nicht gebunden werden.')
  return {
    url: `http://127.0.0.1:${addr.port}/voice.mp3`,
    schliessen: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}

async function visionOderSkip(opts: {
  skipVision: boolean
  mp4Pfad: string
  typ: AgentVideoTyp
  zeitpunkte: ReturnType<typeof waehleLongformQaZeitpunkte>
  ticker: string
  firmenname: string
}): Promise<AgentVisionQaBericht> {
  if (opts.skipVision) {
    return {
      ok: true,
      uebersprungen: true,
      gepruefteFrames: 0,
      score: 100,
      kritischeAnzahl: 0,
      warnungenAnzahl: 0,
      zusammenfassung: 'Vision-QA per --skip-vision übersprungen.',
      befunde: [],
    }
  }
  return pruefeVideoVisuell({
    mp4Pfad: opts.mp4Pfad,
    typ: opts.typ,
    zeitpunkte: opts.zeitpunkte,
    ticker: opts.ticker,
    firmenname: opts.firmenname,
  })
}

async function verarbeiteLongform(auftrag: AgentAuftrag | null, params: {
  ticker: string
  isin: string | null
  thema: string
  projektId?: string | null
  auftragId?: string | null
  refreshForensic?: boolean
  refreshKapitel?: LongformAbschnittId[]
  scriptOnly?: boolean
  privacy: YoutubePrivacy
  skipUpload: boolean
  skipVision: boolean
  forceUpload: boolean
}) {
  const aid = auftrag?.id ?? params.auftragId ?? null
  if (!auftrag && params.auftragId) {
    await aktualisiereAgentAuftrag(params.auftragId, {
      status: 'laeuft',
      schritt: 'Starte Optimierung & 1,1× Render…',
      fortschritt: 5,
      fehler: null,
      gestartet_am: new Date().toISOString(),
      beendet_am: null,
    }).catch(() => undefined)
  }
  let projektId: string
  let z: LongformProjektZustand
  let datenStand: string

  const zielAltProjektId = params.projektId ?? auftrag?.projektId ?? null
  const altProjekt = zielAltProjektId ? await ladeProjekt(zielAltProjektId).catch(() => null) : null
  const hatAlleKapitel =
    altProjekt != null &&
    LONGFORM_AKTIVE_ABSCHNITTE.every((k) =>
      altProjekt.zustand.skript?.abschnitte.some((a) => a.id === k && a.saetze.length > 0),
    )

  let contentKritisch: string[]
  let contentWarnungen: string[]

  if (hatAlleKapitel && altProjekt) {
    projektId = altProjekt.id
    z = altProjekt.zustand
    datenStand = z.faktenblatt.exportDatum || new Date().toISOString()
    await schrittUpdate(aid, `Verwende gespeichertes Longform-Projekt & Stimmen-Cache (${z.faktenblatt.firmenname})…`, 24, {
      projekt_id: projektId,
    })

    if (params.refreshForensic) {
      await schrittUpdate(aid, `Aktualisiere Forensic-Insights aus SEC-Filings & Calls (${params.ticker})…`, 30)
      const forensicInsights = await extrahiereForensicInsights({
        ticker: z.faktenblatt.ticker || params.ticker,
        faktenblatt: z.faktenblatt,
      })
      z = { ...z, faktenblatt: { ...z.faktenblatt, forensicInsights } }
      log(
        `Forensic-Refresh (${params.ticker}): seg=${forensicInsights?.segmentInsight?.segmentName ?? 'null'} (${forensicInsights?.segmentInsight?.calloutText ?? '-'}), acct=${forensicInsights?.accountingInsight?.targetReihe ?? 'null'} (${forensicInsights?.accountingInsight?.pillText ?? '-'})`,
      )
      await speichereProjekt(projektId, z)
    }

    const zuErneuern = params.refreshKapitel ?? []
    if (zuErneuern.length > 0 && z.skript) {
      const verlauf = await ladeVerlauf(projektId)
      const frueher = verlauf.flatMap((v) => v.kernphrasen)
      const dokumente = await ladeDokumente(z)
      const hook = z.hooks?.[z.gewaehlterHook ?? 0] ?? {
        typ: z.skript.hookTyp ?? 'offene_frage',
        leitfrage: z.skript.leitfrage,
        begruendung: '',
        saetze: [],
      }

      for (let i = 0; i < zuErneuern.length; i++) {
        const abschnittId = zuErneuern[i]!
        const fortschritt = 34 + Math.round(((i + 1) / zuErneuern.length) * 16)
        await schrittUpdate(aid, `Optimiere Kapitel ${i + 1}/${zuErneuern.length} (${abschnittId})…`, fortschritt)
        z = { ...z, faktenblatt: await moatTexteEnglisch(z.faktenblatt).catch(() => z.faktenblatt) }
        const teil = await erzeugeSkript({ zustand: z, hook, dokumente, nur: abschnittId })
        const stueck = teil.abschnitte[0]
        if (!stueck?.saetze.length) throw new Error(`Kapitel ${abschnittId} wurde leer generiert.`)
        const bisher = (z.skript?.abschnitte ?? []).filter((a) => a.id !== abschnittId)
        const abschnitte = LONGFORM_ABSCHNITTE.flatMap((k) => {
          if (k === abschnittId) return [stueck]
          const alt = bisher.find((a) => a.id === k)
          return alt ? [alt] : []
        })
        if (abschnittId === 'fazit') {
          setzeFazit(abschnitte, z.faktenblatt)
          haengeSchlussAn(abschnitte, z.faktenblatt, z.investiert)
        }
        if (abschnittId === 'burggraben') haengeLikeAnMoat(abschnitte)
        const skript: LongformSkript = pruefeSkript(
          {
            leitfrage: z.skript?.leitfrage ?? hook.leitfrage,
            hookTyp: z.skript?.hookTyp ?? hook.typ,
            abschnitte,
            kernphrasen: [...new Set([...(z.skript?.kernphrasen ?? []), ...teil.kernphrasen])],
          },
          { faktenblatt: z.faktenblatt, frueher },
        )
        z = { ...z, skript }
      }
      await speichereProjekt(projektId, z)
    }

    const dq = pruefeDatenQualitaetFaktenblatt(z.faktenblatt)
    contentKritisch = dq.checks.filter((c) => c.severity === 'error').map((c) => `${c.label}: ${c.detail}`)
    contentWarnungen = dq.checks.filter((c) => c.severity === 'warn').map((c) => `${c.label}: ${c.detail}`)
  } else {
    await schrittUpdate(aid, `Hole frische Live-Daten für ${params.ticker}…`, 8)
    const frisch = await holeFrischeUnternehmensdaten({ ticker: params.ticker, isin: params.isin })
    datenStand = frisch.geholtAm

    await schrittUpdate(aid, `Erstelle Studio-Projekt & frische Moat-Bewertung (${frisch.firmenname})…`, 18, {
      firmenname: frisch.firmenname,
      isin: frisch.isin,
    })
    const projekt = await erstelleProjekt(frisch.exportEingabe, params.thema, { moatNeu: true })
    projektId = projekt.id
    z = projekt.zustand
    if (z.investiert == null) {
      const depotFlag = await pruefeDepotPositionCli(frisch.ticker, frisch.firmenname)
      if (depotFlag != null) z = { ...z, investiert: depotFlag }
    }

    const dq = pruefeDatenQualitaetFaktenblatt(z.faktenblatt)
    contentKritisch = dq.checks.filter((c) => c.severity === 'error').map((c) => `${c.label}: ${c.detail}`)
    contentWarnungen = dq.checks.filter((c) => c.severity === 'warn').map((c) => `${c.label}: ${c.detail}`)
    if (contentKritisch.length > 0) {
      throw new Error(`Datenqualitäts-Gate blockiert ${frisch.ticker}: ${contentKritisch.join('; ')}`)
    }

    await schrittUpdate(aid, 'Generiere Leitfrage & alle 7 Kapitel-Skripte…', 28, { projekt_id: projekt.id })
    const verlauf = await ladeVerlauf(projekt.id)
    const frueher = verlauf.flatMap((v) => v.kernphrasen)
    const dokumente = await ladeDokumente(z)
    const hook = await erzeugeLeitfrage({
      zustand: z,
      fruehereLeitfragen: verlauf.map((v) => v.leitfrage).filter((x): x is string => Boolean(x)),
      dokumente,
    })
    z = {
      ...z,
      hooks: [hook],
      gewaehlterHook: 0,
      skript: { leitfrage: hook.leitfrage, hookTyp: hook.typ, abschnitte: [], kernphrasen: [] },
    }
    await speichereProjekt(projekt.id, z)

    for (let i = 0; i < LONGFORM_AKTIVE_ABSCHNITTE.length; i++) {
      const abschnittId = LONGFORM_AKTIVE_ABSCHNITTE[i]!
      const fortschritt = 30 + Math.round(((i + 1) / LONGFORM_AKTIVE_ABSCHNITTE.length) * 20)
      await schrittUpdate(aid, `Schreibe Kapitel ${i + 1}/${LONGFORM_AKTIVE_ABSCHNITTE.length} (${abschnittId})…`, fortschritt)
      z = await ergaenzeKapitelAusExport(projekt.id, z)
      z = { ...z, faktenblatt: await moatTexteEnglisch(z.faktenblatt).catch(() => z.faktenblatt) }
      const teil = await erzeugeSkript({ zustand: z, hook, dokumente, nur: abschnittId })
      const stueck = teil.abschnitte[0]
      if (!stueck?.saetze.length) throw new Error(`Kapitel ${abschnittId} wurde leer generiert.`)
      const bisher = (z.skript?.abschnitte ?? []).filter((a) => a.id !== abschnittId)
      const abschnitte = LONGFORM_ABSCHNITTE.flatMap((k) => {
        if (k === abschnittId) return [stueck]
        const alt = bisher.find((a) => a.id === k)
        return alt ? [alt] : []
      })
      if (abschnittId === 'fazit') {
        setzeFazit(abschnitte, z.faktenblatt)
        haengeSchlussAn(abschnitte, z.faktenblatt, z.investiert)
      }
      const skript: LongformSkript = pruefeSkript(
        {
          leitfrage: z.skript?.leitfrage ?? hook.leitfrage,
          hookTyp: z.skript?.hookTyp ?? hook.typ,
          abschnitte,
          kernphrasen: [...new Set([...(z.skript?.kernphrasen ?? []), ...teil.kernphrasen])],
        },
        { faktenblatt: z.faktenblatt, frueher },
      )
      z = { ...z, skript }
    }
    if (z.skript) haengeLikeAnMoat(z.skript.abschnitte)
    await speichereProjekt(projektId, z)
  }

  if (z.wiedergabeTempo !== LONGFORM_STANDARD_TEMPO || (params.refreshKapitel?.length ?? 0) > 0) {
    z = { ...z, wiedergabeTempo: LONGFORM_STANDARD_TEMPO, kapitelDateien: undefined }
    await speichereProjekt(projektId, z)
  }

  if (params.scriptOnly) {
    const stimmStat = offeneStimmenZaehlen(z)
    const msg = `Skript/Forensik gespeichert (--script-only, 1,1× hinterlegt): ${stimmStat.offenSaetze}/${stimmStat.gesamtSaetze} Sätze (${stimmStat.zeichen} Zeichen) warten auf ElevenLabs-TTS.`
    log(msg)
    if (aid) {
      await aktualisiereAgentAuftrag(aid, { schritt: msg, fortschritt: 54 }).catch(() => undefined)
    }
    return
  }

  await schrittUpdate(aid, 'Erzeuge ElevenLabs-Stimme für alle Sätze…', 56)
  z = await bereiteStimmenFuerLongform(projektId, z)
  await speichereProjekt(projektId, z)

  await schrittUpdate(aid, 'Erzeuge ElevenLabs-Kapitelmusik…', 66)
  z = await bereiteMusikFuerLongform(projektId, z)
  await speichereProjekt(projektId, z)

  const katalog = await ladeMusikKatalog()
  const mitSigniertenUrls = await mitUrls(z)
  const props = baueAnalyseProps(mitSigniertenUrls, katalog)
  if (!props) throw new Error('AktienAnalyseStudio-Props konnten nicht gebaut werden.')

  const ohneStimme = props.saetze.filter((s) => !s.audioUrl).length
  if (ohneStimme > 0) contentKritisch.push(`${ohneStimme} Sätze haben keine Audio-URL.`)

  const zeitpunkte = waehleLongformQaZeitpunkte(props, 22)
  let vorabVisionQa: AgentVisionQaBericht | null = null
  if (!params.skipVision) {
    await schrittUpdate(aid, 'Vorab Vision-QA (Keyframes ohne Voll-Render)…', 67)
    vorabVisionQa = await pruefeCompositionVorabVisuell({
      composition: 'AktienAnalyseStudio',
      inputProps: props as unknown as Record<string, unknown>,
      typ: 'longform',
      zeitpunkte,
      ticker: z.faktenblatt.ticker || params.ticker,
      firmenname: z.faktenblatt.firmenname,
    })
    if (!vorabVisionQa.ok && !params.forceUpload) {
      const contentQaVorab: AgentContentQaBericht = {
        ok: contentKritisch.length === 0,
        kritischeFehler: contentKritisch,
        warnungen: contentWarnungen,
      }
      const qaVorab: AgentQaBericht = fasseQaBerichtZusammen({
        content: contentQaVorab,
        audio: {
          ok: true,
          messung: {
            dauerSek: 0,
            hatAudio: true,
            hatVideo: true,
            meanVolumeDb: null,
            maxVolumeDb: null,
            stilleLuecken: [],
          },
          kritischeFehler: [],
          warnungen: ['Vorab-Check gestoppt vor Voll-Render.'],
        },
        vision: vorabVisionQa,
        datenStand,
      })
      if (aid) {
        await aktualisiereAgentAuftrag(aid, {
          status: 'qa_fehler',
          schritt: `Vorab-QA blockiert Render (Score ${vorabVisionQa.score}/100)`,
          fortschritt: 67,
          qa_bericht: qaVorab,
          fehler: vorabVisionQa.befunde
            .filter((b) => b.status === 'fehler')
            .map((b) => b.beschreibung)
            .join(' | '),
          beendet_am: new Date().toISOString(),
        })
      }
      throw new Error(`QA vorab gestoppt (${qaVorab.gesamtStatus}, Score ${vorabVisionQa.score}/100): Voll-Render gespart.`)
    }
  }

  await schrittUpdate(aid, 'Rendere Longform-MP4 (AktienAnalyseStudio, 1,1× Export) headless…', 68)
  const rendered = await rendereAktienAnalyse(props, {
    onProgress: erstelleRenderProgressHandler(aid, 'Rendere Longform-MP4 (1,1×)', 68, 86),
  })

  await schrittUpdate(aid, 'Führe Audio- & Vision-Gegenchecks durch…', 86)
  const audioQa = await pruefeVideoAudio(rendered.ziel, 'longform')
  const visionQa =
    vorabVisionQa ??
    (await visionOderSkip({
      skipVision: params.skipVision,
      mp4Pfad: rendered.ziel,
      typ: 'longform',
      zeitpunkte,
      ticker: z.faktenblatt.ticker || params.ticker,
      firmenname: z.faktenblatt.firmenname,
    }))

  const contentQa: AgentContentQaBericht = {
    ok: contentKritisch.length === 0,
    kritischeFehler: contentKritisch,
    warnungen: contentWarnungen,
  }
  const qa: AgentQaBericht = fasseQaBerichtZusammen({
    content: contentQa,
    audio: audioQa,
    vision: visionQa,
    datenStand,
  })

  if (!qa.uploadErlaubt && !params.forceUpload) {
    if (aid) {
      await aktualisiereAgentAuftrag(aid, {
        status: 'qa_fehler',
        schritt: `QA blockiert Upload (Score ${qa.vision.score}/100)`,
        fortschritt: 90,
        qa_bericht: qa,
        fehler: [...qa.content.kritischeFehler, ...qa.audio.kritischeFehler, ...qa.vision.befunde.filter((b) => b.status === 'fehler').map((b) => b.beschreibung)].join(' | '),
        beendet_am: new Date().toISOString(),
      })
    }
    throw new Error(`QA gestoppt (${qa.gesamtStatus}): Upload verhindert.`)
  }

  if (params.skipUpload) {
    if (aid) {
      await aktualisiereAgentAuftrag(aid, {
        status: qa.gesamtStatus === 'WARN' ? 'qa_warnung' : 'fertig',
        schritt: `Lokal fertig (--skip-upload): ${rendered.dateiname}`,
        fortschritt: 100,
        qa_bericht: qa,
        beendet_am: new Date().toISOString(),
      })
    }
    log(`Fertig (ohne Upload): ${rendered.ziel}`)
    return
  }

  await schrittUpdate(aid, `Lade Longform auf YouTube (${params.privacy}) hoch…`, 93)
  const up = await ladeLongformVideoAufYoutubeHoch({
    filePath: rendered.ziel,
    title: baueLongformYoutubeTitel(mitSigniertenUrls),
    description: baueLongformYoutubeBeschreibung(mitSigniertenUrls, katalog),
    tags: baueLongformYoutubeTags(mitSigniertenUrls),
    privacy: params.privacy,
  })
  const watchUrl = youtubeWatchUrl(up.videoId)
  if (aid) {
    await aktualisiereAgentAuftrag(aid, {
      status: qa.gesamtStatus === 'WARN' ? 'qa_warnung' : 'fertig',
      schritt: `Hochgeladen (${params.privacy})`,
      fortschritt: 100,
      youtube_video_id: up.videoId,
      youtube_url: watchUrl,
      studio_url: up.studioUrl,
      qa_bericht: qa,
      beendet_am: new Date().toISOString(),
    })
  }
  log(`YouTube-Upload fertig: ${watchUrl} | Studio: ${up.studioUrl}`)
}

async function verarbeiteShort(auftrag: AgentAuftrag | null, params: {
  ticker: string
  isin: string | null
  privacy: YoutubePrivacy
  skipUpload: boolean
  skipVision: boolean
  forceUpload: boolean
}) {
  const aid = auftrag?.id ?? null
  await schrittUpdate(aid, `Hole frische Live-Daten für Short ${params.ticker}…`, 12)
  const frisch = await holeFrischeUnternehmensdaten({ ticker: params.ticker, isin: params.isin })

  await schrittUpdate(aid, `Erzeuge frisches Moat-Urteil & Short-Skript (${frisch.firmenname})…`, 28, {
    firmenname: frisch.firmenname,
    isin: frisch.isin,
  })
  const ergebnis = await generiereMoatShort({
    paket: frisch.paket,
    isin: frisch.isin,
    moatNeu: true,
  })

  await schrittUpdate(aid, 'Erzeuge ElevenLabs-Stimme für Short…', 46)
  const zeilen = moatShortSprechzeilen(ergebnis.props)
  const stimme = await erzeugeMoatShortStimme(zeilen, MOAT_STIMME_SPEED, { regie: true })
  const audioServer = await starteAudioServer(Buffer.from(stimme.audioBase64, 'base64'))

  let rendered: { dateiname: string; ziel: string }
  let shortProps: MoatShortProps
  try {
    const musicSrc = trackZumUrteil(ergebnis.props.verdict, MOAT_SHORT_KATALOG_PFADE)
    const track = musicSrc ? musikTrack(musicSrc) : null
    const shortPegel = Number(process.env.SHORT_MUSIK_PEGEL ?? SHORT_AGENT_MUSIK_PEGEL_STANDARD)
    shortProps = {
      ...ergebnis.props,
      voiceSrc: audioServer.url,
      voiceAlignment: stimme.woerter,
      musicSrc,
      musicGain: berechneShortAgentMusikGain(track?.gain, Number.isFinite(shortPegel) ? shortPegel : SHORT_AGENT_MUSIK_PEGEL_STANDARD),
      musicTrim: Math.round((track?.startSekunden ?? 0) * MOAT_SHORT_FPS),
      sfx: true,
    }
    await schrittUpdate(aid, 'Rendere MoatShort headless…', 60)
    rendered = await rendereMoatShort(shortProps, {
      onProgress: erstelleRenderProgressHandler(aid, 'Rendere Short-MP4', 60, 82),
    })
  } finally {
    await audioServer.schliessen()
  }

  await schrittUpdate(aid, 'Führe Audio- & Vision-Gegenchecks für Short durch…', 82)
  const audioQa = await pruefeVideoAudio(rendered.ziel, 'short')
  const zeitpunkte = waehleShortQaZeitpunkte(shortProps)
  const visionQa = await visionOderSkip({
    skipVision: params.skipVision,
    mp4Pfad: rendered.ziel,
    typ: 'short',
    zeitpunkte,
    ticker: frisch.ticker,
    firmenname: frisch.firmenname,
  })

  const contentQa: AgentContentQaBericht = {
    ok: true,
    kritischeFehler: [],
    warnungen: ergebnis.warnungen ?? [],
  }
  const qa = fasseQaBerichtZusammen({
    content: contentQa,
    audio: audioQa,
    vision: visionQa,
    datenStand: frisch.geholtAm,
  })

  if (!qa.uploadErlaubt && !params.forceUpload) {
    if (aid) {
      await aktualisiereAgentAuftrag(aid, {
        status: 'qa_fehler',
        schritt: `QA blockiert Upload (Score ${qa.vision.score}/100)`,
        fortschritt: 88,
        qa_bericht: qa,
        fehler: [...qa.audio.kritischeFehler, ...qa.vision.befunde.filter((b) => b.status === 'fehler').map((b) => b.beschreibung)].join(' | '),
        beendet_am: new Date().toISOString(),
      })
    }
    throw new Error(`Short-QA gestoppt (${qa.gesamtStatus}).`)
  }

  if (params.skipUpload) {
    if (aid) {
      await aktualisiereAgentAuftrag(aid, {
        status: qa.gesamtStatus === 'WARN' ? 'qa_warnung' : 'fertig',
        schritt: `Lokal fertig (--skip-upload): ${rendered.dateiname}`,
        fortschritt: 100,
        qa_bericht: qa,
        beendet_am: new Date().toISOString(),
      })
    }
    log(`Short fertig (ohne Upload): ${rendered.ziel}`)
    return
  }

  await schrittUpdate(aid, `Lade Short auf YouTube (${params.privacy}) hoch…`, 93)
  const tags = [frisch.ticker, frisch.firmenname, 'moat', 'stock analysis', 'shorts']
  const up = await ladeLongformVideoAufYoutubeHoch({
    filePath: rendered.ziel,
    title: ergebnis.title.slice(0, 100),
    description: ergebnis.description,
    tags,
    privacy: params.privacy,
  })
  const url = youtubeShortsUrl(up.videoId)
  if (aid) {
    await aktualisiereAgentAuftrag(aid, {
      status: qa.gesamtStatus === 'WARN' ? 'qa_warnung' : 'fertig',
      schritt: `Hochgeladen (${params.privacy})`,
      fortschritt: 100,
      youtube_video_id: up.videoId,
      youtube_url: url,
      studio_url: up.studioUrl,
      qa_bericht: qa,
      beendet_am: new Date().toISOString(),
    })
  }
  log(`Short-Upload fertig: ${url} | Studio: ${up.studioUrl}`)
}

async function verarbeiteStockRace(auftrag: AgentAuftrag | null, params: {
  tickerA: string
  tickerB: string
  privacy: YoutubePrivacy
  skipUpload: boolean
  skipVision: boolean
  forceUpload: boolean
}) {
  const aid = auftrag?.id ?? null
  await schrittUpdate(aid, `Lade Live-Kurse & Vergleiche ${params.tickerA} vs ${params.tickerB}…`, 14)
  const ergebnis = await generiereStockRace({
    tickerA: params.tickerA,
    tickerB: params.tickerB,
    zeitraum: '10y',
  })

  await schrittUpdate(
    aid,
    `Erzeuge Stock-Race-Stimme (${ergebnis.props.nameA} vs ${ergebnis.props.nameB})…`,
    34,
    { firmenname: `${ergebnis.props.nameA} vs. ${ergebnis.props.nameB}` },
  )
  const stimme = await erzeugeStockRaceStimme(ergebnis.props.spoken)
  const audioServer = await starteAudioServer(Buffer.from(stimme.audioBase64, 'base64'))

  const musicSrc = await erzeugeStockRaceMusik()
    .then((m) => `/${m.relativ}`)
    .catch((e) => {
      log(`Hinweis Stock-Race-Musik übersprungen: ${e instanceof Error ? e.message : String(e)}`)
      return null
    })

  let rendered: { dateiname: string; ziel: string }
  let raceProps: StockRaceProps
  try {
    raceProps = {
      ...ergebnis.props,
      voiceSrc: audioServer.url,
      voiceAlignment: stimme.woerter,
      musicSrc,
      musicGain: STOCK_RACE_MUSIK_VOLUME,
    }
    await schrittUpdate(aid, 'Rendere StockRace headless…', 60)
    rendered = await rendereStockRace(raceProps, {
      onProgress: erstelleRenderProgressHandler(aid, 'Rendere Stock-Race-MP4', 60, 82),
    })
  } finally {
    await audioServer.schliessen()
  }

  await schrittUpdate(aid, 'Führe Audio- & Vision-Gegenchecks für Stock Race durch…', 82)
  const audioQa = await pruefeVideoAudio(rendered.ziel, 'short')
  const zeitpunkte = waehleStockRaceQaZeitpunkte(raceProps)
  const visionQa = await visionOderSkip({
    skipVision: params.skipVision,
    mp4Pfad: rendered.ziel,
    typ: 'short',
    zeitpunkte,
    ticker: `${params.tickerA}-VS-${params.tickerB}`,
    firmenname: `${ergebnis.props.nameA} vs. ${ergebnis.props.nameB}`,
  })

  const contentQa: AgentContentQaBericht = {
    ok: true,
    kritischeFehler: [],
    warnungen: ergebnis.warnungen ?? [],
  }
  const qa = fasseQaBerichtZusammen({
    content: contentQa,
    audio: audioQa,
    vision: visionQa,
    datenStand: new Date().toISOString(),
  })

  if (!qa.uploadErlaubt && !params.forceUpload) {
    if (aid) {
      await aktualisiereAgentAuftrag(aid, {
        status: 'qa_fehler',
        schritt: `QA blockiert Upload (Score ${qa.vision.score}/100)`,
        fortschritt: 88,
        qa_bericht: qa,
        fehler: [...qa.audio.kritischeFehler, ...qa.vision.befunde.filter((b) => b.status === 'fehler').map((b) => b.beschreibung)].join(' | '),
        beendet_am: new Date().toISOString(),
      })
    }
    throw new Error(`Short-QA gestoppt (${qa.gesamtStatus}).`)
  }

  if (params.skipUpload) {
    if (aid) {
      await aktualisiereAgentAuftrag(aid, {
        status: qa.gesamtStatus === 'WARN' ? 'qa_warnung' : 'fertig',
        schritt: `Lokal fertig (--skip-upload): ${rendered.dateiname}`,
        fortschritt: 100,
        qa_bericht: qa,
        beendet_am: new Date().toISOString(),
      })
    }
    log(`Stock-Race fertig (ohne Upload): ${rendered.ziel}`)
    return
  }

  await schrittUpdate(aid, `Lade Stock-Race Short auf YouTube (${params.privacy}) hoch…`, 93)
  const tags = [
    params.tickerA,
    params.tickerB,
    ergebnis.props.nameA,
    ergebnis.props.nameB,
    'stock race',
    'stock comparison',
    'shorts',
  ]
  const up = await ladeLongformVideoAufYoutubeHoch({
    filePath: rendered.ziel,
    title: ergebnis.props.title.slice(0, 100),
    description: ergebnis.props.description,
    tags,
    privacy: params.privacy,
  })
  const url = youtubeShortsUrl(up.videoId)
  if (aid) {
    await aktualisiereAgentAuftrag(aid, {
      status: qa.gesamtStatus === 'WARN' ? 'qa_warnung' : 'fertig',
      schritt: `Hochgeladen (${params.privacy})`,
      fortschritt: 100,
      youtube_video_id: up.videoId,
      youtube_url: url,
      studio_url: up.studioUrl,
      qa_bericht: qa,
      beendet_am: new Date().toISOString(),
    })
  }
  log(`Stock-Race-Upload fertig: ${url} | Studio: ${up.studioUrl}`)
}

async function bearbeiteAuftrag(auftrag: AgentAuftrag, opts: WorkerOpts) {
  await aktualisiereAgentAuftrag(auftrag.id, {
    status: 'laeuft',
    schritt: 'Starte Produktion…',
    fortschritt: 2,
    fehler: null,
    gestartet_am: new Date().toISOString(),
    beendet_am: null,
  })
  try {
    if (auftrag.typ === 'short') {
      const race = parseStockRacePair(auftrag.ticker)
      if (race) {
        await verarbeiteStockRace(auftrag, {
          tickerA: race.tickerA,
          tickerB: race.tickerB,
          privacy: auftrag.privacy,
          skipUpload: opts.skipUpload,
          skipVision: opts.skipVision,
          forceUpload: opts.forceUpload,
        })
      } else {
        await verarbeiteShort(auftrag, {
          ticker: auftrag.ticker,
          isin: auftrag.isin,
          privacy: auftrag.privacy,
          skipUpload: opts.skipUpload,
          skipVision: opts.skipVision,
          forceUpload: opts.forceUpload,
        })
      }
    } else {
      await verarbeiteLongform(auftrag, {
        ticker: auftrag.ticker,
        isin: auftrag.isin,
        thema: auftrag.thema,
        privacy: auftrag.privacy,
        skipUpload: opts.skipUpload,
        skipVision: opts.skipVision,
        forceUpload: opts.forceUpload,
      })
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    log(`FEHLER bei ${auftrag.ticker} (${auftrag.typ}): ${msg}`)
    await aktualisiereAgentAuftrag(auftrag.id, {
      status: msg.startsWith('QA gestoppt') || msg.startsWith('Short-QA gestoppt') ? 'qa_fehler' : 'fehler',
      fehler: msg.slice(0, 1000),
      beendet_am: new Date().toISOString(),
    }).catch(() => undefined)
  }
}

async function einmalAusfuehren(opts: WorkerOpts) {
  if (opts.planDatei) {
    const roh = JSON.parse(await fs.readFile(path.resolve(opts.planDatei), 'utf8')) as {
      geplantFuer?: string
      typ?: AgentVideoTyp
      ticker: string
      thema?: string
      privacy?: YoutubePrivacy
    }[]
    await legeAgentAuftraegeAn(
      roh.map((r) => ({
        geplantFuer: r.geplantFuer ?? 'Wochenplan',
        typ: r.typ === 'short' ? 'short' : 'longform',
        ticker: r.ticker,
        thema: r.thema ?? '',
        privacy: r.privacy ?? opts.privacy,
      })),
    )
    log(`${roh.length} Aufträge aus ${opts.planDatei} in die Queue importiert.`)
  }

  if (opts.ticker) {
    if (opts.typ === 'short') {
      const race = parseStockRacePair(opts.ticker)
      if (race) {
        await verarbeiteStockRace(null, {
          tickerA: race.tickerA,
          tickerB: race.tickerB,
          privacy: opts.privacy,
          skipUpload: opts.skipUpload,
          skipVision: opts.skipVision,
          forceUpload: opts.forceUpload,
        })
      } else {
        await verarbeiteShort(null, {
          ticker: opts.ticker,
          isin: null,
          privacy: opts.privacy,
          skipUpload: opts.skipUpload,
          skipVision: opts.skipVision,
          forceUpload: opts.forceUpload,
        })
      }
    } else {
      await verarbeiteLongform(null, {
        ticker: opts.ticker,
        isin: null,
        thema: opts.thema,
        projektId: opts.projektId,
        auftragId: opts.auftragId,
        refreshForensic: opts.refreshForensic,
        refreshKapitel: opts.refreshKapitel,
        scriptOnly: opts.scriptOnly,
        privacy: opts.privacy,
        skipUpload: opts.skipUpload,
        skipVision: opts.skipVision,
        forceUpload: opts.forceUpload,
      })
    }
    return
  }

  const offen = await listeOffeneAgentAuftraege()
  if (!offen.length) {
    log('Keine wartenden Aufträge in youtube_agent_auftrag.')
    return
  }
  log(`${offen.length} wartende Aufträge gefunden.`)
  for (const auftrag of offen) {
    log(`Starte ${auftrag.geplantFuer}: ${auftrag.typ.toUpperCase()} ${auftrag.ticker}`)
    await bearbeiteAuftrag(auftrag, opts)
  }
}

async function main() {
  ladeEnvLocal()
  const opts = parseArgs(process.argv.slice(2))
  await runWithPrimaeremOwner(async () => {
    if (!opts.watch) {
      await einmalAusfuehren(opts)
      return
    }
    log('YouTube-Agent-Worker gestartet (--watch, Intervall 60s)…')
    for (;;) {
      await einmalAusfuehren(opts).catch((e) => {
        log(`Worker-Runde fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`)
      })
      await new Promise((r) => setTimeout(r, 60_000))
    }
  })
}

void main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`)
  process.exit(1)
})
