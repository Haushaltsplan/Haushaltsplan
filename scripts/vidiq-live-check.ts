/**
 * Live-Verbindungstest für den vidIQ MCP-Server.
 * Lädt `.env.local`, prüft `VIDIQ_API_KEY`, führt initialize -> tools/list -> vidiq_balance aus.
 * Aufruf: npm run vidiq:test
 */
import fs from 'node:fs'
import path from 'node:path'
import { getVidiqMcpUrl, istVidiqKonfiguriert, listVidiqTools } from '../lib/youtube/vidiq/vidiq-mcp-client'
import { parseVidiqBalance } from '../lib/youtube/vidiq/vidiq-scoring'
import { callVidiqToolRaw } from '../lib/youtube/vidiq/vidiq-mcp-client'

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), '.env.local')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const idx = t.indexOf('=')
    if (idx === -1) continue
    const k = t.slice(0, idx).trim()
    let v = t.slice(idx + 1).trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    if (!process.env[k]) process.env[k] = v
  }
}

async function main() {
  loadEnvLocal()
  const mcpUrl = getVidiqMcpUrl()
  if (!istVidiqKonfiguriert()) {
    console.log('ℹ️ VIDIQ_API_KEY ist noch nicht in .env.local gesetzt.')
    console.log('   1) Öffne https://app.vidiq.com → Account Settings → MCP')
    console.log('   2) Generiere einen API-Key und setze VIDIQ_API_KEY=... in .env.local & Vercel.')
    console.log(`   3) Ziel-Endpoint: ${mcpUrl}`)
    return
  }

  console.log(`🔌 Verbinde mit ${mcpUrl} …`)
  const tools = await listVidiqTools(true)
  console.log(`✅ ${tools.length} MCP-Tools entdeckt:`)
  console.log('   ' + tools.map((t) => t.name).join(', '))

  if (tools.some((t) => t.name === 'vidiq_balance')) {
    const rawBal = await callVidiqToolRaw('vidiq_balance', {}, { pollAsync: false })
    const bal = parseVidiqBalance(rawBal)
    console.log(`💳 Balance: ${bal.remainingCredits ?? 'unbekannt'} Credits (Limit: ${bal.monthlyLimit ?? 'unbekannt'}, Plan: ${bal.planName ?? 'unbekannt'})`)
  }
}

main().catch((e) => {
  console.error('❌ vidIQ Live-Check fehlgeschlagen:', e instanceof Error ? e.message : e)
  process.exit(1)
})
