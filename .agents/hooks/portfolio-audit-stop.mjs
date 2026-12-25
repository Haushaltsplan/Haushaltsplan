#!/usr/bin/env node
/**
 * Antigravity Stop-Hook: Portfolio-Audit wenn `lib/portfolio-analyse/` oder
 * `components/portfolio-analyse/` geändert wurde.
 * Gibt `{"decision": "continue", "reason": "..."}` bei Audit-Fehlern zurück, sonst `{}`.
 */
import { execSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')

function readStdinJson() {
  try {
    const raw = fs.readFileSync(0, 'utf8').trim()
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function portfolioFilesChanged() {
  try {
    const unstaged = execSync('git diff --name-only', { cwd: ROOT, encoding: 'utf8' })
    const staged = execSync('git diff --cached --name-only', { cwd: ROOT, encoding: 'utf8' })
    const all = `${unstaged}\n${staged}`
    return /lib\/portfolio-analyse\/|components\/portfolio-analyse\//.test(all)
  } catch {
    return false
  }
}

function main() {
  const payload = readStdinJson()

  if (payload?.continuationActive === true) {
    console.log('{}')
    process.exit(0)
  }
  if (payload?.terminationReason && payload.terminationReason !== 'NO_TOOL_CALL') {
    console.log('{}')
    process.exit(0)
  }
  if (!portfolioFilesChanged()) {
    console.log('{}')
    process.exit(0)
  }

  const res = spawnSync('node', ['scripts/portfolio-analyse-audit/run.mjs', '--quiet'], {
    cwd: ROOT,
    encoding: 'utf8',
  })

  if (res.status === 0) {
    console.log('{}')
    process.exit(0)
  }

  const detail = (res.stdout || res.stderr || '').trim().slice(0, 800)
  const reason =
    'Portfolio-Analyse-Audit fehlgeschlagen nach deinen Änderungen. ' +
    'Führe `npm run audit:portfolio -- --fix-hints` aus, behebe alle ERROR-Befunde klassenübergreifend ' +
    '(Skill: portfolio-analyse-audit) und prüfe erneut bis Exit-Code 0.' +
    (detail ? `\n\nAudit-Auszug:\n${detail}` : '')

  console.log(JSON.stringify({ decision: 'continue', reason }))
  process.exit(0)
}

main()
