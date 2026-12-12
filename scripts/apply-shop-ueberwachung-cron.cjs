/* eslint-disable @typescript-eslint/no-require-imports */
// Erzeugt bzw. aktiviert den 24/7-5-Minuten-Cron (pg_cron + pg_net) in Supabase.
// Aufruf: npm run db:shop-ueberwachung-cron

const fs = require('fs')
const path = require('path')
const os = require('os')
const { execSync } = require('child_process')

const root = path.join(__dirname, '..')
const DEFAULT_APP_URL = 'https://haushaltsplan-blue.vercel.app'
const JOB_NAME = 'shop_ueberwachung_alle_5_min'

function loadEnvLocal() {
  const envPath = path.join(root, '.env.local')
  if (!fs.existsSync(envPath)) return {}
  const out = {}
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i === -1) continue
    const k = t.slice(0, i).trim()
    let v = t.slice(i + 1).trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    out[k] = v
  }
  return out
}

function projectRefFromUrl(url) {
  try {
    return new URL(url).hostname.split('.')[0] || null
  } catch {
    return null
  }
}

function copySqlToClipboard(sql, prefix) {
  if (process.platform !== 'win32') return false
  const tmp = path.join(os.tmpdir(), `${prefix}-${Date.now()}.sql`)
  fs.writeFileSync(tmp, sql, 'utf8')
  const lit = tmp.replace(/'/g, "''")
  execSync(`powershell -NoProfile -Command "Get-Content -Raw -LiteralPath '${lit}' | Set-Clipboard"`, {
    stdio: 'inherit',
  })
  try {
    fs.unlinkSync(tmp)
  } catch {
    /* ignore */
  }
  return true
}

function sqlEscape(text) {
  return String(text).replace(/'/g, "''")
}

function buildCronSql(appUrl, cronSecret) {
  const cleanBase = String(appUrl || DEFAULT_APP_URL).trim().replace(/\/+$/, '')
  const targetUrl = `${cleanBase}/api/shop-ueberwachung/cron`
  const escapedUrl = sqlEscape(targetUrl)
  const escapedAuth = sqlEscape(`Bearer ${cronSecret}`)

  return [
    '-- 24/7-Shopueberwachung: alle 5 Minuten via Supabase pg_cron + pg_net',
    'CREATE EXTENSION IF NOT EXISTS pg_cron;',
    'CREATE EXTENSION IF NOT EXISTS pg_net;',
    '',
    'DO $$',
    'BEGIN',
    `  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = '${JOB_NAME}') THEN`,
    `    PERFORM cron.unschedule('${JOB_NAME}');`,
    '  END IF;',
    'END $$;',
    '',
    'SELECT cron.schedule(',
    `  '${JOB_NAME}',`,
    `  '*/5 * * * *',`,
    '  $$',
    '  SELECT net.http_get(',
    `    url := '${escapedUrl}',`,
    `    headers := jsonb_build_object('Authorization', '${escapedAuth}'),`,
    '    timeout_milliseconds := 55000',
    '  ) AS request_id;',
    '  $$',
    ');',
    '',
    '-- Sofortigen Initial-Check anstossen',
    'SELECT net.http_get(',
    `  url := '${escapedUrl}',`,
    `  headers := jsonb_build_object('Authorization', '${escapedAuth}'),`,
    '  timeout_milliseconds := 55000',
    ') AS initial_request_id;',
    '',
    `SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname = '${JOB_NAME}';`,
    '',
  ].join('\n')
}

async function applySql(sql, opts) {
  const env = opts.env
  const dbUrl = env.DATABASE_URL || env.SUPABASE_DB_URL || env.DIRECT_URL

  if (dbUrl) {
    let Client
    try {
      Client = require('pg').Client
    } catch {
      console.error('Paket "pg" fehlt. Bitte ausführen: npm install')
      process.exit(1)
    }
    const client = new Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } })
    await client.connect()
    await client.query(sql)
    await client.end()
    console.log(opts.doneMessage)
    return
  }

  const ref = projectRefFromUrl(env.NEXT_PUBLIC_SUPABASE_URL || '')
  const dash = ref ? `https://supabase.com/dashboard/project/${ref}/sql/new` : 'https://supabase.com/dashboard'
  console.log('Kein DATABASE_URL in .env.local — SQL manuell im Editor ausführen.')
  if (opts.label) console.log(opts.label)
  if (copySqlToClipboard(sql, opts.clipPrefix)) console.log('SQL liegt in der Zwischenablage.')
  console.log('Editor:', dash)
}

async function main() {
  const env = { ...process.env, ...loadEnvLocal() }
  const cronSecret = (env.CRON_SECRET || '').trim()
  if (!cronSecret) {
    console.error('CRON_SECRET fehlt in .env.local — bitte zuerst setzen.')
    process.exit(1)
  }
  const appUrl = (env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL).trim()
  const sql = buildCronSql(appUrl, cronSecret)

  await applySql(sql, {
    env,
    clipPrefix: 'shop-ueberwachung-cron',
    label: `Ziel-URL: ${appUrl.replace(/\/+$/, '')}/api/shop-ueberwachung/cron (alle 5 Minuten)`,
    doneMessage: 'Fertig — 24/7-5-Minuten-Cron für die Shopüberwachung ist aktiv.',
  })
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}

module.exports = {
  DEFAULT_APP_URL,
  applySql,
  buildCronSql,
  loadEnvLocal,
}
