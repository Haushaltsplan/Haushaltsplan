/**
 * KI-Musteranalyse-Agent für kanalübergreifende YouTube-Analytics-Auswertung (`server-only`).
 *
 * Grundsätze:
 * - Rechnet NIEMALS selbst: Alle Kennzahlen, Retention-Buckets, Drop-Cluster & Splits kommen
 *   deterministisch aus `aggregiereKanalMuster`.
 * - Statistische Leitplanke: Bei 0 qualifizierten Videos wird das LLM bewusst nicht aufgerufen.
 * - Human-in-the-Loop: Der Agent ändert niemals Templates oder Live-Videos, sondern liefert
 *   prüfbare Vorschläge als strukturiertes JSON + Markdown-Report (`/reports/weekly-analytics-YYYY-MM-DD.md`).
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
    geraeteUndTrafficKontext: { type: 'string' },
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
  required: ['datenbasis', 'topMuster', 'geraeteUndTrafficKontext', 'aenderungsvorschlaege'],
}

const SYSTEM_PROMPT = `Du bist ein institutionaler YouTube-Analytics-Analyst für einen englischsprachigen Aktienanalyse-Kanal (Formate: Deep Dive, Duel, Earnings).

STRIKTE REGELN:
1. Analysiere AUSSCHLIESSLICH die im JSON übergebenen, hart berechneten Aggregate. Erfinde KEINE Zahlen, CTR-Werte oder Zeitstempel.
2. Wenn für ein Format \`ctrCoverageCount === 0\` ist, sage ausdrücklich, dass noch keine Studio-CTR-Daten vorliegen — schätze niemals eine CTR.
3. Interpretiere Traffic-Quellen korrekt: Ein hoher \`BROWSE\`-Anteil (Startseite) senkt typischerweise die CTR gegenüber \`YT_SEARCH\` oder \`SUBSCRIBER\`. Interpretiere eine niedrigere CTR bei steigendem Browse-Anteil NICHT vorschnell als „schlechtes Thumbnail“.
4. Vergleiche Formate sauber getrennt (\`deep_dive\`, \`duel\`, \`earnings\`), nenne bei Drop-Mustern konkrete Zeitfenster (z. B. \`00:45–01:20\` bzw. \`6%–10%\`) und Prozentpunkt-Verluste.
5. Prüfe Unterschiede zwischen \`MOBILE\`, \`TV\` und \`DESKTOP\` (Watchtime-Anteil & Ø Retention %) sowie zwischen \`templateVersion\` / \`hasMidrollCta\`, sofern mehrere Varianten vorhanden sind.
6. Human-in-the-Loop: Schlage konkrete, prüfbare Verbesserungen für Skript-Prompts und Remotion-Visuals vor — behaupte niemals, dass du Dateien oder Live-Videos geändert hast.
7. Antworte auf DEUTSCH und gib NUR valides JSON exakt im geforderten Schema zurück.`

function baueUserPrompt(aggregationJson: string): string {
  return `Analysiere die folgenden kanalübergreifenden, qualifizierten YouTube-Analytics-Aggregate (alle Videos unterhalb der statistischen Leitplanken wurden bereits hart ausgeschlossen):

\`\`\`json
${aggregationJson}
\`\`\`

Liefere ein JSON-Objekt mit genau dieser Struktur:
{
  "datenbasis": "2-3 prägnante Sätze zur Datenbasis, Formatverteilung und ob CTR-/Template-Daten ausreichend abgedeckt sind.",
  "topMuster": [
    {
      "titel": "Kurzer, klarer Titel des Musters",
      "format": "Deep Dive | Duel | Earnings | Kanalweit",
      "zeitfenster": "z. B. 00:35–01:15 (5–10 %) oder Kanalweit",
      "kennzahl": "Exakte Zahl aus dem JSON, z. B. -8,4 Prozentpunkte in 3/4 Videos",
      "betroffeneVideos": ["videoId1", "videoId2"],
      "ursacheHypothese": "Fundierte Hypothese ohne Spekulation außerhalb der Daten"
    }
  ],
  "geraeteUndTrafficKontext": "2-4 Sätze zu Mobile vs. TV vs. Desktop sowie Traffic-Quellen-Split (Browse vs. Suggested vs. Search) inkl. Auswirkung auf CTR & Abo-Konversion.",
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
- \`aenderungsvorschlaege\`: 2 bis maximal 5 konkrete, direkt umsetzbare Vorschläge.`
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
    // Auf schreibgeschützten Serverless-Umgebungen (Vercel) ist Supabase die Primärquelle.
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

    const payloadJson = JSON.stringify(aggregation, null, 2).slice(0, 48_000)
    const llmRes = await runCoachCompletion(
      provider.provider,
      provider.apiKey,
      SYSTEM_PROMPT,
      [{ role: 'user', content: baueUserPrompt(payloadJson) }],
      {
        jsonResponse: { schema: ANALYTICS_REPORT_SCHEMA },
        geminiModels: pipelineDeepModelle(),
        temperature: 0.25,
        maxOutputTokens: 4500,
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
