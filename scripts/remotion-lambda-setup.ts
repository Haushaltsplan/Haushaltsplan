#!/usr/bin/env tsx
/**
 * Setup- & Deploy-Skript für Remotion Lambda (AWS).
 *
 * Aufrufe:
 *   npm run remotion:lambda:policies                  -> Zeigt die benötigten AWS IAM Role- & User-Policies als JSON
 *   npm run remotion:lambda:deploy                    -> Deployed Lambda-Funktion, S3-Bucket & Remotion-Site
 *   npm run remotion:lambda:deploy -- --write-env     -> Deployed & trägt die Werte direkt in .env.local ein
 */
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { bundle } from '@remotion/bundler'
import {
  deployFunction,
  deploySiteFromBundle,
  getOrCreateBucket,
  getRolePolicy,
  getUserPolicy,
  type AwsRegion,
} from '@remotion/lambda'

const LAMBDA_ROLE_NAME = 'remotion-lambda-role'

function ladeEnvLocal() {
  try {
    process.loadEnvFile(path.join(process.cwd(), '.env.local'))
  } catch {
    /* Optional */
  }
}

async function aktualisiereEnvLocal(updates: Record<string, string>) {
  const envPfad = path.join(process.cwd(), '.env.local')
  let inhalt = ''
  try {
    inhalt = await fs.readFile(envPfad, 'utf8')
  } catch {
    inhalt = ''
  }
  const zeilen = inhalt ? inhalt.split(/\r?\n/) : []
  const erledigt = new Set<string>()
  const neu = zeilen.map((zeile) => {
    const m = zeile.match(/^([A-Z0-9_]+)=/)
    if (!m) return zeile
    const key = m[1]!
    if (key in updates) {
      erledigt.add(key)
      return `${key}=${updates[key]}`
    }
    return zeile
  })
  for (const [k, v] of Object.entries(updates)) {
    if (!erledigt.has(k)) neu.push(`${k}=${v}`)
  }
  const sauber = `${neu.join('\n').replace(/\n+$/, '')}\n`
  await fs.writeFile(envPfad, sauber, 'utf8')
}

async function main() {
  ladeEnvLocal()
  const args = new Set(process.argv.slice(2))

  if (args.has('--policies')) {
    console.log(`=== 1. IAM Role Policy (Rolle: ${LAMBDA_ROLE_NAME}, Trust: lambda.amazonaws.com) ===`)
    console.log(getRolePolicy())
    console.log('\n=== 2. IAM User Policy (z. B. remotion-user-policy für deinen API-User) ===')
    console.log(getUserPolicy())
    return
  }

  const accessKeyId = (
    process.env.REMOTION_AWS_ACCESS_KEY_ID ||
    process.env.AWS_ACCESS_KEY_ID ||
    ''
  ).trim()
  const secretAccessKey = (
    process.env.REMOTION_AWS_SECRET_ACCESS_KEY ||
    process.env.AWS_SECRET_ACCESS_KEY ||
    ''
  ).trim()
  if (!accessKeyId || !secretAccessKey) {
    console.error(
      'FEHLER: REMOTION_AWS_ACCESS_KEY_ID und REMOTION_AWS_SECRET_ACCESS_KEY fehlen in .env.local.\n' +
        'Bitte zuerst in AWS einen IAM-User mit User-Policy (`npm run remotion:lambda:policies`) anlegen und die Keys in .env.local speichern.',
    )
    process.exit(1)
  }

  process.env.REMOTION_AWS_ACCESS_KEY_ID = accessKeyId
  process.env.REMOTION_AWS_SECRET_ACCESS_KEY = secretAccessKey
  const region = ((process.env.REMOTION_AWS_REGION || 'eu-central-1').trim() || 'eu-central-1') as AwsRegion

  console.log(`[1/4] Deploye Remotion Lambda Funktion in ${region}…`)
  const fn = await deployFunction({
    region,
    timeoutInSeconds: 900,
    memorySizeInMb: 3008,
    diskSizeInMb: 4096,
    createCloudWatchLogGroup: true,
  })
  console.log(`  -> Funktion: ${fn.functionName} (${fn.alreadyExisted ? 'bereits vorhanden' : 'neu erstellt'})`)

  console.log(`[2/4] Prüfe/erstelle S3-Bucket in ${region}…`)
  const { bucketName } = await getOrCreateBucket({ region })
  console.log(`  -> Bucket: ${bucketName}`)

  console.log('[3/4] Bündle Remotion-Projekt (inkl. public/)…')
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'remotion-lambda-bundle-'))
  try {
    const bundleDir = await bundle({
      entryPoint: path.join(process.cwd(), 'remotion', 'index.ts'),
      publicDir: path.join(process.cwd(), 'public'),
      outDir: tmpDir,
      webpackOverride: (cfg) => ({
        ...cfg,
        resolve: {
          ...cfg.resolve,
          alias: {
            ...(cfg.resolve?.alias ?? {}),
            '@': path.resolve(process.cwd()),
          },
        },
      }),
    })

    console.log('[4/4] Lade Remotion-Site nach S3 hoch (omnia-youtube)…')
    const site = await deploySiteFromBundle({
      bucketName,
      bundleDir,
      region,
      siteName: 'omnia-youtube',
    })

    const envEintraege = {
      REMOTION_RENDER_ENGINE: 'lambda',
      REMOTION_AWS_REGION: region,
      REMOTION_LAMBDA_FUNCTION_NAME: fn.functionName,
      REMOTION_LAMBDA_SERVE_URL: site.serveUrl,
    }

    if (args.has('--write-env')) {
      await aktualisiereEnvLocal(envEintraege)
      console.log('\nErfolgreich in .env.local gespeichert:')
    } else {
      console.log('\nDeployment erfolgreich! Bitte folgende Zeilen in .env.local eintragen (oder mit --write-env ausführen):')
    }

    for (const [k, v] of Object.entries(envEintraege)) {
      console.log(`${k}=${v}`)
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
