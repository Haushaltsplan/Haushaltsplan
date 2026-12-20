#!/usr/bin/env tsx
/**
 * Vollautomatische 15-Minuten High-End Aktienanalyse-Pipeline (GEMINI.md).
 *
 * Modi:
 *   npm run youtube:longform -- MA --draft
 *     -> Holt Daten via edgartools + sec_data_validator.py + yfinance, generiert das
 *        7-Kapitel-Skript in `out/longform/MA/video-plan.json` und stoppt zur Kontrolle.
 *
 *   npm run youtube:longform -- MA --auto
 *     -> Erstellt (falls fehlend) oder lädt `video-plan.json`, vertont per ElevenLabs
 *        Hash-Caching nur geänderte Kapitel, berechnet exakte YouTube-Kapitel-Timestamps,
 *        rendert die 1080p MP4 via Remotion CLI und lädt sie als `private` auf YouTube hoch.
 *
 *   npm run youtube:longform -- MA --hook-test [--tempo=1.12]
 *     -> Generiert & speichert NUR den ~30s Hook (`out/longform/MA/hook-test.mp3`)
 *        zur Stimm- & Aussprachekontrolle, bevor der volle 15-Minuten-Render läuft.
 *
 * Optionale Flags:
 *   --hook-test          Nur die ersten ~30 Sekunden (Kapitel 1) über ElevenLabs vertonen & stoppen
 *   --thumbnails-only    Nur die 3 A/B/C YouTube-Thumbnails + Empfehlung für bestehende `video-plan.json` erstellen
 *   --skip-thumbnails    Überspringt automatische Thumbnail-Generierung nach dem Render
 *   --tempo=1.12         Sprechtempo-Anpassung (FFmpeg atempo, vor Alignment/Timestamps!)
 *   --stability=0.35     Eleven v4 Stability (0.30–0.42, Standard 0.35)
 *   --similarity=0.72    Eleven v4 Similarity Boost (Standard 0.72)
 *   --owned=true|false   Überschreibt automatischen Supabase-Depot-Check für Kap. 7
 *   --skip-fetch         Nutzt bestehende `fundamentals.json` ohne erneuten edgartools-Abruf
 *   --skip-upload        Rendert die MP4 lokal, überspringt aber den YouTube-Upload
 *   --force-tts          Ignoriert ElevenLabs-Hash-Cache und vertont alle 7 Kapitel neu
 *   --privacy=private|unlisted|public (Standard: private)
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { ladeAutoAppExportFuerTicker, reichereFundamentalsMitAppDatenAn } from '@/lib/youtube/longform-v2/app-data-bridge'
import { pruefeDatenQualitaetV2 } from '@/lib/youtube/longform-v2/data-quality-gate'
import { fuehreDeepResearchCheckAus } from '@/lib/youtube/longform-v2/deep-research'
import { vertoneHookTestMitCache, vertoneVideoPlanMitCache } from '@/lib/youtube/longform-v2/elevenlabs-cache'
import { fuehrePreUploadAuditAus } from '@/lib/youtube/longform-v2/quality-audit-server'
import { generiereVideoPlan } from '@/lib/youtube/longform-v2/script-generator'
import type { FundamentalsPayload, VideoPlan } from '@/lib/youtube/longform-v2/types'
import { pruefeVideoPlan } from '@/lib/youtube/longform-v2/validator'
import {
  leseVideoHistory,
  loeseMarkenAkzentFarbe,
  speichereVideoHistoryEintrag,
  waehleRotierendenHookTyp,
} from '@/lib/youtube/longform-v2/video-history'
import { ladeLongformVideoAufYoutubeHoch, pruefeDepotPositionCli } from '@/lib/youtube/longform-v2/youtube-cli-upload'
import {
  druckeGeminiUsageLog,
  resetGeminiPipelineUsage,
} from '@/lib/youtube/gemini-pipeline-config'
import { findeFfmpegBinaries } from '@/lib/youtube/moat-short-render-server'
import { extrahiereThumbnailKontextAusV2Plan } from '@/lib/youtube/thumbnails/thumbnail-context'
import { erzeugePostProductionThumbnails } from '@/lib/youtube/thumbnails/thumbnail-engine-server'
import { normalisiereMp4StimmeAufLufs } from '@/lib/youtube/voice-loudness-server'

const ROOT = process.cwd()

function ladeEnvLocal() {
  try {
    process.loadEnvFile(path.join(ROOT, '.env.local'))
  } catch {
    /* Variablen kommen ggf. bereits aus der Umgebung */
  }
}

