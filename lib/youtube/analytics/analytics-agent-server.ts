/**
 * KI-Musteranalyse-Agent v2 für kanalübergreifende YouTube-Analytics-Auswertung (`server-only`).
 *
 * Grundsätze:
 * - Rechnet NIEMALS selbst: Alle Kennzahlen, Kapitel-Heatmaps, Hook-Trichter, Drop-Cluster & Splits
 *   kommen deterministisch aus `aggregiereKanalMuster`.
 * - Statistische Leitplanke: Bei 0 qualifizierten Videos wird das LLM bewusst nicht aufgerufen.
 * - Human-in-the-Loop: Der Agent ändert niemals Templates oder Live-Videos.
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
import {
  ladeVideosMitLetztemSnapshot,
  speichereAnalyticsReport,
} from '@/lib/youtube/analytics/analytics-store-server'
import type {
  AnalyticsGuardrailConfig,
  AnalyticsReportSummaryJson,
  YoutubeAnalyticsReport,
  YoutubeVideoTypeFilter,
} from '@/lib/youtube/analytics/analytics-types'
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

const SYSTEM_PROMPT = `Du bist ein institutionaler YouTube-Analytics-Analyst für einen englischsprachigen Aktienanalyse-Kanal (Formate: Deep Dive, Duel, Earnings).

STRIKTE REGELN:
1. Analysiere AUSSCHLIESSLICH die im JSON übergebenen, hart berechneten Aggregate. Erfinde KEINE Zahlen, CTR-Werte oder Zeitstempel.
2. Wenn für ein Format \`ctrCoverageCount === 0\` ist, sage ausdrücklich, dass noch keine Studio-CTR-Daten vorliegen — schätze niemals eine CTR.
3. Korrektes YouTube-API-v2-Traffic-Mapping beachten: \`SUBSCRIBER\` enthält Startseite/Browse-Features & Abo-Feed, \`RELATED_VIDEO\` entspricht „Vorgeschlagen (Suggested)“. Interpretiere eine niedrigere CTR bei steigendem Browse-Anteil NICHT vorschnell als „schlechtes Thumbnail“.
4. Nutze aktiv ALLE vorliegenden Daten:
   - \`chapterHeatmap\`: benenne konkrete Kapitel-Namen, Δ Prozentpunkte, Relative Performance (%) und Rewatch-Spikes.
   - Hook-Trichter (\`introRetention15sPct\`, \`introRetention30sPct\`, \`introRetention60sPct\`, \`avgEngagedRatePct\`) & Wiedergabeorte (\`BROWSE\` Inline-Autoplay vs. \`WATCH\`).
   - \`subscribedBreakdown\` (Abonnenten vs. Nicht-Abonnenten Retention-Unterschied).
   - \`deviceBreakdown\` (\`MOBILE\` vs. \`TV\` vs. \`DESKTOP\` Watchtime & Retention %).
   - \`countryBreakdown\` & \`topSearchTerms\` (SEO- & Zielgruppen-Hebel).
   - \`templateVersionComparison\` (\`templateVersion\`, \`hasMidrollCta\`).
5. Human-in-the-Loop: Schlage konkrete, prüfbare Verbesserungen für Skript-Prompts und Remotion-Visuals vor — behaupte niemals, dass du Dateien oder Live-Videos geändert hast.
6. Antworte auf DEUTSCH und gib NUR valides JSON exakt im geforderten Schema zurück.`

function baueUserPrompt(aggregationJson: string): string {
  return `Analysiere die folgenden kanalübergreifenden, qualifizierten YouTube-Analytics-Aggregate (v2 Max-Data; alle Videos unterhalb der statistischen Leitplanken wurden bereits hart ausgeschlossen):

\`\`\`json
${aggregationJson}
\`\`\`

Liefere ein JSON-Objekt mit genau dieser Struktur:
{
  "datenbasis": "2-3 prägnante Sätze zur Datenbasis, Formatverteilung, Engaged-Rate und CTR-/Template-Abdeckung.",
  "topMuster": [
    {
      "titel": "Kurzer, klarer Titel des Musters",
      "format": "Deep Dive | Duel | Earnings | Kanalweit",
      "zeitfenster": "z. B. 00:08–01:12 (Kapitel 1) oder Kanalweit",
      "kennzahl": "Exakte Zahl aus dem JSON, z. B. -39,4 Pp. bzw. TV 43,6% vs. Mobile 29,6%",
      "betroffeneVideos": ["videoId1", "videoId2"],
      "ursacheHypothese": "Fundierte Hypothese ohne Spekulation außerhalb der Daten"
    }
  ],
  "kapitelUndHookDiagnose": "3-4 Sätze zum Hook-Trichter (15s -> 30s -> 60s -> 50% -> Ende) und den stärksten/schwächsten Kapiteln inkl. Rewatches und Rel. Performance %.",
  "geraeteUndTrafficKontext": "3-4 Sätze zu Mobile vs. TV vs. Desktop, Watch-Page vs. Inline-Autoplay, Abonnenten vs. Nicht-Abonnenten sowie Traffic-Quellen-Split (Browse/SUBSCRIBER vs. Suggested/RELATED_VIDEO vs. Search).",
  "seoUndZielgruppenInsights": "2-3 Sätze zu Top-Ländern, Top-Suchbegriffen, Likes/Shares-Rate und möglichen SEO-/Packaging-Chancen (ehrlich sagen, falls v2-Dimensionen noch leer sind).",
  "aenderungsvorschlaege": [
    {
      "ziel": "skript_prompt | remotion_visual | packaging_traffic",
      "format": "Deep Dive | Duel | Earnings | Kanalweit",
      "titel": "Konkreter Änderungstitel",
      "problem": "Beobachtetes Problem aus den Daten",
      "konkreterVorschlag": "Präzise, prüfbare Anpassung für Skript-Prompt oder Remotion-Komponente",
      "erwarteterEffekt": "Was sich dadurch verbessern soll",
      "messMetrik": "Woran wir den Erfolg im nächsten 7d/28d-Snapshot messen",
      "prioritaet": "hoch | mittel | niedrig"
    }
  ]
}

Vorgaben:
- \`topMuster\`: 1 bis maximal 3 der stärksten Muster.
- \`aenderungsvorschlaege\`: 3 bis maximal 5 konkrete, direkt umsetzbare Vorschläge.`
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

  const { items, schemaFehlt } = await ladeVideosMitLetztemSnapshot(opts.ownerUserId, config)
  if (schemaFehlt) {
    throw new Error('Analytics-Tabellen fehlen in Supabase. Bitte einmalig `npm run db:youtube-analytics` ausführen.')
  }

  const aggregation = aggregiereKanalMuster(items, config, videoTypeFilter)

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

    const payloadJson = JSON.stringify(aggregation, null, 2).slice(0, 56_000)
    const llmRes = await runCoachCompletion(
      provider.provider,
      provider.apiKey,
      SYSTEM_PROMPT,
      [{ role: 'user', content: baueUserPrompt(payloadJson) }],
      {
        jsonResponse: { schema: ANALYTICS_REPORT_SCHEMA },
        geminiModels: pipelineDeepModelle(),
        temperature: 0.25,
        maxOutputTokens: 5000,
        timeoutMs: 120_000,
        skipMessageTrim: true,
      },
    )

    if (!llmRes.ok) {
      throw new Error(`KI-Analyse fehlgeschlagen (${llmRes.status}): ${llmRes.hint}`)
    }

    modelUsed = llmRes.model ?? provider.provider
    const parsed = parseLlmJsonRobust<Partial<AnalyticsReportSummaryJson>>(llmRes.reply)
    summaryJson = {
      datenbasis: String(parsed.datenbasis ?? `Auswertung über ${aggregation.qualifiedCount} qualifizierte Videos.`),
      topMuster: Array.isArray(parsed.topMuster) ? parsed.topMuster.slice(0, 3) : [],
      aenderungsvorschlaege: Array.isArray(parsed.aenderungsvorschlaege)
        ? parsed.aenderungsvorschlaege.slice(0, 5)
        : [],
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
