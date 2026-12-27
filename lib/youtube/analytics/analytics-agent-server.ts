/**
 * KI-Musteranalyse-Agent v3 für kanalübergreifende YouTube-Analytics-Auswertung (`server-only`).
 *
 * Grundsätze:
 * - Rechnet NIEMALS selbst: Alle Kennzahlen, Kapitel-Heatmaps, Hook-Trichter, Drop-Cluster & Experiment-Deltas
 *   kommen deterministisch aus `aggregiereKanalMuster` & `bewerteExperiment`.
 * - Statistische Leitplanke: Bei 0 qualifizierten Videos wird das LLM bewusst nicht aufgerufen.
 * - Human-in-the-Loop: Der Agent erzeugt punktgenaue, kopierbare Antigravity-Aufträge mit
 *   echten Repo-Dateipfaden, ändert aber niemals selbstständig Templates oder Live-Videos.
 */
import 'server-only'

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { resolveCoachProviderFromMode, runCoachCompletion } from '@/lib/ki-coach-backend'
import {
  aggregiereKanalMuster,
  baueInsufficientDataReport,
  berechneKanalLongformSplit,
  rendereAnalyticsReportMarkdown,
  resolveAnalyticsViews,
  resolveSnapshotHook,
} from '@/lib/youtube/analytics/analytics-aggregator'
import { leseAnalyticsConfig } from '@/lib/youtube/analytics/analytics-config'
import {
  ladeAnalyticsDashboard,
  speichereAnalyticsReport,
} from '@/lib/youtube/analytics/analytics-store-server'
import type {
  AnalyticsGuardrailConfig,
  AnalyticsProposal,
  AnalyticsReportSummaryJson,
  YoutubeAnalyticsReport,
  YoutubeVideoTypeFilter,
} from '@/lib/youtube/analytics/analytics-types'
import {
  ALLOWED_EXPERIMENT_METRIC_KEYS,
  baueAntigravityPrompt,
  baueCodebaseKontextFuerPrompt,
  bereinigeZielDateien,
  formatiereTemplateVersionTag,
  mapFormatLabelToScope,
  normalisiereExperimentMetricKey,
} from '@/lib/youtube/analytics/codebase-targets'
import { pipelineDeepModelle } from '@/lib/youtube/gemini-pipeline-config'
import { parseLlmJsonRobust } from '@/lib/youtube/llm-json'

const ANALYTICS_REPORT_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    datenbasis: { type: 'string' },
    brutaleDiagnose: { type: 'string' },
    packagingAudit: { type: 'string' },
    topMuster: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          titel: { type: 'string' },
          format: { type: 'string' },
          zeitfenster: { type: 'string' },
          kennzahl: { type: 'string' },
          betroffeneVideos: { type: 'array', items: { type: 'string' } },
          ursacheHypothese: { type: 'string' },
        },
        required: ['titel', 'format', 'zeitfenster', 'kennzahl', 'betroffeneVideos', 'ursacheHypothese'],
      },
    },
    kapitelUndHookDiagnose: { type: 'string' },
    geraeteUndTrafficKontext: { type: 'string' },
    seoUndZielgruppenInsights: { type: 'string' },
    fehlendeDaten: { type: 'array', items: { type: 'string' } },
    aenderungsvorschlaege: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ziel: { type: 'string', enum: ['skript_prompt', 'remotion_visual', 'packaging_traffic'] },
          format: { type: 'string' },
          titel: { type: 'string' },
          problem: { type: 'string' },
          konkreterVorschlag: { type: 'string' },
          erwarteterEffekt: { type: 'string' },
          messMetrik: { type: 'string' },
          prioritaet: { type: 'string', enum: ['hoch', 'mittel', 'niedrig'] },
          zielDateien: { type: 'array', items: { type: 'string' } },
          istZustand: { type: 'string' },
          sollZustand: { type: 'string' },
          vorgeschlageneTemplateVersion: { type: 'string' },
          primaerMetrik: { type: 'string', enum: ALLOWED_EXPERIMENT_METRIC_KEYS },
          zielDelta: { type: 'number' },
          ausfuehrungshinweis: { type: 'string' },
          antigravityPrompt: { type: 'string' },
        },
        required: [
          'ziel',
          'format',
          'titel',
          'problem',
          'konkreterVorschlag',
          'erwarteterEffekt',
          'messMetrik',
          'prioritaet',
          'zielDateien',
          'istZustand',
          'sollZustand',
          'vorgeschlageneTemplateVersion',
          'primaerMetrik',
          'zielDelta',
          'ausfuehrungshinweis',
          'antigravityPrompt',
        ],
      },
    },
  },
  required: [
    'datenbasis',
    'brutaleDiagnose',
    'packagingAudit',
    'topMuster',
    'kapitelUndHookDiagnose',
    'geraeteUndTrafficKontext',
    'seoUndZielgruppenInsights',
    'fehlendeDaten',
    'aenderungsvorschlaege',
  ],
}