type CliOpts = {
  ticker: string
  mode: 'draft' | 'auto' | 'hook-test' | 'thumbnails-only'
  ownedOverride: boolean | null
  appExportPath: string | null
  skipFetch: boolean
  skipUpload: boolean
  skipThumbnails: boolean
  forceTts: boolean
  allowWarnings: boolean
  noSfx: boolean
  captions: boolean
  tempo?: number
  stability?: number
  similarity?: number
  privacy: 'private' | 'unlisted' | 'public'
}

function parseArgs(argv: string[]): CliOpts {
  const positional: string[] = []
  let mode: 'draft' | 'auto' | 'hook-test' | 'thumbnails-only' = 'draft'
  let ownedOverride: boolean | null = null
  let appExportPath: string | null = null
  let skipFetch = false
  let skipUpload = false
  let skipThumbnails = false
  let forceTts = false
  let allowWarnings = false
  let noSfx = false
  let captions = false
  let tempo: number | undefined
  let stability: number | undefined
  let similarity: number | undefined
  let privacy: 'private' | 'unlisted' | 'public' = 'private'

  for (const arg of argv) {
    if (arg === '--draft') mode = 'draft'
    else if (arg === '--auto') mode = 'auto'
    else if (arg === '--hook-test') mode = 'hook-test'
    else if (arg === '--thumbnails-only') mode = 'thumbnails-only'
    else if (arg === '--skip-fetch') skipFetch = true
    else if (arg === '--skip-upload') skipUpload = true
    else if (arg === '--skip-thumbnails') skipThumbnails = true
    else if (arg === '--force-tts') forceTts = true
    else if (arg === '--no-sfx') noSfx = true
    else if (arg === '--captions') captions = true
    else if (arg === '--allow-warnings' || arg === '--force') allowWarnings = true
    else if (arg.startsWith('--tempo=')) {
      const n = Number(arg.slice('--tempo='.length))
      if (Number.isFinite(n) && n >= 0.7 && n <= 1.5) tempo = n
    } else if (arg.startsWith('--stability=')) {
      const n = Number(arg.slice('--stability='.length))
      if (Number.isFinite(n)) stability = Math.min(0.42, Math.max(0.3, n))
    } else if (arg.startsWith('--similarity=')) {
      const n = Number(arg.slice('--similarity='.length))
      if (Number.isFinite(n) && n >= 0 && n <= 1) similarity = n
    } else if (arg.startsWith('--app-export=')) {
      appExportPath = arg.slice('--app-export='.length).trim() || null
    } else if (arg.startsWith('--owned=')) {
      const v = arg.split('=')[1]?.toLowerCase()
      ownedOverride = v === 'true' || v === '1' ? true : v === 'false' || v === '0' ? false : null
    } else if (arg.startsWith('--privacy=')) {
      const v = arg.split('=')[1]?.toLowerCase()
      if (v === 'private' || v === 'unlisted' || v === 'public') privacy = v
    } else if (!arg.startsWith('-')) {
      positional.push(arg)
    }
  }

  const ticker = (positional[0] ?? '').trim().toUpperCase().replace(/[^A-Z0-9.-]/g, '')
  if (!ticker) {
    throw new Error('Verwendung: npm run youtube:longform -- <TICKER> [--draft | --auto | --hook-test] [--tempo=1.12] [--stability=0.35] [--app-export=pfad.json]')
  }
  return { ticker, mode, ownedOverride, appExportPath, skipFetch, skipUpload, skipThumbnails, forceTts, allowWarnings, noSfx, captions, tempo, stability, similarity, privacy }
}

function runCommandAsync(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: ROOT, stdio: 'inherit', windowsHide: true })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`${cmd} ${args[0] ?? ''} endete mit Exit-Code ${code}`))
    })
  })
}

