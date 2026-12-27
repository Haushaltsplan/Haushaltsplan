/**
 * CLI-Export für den deterministischen YouTube Analytics Markdown-Report v4
 * (inkl. Impressions/CTR-CSV-Import, Longform-vs.-Shorts-Split, Einzel-Retention-Kurven,
 * Watch-Page-Split, Packaging-Blöcken, Video-Level-Suggested & geschärften KI-Prompts).
 *
 * Aufruf:
 *   npm run youtube:analytics:export
 *   npm run youtube:analytics:export -- --ctr-csv=reports/studio-ctr.csv
 *   npm run youtube:analytics:export -- --complete
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { primaererOwnerUserId, runWithOwnerUserId } from '@/lib/request-owner'
import {
  ermittleLetztenAnalyticsTag,
  parseStudioCtrCsv,
  resolveAnalyticsViews,
} from '@/lib/youtube/analytics/analytics-aggregator'
import { leseAnalyticsConfig } from '@/lib/youtube/analytics/analytics-config'
import {
  baueAnalyticsDatenMarkdown,
  baueKomplettExportMarkdown,
  formatExportDateSlug,
} from '@/lib/youtube/analytics/analytics-export'
import {
  importiereStudioCtrWerte,
  ladeAnalyticsDashboard,
} from '@/lib/youtube/analytics/analytics-store-server'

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
  const ownerUserId = await primaererOwnerUserId()
  if (!ownerUserId) {
    throw new Error('Kein Owner-Konto in Supabase gefunden.')
  }

  const explicitCsv = getArg('--ctr-csv=')
  const defaultCsv = path.join(process.cwd(), 'reports', 'studio-ctr.csv')
  const csvPath = explicitCsv ? path.resolve(explicitCsv) : existsSync(defaultCsv) ? defaultCsv : null

  await runWithOwnerUserId(ownerUserId, async () => {
    if (csvPath && existsSync(csvPath)) {
      const csvText = readFileSync(csvPath, 'utf8')
      const rows = parseStudioCtrCsv(csvText)
      if (rows.length > 0) {
        const impRes = await importiereStudioCtrWerte(ownerUserId, rows)
        console.log(
          `[Export] Studio-CTR CSV importiert (${path.relative(process.cwd(), csvPath)}): ${impRes.updated}/${rows.length} Videos aktualisiert (${impRes.refreshedMetrics} mit frischen Studio-Metriken)${impRes.unmatched.length ? ` · nicht gematcht: ${impRes.unmatched.join(', ')}` : ''}`,
        )
      } else {
        console.warn(`[Export] Studio-CTR CSV (${csvPath}) enthielt keine erkennbaren Zeilen.`)
      }
    } else if (explicitCsv) {
      throw new Error(`Angegebene Studio-CTR-CSV nicht gefunden: ${csvPath}`)
    }

    const config = leseAnalyticsConfig()
    const data = await ladeAnalyticsDashboard(ownerUserId, config)
    const dateSlug = formatExportDateSlug()
    const includeComplete = process.argv.includes('--complete')
    const outDir = path.join(process.cwd(), 'reports')
    mkdirSync(outDir, { recursive: true })

    const dataMd = baueAnalyticsDatenMarkdown(data, { includeBriefingHeader: true })
    const dataPath = path.join(outDir, `analytics-export-${dateSlug}.md`)
    writeFileSync(dataPath, dataMd, 'utf8')
    console.log(`[Export] Daten-Export geschrieben: reports/analytics-export-${dateSlug}.md`)

    if (includeComplete) {
      const completeMd = baueKomplettExportMarkdown(data, data.reports[0] ?? null, { includeBriefingHeader: true })
      const completePath = path.join(outDir, `analytics-komplett-${dateSlug}.md`)
      writeFileSync(completePath, completeMd, 'utf8')
      console.log(`[Export] Komplett-Export geschrieben: reports/analytics-komplett-${dateSlug}.md`)
    }

    // Plausibilitäts-Zusammenfassung
    const qualWithCtr = data.videos.filter(
      (it) => it.latestSnapshot?.analysisStatus === 'qualified' && it.latestSnapshot?.impressionsCtr != null,
    ).length
    const vids30Plus = data.videos.filter((it) => {
      const s = it.latestSnapshot
      return s != null && Math.max(s.views, resolveAnalyticsViews(s)) >= 30
    }).length
    const vidsWithSuggested = data.videos.filter(
      (it) => (it.latestSnapshot?.suggestedSources?.length ?? 0) > 0,
    ).length

    const lastApiDate = ermittleLetztenAnalyticsTag(data.channelSnapshot, data.videos)
    const studioOverrideCount = data.videos.filter((it) => Boolean(it.latestSnapshot?.studioOverrideAt)).length

    console.log('\n=== Export-Check ===')
    console.log(`Analytics-API-Stand:  ${lastApiDate ?? 'unbekannt'}`)
    console.log(`Studio-CSV-Overrides: ${studioOverrideCount}/${data.stats.totalVideos}`)
    console.log(`Videos gesamt:        ${data.stats.totalVideos}`)
    console.log(`Qualifiziert:         ${data.stats.qualifiedVideos}`)
    console.log(`Videos ≥ 30 Views:    ${vids30Plus}`)
    console.log(`CTR-Abdeckung (qual): ${qualWithCtr}/${data.stats.qualifiedVideos}`)
    console.log(`Videos mit Suggested: ${vidsWithSuggested}`)
  })
}

main().catch((err) => {
  console.error('Fehler:', err instanceof Error ? err.message : err)
  process.exit(1)
})
