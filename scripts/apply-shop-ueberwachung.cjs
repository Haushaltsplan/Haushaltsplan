/* eslint-disable @typescript-eslint/no-require-imports */
// Wendet supabase/migrations/20261212160000_shop_ueberwachung.sql (+ optional 24/7-Cron) an.
// Aufruf: npm run db:shop-ueberwachung

const fs = require('fs')
const path = require('path')
const {
  DEFAULT_APP_URL,
  applySql,
  buildCronSql,
  loadEnvLocal,
} = require('./apply-shop-ueberwachung-cron.cjs')

const root = path.join(__dirname, '..')
const sqlFiles = ['20261212160000_shop_ueberwachung.sql']

async function main() {
  const env = { ...process.env, ...loadEnvLocal() }
  const teile = sqlFiles.map((file) =>
    fs.readFileSync(path.join(root, 'supabase', 'migrations', file), 'utf8'),
  )
  const cronSecret = (env.CRON_SECRET || '').trim()
  if (cronSecret) {
    const appUrl = (env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL).trim()
    teile.push(buildCronSql(appUrl, cronSecret))
  } else {
    console.warn('Hinweis: CRON_SECRET fehlt — 24/7-Cron-SQL wurde nicht angehängt.')
  }

  await applySql(teile.join('\n\n'), {
    env,
    clipPrefix: 'shop-ueberwachung',
    label: `Dateien: ${sqlFiles.join(', ')}${cronSecret ? ' + 24/7-pg_cron' : ''}`,
    doneMessage: 'Fertig — Shopüberwachung-Tabellen und 24/7-Cron sind angelegt.',
  })
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
