/**
 * Lokaler Zero-Touch Auto-Supervisor & Windows-Logon-Autostart für den YouTube-Agenten.
 * - Startet beim Next.js-Serverstart (`instrumentation.ts`) und bei API-Zugriffen automatisch
 *   den Hintergrund-Worker per Singleton-PID-Lockfile (kein manuelles Terminal mehr nötig).
 * - Verwaltet optional einen komplett unsichtbaren Windows-Aufgabenplanungs-Autostart (`OmniaYoutubeAgent`).
 */
import 'server-only'

import { execFile, spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { inngestConfigured } from '@/lib/inngest/client'
import type { AgentAutomatikStatus, AgentWorkerHeartbeat } from '@/lib/youtube/agent/types'
import { elevenLabsKonfiguriert } from '@/lib/youtube/moat-short-voice-server'
import { istRemotionLambdaBereit } from '@/lib/youtube/remotion-lambda-server'

const execFileAsync = promisify(execFile)

export const AGENT_LOCK_DATEI = path.join(process.cwd(), 'out', 'youtube', '.agent-worker.lock.json')
const WINDOWS_TASK_NAME = 'OmniaYoutubeAgent'
const WINDOWS_VBS_DATEI = path.join(process.cwd(), 'out', 'youtube', 'start-agent-hidden.vbs')

let letzterSpawnMs = 0

export function istCloudUmgebung(): boolean {
  return process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV)
}

function istBuildOderTest(): boolean {
  return (
    process.env.NODE_ENV === 'test' ||
    process.env.NEXT_PHASE === 'phase-production-build' ||
    process.argv.some((a) => a === 'build' || a === 'typegen')
  )
}

export function istPidLebendig(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code
    return code === 'EPERM'
  }
}

export function leseLaufendeWorkerPid(): number | null {
  try {
    if (!existsSync(AGENT_LOCK_DATEI)) return null
    const raw = JSON.parse(readFileSync(AGENT_LOCK_DATEI, 'utf8')) as { pid?: number }
    const pid = Number(raw?.pid ?? 0)
    if (istPidLebendig(pid)) return pid
    return null
  } catch {
    return null
  }
}

/**
 * Stellt sicher, dass lokal genau EIN Hintergrund-Worker (`youtube-agent-worker.ts --watch`) läuft.
 * Auf Vercel Serverless ein sicherer No-Op.
 */
export async function stelleLokalenAgentWorkerSicher(opts?: {
  quelle?: string
  erzwingen?: boolean
}): Promise<{ gestartet: boolean; pid: number | null; hinweis: string }> {
  if (istCloudUmgebung()) {
    return { gestartet: false, pid: null, hinweis: 'Cloud-Umgebung (Vercel Cron/Inngest aktiv).' }
  }
  if (istBuildOderTest()) {
    return { gestartet: false, pid: null, hinweis: 'Build-/Test-Phase.' }
  }
  if (process.env.YOUTUBE_AGENT_AUTO_START === '0' && !opts?.erzwingen) {
    return { gestartet: false, pid: null, hinweis: 'Auto-Start per Env deaktiviert.' }
  }

  const aktivPid = leseLaufendeWorkerPid()
  if (aktivPid) {
    return { gestartet: false, pid: aktivPid, hinweis: `Worker läuft bereits (PID ${aktivPid}).` }
  }

  const jetzt = Date.now()
  if (!opts?.erzwingen && jetzt - letzterSpawnMs < 25_000) {
    return { gestartet: false, pid: null, hinweis: 'Worker startet gerade…' }
  }
  letzterSpawnMs = jetzt

  const cwd = process.cwd()
  const stubPath = path.join(cwd, 'scripts', 'run-with-server-only-stub.cjs')
  const workerPath = path.join(cwd, 'scripts', 'youtube-agent-worker.ts')
  if (!existsSync(stubPath) || !existsSync(workerPath)) {
    return { gestartet: false, pid: null, hinweis: 'Worker-Skriptdatei nicht gefunden.' }
  }

  await fs.mkdir(path.dirname(AGENT_LOCK_DATEI), { recursive: true })
  const child = spawn(
    process.execPath,
    [stubPath, workerPath, '--watch', '--auto-spawned'],
    {
      cwd,
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    },
  )
  child.unref()

  if (child.pid) {
    await fs
      .writeFile(
        AGENT_LOCK_DATEI,
        JSON.stringify({
          pid: child.pid,
          startedAt: new Date().toISOString(),
          quelle: opts?.quelle ?? 'supervisor',
        }),
        'utf8',
      )
      .catch(() => undefined)
  }

  return {
    gestartet: true,
    pid: child.pid ?? null,
    hinweis: `Hintergrund-Agent automatisch gestartet (PID ${child.pid ?? '?'}).`,
  }
}

export async function pruefeWindowsAutostartStatus(): Promise<boolean | null> {
  if (istCloudUmgebung() || process.platform !== 'win32') return null
  try {
    await execFileAsync('schtasks', ['/Query', '/TN', WINDOWS_TASK_NAME], {
      timeout: 4000,
      windowsHide: true,
    })
    return true
  } catch {
    return false
  }
}