/**
 * Startet einen minimalen lokalen HTTP-Server, damit Remotion die gecachten Kapitel-MP3s
 * und das automatisch geladene Firmenlogo direkt aus `out/longform/<TICKER>/` streamen kann.
 */
async function starteLokalenAudioServer(projectDir: string): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server = http.createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url ?? '/').split('?')[0]!)
      const rel = urlPath.replace(/^\/+/, '')
      const allowed = rel.startsWith('audio/') || rel === 'logo.png'
      if (rel.includes('..') || !allowed) {
        res.writeHead(404)
        res.end('Not found')
        return
      }
      const abs = path.join(projectDir, rel)
      const stat = await fs.stat(abs)
      const contentType = rel.endsWith('.png') ? 'image/png' : 'audio/mpeg'
      const range = req.headers.range
      if (range && contentType === 'audio/mpeg') {
        const m = /bytes=(\d+)-(\d*)/.exec(range)
        const start = m ? Number(m[1]) : 0
        const end = m && m[2] ? Number(m[2]) : stat.size - 1
        const fh = await fs.open(abs, 'r')
        try {
          const chunk = Buffer.allocUnsafe(end - start + 1)
          await fh.read(chunk, 0, chunk.length, start)
          res.writeHead(206, {
            'Content-Type': contentType,
            'Content-Range': `bytes ${start}-${end}/${stat.size}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': String(chunk.length),
          })
          res.end(chunk)
        } finally {
          await fh.close()
        }
        return
      }
      const buf = await fs.readFile(abs)
      res.writeHead(200, {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(buf.length),
      })
      res.end(buf)
    } catch {
      res.writeHead(404)
      res.end('Not found')
    }
  })

  await new Promise<void>((resolve, reject) => {
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const addr = server.address()
  const port = typeof addr === 'object' && addr ? addr.port : 0
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}

/**
 * Findet oder lädt automatisch ein Firmenlogo für jede beliebige Aktie
 * (erst lokaler Ordner `public/youtube-logos/`, sonst Google High-Res Favicon aus `website`).
 */
async function loeseFirmenLogoAuf(ticker: string, website: string, projectDir: string): Promise<string | null> {
  const baseTicker = ticker.split('.')[0] || ticker
  for (const cand of [ticker, baseTicker]) {
    if (existsSync(path.join(ROOT, 'public', 'youtube-logos', `${cand}.png`))) {
      return `youtube-logos/${cand}.png`
    }
  }
  const localLogo = path.join(projectDir, 'logo.png')
  if (existsSync(localLogo)) return 'logo.png'
  if (!website) return null
  try {
    const host = new URL(website.startsWith('http') ? website : `https://${website}`).hostname.replace(/^www\./, '')
    if (!host) return null
    const res = await fetch(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=256`, {
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return null
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length < 300) return null
    await fs.writeFile(localLogo, buf)
    return 'logo.png'
  } catch {
    return null
  }
}

function freierPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer()
    s.unref()
    s.on('error', reject)
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      s.close((err) => (err ? reject(err) : resolve(port)))
    })
  })
}

async function rendereMitRemotionCli(plan: VideoPlan, projectDir: string, outMp4: string): Promise<void> {
  const srv = await starteLokalenAudioServer(projectDir)
  const remotionPort = await freierPort()
  const propsTmp = path.join(os.tmpdir(), `AktienAnalyse-${plan.ticker}-${Date.now()}.json`)
  const remotionCli = path.join(ROOT, 'node_modules', '@remotion', 'cli', 'remotion-cli.js')

  const renderPlan: VideoPlan = {
    ...plan,
    logoUrl: plan.logoUrl === 'logo.png' ? `${srv.baseUrl}/logo.png` : plan.logoUrl,
    chapters: plan.chapters.map((ch) => ({
      ...ch,
      audioPath: ch.audioPath && !/^https?:/i.test(ch.audioPath) ? `${srv.baseUrl}/${ch.audioPath.replace(/^\/+/, '')}` : ch.audioPath,
    })),
  }

  try {
    await fs.writeFile(propsTmp, JSON.stringify(renderPlan), 'utf8')
    process.stdout.write(`\n[4/5] Rendere 1080p MP4 mit Remotion CLI (Port ${remotionPort}) -> ${outMp4}\n`)
    await runCommandAsync(process.execPath, [
      remotionCli,
      'render',
      path.join(ROOT, 'remotion', 'index.ts'),
      'AktienAnalyse',
      outMp4,
      `--props=${propsTmp}`,
      `--port=${remotionPort}`,
      '--overwrite',
      '--concurrency=50%',
      '--timeout=120000',
    ])
  } finally {
    await srv.close()
    await fs.rm(propsTmp, { force: true }).catch(() => undefined)
  }
}

function druckeReport(plan: VideoPlan) {
  const rep = pruefeVideoPlan(plan)
  process.stdout.write('\n================ VIDEO-PLAN REPORT ================\n')
  process.stdout.write(`Ticker:        ${plan.ticker} (${plan.companyName})\n`)
  process.stdout.write(`Wörter gesamt: ${rep.totalWords} Wörter (~${rep.estimatedMinutes} Min. bei ruhigem Tempo)\n`)
  process.stdout.write(`Open Loop:     ${plan.openLoopQuestion}\n`)
  process.stdout.write(`Scorecard:     ${plan.data.chapter7.scorecard.total}/${plan.data.chapter7.scorecard.maxTotal} | Verdict: ${plan.data.chapter7.actionZone.verdict}\n`)
  process.stdout.write(`Position:      ${plan.owned === true ? 'Im Depot (owned)' : plan.owned === false ? 'Nicht im Depot' : 'Unbekannt'}\n`)
  process.stdout.write(`Segmente/Geo:  ${plan.data.chapter2.segments.length} Segmente, ${plan.data.chapter2.geographies.length} Regionen\n`)
  if (plan.data.enrichment?.sourcesUsed?.length) {
    process.stdout.write(`Datenquellen:  ${plan.data.enrichment.sourcesUsed.join(' + ')}\n`)
  }
  process.stdout.write('\nKapitel-Übersicht:\n')
  for (const ch of plan.chapters) {
    const dur = ch.durationMs ? `${(ch.durationMs / 1000).toFixed(1)}s` : `~${Math.round(ch.wordCount / 2.55)}s`
    process.stdout.write(`  0${ch.nummer}. ${ch.titel.padEnd(44)} ${String(ch.wordCount).padStart(4)} Wörter | ${dur} | ${ch.beats.length} Beats\n`)
  }
  if (rep.errors.length) {
    process.stdout.write('\nFEHLER:\n')
    for (const e of rep.errors) process.stdout.write(`  [ERR] ${e}\n`)
  }
  if (rep.warnings.length) {
    process.stdout.write('\nHINWEISE:\n')
    for (const w of rep.warnings.slice(0, 15)) process.stdout.write(`  [WARN] ${w}\n`)
    if (rep.warnings.length > 15) process.stdout.write(`  ... und ${rep.warnings.length - 15} weitere.\n`)
  }
  process.stdout.write('===================================================\n')
}

async function main() {
  ladeEnvLocal()
  resetGeminiPipelineUsage()
  try {
    await runMainPipeline()
  } finally {
    druckeGeminiUsageLog()
  }
}

async function runMainPipeline() {
  const opts = parseArgs(process.argv.slice(2))
  const projectDir = path.join(ROOT, 'out', 'longform', opts.ticker)
  const fundamentalsPath = path.join(projectDir, 'fundamentals.json')
  const planPath = path.join(projectDir, 'video-plan.json')
  const descPath = path.join(projectDir, 'description.txt')
  const outMp4 = path.join(projectDir, `${opts.ticker}-analysis.mp4`)

  await fs.mkdir(projectDir, { recursive: true })

  let plan: VideoPlan

  // Im --auto, --hook-test oder --thumbnails-only Modus vorhandene video-plan.json wiederverwenden
  if ((opts.mode === 'auto' || opts.mode === 'hook-test' || opts.mode === 'thumbnails-only') && existsSync(planPath)) {
    process.stdout.write(`[1/5] Lade vorhandene Projektdatei: ${planPath}\n`)
    plan = JSON.parse(await fs.readFile(planPath, 'utf8')) as VideoPlan
    if (opts.ownedOverride !== null) plan.owned = opts.ownedOverride
  } else {
    // 0. Falls kein --app-export angegeben, automatisch gespeicherten App-Export / Cache aus Supabase holen
    let effectiveAppExport = opts.appExportPath
    if (!effectiveAppExport) {
      const autoExportPath = path.join(projectDir, 'app-export-cache.json')
      effectiveAppExport = await ladeAutoAppExportFuerTicker(opts.ticker, autoExportPath)
      if (effectiveAppExport) {
        process.stdout.write(`[0/5] Supabase App-Export / Fundamentaldaten-Cache gefunden für ${opts.ticker}.\n`)
      }
    }

    // 1. Daten per edgartools + sec_data_validator.py + yfinance holen (inkl. EU-/App-Export-Fallback)
    if (!opts.skipFetch || !existsSync(fundamentalsPath)) {
      process.stdout.write(`[1/5] Lade SEC EDGAR (edgartools) & Marktdaten für ${opts.ticker}...\n`)
      const pyArgs = [
        path.join(ROOT, 'scripts', 'longform', 'fetch_edgar_data.py'),
        opts.ticker,
        '--out',
        fundamentalsPath,
        ...(effectiveAppExport ? ['--app-export', effectiveAppExport] : []),
      ]
      await runCommandAsync('python', pyArgs)
    } else {
      process.stdout.write(`[1/5] Nutze vorhandene Fundamentaldaten: ${fundamentalsPath}\n`)
    }

    const rawFundamentals = JSON.parse(await fs.readFile(fundamentalsPath, 'utf8')) as FundamentalsPayload
    // Mit App-Export & Supabase Cloud-Caches anreichern (Segmente, Geo, Moat-KI, Earnings Calls, SEC Summaries, Peers)
    const fundamentals = await reichereFundamentalsMitAppDatenAn({
      data: rawFundamentals,
      appExportPath: effectiveAppExport,
    })
    await fs.writeFile(fundamentalsPath, JSON.stringify(fundamentals, null, 2), 'utf8')
    const dq = pruefeDatenQualitaetV2(fundamentals)
    process.stdout.write(
      `      -> Daten angereichert (${fundamentals.currency}): ${fundamentals.chapter2.segments.length} Segmente, ${fundamentals.chapter2.geographies.length} Regionen, ${fundamentals.enrichment?.earningsCallHighlights.length ?? 0} Earnings-Calls, ${fundamentals.enrichment?.secRiskHighlights.length ?? 0} SEC-Summaries, ${fundamentals.enrichment?.peers.length ?? 0} Peers\n`,
    )
    process.stdout.write(`      -> DATA QUALITY GATE: ${dq.status.toUpperCase()} (${dq.score}%)\n`)
    for (const c of dq.checks) {
      const icon = c.severity === 'error' ? '[FAIL]' : c.ok ? '[OK]  ' : '[WARN]'
      process.stdout.write(`         ${icon} ${c.label.padEnd(28)} ${c.detail}\n`)
    }
    if (dq.status === 'block' && opts.mode === 'auto' && !opts.allowWarnings) {
      throw new Error(`Data Quality Gate BLOCK für ${opts.ticker}. Prüfe fundamentals.json oder starte mit --draft bzw. --allow-warnings.`)
    }

    // Depot-Position & Firmenlogo automatisch auflösen (für jede beliebige Aktie)
    const [owned, logoUrl] = await Promise.all([
      opts.ownedOverride !== null ? Promise.resolve(opts.ownedOverride) : pruefeDepotPositionCli(opts.ticker, fundamentals.companyName),
      loeseFirmenLogoAuf(opts.ticker, fundamentals.website, projectDir),
    ])

    // 1b. Anti-Template Hook-Rotation (video_history.json), Marken-Akzentfarbe & Deep-Research-Check (gemini-4-carbon)
    const history = await leseVideoHistory()
    const hookVariant = waehleRotierendenHookTyp(history, fundamentals.ticker)
    const accentColor = loeseMarkenAkzentFarbe({
      ticker: fundamentals.ticker,
      sector: fundamentals.sector,
      industry: fundamentals.industry,
      businessSummary: fundamentals.businessSummary,
    })
    process.stdout.write(`\n[1b/5] Deep-Research-Check (gemini-4-carbon, Zero Fabrication) für ${fundamentals.companyName}...\n`)
    const deepResearch = await fuehreDeepResearchCheckAus(fundamentals)
    process.stdout.write(
      `       -> Hook-Typ: ${hookVariant} | Akzent: ${accentColor} | Zitat: ${deepResearch.verifiedQuote ? `belegt (${deepResearch.verifiedQuote.source})` : 'keines (strict fallback: null)'} | Thesis-Breaker: ${deepResearch.thesisBreakers.length}\n`,
    )

    // 2. 7-Kapitel-Skript-Schleife (Gemini Billing Key) — 100 % Clean Voice ohne Hintergrundmusik
    process.stdout.write(`\n[2/5] Generiere 7-Kapitel-Skript (Ziel 1.550–1.750 Wörter, ~11–13 Min.) für ${fundamentals.companyName}...\n`)
    plan = await generiereVideoPlan({
      data: fundamentals,
      fundamentalsPath: path.relative(ROOT, fundamentalsPath).replace(/\\/g, '/'),
      logoUrl,
      owned,
      backgroundMusicSrc: null,
      hookVariant,
      deepResearch,
      accentColor,
    })

    await fs.writeFile(planPath, JSON.stringify(plan, null, 2), 'utf8')
    await speichereVideoHistoryEintrag({
      ticker: plan.ticker,
      companyName: plan.companyName,
      hookType: hookVariant,
      accentColor: plan.accentColor,
      generatedAt: plan.generatedAt,
      verdict: plan.data.chapter7.actionZone.verdict,
      wordCount: plan.chapters.reduce((s, c) => s + c.wordCount, 0),
    })
    process.stdout.write(`\nGespeichert: ${planPath}\n`)
  }

  druckeReport(plan)

  // Pre-Upload Quality Audit (`quality_audit.md`) — sowohl nach --draft als auch vor Upload in --auto
  if (opts.mode === 'draft' || opts.mode === 'auto') {
    process.stdout.write('\n[AUDIT] Starte Pre-Upload Quality Audit (gemini-helium + deterministisches Gate)...\n')
    const audit = await fuehrePreUploadAuditAus({ plan, projectDir })
    process.stdout.write(
      `        -> QUALITY AUDIT: ${audit.status} | Wörter: ${audit.deterministic.totalWords} | Hook: ${audit.deterministic.hookVariant ?? 'N/A'} (vorher: ${audit.deterministic.previousHookType ?? 'keiner'}) | Report: ${audit.markdownPath}\n`,
    )
    if (opts.mode === 'auto' && audit.status === 'FAIL' && !opts.allowWarnings) {
      throw new Error(
        `Pre-Upload Quality Audit FAIL für ${opts.ticker}. Details & betroffene Zeilen in ${audit.markdownPath} (mit --allow-warnings erzwingbar).`,
      )
    }
  }

  if (opts.mode === 'draft') {
    process.stdout.write(`\n[DRAFT FERTIG] Prüfe und editiere bei Bedarf:\n  ${planPath}\n`)
    process.stdout.write(`Danach Hook vorab testen (~30s):\n  npm run youtube:longform -- ${opts.ticker} --hook-test\n`)
    process.stdout.write(`Oder kompletter Durchlauf:\n  npm run youtube:longform -- ${opts.ticker} --auto\n`)
    return
  }

  if (opts.mode === 'thumbnails-only') {
    const localLogo = path.join(projectDir, 'logo.png')
    const kontext = extrahiereThumbnailKontextAusV2Plan(plan, existsSync(localLogo) ? localLogo : plan.logoUrl)
    await erzeugePostProductionThumbnails({ kontext, outputDir: projectDir })
    return
  }

  if (opts.mode === 'hook-test') {
    process.stdout.write('\n[HOOK-TEST ~30s] Generiere nur den Anfang von Kapitel 1 über Eleven v4...\n')
    const hookRes = await vertoneHookTestMitCache({
      plan,
      projectDir,
      stability: opts.stability,
      similarity: opts.similarity,
      tempo: opts.tempo,
    })
    process.stdout.write(`  Audio:         ${hookRes.audioPath}\n`)
    process.stdout.write(`  Dauer:         ${(hookRes.durationMs / 1000).toFixed(1)}s (${hookRes.wordCount} Wörter${hookRes.tempoApplied ? `, ${hookRes.tempoApplied}× atempo` : ''})\n`)
    process.stdout.write(`  VoiceSettings: ${JSON.stringify(hookRes.voiceSettings)}\n`)
    process.stdout.write(`  display_text:  ${hookRes.displayText}\n`)
    process.stdout.write(`  tts_text:      ${hookRes.ttsText}\n`)
    process.stdout.write('\n[HOOK-TEST FERTIG] Audio anhören, danach vollen Render starten mit:\n')
    process.stdout.write(`  npm run youtube:longform -- ${opts.ticker} --auto\n`)
    return
  }

  // 3. ElevenLabs Sanity-Check + Hash-Caching
  process.stdout.write('\n[3/5] ElevenLabs Vertonung mit kapitelweisem Hash-Caching...\n')
  const tts = await vertoneVideoPlanMitCache({
    plan,
    projectDir,
    stability: opts.stability,
    similarity: opts.similarity,
    tempo: opts.tempo,
    force: opts.forceTts,
  })
  plan.youtubeMeta.privacy = opts.privacy
  await fs.writeFile(planPath, JSON.stringify(plan, null, 2), 'utf8')
  await fs.writeFile(descPath, plan.youtubeMeta.description, 'utf8')

  process.stdout.write(
    `  -> Vertonung abgeschlossen: ${tts.generated} neu generiert, ${tts.reused} aus Cache wiederverwendet | Gesamtdauer: ${(tts.totalDurationMs / 60000).toFixed(2)} Min.\n`,
  )
  process.stdout.write(`  -> YouTube-Kapitel-Beschreibung gespeichert: ${descPath}\n`)

  // 4. Remotion CLI Render + Clean-Voice LUFS Normalisierung (-15.0 LUFS)
  plan = {
    ...plan,
    backgroundMusicSrc: null,
    uiSfxEnabled: !opts.noSfx,
    uiSfxGainDb: plan.uiSfxGainDb ?? -23,
    showCaptions: opts.captions ? true : plan.showCaptions,
  }
  await rendereMitRemotionCli(plan, projectDir, outMp4)
  const lufsRes = await normalisiereMp4StimmeAufLufs(outMp4, { ffmpegBin: findeFfmpegBinaries().ffmpeg })
  if (lufsRes.applied) {
    process.stdout.write(
      `  -> Clean-Voice LUFS-Normalisierung: ${lufsRes.measuredLufs?.toFixed(1) ?? '?'} LUFS -> -15.0 LUFS (${lufsRes.gainDb >= 0 ? '+' : ''}${lufsRes.gainDb.toFixed(2)} dB)\n`,
    )
  }

  // 4b. Post-Production Hook: 3 hochoptimierte YouTube-Thumbnails + Gewinner-Empfehlung
  if (!opts.skipThumbnails) {
    try {
      const localLogo = path.join(projectDir, 'logo.png')
      const kontext = extrahiereThumbnailKontextAusV2Plan(plan, existsSync(localLogo) ? localLogo : plan.logoUrl)
      await erzeugePostProductionThumbnails({ kontext, outputDir: projectDir })
    } catch (e) {
      process.stderr.write(
        `\n[WARN] Thumbnail-Generierung übersprungen: ${e instanceof Error ? e.message : String(e)}\n`,
      )
    }
  }

  // 5. Privater YouTube-Upload (YouTube Data API v3)
  if (opts.skipUpload) {
    process.stdout.write(`\n[5/5] Upload übersprungen (--skip-upload). Finale MP4: ${outMp4}\n`)
    return
  }

  process.stdout.write('\n[5/5] Privater YouTube-Upload (YouTube Data API v3)...\n')
  const uploaded = await ladeLongformVideoAufYoutubeHoch({
    filePath: outMp4,
    title: plan.youtubeMeta.title,
    description: plan.youtubeMeta.description,
    tags: plan.youtubeMeta.tags,
    privacy: opts.privacy,
  })
  process.stdout.write(`\nFERTIG! Video hochgeladen (${opts.privacy}): ${uploaded.studioUrl}\n`)
}

void main().catch((err) => {
  process.stderr.write(`\n[FEHLER] ${err instanceof Error ? err.message : String(err)}\n`)
  process.exit(1)
})
