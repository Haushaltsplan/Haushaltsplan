#!/usr/bin/env tsx
/**
 * Autonomer Longform YouTube-Produktions-Agent (Aktienanalyse, Aktienduell, Quarterly Earnings).
 *
 * Aufrufe:
 *   npm run youtube:agent                                                    -> Arbeitet alle fälligen Aufträge ab
 *   npm run youtube:agent:watch                                              -> Dauerbetrieb (pollt alle 30s auf geplante Uhrzeit)
 *   npm run youtube:agent -- --typ=aktienanalyse --ticker=MSFT               -> Direkter Einzellauf Aktienanalyse
 *   npm run youtube:agent -- --typ=aktienduell --ticker=MSFT --ticker-b=GOOGL -> Direkter Einzellauf Aktienduell
 *   npm run youtube:agent -- --typ=quarterly_earnings --ticker=ASML          -> Direkter Einzellauf Quarterly Earnings
 *   npm run youtube:agent -- --plan=wochenplan.json                          -> Importiert Plan-Datei & arbeitet fällige ab
 *
 * Optionale Flags:
 *   --thema="..." --hinweise="..." --quartal="Q4 2025"
 *   --privacy=private|unlisted|public  (Standard: private)
 *   --skip-upload                      MP4 lokal rendern & QA prüfen, ohne YouTube-Upload
 *   --skip-vision                      Vision-Keyframe-Check überspringen
 *   --force-upload                     Trotz kritischer QA-Befunde hochladen (nur Debug)
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { runWithPrimaeremOwner } from '@/lib/request-owner'
import {
  repariereUndVertiefeDuel,
  repariereUndVertiefeEarnings,
  repariereUndVertiefeFaktenblatt,
} from '@/lib/youtube/agent/analyst-data-repair-server'
import {
  pruefeUndPerfektioniereAktienanalyseSkript,
  pruefeUndPerfektioniereDuelSkript,
  pruefeUndPerfektioniereEarningsSkript,
} from '@/lib/youtube/agent/analyst-script-critic-server'
import { pruefeVideoAudio } from '@/lib/youtube/agent/audio-qa-server'
import { sammleAutonomeEarningsDaten } from '@/lib/youtube/agent/earnings-autodata-server'
import { holeFrischeUnternehmensdaten } from '@/lib/youtube/agent/frische-daten-server'
import { sendeAgentWebPush } from '@/lib/youtube/agent/notify-server'
import {
  fasseQaBerichtZusammen,
  parseDuelPair,
  waehleDuelQaZeitpunkte,
  waehleEarningsQaZeitpunkte,
  waehleLongformQaZeitpunkte,
} from '@/lib/youtube/agent/qa-logik'
import {
  aktualisiereAgentAuftrag,
  aktualisiereWorkerHeartbeat,
  beansprucheAgentAuftrag,
  legeAgentAuftraegeAn,
  listeFaelligeAgentAuftraege,
  listeNaechsteGeplanteAuftraege,
  planeAutomatischenRetryOderFehler,
  stelleHaengendeAuftraegeWiederHer,
} from '@/lib/youtube/agent/queue-server'
import type {
  AgentAnalystBericht,
  AgentAuftrag,
  AgentContentQaBericht,
  AgentLongformModell,
  AgentQaBericht,
  AgentQaZeitpunkt,
  AgentThumbnailPaketMeta,
  AgentVisionQaBericht,
} from '@/lib/youtube/agent/types'
import { formatCountdown } from '@/lib/youtube/agent/zeitplan'
import { pruefeCompositionVorabVisuell, pruefeVideoVisuell } from '@/lib/youtube/agent/vision-qa-server'
import { loadDuelComparisonData } from '@/lib/youtube/duel/duel-loader-server'
import { aktualisiereDuelBeschreibung, detectExcludeGrossMarginFromNotes } from '@/lib/youtube/duel/duel-math'
import { computeDuelRemotionYoutubeChapters } from '@/lib/youtube/duel/duel-packaging'
import { generiereDuelVideoPlan, schreibeDuelKapitelPerChatUm } from '@/lib/youtube/duel/duel-script-server'
import type { DuelKapitelId, DuelVideoPlan } from '@/lib/youtube/duel/duel-types'
import { safeDuelProjectDir, vertoneDuelKapitelMitCache } from '@/lib/youtube/duel/duel-voice-server'
import { aktualisiereEarningsBeschreibung } from '@/lib/youtube/earnings/earnings-math'
import { computeRemotionYoutubeChapters } from '@/lib/youtube/earnings/earnings-packaging'
import { generiereEarningsVideoPlan, schreibeEarningsKapitelUm } from '@/lib/youtube/earnings/earnings-script-server'
import type { EarningsKapitelId, EarningsVideoPlan } from '@/lib/youtube/earnings/earnings-types'
import { safeEarningsProjectDir, vertoneEarningsKapitelMitCache } from '@/lib/youtube/earnings/earnings-voice-server'
import { pruefeDatenQualitaetFaktenblatt } from '@/lib/youtube/longform-v2/data-quality-gate'
import {
  ladeLongformVideoAufYoutubeHoch,
  pruefeDepotPositionCli,
} from '@/lib/youtube/longform-v2/youtube-cli-upload'
import { ladeProjekt, ladeVerlauf, mitUrls, speichereProjekt } from '@/lib/youtube/longform/longform-db-server'
import { moatTexteEnglisch } from '@/lib/youtube/longform/longform-moat-en-server'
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
  ueberarbeite,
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
import {
  rendereAktienAnalyse,
  rendereQuarterlyEarnings,
  rendereStockDuel,
} from '@/lib/youtube/moat-short-render-server'
import {
  berechneAgentGesamtFortschritt,
  formatiereRenderSchritt,
  type RenderFortschritt,
} from '@/lib/youtube/render-progress'
import {
  druckeGeminiUsageLog,
  resetGeminiPipelineUsage,
} from '@/lib/youtube/gemini-pipeline-config'
import {
  extrahiereThumbnailKontextAusDuelPlan,
  extrahiereThumbnailKontextAusEarningsPlan,
  extrahiereThumbnailKontextAusLongformZustand,
} from '@/lib/youtube/thumbnails/thumbnail-context'
import { erzeugePostProductionThumbnails } from '@/lib/youtube/thumbnails/thumbnail-engine-server'
import type { ThumbnailKontext } from '@/lib/youtube/thumbnails/thumbnail-types'
import { youtubeWatchUrl } from '@/lib/youtube/youtube-upload-client'
import type { YoutubePrivacy } from '@/lib/youtube/youtube-upload-server'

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
  tickerB: string | null
  typ: AgentLongformModell
  thema: string
  hinweise: string
  quartal: string | null
  planDatei: string | null
  projektId: string | null
  auftragId: string | null
  scriptOnly: boolean
  privacy: YoutubePrivacy
  skipUpload: boolean
  skipVision: boolean
  forceUpload: boolean
}

function parseModellArg(raw: string): AgentLongformModell {
  const s = raw.trim().toLowerCase()
  if (s === 'aktienduell' || s === 'duel' || s === 'duell') return 'aktienduell'
  if (s === 'quarterly_earnings' || s === 'earnings' || s === 'qe') return 'quarterly_earnings'
  return 'aktienanalyse'
}

function parseArgs(argv: string[]): WorkerOpts {
  let watch = false
  let ticker: string | null = null
  let tickerB: string | null = null
  let typ: AgentLongformModell = 'aktienanalyse'
  let thema = ''
  let hinweise = ''
  let quartal: string | null = null
  let planDatei: string | null = null
  let projektId: string | null = null
  let auftragId: string | null = null
  let scriptOnly = false
  let privacy: YoutubePrivacy = 'private'
  let skipUpload = false
  let skipVision = false
  let forceUpload = false

  for (const arg of argv) {
    if (arg === '--watch') watch = true
    else if (arg === '--skip-upload') skipUpload = true
    else if (arg === '--skip-vision') skipVision = true
    else if (arg === '--force-upload') forceUpload = true
    else if (arg === '--script-only') scriptOnly = true
    else if (arg.startsWith('--ticker=')) ticker = arg.slice('--ticker='.length).trim().toUpperCase() || null
    else if (arg.startsWith('--ticker-b=')) tickerB = arg.slice('--ticker-b='.length).trim().toUpperCase() || null
    else if (arg.startsWith('--typ=')) typ = parseModellArg(arg.slice('--typ='.length))
    else if (arg.startsWith('--thema=')) thema = arg.slice('--thema='.length).trim()
    else if (arg.startsWith('--hinweise=')) hinweise = arg.slice('--hinweise='.length).trim()
    else if (arg.startsWith('--quartal=')) quartal = arg.slice('--quartal='.length).trim() || null
    else if (arg.startsWith('--plan=')) planDatei = arg.slice('--plan='.length).trim() || null
    else if (arg.startsWith('--projekt=')) projektId = arg.slice('--projekt='.length).trim() || null
    else if (arg.startsWith('--auftrag=')) auftragId = arg.slice('--auftrag='.length).trim() || null
    else if (arg.startsWith('--privacy=')) {
      const p = arg.slice('--privacy='.length).trim().toLowerCase()
      if (p === 'private' || p === 'unlisted' || p === 'public') privacy = p
    }
  }

  return {
    watch,
    ticker,
    tickerB,
    typ,
    thema,
    hinweise,
    quartal,
    planDatei,
    projektId,
    auftragId,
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

async function mitRetry<T>(
  fn: () => Promise<T>,
  opts: { versuche?: number; basisMs?: number; label: string },
): Promise<T> {
  const max = opts.versuche ?? 3
  const basis = opts.basisMs ?? 4000
  let letzter: unknown
  for (let i = 1; i <= max; i++) {
    try {
      return await fn()
    } catch (e) {
      letzter = e
      const msg = e instanceof Error ? e.message : String(e)
      const istTransient = /429|500|502|503|504|timeout|ETIMEDOUT|ECONNRESET|fetch failed|network/i.test(msg)
      if (!istTransient || i >= max) throw e
      const waitMs = basis * i
      log(`Retry ${i}/${max} für "${opts.label}" nach ${Math.round(waitMs / 1000)}s (${msg.slice(0, 120)})`)
      await new Promise((r) => setTimeout(r, waitMs))
    }
  }
  throw letzter
}

async function schrittUpdate(id: string | null, schritt: string, fortschritt: number, extra?: Record<string, unknown>) {
  log(`${schritt} (${fortschritt}%)`)
  if (!id) return
  await aktualisiereAgentAuftrag(id, { schritt, fortschritt, ...extra })
}

async function erstelleUndSpeichereAgentThumbnails(opts: {
  aid: string | null
  kontext: ThumbnailKontext
  mp4Pfad: string
  extraOutputDir?: string | null
}): Promise<AgentThumbnailPaketMeta | null> {
  try {
    await schrittUpdate(opts.aid, 'Erstelle & bewerte 3 YouTube-Thumbnails (A/B/C)…', 91)
    const videoSlug = path.parse(opts.mp4Pfad).name
    const thumbDir = path.join(path.dirname(opts.mp4Pfad), `${videoSlug}-thumbnails`)
    const paket = await erzeugePostProductionThumbnails({
      kontext: opts.kontext,
      outputDir: thumbDir,
      log: (m) => log(m),
    })

    // Optional zusätzlich in den Projektordner spiegeln (z. B. Duel / Earnings)
    if (opts.extraOutputDir && path.resolve(opts.extraOutputDir) !== path.resolve(thumbDir)) {
      await fs.mkdir(opts.extraOutputDir, { recursive: true }).catch(() => undefined)
      for (const art of paket.artefakte) {
        const buf = paket.buffers?.[art.variante]
        if (buf) await fs.writeFile(path.join(opts.extraOutputDir, art.dateiName), buf).catch(() => undefined)
      }
      await fs
        .writeFile(path.join(opts.extraOutputDir, 'thumbnail_recommendation.md'), paket.empfehlung.markdown, 'utf8')
        .catch(() => undefined)
    }

    // Optional in Supabase Storage hochladen (für Vorschau im Agent-Dashboard)
    const storageByVar = new Map<string, string>()
    let recStoragePath: string | null = null
    if (opts.aid && process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      try {
        const { requireOwnerUserId } = await import('@/lib/request-owner')
        const { ladeHoch, LONGFORM_BUCKET } = await import('@/lib/youtube/longform/longform-db-server')
        void LONGFORM_BUCKET
        const owner = requireOwnerUserId()
        const prefix = `${owner}/agent-thumbnails/${opts.aid}`
        for (const art of paket.artefakte) {
          const buf = paket.buffers?.[art.variante]
          if (!buf) continue
          const stPath = `${prefix}/${art.dateiName}`
          await ladeHoch(stPath, buf, art.mimeType)
          storageByVar.set(art.variante, stPath)
        }
        const recPath = `${prefix}/thumbnail_recommendation.md`
        await ladeHoch(recPath, Buffer.from(paket.empfehlung.markdown, 'utf8'), 'text/markdown; charset=utf-8')
        recStoragePath = recPath
      } catch (storageErr) {
        log(`Thumbnail-Storage-Upload übersprungen: ${storageErr instanceof Error ? storageErr.message : String(storageErr)}`)
      }
    }

    return {
      erstelltAm: paket.erstelltAm,
      gewinner: paket.empfehlung.gewinner,
      gewinnerBegruendung: paket.empfehlung.gewinnerBegruendung,
      abTestZweitVariante: paket.empfehlung.abTestZweitVariante,
      abTestBegruendung: paket.empfehlung.abTestBegruendung,
      recommendationPath: paket.recommendationPath,
      recommendationStoragePath: recStoragePath,
      markdown: paket.empfehlung.markdown,
      varianten: paket.artefakte.map((art) => {
        const bw = paket.empfehlung.bewertungen.find((b) => b.variante === art.variante)
        return {
          variante: art.variante,
          dateiName: art.dateiName,
          lokalerPfad: art.dateiPfad,
          storagePfad: storageByVar.get(art.variante) ?? null,
          headline: art.konzept.headline,
          recommendedTitle: art.konzept.recommendedTitle,
          score: bw?.score ?? 0,
          kurzbeschreibung: bw?.kurzbeschreibung ?? art.konzept.rationale,
          bildQuelle: art.bildQuelle,
        }
      }),
    }
  } catch (e) {
    log(`[WARN] Thumbnail-Erstellung fehlgeschlagen (Pipeline läuft weiter): ${e instanceof Error ? e.message : String(e)}`)
    return null
  }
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
    const take = await mitRetry(
      () => sprichSatz({ projektId: id, satzId: s.id, text: s.text, vorher, nachher, einstellungen }),
      { versuche: 3, basisMs: 3000, label: `ElevenLabs Satz ${s.id}` },
    )
    const takes = [take, ...alt.takes].slice(0, 5)
    z = { ...z, stimme: { ...z.stimme, saetze: { ...z.stimme.saetze, [s.id]: { ...alt, takes, aktiv: take.id } } } }
    if ((i + 1) % 8 === 0 || i === offen.length - 1) {
      await speichereProjekt(id, z)
    }
  }
  return z
}

async function visionOderSkip(opts: {
  skipVision: boolean
  mp4Pfad: string
  typ: AgentLongformModell
  zeitpunkte: AgentQaZeitpunkt[]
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

function formatKombinierterFokus(thema: string, hinweise: string, briefing: string[]): string {
  return [
    thema.trim() ? `Thema / Leitfrage: ${thema.trim()}` : '',
    hinweise.trim() ? `Creator-Hinweise: ${hinweise.trim()}` : '',
    briefing.length ? `Senior-Analyst Briefing:\n${briefing.map((b) => `- ${b}`).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

async function blockiereMitQa(opts: {
  aid: string | null
  score: number
  qa: AgentQaBericht
  analystBericht?: AgentAnalystBericht | null
  fehlerText: string
  fortschritt: number
  schritt: string
}) {
  if (opts.aid) {
    await aktualisiereAgentAuftrag(opts.aid, {
      status: 'qa_fehler',
      schritt: opts.schritt,
      fortschritt: opts.fortschritt,
      qa_bericht: opts.qa,
      ...(opts.analystBericht ? { analyst_bericht: opts.analystBericht } : {}),
      fehler: opts.fehlerText.slice(0, 1000),
      beendet_am: new Date().toISOString(),
    })
  }
}

/* -------------------------------------------------------------------------- */
/* MODELL 1: AKTIENANALYSE (13–15 Min Deep-Dive)                               */
/* -------------------------------------------------------------------------- */
async function verarbeiteAktienanalyse(
  auftrag: AgentAuftrag | null,
  params: {
    ticker: string
    isin: string | null
    thema: string
    hinweise: string
    projektId?: string | null
    privacy: YoutubePrivacy
    scriptOnly: boolean
    skipUpload: boolean
    skipVision: boolean
    forceUpload: boolean
  },
) {
  const aid = auftrag?.id ?? null
  let projektId: string
  let z: LongformProjektZustand
  let datenStand: string

  const altProjekt = params.projektId ? await ladeProjekt(params.projektId).catch(() => null) : null
  if (altProjekt) {
    projektId = altProjekt.id
    z = altProjekt.zustand
    datenStand = z.faktenblatt.exportDatum || new Date().toISOString()
  } else {
    await schrittUpdate(aid, `Hole frische Live-Daten für ${params.ticker}…`, 6)
    const frisch = await mitRetry(
      () => holeFrischeUnternehmensdaten({ ticker: params.ticker, isin: params.isin }),
      { versuche: 3, basisMs: 4000, label: `Live-Daten ${params.ticker}` },
    )
    datenStand = frisch.geholtAm
    await schrittUpdate(aid, `Erstelle Studio-Projekt & Moat-Bewertung (${frisch.firmenname})…`, 14, {
      firmenname: frisch.firmenname,
      isin: frisch.isin,
    })
    const combinedThema = formatKombinierterFokus(params.thema, params.hinweise, [])
    const projekt = await erstelleProjekt(frisch.exportEingabe, combinedThema, { moatNeu: true })
    projektId = projekt.id
    z = projekt.zustand
    if (z.investiert == null) {
      const depotFlag = await pruefeDepotPositionCli(frisch.ticker, frisch.firmenname)
      if (depotFlag != null) z = { ...z, investiert: depotFlag }
    }
  }

  await schrittUpdate(aid, `Analysten-Daten-Audit & Auto-Reparatur (${params.ticker})…`, 20, { projekt_id: projektId })
  const repairRes = await repariereUndVertiefeFaktenblatt({
    projektId,
    zustand: z,
    ticker: params.ticker,
    thema: params.thema,
    hinweise: params.hinweise,
  })
  z = repairRes.zustand
  if (repairRes.reparaturen.length) {
    log(`Daten-Reparaturen (${params.ticker}): ${repairRes.reparaturen.map((r) => `${r.aktion} [${r.erfolgreich ? 'OK' : 'FAIL'}]`).join(' | ')}`)
  }

  const dq = pruefeDatenQualitaetFaktenblatt(z.faktenblatt)
  const contentKritisch = [
    ...dq.checks.filter((c) => c.severity === 'error').map((c) => `${c.label}: ${c.detail}`),
    ...repairRes.auditNachher.punkte.filter((p) => p.severity === 'kritisch').map((p) => `${p.label}: ${p.detail}`),
  ]
  const contentWarnungen = [
    ...dq.checks.filter((c) => c.severity === 'warn').map((c) => `${c.label}: ${c.detail}`),
    ...repairRes.auditNachher.punkte.filter((p) => p.severity === 'warnung').map((p) => `${p.label}: ${p.detail}`),
  ]

  const analystBericht: AgentAnalystBericht = {
    modell: 'aktienanalyse',
    datenAuditVorher: repairRes.auditVorher,
    reparaturen: repairRes.reparaturen,
    datenAuditNachher: repairRes.auditNachher,
    analystBriefing: repairRes.analystBriefing,
    scriptReview: null,
    geprueftAm: new Date().toISOString(),
  }

  if (contentKritisch.length > 0 && !params.forceUpload) {
    if (aid) await aktualisiereAgentAuftrag(aid, { analyst_bericht: analystBericht }).catch(() => undefined)
    throw new Error(`Daten-Audit blockiert ${params.ticker} nach Reparaturversuch: ${contentKritisch.join('; ')}`)
  }

  z = {
    ...z,
    thema: formatKombinierterFokus(params.thema, params.hinweise, repairRes.analystBriefing),
  }

  const verlauf = await ladeVerlauf(projektId)
  const frueher = verlauf.flatMap((v) => v.kernphrasen)
  const dokumente = await ladeDokumente(z)

  const hatAlleKapitel = LONGFORM_AKTIVE_ABSCHNITTE.every((k) =>
    z.skript?.abschnitte.some((a) => a.id === k && a.saetze.length > 0),
  )

  if (!hatAlleKapitel) {
    await schrittUpdate(aid, 'Generiere Leitfrage & alle 7 Kapitel-Skripte…', 28, { analyst_bericht: analystBericht })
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
    await speichereProjekt(projektId, z)

    for (let i = 0; i < LONGFORM_AKTIVE_ABSCHNITTE.length; i++) {
      const abschnittId = LONGFORM_AKTIVE_ABSCHNITTE[i]!
      const fortschritt = 30 + Math.round(((i + 1) / LONGFORM_AKTIVE_ABSCHNITTE.length) * 18)
      await schrittUpdate(aid, `Schreibe Kapitel ${i + 1}/${LONGFORM_AKTIVE_ABSCHNITTE.length} (${abschnittId})…`, fortschritt)
      z = await ergaenzeKapitelAusExport(projektId, z)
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

  await schrittUpdate(aid, 'Senior-Analyst prüft & perfektioniert Skript (Selbstkontrolle)…', 50)
  const criticRes = await pruefeUndPerfektioniereAktienanalyseSkript({
    zustand: z,
    dokumente,
    frueher,
    thema: params.thema,
    hinweise: params.hinweise,
    analystBriefing: repairRes.analystBriefing,
    onStatus: (msg) => schrittUpdate(aid, msg, 52),
  })
  z = criticRes.zustand
  analystBericht.scriptReview = criticRes.review
  analystBericht.geprueftAm = new Date().toISOString()

  if (z.wiedergabeTempo !== LONGFORM_STANDARD_TEMPO) {
    z = { ...z, wiedergabeTempo: LONGFORM_STANDARD_TEMPO, kapitelDateien: undefined }
  }
  await speichereProjekt(projektId, z)
  if (aid) await aktualisiereAgentAuftrag(aid, { analyst_bericht: analystBericht }).catch(() => undefined)

  if (!criticRes.review.ok && !params.forceUpload) {
    throw new Error(`Script-Critic blockiert vor ElevenLabs (Score ${criticRes.review.gesamtScore}/100): ${criticRes.review.fazit}`)
  }

  if (params.scriptOnly) {
    await schrittUpdate(aid, `Skript & Analyst-Review fertig (Score ${criticRes.review.gesamtScore}/100, --script-only).`, 100, {
      analyst_bericht: analystBericht,
    })
    return
  }

  await schrittUpdate(aid, 'Erzeuge ElevenLabs-Stimme für alle Sätze…', 56)
  z = await bereiteStimmenFuerLongform(projektId, z)
  z = { ...z, musik: { aktiv: false, pegel: 0 } }
  await speichereProjekt(projektId, z)

  const mitSigniertenUrls = await mitUrls(z)
  let props = baueAnalyseProps(mitSigniertenUrls, [])
  if (!props) throw new Error('AktienAnalyseStudio-Props konnten nicht gebaut werden.')

  const ohneStimme = props.saetze.filter((s) => !s.audioUrl).length
  if (ohneStimme > 0) contentKritisch.push(`${ohneStimme} Sätze haben keine Audio-URL.`)

  let zeitpunkte = waehleLongformQaZeitpunkte(props, 22)
  let vorabVisionQa: AgentVisionQaBericht | null = null
  if (!params.skipVision) {
    await schrittUpdate(aid, 'Vorab Vision-QA (Keyframes vor Voll-Render)…', 66)
    vorabVisionQa = await pruefeCompositionVorabVisuell({
      composition: 'AktienAnalyseStudio',
      inputProps: props as unknown as Record<string, unknown>,
      typ: 'aktienanalyse',
      zeitpunkte,
      ticker: z.faktenblatt.ticker || params.ticker,
      firmenname: z.faktenblatt.firmenname,
    })

    // Autonome Selbstheilung bei Zahlen-Widerspruch im Bild vs. gesprochenem Satz
    if (!vorabVisionQa.ok && !params.forceUpload) {
      const widerspruch = vorabVisionQa.befunde.find((b) => b.status === 'fehler' && b.problemtyp === 'zahlen_widerspruch')
      const zp = widerspruch ? zeitpunkte.find((t) => t.id === widerspruch.frameId) : null
      const kapId = zp?.kapitelId as LongformAbschnittId | undefined
      if (widerspruch && kapId && z.skript) {
        await schrittUpdate(aid, `Vision-Self-Fix: Korrigiere Zahlen-Widerspruch in Kapitel ${kapId}…`, 67)
        const gefixt = await ueberarbeite({
          zustand: z,
          skript: z.skript,
          abschnittId: kapId,
          satzId: null,
          anweisung: `Behebe exakt diesen Zahlen-/Text-Widerspruch zum eingeblendeten Chart (${widerspruch.beschreibung}). Nutze nur Zahlen aus dem Faktenblatt.`,
          dokumente,
        })
        const abschnitte = z.skript.abschnitte.map((a) => (a.id === kapId ? { ...a, saetze: gefixt } : a))
        z = { ...z, skript: pruefeSkript({ ...z.skript, abschnitte }, { faktenblatt: z.faktenblatt, frueher }) }
        z = await bereiteStimmenFuerLongform(projektId, z)
        await speichereProjekt(projektId, z)
        const frischUrls = await mitUrls(z)
        props = baueAnalyseProps(frischUrls, [])!
        zeitpunkte = waehleLongformQaZeitpunkte(props, 22)
        vorabVisionQa = await pruefeCompositionVorabVisuell({
          composition: 'AktienAnalyseStudio',
          inputProps: props as unknown as Record<string, unknown>,
          typ: 'aktienanalyse',
          zeitpunkte,
          ticker: z.faktenblatt.ticker || params.ticker,
          firmenname: z.faktenblatt.firmenname,
        })
      }
    }

    if (!vorabVisionQa.ok && !params.forceUpload) {
      const qaVorab = fasseQaBerichtZusammen({
        content: { ok: contentKritisch.length === 0, kritischeFehler: contentKritisch, warnungen: contentWarnungen },
        audio: {
          ok: true,
          messung: { dauerSek: 0, hatAudio: true, hatVideo: true, meanVolumeDb: null, maxVolumeDb: null, stilleLuecken: [] },
          kritischeFehler: [],
          warnungen: ['Vorab-Check gestoppt vor Voll-Render.'],
        },
        vision: vorabVisionQa,
        datenStand,
      })
      await blockiereMitQa({
        aid,
        score: vorabVisionQa.score,
        qa: qaVorab,
        analystBericht,
        fortschritt: 67,
        schritt: `Vorab-QA blockiert Render (Score ${vorabVisionQa.score}/100)`,
        fehlerText: vorabVisionQa.befunde.filter((b) => b.status === 'fehler').map((b) => b.beschreibung).join(' | '),
      })
      throw new Error(`QA vorab gestoppt (${qaVorab.gesamtStatus}, Score ${vorabVisionQa.score}/100): Voll-Render gespart.`)
    }
  }

  await schrittUpdate(aid, 'Rendere Aktienanalyse-MP4 (1,1× Export)…', 68)
  const rendered = await rendereAktienAnalyse(props, {
    onProgress: erstelleRenderProgressHandler(aid, 'Rendere Aktienanalyse-MP4 (1,1×)', 68, 86),
  })

  await schrittUpdate(aid, 'Führe Audio- & Vision-Gegenchecks durch…', 86)
  const audioQa = await pruefeVideoAudio(rendered.ziel, 'aktienanalyse')
  const visionQa =
    vorabVisionQa ??
    (await visionOderSkip({
      skipVision: params.skipVision,
      mp4Pfad: rendered.ziel,
      typ: 'aktienanalyse',
      zeitpunkte,
      ticker: z.faktenblatt.ticker || params.ticker,
      firmenname: z.faktenblatt.firmenname,
    }))

  const qa = fasseQaBerichtZusammen({
    content: { ok: contentKritisch.length === 0, kritischeFehler: contentKritisch, warnungen: contentWarnungen },
    audio: audioQa,
    vision: visionQa,
    datenStand,
  })

  if (!qa.uploadErlaubt && !params.forceUpload) {
    await blockiereMitQa({
      aid,
      score: qa.vision.score,
      qa,
      analystBericht,
      fortschritt: 90,
      schritt: `QA blockiert Upload (Score ${qa.vision.score}/100)`,
      fehlerText: [...qa.content.kritischeFehler, ...qa.audio.kritischeFehler, ...qa.vision.befunde.filter((b) => b.status === 'fehler').map((b) => b.beschreibung)].join(' | '),
    })
    throw new Error(`QA gestoppt (${qa.gesamtStatus}): Upload verhindert.`)
  }

  const finalUrls = await mitUrls(z)
  const titel = baueLongformYoutubeTitel(finalUrls)
  const thumbnails = await erstelleUndSpeichereAgentThumbnails({
    aid,
    kontext: extrahiereThumbnailKontextAusLongformZustand(finalUrls, titel, finalUrls.faktenblatt.logoUrl),
    mp4Pfad: rendered.ziel,
  })
  analystBericht.packaging = { titel, ...(thumbnails ? { thumbnails } : {}) }

  if (params.skipUpload) {
    if (aid) {
      await aktualisiereAgentAuftrag(aid, {
        status: qa.gesamtStatus === 'WARN' ? 'qa_warnung' : 'fertig',
        schritt: `Lokal fertig (--skip-upload): ${rendered.dateiname}`,
        fortschritt: 100,
        qa_bericht: qa,
        analyst_bericht: analystBericht,
        beendet_am: new Date().toISOString(),
      })
    }
    log(`Fertig (ohne Upload): ${rendered.ziel}`)
    return
  }

  await schrittUpdate(aid, `Lade Aktienanalyse auf YouTube (${params.privacy}) hoch…`, 93)
  const up = await ladeLongformVideoAufYoutubeHoch({
    filePath: rendered.ziel,
    title: titel,
    description: baueLongformYoutubeBeschreibung(finalUrls, katalog),
    tags: baueLongformYoutubeTags(finalUrls),
    privacy: params.privacy,
  })
  const watchUrl = youtubeWatchUrl(up.videoId)
  const endStatus = qa.gesamtStatus === 'WARN' ? 'qa_warnung' : 'fertig'
  if (aid && auftrag) {
    await aktualisiereAgentAuftrag(aid, {
      status: endStatus,
      schritt: `Hochgeladen (${params.privacy})`,
      fortschritt: 100,
      youtube_video_id: up.videoId,
      youtube_url: watchUrl,
      studio_url: up.studioUrl,
      qa_bericht: qa,
      analyst_bericht: analystBericht,
      beendet_am: new Date().toISOString(),
    })
    await sendeAgentWebPush({
      status: endStatus,
      auftrag: { ...auftrag, youtubeUrl: watchUrl, studioUrl: up.studioUrl },
      detail: `${titel} (${params.privacy}) wurde hochgeladen.`,
    })
  }
  log(`YouTube-Upload fertig: ${watchUrl} | Studio: ${up.studioUrl}`)
}

/* -------------------------------------------------------------------------- */
/* MODELL 2: AKTIENDUELL (Head-to-Head Stock Duel, 13–15 Min)                 */
/* -------------------------------------------------------------------------- */
async function verarbeiteAktienduell(
  auftrag: AgentAuftrag | null,
  params: {
    tickerA: string
    tickerB: string
    thema: string
    hinweise: string
    privacy: YoutubePrivacy
    scriptOnly: boolean
    skipUpload: boolean
    skipVision: boolean
    forceUpload: boolean
  },
) {
  const aid = auftrag?.id ?? null
  const slug = `${params.tickerA}-VS-${params.tickerB}`
  const projectId = `${slug}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}`
  const projectDir = safeDuelProjectDir(projectId)
  const userNotesCombined = [params.thema, params.hinweise].filter(Boolean).join('\n')

  await schrittUpdate(aid, `Lade Live-Daten, 10Y-Backtest & Filings für ${params.tickerA} vs ${params.tickerB}…`, 8)
  const rawComparison = await mitRetry(
    () =>
      loadDuelComparisonData({
        tickerA: params.tickerA,
        tickerB: params.tickerB,
        userNotes: userNotesCombined || undefined,
        excludeGrossMargin: detectExcludeGrossMarginFromNotes(userNotesCombined),
      }),
    { versuche: 3, basisMs: 4000, label: `Duel-Loader ${slug}` },
  )
  const datenStand = rawComparison.loadedAt

  await schrittUpdate(
    aid,
    `Analysten-Daten-Audit & Auto-Reparatur (${rawComparison.companyA.companyName} vs ${rawComparison.companyB.companyName})…`,
    18,
    {
      firmenname: rawComparison.companyA.companyName,
      firmenname_b: rawComparison.companyB.companyName,
    },
  )
  const repairRes = await repariereUndVertiefeDuel({
    comparison: rawComparison,
    thema: params.thema,
    hinweise: params.hinweise,
  })
  const cmp = repairRes.comparison

  const contentKritisch = repairRes.auditNachher.punkte
    .filter((p) => p.severity === 'kritisch')
    .map((p) => `${p.label}: ${p.detail}`)
  const contentWarnungen = [
    ...cmp.warnings,
    ...repairRes.auditNachher.punkte.filter((p) => p.severity === 'warnung').map((p) => `${p.label}: ${p.detail}`),
  ]

  const analystBericht: AgentAnalystBericht = {
    modell: 'aktienduell',
    datenAuditVorher: repairRes.auditVorher,
    reparaturen: repairRes.reparaturen,
    datenAuditNachher: repairRes.auditNachher,
    analystBriefing: repairRes.analystBriefing,
    scriptReview: null,
    geprueftAm: new Date().toISOString(),
  }

  if (contentKritisch.length > 0 && !params.forceUpload) {
    if (aid) await aktualisiereAgentAuftrag(aid, { analyst_bericht: analystBericht }).catch(() => undefined)
    throw new Error(`Duel Daten-Audit blockiert ${slug}: ${contentKritisch.join('; ')}`)
  }

  await schrittUpdate(aid, `Generiere 7-Kapitel-Duel-Skript (${slug})…`, 28, { analyst_bericht: analystBericht })
  const combinedAngle = formatKombinierterFokus(params.thema, params.hinweise, repairRes.analystBriefing)
  let plan: DuelVideoPlan = await generiereDuelVideoPlan({
    projectId,
    comparison: cmp,
    customAngle: combinedAngle || undefined,
  })

  await schrittUpdate(aid, 'Senior-Analyst prüft & perfektioniert Duel-Skript (Selbstkontrolle)…', 44)
  const criticRes = await pruefeUndPerfektioniereDuelSkript({
    plan,
    thema: params.thema,
    hinweise: params.hinweise,
    analystBriefing: repairRes.analystBriefing,
    onStatus: (msg) => schrittUpdate(aid, msg, 48),
  })
  plan = criticRes.plan
  analystBericht.scriptReview = criticRes.review
  analystBericht.geprueftAm = new Date().toISOString()

  if (aid) await aktualisiereAgentAuftrag(aid, { analyst_bericht: analystBericht }).catch(() => undefined)

  if (!criticRes.review.ok && !params.forceUpload) {
    throw new Error(`Duel Script-Critic blockiert vor ElevenLabs (Score ${criticRes.review.gesamtScore}/100): ${criticRes.review.fazit}`)
  }

  if (params.scriptOnly) {
    await fs.mkdir(projectDir, { recursive: true })
    await fs.writeFile(path.join(projectDir, 'duel-plan.json'), JSON.stringify(plan, null, 2), 'utf8')
    await schrittUpdate(aid, `Duel-Skript & Review fertig (Score ${criticRes.review.gesamtScore}/100, --script-only).`, 100, {
      analyst_bericht: analystBericht,
    })
    return
  }

  await schrittUpdate(aid, 'Vertone alle 7 Duel-Kapitel per ElevenLabs (Hash-Cache)…', 54)
  const vertonteKapitel = []
  for (let i = 0; i < plan.chapters.length; i++) {
    const ch = plan.chapters[i]!
    const prev = plan.chapters[i - 1]?.ttsText
    const next = plan.chapters[i + 1]?.ttsText
    const res = await mitRetry(
      () =>
        vertoneDuelKapitelMitCache({
          projectId,
          chapter: ch,
          prevTtsText: prev,
          nextTtsText: next,
        }),
      { versuche: 3, basisMs: 3000, label: `Duel TTS Kap ${ch.nummer}` },
    )
    vertonteKapitel.push(res.chapter)
  }
  plan = {
    ...plan,
    chapters: vertonteKapitel,
    musicEnabled: false,
    musicVolume: 0,
    backgroundMusicSrc: null,
    musicTracks: undefined,
    updatedAt: new Date().toISOString(),
  }

  plan.youtubeChapters = computeDuelRemotionYoutubeChapters(plan)
  plan.youtubeMeta.description = aktualisiereDuelBeschreibung(plan)
  analystBericht.packaging = {
    titel: plan.youtubeMeta.title,
    titleOptions: plan.youtubeMeta.titleOptions,
    pinnedComment: plan.youtubeMeta.pinnedComment,
    youtubeChapters: plan.youtubeChapters,
  }

  let zeitpunkte = waehleDuelQaZeitpunkte(plan, 21)
  let vorabVisionQa: AgentVisionQaBericht | null = null
  if (!params.skipVision) {
    await schrittUpdate(aid, 'Vorab Vision-QA (StockDuel Keyframes)…', 66)
    const cleanPropsForStill = {
      ...plan,
      backgroundMusicSrc: null,
      musicTracks: undefined,
      chapters: plan.chapters.map((c) => ({ ...c, audioPath: null })),
    }
    vorabVisionQa = await pruefeCompositionVorabVisuell({
      composition: 'StockDuel',
      inputProps: cleanPropsForStill as unknown as Record<string, unknown>,
      typ: 'aktienduell',
      zeitpunkte,
      ticker: slug,
      firmenname: `${plan.companyAName} vs. ${plan.companyBName}`,
    })

    if (!vorabVisionQa.ok && !params.forceUpload) {
      const widerspruch = vorabVisionQa.befunde.find((b) => b.status === 'fehler' && b.problemtyp === 'zahlen_widerspruch')
      const zp = widerspruch ? zeitpunkte.find((t) => t.id === widerspruch.frameId) : null
      const kapId = zp?.kapitelId as DuelKapitelId | undefined
      const ch = kapId ? plan.chapters.find((c) => c.id === kapId) : null
      if (widerspruch && ch) {
        await schrittUpdate(aid, `Vision-Self-Fix: Korrigiere Duel-Kapitel ${ch.id}…`, 67)
        const fixedCh = await schreibeDuelKapitelPerChatUm({
          comparison: plan.comparison,
          chapter: ch,
          instruction: `Behebe exakt diesen Zahlen-/Text-Widerspruch zum eingeblendeten Chart (${widerspruch.beschreibung}).`,
        })
        const voiced = await vertoneDuelKapitelMitCache({ projectId, chapter: fixedCh })
        plan = {
          ...plan,
          chapters: plan.chapters.map((c) => (c.id === ch.id ? voiced.chapter : c)),
        }
        plan.youtubeChapters = computeDuelRemotionYoutubeChapters(plan)
        plan.youtubeMeta.description = aktualisiereDuelBeschreibung(plan)
        zeitpunkte = waehleDuelQaZeitpunkte(plan, 21)
        const recheckProps = {
          ...plan,
          backgroundMusicSrc: null,
          musicTracks: undefined,
          chapters: plan.chapters.map((c) => ({ ...c, audioPath: null })),
        }
        vorabVisionQa = await pruefeCompositionVorabVisuell({
          composition: 'StockDuel',
          inputProps: recheckProps as unknown as Record<string, unknown>,
          typ: 'aktienduell',
          zeitpunkte,
          ticker: slug,
          firmenname: `${plan.companyAName} vs. ${plan.companyBName}`,
        })
      }
    }

    if (!vorabVisionQa.ok && !params.forceUpload) {
      const qaVorab = fasseQaBerichtZusammen({
        content: { ok: contentKritisch.length === 0, kritischeFehler: contentKritisch, warnungen: contentWarnungen },
        audio: {
          ok: true,
          messung: { dauerSek: 0, hatAudio: true, hatVideo: true, meanVolumeDb: null, maxVolumeDb: null, stilleLuecken: [] },
          kritischeFehler: [],
          warnungen: ['Vorab-Check gestoppt vor Voll-Render.'],
        },
        vision: vorabVisionQa,
        datenStand,
      })
      await blockiereMitQa({
        aid,
        score: vorabVisionQa.score,
        qa: qaVorab,
        analystBericht,
        fortschritt: 67,
        schritt: `Vorab-QA blockiert Render (Score ${vorabVisionQa.score}/100)`,
        fehlerText: vorabVisionQa.befunde.filter((b) => b.status === 'fehler').map((b) => b.beschreibung).join(' | '),
      })
      throw new Error(`Duel QA vorab gestoppt (${qaVorab.gesamtStatus}, Score ${vorabVisionQa.score}/100).`)
    }
  }

  await schrittUpdate(aid, 'Rendere StockDuel-MP4 (1,1× Export)…', 68)
  const rendered = await rendereStockDuel(plan, projectDir, {
    onProgress: erstelleRenderProgressHandler(aid, 'Rendere StockDuel-MP4 (1,1×)', 68, 86),
  })

  await schrittUpdate(aid, 'Führe Audio- & Vision-Gegenchecks durch…', 86)
  const audioQa = await pruefeVideoAudio(rendered.ziel, 'aktienduell')
  const visionQa =
    vorabVisionQa ??
    (await visionOderSkip({
      skipVision: params.skipVision,
      mp4Pfad: rendered.ziel,
      typ: 'aktienduell',
      zeitpunkte,
      ticker: slug,
      firmenname: `${plan.companyAName} vs. ${plan.companyBName}`,
    }))

  const qa = fasseQaBerichtZusammen({
    content: { ok: contentKritisch.length === 0, kritischeFehler: contentKritisch, warnungen: contentWarnungen },
    audio: audioQa,
    vision: visionQa,
    datenStand,
  })

  if (!qa.uploadErlaubt && !params.forceUpload) {
    await blockiereMitQa({
      aid,
      score: qa.vision.score,
      qa,
      analystBericht,
      fortschritt: 90,
      schritt: `QA blockiert Upload (Score ${qa.vision.score}/100)`,
      fehlerText: [...qa.content.kritischeFehler, ...qa.audio.kritischeFehler, ...qa.vision.befunde.filter((b) => b.status === 'fehler').map((b) => b.beschreibung)].join(' | '),
    })
    throw new Error(`Duel QA gestoppt (${qa.gesamtStatus}): Upload verhindert.`)
  }

  const duelThumbs = await erstelleUndSpeichereAgentThumbnails({
    aid,
    kontext: extrahiereThumbnailKontextAusDuelPlan(plan),
    mp4Pfad: rendered.ziel,
    extraOutputDir: projectDir,
  })
  if (duelThumbs) {
    analystBericht.packaging = {
      titel: plan.youtubeMeta.title,
      titleOptions: plan.youtubeMeta.titleOptions,
      pinnedComment: plan.youtubeMeta.pinnedComment,
      youtubeChapters: plan.youtubeChapters,
      thumbnails: duelThumbs,
    }
  }

  if (params.skipUpload) {
    if (aid) {
      await aktualisiereAgentAuftrag(aid, {
        status: qa.gesamtStatus === 'WARN' ? 'qa_warnung' : 'fertig',
        schritt: `Lokal fertig (--skip-upload): ${rendered.dateiname}`,
        fortschritt: 100,
        qa_bericht: qa,
        analyst_bericht: analystBericht,
        beendet_am: new Date().toISOString(),
      })
    }
    log(`Aktienduell fertig (ohne Upload): ${rendered.ziel}`)
    return
  }

  await schrittUpdate(aid, `Lade Aktienduell auf YouTube (${params.privacy}) hoch…`, 93)
  const up = await ladeLongformVideoAufYoutubeHoch({
    filePath: rendered.ziel,
    title: plan.youtubeMeta.title.slice(0, 100),
    description: plan.youtubeMeta.description,
    tags: plan.youtubeMeta.tags,
    privacy: params.privacy,
  })
  const watchUrl = youtubeWatchUrl(up.videoId)
  const endStatus = qa.gesamtStatus === 'WARN' ? 'qa_warnung' : 'fertig'
  if (aid && auftrag) {
    await aktualisiereAgentAuftrag(aid, {
      status: endStatus,
      schritt: `Hochgeladen (${params.privacy})`,
      fortschritt: 100,
      youtube_video_id: up.videoId,
      youtube_url: watchUrl,
      studio_url: up.studioUrl,
      qa_bericht: qa,
      analyst_bericht: analystBericht,
      beendet_am: new Date().toISOString(),
    })
    await sendeAgentWebPush({
      status: endStatus,
      auftrag: { ...auftrag, youtubeUrl: watchUrl, studioUrl: up.studioUrl },
      detail: `${plan.youtubeMeta.title} (${params.privacy}) wurde hochgeladen.`,
    })
  }
  log(`StockDuel YouTube-Upload fertig: ${watchUrl} | Studio: ${up.studioUrl}`)
}

/* -------------------------------------------------------------------------- */
/* MODELL 3: QUARTERLY EARNINGS (6,5–8 Min)                                   */
/* -------------------------------------------------------------------------- */
async function verarbeiteQuarterlyEarnings(
  auftrag: AgentAuftrag | null,
  params: {
    ticker: string
    isin: string | null
    firmenname: string | null
    quartal: string | null
    thema: string
    hinweise: string
    privacy: YoutubePrivacy
    scriptOnly: boolean
    skipUpload: boolean
    skipVision: boolean
    forceUpload: boolean
  },
) {
  const aid = auftrag?.id ?? null
  await schrittUpdate(aid, `Sammle live Earnings-Release, 10-Q, Call & Konsens für ${params.ticker}…`, 10)
  const collected = await mitRetry(
    () =>
      sammleAutonomeEarningsDaten({
        ticker: params.ticker,
        isin: params.isin,
        firmenname: params.firmenname,
        quartalHint: params.quartal,
        thema: params.thema,
        hinweise: params.hinweise,
      }),
    { versuche: 3, basisMs: 4000, label: `Earnings-Autodata ${params.ticker}` },
  )

  await schrittUpdate(
    aid,
    `Analysten-Daten-Audit & Auto-Reparatur (${collected.extraction.companyName} ${collected.extraction.quarterLabel})…`,
    22,
    {
      firmenname: collected.extraction.companyName,
      quartal: collected.extraction.quarterLabel,
    },
  )

  const repairRes = await repariereUndVertiefeEarnings({
    extraction: collected.extraction,
    corpusText: collected.corpusText,
    rawInput: collected.rawInput,
    thema: params.thema,
    hinweise: params.hinweise,
  })
  const ex = repairRes.extraction

  const contentKritisch = repairRes.auditNachher.punkte
    .filter((p) => p.severity === 'kritisch')
    .map((p) => `${p.label}: ${p.detail}`)
  const contentWarnungen = [
    ...ex.warnings,
    ...repairRes.auditNachher.punkte.filter((p) => p.severity === 'warnung').map((p) => `${p.label}: ${p.detail}`),
  ]

  const analystBericht: AgentAnalystBericht = {
    modell: 'quarterly_earnings',
    datenAuditVorher: repairRes.auditVorher,
    reparaturen: repairRes.reparaturen,
    datenAuditNachher: repairRes.auditNachher,
    analystBriefing: repairRes.analystBriefing,
    scriptReview: null,
    quellenLog: collected.quellenLog,
    geprueftAm: new Date().toISOString(),
  }

  if (contentKritisch.length > 0 && !params.forceUpload) {
    if (aid) await aktualisiereAgentAuftrag(aid, { analyst_bericht: analystBericht }).catch(() => undefined)
    throw new Error(`Earnings Daten-Audit blockiert ${params.ticker}: ${contentKritisch.join('; ')}`)
  }

  const projectId = `${ex.ticker}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}`
  const projectDir = safeEarningsProjectDir(projectId)
  const combinedAngle = formatKombinierterFokus(params.thema, params.hinweise, repairRes.analystBriefing)

  await schrittUpdate(aid, `Generiere 4-Kapitel-Earnings-Skript (${ex.quarterLabel})…`, 32, {
    analyst_bericht: analystBericht,
  })
  let plan: EarningsVideoPlan = await generiereEarningsVideoPlan({
    projectId,
    extraction: ex,
    owned: collected.owned,
    logoUrl: collected.logoUrl,
    customAngle: combinedAngle || undefined,
  })

  await schrittUpdate(aid, 'Senior-Analyst prüft & perfektioniert Earnings-Skript (Selbstkontrolle)…', 44)
  const criticRes = await pruefeUndPerfektioniereEarningsSkript({
    plan,
    thema: params.thema,
    hinweise: params.hinweise,
    analystBriefing: repairRes.analystBriefing,
    onStatus: (msg) => schrittUpdate(aid, msg, 48),
  })
  plan = criticRes.plan
  analystBericht.scriptReview = criticRes.review
  analystBericht.geprueftAm = new Date().toISOString()

  if (aid) await aktualisiereAgentAuftrag(aid, { analyst_bericht: analystBericht }).catch(() => undefined)

  if (!criticRes.review.ok && !params.forceUpload) {
    throw new Error(`Earnings Script-Critic blockiert vor ElevenLabs (Score ${criticRes.review.gesamtScore}/100): ${criticRes.review.fazit}`)
  }

  if (params.scriptOnly) {
    await fs.mkdir(projectDir, { recursive: true })
    await fs.writeFile(path.join(projectDir, 'earnings-plan.json'), JSON.stringify(plan, null, 2), 'utf8')
    await schrittUpdate(aid, `Earnings-Skript & Review fertig (Score ${criticRes.review.gesamtScore}/100, --script-only).`, 100, {
      analyst_bericht: analystBericht,
    })
    return
  }

  await schrittUpdate(aid, 'Vertone alle 4 Earnings-Kapitel per ElevenLabs (Hash-Cache)…', 55)
  const vertonteKapitel = []
  for (let i = 0; i < plan.chapters.length; i++) {
    const ch = plan.chapters[i]!
    const prev = plan.chapters[i - 1]?.ttsText
    const next = plan.chapters[i + 1]?.ttsText
    const res = await mitRetry(
      () =>
        vertoneEarningsKapitelMitCache({
          projectId,
          chapter: ch,
          prevTtsText: prev,
          nextTtsText: next,
        }),
      { versuche: 3, basisMs: 3000, label: `Earnings TTS Kap ${ch.nummer}` },
    )
    vertonteKapitel.push(res.chapter)
  }
  plan = {
    ...plan,
    chapters: vertonteKapitel,
    musicEnabled: false,
    musicVolume: 0,
    backgroundMusicSrc: null,
    musicTracks: undefined,
    updatedAt: new Date().toISOString(),
  }
  plan.youtubeChapters = computeRemotionYoutubeChapters(plan)
  plan.youtubeMeta.description = aktualisiereEarningsBeschreibung(plan)
  analystBericht.packaging = {
    titel: plan.youtubeMeta.title,
    titleOptions: plan.youtubeMeta.titleOptions,
    pinnedComment: plan.youtubeMeta.pinnedComment,
    youtubeChapters: plan.youtubeChapters,
  }

  let zeitpunkte = waehleEarningsQaZeitpunkte(plan, 12)
  let vorabVisionQa: AgentVisionQaBericht | null = null
  if (!params.skipVision) {
    await schrittUpdate(aid, 'Vorab Vision-QA (QuarterlyEarnings Keyframes)…', 65)
    const cleanPropsForStill = {
      ...plan,
      backgroundMusicSrc: null,
      chapters: plan.chapters.map((c) => ({ ...c, audioPath: null })),
    }
    vorabVisionQa = await pruefeCompositionVorabVisuell({
      composition: 'QuarterlyEarnings',
      inputProps: cleanPropsForStill as unknown as Record<string, unknown>,
      typ: 'quarterly_earnings',
      zeitpunkte,
      ticker: plan.ticker,
      firmenname: plan.companyName,
    })

    if (!vorabVisionQa.ok && !params.forceUpload) {
      const widerspruch = vorabVisionQa.befunde.find((b) => b.status === 'fehler' && b.problemtyp === 'zahlen_widerspruch')
      const zp = widerspruch ? zeitpunkte.find((t) => t.id === widerspruch.frameId) : null
      const kapId = zp?.kapitelId as EarningsKapitelId | undefined
      const ch = kapId ? plan.chapters.find((c) => c.id === kapId) : null
      if (widerspruch && ch) {
        await schrittUpdate(aid, `Vision-Self-Fix: Korrigiere Earnings-Kapitel ${ch.id}…`, 66)
        const fixedCh = await schreibeEarningsKapitelUm({
          extraction: plan.extraction,
          chapter: ch,
          owned: plan.owned,
          customAngle: combinedAngle,
          instruction: `Behebe exakt diesen Zahlen-/Text-Widerspruch zum eingeblendeten Chart (${widerspruch.beschreibung}).`,
        })
        const voiced = await vertoneEarningsKapitelMitCache({ projectId, chapter: fixedCh })
        plan = {
          ...plan,
          chapters: plan.chapters.map((c) => (c.id === ch.id ? voiced.chapter : c)),
        }
        plan.youtubeChapters = computeRemotionYoutubeChapters(plan)
        plan.youtubeMeta.description = aktualisiereEarningsBeschreibung(plan)
        zeitpunkte = waehleEarningsQaZeitpunkte(plan, 12)
        const recheckProps = {
          ...plan,
          backgroundMusicSrc: null,
          chapters: plan.chapters.map((c) => ({ ...c, audioPath: null })),
        }
        vorabVisionQa = await pruefeCompositionVorabVisuell({
          composition: 'QuarterlyEarnings',
          inputProps: recheckProps as unknown as Record<string, unknown>,
          typ: 'quarterly_earnings',
          zeitpunkte,
          ticker: plan.ticker,
          firmenname: plan.companyName,
        })
      }
    }

    if (!vorabVisionQa.ok && !params.forceUpload) {
      const qaVorab = fasseQaBerichtZusammen({
        content: { ok: contentKritisch.length === 0, kritischeFehler: contentKritisch, warnungen: contentWarnungen },
        audio: {
          ok: true,
          messung: { dauerSek: 0, hatAudio: true, hatVideo: true, meanVolumeDb: null, maxVolumeDb: null, stilleLuecken: [] },
          kritischeFehler: [],
          warnungen: ['Vorab-Check gestoppt vor Voll-Render.'],
        },
        vision: vorabVisionQa,
        datenStand: collected.datenStand,
      })
      await blockiereMitQa({
        aid,
        score: vorabVisionQa.score,
        qa: qaVorab,
        analystBericht,
        fortschritt: 67,
        schritt: `Vorab-QA blockiert Render (Score ${vorabVisionQa.score}/100)`,
        fehlerText: vorabVisionQa.befunde.filter((b) => b.status === 'fehler').map((b) => b.beschreibung).join(' | '),
      })
      throw new Error(`Earnings QA vorab gestoppt (${qaVorab.gesamtStatus}, Score ${vorabVisionQa.score}/100).`)
    }
  }

  await schrittUpdate(aid, 'Rendere QuarterlyEarnings-MP4…', 68)
  const rendered = await rendereQuarterlyEarnings(plan, projectDir, {
    onProgress: erstelleRenderProgressHandler(aid, 'Rendere Earnings-MP4', 68, 86),
  })

  await schrittUpdate(aid, 'Führe Audio- & Vision-Gegenchecks durch…', 86)
  const audioQa = await pruefeVideoAudio(rendered.ziel, 'quarterly_earnings')
  const visionQa =
    vorabVisionQa ??
    (await visionOderSkip({
      skipVision: params.skipVision,
      mp4Pfad: rendered.ziel,
      typ: 'quarterly_earnings',
      zeitpunkte,
      ticker: plan.ticker,
      firmenname: plan.companyName,
    }))

  const qa = fasseQaBerichtZusammen({
    content: { ok: contentKritisch.length === 0, kritischeFehler: contentKritisch, warnungen: contentWarnungen },
    audio: audioQa,
    vision: visionQa,
    datenStand: collected.datenStand,
  })

  if (!qa.uploadErlaubt && !params.forceUpload) {
    await blockiereMitQa({
      aid,
      score: qa.vision.score,
      qa,
      analystBericht,
      fortschritt: 90,
      schritt: `QA blockiert Upload (Score ${qa.vision.score}/100)`,
      fehlerText: [...qa.content.kritischeFehler, ...qa.audio.kritischeFehler, ...qa.vision.befunde.filter((b) => b.status === 'fehler').map((b) => b.beschreibung)].join(' | '),
    })
    throw new Error(`Earnings QA gestoppt (${qa.gesamtStatus}): Upload verhindert.`)
  }

  const earningsThumbs = await erstelleUndSpeichereAgentThumbnails({
    aid,
    kontext: extrahiereThumbnailKontextAusEarningsPlan(plan),
    mp4Pfad: rendered.ziel,
    extraOutputDir: projectDir,
  })
  if (earningsThumbs) {
    analystBericht.packaging = {
      titel: plan.youtubeMeta.title,
      titleOptions: plan.youtubeMeta.titleOptions,
      pinnedComment: plan.youtubeMeta.pinnedComment,
      youtubeChapters: plan.youtubeChapters,
      thumbnails: earningsThumbs,
    }
  }

  if (params.skipUpload) {
    if (aid) {
      await aktualisiereAgentAuftrag(aid, {
        status: qa.gesamtStatus === 'WARN' ? 'qa_warnung' : 'fertig',
        schritt: `Lokal fertig (--skip-upload): ${rendered.dateiname}`,
        fortschritt: 100,
        qa_bericht: qa,
        analyst_bericht: analystBericht,
        beendet_am: new Date().toISOString(),
      })
    }
    log(`Quarterly Earnings fertig (ohne Upload): ${rendered.ziel}`)
    return
  }

  await schrittUpdate(aid, `Lade Quarterly Earnings auf YouTube (${params.privacy}) hoch…`, 93)
  const up = await ladeLongformVideoAufYoutubeHoch({
    filePath: rendered.ziel,
    title: plan.youtubeMeta.title.slice(0, 100),
    description: plan.youtubeMeta.description,
    tags: plan.youtubeMeta.tags,
    privacy: params.privacy,
  })
  const watchUrl = youtubeWatchUrl(up.videoId)
  const endStatus = qa.gesamtStatus === 'WARN' ? 'qa_warnung' : 'fertig'
  if (aid && auftrag) {
    await aktualisiereAgentAuftrag(aid, {
      status: endStatus,
      schritt: `Hochgeladen (${params.privacy})`,
      fortschritt: 100,
      youtube_video_id: up.videoId,
      youtube_url: watchUrl,
      studio_url: up.studioUrl,
      qa_bericht: qa,
      analyst_bericht: analystBericht,
      beendet_am: new Date().toISOString(),
    })
    await sendeAgentWebPush({
      status: endStatus,
      auftrag: { ...auftrag, youtubeUrl: watchUrl, studioUrl: up.studioUrl },
      detail: `${plan.youtubeMeta.title} (${params.privacy}) wurde hochgeladen.`,
    })
  }
  log(`Quarterly Earnings YouTube-Upload fertig: ${watchUrl} | Studio: ${up.studioUrl}`)
}

const WORKER_LOCK_DATEI = path.join(process.cwd(), 'out', 'youtube', '.agent-worker.lock.json')

function schreibeWorkerLock(pid: number) {
  try {
    const dir = path.dirname(WORKER_LOCK_DATEI)
    if (!existsSync(dir)) return
    writeFileSync(
      WORKER_LOCK_DATEI,
      JSON.stringify({ pid, startedAt: new Date().toISOString(), quelle: 'worker' }),
      'utf8',
    )
  } catch {
    /* ignore */
  }
}

function entferneWorkerLockWennMeiner(pid: number) {
  try {
    if (!existsSync(WORKER_LOCK_DATEI)) return
    const cur = JSON.parse(readFileSync(WORKER_LOCK_DATEI, 'utf8')) as { pid?: number }
    if (cur?.pid === pid) rmSync(WORKER_LOCK_DATEI, { force: true })
  } catch {
    /* ignore */
  }
}

async function bearbeiteAuftrag(auftrag: AgentAuftrag, opts: WorkerOpts) {
  const claimed = await beansprucheAgentAuftrag(auftrag.id, 'Starte autonomen Longform-Agenten…')
  if (!claimed) {
    log(`Überspringe ${auftrag.ticker} (${auftrag.id}) — bereits von anderer Instanz übernommen.`)
    return
  }
  await aktualisiereWorkerHeartbeat({
    mode: opts.watch ? 'watch' : 'oneshot',
    currentJobId: claimed.id,
    hostname: os.hostname(),
  })

  resetGeminiPipelineUsage()
  try {
    if (claimed.typ === 'aktienduell') {
      const pair = claimed.tickerB
        ? { tickerA: claimed.ticker, tickerB: claimed.tickerB }
        : parseDuelPair(claimed.ticker)
      if (!pair) throw new Error(`Aktienduell benötigt zwei Ticker (bekommen: ${claimed.ticker}).`)
      await verarbeiteAktienduell(claimed, {
        tickerA: pair.tickerA,
        tickerB: pair.tickerB,
        thema: claimed.thema,
        hinweise: claimed.hinweise,
        privacy: claimed.privacy,
        scriptOnly: opts.scriptOnly,
        skipUpload: opts.skipUpload,
        skipVision: opts.skipVision,
        forceUpload: opts.forceUpload,
      })
    } else if (claimed.typ === 'quarterly_earnings') {
      await verarbeiteQuarterlyEarnings(claimed, {
        ticker: claimed.ticker,
        isin: claimed.isin,
        firmenname: claimed.firmenname,
        quartal: claimed.quartal,
        thema: claimed.thema,
        hinweise: claimed.hinweise,
        privacy: claimed.privacy,
        scriptOnly: opts.scriptOnly,
        skipUpload: opts.skipUpload,
        skipVision: opts.skipVision,
        forceUpload: opts.forceUpload,
      })
    } else {
      await verarbeiteAktienanalyse(claimed, {
        ticker: claimed.ticker,
        isin: claimed.isin,
        thema: claimed.thema,
        hinweise: claimed.hinweise,
        projektId: claimed.projektId,
        privacy: claimed.privacy,
        scriptOnly: opts.scriptOnly,
        skipUpload: opts.skipUpload,
        skipVision: opts.skipVision,
        forceUpload: opts.forceUpload,
      })
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    log(`FEHLER bei ${claimed.ticker} (${claimed.typ}): ${msg}`)
    const istQaStopp = msg.includes('QA gestoppt') || msg.includes('QA vorab gestoppt')
    await planeAutomatischenRetryOderFehler({
      auftrag: claimed,
      fehler: msg,
      istQaStopp,
    }).catch(() => undefined)
  } finally {
    druckeGeminiUsageLog(log)
    await aktualisiereWorkerHeartbeat({
      mode: opts.watch ? 'watch' : 'oneshot',
      currentJobId: null,
      hostname: os.hostname(),
    })
  }
}

async function einmalAusfuehren(opts: WorkerOpts) {
  await aktualisiereWorkerHeartbeat({
    mode: opts.watch ? 'watch' : 'oneshot',
    currentJobId: null,
    hostname: os.hostname(),
  })

  const recovered = await stelleHaengendeAuftraegeWiederHer(25).catch(() => 0)
  if (recovered > 0) {
    log(`${recovered} hängende(n) Auftrag/Aufträge automatisch zur Wiederaufnahme freigegeben.`)
  }

  if (opts.planDatei) {
    const roh = JSON.parse(await fs.readFile(path.resolve(opts.planDatei), 'utf8')) as {
      geplantFuer?: string
      typ?: string
      ticker: string
      tickerB?: string
      thema?: string
      hinweise?: string
      quartal?: string
      wochentag?: string
      uhrzeit?: string
      privacy?: YoutubePrivacy
    }[]
    await legeAgentAuftraegeAn(
      roh.map((r) => ({
        geplantFuer: r.geplantFuer,
        typ: parseModellArg(r.typ ?? 'aktienanalyse'),
        ticker: r.ticker,
        tickerB: r.tickerB,
        thema: r.thema ?? '',
        hinweise: r.hinweise ?? '',
        quartal: r.quartal ?? null,
        wochentag: r.wochentag ?? null,
        uhrzeit: r.uhrzeit ?? null,
        privacy: r.privacy ?? opts.privacy,
      })),
    )
    log(`${roh.length} Aufträge aus ${opts.planDatei} in die Queue importiert.`)
  }

  if (opts.ticker) {
    if (opts.typ === 'aktienduell') {
      const pair = opts.tickerB
        ? { tickerA: opts.ticker, tickerB: opts.tickerB }
        : parseDuelPair(opts.ticker)
      if (!pair) throw new Error('Für --typ=aktienduell bitte --ticker=A --ticker-b=B angeben.')
      await verarbeiteAktienduell(null, {
        tickerA: pair.tickerA,
        tickerB: pair.tickerB,
        thema: opts.thema,
        hinweise: opts.hinweise,
        privacy: opts.privacy,
        scriptOnly: opts.scriptOnly,
        skipUpload: opts.skipUpload,
        skipVision: opts.skipVision,
        forceUpload: opts.forceUpload,
      })
    } else if (opts.typ === 'quarterly_earnings') {
      await verarbeiteQuarterlyEarnings(null, {
        ticker: opts.ticker,
        isin: null,
        firmenname: null,
        quartal: opts.quartal,
        thema: opts.thema,
        hinweise: opts.hinweise,
        privacy: opts.privacy,
        scriptOnly: opts.scriptOnly,
        skipUpload: opts.skipUpload,
        skipVision: opts.skipVision,
        forceUpload: opts.forceUpload,
      })
    } else {
      await verarbeiteAktienanalyse(null, {
        ticker: opts.ticker,
        isin: null,
        thema: opts.thema,
        hinweise: opts.hinweise,
        projektId: opts.projektId,
        privacy: opts.privacy,
        scriptOnly: opts.scriptOnly,
        skipUpload: opts.skipUpload,
        skipVision: opts.skipVision,
        forceUpload: opts.forceUpload,
      })
    }
    return
  }

  const faellige = await listeFaelligeAgentAuftraege()
  if (!faellige.length) {
    const kommende = await listeNaechsteGeplanteAuftraege().catch(() => [])
    if (kommende.length > 0) {
      const naechster = kommende[0]!
      log(
        `Keine fälligen Aufträge. Nächster geplanter Start: ${naechster.typ} ${naechster.ticker}${naechster.tickerB ? ` vs ${naechster.tickerB}` : ''} (${naechster.geplantFuer}, ${formatCountdown(naechster.startAm)}).`,
      )
    } else {
      log('Keine fälligen Aufträge in youtube_agent_auftrag.')
    }
    return
  }

  log(`${faellige.length} fällige(r) Longform-Auftrag/Aufträge gefunden.`)
  for (const auftrag of faellige) {
    log(`Starte ${auftrag.typ.toUpperCase()}: ${auftrag.ticker}${auftrag.tickerB ? ` vs ${auftrag.tickerB}` : ''} (${auftrag.geplantFuer})`)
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
    await fs.mkdir(path.dirname(WORKER_LOCK_DATEI), { recursive: true }).catch(() => undefined)
    schreibeWorkerLock(process.pid)
    const cleanup = () => entferneWorkerLockWennMeiner(process.pid)
    process.once('exit', cleanup)
    process.once('SIGINT', () => {
      cleanup()
      process.exit(0)
    })
    process.once('SIGTERM', () => {
      cleanup()
      process.exit(0)
    })
    log(`YouTube Longform-Agent-Worker gestartet (--watch, PID ${process.pid}, Intervall 30s)…`)
    for (;;) {
      schreibeWorkerLock(process.pid)
      await einmalAusfuehren(opts).catch((e) => {
        log(`Worker-Runde fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`)
      })
      await new Promise((r) => setTimeout(r, 30_000))
    }
  })
}

void main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`)
  process.exit(1)
})
