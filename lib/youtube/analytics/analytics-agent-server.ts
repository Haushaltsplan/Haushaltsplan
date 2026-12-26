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
  rendereAnalyticsReportMarkdown,
} from '@/lib/youtube/analytics/analytics-aggregator'
import { leseAnalyticsConfig } from '@/lib/youtube/analytics/analytics-config'
import { bewerteExperiment } from '@/lib/youtube/analytics/analytics-experiments'
import {
  ladeExperimente,
  ladeVideosMitLetztemSnapshot,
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
    'topMuster',
    'kapitelUndHookDiagnose',
    'geraeteUndTrafficKontext',
    'seoUndZielgruppenInsights',
    'aenderungsvorschlaege',
  ],
}

function baueSystemPrompt(): string {
  return `Du bist ein institutionaler YouTube-Analytics-Analyst UND technischer Architekt für den englischsprachigen Aktienanalyse-Kanal „Daily Moat“ (Formate: Deep Dive, Duel, Earnings).

STRIKTE REGELN:
1. Analysiere AUSSCHLIESSLICH die im JSON übergebenen, hart berechneten Aggregate. Erfinde KEINE Zahlen, CTR-Werte oder Zeitstempel.
2. Wenn für ein Format \`ctrCoverageCount === 0\` ist, sage ausdrücklich, dass noch keine Studio-CTR-Daten vorliegen — schätze niemals eine CTR.
3. Korrektes YouTube-API-v2-Traffic-Mapping beachten: \`SUBSCRIBER\` enthält Startseite/Browse-Features & Abo-Feed, \`RELATED_VIDEO\` entspricht „Vorgeschlagen (Suggested)“.
4. Nutze aktiv ALLE vorliegenden Daten: \`chapterHeatmap\`, Hook-Trichter (\`15s/30s/60s/50%/Ende\`), \`avgEngagedRatePct\`, \`playbackLocationBreakdown\` (\`BROWSE\` Inline-Autoplay vs. \`WATCH\`), \`subscribedBreakdown\`, \`deviceBreakdown\`, \`countryBreakdown\`, \`topSearchTerms\` und \`experimenteHistorie\`.
5. Wenn bereits ein laufendes oder gewonnenes Experiment in \`experimenteHistorie\` steht, bewerte es kurz und schlage keine identische Änderung doppelt vor.
6. Jeder Eintrag in \`aenderungsvorschlaege\` muss ein **punktgenauer, direkt in Antigravity ausführbarer Auftrag** sein (mit echten Dateipfaden, konkretem Ist → Soll, kurzem \`vorgeschlageneTemplateVersion\`-Slug, exakter \`primaerMetrik\` + realistischem \`zielDelta\`, sowie einem Copy-Paste-ready \`antigravityPrompt\`).
7. Human-in-the-Loop: Behaupte niemals, dass du Dateien oder Live-Videos geändert hast.
8. Antworte auf DEUTSCH und gib NUR valides JSON exakt im geforderten Schema zurück.

${baueCodebaseKontextFuerPrompt()}`
}

function baueUserPrompt(aggregationJson: string, experimentSummaryJson: string): string {
  return `Analysiere die folgenden qualifizierten YouTube-Analytics-Aggregate (v3):

\`\`\`json
${aggregationJson}
\`\`\`

Bisherige Experimente (Vorher/Nachher-Scorecards — bitte nicht blind duplizieren):
\`\`\`json
${experimentSummaryJson}
\`\`\`

Vorgaben:
- \`topMuster\`: 1 bis maximal 3 der stärksten Muster.
- \`aenderungsvorschlaege\`: 3 bis maximal 5 punktgenaue Vorschläge, priorisiert nach Hebelwirkung.
- Jeder \`antigravityPrompt\` soll präzise wie ein Senior-Engineer-Ticket formuliert sein: (1) Ziel, (2) exakte Dateipfade aus der Liste oben, (3) konkretes Ist → Soll (inkl. Timing/Sekunden/Layout/Prompt-Text-Anpassung), (4) Verweis auf \`template_version\`, (5) Verifikationsbefehl (\`npx tsc --noEmit\` + passender Format-Test).`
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

  const [{ items, schemaFehlt }, expRes] = await Promise.all([
    ladeVideosMitLetztemSnapshot(opts.ownerUserId, config),
    ladeExperimente(opts.ownerUserId).catch(() => ({ experiments: [], schemaFehlt: true })),
  ])
  if (schemaFehlt) {
    throw new Error('Analytics-Tabellen fehlen in Supabase. Bitte einmalig `npm run db:youtube-analytics` ausführen.')
  }

  const aggregation = aggregiereKanalMuster(items, config, videoTypeFilter)
  const evaluatedExperiments = expRes.experiments.map((exp) => bewerteExperiment(exp, items, config))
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

    const payloadJson = JSON.stringify(aggregation, null, 2).slice(0, 52_000)
    const expJson = JSON.stringify(experimentSummary, null, 2).slice(0, 6_000)

    const llmRes = await runCoachCompletion(
      provider.provider,
      provider.apiKey,
      baueSystemPrompt(),
      [{ role: 'user', content: baueUserPrompt(payloadJson, expJson) }],
      {
        jsonResponse: { schema: ANALYTICS_REPORT_SCHEMA },
        geminiModels: pipelineDeepModelle(),
        geminiForcePaidApiKey: true,
        geminiServiceTier: 'flex',
        thinkingLevel: 'low',
        temperature: 0.25,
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
      Array.isArray(parsed.aenderungsvorschlaege) ? parsed.aenderungsvorschlaege.slice(0, 5) : []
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
      topMuster: Array.isArray(parsed.topMuster) ? parsed.topMuster.slice(0, 3) : [],
      aenderungsvorschlaege: normalizedProposals,
      geraeteUndTrafficKontext: String(parsed.geraeteUndTrafficKontext ?? ''),
      kapitelUndHookDiagnose: parsed.kapitelUndHookDiagnose ? String(parsed.kapitelUndHookDiagnose) : undefined,
      seoUndZielgruppenInsights: parsed.seoUndZielgruppenInsights
        ? String(parsed.seoUndZielgruppenInsights)
        : undefined,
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
