#!/usr/bin/env node
/**
 * Antigravity PreToolUse Safety-Guard für mein-haushalt.
 * Blockiert / fragt nach bei:
 *   1. Direktes Ausgeben von `.env.local` (deny)
 *   2. `git commit`, `git push`, `supabase db push`, `vercel --prod` (ask)
 *   3. `geminiForcePaidApiKey: true` in Free-Tier-Dateien (portfolio-berater, finance-coach, news-terminal) (deny)
 */
import fs from 'node:fs'

function readStdinJson() {
  try {
    const raw = fs.readFileSync(0, 'utf8').trim()
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function respond(obj) {
  console.log(JSON.stringify(obj))
  process.exit(0)
}

function collectText(args) {
  const parts = []
  if (typeof args?.Content === 'string') parts.push(args.Content)
  if (typeof args?.Replacement === 'string') parts.push(args.Replacement)
  if (Array.isArray(args?.Edits)) {
    for (const e of args.Edits) {
      if (typeof e?.Replacement === 'string') parts.push(e.Replacement)
    }
  }
  return parts.join('\n')
}

function main() {
  const payload = readStdinJson()
  const toolName = String(payload?.toolCall?.name || '')
  const args = payload?.toolCall?.args || {}

  if (toolName === 'run_command') {
    const cmd = String(args?.CommandLine || '')
    if (/(^|[;&|\s])(cat|type|get-content|gc|more|less|head|tail)\b[^\r\n;&|]*\.env\.local\b/i.test(cmd)) {
      respond({
        decision: 'deny',
        reason: 'Direktes Ausgeben von .env.local ist aus Sicherheitsgründen gesperrt.',
      })
    }
    if (/\b(git\s+(commit|push)|supabase\s+db\s+push|vercel\s+[^\r\n]*--prod)\b/i.test(cmd)) {
      respond({
        decision: 'ask',
        reason: 'Sicherheitsregel (AGENTS.md): Commits, Push, Deployments und DB-Migrationen erfordern explizite Freigabe.',
      })
    }
    respond({ decision: 'allow' })
  }

  if (toolName === 'edit_file' || toolName === 'write_file') {
    const filePath = String(args?.Path || '').replace(/\\/g, '/').toLowerCase()
    const isFreeOnly = /(portfolio-berater|finance-coach|news-terminal)/.test(filePath)
    if (isFreeOnly && /geminiForcePaidApiKey\s*:\s*true/.test(collectText(args))) {
      respond({
        decision: 'deny',
        reason: 'Harte Sicherheitsregel: geminiForcePaidApiKey: true ist für Portfolio-Berater, Finanz-Coach und News-Fazit verboten.',
      })
    }
    respond({ decision: 'allow' })
  }

  respond({ decision: 'allow' })
}

main()
