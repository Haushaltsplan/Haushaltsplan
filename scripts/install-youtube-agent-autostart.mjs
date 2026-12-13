/**
 * Richtet einen komplett fensterlosen Windows-Autostart ("OmniaYoutubeAgent") ein
 * oder prüft/entfernt ihn wieder.
 * Aufruf:
 *   node scripts/install-youtube-agent-autostart.mjs           -> Installiert & startet
 *   node scripts/install-youtube-agent-autostart.mjs --status  -> Status prüfen
 *   node scripts/install-youtube-agent-autostart.mjs --remove  -> Entfernen
 */
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const TASK_NAME = 'OmniaYoutubeAgent'
const cwd = process.cwd()
const vbsPath = path.join(cwd, 'out', 'youtube', 'start-agent-hidden.vbs')
const lockPath = path.join(cwd, 'out', 'youtube', '.agent-worker.lock.json')
const args = process.argv.slice(2)

if (process.platform !== 'win32') {
  console.log('Windows-Autostart ist nur unter Windows verfügbar.')
  process.exit(0)
}

function queryTask() {
  try {
    execFileSync('schtasks', ['/Query', '/TN', TASK_NAME], { stdio: 'ignore', windowsHide: true })
    return true
  } catch {
    return false
  }
}

if (args.includes('--status')) {
  console.log(`Autostart "${TASK_NAME}": ${queryTask() ? 'AKTIV' : 'NICHT EINGERICHET'}`)
  process.exit(0)
}

if (args.includes('--remove')) {
  try {
    execFileSync('schtasks', ['/Delete', '/F', '/TN', TASK_NAME], { stdio: 'inherit', windowsHide: true })
  } catch {
    /* ignore */
  }
  if (fs.existsSync(vbsPath)) fs.unlinkSync(vbsPath)
  console.log(`Windows-Autostart "${TASK_NAME}" entfernt.`)
  process.exit(0)
}

fs.mkdirSync(path.dirname(vbsPath), { recursive: true })
const nodeExe = process.execPath.replace(/"/g, '""')
const stubPath = path.join(cwd, 'scripts', 'run-with-server-only-stub.cjs').replace(/"/g, '""')
const workerPath = path.join(cwd, 'scripts', 'youtube-agent-worker.ts').replace(/"/g, '""')
const cwdEsc = cwd.replace(/"/g, '""')
const vbs = [
  'Set WshShell = CreateObject("WScript.Shell")',
  `WshShell.CurrentDirectory = "${cwdEsc}"`,
  `WshShell.Run """${nodeExe}"" ""${stubPath}"" ""${workerPath}"" --watch --auto-spawned", 0, False`,
  '',
].join('\r\n')
fs.writeFileSync(vbsPath, vbs, 'utf8')

execFileSync('schtasks', ['/Create', '/F', '/SC', 'ONLOGON', '/TN', TASK_NAME, '/TR', `wscript.exe "${vbsPath}"`], {
  stdio: 'inherit',
  windowsHide: true,
})

const child = spawn(process.execPath, [stubPath, workerPath, '--watch', '--auto-spawned'], {
  cwd,
  detached: true,
  windowsHide: true,
  stdio: 'ignore',
})
child.unref()
if (child.pid) {
  fs.writeFileSync(
    lockPath,
    JSON.stringify({ pid: child.pid, startedAt: new Date().toISOString(), quelle: 'autostart-cli' }),
    'utf8',
  )
}
console.log(`Fertig! "${TASK_NAME}" läuft im Hintergrund (PID ${child.pid ?? '?'}) und startet bei jedem Windows-Login.`)
