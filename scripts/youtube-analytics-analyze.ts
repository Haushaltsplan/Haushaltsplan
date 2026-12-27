/**
 * CLI-Starter für den kanalübergreifenden KI-Analyse-Agenten.
 *
 * Aufruf:
 *   npm run youtube:analytics:analyze
 *   npm run youtube:analytics:analyze -- --type=deep_dive --min-views=200 --min-age=72
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { primaererOwnerUserId, runWithOwnerUserId } from '@/lib/request-owner'
import { fuehreYoutubeAnalyticsAnalyseAus } from '@/lib/youtube/analytics/analytics-agent-server'
import { parseStudioCtrCsv } from '@/lib/youtube/analytics/analytics-aggregator'
import { importiereStudioCtrWerte } from '@/lib/youtube/analytics/analytics-store-server'
import type { YoutubeVideoTypeFilter } from '@/lib/youtube/analytics/analytics-types'

function loadEnvLocal(): void {
  const envPath = path.join(process.cwd(), '.env.local')
  try {
    const content = readFileSync(envPath, 'utf8')
    for (const line of content.split(/\r?\n/)) {
      const t = line.trim()
      if (!t || t.startsWith('#')) continue
      const i = t.indexOf('=')
      if (i === -1) continue
      const k = t.slice(0, i).trim()
      let v = t.slice(i + 1).trim()
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1)
      }
      if (!process.env[k]) process.env[k] = v
    }
  } catch {
    /* ignore */
  }
}

function getArg(prefix: string): string | null {
  const hit = process.argv.find((a) => a.startsWith(prefix))
  return hit ? hit.slice(prefix.length).trim() : null
}

async function main(): Promise<void> {
  loadEnvLocal()
  const rawType = (getArg('--type=') || 'all') as YoutubeVideoTypeFilter
  const minViewsRaw = getArg('--min-views=')
  const minAgeRaw = getArg('--min-age=')
  const ctrCsvArg = getArg('--ctr-csv=')

  const ownerUserId = await primaererOwnerUserId()
  if (!ownerUserId) {
    throw new Error('Kein Owner-Konto in Supabase gefunden.')
  }

  const report = await runWithOwnerUserId(ownerUserId, async () => {
    if (ctrCsvArg) {
      const resolved = path.resolve(ctrCsvArg)
      if (!existsSync(resolved)) {
        throw new Error(`Studio-CTR-CSV nicht gefunden: ${resolved}`)
      }
      const rows = parseStudioCtrCsv(readFileSync(resolved, 'utf8'))
      if (rows.length > 0) {
        const res = await importiereStudioCtrWerte(ownerUserId, rows)
        console.log(`[Analyse] Studio-CTR CSV importiert: ${res.updated}/${rows.length} Videos aktualisiert.`)
      }
    }
    console.log(`[Analyse] Starte KI-Auswertung (Format: ${rawType})...`)
    return fuehreYoutubeAnalyticsAnalyseAus({
      ownerUserId,
      videoTypeFilter: rawType,
      configOverrides: {
        ...(minViewsRaw != null ? { minViews: Number(minViewsRaw) } : {}),
        ...(minAgeRaw != null ? { minAgeHours: Number(minAgeRaw) } : {}),
      },
      schreibeLokaleDatei: true,
    })
  })

  console.log('\n=== KI-Analyse-Report erstellt ===')
  console.log(`Datum:               ${report.reportDate}`)
  console.log(`Report-ID:           ${report.id}`)
  console.log(`Qualifizierte Videos:${report.qualifiedVideoCount}`)
  console.log(`Ausgeschlossen:      ${report.excludedVideoCount}`)
  console.log(`Modell:              ${report.modelUsed ?? 'n/a'}`)
  if (report.reportFilePath) {
    console.log(`Markdown-Datei:      ${report.reportFilePath}`)
  }
  console.log('\nTop-Muster:')
  if (report.summaryJson.topMuster.length === 0) {
    console.log('  (keine Muster — insufficient_data)')
  } else {
    for (const m of report.summaryJson.topMuster) {
      console.log(`  - [${m.format} · ${m.zeitfenster}] ${m.titel}: ${m.kennzahl}`)
    }
  }
}

main().catch((err) => {
  console.error('Fehler:', err instanceof Error ? err.message : err)
  process.exit(1)
})