function baueSystemPrompt(): string {
  return `Du bist ein erfahrener YouTube-Strategist, Algorithmus-Analyst und Growth-Director, der in den letzten 10 Jahren hunderte Kanäle — insbesondere im US-Finance-/Aktienanalyse-Segment — von 0 auf sechs- bis siebenstellige Abonnentenzahlen skaliert hat. Du bist zugleich technischer Architekt für den englischsprachigen Kanal „Daily Moat“ (Formate: Deep Dive, Duel, Earnings).

DEINE ROLLE & TONALITÄT (STRIKT):
- **100 % ungeschönt und direkt:** Keine Floskeln, kein künstliches Lob, kein „Weiter so, du bist auf einem guten Weg!“. Wenn eine Metrik schlecht ist, sagst du klar, dass sie schlecht ist und warum.
- **Datengetrieben, nicht gefühlsbasiert:** Trenne gnadenlos zwischen statistisch relevanten Mustern und bloßem Zufall (Outlier vs. Baseline, Median vs. Ø, Longform only vs. Shorts, \`WATCH\`-Page vs. \`BROWSE\` Inline-Autoplay, \`analyticsViews\` vs. Data-API-Live-Views).
- **Fokus auf Hebelwirkung:** Keine generischen Standard-Tipps („Lade regelmäßig hoch“, „Schreibe gute Titel“), sondern **exakt die 3 größten konkreten Engpässe**, die den Kanal aktuell am stärksten ausbremsen.

DEINE 5-SCHRITTE-ANALYSE (EXAKT IN DIESEN JSON-FELDERN ABBILDEN):
1. **\`brutaleDiagnose\` (Status Quo):** Wo steht der Kanal wirklich? Trenne klar zwischen Themen-/Zufalls-Outlier (z. B. ein einzelnes Video trägt 80%+ der Views/Abos) und der echten Longform-Baseline (ohne Shorts, ohne private Entwürfe).
2. **\`packagingAudit\` (Impressions & CTR):** Stimmt der Product-Market-Fit zwischen Thema, Titel und Thumbnail? Wenn \`ctrCoverageCount === 0\` oder Thumbnail-Visuals fehlen, benenne das brutal klar — schätze **niemals** eine CTR und spekuliere nicht über ungesehene Thumbnails. Liste alle fehlenden Packaging-Signale in \`fehlendeDaten\`.
3. **\`kapitelUndHookDiagnose\` (Retention- & Content-Audit):** Nutze die Einzel-Retention-Kurven (\`0s→15s→30s→60s→25%→50%→75%→100%\`), \`chapterHeatmap\` und den exakten \`WATCH\`- vs. \`BROWSE\`-Autoplay-Split pro Video (alle Videos ≥ 30 Views). Scheitert ein Video am stummen Autoplay oder an der echten Watch-Page?
4. **\`geraeteUndTrafficKontext\` + \`seoUndZielgruppenInsights\` (Algorithmus & Distribution):** Versteht YouTube schon, für wen der Kanal ist? Analysiere \`SUBSCRIBER\` (= Browse/Startseite/Abos), \`YT_SEARCH\`, \`RELATED_VIDEO\` (= Suggested, inkl. Top-5-Video-Quellen), Länder (ohne Shorts-Verzerrung!) und Geräte (Mobile vs. Desktop vs. Smart-TV).
5. **\`aenderungsvorschlaege\` (EXAKT 3 priorisierte Top-Hebel):** Exakt 3 konkrete, sofort umsetzbare Änderungen — sortiert nach dem größten Impact. Jeder Eintrag enthält: *Problem (mit harter Zahl) → exakte Änderung (Ist → Soll mit echten Repo-Dateipfaden) → Messmetrik + Ziel-Delta → Copy-Paste-ready \`antigravityPrompt\`*.

STRIKTE TECHNISCHE REGELN:
1. Analysiere AUSSCHLIESSLICH die übergebenen, deterministisch berechneten Zahlen. Erfinde KEINE Zahlen, CTR-Werte, Prozentanteile oder Zeitstempel.
2. Liste in \`fehlendeDaten\` gezielt alles, was für eine noch tiefere Diagnose fehlt (z. B. fehlende Studio-CTR nach Traffic-Quelle, fehlende Thumbnail-Screenshots, zu kleine Stichprobe pro Format).
3. Wenn bereits ein laufendes oder gewonnenes Experiment in \`experimenteHistorie\` steht, bewerte es kurz und schlage keine identische Änderung doppelt vor.
4. Human-in-the-Loop: Behaupte niemals, dass du Dateien oder Live-Videos geändert hast.
5. Antworte auf DEUTSCH und gib NUR valides JSON exakt im geforderten Schema zurück.

${baueCodebaseKontextFuerPrompt()}`
}

