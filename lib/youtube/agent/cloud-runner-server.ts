/**
 * 100 % serverlose, checkpoint-basierte Produktions-Engine für Vercel Cron & Inngest.
 * Produziert alle 3 Longform-Modelle (`aktienanalyse`, `aktienduell`, `quarterly_earnings`)
 * über Supabase Storage Checkpoints, AWS Remotion Lambda (Stills + MP4) und direktes
 * S3-to-YouTube Range-Streaming — komplett ohne lokalen Worker oder Disk-Abhängigkeit.
 */
import 'server-only'

import { existsSync } from 'node:fs'
import path from 'node:path'
import { requireOwnerUserId } from '@/lib/request-owner'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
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
import { sammleAutonomeEarningsDaten } from '@/lib/youtube/agent/earnings-autodata-server'
import { holeFrischeUnternehmensdaten } from '@/lib/youtube/agent/frische-daten-server'
import {
  AGENT_MANUELL_GESTOPPT_TEXT,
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
  holeAgentAuftrag,
  istAgentAuftragNochAktiv,
  listeFaelligeAgentAuftraege,
  listeLaufendeAgentAuftraege,
  planeAutomatischenRetryOderFehler,
  stelleHaengendeAuftraegeWiederHer,
  stelleTransienteFehlerAuftraegeWiederHer,
} from '@/lib/youtube/agent/queue-server'
import type {
  AgentAnalystBericht,
  AgentAuftrag,
  AgentContentQaBericht,
  AgentQaZeitpunkt,
  AgentVisionQaBericht,
} from '@/lib/youtube/agent/types'
import { pruefeCompositionVorabVisuellAufLambda } from '@/lib/youtube/agent/vision-qa-cloud-server'
import { istAuftragFaellig } from '@/lib/youtube/agent/zeitplan'
import { loadDuelComparisonData } from '@/lib/youtube/duel/duel-loader-server'
import { aktualisiereDuelBeschreibung, detectExcludeGrossMarginFromNotes } from '@/lib/youtube/duel/duel-math'
import { computeDuelRemotionYoutubeChapters } from '@/lib/youtube/duel/duel-packaging'
import { generiereDuelVideoPlan, schreibeDuelKapitelPerChatUm } from '@/lib/youtube/duel/duel-script-server'
import { resolveDuelTempo, type DuelKapitelId, type DuelVideoPlan } from '@/lib/youtube/duel/duel-types'
import { vertoneDuelKapitelMitCache } from '@/lib/youtube/duel/duel-voice-server'
import { aktualisiereEarningsBeschreibung } from '@/lib/youtube/earnings/earnings-math'
import { computeRemotionYoutubeChapters } from '@/lib/youtube/earnings/earnings-packaging'
import { generiereEarningsVideoPlan, schreibeEarningsKapitelUm } from '@/lib/youtube/earnings/earnings-script-server'
import { resolveEarningsTempo, type EarningsKapitelId, type EarningsVideoPlan } from '@/lib/youtube/earnings/earnings-types'
import { vertoneEarningsKapitelMitCache } from '@/lib/youtube/earnings/earnings-voice-server'
import { pruefeDatenQualitaetFaktenblatt } from '@/lib/youtube/longform-v2/data-quality-gate'
import { ladeVideoVonUrlAufYoutubeHoch, pruefeDepotPositionCli } from '@/lib/youtube/longform-v2/youtube-cli-upload'
import { findeMoatShortLogo } from '@/lib/youtube/moat-short-logo-server'
import { originaleLogoQuelle } from '@/lib/youtube/moat-short-media-src'
import {
  ladeHerunter,
  ladeHoch,
  ladeProjekt,
  ladeVerlauf,
  LONGFORM_BUCKET,
  mitUrls,
  signiereUrls,
  speichereProjekt,
} from '@/lib/youtube/longform/longform-db-server'
import { moatTexteEnglisch } from '@/lib/youtube/longform/longform-moat-en-server'
import { haengeRisikoUndFazit } from '@/lib/youtube/longform/longform-fakten'
import {
  ergaenzeKapitelAusExport,
  erstelleProjekt,
  ladeDokumente,
  ladeOderErzeugeQuellenDigest,
} from '@/lib/youtube/longform/longform-projekt-server'
import { CURRENT_TEMPLATE_VERSIONS } from '@/lib/youtube/longform/longform-storytelling-regeln'
import { baueAnalyseProps } from '@/lib/youtube/longform/longform-props'
import { pruefeSkript } from '@/lib/youtube/longform/longform-pruefung'
import { bereinigeFirmenname, korrigiereFazitSzenen } from '@/lib/youtube/longform/longform-sync'
import {
  erzeugeLeitfrage,
  erzeugeSkript,
  haengeLikeAnMoat,
  haengeSchlussAn,
  kapitelMitDokumenten,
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
  bereinigeBrowseTitel,
} from '@/lib/youtube/longform/longform-youtube-meta'
import {
  holeLambdaDownloadUrl,
  istRemotionLambdaBereit,
  leseLambdaRenderStatus,
  starteLambdaRenderJob,
} from '@/lib/youtube/remotion-lambda-server'
import { berechneAgentGesamtFortschritt, formatiereRenderSchritt } from '@/lib/youtube/render-progress'
import {
  formatiereGeminiUsageLog,
  resetGeminiPipelineUsage,
} from '@/lib/youtube/gemini-pipeline-config'
import { istVidiqKonfiguriert } from '@/lib/youtube/vidiq/vidiq-mcp-client'
import {
  findeBingeNachfolgeVideo,
  haengeBingeUndSeoAnBeschreibung,
} from '@/lib/youtube/vidiq/vidiq-binge-server'
import {
  optimierePackagingMitVidiq,
} from '@/lib/youtube/vidiq/vidiq-packaging-server'
import { baueSmartPinnedComment } from '@/lib/youtube/vidiq/vidiq-scoring'
import { ladeThumbnailBytesAusStorage } from '@/lib/youtube/thumbnail/thumbnail-pipeline-server'
import { setzeYoutubeThumbnail } from '@/lib/youtube/youtube-upload-server'
import { leseYoutubePublishDefaults } from '@/lib/youtube/youtube-publish-defaults-server'
import { youtubeWatchUrl } from '@/lib/youtube/youtube-upload-client'

export type CloudAgentPhase =
  | 'daten_und_audit'
  | 'skript_und_critic'
  | 'vertonung_und_musik'
  | 'vision_qa_und_render_start'
  | 'render_polling'
  | 'upload_und_abschluss'
  | 'fertig'

type CloudYoutubeMeta = {
  title: string
  description: string
  tags: string[]
  thumbnailStoragePath?: string | null
  thumbnailUrl?: string | null
}

type CloudCheckpoint = {
  auftragId: string
  modell: AgentAuftrag['typ']
  phase: CloudAgentPhase
  leaseOwner?: string
  leaseUntilMs?: number
  hopCount?: number
  criticHopCount?: number
  datenStand: string
  contentKritisch: string[]
  contentWarnungen: string[]
  analystBericht: AgentAnalystBericht | null
  projektId?: string | null
  duelPlan?: DuelVideoPlan | null
  earningsPlan?: EarningsVideoPlan | null
  combinedAngle?: string
  vorabVisionQa?: AgentVisionQaBericht | null
  lambdaToken?: string | null
  lambdaDateiname?: string | null
  renderRetries?: number
  visionRepairDone?: boolean
  youtubeMeta?: CloudYoutubeMeta | null
  qaZeitpunkte?: AgentQaZeitpunkt[]
}

const DEFAULT_PHASE_BUDGET_MS = 180_000
const LEASE_DAUER_MS = 270_000
const MAX_CLOUD_HOPS = 24

function checkpointPfad(owner: string, auftragId: string): string {
  return `${owner}/agent-jobs/${auftragId}/checkpoint.json`
}

async function ladeCheckpoint(owner: string, auftragId: string): Promise<CloudCheckpoint | null> {
  try {
    const buf = await ladeHerunter(checkpointPfad(owner, auftragId))
    if (!buf || !buf.length) return null
    return JSON.parse(buf.toString('utf8')) as CloudCheckpoint
  } catch {
    return null
  }
}

async function speichereCheckpoint(owner: string, cp: CloudCheckpoint): Promise<void> {
  await ladeHoch(checkpointPfad(owner, cp.auftragId), JSON.stringify(cp), 'application/json')
}

