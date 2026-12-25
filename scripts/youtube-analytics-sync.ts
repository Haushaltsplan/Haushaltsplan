/**
 * CLI-Sync für die YouTube Analytics Pipeline.
 *
 * Aufruf:
 *   npm run youtube:analytics:sync
 *   npm run youtube:analytics:sync -- --max=50
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { primaererOwnerUserId, runWithOwnerUserId } from '@/lib/request-owner'
import { synchronisiereYoutubeAnalytics } from '@/lib/youtube/analytics/analytics-sync-server'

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

async function main(): Promise<void> {
  loadEnvLocal()
  const maxArg = process.argv.find((a) => a.startsWith('--max='))
  const maxVideos = maxArg ? Number(maxArg.slice(6)) || 40 : 40

  const ownerUserId = await primaererOwnerUserId()
  if (!ownerUserId) {
    throw new Error('Kein Owner-Konto in Supabase gefunden (prüfe APP_ALLOWED_EMAILS & SUPABASE_SERVICE_ROLE_KEY).')
  }

  const res = await runWithOwnerUserId(ownerUserId, () =>
    synchronisiereYoutubeAnalytics({
      ownerUserId,
      maxVideos,
      onProgress: (msg) => console.log(`[Sync] ${msg}`),
    }),
  )

  console.log('\n=== YouTube Analytics Sync abgeschlossen ===')
  console.log(`Kanal:                ${res.channelTitle} (${res.channelId})`)
  console.log(`Videos synchronisiert:${res.syncedVideos}`)
  console.log(`Qualifiziert:         ${res.qualifiedCount}`)
  console.log(`Zu wenig Daten:       ${res.insufficientCount}`)
  if (res.warnings.length > 0) {
    console.log('\nHinweise:')
    for (const w of res.warnings) console.log(`  - ${w}`)
  }
}

main().catch((err) => {
  console.error('Fehler:', err instanceof Error ? err.message : err)
  process.exit(1)
})