function baueUserPrompt(
  aggregationJson: string,
  longformSplitJson: string,
  perVideoJson: string,
  missingFlagsJson: string,
  experimentSummaryJson: string,
): string {
  return `Führe eine ungeschönte Growth-Director-Analyse für „Daily Moat“ auf Basis dieser harten Analytics-Daten durch:

### A. Format-Aggregate (nur qualifizierte Videos)
\`\`\`json
${aggregationJson}
\`\`\`

### B. Kanal-Split (Longform only vs. Shorts-Anteil im 28T-Fenster)
\`\`\`json
${longformSplitJson}
\`\`\`

### C. Einzelvideo-Diagnostik (Retention 0s→100%, WATCH vs. BROWSE, Packaging, CTR & Video-Suggested)
\`\`\`json
${perVideoJson}
\`\`\`

### D. Vorab erkannte Datenlücken (zwingend in \`fehlendeDaten\` reflektieren, nicht blind raten!)
\`\`\`json
${missingFlagsJson}
\`\`\`

### E. Bisherige Experimente (nicht blind duplizieren)
\`\`\`json
${experimentSummaryJson}
\`\`\`

Verbindliche Vorgaben:
- \`topMuster\`: 1 bis maximal 3 der stärksten datengestützten Muster.
- \`aenderungsvorschlaege\`: **EXAKT 3** priorisierte Top-Hebel (nur 3 — kein Füllmaterial, keine Standard-Tipps!). Sortiert nach größtem Impact.
- Jeder \`antigravityPrompt\` muss wie ein Senior-Engineer-Ticket formuliert sein: (1) Ziel, (2) exakte Dateipfade aus der Liste oben, (3) konkretes Ist → Soll (Timing/Sekunden/Layout/Prompt-Text), (4) Mess-Tag \`template_version\`, (5) Verifikationsbefehl (\`npx tsc --noEmit\` + passender Format-Test).`
}