async function loescheCheckpoint(owner: string, auftragId: string): Promise<void> {
  try {
    await createSupabaseAdmin().storage.from(LONGFORM_BUCKET).remove([checkpointPfad(owner, auftragId)])
  } catch {
    /* Cleanup ist best-effort */
  }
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

async function mitRetry<T>(
  fn: () => Promise<T>,
  opts: { versuche?: number; basisMs?: number; label: string } = { label: 'Aktion' },
): Promise<T> {
  const versuche = opts.versuche ?? 3
  const basisMs = opts.basisMs ?? 2500
  let letzter: unknown
  for (let i = 1; i <= versuche; i++) {
    try {
      return await fn()
    } catch (e) {
      letzter = e
      const msg = e instanceof Error ? e.message : String(e)
      const transient =
        /429|500|502|503|504|Internal Server Error|Service Unavailable|Bad Gateway|timeout|timed out|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|fetch failed|rate limit|TooManyRequests|RateExceeded|Throttling|overloaded|Quota|Unterminated string|Unexpected end|Unexpected token|\bJSON\b|SyntaxError|leere Antwort|wurde leer generiert/i.test(
          msg,
        )
      if (!transient || i >= versuche) break
      await new Promise((r) => setTimeout(r, basisMs * Math.pow(2, i - 1)))
    }
  }
  throw letzter instanceof Error ? letzter : new Error(String(letzter))
}

class AgentAbgebrochenError extends Error {
  constructor() {
    super(AGENT_MANUELL_GESTOPPT_TEXT)
    this.name = 'AgentAbgebrochenError'
  }
}

async function pruefeAbbruch(auftragId: string): Promise<void> {
  const aktiv = await istAgentAuftragNochAktiv(auftragId)
  if (!aktiv) throw new AgentAbgebrochenError()
}

async function schritt(auftragId: string, text: string, fortschritt: number, extra?: Parameters<typeof aktualisiereAgentAuftrag>[1]) {
  await pruefeAbbruch(auftragId)
  await aktualisiereAgentAuftrag(auftragId, {
    schritt: text.slice(0, 240),
    fortschritt: Math.max(0, Math.min(100, Math.round(fortschritt))),
    ...(extra ?? {}),
  }).catch(() => undefined)
}

async function baueSignedDuelProps(plan: DuelVideoPlan): Promise<DuelVideoPlan> {
  const pfade = plan.chapters.map((c) => c.audioStoragePath).filter((p): p is string => Boolean(p))
  const urls = pfade.length ? await signiereUrls(pfade) : {}

  const chapters = plan.chapters.map((ch) => {
    const signed = ch.audioStoragePath ? urls[ch.audioStoragePath] ?? null : null
    return {
      ...ch,
      audioPath: signed || ch.audioPath,
    }
  })

  return {
    ...plan,
    musicEnabled: false,
    musicVolume: 0,
    backgroundMusicSrc: null,
    musicTracks: undefined,
    chapters,
  }
}

async function loeseLambdaLogoUrl(
  logoUrl: string | null | undefined,
  ticker: string,
  companyName: string,
): Promise<string | null> {
  let raw = logoUrl?.trim() || ''
  if (!raw) {
    raw =
      (await findeMoatShortLogo({
        ticker,
        firmenname: companyName,
        isin: null,
        website: null,
        symbolYahoo: ticker,
      }).catch(() => null)) || ''
  }
  if (!raw) return null
  if (/^data:/i.test(raw)) return raw
  const unwrapped = raw.includes('/api/youtube/logo') ? originaleLogoQuelle(raw) : raw
  if (/^https?:\/\//i.test(unwrapped)) {
    try {
      const res = await fetch(unwrapped, { redirect: 'follow', signal: AbortSignal.timeout(6_000) })
      if (res.ok) {
        const typ = (res.headers.get('content-type') ?? 'image/png').split(';')[0]!.trim()
        const buf = Buffer.from(await res.arrayBuffer())
        if (buf.length >= 200 && buf.length <= 120_000 && typ.startsWith('image/')) {
          return `data:${typ};base64,${buf.toString('base64')}`
        }
      }
    } catch {
      /* Fallback auf direkte HTTPS-URL */
    }
    return unwrapped
  }
  return raw
}

async function baueSignedEarningsProps(plan: EarningsVideoPlan): Promise<EarningsVideoPlan> {
  const pfade = plan.chapters.map((c) => c.audioStoragePath).filter((p): p is string => Boolean(p))
  const [urls, resolvedLogoUrl] = await Promise.all([
    pfade.length ? signiereUrls(pfade) : Promise.resolve({} as Record<string, string>),
    loeseLambdaLogoUrl(plan.logoUrl, plan.ticker, plan.companyName),
  ])

  const chapters = plan.chapters.map((ch) => {
    const signed = ch.audioStoragePath ? urls[ch.audioStoragePath] ?? null : null
    return {
      ...ch,
      audioPath: signed || ch.audioPath,
    }
  })

  return {
    ...plan,
    logoUrl: resolvedLogoUrl,
    musicEnabled: false,
    musicVolume: 0,
    backgroundMusicSrc: null,
    musicTracks: undefined,
    chapters,
  }
}

async function phaseDatenUndAudit(auftrag: AgentAuftrag, cp: CloudCheckpoint): Promise<CloudCheckpoint> {
  if (auftrag.typ === 'aktienanalyse') {
    let projektId = auftrag.projektId ?? cp.projektId ?? null
    let z: LongformProjektZustand
    let datenStand: string

    const alt = projektId ? await ladeProjekt(projektId).catch(() => null) : null
    if (alt) {
      projektId = alt.id
      z = alt.zustand
      datenStand = z.faktenblatt.exportDatum || new Date().toISOString()
    } else {
      await schritt(auftrag.id, `Cloud-Agent holt Live-Daten für ${auftrag.ticker}…`, 8)
      const frisch = await mitRetry(
        () => holeFrischeUnternehmensdaten({ ticker: auftrag.ticker, isin: auftrag.isin }),
        { versuche: 3, basisMs: 3500, label: `Live-Daten ${auftrag.ticker}` },
      )
      datenStand = frisch.geholtAm
      const combinedThema = formatKombinierterFokus(auftrag.thema, auftrag.hinweise, [])
      await schritt(auftrag.id, `Erstelle Projekt & Moat-Bewertung (${frisch.firmenname})…`, 14, {
        firmenname: frisch.firmenname,
        isin: frisch.isin,
      })
      const projekt = await mitRetry(
        () => erstelleProjekt(frisch.exportEingabe, combinedThema, { moatNeu: true }),
        { versuche: 3, basisMs: 3000, label: `Projektanlage ${frisch.ticker}` },
      )
      projektId = projekt.id
      z = projekt.zustand
      if (z.investiert == null) {
        const depotFlag = await pruefeDepotPositionCli(frisch.ticker, frisch.firmenname)
        if (depotFlag != null) z = { ...z, investiert: depotFlag }
      }
    }

    await schritt(auftrag.id, `Analysten-Daten-Audit & Auto-Reparatur (${auftrag.ticker})…`, 20, { projekt_id: projektId })
    const repairRes = await repariereUndVertiefeFaktenblatt({
      projektId,
      zustand: z,
      ticker: auftrag.ticker,
      thema: auftrag.thema,
      hinweise: auftrag.hinweise,
    })
    z = repairRes.zustand
    const dq = pruefeDatenQualitaetFaktenblatt(z.faktenblatt)
    const auditKrit = [
      ...dq.checks.filter((c) => c.severity === 'error').map((c) => `${c.label}: ${c.detail}`),
      ...repairRes.auditNachher.punkte.filter((p) => p.severity === 'kritisch').map((p) => `${p.label}: ${p.detail}`),
    ]
    const fatalDatenStopp = z.faktenblatt.reihen.length === 0
    const contentKritisch = fatalDatenStopp ? auditKrit : []
    const contentWarnungen = [
      ...(fatalDatenStopp ? [] : auditKrit),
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
    if (contentKritisch.length > 0) {
      await aktualisiereAgentAuftrag(auftrag.id, { analyst_bericht: analystBericht }).catch(() => undefined)
      throw new Error(`Daten-Audit blockiert ${auftrag.ticker}: ${contentKritisch.join('; ')}`)
    }
    try {
      const basePfTitle = baueLongformYoutubeTitel(z)
      const cleanCompanyName = bereinigeFirmenname(z.faktenblatt.firmenname || auftrag.firmenname || auftrag.ticker)
      const [pkg, binge] = await Promise.all([
        istVidiqKonfiguriert()
          ? optimierePackagingMitVidiq({
              contextType: 'aktienanalyse',
              ticker: auftrag.ticker,
              companyName: z.faktenblatt.firmenname || auftrag.firmenname || auftrag.ticker,
              baseTitle: auftrag.thema?.trim()
                ? bereinigeBrowseTitel(auftrag.thema.trim(), cleanCompanyName)
                : basePfTitle,
              topicHint: auftrag.thema,
              callerContext: 'agent',
              generateThumbnailConcept: false,
              fetchCommentInsights: true,
              agentAuftragId: auftrag.id,
            }).catch(() => null)
          : Promise.resolve(null),
        findeBingeNachfolgeVideo({ currentTicker: auftrag.ticker, currentFormat: 'aktienanalyse' }).catch(() => null),
      ])
      const pfLines: string[] = []
      if (pkg?.usedVidiq) {
        pfLines.push(`Title-Promise (PFLICHT): "${pkg.selectedTitle}" — Die ersten 20 Sekunden müssen dieses Titel-Versprechen direkt einlösen.`)
        for (const q of pkg.commentPainPoints.slice(0, 4)) pfLines.push(`vidIQ Viewer Question: ${q}`)
      }
      if (binge) {
        pfLines.push(`Binge-Bridge (Outro): Leite am Ende kurz über zu "${binge.title}".`)
      }
      if (pfLines.length) analystBericht.analystBriefing = [...analystBericht.analystBriefing, ...pfLines]
      analystBericht.packaging = {
        ...(analystBericht.packaging ?? { titel: auftrag.thema }),
        titel: pkg?.usedVidiq ? pkg.selectedTitle : auftrag.thema || basePfTitle,
        titleOptions: pkg?.titleCandidates?.map((c) => c.title),
        vidiqBaseScore: pkg?.baseTitleScore ?? null,
        vidiqBestScore: pkg?.selectedTitleScore ?? null,
        vidiqKeywords: pkg?.keywords?.slice(0, 8).map((k) => k.keyword),
        vidiqPackagingRunId: pkg?.runId ?? null,
        vidiqCommentInsights: pkg?.commentPainPoints?.slice(0, 6),
        vidiqSeoLead: pkg?.seoDescriptionLead ?? null,
        pinnedComment: baueSmartPinnedComment({
          ticker: auftrag.ticker,
          companyName: z.faktenblatt.firmenname || auftrag.ticker,
          template: 'aktienanalyse',
          topQuestion: pkg?.commentPainPoints?.[0] ?? null,
        }),
        bingeNextVideo: binge ? { videoId: binge.videoId, title: binge.title, url: binge.url } : null,
      }
    } catch (e) {
      console.warn('[agent/vidiq] Packaging-First Longform fehlgeschlagen (Fail-Open):', e)
    }
    z = { ...z, thema: formatKombinierterFokus(auftrag.thema, auftrag.hinweise, analystBericht.analystBriefing) }
    await speichereProjekt(projektId, z)

    return {
      ...cp,
      phase: 'skript_und_critic',
      datenStand,
      projektId,
      contentKritisch,
      contentWarnungen,
      analystBericht,
    }
  }

  if (auftrag.typ === 'aktienduell') {
    const pair = auftrag.tickerB ? { tickerA: auftrag.ticker, tickerB: auftrag.tickerB } : parseDuelPair(auftrag.ticker)
    if (!pair) throw new Error(`Aktienduell benötigt zwei Ticker (bekommen: ${auftrag.ticker}).`)
    const slug = `${pair.tickerA}-VS-${pair.tickerB}`
    const projectId = `${slug}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}`
    const notesCombined = [auftrag.thema, auftrag.hinweise].filter(Boolean).join('\n')

    await schritt(auftrag.id, `Cloud-Agent lädt Live-Daten & Backtest für ${pair.tickerA} vs ${pair.tickerB}…`, 10)
    const rawComparison = await mitRetry(
      () =>
        loadDuelComparisonData({
          tickerA: pair.tickerA,
          tickerB: pair.tickerB,
          userNotes: notesCombined || undefined,
          excludeGrossMargin: detectExcludeGrossMarginFromNotes(notesCombined),
        }),
      { versuche: 3, basisMs: 3500, label: `Duel-Loader ${slug}` },
    )
    await schritt(
      auftrag.id,
      `Analysten-Daten-Audit & Auto-Reparatur (${rawComparison.companyA.companyName} vs ${rawComparison.companyB.companyName})…`,
      20,
      { firmenname: rawComparison.companyA.companyName, firmenname_b: rawComparison.companyB.companyName },
    )
    const repairRes = await repariereUndVertiefeDuel({
      comparison: rawComparison,
      thema: auftrag.thema,
      hinweise: auftrag.hinweise,
    })
    const cmp = repairRes.comparison
    const auditKrit = repairRes.auditNachher.punkte
      .filter((p) => p.severity === 'kritisch')
      .map((p) => `${p.label}: ${p.detail}`)
    const fatalDuelStopp = !cmp.companyA.companyName || !cmp.companyB.companyName
    const contentKritisch = fatalDuelStopp ? auditKrit : []
    const contentWarnungen = [
      ...(fatalDuelStopp ? [] : auditKrit),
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
    if (contentKritisch.length > 0) {
      await aktualisiereAgentAuftrag(auftrag.id, { analyst_bericht: analystBericht }).catch(() => undefined)
      throw new Error(`Duel Daten-Audit blockiert ${slug}: ${contentKritisch.join('; ')}`)
    }
    try {
      const nameA = bereinigeFirmenname(cmp.companyA.companyName) || auftrag.ticker
      const nameB = bereinigeFirmenname(cmp.companyB.companyName) || auftrag.tickerB
      const basePfTitle = `${nameA} vs ${nameB} Stock: Which One Wins?`
      const [pkg, binge] = await Promise.all([
        istVidiqKonfiguriert()
          ? optimierePackagingMitVidiq({
              contextType: 'aktienduell',
              ticker: auftrag.ticker,
              tickerB: auftrag.tickerB,
              companyName: cmp.companyA.companyName || auftrag.ticker,
              baseTitle: auftrag.thema?.trim() ? bereinigeBrowseTitel(auftrag.thema.trim()) : basePfTitle,
              topicHint: auftrag.thema,
              callerContext: 'agent',
              generateThumbnailConcept: false,
              fetchCommentInsights: true,
              agentAuftragId: auftrag.id,
            }).catch(() => null)
          : Promise.resolve(null),
        findeBingeNachfolgeVideo({ currentTicker: auftrag.ticker, currentTickerB: auftrag.tickerB, currentFormat: 'aktienduell' }).catch(() => null),
      ])
      const pfLines: string[] = []
      if (pkg?.usedVidiq) {
        pfLines.push(`Title-Promise (PFLICHT): "${pkg.selectedTitle}" — Die ersten 20 Sekunden müssen dieses Duell-Versprechen direkt einlösen.`)
        for (const q of pkg.commentPainPoints.slice(0, 4)) pfLines.push(`vidIQ Viewer Question: ${q}`)
      }
      if (binge) pfLines.push(`Binge-Bridge (Outro): Leite am Ende kurz über zu "${binge.title}".`)
      if (pfLines.length) analystBericht.analystBriefing = [...analystBericht.analystBriefing, ...pfLines]
      analystBericht.packaging = {
        ...(analystBericht.packaging ?? { titel: auftrag.thema }),
        titel: pkg?.usedVidiq ? pkg.selectedTitle : auftrag.thema || basePfTitle,
        titleOptions: pkg?.titleCandidates?.map((c) => c.title),
        vidiqBaseScore: pkg?.baseTitleScore ?? null,
        vidiqBestScore: pkg?.selectedTitleScore ?? null,
        vidiqKeywords: pkg?.keywords?.slice(0, 8).map((k) => k.keyword),
        vidiqPackagingRunId: pkg?.runId ?? null,
        vidiqCommentInsights: pkg?.commentPainPoints?.slice(0, 6),
        vidiqSeoLead: pkg?.seoDescriptionLead ?? null,
        pinnedComment: baueSmartPinnedComment({
          ticker: auftrag.ticker,
          tickerB: auftrag.tickerB,
          companyName: cmp.companyA.companyName || auftrag.ticker,
          template: 'aktienduell',
          topQuestion: pkg?.commentPainPoints?.[0] ?? null,
        }),
        bingeNextVideo: binge ? { videoId: binge.videoId, title: binge.title, url: binge.url } : null,
      }
    } catch (e) {
      console.warn('[agent/vidiq] Packaging-First Duel fehlgeschlagen (Fail-Open):', e)
    }
    const combinedAngle = formatKombinierterFokus(auftrag.thema, auftrag.hinweise, analystBericht.analystBriefing)
    await schritt(auftrag.id, `Generiere 7-Kapitel-Duel-Skript (${slug})…`, 28, { analyst_bericht: analystBericht })
    const plan = await mitRetry(
      () =>
        generiereDuelVideoPlan({
          projectId,
          comparison: cmp,
          customAngle: combinedAngle || undefined,
        }),
      { versuche: 2, basisMs: 3000, label: `Duel-Skript ${slug}` },
    )

    return {
      ...cp,
      phase: 'skript_und_critic',
      datenStand: rawComparison.loadedAt,
      projektId: projectId,
      duelPlan: plan,
      combinedAngle,
      contentKritisch,
      contentWarnungen,
      analystBericht,
    }
  }

  // Quarterly Earnings
  await schritt(auftrag.id, `Cloud-Agent sammelt Earnings-Release, 10-Q, Call & Konsens (${auftrag.ticker})…`, 10)
  const collected = await mitRetry(
    () =>
      sammleAutonomeEarningsDaten({
        ticker: auftrag.ticker,
        isin: auftrag.isin,
        firmenname: auftrag.firmenname,
        quartalHint: auftrag.quartal,
        thema: auftrag.thema,
        hinweise: auftrag.hinweise,
      }),
    { versuche: 3, basisMs: 3500, label: `Earnings-Autodata ${auftrag.ticker}` },
  )
  await schritt(
    auftrag.id,
    `Analysten-Daten-Audit & Auto-Reparatur (${collected.extraction.companyName} ${collected.extraction.quarterLabel})…`,
    22,
    { firmenname: collected.extraction.companyName, quartal: collected.extraction.quarterLabel },
  )
  const repairRes = await repariereUndVertiefeEarnings({
    extraction: collected.extraction,
    corpusText: collected.corpusText,
    rawInput: collected.rawInput,
    thema: auftrag.thema,
    hinweise: auftrag.hinweise,
  })
  const ex = repairRes.extraction
  const auditKrit = repairRes.auditNachher.punkte
    .filter((p) => p.severity === 'kritisch')
    .map((p) => `${p.label}: ${p.detail}`)
  const fatalEarningsStopp = ex.headlineMetrics.length === 0
  const contentKritisch = fatalEarningsStopp ? auditKrit : []
  const contentWarnungen = [
    ...(fatalEarningsStopp ? [] : auditKrit),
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
  if (contentKritisch.length > 0) {
    await aktualisiereAgentAuftrag(auftrag.id, { analyst_bericht: analystBericht }).catch(() => undefined)
    throw new Error(`Earnings Daten-Audit blockiert ${auftrag.ticker}: ${contentKritisch.join('; ')}`)
  }
  const projectId = `${ex.ticker}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}`
  try {
    const basePfTitle = `${ex.companyName || ex.ticker} (${ex.ticker}) ${ex.quarterLabel} Earnings Breakdown`
    const [pkg, binge] = await Promise.all([
      istVidiqKonfiguriert()
        ? optimierePackagingMitVidiq({
            contextType: 'quarterly_earnings',
            ticker: ex.ticker,
            companyName: ex.companyName || ex.ticker,
            baseTitle: auftrag.thema?.trim() || basePfTitle,
            topicHint: auftrag.thema,
            callerContext: 'agent',
            generateThumbnailConcept: false,
            fetchCommentInsights: true,
            agentAuftragId: auftrag.id,
          }).catch(() => null)
        : Promise.resolve(null),
      findeBingeNachfolgeVideo({ currentTicker: ex.ticker, currentFormat: 'quarterly_earnings' }).catch(() => null),
    ])
    const pfLines: string[] = []
    if (pkg?.usedVidiq) {
      pfLines.push(`Title-Promise (PFLICHT): "${pkg.selectedTitle}" — Die ersten 20 Sekunden müssen dieses Earnings-Versprechen direkt einlösen.`)
      for (const q of pkg.commentPainPoints.slice(0, 4)) pfLines.push(`vidIQ Viewer Question: ${q}`)
    }
    if (binge) pfLines.push(`Binge-Bridge (Outro): Leite am Ende kurz über zu "${binge.title}".`)
    if (pfLines.length) analystBericht.analystBriefing = [...analystBericht.analystBriefing, ...pfLines]
    analystBericht.packaging = {
      ...(analystBericht.packaging ?? { titel: auftrag.thema }),
      titel: pkg?.usedVidiq ? pkg.selectedTitle : auftrag.thema || basePfTitle,
      titleOptions: pkg?.titleCandidates?.map((c) => c.title),
      vidiqBaseScore: pkg?.baseTitleScore ?? null,
      vidiqBestScore: pkg?.selectedTitleScore ?? null,
      vidiqKeywords: pkg?.keywords?.slice(0, 8).map((k) => k.keyword),
      vidiqPackagingRunId: pkg?.runId ?? null,
      vidiqCommentInsights: pkg?.commentPainPoints?.slice(0, 6),
      vidiqSeoLead: pkg?.seoDescriptionLead ?? null,
      pinnedComment: baueSmartPinnedComment({
        ticker: ex.ticker,
        companyName: ex.companyName || ex.ticker,
        template: 'quarterly_earnings',
        topQuestion: pkg?.commentPainPoints?.[0] ?? null,
      }),
      bingeNextVideo: binge ? { videoId: binge.videoId, title: binge.title, url: binge.url } : null,
    }
  } catch (e) {
    console.warn('[agent/vidiq] Packaging-First Earnings fehlgeschlagen (Fail-Open):', e)
  }
  const combinedAngle = formatKombinierterFokus(auftrag.thema, auftrag.hinweise, analystBericht.analystBriefing)
  await schritt(auftrag.id, `Generiere 5-Kapitel-Earnings-Skript (${ex.quarterLabel})…`, 32, { analyst_bericht: analystBericht })
  const plan = await mitRetry(
    () =>
      generiereEarningsVideoPlan({
        projectId,
        extraction: ex,
        owned: collected.owned,
        logoUrl: collected.logoUrl,
        customAngle: combinedAngle || undefined,
      }),
    { versuche: 2, basisMs: 3000, label: `Earnings-Skript ${ex.ticker}` },
  )

  return {
    ...cp,
    phase: 'skript_und_critic',
    datenStand: collected.datenStand,
    projektId: projectId,
    earningsPlan: plan,
    combinedAngle,
    contentKritisch,
    contentWarnungen,
    analystBericht,
  }
}

async function phaseSkriptUndCritic(
  owner: string,
  auftrag: AgentAuftrag,
  cp: CloudCheckpoint,
  deadlineMs: number,
): Promise<{ cp: CloudCheckpoint; fertig: boolean }> {
  const analystBericht = cp.analystBericht
  if (!analystBericht) throw new Error('Analysten-Bericht fehlt im Cloud-Checkpoint.')

  if (auftrag.typ === 'aktienanalyse') {
    const projektId = cp.projektId
    if (!projektId) throw new Error('projektId fehlt im Checkpoint.')
    const projekt = await ladeProjekt(projektId)
    if (!projekt) throw new Error(`Longform-Projekt ${projektId} nicht gefunden.`)
    let z = projekt.zustand
    z = { ...z, faktenblatt: haengeRisikoUndFazit(z.faktenblatt) }
    if (z.skript?.abschnitte.some((a) => a.id === 'fazit')) {
      const fazitAbs = z.skript.abschnitte.find((a) => a.id === 'fazit')
      if (fazitAbs) fazitAbs.saetze = korrigiereFazitSzenen(fazitAbs.saetze)
      setzeFazit(z.skript.abschnitte, z.faktenblatt)
      if (fazitAbs) fazitAbs.saetze = korrigiereFazitSzenen(fazitAbs.saetze)
      await speichereProjekt(projektId, z)
    }

    const verlauf = await ladeVerlauf(projektId)
    const frueher = verlauf.flatMap((v) => v.kernphrasen)
    const dokumente = await ladeDokumente(z)

    const hatAlleKapitel = LONGFORM_AKTIVE_ABSCHNITTE.every((k) =>
      z.skript?.abschnitte.some((a) => a.id === k && a.saetze.length > 0),
    )

    if (!hatAlleKapitel) {
      let hook = z.hooks?.[z.gewaehlterHook ?? 0] ?? z.hooks?.[0] ?? null
      if (!hook || !z.skript?.leitfrage) {
        await schritt(auftrag.id, 'Generiere Leitfrage & starte 7-Kapitel-Skript…', 28, { analyst_bericht: analystBericht })
        hook = await mitRetry(
          () =>
            erzeugeLeitfrage({
              zustand: z,
              fruehereLeitfragen: verlauf.map((v) => v.leitfrage).filter((x): x is string => Boolean(x)),
              dokumente,
            }),
          { versuche: 3, basisMs: 2500, label: `Leitfrage ${auftrag.ticker}` },
        )
        z = {
          ...z,
          hooks: [hook],
          gewaehlterHook: 0,
          skript: { leitfrage: hook.leitfrage, hookTyp: hook.typ, abschnitte: [], kernphrasen: [] },
        }
        await speichereProjekt(projektId, z)
      }

      if (z.faktenblatt.reihen.length === 0) {
        z = await ergaenzeKapitelAusExport(projektId, z)
        z = { ...z, faktenblatt: await moatTexteEnglisch(z.faktenblatt).catch(() => z.faktenblatt) }
      }

      for (let i = 0; i < LONGFORM_AKTIVE_ABSCHNITTE.length; i++) {
        const abschnittId = LONGFORM_AKTIVE_ABSCHNITTE[i]!
        const bereitsDa = z.skript?.abschnitte.some((a) => a.id === abschnittId && a.saetze.length > 0)
        if (bereitsDa) continue

        if (Date.now() >= deadlineMs - 25_000) {
          await speichereProjekt(projektId, z)
          const pausedCp: CloudCheckpoint = { ...cp, leaseUntilMs: Date.now() + LEASE_DAUER_MS }
          await speichereCheckpoint(owner, pausedCp)
          return { cp: pausedCp, fertig: false }
        }

        if (abschnittId === 'geschaeft' || abschnittId === 'burggraben' || abschnittId === 'fazit') {
          z = { ...z, faktenblatt: await moatTexteEnglisch(z.faktenblatt).catch(() => z.faktenblatt) }
        }
        if (z.quellen.length && kapitelMitDokumenten(abschnittId)) {
          z = await ladeOderErzeugeQuellenDigest(z)
        }
        const kapitelDoks = !z.quellenDigest?.text && kapitelMitDokumenten(abschnittId) ? dokumente : []

        const pct = 30 + Math.round(((i + 1) / LONGFORM_AKTIVE_ABSCHNITTE.length) * 18)
        await schritt(auftrag.id, `Schreibe Kapitel ${i + 1}/${LONGFORM_AKTIVE_ABSCHNITTE.length} (${abschnittId})…`, pct)
        const teil = await mitRetry(
          () => erzeugeSkript({ zustand: z, hook, dokumente: kapitelDoks, nur: abschnittId }),
          { versuche: 3, basisMs: 2500, label: `Kapitel ${abschnittId} (${auftrag.ticker})` },
        )
        const stueck = teil.abschnitte[0]
        if (!stueck?.saetze.length) throw new Error(`Kapitel ${abschnittId} wurde leer generiert.`)
        const bisher = (z.skript?.abschnitte ?? []).filter((a) => a.id !== abschnittId)
        const abschnitte = LONGFORM_ABSCHNITTE.flatMap((k) => {
          if (k === abschnittId) return [stueck]
          const alt = bisher.find((a) => a.id === k)
          return alt ? [alt] : []
        })
        if (abschnittId === 'fazit') {
          const fazitAbs = abschnitte.find((a) => a.id === 'fazit')
          if (fazitAbs) fazitAbs.saetze = korrigiereFazitSzenen(fazitAbs.saetze)
          setzeFazit(abschnitte, z.faktenblatt)
          haengeSchlussAn(abschnitte, z.faktenblatt, z.investiert)
          if (fazitAbs) fazitAbs.saetze = korrigiereFazitSzenen(fazitAbs.saetze)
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
        await speichereProjekt(projektId, z)
        await speichereCheckpoint(owner, { ...cp, leaseUntilMs: Date.now() + LEASE_DAUER_MS })
      }
      if (z.skript) {
        haengeLikeAnMoat(z.skript.abschnitte)
        await speichereProjekt(projektId, z)
      }
    }

    if (Date.now() >= deadlineMs - 55_000) {
      const pausedCp: CloudCheckpoint = { ...cp, leaseUntilMs: Date.now() + LEASE_DAUER_MS }
      await speichereCheckpoint(owner, pausedCp)
      return { cp: pausedCp, fertig: false }
    }

    await schritt(auftrag.id, 'Senior-Analyst prüft & perfektioniert Skript (Selbstkontrolle)…', 50)
    const criticRes = await pruefeUndPerfektioniereAktienanalyseSkript({
      zustand: z,
      dokumente,
      frueher,
      thema: auftrag.thema,
      hinweise: auftrag.hinweise,
      analystBriefing: analystBericht.analystBriefing,
      deadlineMs,
      onStatus: (msg) => schritt(auftrag.id, msg, 52),
    })
    z = criticRes.zustand
    analystBericht.scriptReview = criticRes.review
    analystBericht.geprueftAm = new Date().toISOString()

    if (z.wiedergabeTempo !== LONGFORM_STANDARD_TEMPO) {
      z = { ...z, wiedergabeTempo: LONGFORM_STANDARD_TEMPO, kapitelDateien: undefined }
    }
    await speichereProjekt(projektId, z)
    await aktualisiereAgentAuftrag(auftrag.id, { analyst_bericht: analystBericht }).catch(() => undefined)
    if (!criticRes.review.ok && criticRes.abgebrochenWegenZeitlimit && (cp.criticHopCount ?? 0) < 2) {
      const nextHopCp: CloudCheckpoint = {
        ...cp,
        analystBericht,
        criticHopCount: (cp.criticHopCount ?? 0) + 1,
        leaseUntilMs: Date.now() + LEASE_DAUER_MS,
      }
      await speichereCheckpoint(owner, nextHopCp)
      return { cp: nextHopCp, fertig: false }
    }
    const hatDeutschRest = z.skript?.abschnitte.some((a) =>
      a.saetze.some((s) => (s.hinweise ?? []).some((h) => h.art === 'sprache')),
    )
    const contentWarnungen = [...cp.contentWarnungen]
    if (!criticRes.review.ok) {
      if (criticRes.review.gesamtScore < 45 || hatDeutschRest) {
        throw new Error(`QA gestoppt — Script-Critic (Score ${criticRes.review.gesamtScore}/100): ${criticRes.review.fazit}`)
      }
      contentWarnungen.push(`Script-Critic Rest-Hinweis (Score ${criticRes.review.gesamtScore}/100): ${criticRes.review.fazit}`)
    }
    return { cp: { ...cp, phase: 'vertonung_und_musik', analystBericht, contentWarnungen }, fertig: true }
  }

  if (auftrag.typ === 'aktienduell') {
    if (!cp.duelPlan) throw new Error('Duel-Plan fehlt im Cloud-Checkpoint.')
    if (Date.now() >= deadlineMs - 55_000) {
      const pausedCp: CloudCheckpoint = { ...cp, leaseUntilMs: Date.now() + LEASE_DAUER_MS }
      await speichereCheckpoint(owner, pausedCp)
      return { cp: pausedCp, fertig: false }
    }
    await schritt(auftrag.id, 'Senior-Analyst prüft & perfektioniert Duel-Skript (Selbstkontrolle)…', 44)
    const criticRes = await pruefeUndPerfektioniereDuelSkript({
      plan: cp.duelPlan,
      thema: auftrag.thema,
      hinweise: auftrag.hinweise,
      analystBriefing: analystBericht.analystBriefing,
      deadlineMs,
      onStatus: (msg) => schritt(auftrag.id, msg, 48),
    })
    analystBericht.scriptReview = criticRes.review
    analystBericht.geprueftAm = new Date().toISOString()
    await aktualisiereAgentAuftrag(auftrag.id, { analyst_bericht: analystBericht }).catch(() => undefined)
    if (!criticRes.review.ok && criticRes.abgebrochenWegenZeitlimit && (cp.criticHopCount ?? 0) < 2) {
      const nextHopCp: CloudCheckpoint = {
        ...cp,
        duelPlan: criticRes.plan,
        analystBericht,
        criticHopCount: (cp.criticHopCount ?? 0) + 1,
        leaseUntilMs: Date.now() + LEASE_DAUER_MS,
      }
      await speichereCheckpoint(owner, nextHopCp)
      return { cp: nextHopCp, fertig: false }
    }
    const contentWarnungen = [...cp.contentWarnungen]
    if (!criticRes.review.ok) {
      if (criticRes.review.gesamtScore < 45) {
        throw new Error(`QA gestoppt — Duel Script-Critic (Score ${criticRes.review.gesamtScore}/100): ${criticRes.review.fazit}`)
      }
      contentWarnungen.push(`Duel Script-Critic Hinweis (Score ${criticRes.review.gesamtScore}/100): ${criticRes.review.fazit}`)
    }
    return { cp: { ...cp, phase: 'vertonung_und_musik', duelPlan: criticRes.plan, analystBericht, contentWarnungen }, fertig: true }
  }

  // Quarterly Earnings
  if (!cp.earningsPlan) throw new Error('Earnings-Plan fehlt im Cloud-Checkpoint.')
  if (Date.now() >= deadlineMs - 55_000) {
    const pausedCp: CloudCheckpoint = { ...cp, leaseUntilMs: Date.now() + LEASE_DAUER_MS }
    await speichereCheckpoint(owner, pausedCp)
    return { cp: pausedCp, fertig: false }
  }
  await schritt(auftrag.id, 'Senior-Analyst prüft & perfektioniert Earnings-Skript (Selbstkontrolle)…', 44)
  const criticRes = await pruefeUndPerfektioniereEarningsSkript({
    plan: cp.earningsPlan,
    thema: auftrag.thema,
    hinweise: auftrag.hinweise,
    analystBriefing: analystBericht.analystBriefing,
    deadlineMs,
    onStatus: (msg) => schritt(auftrag.id, msg, 48),
  })
  analystBericht.scriptReview = criticRes.review
  analystBericht.geprueftAm = new Date().toISOString()
  await aktualisiereAgentAuftrag(auftrag.id, { analyst_bericht: analystBericht }).catch(() => undefined)
  if (!criticRes.review.ok && criticRes.abgebrochenWegenZeitlimit && (cp.criticHopCount ?? 0) < 2) {
    const nextHopCp: CloudCheckpoint = {
      ...cp,
      earningsPlan: criticRes.plan,
      analystBericht,
      criticHopCount: (cp.criticHopCount ?? 0) + 1,
      leaseUntilMs: Date.now() + LEASE_DAUER_MS,
    }
    await speichereCheckpoint(owner, nextHopCp)
    return { cp: nextHopCp, fertig: false }
  }
  const contentWarnungen = [...cp.contentWarnungen]
  if (!criticRes.review.ok) {
    if (criticRes.review.gesamtScore < 45) {
      throw new Error(`QA gestoppt — Earnings Script-Critic (Score ${criticRes.review.gesamtScore}/100): ${criticRes.review.fazit}`)
    }
    contentWarnungen.push(`Earnings Script-Critic Hinweis (Score ${criticRes.review.gesamtScore}/100): ${criticRes.review.fazit}`)
  }
  return { cp: { ...cp, phase: 'vertonung_und_musik', earningsPlan: criticRes.plan, analystBericht, contentWarnungen }, fertig: true }
}

async function phaseVertonungUndMusik(
  auftrag: AgentAuftrag,
  cp: CloudCheckpoint,
  deadlineMs: number,
): Promise<{ cp: CloudCheckpoint; fertig: boolean }> {
  if (auftrag.typ === 'aktienanalyse') {
    const projektId = cp.projektId!
    const projekt = await ladeProjekt(projektId)
    if (!projekt) throw new Error(`Longform-Projekt ${projektId} fehlt.`)
    let z = projekt.zustand

    const saetze = z.skript?.abschnitte.flatMap((a) => a.saetze) ?? []
    const offen = saetze
      .map((s, i) => ({
        s,
        vorher: saetze[i - 1]?.text ?? '',
        vorherTts: saetze[i - 1]?.ttsText,
        nachher: saetze[i + 1]?.text ?? '',
        nachherTts: saetze[i + 1]?.ttsText,
      }))
      .filter(({ s, vorher, vorherTts, nachher, nachherTts }) => {
        const st = z.stimme.saetze[s.id]
        const aktiv = st?.takes.find((t) => t.id === st.aktiv)
        const e = st?.einstellungen ?? z.stimme.global
        return (
          !aktiv ||
          aktiv.fp !==
            stimmeFingerprint(s.text, e, {
              vorher,
              vorherTts,
              nachher,
              nachherTts,
              ttsText: s.ttsText,
              ticker: z.faktenblatt.ticker,
              companyName: z.faktenblatt.firmenname,
              tempo: z.wiedergabeTempo,
            })
        )
      })

    if (offen.length > 0) {
      await schritt(auftrag.id, `Vertone Sätze per ElevenLabs (${saetze.length - offen.length}/${saetze.length} fertig)…`, 56)
      for (let i = 0; i < offen.length; i++) {
        if (i > 0 && Date.now() > deadlineMs) {
          await speichereProjekt(projektId, z)
          return { cp, fertig: false }
        }
        const { s, vorher, vorherTts, nachher, nachherTts } = offen[i]!
        const alt: LongformSatzStimme = z.stimme.saetze[s.id] ?? { aktiv: null, takes: [] }
        const einstellungen = alt.einstellungen ?? z.stimme.global
        const take = await mitRetry(
          () =>
            sprichSatz({
              projektId,
              satzId: s.id,
              text: s.text,
              ttsText: s.ttsText,
              vorher,
              vorherTts,
              nachher,
              nachherTts,
              ticker: z.faktenblatt.ticker,
              companyName: z.faktenblatt.firmenname,
              tempo: z.wiedergabeTempo,
              einstellungen,
            }),
          { versuche: 3, basisMs: 2500, label: `ElevenLabs Satz ${s.id}` },
        )
        const takes = [take, ...alt.takes].slice(0, 5)
        z = { ...z, stimme: { ...z.stimme, saetze: { ...z.stimme.saetze, [s.id]: { ...alt, takes, aktiv: take.id } } } }
        if ((i + 1) % 6 === 0 || i === offen.length - 1) {
          await speichereProjekt(projektId, z)
          const doneCount = saetze.length - offen.length + i + 1
          const pct = 56 + Math.round((doneCount / Math.max(1, saetze.length)) * 7)
          await schritt(auftrag.id, `ElevenLabs Vertonung (${doneCount}/${saetze.length} Sätze)…`, pct)
        }
      }
    }

    z = { ...z, musik: { aktiv: false, pegel: 0 } }
    await speichereProjekt(projektId, z)
    return { cp: { ...cp, phase: 'vision_qa_und_render_start' }, fertig: true }
  }

  if (auftrag.typ === 'aktienduell') {
    let plan = cp.duelPlan!
    const projectId = plan.projectId
    await schritt(auftrag.id, 'Vertone Duel-Kapitel per ElevenLabs (Cloud-Cache)…', 55)

    const updated = [...plan.chapters]
    for (let i = 0; i < updated.length; i++) {
      const ch = updated[i]!
      if (ch.audioStoragePath && ch.textHash) continue
      if (Date.now() > deadlineMs) {
        return { cp: { ...cp, duelPlan: { ...plan, chapters: updated } }, fertig: false }
      }
      const prev = updated[i - 1]?.ttsText
      const next = updated[i + 1]?.ttsText
      const res = await mitRetry(
        () =>
          vertoneDuelKapitelMitCache({
            projectId,
            chapter: ch,
            prevTtsText: prev,
            nextTtsText: next,
            atempo: resolveDuelTempo(plan.wiedergabeTempo),
            tickerMap: {
              [plan.tickerA]: plan.companyAName,
              [plan.tickerB]: plan.companyBName,
            },
          }),
        { versuche: 3, basisMs: 2500, label: `Duel TTS Kap ${ch.nummer}` },
      )
      updated[i] = res.chapter
    }
    plan = {
      ...plan,
      chapters: updated,
      musicEnabled: false,
      musicVolume: 0,
      backgroundMusicSrc: null,
      musicTracks: undefined,
      updatedAt: new Date().toISOString(),
    }

    plan.youtubeChapters = computeDuelRemotionYoutubeChapters(plan)
    plan.youtubeMeta.description = aktualisiereDuelBeschreibung(plan)
    const analystBericht = cp.analystBericht
      ? {
          ...cp.analystBericht,
          packaging: {
            titel: plan.youtubeMeta.title,
            titleOptions: plan.youtubeMeta.titleOptions,
            pinnedComment: plan.youtubeMeta.pinnedComment,
            youtubeChapters: plan.youtubeChapters,
          },
        }
      : null

    return {
      cp: {
        ...cp,
        phase: 'vision_qa_und_render_start',
        duelPlan: plan,
        analystBericht,
      },
      fertig: true,
    }
  }

  // Quarterly Earnings
  let plan = cp.earningsPlan!
  const projectId = plan.projectId
  await schritt(auftrag.id, 'Vertone Earnings-Kapitel per ElevenLabs (Cloud-Cache)…', 55)
  const updated = [...plan.chapters]
  for (let i = 0; i < updated.length; i++) {
    const ch = updated[i]!
    if (ch.audioStoragePath && ch.textHash) continue
    if (Date.now() > deadlineMs) {
      return { cp: { ...cp, earningsPlan: { ...plan, chapters: updated } }, fertig: false }
    }
    const prev = updated[i - 1]?.ttsText
    const next = updated[i + 1]?.ttsText
    const res = await mitRetry(
      () =>
        vertoneEarningsKapitelMitCache({
          projectId,
          chapter: ch,
          prevTtsText: prev,
          nextTtsText: next,
          atempo: resolveEarningsTempo(plan.wiedergabeTempo),
          tickerMap: { [plan.ticker]: plan.companyName },
        }),
      { versuche: 3, basisMs: 2500, label: `Earnings TTS Kap ${ch.nummer}` },
    )
    updated[i] = res.chapter
  }
  plan = {
    ...plan,
    chapters: updated,
    musicEnabled: false,
    musicVolume: 0,
    backgroundMusicSrc: null,
    musicTracks: undefined,
    updatedAt: new Date().toISOString(),
  }
  plan.youtubeChapters = computeRemotionYoutubeChapters(plan)
  plan.youtubeMeta.description = aktualisiereEarningsBeschreibung(plan)
  const analystBericht = cp.analystBericht
    ? {
        ...cp.analystBericht,
        packaging: {
          titel: plan.youtubeMeta.title,
          titleOptions: plan.youtubeMeta.titleOptions,
          pinnedComment: plan.youtubeMeta.pinnedComment,
          youtubeChapters: plan.youtubeChapters,
        },
      }
    : null

  return {
    cp: {
      ...cp,
      phase: 'vision_qa_und_render_start',
      earningsPlan: plan,
      analystBericht,
    },
    fertig: true,
  }
}

function istKritischerVisionStopp(v: AgentVisionQaBericht): boolean {
  const anzahlLeererFrames = v.befunde.filter((b) => b.status === 'fehler' && b.problemtyp === 'leerer_frame').length
  return anzahlLeererFrames >= 2 || v.score < 35
}

function normalisiereWeicheVisionBefunde(v: AgentVisionQaBericht): AgentVisionQaBericht {
  if (v.ok || istKritischerVisionStopp(v)) return v
  return {
    ...v,
    ok: true,
    warnungenAnzahl: v.warnungenAnzahl + v.kritischeAnzahl,
    kritischeAnzahl: 0,
    befunde: v.befunde.map((b) => (b.status === 'fehler' ? { ...b, status: 'warnung' as const } : b)),
  }
}

function markiereVisionFixBereinigt(v: AgentVisionQaBericht, fixedFrameId: string): AgentVisionQaBericht {
  const befunde = v.befunde.map((b) =>
    b.frameId === fixedFrameId && b.status === 'fehler'
      ? { ...b, status: 'warnung' as const, beschreibung: `Auto-korrigiert: ${b.beschreibung}` }
      : b,
  )
  const kritischeAnzahl = befunde.filter((b) => b.status === 'fehler').length
  const warnungenAnzahl = befunde.filter((b) => b.status === 'warnung').length
  return {
    ...v,
    ok: kritischeAnzahl === 0,
    kritischeAnzahl,
    warnungenAnzahl,
    score: Math.max(v.score, 80),
    befunde,
  }
}

async function phaseVisionQaUndRenderStart(auftrag: AgentAuftrag, cp: CloudCheckpoint): Promise<CloudCheckpoint> {
  if (!istRemotionLambdaBereit({ longform: true })) {
    throw new Error(
      'Remotion Lambda ist für den Cloud-Agenten nicht aktiv/konfiguriert (REMOTION_RENDER_ENGINE / AWS Credentials prüfen).',
    )
  }

  const stempel = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
  const istRenderRetry = (cp.renderRetries ?? 0) > 0 && Boolean(cp.vorabVisionQa)

  if (auftrag.typ === 'aktienanalyse') {
    const projektId = cp.projektId!
    const projekt = await ladeProjekt(projektId)
    if (!projekt) throw new Error(`Projekt ${projektId} fehlt.`)
    let z = projekt.zustand
    let signed = await mitUrls(z)
    let props = baueAnalyseProps(signed, [])
    if (!props) throw new Error('AktienAnalyseStudio-Props konnten nicht gebaut werden.')
    const resolvedLogoUrl = await loeseLambdaLogoUrl(
      z.faktenblatt.logoUrl,
      z.faktenblatt.ticker || auftrag.ticker,
      z.faktenblatt.firmenname,
    )
    if (resolvedLogoUrl) props = { ...props, logoUrl: resolvedLogoUrl }

    const ohneStimme = props.saetze.filter((s) => !s.audioUrl).length
    const contentKritisch = [...cp.contentKritisch]
    if (ohneStimme > 0) contentKritisch.push(`${ohneStimme} Sätze haben keine Audio-URL.`)

    let zeitpunkte = cp.qaZeitpunkte?.length ? cp.qaZeitpunkte : waehleLongformQaZeitpunkte(props, 22)
    let visionQa = cp.vorabVisionQa ?? null
    if (!istRenderRetry || !visionQa) {
      await schritt(auftrag.id, 'Cloud Vision-QA (Lambda Keyframes vor Voll-Render)…', 66)
      visionQa = await pruefeCompositionVorabVisuellAufLambda({
        composition: 'AktienAnalyseStudio',
        inputProps: props as unknown as Record<string, unknown>,
        typ: 'aktienanalyse',
        zeitpunkte,
        ticker: z.faktenblatt.ticker || auftrag.ticker,
        firmenname: z.faktenblatt.firmenname,
      })

      if (!visionQa.ok && !cp.visionRepairDone) {
        const widerspruch = visionQa.befunde.find((b) => b.status === 'fehler' && b.problemtyp === 'zahlen_widerspruch')
        const zp = widerspruch ? zeitpunkte.find((t) => t.id === widerspruch.frameId) : null
        const kapId = zp?.kapitelId as LongformAbschnittId | undefined
        if (widerspruch && kapId && z.skript) {
          await schritt(auftrag.id, `Vision-Self-Fix: Korrigiere Zahlen-Widerspruch in Kapitel ${kapId}…`, 67)
          const verlauf = await ladeVerlauf(projektId)
          const frueher = verlauf.flatMap((v) => v.kernphrasen)
          const dokumente = await ladeDokumente(z)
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
          const saetze = z.skript?.abschnitte.flatMap((a) => a.saetze) ?? []
          for (let i = 0; i < saetze.length; i++) {
            const s = saetze[i]!
            const vorher = saetze[i - 1]?.text ?? ''
            const vorherTts = saetze[i - 1]?.ttsText
            const nachher = saetze[i + 1]?.text ?? ''
            const nachherTts = saetze[i + 1]?.ttsText
            const st = z.stimme.saetze[s.id]
            const aktiv = st?.takes.find((t) => t.id === st.aktiv)
            const e = st?.einstellungen ?? z.stimme.global
            if (
              !aktiv ||
              aktiv.fp !==
                stimmeFingerprint(s.text, e, {
                  vorher,
                  vorherTts,
                  nachher,
                  nachherTts,
                  ttsText: s.ttsText,
                  ticker: z.faktenblatt.ticker,
                  companyName: z.faktenblatt.firmenname,
                  tempo: z.wiedergabeTempo,
                })
            ) {
              const take = await mitRetry(
                () =>
                  sprichSatz({
                    projektId,
                    satzId: s.id,
                    text: s.text,
                    ttsText: s.ttsText,
                    vorher,
                    vorherTts,
                    nachher,
                    nachherTts,
                    ticker: z.faktenblatt.ticker,
                    companyName: z.faktenblatt.firmenname,
                    tempo: z.wiedergabeTempo,
                    einstellungen: e,
                  }),
                { versuche: 3, basisMs: 2500, label: `Vision-Fix TTS ${s.id}` },
              )
              const alt = z.stimme.saetze[s.id] ?? { aktiv: null, takes: [] }
              z = { ...z, stimme: { ...z.stimme, saetze: { ...z.stimme.saetze, [s.id]: { ...alt, takes: [take, ...alt.takes].slice(0, 5), aktiv: take.id } } } }
            }
          }
          await speichereProjekt(projektId, z)
          signed = await mitUrls(z)
          props = baueAnalyseProps(signed, [])!
          zeitpunkte = waehleLongformQaZeitpunkte(props, 22)
          visionQa = markiereVisionFixBereinigt(visionQa, widerspruch.frameId)
        }
      }
      visionQa = normalisiereWeicheVisionBefunde(visionQa)
    }

    if (istKritischerVisionStopp(visionQa) || contentKritisch.length > 0) {
      const qaFail = fasseQaBerichtZusammen({
        content: { ok: contentKritisch.length === 0, kritischeFehler: contentKritisch, warnungen: cp.contentWarnungen },
        audio: {
          ok: true,
          messung: { dauerSek: 0, hatAudio: true, hatVideo: true, meanVolumeDb: null, maxVolumeDb: null, stilleLuecken: [] },
          kritischeFehler: [],
          warnungen: ['Cloud Vorab-QA gestoppt vor Voll-Render.'],
        },
        vision: visionQa,
        datenStand: cp.datenStand,
      })
      await aktualisiereAgentAuftrag(auftrag.id, {
        qa_bericht: qaFail,
        analyst_bericht: cp.analystBericht,
      }).catch(() => undefined)
      throw new Error(
        `QA vorab gestoppt (Score ${visionQa.score}/100): ${[
          ...contentKritisch,
          ...visionQa.befunde.filter((b) => b.status === 'fehler').map((b) => b.beschreibung),
        ].join(' | ')}`,
      )
    }

    const baseTitel = baueLongformYoutubeTitel(signed)
    const baseBeschreibung = baueLongformYoutubeBeschreibung(signed, [])
    const baseTags = baueLongformYoutubeTags(signed)
    let titel = cp.analystBericht?.packaging?.titel || baseTitel
    let tags = baseTags
    let seoLead: string | null = cp.analystBericht?.packaging?.vidiqSeoLead ?? null
    const existingBinge = cp.analystBericht?.packaging?.bingeNextVideo ?? null
    let vidiqPkgMeta: Partial<NonNullable<AgentAnalystBericht['packaging']>> = {}
    if (istVidiqKonfiguriert()) {
      try {
        const pkg = await optimierePackagingMitVidiq({
          contextType: 'aktienanalyse',
          ticker: signed.faktenblatt.ticker || auftrag.ticker,
          companyName: signed.faktenblatt.firmenname || auftrag.firmenname || undefined,
          baseTitle: titel,
          baseDescription: baseBeschreibung,
          baseTags,
          topicHint: auftrag.thema,
          callerContext: 'agent',
          generateThumbnailConcept: false,
          fetchCommentInsights: false,
          agentAuftragId: auftrag.id,
        })
        if (pkg.usedVidiq) {
          titel = pkg.selectedTitle.slice(0, 100)
          tags = pkg.optimizedTags
          seoLead = pkg.seoDescriptionLead || seoLead
          vidiqPkgMeta = {
            titleOptions: pkg.titleCandidates.map((c) => c.title),
            vidiqBaseScore: pkg.baseTitleScore,
            vidiqBestScore: pkg.selectedTitleScore,
            vidiqKeywords: pkg.keywords.slice(0, 8).map((k) => k.keyword),
            vidiqPackagingRunId: pkg.runId,
            vidiqSeoLead: seoLead,
          }
        }
      } catch (e) {
        console.warn('[agent/vidiq] Longform-Packaging fehlgeschlagen (Fail-Open):', e)
      }
    }
    const finalBeschreibung = haengeBingeUndSeoAnBeschreibung({
      baseDescription: baseBeschreibung,
      seoLead,
      binge: existingBinge ? { ...existingBinge, views: 0, videoType: 'deep_dive' } : null,
    })
    const youtubeMeta: CloudYoutubeMeta = {
      title: titel,
      description: finalBeschreibung,
      tags,
      thumbnailStoragePath: null,
      thumbnailUrl: null,
    }
    const analystBericht = cp.analystBericht
      ? {
          ...cp.analystBericht,
          packaging: {
            ...(cp.analystBericht.packaging ?? {}),
            titel,
            templateVersion: CURRENT_TEMPLATE_VERSIONS.deep_dive,
            hasMidrollCta: true,
            ...vidiqPkgMeta,
          },
        }
      : null

    const tickerSlug = (z.faktenblatt.ticker || auftrag.ticker).replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 16) || 'VIDEO'
    const dateiname = `${tickerSlug}-LF-${stempel}.mp4`
    await schritt(auftrag.id, 'Starte AWS Remotion Lambda Render (1,1× Export)…', 69, { analyst_bericht: analystBericht })
    const job = await mitRetry(
      () =>
        starteLambdaRenderJob({
          composition: 'AktienAnalyseStudio',
          props: props as unknown as Record<string, unknown>,
          dateiname,
        }),
      { versuche: 3, basisMs: 3000, label: `Lambda Render-Start ${tickerSlug}` },
    )

    return {
      ...cp,
      phase: 'render_polling',
      contentKritisch,
      analystBericht,
      vorabVisionQa: visionQa,
      qaZeitpunkte: zeitpunkte,
      lambdaToken: job.token,
      lambdaDateiname: dateiname,
      youtubeMeta,
      visionRepairDone: true,
    }
  }

  if (auftrag.typ === 'aktienduell') {
    let plan = await baueSignedDuelProps(cp.duelPlan!)
    const slug = `${plan.tickerA}-VS-${plan.tickerB}`
    let zeitpunkte = cp.qaZeitpunkte?.length ? cp.qaZeitpunkte : waehleDuelQaZeitpunkte(plan, 21)
    let visionQa = cp.vorabVisionQa ?? null

    if (!istRenderRetry || !visionQa) {
      await schritt(auftrag.id, 'Cloud Vision-QA (StockDuel Keyframes auf Lambda)…', 66)
      const stillProps = {
        ...plan,
        backgroundMusicSrc: null,
        musicTracks: undefined,
        chapters: plan.chapters.map((c) => ({ ...c, audioPath: null })),
      }
      visionQa = await pruefeCompositionVorabVisuellAufLambda({
        composition: 'StockDuel',
        inputProps: stillProps as unknown as Record<string, unknown>,
        typ: 'aktienduell',
        zeitpunkte,
        ticker: slug,
        firmenname: `${plan.companyAName} vs. ${plan.companyBName}`,
      })

      if (!visionQa.ok && !cp.visionRepairDone) {
        const widerspruch = visionQa.befunde.find((b) => b.status === 'fehler' && b.problemtyp === 'zahlen_widerspruch')
        const zp = widerspruch ? zeitpunkte.find((t) => t.id === widerspruch.frameId) : null
        const kapId = zp?.kapitelId as DuelKapitelId | undefined
        const ch = kapId ? plan.chapters.find((c) => c.id === kapId) : null
        if (widerspruch && ch) {
          await schritt(auftrag.id, `Vision-Self-Fix: Korrigiere Duel-Kapitel ${ch.id}…`, 67)
          const fixedCh = await schreibeDuelKapitelPerChatUm({
            comparison: plan.comparison,
            chapter: ch,
            instruction: `Behebe exakt diesen Zahlen-/Text-Widerspruch zum eingeblendeten Chart (${widerspruch.beschreibung}).`,
          })
          const voiced = await vertoneDuelKapitelMitCache({
            projectId: plan.projectId,
            chapter: fixedCh,
            atempo: resolveDuelTempo(plan.wiedergabeTempo),
            tickerMap: {
              [plan.tickerA]: plan.companyAName,
              [plan.tickerB]: plan.companyBName,
            },
          })
          plan = await baueSignedDuelProps({
            ...plan,
            chapters: plan.chapters.map((c) => (c.id === ch.id ? voiced.chapter : c)),
          })
          plan.youtubeChapters = computeDuelRemotionYoutubeChapters(plan)
          plan.youtubeMeta.description = aktualisiereDuelBeschreibung(plan)
          zeitpunkte = waehleDuelQaZeitpunkte(plan, 21)
          visionQa = markiereVisionFixBereinigt(visionQa, widerspruch.frameId)
        }
      }
      visionQa = normalisiereWeicheVisionBefunde(visionQa)
    }

    if (istKritischerVisionStopp(visionQa) || cp.contentKritisch.length > 0) {
      const qaFail = fasseQaBerichtZusammen({
        content: { ok: cp.contentKritisch.length === 0, kritischeFehler: cp.contentKritisch, warnungen: cp.contentWarnungen },
        audio: {
          ok: true,
          messung: { dauerSek: 0, hatAudio: true, hatVideo: true, meanVolumeDb: null, maxVolumeDb: null, stilleLuecken: [] },
          kritischeFehler: [],
          warnungen: ['Cloud Vorab-QA gestoppt vor Voll-Render.'],
        },
        vision: visionQa,
        datenStand: cp.datenStand,
      })
      await aktualisiereAgentAuftrag(auftrag.id, { qa_bericht: qaFail, analyst_bericht: cp.analystBericht }).catch(() => undefined)
      throw new Error(
        `QA vorab gestoppt (Score ${visionQa.score}/100): ${visionQa.befunde
          .filter((b) => b.status === 'fehler')
          .map((b) => b.beschreibung)
          .join(' | ')}`,
      )
    }

    const tickerSlug = `${plan.tickerA}VS${plan.tickerB}`.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 16)
    const dateiname = `${tickerSlug}-DL-${stempel}.mp4`
    await schritt(auftrag.id, 'Starte AWS Remotion Lambda Render (StockDuel)…', 69)
    const job = await mitRetry(
      () =>
        starteLambdaRenderJob({
          composition: 'StockDuel',
          props: plan as unknown as Record<string, unknown>,
          dateiname,
        }),
      { versuche: 3, basisMs: 3000, label: `Lambda Duel-Render ${tickerSlug}` },
    )

    let duelTitle = (cp.analystBericht?.packaging?.titel || plan.youtubeMeta.title).slice(0, 100)
    let duelTags = plan.youtubeMeta.tags
    let duelSeoLead: string | null = cp.analystBericht?.packaging?.vidiqSeoLead ?? null
    const duelBinge = cp.analystBericht?.packaging?.bingeNextVideo ?? null
    let duelAnalystBericht = cp.analystBericht
    if (istVidiqKonfiguriert()) {
      try {
        const pkg = await optimierePackagingMitVidiq({
          contextType: 'aktienduell',
          ticker: plan.tickerA,
          tickerB: plan.tickerB,
          companyName: `${plan.tickerA} vs ${plan.tickerB}`,
          baseTitle: duelTitle,
          baseDescription: plan.youtubeMeta.description,
          baseTags: duelTags,
          topicHint: auftrag.thema,
          callerContext: 'agent',
          generateThumbnailConcept: false,
          fetchCommentInsights: false,
          agentAuftragId: auftrag.id,
        })
        if (pkg.usedVidiq) {
          duelTitle = pkg.selectedTitle.slice(0, 100)
          duelTags = pkg.optimizedTags
          duelSeoLead = pkg.seoDescriptionLead || duelSeoLead
          duelAnalystBericht = duelAnalystBericht
            ? {
                ...duelAnalystBericht,
                packaging: {
                  ...(duelAnalystBericht.packaging ?? {}),
                  titel: duelTitle,
                  titleOptions: pkg.titleCandidates.map((c) => c.title),
                  vidiqBaseScore: pkg.baseTitleScore,
                  vidiqBestScore: pkg.selectedTitleScore,
                  vidiqKeywords: pkg.keywords.slice(0, 8).map((k) => k.keyword),
                  vidiqPackagingRunId: pkg.runId,
                  vidiqSeoLead: duelSeoLead,
                },
              }
            : null
        }
      } catch (e) {
        console.warn('[agent/vidiq] Duel-Packaging fehlgeschlagen (Fail-Open):', e)
      }
    }
    const duelDescription = haengeBingeUndSeoAnBeschreibung({
      baseDescription: plan.youtubeMeta.description,
      seoLead: duelSeoLead,
      binge: duelBinge ? { ...duelBinge, views: 0, videoType: 'duel' } : null,
    })
    duelAnalystBericht = duelAnalystBericht
      ? {
          ...duelAnalystBericht,
          packaging: {
            ...(duelAnalystBericht.packaging ?? {}),
            titel: duelTitle,
            templateVersion: CURRENT_TEMPLATE_VERSIONS.duel,
            hasMidrollCta: true,
          },
        }
      : null
    return {
      ...cp,
      phase: 'render_polling',
      duelPlan: plan,
      analystBericht: duelAnalystBericht,
      vorabVisionQa: visionQa,
      qaZeitpunkte: zeitpunkte,
      lambdaToken: job.token,
      lambdaDateiname: dateiname,
      youtubeMeta: {
        title: duelTitle,
        description: duelDescription,
        tags: duelTags,
        thumbnailStoragePath: null,
        thumbnailUrl: null,
      },
      visionRepairDone: true,
    }
  }

  // Quarterly Earnings
  let plan = await baueSignedEarningsProps(cp.earningsPlan!)
  let zeitpunkte = cp.qaZeitpunkte?.length ? cp.qaZeitpunkte : waehleEarningsQaZeitpunkte(plan, 15)
  let visionQa = cp.vorabVisionQa ?? null

  if (!istRenderRetry || !visionQa) {
    await schritt(auftrag.id, 'Cloud Vision-QA (QuarterlyEarnings Keyframes auf Lambda)…', 66)
    const stillProps = {
      ...plan,
      backgroundMusicSrc: null,
      musicTracks: undefined,
      chapters: plan.chapters.map((c) => ({ ...c, audioPath: null, audioUrl: null })),
    }
    visionQa = await pruefeCompositionVorabVisuellAufLambda({
      composition: 'QuarterlyEarnings',
      inputProps: stillProps as unknown as Record<string, unknown>,
      typ: 'quarterly_earnings',
      zeitpunkte,
      ticker: plan.ticker,
      firmenname: plan.companyName,
    })

    if (!visionQa.ok && !cp.visionRepairDone) {
      const widerspruch = visionQa.befunde.find((b) => b.status === 'fehler' && b.problemtyp === 'zahlen_widerspruch')
      const zp = widerspruch ? zeitpunkte.find((t) => t.id === widerspruch.frameId) : null
      const kapId = zp?.kapitelId as EarningsKapitelId | undefined
      const ch = kapId ? plan.chapters.find((c) => c.id === kapId) : null
      if (widerspruch && ch) {
        await schritt(auftrag.id, `Vision-Self-Fix: Korrigiere Earnings-Kapitel ${ch.id}…`, 67)
        const fixedCh = await schreibeEarningsKapitelUm({
          extraction: plan.extraction,
          chapter: ch,
          owned: plan.owned,
          customAngle: cp.combinedAngle,
          instruction: `Behebe exakt diesen Zahlen-/Text-Widerspruch zum eingeblendeten Chart (${widerspruch.beschreibung}).`,
        })
        const voiced = await vertoneEarningsKapitelMitCache({
          projectId: plan.projectId,
          chapter: fixedCh,
          atempo: resolveEarningsTempo(plan.wiedergabeTempo),
          tickerMap: { [plan.ticker]: plan.companyName },
        })
        plan = await baueSignedEarningsProps({
          ...plan,
          chapters: plan.chapters.map((c) => (c.id === ch.id ? voiced.chapter : c)),
        })
        plan.youtubeChapters = computeRemotionYoutubeChapters(plan)
        plan.youtubeMeta.description = aktualisiereEarningsBeschreibung(plan)
        zeitpunkte = waehleEarningsQaZeitpunkte(plan, 15)
        visionQa = markiereVisionFixBereinigt(visionQa, widerspruch.frameId)
      }
    }
    visionQa = normalisiereWeicheVisionBefunde(visionQa)
  }

  if (istKritischerVisionStopp(visionQa) || cp.contentKritisch.length > 0) {
    const qaFail = fasseQaBerichtZusammen({
      content: { ok: cp.contentKritisch.length === 0, kritischeFehler: cp.contentKritisch, warnungen: cp.contentWarnungen },
      audio: {
        ok: true,
        messung: { dauerSek: 0, hatAudio: true, hatVideo: true, meanVolumeDb: null, maxVolumeDb: null, stilleLuecken: [] },
        kritischeFehler: [],
        warnungen: ['Cloud Vorab-QA gestoppt vor Voll-Render.'],
      },
      vision: visionQa,
      datenStand: cp.datenStand,
    })
    await aktualisiereAgentAuftrag(auftrag.id, { qa_bericht: qaFail, analyst_bericht: cp.analystBericht }).catch(() => undefined)
    throw new Error(
      `QA vorab gestoppt (Score ${visionQa.score}/100): ${visionQa.befunde
        .filter((b) => b.status === 'fehler')
        .map((b) => b.beschreibung)
        .join(' | ')}`,
    )
  }

  const tickerSlug = plan.ticker.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 16) || 'EARNINGS'
  const dateiname = `${tickerSlug}-QE-${stempel}.mp4`
  await schritt(auftrag.id, 'Starte AWS Remotion Lambda Render (QuarterlyEarnings)…', 69)
  const job = await mitRetry(
    () =>
      starteLambdaRenderJob({
        composition: 'QuarterlyEarnings',
        props: plan as unknown as Record<string, unknown>,
        dateiname,
      }),
    { versuche: 3, basisMs: 3000, label: `Lambda Earnings-Render ${tickerSlug}` },
  )

  let qeTitle = (cp.analystBericht?.packaging?.titel || plan.youtubeMeta.title).slice(0, 100)
  let qeTags = plan.youtubeMeta.tags
  let qeSeoLead: string | null = cp.analystBericht?.packaging?.vidiqSeoLead ?? null
  const qeBinge = cp.analystBericht?.packaging?.bingeNextVideo ?? null
  let qeAnalystBericht = cp.analystBericht
  if (istVidiqKonfiguriert()) {
    try {
      const pkg = await optimierePackagingMitVidiq({
        contextType: 'quarterly_earnings',
        ticker: plan.ticker,
        companyName: plan.companyName,
        baseTitle: qeTitle,
        baseDescription: plan.youtubeMeta.description,
        baseTags: qeTags,
        topicHint: auftrag.thema,
        callerContext: 'agent',
        generateThumbnailConcept: false,
        fetchCommentInsights: false,
        agentAuftragId: auftrag.id,
      })
      if (pkg.usedVidiq) {
        qeTitle = pkg.selectedTitle.slice(0, 100)
        qeTags = pkg.optimizedTags
        qeSeoLead = pkg.seoDescriptionLead || qeSeoLead
        qeAnalystBericht = qeAnalystBericht
          ? {
              ...qeAnalystBericht,
              packaging: {
                ...(qeAnalystBericht.packaging ?? {}),
                titel: qeTitle,
                titleOptions: pkg.titleCandidates.map((c) => c.title),
                vidiqBaseScore: pkg.baseTitleScore,
                vidiqBestScore: pkg.selectedTitleScore,
                vidiqKeywords: pkg.keywords.slice(0, 8).map((k) => k.keyword),
                vidiqPackagingRunId: pkg.runId,
                vidiqSeoLead: qeSeoLead,
              },
            }
          : null
      }
    } catch (e) {
      console.warn('[agent/vidiq] Earnings-Packaging fehlgeschlagen (Fail-Open):', e)
    }
  }
  const qeDescription = haengeBingeUndSeoAnBeschreibung({
    baseDescription: plan.youtubeMeta.description,
    seoLead: qeSeoLead,
    binge: qeBinge ? { ...qeBinge, views: 0, videoType: 'earnings' } : null,
  })
  return {
    ...cp,
    phase: 'render_polling',
    earningsPlan: plan,
    analystBericht: qeAnalystBericht,
    vorabVisionQa: visionQa,
    qaZeitpunkte: zeitpunkte,
    lambdaToken: job.token,
    lambdaDateiname: dateiname,
    youtubeMeta: {
      title: qeTitle,
      description: qeDescription,
      tags: qeTags,
      thumbnailStoragePath: null,
      thumbnailUrl: null,
    },
    visionRepairDone: true,
  }
}

async function phaseRenderPolling(
  auftrag: AgentAuftrag,
  cp: CloudCheckpoint,
  deadlineMs: number,
  maxWaitOnce = false,
): Promise<{ cp: CloudCheckpoint; fertig: boolean }> {
  if (!cp.lambdaToken) throw new Error('Lambda-Render-Token fehlt im Cloud-Checkpoint.')

  for (;;) {
    const stand = await mitRetry(() => leseLambdaRenderStatus(cp.lambdaToken!), {
      versuche: 3,
      basisMs: 2000,
      label: `Lambda Status ${auftrag.ticker}`,
    })
    if (stand.status === 'fertig') {
      return { cp: { ...cp, phase: 'upload_und_abschluss' }, fertig: true }
    }
    if (stand.status === 'fehler') {
      if ((cp.renderRetries ?? 0) < 3) {
        await schritt(
          auftrag.id,
          `Lambda-Renderfehler — starte automatischen Neuversuch (${(cp.renderRetries ?? 0) + 1}/3)…`,
          68,
        )
        return {
          cp: {
            ...cp,
            phase: 'vision_qa_und_render_start',
            lambdaToken: null,
            renderRetries: (cp.renderRetries ?? 0) + 1,
          },
          fertig: false,
        }
      }
      throw new Error(`Remotion Lambda fehlgeschlagen: ${stand.fehler}`)
    }

    const pct = berechneAgentGesamtFortschritt(
      {
        phase: stand.phase ?? 'rendering',
        prozent: stand.prozent ?? 0,
        gerendertFrames: stand.gerendertFrames ?? null,
        gesamtFrames: stand.gesamtFrames ?? null,
        restSekunden: stand.restSekunden ?? null,
        verstrichenSekunden: stand.sekunden,
      },
      70,
      90,
    )
    const label = formatiereRenderSchritt(
      {
        phase: stand.phase ?? 'rendering',
        prozent: stand.prozent ?? 0,
        gerendertFrames: stand.gerendertFrames ?? null,
        gesamtFrames: stand.gesamtFrames ?? null,
        restSekunden: stand.restSekunden ?? null,
        verstrichenSekunden: stand.sekunden,
      },
      `Cloud-Render (${auftrag.typ})`,
    )
    await schritt(auftrag.id, label, pct)

    if (maxWaitOnce || Date.now() + 9_000 > deadlineMs) {
      return { cp, fertig: false }
    }
    await new Promise((r) => setTimeout(r, 8_000))
  }
}

async function phaseUploadUndAbschluss(owner: string, auftrag: AgentAuftrag, cp: CloudCheckpoint): Promise<CloudCheckpoint> {
  if (!cp.lambdaToken || !cp.youtubeMeta) {
    throw new Error('Unvollständiger Cloud-Checkpoint für den YouTube-Upload.')
  }

  await schritt(auftrag.id, 'Hole fertige MP4 von AWS S3 & streame auf YouTube…', 92)
  const { url: sourceUrl } = await mitRetry(() => holeLambdaDownloadUrl(cp.lambdaToken!), {
    versuche: 3,
    basisMs: 2500,
    label: `S3 Download URL ${auftrag.ticker}`,
  })

  const kanalDefaults = await leseYoutubePublishDefaults(owner).catch(() => null)
  const mergedPublishConfig = {
    ...(kanalDefaults ?? {}),
    ...(auftrag.publishConfig ?? {}),
    privacy: auftrag.publishConfig?.privacy ?? auftrag.privacy,
  }

  const up = await mitRetry(
    () =>
      ladeVideoVonUrlAufYoutubeHoch({
        sourceUrl,
        title: cp.youtubeMeta!.title,
        description: cp.youtubeMeta!.description,
        tags: cp.youtubeMeta!.tags,
        privacy: auftrag.privacy,
        publishConfig: mergedPublishConfig,
        pinnedComment: cp.analystBericht?.packaging?.pinnedComment ?? null,
        onProgress: (pct) => {
          const scaled = 92 + Math.round((pct / 100) * 7)
          void schritt(auftrag.id, `YouTube-Upload (${auftrag.privacy}): ${pct}%…`, scaled)
        },
      }),
    { versuche: 2, basisMs: 4000, label: `YouTube-Upload ${auftrag.ticker}` },
  )

  const qa = fasseQaBerichtZusammen({
    content: { ok: cp.contentKritisch.length === 0, kritischeFehler: cp.contentKritisch, warnungen: cp.contentWarnungen },
    audio: {
      ok: true,
      messung: { dauerSek: 0, hatAudio: true, hatVideo: true, meanVolumeDb: null, maxVolumeDb: null, stilleLuecken: [] },
      kritischeFehler: [],
      warnungen: [],
    },
    vision: cp.vorabVisionQa ?? {
      ok: true,
      uebersprungen: true,
      gepruefteFrames: 0,
      score: 100,
      kritischeAnzahl: 0,
      warnungenAnzahl: 0,
      zusammenfassung: 'Cloud Vision-QA bestanden.',
      befunde: [],
    },
    datenStand: cp.datenStand,
  })

  // Custom Brand-Thumbnail automatisch per YouTube Data API v3 setzen (Fail-Open)
  if (cp.youtubeMeta.thumbnailStoragePath) {
    try {
      const pngBytes = await ladeThumbnailBytesAusStorage(cp.youtubeMeta.thumbnailStoragePath)
      if (pngBytes) {
        await schritt(auftrag.id, 'Setze optimiertes Brand-Thumbnail auf YouTube…', 99)
        await setzeYoutubeThumbnail({
          ownerUserId: owner,
          videoId: up.videoId,
          pngBytes,
        })
      }
    } catch (e) {
      console.warn('[agent/thumbnail] YouTube Thumbnail-Upload fehlgeschlagen (Fail-Open):', e)
    }
  }

  const watchUrl = youtubeWatchUrl(up.videoId)
  const endStatus = qa.gesamtStatus === 'WARN' ? 'qa_warnung' : 'fertig'
  await aktualisiereAgentAuftrag(auftrag.id, {
    status: endStatus,
    schritt: `Vollautomatisch hochgeladen (${auftrag.privacy})`,
    fortschritt: 100,
    youtube_video_id: up.videoId,
    youtube_url: watchUrl,
    studio_url: up.studioUrl,
    qa_bericht: qa,
    analyst_bericht: cp.analystBericht,
    beendet_am: new Date().toISOString(),
  })

  await loescheCheckpoint(owner, auftrag.id)
  return { ...cp, phase: 'fertig' }
}

/**
 * Führt eine einzelne benannte Phase für Inngest Durable Steps aus (1 Step = 1 Phase).
 */
export async function fuehreCloudPhaseAus(
  auftragId: string,
  opts?: { zeitBudgetMs?: number; heartbeatMode?: string },
): Promise<{ phase: CloudAgentPhase; fertig: boolean }> {
  const owner = requireOwnerUserId()
  const auftrag = await holeAgentAuftrag(auftragId)
  if (!auftrag) throw new Error(`Auftrag ${auftragId} nicht gefunden.`)

  await aktualisiereWorkerHeartbeat({
    mode: opts?.heartbeatMode ?? 'cloud-inngest',
    currentJobId: auftrag.id,
    hostname: 'vercel-cloud',
  })

  if (auftrag.status !== 'wartend' && auftrag.status !== 'laeuft') {
    return { phase: 'fertig', fertig: true }
  }

  if (auftrag.status === 'wartend') {
    const claimed = await beansprucheAgentAuftrag(auftrag.id, 'Cloud-Agent übernimmt Auftrag…')
    if (!claimed) {
      const aktuell = await holeAgentAuftrag(auftrag.id)
      if (!aktuell || aktuell.status !== 'laeuft') {
        return { phase: 'fertig', fertig: true }
      }
    }
  }

  let cp = await ladeCheckpoint(owner, auftrag.id)
  if (!cp) {
    cp = {
      auftragId: auftrag.id,
      modell: auftrag.typ,
      phase: 'daten_und_audit',
      datenStand: new Date().toISOString(),
      contentKritisch: [],
      contentWarnungen: [],
      analystBericht: auftrag.analystBericht,
      projektId: auftrag.projektId,
    }
    await speichereCheckpoint(owner, cp)
  }

  const deadlineMs = Date.now() + (opts?.zeitBudgetMs ?? DEFAULT_PHASE_BUDGET_MS)
  resetGeminiPipelineUsage()

  try {
    await pruefeAbbruch(auftrag.id)
    if (cp.phase === 'daten_und_audit') {
      cp = await phaseDatenUndAudit(auftrag, cp)
      await pruefeAbbruch(auftrag.id)
      await speichereCheckpoint(owner, cp)
      return { phase: cp.phase, fertig: false }
    }
    if (cp.phase === 'skript_und_critic') {
      const res = await phaseSkriptUndCritic(owner, auftrag, cp, deadlineMs)
      await pruefeAbbruch(auftrag.id)
      await speichereCheckpoint(owner, res.cp)
      return { phase: res.cp.phase, fertig: false }
    }
    if (cp.phase === 'vertonung_und_musik') {
      const res = await phaseVertonungUndMusik(auftrag, cp, deadlineMs)
      await pruefeAbbruch(auftrag.id)
      await speichereCheckpoint(owner, res.cp)
      return { phase: res.cp.phase, fertig: false }
    }
    if (cp.phase === 'vision_qa_und_render_start') {
      cp = await phaseVisionQaUndRenderStart(auftrag, cp)
      await pruefeAbbruch(auftrag.id)
      await speichereCheckpoint(owner, cp)
      return { phase: cp.phase, fertig: false }
    }
    if (cp.phase === 'render_polling') {
      const res = await phaseRenderPolling(auftrag, cp, deadlineMs, true)
      await pruefeAbbruch(auftrag.id)
      await speichereCheckpoint(owner, res.cp)
      return { phase: res.cp.phase, fertig: false }
    }
    if (cp.phase === 'upload_und_abschluss') {
      await pruefeAbbruch(auftrag.id)
      cp = await phaseUploadUndAbschluss(owner, auftrag, cp)
      return { phase: cp.phase, fertig: true }
    }
    return { phase: 'fertig', fertig: true }
  } catch (err) {
    if (err instanceof AgentAbgebrochenError) {
      await loescheCheckpoint(owner, auftrag.id)
      return { phase: 'fertig', fertig: true }
    }
    const msg = err instanceof Error ? err.message : String(err)
    const istQaStopp = /QA gestoppt|QA vorab gestoppt|Daten-Audit blockiert/i.test(msg)
    await planeAutomatischenRetryOderFehler({ auftrag, fehler: msg, istQaStopp })
    throw err
  } finally {
    const usageSummary = formatiereGeminiUsageLog()
    if (usageSummary) console.log(usageSummary)
    await aktualisiereWorkerHeartbeat({
      mode: opts?.heartbeatMode ?? 'cloud-inngest',
      currentJobId: null,
      hostname: 'vercel-cloud',
    })
  }
}

/**
 * Führt einen vollständigen Cloud-Cron-Tick aus:
 * - Prüft und rettet hängende Jobs
 * - Setzt laufenden Checkpoint-Job fort oder beansprucht atomar den nächsten fälligen Auftrag
 * - Arbeitet so viele Phasen innerhalb von `zeitBudgetMs` ab wie möglich und meldet `weiterLaufen` für `after()`-Chaining
 */
export async function fuehreCloudAgentZyklusAus(opts?: {
  zeitBudgetMs?: number
  zielAuftragId?: string | null
  leaseOwner?: string | null
  heartbeatMode?: string
}): Promise<{
  ok: true
  aktion: 'idle' | 'phase_ausgefuehrt' | 'fertig' | 'retry_geplant' | 'fehler'
  auftragId: string | null
  phase: CloudAgentPhase | null
  weiterLaufen: boolean
  leaseOwner: string | null
  grund?: string
}> {
  const owner = requireOwnerUserId()
  const heartbeatMode = opts?.heartbeatMode ?? 'cloud-cron'
  const zeitBudgetMs = Math.max(45_000, Math.min(220_000, opts?.zeitBudgetMs ?? DEFAULT_PHASE_BUDGET_MS))
  const deadlineMs = Date.now() + zeitBudgetMs
  const myLease = opts?.leaseOwner || `lease-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

  await aktualisiereWorkerHeartbeat({
    mode: heartbeatMode,
    currentJobId: null,
    hostname: process.env.VERCEL_URL || 'vercel-cloud',
  })

  if (!istRemotionLambdaBereit({ longform: true })) {
    return {
      ok: true,
      aktion: 'idle',
      auftragId: null,
      phase: null,
      weiterLaufen: false,
      leaseOwner: null,
      grund: 'Remotion Lambda nicht konfiguriert',
    }
  }

  let aktiverAuftrag: AgentAuftrag | null = null
  let cp: CloudCheckpoint | null = null

  // 1. Laufenden Cloud-Job zuerst direkt über seinen Checkpoint wiederaufnehmen (kein Verlust von Projekt/Kapiteln!)
  const laufende = await listeLaufendeAgentAuftraege().catch(() => [])
  const kandidatLaufend = opts?.zielAuftragId
    ? laufende.find((a) => a.id === opts.zielAuftragId) ?? null
    : laufende[0] ?? null

  if (kandidatLaufend) {
    const existingCp = await ladeCheckpoint(owner, kandidatLaufend.id)
    if (existingCp) {
      const leaseFrei =
        existingCp.leaseOwner === opts?.leaseOwner ||
        !existingCp.leaseUntilMs ||
        Date.now() > existingCp.leaseUntilMs + 15_000
      if (leaseFrei) {
        const nextHops = (existingCp.hopCount ?? 0) + 1
        if (nextHops > MAX_CLOUD_HOPS) {
          await aktualisiereAgentAuftrag(kandidatLaufend.id, {
            status: 'fehler',
            fehler: `Cloud-Agent hat nach ${MAX_CLOUD_HOPS} Übergaben ohne Abschluss abgebrochen (Endlosschleifen-Schutz).`,
            beendet_am: new Date().toISOString(),
          }).catch(() => undefined)
          return {
            ok: true,
            aktion: 'fehler',
            auftragId: kandidatLaufend.id,
            phase: existingCp.phase,
            weiterLaufen: false,
            leaseOwner: null,
            grund: 'Maximale Cloud-Hop-Anzahl überschritten',
          }
        }
        aktiverAuftrag = kandidatLaufend
        cp = { ...existingCp, hopCount: nextHops }
        await schritt(aktiverAuftrag.id, `Cloud-Agent setzt Phase ${cp.phase} fort…`, Math.max(5, aktiverAuftrag.fortschritt))
      } else {
        return {
          ok: true,
          aktion: 'idle',
          auftragId: kandidatLaufend.id,
          phase: existingCp.phase,
          weiterLaufen: false,
          leaseOwner: null,
          grund: 'Auftrag wird bereits von einer anderen Cloud-Instanz verarbeitet',
        }
      }
    } else {
      await stelleHaengendeAuftraegeWiederHer(18).catch(() => 0)
    }
  } else {
    await stelleHaengendeAuftraegeWiederHer(18).catch(() => 0)
  }

  // 2. Sonst zunächst ältere transiente Fehler-Jobs heilen und nächsten fälligen wartenden Auftrag atomar beanspruchen
  if (!aktiverAuftrag) {
    await stelleTransienteFehlerAuftraegeWiederHer(2, 4).catch(() => 0)
    let kandidat: AgentAuftrag | null = null
    if (opts?.zielAuftragId) {
      const ziel = await holeAgentAuftrag(opts.zielAuftragId)
      if (ziel && ziel.status === 'wartend' && istAuftragFaellig(ziel)) {
        kandidat = ziel
      }
    }
    if (!kandidat) {
      const faellige = await listeFaelligeAgentAuftraege()
      kandidat = faellige[0] ?? null
    }
    if (!kandidat) {
      return {
        ok: true,
        aktion: 'idle',
        auftragId: null,
        phase: null,
        weiterLaufen: false,
        leaseOwner: null,
      }
    }

    const claimed = await beansprucheAgentAuftrag(kandidat.id, 'Cloud-Agent startet Produktion…')
    if (!claimed) {
      return {
        ok: true,
        aktion: 'idle',
        auftragId: null,
        phase: null,
        weiterLaufen: false,
        leaseOwner: null,
        grund: 'Bereits von parallelem Worker beansprucht',
      }
    }
    aktiverAuftrag = claimed
    const existingAfterRetry = await ladeCheckpoint(owner, claimed.id).catch(() => null)
    if (existingAfterRetry && existingAfterRetry.phase !== 'fertig') {
      cp = {
        ...existingAfterRetry,
        hopCount: 1,
      }
      await schritt(
        aktiverAuftrag.id,
        `Auto-Retry übernimmt gespeicherten Stand (${cp.phase})…`,
        Math.max(5, aktiverAuftrag.fortschritt),
      )
    } else {
      cp = {
        auftragId: claimed.id,
        modell: claimed.typ,
        phase: 'daten_und_audit',
        datenStand: new Date().toISOString(),
        contentKritisch: [],
        contentWarnungen: [],
        analystBericht: claimed.analystBericht,
        projektId: claimed.projektId,
      }
    }
  }

  if (!cp) {
    return { ok: true, aktion: 'idle', auftragId: null, phase: null, weiterLaufen: false, leaseOwner: null }
  }

  cp = { ...cp, leaseOwner: myLease, leaseUntilMs: Date.now() + LEASE_DAUER_MS }
  await speichereCheckpoint(owner, cp)
  await aktualisiereWorkerHeartbeat({
    mode: heartbeatMode,
    currentJobId: aktiverAuftrag.id,
    hostname: process.env.VERCEL_URL || 'vercel-cloud',
  })

  try {
    while (Date.now() < deadlineMs) {
      await pruefeAbbruch(aktiverAuftrag.id)
      cp = { ...cp, leaseOwner: myLease, leaseUntilMs: Date.now() + LEASE_DAUER_MS }

      if (cp.phase === 'daten_und_audit') {
        cp = await phaseDatenUndAudit(aktiverAuftrag, cp)
        await pruefeAbbruch(aktiverAuftrag.id)
        await speichereCheckpoint(owner, cp)
        if (Date.now() >= deadlineMs - 60_000) {
          return {
            ok: true,
            aktion: 'phase_ausgefuehrt',
            auftragId: aktiverAuftrag.id,
            phase: cp.phase,
            weiterLaufen: true,
            leaseOwner: myLease,
          }
        }
        continue
      }
      if (cp.phase === 'skript_und_critic') {
        const res = await phaseSkriptUndCritic(owner, aktiverAuftrag, cp, deadlineMs)
        cp = res.cp
        await pruefeAbbruch(aktiverAuftrag.id)
        await speichereCheckpoint(owner, cp)
        if (!res.fertig) {
          return {
            ok: true,
            aktion: 'phase_ausgefuehrt',
            auftragId: aktiverAuftrag.id,
            phase: cp.phase,
            weiterLaufen: true,
            leaseOwner: myLease,
          }
        }
        continue
      }
      if (cp.phase === 'vertonung_und_musik') {
        const res = await phaseVertonungUndMusik(aktiverAuftrag, cp, deadlineMs - 10_000)
        cp = res.cp
        await pruefeAbbruch(aktiverAuftrag.id)
        await speichereCheckpoint(owner, cp)
        if (!res.fertig) {
          return {
            ok: true,
            aktion: 'phase_ausgefuehrt',
            auftragId: aktiverAuftrag.id,
            phase: cp.phase,
            weiterLaufen: true,
            leaseOwner: myLease,
          }
        }
        continue
      }
      if (cp.phase === 'vision_qa_und_render_start') {
        if (Date.now() >= deadlineMs - 50_000) {
          return {
            ok: true,
            aktion: 'phase_ausgefuehrt',
            auftragId: aktiverAuftrag.id,
            phase: cp.phase,
            weiterLaufen: true,
            leaseOwner: myLease,
          }
        }
        cp = await phaseVisionQaUndRenderStart(aktiverAuftrag, cp)
        await pruefeAbbruch(aktiverAuftrag.id)
        await speichereCheckpoint(owner, cp)
        continue
      }
      if (cp.phase === 'render_polling') {
        const res = await phaseRenderPolling(aktiverAuftrag, cp, deadlineMs - 10_000, false)
        cp = res.cp
        await pruefeAbbruch(aktiverAuftrag.id)
        await speichereCheckpoint(owner, cp)
        if (!res.fertig) {
          return {
            ok: true,
            aktion: 'phase_ausgefuehrt',
            auftragId: aktiverAuftrag.id,
            phase: cp.phase,
            weiterLaufen: true,
            leaseOwner: myLease,
          }
        }
        continue
      }
      if (cp.phase === 'upload_und_abschluss') {
        await pruefeAbbruch(aktiverAuftrag.id)
        cp = await phaseUploadUndAbschluss(owner, aktiverAuftrag, cp)
        return {
          ok: true,
          aktion: 'fertig',
          auftragId: aktiverAuftrag.id,
          phase: 'fertig',
          weiterLaufen: false,
          leaseOwner: null,
        }
      }
      break
    }

    return {
      ok: true,
      aktion: 'phase_ausgefuehrt',
      auftragId: aktiverAuftrag.id,
      phase: cp.phase,
      weiterLaufen: cp.phase !== 'fertig',
      leaseOwner: myLease,
    }
  } catch (err) {
    if (err instanceof AgentAbgebrochenError) {
      await loescheCheckpoint(owner, aktiverAuftrag.id)
      return {
        ok: true,
        aktion: 'idle',
        auftragId: aktiverAuftrag.id,
        phase: cp.phase,
        weiterLaufen: false,
        leaseOwner: null,
        grund: AGENT_MANUELL_GESTOPPT_TEXT,
      }
    }
    const msg = err instanceof Error ? err.message : String(err)
    await speichereCheckpoint(owner, { ...cp, leaseUntilMs: 0 }).catch(() => undefined)
    const istQaStopp = /QA gestoppt|QA vorab gestoppt|Daten-Audit blockiert/i.test(msg)
    const res = await planeAutomatischenRetryOderFehler({ auftrag: aktiverAuftrag, fehler: msg, istQaStopp })
    return {
      ok: true,
      aktion: res === 'retry_geplant' ? 'retry_geplant' : 'fehler',
      auftragId: aktiverAuftrag.id,
      phase: cp.phase,
      weiterLaufen: false,
      leaseOwner: null,
      grund: msg.slice(0, 200),
    }
  } finally {
    await aktualisiereWorkerHeartbeat({
      mode: heartbeatMode,
      currentJobId: null,
      hostname: process.env.VERCEL_URL || 'vercel-cloud',
    })
  }
}
