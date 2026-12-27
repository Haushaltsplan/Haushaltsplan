#!/usr/bin/env node
/**
 * Vercel `ignoreCommand`:
 * Exit 0 -> Build überspringen (spart Deployment-Storage & Build-Minuten)
 * Exit 1 -> Build durchführen
 *
 * Fail-Safe-Prinzip: Im Zweifel (fehlender Basis-Commit, Shallow-Clone, Fehler,
 * Force-Flag oder `[deploy]`/`[force-deploy]` in der Commit-Nachricht) immer bauen (Exit 1).
 */
import { execFileSync } from 'node:child_process'

const ALWAYS_BUILD_FILES = new Set([
  'scripts/rasterize-omnia-icon.mjs',
  'scripts/vercel-ignore-build.mjs',
])

const NON_WEB_PREFIXES = [
  'docs/',
  '.agents/',
  '.cursor/',
  '.github/',
  'android/',
  'apps/',
  'whoop-app/',
  'capacitor-www/',
  'supabase/',
  'scripts/',
  'reports/',
  'out/',
]

const NON_WEB_EXACT_FILES = new Set([
  'README.md',
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  'SECURITY.md',
  '.gitignore',
  'eslint.config.mjs',
  'capacitor.config.ts',
  'capacitor.whoop.config.ts',
])

function normalizePath(filePath) {
  return filePath.trim().replaceAll('\\', '/').replace(/^\.\//, '')
}

function isNonWebPath(rawPath) {
  const filePath = normalizePath(rawPath)
  if (!filePath) return true
  if (ALWAYS_BUILD_FILES.has(filePath)) return false
  if (NON_WEB_EXACT_FILES.has(filePath)) return true
  return NON_WEB_PREFIXES.some((prefix) => filePath.startsWith(prefix))
}

function getChangedFilesFromCli(argv) {
  const idx = argv.indexOf('--files')
  if (idx === -1) return null
  const value = argv[idx + 1] ?? ''
  return value
    .split(',')
    .map(normalizePath)
    .filter(Boolean)
}

function runGit(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function main() {
  const cliFiles = getChangedFilesFromCli(process.argv.slice(2))

  if (cliFiles === null) {
    if (process.env.VERCEL_FORCE_BUILD === '1') {
      console.log('[vercel-ignore] VERCEL_FORCE_BUILD=1 gesetzt -> Build wird durchgeführt.')
      process.exit(1)
    }

    const commitMsg = process.env.VERCEL_GIT_COMMIT_MESSAGE ?? ''
    if (/\[(force-deploy|deploy)\]/i.test(commitMsg)) {
      console.log('[vercel-ignore] Force-Marker in Commit-Nachricht erkannt -> Build wird durchgeführt.')
      process.exit(1)
    }
  }

  let changedFiles
  if (cliFiles !== null) {
    changedFiles = cliFiles
  } else {
    const baseSha = (process.env.VERCEL_GIT_PREVIOUS_SHA ?? '').trim()
    if (!baseSha) {
      console.log('[vercel-ignore] Kein VERCEL_GIT_PREVIOUS_SHA vorhanden -> Build wird durchgeführt.')
      process.exit(1)
    }

    try {
      runGit(['cat-file', '-e', `${baseSha}^{commit}`])
    } catch {
      console.log(
        `[vercel-ignore] Basis-Commit ${baseSha.slice(0, 7)} nicht verfügbar (Shallow-Clone/Force-Push) -> Build wird durchgeführt.`,
      )
      process.exit(1)
    }

    try {
      const diffOutput = runGit(['diff', '--name-only', baseSha, 'HEAD'])
      changedFiles = diffOutput
        .split(/\r?\n/)
        .map(normalizePath)
        .filter(Boolean)
    } catch (err) {
      console.log(
        `[vercel-ignore] git diff fehlgeschlagen (${err instanceof Error ? err.message : String(err)}) -> Build wird durchgeführt.`,
      )
      process.exit(1)
    }
  }

  if (changedFiles.length === 0) {
    console.log('[vercel-ignore] Keine geänderten Dateien erkannt -> Build wird sicherheitshalber durchgeführt.')
    process.exit(1)
  }

  const webRelevant = changedFiles.filter((file) => !isNonWebPath(file))
  if (webRelevant.length === 0) {
    console.log(
      `[vercel-ignore] Nur Nicht-Web-Dateien geändert (${changedFiles.length}): Build wird übersprungen.`,
    )
    process.exit(0)
  }

  const preview = webRelevant.slice(0, 5).join(', ')
  const suffix = webRelevant.length > 5 ? ` (+${webRelevant.length - 5} weitere)` : ''
  console.log(`[vercel-ignore] Web-relevante Änderungen erkannt (${preview}${suffix}) -> Build wird durchgeführt.`)
  process.exit(1)
}

main()
