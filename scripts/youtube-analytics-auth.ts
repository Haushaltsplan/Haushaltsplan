/**
 * Einmaliger OAuth-2.0-Setup-Helfer (PKCE) für die YouTube Analytics Pipeline.
 *
 * Aufruf:
 *   npm run youtube:analytics:auth
 *   npm run youtube:analytics:auth -- --redirect=http://localhost:3849/oauth2callback
 *
 * Erfordert YOUTUBE_CLIENT_ID und YOUTUBE_CLIENT_SECRET in `.env.local`.
 * Speichert keine Tokens im Code — gibt die Zeile `YOUTUBE_REFRESH_TOKEN=...` zum sicheren
 * Eintragen in `.env.local` aus.
 */
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import readline from 'node:readline'

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const SCOPES = [
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
  'https://www.googleapis.com/auth/youtube.upload',
].join(' ')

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
    /* .env.local optional wenn Env schon gesetzt ist */
  }
}

function getArg(prefix: string): string | null {
  const hit = process.argv.find((a) => a.startsWith(prefix))
  return hit ? hit.slice(prefix.length).trim() : null
}

function promptLine(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close()
      resolve(answer.trim())
    })
  })
}

async function tauscheCode(opts: {
  code: string
  clientId: string
  clientSecret: string
  redirectUri: string
  codeVerifier: string
}): Promise<{ access_token: string; refresh_token?: string; scope?: string }> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: opts.code,
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
    redirect_uri: opts.redirectUri,
    code_verifier: opts.codeVerifier,
  })
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!res.ok) {
    throw new Error(`Token-Austausch fehlgeschlagen (${res.status}): ${await res.text()}`)
  }
  return (await res.json()) as { access_token: string; refresh_token?: string; scope?: string }
}

async function main(): Promise<void> {
  loadEnvLocal()
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim()
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim()
  if (!clientId || !clientSecret) {
    console.error('Fehler: YOUTUBE_CLIENT_ID und/oder YOUTUBE_CLIENT_SECRET fehlen in .env.local.')
    console.error('Anleitung: siehe docs/YOUTUBE-ANALYTICS-SETUP.md')
    process.exit(1)
  }

  const redirectUri = getArg('--redirect=') || 'http://localhost:3849/oauth2callback'
  const parsedRedirect = new URL(redirectUri)
  const port = Number(parsedRedirect.port || 3849)
  const callbackPath = parsedRedirect.pathname || '/oauth2callback'

  const state = randomBytes(16).toString('hex')
  const codeVerifier = randomBytes(32).toString('base64url')
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url')

  const authUrl = new URL(AUTH_URL)
  authUrl.searchParams.set('response_type', 'code')
  authUrl.searchParams.set('client_id', clientId)
  authUrl.searchParams.set('redirect_uri', redirectUri)
  authUrl.searchParams.set('scope', SCOPES)
  authUrl.searchParams.set('state', state)
  authUrl.searchParams.set('code_challenge', codeChallenge)
  authUrl.searchParams.set('code_challenge_method', 'S256')
  authUrl.searchParams.set('access_type', 'offline')
  authUrl.searchParams.set('prompt', 'consent')
  authUrl.searchParams.set('include_granted_scopes', 'true')

  console.log('\n=== YouTube Analytics OAuth 2.0 Setup ===\n')
  console.log('1) Stelle sicher, dass diese Redirect-URI in deiner Google Cloud Console erlaubt ist:')
  console.log(`   ${redirectUri}\n`)
  console.log('2) Öffne diese URL im Browser und erlaube Zugriff auf deinen Kanal:\n')
  console.log(`   ${authUrl.toString()}\n`)

  let code: string | null = null

  if (parsedRedirect.hostname === 'localhost' || parsedRedirect.hostname === '127.0.0.1') {
    code = await new Promise<string | null>((resolve) => {
      const server = http.createServer((req, res) => {
        const reqUrl = new URL(req.url || '/', `http://localhost:${port}`)
        if (reqUrl.pathname !== callbackPath) {
          res.writeHead(404)
          res.end('Not found')
          return
        }
        const err = reqUrl.searchParams.get('error')
        const returnedState = reqUrl.searchParams.get('state')
        const returnedCode = reqUrl.searchParams.get('code')

        if (err || !returnedCode || returnedState !== state) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end(`<h1>OAuth fehlgeschlagen</h1><p>${err || 'Ungültiger State oder fehlender Code'}</p>`)
          server.close()
          resolve(null)
          return
        }

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end('<h1>Erfolgreich autorisiert!</h1><p>Du kannst dieses Fenster schließen und zurück ins Terminal gehen.</p>')
        server.close()
        resolve(returnedCode)
      })

      server.on('error', async () => {
        console.log(`Hinweis: Lokaler Port ${port} ist belegt — bitte den ` + '`code`' + ' Parameter manuell einfügen.')
        const manual = await promptLine('Code hier einfügen: ')
        resolve(manual || null)
      })

      server.listen(port, () => {
        console.log(`Warte auf OAuth-Callback auf ${redirectUri} ...`)
      })
    })
  } else {
    code = await promptLine('Bitte füge den erhaltenen `code` Parameter ein: ')
  }

  if (!code) {
    console.error('Abgebrochen: Kein OAuth-Code erhalten.')
    process.exit(1)
  }

  const tokens = await tauscheCode({ code, clientId, clientSecret, redirectUri, codeVerifier })
  if (!tokens.refresh_token) {
    console.error('Fehler: Google lieferte kein refresh_token. Bitte Zugriff in deinem Google-Konto widerrufen und erneut starten.')
    process.exit(1)
  }

  // Kurzer Zugriffstest auf YouTube Data API v3
  const chRes = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  })
  if (chRes.ok) {
    const j = (await chRes.json()) as { items?: Array<{ id?: string; snippet?: { title?: string } }> }
    const ch = j.items?.[0]
    console.log(`\nVerbunden mit Kanal: ${ch?.snippet?.title ?? 'Unbekannt'} (${ch?.id ?? 'n/a'})`)
  } else {
    console.warn(`\nWarnung beim Kanal-Test (HTTP ${chRes.status}): prüfe ob YouTube Data API v3 aktiviert ist.`)
  }

  console.log('\nFüge folgende Zeile sicher in deine `.env.local` ein (NICHT committen!):\n')
  console.log(`YOUTUBE_REFRESH_TOKEN=${tokens.refresh_token}\n`)
  console.log(`Erteilte Scopes: ${tokens.scope ?? SCOPES}\n`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