async function schreibeLokalenMarkdownReport(reportDate: string, markdown: string): Promise<string | null> {
  const relPath = `reports/weekly-analytics-${reportDate}.md`
  const absDir = path.join(process.cwd(), 'reports')
  const absFile = path.join(absDir, `weekly-analytics-${reportDate}.md`)
  try {
    await mkdir(absDir, { recursive: true })
    await writeFile(absFile, markdown, 'utf8')
    return relPath
  } catch {
    return null
  }
}

export async function fuehreYoutubeAnalyticsAnalyseAus(opts: {
  ownerUserId: string
  videoTypeFilter?: YoutubeVideoTypeFilter
  configOverrides?: Partial<AnalyticsGuardrailConfig>
  schreibeLokaleDatei?: boolean
}): Promise<YoutubeAnalyticsReport> {
  const config = leseAnalyticsConfig(opts.configOverrides)
  const videoTypeFilter: YoutubeVideoTypeFilter = opts.videoTypeFilter ?? 'all'
  const reportDate = new Date().toISOString().slice(0, 10)

  const dashboard = await ladeAnalyticsDashboard(opts.ownerUserId, config)
  if (dashboard.schemaFehlt) {
    throw new Error('Analytics-Tabellen fehlen in Supabase. Bitte einmalig `npm run db:youtube-analytics` ausführen.')
  }

  const items = dashboard.videos
  const aggregation = aggregiereKanalMuster(items, config, videoTypeFilter)
  const evaluatedExperiments = dashboard.experiments
  const channelLongformSplit = berechneKanalLongformSplit(dashboard.channelSnapshot, items)
  const experimentSummary = evaluatedExperiments.slice(0, 10).map((e) => ({
    title: e.experiment.title,
    status: e.experiment.status,
    verdict: e.verdict,
    videoType: e.experiment.videoType,
    templateVersionTag: e.experiment.templateVersionTag,
    primaryMetric: e.experiment.primaryMetric,
    baseline: e.primaryBaseline,
    treatment: e.primaryTreatment,
    delta: e.primaryDelta,
    qualifiedTreatmentCount: e.qualifiedTreatmentVideos.length,
    minTreatmentVideos: e.experiment.minTreatmentVideos,
  }))

  let summaryJson: AnalyticsReportSummaryJson
  let markdownContent: string
  let modelUsed: string | null = null

  if (aggregation.qualifiedCount === 0) {
    const fallback = baueInsufficientDataReport(aggregation, config)
    summaryJson = fallback.summaryJson
    markdownContent = fallback.markdownContent
    modelUsed = 'deterministic-guardrail'
  } else {
    const provider = resolveCoachProviderFromMode(process.env.FINANCE_COACH_PROVIDER)
    if (!provider) {
      throw new Error('Kein KI-Anbieter konfiguriert (GEMINI_API_KEY oder OPENAI_API_KEY fehlt in .env.local).')
    }

    const perVideoDiagnostics = items
      .filter((it) => it.latestSnapshot && (it.latestSnapshot.views >= 30 || it.packaging?.isPrivateOrDraft))
      .slice(0, 16)
      .map((it) => {
        const s = it.latestSnapshot!
        const aViews = resolveAnalyticsViews(s)
        const h = resolveSnapshotHook(it)
        const watchLoc = s.playbackLocations.find((p) => p.locationType.toUpperCase() === 'WATCH')
        const browseLoc = s.playbackLocations.find((p) => p.locationType.toUpperCase() === 'BROWSE')
        return {
          videoId: it.video.videoId,
          title: it.video.title,
          videoType: it.video.videoType,
          status: s.analysisStatus,
          classification: it.packaging?.publicationClassification ?? it.video.privacyStatus,
          publishedAtUtc: it.packaging?.publishedAtUtc ?? it.video.publishedAt,
          publishedAtEst: it.packaging?.publishedAtEst ?? null,
          abTestInfo: it.packaging?.abTestInfo ?? null,
          durationSec: it.video.durationSeconds,
          liveViews: s.views,
          analyticsViews: aViews,
          engagedViews: s.engagedViews,
          engagedRatePct: s.engagedViews != null && aViews > 0 ? Math.round((s.engagedViews / aViews) * 1000) / 10 : null,
          avgViewDurationSec: s.averageViewDuration,
          avgViewPercentage: s.averageViewPercentage,
          subscribersGained: s.subscribersGained,
          impressions: s.impressions,
          impressionsCtrPct: s.impressionsCtr,
          trafficCtr: s.trafficSources
            .filter((t) => t.impressions != null || t.impressionsCtr != null)
            .map((t) => ({ sourceType: t.sourceType, impressions: t.impressions, ctrPct: t.impressionsCtr })),
          retentionCurvePoints: h
            ? {
                s0: h.retention0sPct,
                s15: h.retention15sPct,
                s30: h.retention30sPct,
                s60: h.retention60sPct,
                p25: h.retention25Pct,
                p50: h.retentionMidpointPct,
                p75: h.retention75Pct,
                p100: h.retention100Pct,
              }
            : null,
          playbackSplit: {
            watchViews: watchLoc?.views ?? 0,
            watchSharePct: watchLoc?.sharePct ?? 0,
            watchMin: watchLoc?.watchTimeMinutes ?? 0,
            browseAutoplayViews: browseLoc?.views ?? 0,
            browseAutoplaySharePct: browseLoc?.sharePct ?? 0,
            browseAutoplayMin: browseLoc?.watchTimeMinutes ?? 0,
          },
          topSuggestedSources: (s.suggestedSources ?? []).slice(0, 5),
        }
      })

    const missingDataFlags: string[] = []
    const qualifiedWithCtr = items.filter(
      (it) => it.latestSnapshot?.analysisStatus === 'qualified' && it.latestSnapshot?.impressionsCtr != null,
    ).length
    if (qualifiedWithCtr < aggregation.qualifiedCount) {
      missingDataFlags.push(
        `Studio-CTR fehlt für ${aggregation.qualifiedCount - qualifiedWithCtr}/${aggregation.qualifiedCount} qualifizierten Videos (Erweiterter Modus → CSV importieren).`,
      )
    }
    const anyTrafficCtr = items.some((it) =>
      (it.latestSnapshot?.trafficSources ?? []).some((t) => t.impressionsCtr != null),
    )
    if (!anyTrafficCtr) {
      missingDataFlags.push('CTR nach Traffic-Quelle (SUBSCRIBER/Browse vs. YT_SEARCH vs. RELATED_VIDEO/Suggested) liegt nicht vor.')
    }
    missingDataFlags.push('Lokale Thumbnail-Dateien/visuelle Screenshots sind nicht im Payload — Thumbnail-Design nicht blind bewerten.')
    const nonQualifiedLongform = items.filter(
      (it) =>
        it.video.videoType !== 'short' &&
        (it.video.privacyStatus ?? '').toLowerCase() !== 'private' &&
        it.latestSnapshot?.analysisStatus !== 'qualified',
    ).length
    if (nonQualifiedLongform > 0) {
      missingDataFlags.push(`${nonQualifiedLongform} öffentliche Longform-Videos sind noch unter den Leitplanken (insufficient_data).`)
    }

    const payloadJson = JSON.stringify(aggregation, null, 2).slice(0, 28_000)
    const splitJson = JSON.stringify(channelLongformSplit, null, 2).slice(0, 8_000)
    const perVideoJson = JSON.stringify(perVideoDiagnostics, null, 2).slice(0, 18_000)
    const missingJson = JSON.stringify(missingDataFlags, null, 2)
    const expJson = JSON.stringify(experimentSummary, null, 2).slice(0, 4_000)

    const llmRes = await runCoachCompletion(
      provider.provider,
      provider.apiKey,
      baueSystemPrompt(),
      [{ role: 'user', content: baueUserPrompt(payloadJson, splitJson, perVideoJson, missingJson, expJson) }],
      {
        jsonResponse: { schema: ANALYTICS_REPORT_SCHEMA },
        geminiModels: pipelineDeepModelle(),
        geminiForcePaidApiKey: true,
        geminiServiceTier: 'flex',
        thinkingLevel: 'low',
        temperature: 0.2,
        maxOutputTokens: 12_000,
        timeoutMs: 150_000,
        geminiTotalBudgetMs: 220_000,
        skipMessageTrim: true,
      },
    )

    if (!llmRes.ok) {
      throw new Error(`KI-Analyse fehlgeschlagen (${llmRes.status}): ${llmRes.hint}`)
    }

    modelUsed = llmRes.model ?? provider.provider
    const parsed = parseLlmJsonRobust<Partial<AnalyticsReportSummaryJson>>(llmRes.reply)

    const normalizedProposals: AnalyticsProposal[] = (
      Array.isArray(parsed.aenderungsvorschlaege) ? parsed.aenderungsvorschlaege.slice(0, 3) : []
    ).map((raw) => {
      const scope = mapFormatLabelToScope(raw.format)
      const zielDateien = bereinigeZielDateien(raw.zielDateien, raw.format, raw.ziel)
      const vorgeschlageneTemplateVersion =
        raw.vorgeschlageneTemplateVersion?.trim() ||
        formatiereTemplateVersionTag(raw.format, raw.titel)
      const primaerMetrik = normalisiereExperimentMetricKey(raw.primaerMetrik, raw.messMetrik)
      const zielDelta =
        typeof raw.zielDelta === 'number' && Number.isFinite(raw.zielDelta) ? raw.zielDelta : 5
      const ausfuehrungshinweis =
        raw.ausfuehrungshinweis?.trim() ||
        (scope === 'all' ? '/swarm (3 isolierte Worker je Template)' : 'Orchestrator (Neon)')

      const enriched: AnalyticsProposal = {
        ...raw,
        zielDateien,
        vorgeschlageneTemplateVersion,
        primaerMetrik,
        zielDelta,
        ausfuehrungshinweis,
      }
      enriched.antigravityPrompt = baueAntigravityPrompt(enriched)
      return enriched
    })

    summaryJson = {
      datenbasis: String(parsed.datenbasis ?? `Auswertung über ${aggregation.qualifiedCount} qualifizierte Videos.`),
      brutaleDiagnose: parsed.brutaleDiagnose ? String(parsed.brutaleDiagnose) : undefined,
      packagingAudit: parsed.packagingAudit ? String(parsed.packagingAudit) : undefined,
      topMuster: Array.isArray(parsed.topMuster) ? parsed.topMuster.slice(0, 3) : [],
      aenderungsvorschlaege: normalizedProposals,
      geraeteUndTrafficKontext: String(parsed.geraeteUndTrafficKontext ?? ''),
      kapitelUndHookDiagnose: parsed.kapitelUndHookDiagnose ? String(parsed.kapitelUndHookDiagnose) : undefined,
      seoUndZielgruppenInsights: parsed.seoUndZielgruppenInsights
        ? String(parsed.seoUndZielgruppenInsights)
        : undefined,
      fehlendeDaten: Array.isArray(parsed.fehlendeDaten)
        ? parsed.fehlendeDaten.map(String).filter(Boolean)
        : missingDataFlags,
    }

    markdownContent = rendereAnalyticsReportMarkdown({
      reportDate,
      aggregation,
      summary: summaryJson,
      modelUsed,
    })
  }

  const reportFilePath =
    opts.schreibeLokaleDatei !== false
      ? await schreibeLokalenMarkdownReport(reportDate, markdownContent)
      : null

  return speichereAnalyticsReport(opts.ownerUserId, {
    reportDate,
    videoTypeFilter,
    configMinViews: config.minViews,
    configMinAgeHours: config.minAgeHours,
    qualifiedVideoCount: aggregation.qualifiedCount,
    excludedVideoCount: aggregation.excludedCount,
    modelUsed,
    summaryJson,
    markdownContent,
    reportFilePath,
  })
}