function baueHiddenVbsInhalt(): string {
  const cwd = process.cwd()
  const nodeExe = process.execPath.replace(/"/g, '""')
  const stubPath = path.join(cwd, 'scripts', 'run-with-server-only-stub.cjs').replace(/"/g, '""')
  const workerPath = path.join(cwd, 'scripts', 'youtube-agent-worker.ts').replace(/"/g, '""')
  const cwdEsc = cwd.replace(/"/g, '""')
  return [
    'Set WshShell = CreateObject("WScript.Shell")',
    `WshShell.CurrentDirectory = "${cwdEsc}"`,
    `WshShell.Run """${nodeExe}"" ""${stubPath}"" ""${workerPath}"" --watch --auto-spawned", 0, False`,
    '',
  ].join('\r\n')
}

export async function installiereWindowsAutostart(): Promise<{ ok: boolean; meldung: string }> {
  if (istCloudUmgebung() || process.platform !== 'win32') {
    return { ok: false, meldung: 'Windows-Autostart ist nur lokal unter Windows verfügbar.' }
  }
  await fs.mkdir(path.dirname(WINDOWS_VBS_DATEI), { recursive: true })
  await fs.writeFile(WINDOWS_VBS_DATEI, baueHiddenVbsInhalt(), 'utf8')

  const taskCmd = `wscript.exe "${WINDOWS_VBS_DATEI}"`
  await execFileAsync(
    'schtasks',
    ['/Create', '/F', '/SC', 'ONLOGON', '/TN', WINDOWS_TASK_NAME, '/TR', taskCmd],
    { timeout: 10_000, windowsHide: true },
  )
  await stelleLokalenAgentWorkerSicher({ quelle: 'autostart-install', erzwingen: true }).catch(() => undefined)
  return {
    ok: true,
    meldung: `Windows-Autostart "${WINDOWS_TASK_NAME}" aktiviert — Agent läuft ab sofort unsichtbar bei jedem Windows-Start.`,
  }
}

export async function entferneWindowsAutostart(): Promise<{ ok: boolean; meldung: string }> {
  if (istCloudUmgebung() || process.platform !== 'win32') {
    return { ok: false, meldung: 'Windows-Autostart ist nur lokal unter Windows verfügbar.' }
  }
  try {
    await execFileAsync('schtasks', ['/Delete', '/F', '/TN', WINDOWS_TASK_NAME], {
      timeout: 8000,
      windowsHide: true,
    })
  } catch {
    /* Task existierte evtl. nicht */
  }
  await fs.rm(WINDOWS_VBS_DATEI, { force: true }).catch(() => undefined)
  return { ok: true, meldung: `Windows-Autostart "${WINDOWS_TASK_NAME}" deaktiviert.` }
}

export async function leseAutomatikStatus(heartbeat: AgentWorkerHeartbeat | null): Promise<AgentAutomatikStatus> {
  const istVercel = istCloudUmgebung()
  const lambdaBereit = istRemotionLambdaBereit({ longform: true })
  const elevenLabsBereit = elevenLabsKonfiguriert()
  const inngestAktiv = inngestConfigured()
  const lokalerWorkerPid = istVercel ? null : leseLaufendeWorkerPid()
  const windowsAutostartAktiv = istVercel ? null : await pruefeWindowsAutostartStatus()

  if (istVercel) {
    const modus = inngestAktiv ? 'cloud_inngest' : 'cloud_cron'
    const label = inngestAktiv
      ? 'Vollautomatik aktiv (Inngest + Lambda · 24/7 Cloud)'
      : 'Vollautomatik aktiv (Vercel 5-Min-Cron + Lambda · 24/7 Cloud)'
    const hinweis = !lambdaBereit
      ? 'Hinweis: Remotion Lambda-Umgebungsvariablen fehlen noch für serverloses Video-Rendering.'
      : !elevenLabsBereit
        ? 'Hinweis: ElevenLabs API-Key/Voice-ID fehlt in den Umgebungsvariablen.'
        : 'Läuft komplett serverlos in der Cloud — geplante Videos starten selbst bei ausgeschaltetem PC.'
    return {
      modus,
      aktiv: lambdaBereit && elevenLabsBereit,
      label,
      hinweis,
      lambdaBereit,
      elevenLabsBereit,
      inngestAktiv,
      istVercel,
      lokalerWorkerPid: null,
      windowsAutostartAktiv: null,
    }
  }

  const workerLaeuft = Boolean(lokalerWorkerPid || heartbeat?.online)
  const label = workerLaeuft
    ? `Vollautomatik aktiv (Hintergrund-Agent${lokalerWorkerPid ? ` · PID ${lokalerWorkerPid}` : ''})`
    : 'Vollautomatik bereit (startet automatisch bei Bedarf)'
  const hinweis = workerLaeuft
    ? windowsAutostartAktiv
      ? 'Läuft dauerhaft im Hintergrund und startet automatisch bei jedem Windows-Login (kein Terminal nötig).'
      : 'Hintergrund-Agent läuft automatisch mit der App. Optional kannst du unten den Windows-Autostart für den PC-Boot aktivieren.'
    : 'Agent wird automatisch durch Next.js gestartet, sobald ein Auftrag ansteht.'

  return {
    modus: workerLaeuft ? 'lokal_auto' : 'bereit',
    aktiv: workerLaeuft,
    label,
    hinweis,
    lambdaBereit,
    elevenLabsBereit,
    inngestAktiv,
    istVercel,
    lokalerWorkerPid,
    windowsAutostartAktiv,
  }
}
