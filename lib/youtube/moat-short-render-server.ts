/** Nur Node (API-Route oder `npm run youtube:render`), nicht im Client importieren. */
import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import type { DuelVideoPlan } from '@/lib/youtube/duel/duel-types'
import type { EarningsVideoPlan } from '@/lib/youtube/earnings/earnings-types'
import { createSupabaseAdmin } from '@/lib/supabase-admin'
import { stelleTracksSicher } from '@/lib/youtube/moat-short-musik-server'
import { hatLokaleUrlsInProps, istRemotionLambdaBereit, rendereAufRemotionLambda } from '@/lib/youtube/remotion-lambda-server'
import { parseRemotionProgressChunk, type RenderFortschritt } from '@/lib/youtube/render-progress'
import type { AktienAnalyseProps } from '@/remotion/longform/long-types'
import type { MoatShortProps } from '@/remotion/moat-short-types'
import type { StockRaceProps } from '@/remotion/stock-race-types'

export const MOAT_SHORT_OUT_ORDNER = path.join(process.cwd(), 'out', 'youtube')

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

const DATEINAME = /^[A-Z0-9]{1,16}(-(?:LF|QE|DL))?-\d{12,14}\.mp4$/
const RENDER_TIMEOUT_MS = 8 * 60 * 1000
/** 15 Minuten 1080p brauchen lokal deutlich länger als ein Short. */
const LONGFORM_TIMEOUT_MS = 150 * 60 * 1000

export type MoatShortRenderStand =
  | {
      ok: true
      status: 'laeuft'
      dateiname: string
      sekunden: number
      phase?: RenderFortschritt['phase']
      prozent?: number
      gerendertFrames?: number | null
      gesamtFrames?: number | null
      restSekunden?: number | null
    }
  | { ok: true; status: 'fertig'; dateiname: string }
  | { ok: false; status: 'fehler'; fehler: string }

type JobDatei = {
  status: 'laeuft' | 'fertig' | 'fehler'
  dateiname: string
  gestartet: number
  fehler?: string
  phase?: RenderFortschritt['phase']
  prozent?: number
  gerendertFrames?: number | null
  gesamtFrames?: number | null
  restSekunden?: number | null
}

export function istMoatShortDateiname(name: string): boolean {
  return DATEINAME.test(name)
}

export function renderDateiPfad(dateiname: string): string {
  return path.join(MOAT_SHORT_OUT_ORDNER, dateiname)
}

function jobPfad(dateiname: string): string {
  return path.join(MOAT_SHORT_OUT_ORDNER, `.${dateiname}.job.json`)
}

export function findeFfmpegBinaries(): { ffmpeg: string; ffprobe: string } {
  const exe = process.platform === 'win32' ? '.exe' : ''
  const remotionDir = path.join(process.cwd(), 'node_modules', '@remotion')
  try {
    if (existsSync(remotionDir)) {
      for (const eintrag of readdirSync(remotionDir)) {
        if (!eintrag.startsWith('compositor-')) continue
        const basis = path.join(remotionDir, eintrag)
        const ffmpegKandidat = path.join(basis, `ffmpeg${exe}`)
        const ffprobeKandidat = path.join(basis, `ffprobe${exe}`)
        if (existsSync(ffmpegKandidat) && existsSync(ffprobeKandidat)) {
          return { ffmpeg: ffmpegKandidat, ffprobe: ffprobeKandidat }
        }
      }
    }
  } catch {
    /* Fallback auf PATH */
  }
  return { ffmpeg: `ffmpeg${exe}`, ffprobe: `ffprobe${exe}` }
}

function remotionCli(): string {
  return path.join(process.cwd(), 'node_modules', '@remotion', 'cli', 'remotion-cli.js')
}

function musikPfadOk(rel: string | null | undefined): string | null {
  if (!rel) return null
  const norm = rel.replace(/\\/g, '/').replace(/^\/+/, '')
  if (norm.includes('..') || !norm.startsWith('youtube-music/')) return null
  const abs = path.join(process.cwd(), 'public', ...norm.split('/'))
  return existsSync(abs) ? norm : null
}

function musikQuelleOk(rel: string | null | undefined): string | null {
  if (!rel) return null
  if (/^https?:\/\//i.test(rel)) return rel
  return musikPfadOk(rel)
}

export function normalisiereRenderProps(props: MoatShortProps): MoatShortProps {
  return {
    ...props,
    musicSrc: musikPfadOk(props.musicSrc),
    musicGain: Number.isFinite(props.musicGain) ? Math.min(1, Math.max(0, props.musicGain)) : 0.5,
    musicTrim: Number.isFinite(props.musicTrim) ? Math.max(0, Math.floor(props.musicTrim)) : 0,
    sfx: props.sfx !== false,
    logoUrl: props.logoUrl || null,
    backgroundImageUrl: props.backgroundImageUrl?.trim() || null,
  }
}

const liveJobs = new Map<string, JobDatei>()
const schreibKetten = new Map<string, Promise<void>>()

async function schreibeJob(job: JobDatei): Promise<void> {
  liveJobs.set(job.dateiname, job)
  const pfad = jobPfad(job.dateiname)
  const inhalt = JSON.stringify(job)
  const vorher = schreibKetten.get(job.dateiname) ?? Promise.resolve()
  const naechste = vorher
    .catch(() => undefined)
    .then(async () => {
      const tmp = `${pfad}.${process.pid}.${Date.now()}.tmp`
      try {
        await fs.writeFile(tmp, inhalt, 'utf8')
        await fs.rename(tmp, pfad)
      } catch (err) {
        await fs.rm(tmp, { force: true }).catch(() => undefined)
        const code = (err as NodeJS.ErrnoException | undefined)?.code
        if (code === 'EPERM' || code === 'EACCES') {
          await fs.writeFile(pfad, inhalt, 'utf8').catch(() => undefined)
        }
      }
    })
  schreibKetten.set(job.dateiname, naechste)
  await naechste
}

async function leseJob(dateiname: string): Promise<JobDatei | null> {
  const mem = liveJobs.get(dateiname)
  if (mem) return mem
  const pfad = jobPfad(dateiname)
  for (let versuch = 0; versuch < 3; versuch++) {
    try {
      return JSON.parse(await fs.readFile(pfad, 'utf8')) as JobDatei
    } catch {
      if (versuch < 2) await new Promise((r) => setTimeout(r, 40))
    }
  }
  return null
}

export async function leseRenderStatus(dateiname: string): Promise<MoatShortRenderStand> {
  if (!istMoatShortDateiname(dateiname)) return { ok: false, status: 'fehler', fehler: 'Ungültiger Dateiname.' }
  const job = await leseJob(dateiname)
  const ziel = renderDateiPfad(dateiname)
  let groesse = 0
  let mtime = 0
  try {
    const st = await fs.stat(ziel)
    groesse = st.size
    mtime = st.mtimeMs
  } catch {
    groesse = 0
  }
  const fertigDatei = groesse > 50_000 && Date.now() - mtime > 2000
  if (job?.status === 'fertig' || (fertigDatei && job?.status !== 'fehler')) {
    return { ok: true, status: 'fertig', dateiname }
  }
  if (job?.status === 'fehler') {
    return { ok: false, status: 'fehler', fehler: job.fehler || 'Render fehlgeschlagen.' }
  }
  if (job?.status === 'laeuft') {
    const timeout =
      dateiname.includes('-LF-') || dateiname.includes('-QE-') || dateiname.includes('-DL-')
        ? LONGFORM_TIMEOUT_MS
        : RENDER_TIMEOUT_MS
    if (Date.now() - job.gestartet > timeout) {
      return { ok: false, status: 'fehler', fehler: `Render hat länger als ${Math.round(timeout / 60000)} Minuten gedauert.` }
    }
    return {
      ok: true,
      status: 'laeuft',
      dateiname,
      sekunden: Math.floor((Date.now() - job.gestartet) / 1000),
      phase: job.phase,
      prozent: job.prozent,
      gerendertFrames: job.gerendertFrames,
      gesamtFrames: job.gesamtFrames,
      restSekunden: job.restSekunden,
    }
  }
  if (fertigDatei) return { ok: true, status: 'fertig', dateiname }
  return { ok: false, status: 'fehler', fehler: 'Kein Render-Auftrag zu dieser Datei.' }
}

export async function leseRenderDatei(dateiname: string): Promise<Buffer | null> {
  const stand = await leseRenderStatus(dateiname)
  if (stand.status !== 'fertig') return null
  return fs.readFile(renderDateiPfad(dateiname))
}

export type RenderProgressOpts = {
  onProgress?: (p: RenderFortschritt) => void
}

export async function starteMoatShortRender(
  props: MoatShortProps,
  opts?: RenderProgressOpts,
): Promise<{ dateiname: string }> {
  await stelleTracksSicher()
  const fertig = normalisiereRenderProps(props)
  return starteRender({
    composition: 'MoatShort',
    props: fertig,
    ticker: fertig.ticker,
    longform: false,
    onProgress: opts?.onProgress,
  })
}

export async function starteStockRaceRender(
  props: StockRaceProps,
  opts?: RenderProgressOpts,
): Promise<{ dateiname: string }> {
  const fertig: StockRaceProps = {
    ...props,
    musicSrc: musikPfadOk(props.musicSrc),
  }
  return starteRender({
    composition: 'StockRace',
    props: fertig,
    ticker: `${props.tickerA}VS${props.tickerB}`,
    longform: false,
    onProgress: opts?.onProgress,
  })
}

export async function starteAktienAnalyseRender(
  props: AktienAnalyseProps,
  opts?: RenderProgressOpts,
): Promise<{ dateiname: string }> {
  return starteRender({
    composition: 'AktienAnalyseStudio',
    props,
    ticker: props.ticker,
    longform: true,
    suffix: 'LF',
    onProgress: opts?.onProgress,
  })
}

async function starteEarningsAudioServer(projectDir: string): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server = http.createServer(async (req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url ?? '/').split('?')[0]!)
      const rel = urlPath.replace(/^\/+/, '')
      if (rel.includes('..') || !rel.startsWith('audio/')) {
        res.writeHead(404)
        res.end('Not found')
        return
      }
      const abs = path.join(projectDir, rel)
      const stat = await fs.stat(abs)
      const range = req.headers.range
      if (range) {
        const m = /bytes=(\d+)-(\d*)/.exec(range)
        const start = m ? Number(m[1]) : 0
        const end = m && m[2] ? Number(m[2]) : stat.size - 1
        const fh = await fs.open(abs, 'r')
        try {
          const chunk = Buffer.allocUnsafe(end - start + 1)
          await fh.read(chunk, 0, chunk.length, start)
          res.writeHead(206, {
            'Content-Type': 'audio/mpeg',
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
        'Content-Type': 'audio/mpeg',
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

async function ladeKapitelAudioFuerLambdaHoch<
  T extends { ticker?: string; tickerA?: string; tickerB?: string; chapters: { audioPath?: string | null }[] },
>(plan: T, projectDir: string): Promise<{ chapters: T['chapters']; cleanup: () => Promise<void> }> {
  const sb = createSupabaseAdmin()
  const bucket = 'youtube-longform'
  const stempel = Date.now()
  const tag = (plan.ticker || `${plan.tickerA ?? ''}vs${plan.tickerB ?? ''}` || 'video').replace(/[^A-Z0-9]/gi, '').toUpperCase()
  const hochgeladenePfade: string[] = []

  const chapters = await Promise.all(
    plan.chapters.map(async (ch) => {
      const roh = ch.audioPath
      if (!roh || /^(https?:|blob:|data:)/i.test(roh)) return ch
      const rel = roh.replace(/^\/+/, '').replace(/\\/g, '/')
      if (rel.includes('..') || !rel.startsWith('audio/')) return ch
      const abs = path.join(projectDir, rel)
      const buf = await fs.readFile(abs)
      const storagePath = `lambda-tmp/${stempel}-${tag}/${rel}`
      const { error: upErr } = await sb.storage.from(bucket).upload(storagePath, buf, {
        contentType: 'audio/mpeg',
        upsert: true,
      })
      if (upErr) throw new Error(`Lambda-Audio-Upload fehlgeschlagen (${rel}): ${upErr.message}`)
      hochgeladenePfade.push(storagePath)
      const { data: signed, error: signErr } = await sb.storage.from(bucket).createSignedUrl(storagePath, 7200)
      if (signErr || !signed?.signedUrl) {
        throw new Error(`Lambda-Audio-URL fehlgeschlagen (${rel}): ${signErr?.message || 'keine URL'}`)
      }
      return { ...ch, audioPath: signed.signedUrl }
    }),
  )

  return {
    chapters,
    cleanup: async () => {
      if (!hochgeladenePfade.length) return
      await sb.storage.from(bucket).remove(hochgeladenePfade).catch(() => undefined)
    },
  }
}

async function starteKapitelPlanRender<
  T extends {
    ticker?: string
    tickerA?: string
    tickerB?: string
    backgroundMusicSrc?: string | null
    musicTracks?: Partial<Record<string, { trackId: string; stimmung: string; pfad: string; url?: string }>>
    chapters: { audioPath?: string | null }[]
  },
>(opts: {
  plan: T
  projectDir: string
  composition: string
  ticker: string
  suffix: 'QE' | 'DL'
  onProgress?: (p: RenderFortschritt) => void
}): Promise<{ dateiname: string }> {
  const normalisierteMusicTracks = opts.plan.musicTracks
    ? Object.fromEntries(
        Object.entries(opts.plan.musicTracks).map(([k, entry]) => [
          k,
          entry ? { ...entry, url: musikQuelleOk(entry.url) ?? undefined } : entry,
        ]),
      )
    : undefined

  const nutzeLambda = istRemotionLambdaBereit({ longform: true })
  if (nutzeLambda) {
    const uploaded = await ladeKapitelAudioFuerLambdaHoch(opts.plan, opts.projectDir)
    const renderPlan = {
      ...opts.plan,
      backgroundMusicSrc: musikQuelleOk(opts.plan.backgroundMusicSrc),
      ...(normalisierteMusicTracks ? { musicTracks: normalisierteMusicTracks } : {}),
      chapters: uploaded.chapters,
    }
    try {
      return await starteRender({
        composition: opts.composition,
        props: renderPlan,
        ticker: opts.ticker,
        longform: true,
        suffix: opts.suffix,
        onProgress: opts.onProgress,
        onFinish: uploaded.cleanup,
      })
    } catch (err) {
      await uploaded.cleanup().catch(() => undefined)
      throw err
    }
  }

  const srv = await starteEarningsAudioServer(opts.projectDir)
  const renderPlan = {
    ...opts.plan,
    backgroundMusicSrc: musikQuelleOk(opts.plan.backgroundMusicSrc),
    ...(normalisierteMusicTracks ? { musicTracks: normalisierteMusicTracks } : {}),
    chapters: opts.plan.chapters.map((ch) => ({
      ...ch,
      audioPath:
        ch.audioPath && !/^(https?:|blob:|data:)/i.test(ch.audioPath)
          ? `${srv.baseUrl}/${ch.audioPath.replace(/^\/+/, '')}`
          : ch.audioPath,
    })),
  }

  try {
    return await starteRender({
      composition: opts.composition,
      props: renderPlan,
      ticker: opts.ticker,
      longform: true,
      suffix: opts.suffix,
      onProgress: opts.onProgress,
      onFinish: srv.close,
    })
  } catch (err) {
    await srv.close().catch(() => undefined)
    throw err
  }
}

export async function starteQuarterlyEarningsRender(
  plan: EarningsVideoPlan,
  projectDir: string,
  opts?: RenderProgressOpts,
): Promise<{ dateiname: string }> {
  return starteKapitelPlanRender({
    plan,
    projectDir,
    composition: 'QuarterlyEarnings',
    ticker: plan.ticker,
    suffix: 'QE',
    onProgress: opts?.onProgress,
  })
}

export async function starteStockDuelRender(
  plan: DuelVideoPlan,
  projectDir: string,
  opts?: RenderProgressOpts,
): Promise<{ dateiname: string }> {
  return starteKapitelPlanRender({
    plan,
    projectDir,
    composition: 'StockDuel',
    ticker: `${plan.tickerA}VS${plan.tickerB}`,
    suffix: 'DL',
    onProgress: opts?.onProgress,
  })
}

async function starteRender(opts: {
  composition: string
  props: unknown
  ticker: string
  longform: boolean
  suffix?: 'LF' | 'QE' | 'DL'
  onProgress?: (p: RenderFortschritt) => void
  onFinish?: () => Promise<void>
}): Promise<{ dateiname: string }> {
  const ticker = opts.ticker.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 16) || 'SHORT'
  const stempel = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
  const tag = opts.suffix ? `-${opts.suffix}` : opts.longform ? '-LF' : ''
  const dateiname = `${ticker}${tag}-${stempel}.mp4`
  const ziel = renderDateiPfad(dateiname)
  const propsDatei = path.join(os.tmpdir(), `${opts.composition}-${ticker}-${stempel}.json`)
  const logDatei = path.join(MOAT_SHORT_OUT_ORDNER, `.${dateiname}.log`)
  const gestartet = Date.now()

  await fs.mkdir(MOAT_SHORT_OUT_ORDNER, { recursive: true })
  await schreibeJob({ status: 'laeuft', dateiname, gestartet })

  const nutzeLambda = istRemotionLambdaBereit({ longform: opts.longform }) && !hatLokaleUrlsInProps(opts.props)
  if (nutzeLambda) {
    void (async () => {
      let letzterProgress: RenderFortschritt | null = null
      let letzterJobWriteMs = 0
      try {
        const res = await rendereAufRemotionLambda({
          composition: opts.composition,
          props: opts.props as Record<string, unknown>,
          zielPfad: ziel,
          onProgress: (p) => {
            const phasenWechsel =
              letzterProgress?.phase !== p.phase || (p.prozent === 100 && letzterProgress?.prozent !== 100)
            letzterProgress = p
            try {
              opts.onProgress?.(p)
            } catch {
              /* Callback darf Render nie abbrechen */
            }
            const jetzt = Date.now()
            if (phasenWechsel || jetzt - letzterJobWriteMs >= 2000) {
              letzterJobWriteMs = jetzt
              void schreibeJob({
                status: 'laeuft',
                dateiname,
                gestartet,
                phase: p.phase,
                prozent: p.prozent,
                gerendertFrames: p.gerendertFrames,
                gesamtFrames: p.gesamtFrames,
                restSekunden: p.restSekunden,
              }).catch(() => undefined)
            }
          },
        })
        await fs
          .writeFile(
            logDatei,
            `Remotion Lambda Render abgeschlossen: ${res.renderId}${res.costDisplay ? ` (${res.costDisplay})` : ''}\n`,
            'utf8',
          )
          .catch(() => undefined)
        if (existsSync(ziel)) {
          await schreibeJob({ status: 'fertig', dateiname, gestartet })
        } else {
          await schreibeJob({
            status: 'fehler',
            dateiname,
            gestartet,
            fehler: 'Remotion Lambda Download lieferte keine MP4-Datei.',
          })
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        await fs.writeFile(logDatei, msg, 'utf8').catch(() => undefined)
        await schreibeJob({ status: 'fehler', dateiname, gestartet, fehler: msg })
      } finally {
        await opts.onFinish?.().catch(() => undefined)
        schreibKetten.delete(dateiname)
      }
    })()
    return { dateiname }
  }

  await fs.writeFile(propsDatei, JSON.stringify(opts.props), 'utf8')
  const port = await freierPort()

  const ramGb = os.totalmem() / 1024 ** 3
  const concurrencyFlag = ramGb <= 10 ? '--concurrency=3' : '--concurrency=50%'

  const kind = spawn(
    process.execPath,
    [
      remotionCli(),
      'render',
      path.join(process.cwd(), 'remotion', 'index.ts'),
      opts.composition,
      ziel,
      `--props=${propsDatei}`,
      `--port=${port}`,
      '--overwrite',
      '--image-format=jpeg',
      '--jpeg-quality=92',
      '--x264-preset=veryfast',
      '--hardware-acceleration=if-possible',
      ...(opts.longform ? [concurrencyFlag, '--timeout=120000'] : []),
    ],
    { cwd: process.cwd(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
  )

  let log = ''
  let letzterProgress: RenderFortschritt | null = null
  let letzterJobWriteMs = 0
  const anhaengen = (d: Buffer) => {
    const chunk = d.toString()
    log = (log + chunk).slice(-8000)
    const p = parseRemotionProgressChunk(chunk, letzterProgress, gestartet)
    if (!p) return
    const phasenWechsel = letzterProgress?.phase !== p.phase || (p.prozent === 100 && letzterProgress?.prozent !== 100)
    letzterProgress = p
    try {
      opts.onProgress?.(p)
    } catch {
      /* Callback darf Render nie abbrechen */
    }
    const jetzt = Date.now()
    if (phasenWechsel || jetzt - letzterJobWriteMs >= 2500) {
      letzterJobWriteMs = jetzt
      void schreibeJob({
        status: 'laeuft',
        dateiname,
        gestartet,
        phase: p.phase,
        prozent: p.prozent,
        gerendertFrames: p.gerendertFrames,
        gesamtFrames: p.gesamtFrames,
        restSekunden: p.restSekunden,
      }).catch(() => undefined)
    }
  }
  kind.stdout?.on('data', anhaengen)
  kind.stderr?.on('data', anhaengen)

  kind.on('error', (e) => {
    void opts.onFinish?.().catch(() => undefined)
    void schreibeJob({ status: 'fehler', dateiname, gestartet, fehler: e.message }).finally(() => {
      schreibKetten.delete(dateiname)
    })
    void fs.writeFile(logDatei, log || e.message, 'utf8').catch(() => undefined)
    void fs.rm(propsDatei, { force: true }).catch(() => undefined)
  })

  kind.on('close', (code) => {
    void (async () => {
      await opts.onFinish?.().catch(() => undefined)
      await fs.writeFile(logDatei, log, 'utf8').catch(() => undefined)
      await fs.rm(propsDatei, { force: true }).catch(() => undefined)
      try {
        if (code === 0 && existsSync(ziel)) {
          await schreibeJob({ status: 'fertig', dateiname, gestartet })
          return
        }
        await schreibeJob({
          status: 'fehler',
          dateiname,
          gestartet,
          fehler: (log.trim().slice(-600) || `Remotion endete mit Code ${code}.`).replace(/\s+/g, ' '),
        })
      } finally {
        schreibKetten.delete(dateiname)
      }
    })()
  })

  return { dateiname }
}

export async function rendereMoatShort(
  props: MoatShortProps,
  opts?: RenderProgressOpts,
): Promise<{ dateiname: string; ziel: string }> {
  const { dateiname } = await starteMoatShortRender(props, opts)
  for (;;) {
    const stand = await leseRenderStatus(dateiname)
    if (stand.status === 'fertig') return { dateiname, ziel: renderDateiPfad(dateiname) }
    if (stand.status === 'fehler') throw new Error(stand.fehler)
    await new Promise((r) => setTimeout(r, 1500))
  }
}

export async function rendereStockRace(
  props: StockRaceProps,
  opts?: RenderProgressOpts,
): Promise<{ dateiname: string; ziel: string }> {
  const { dateiname } = await starteStockRaceRender(props, opts)
  for (;;) {
    const stand = await leseRenderStatus(dateiname)
    if (stand.status === 'fertig') return { dateiname, ziel: renderDateiPfad(dateiname) }
    if (stand.status === 'fehler') throw new Error(stand.fehler)
    await new Promise((r) => setTimeout(r, 1500))
  }
}

export async function rendereAktienAnalyse(
  props: AktienAnalyseProps,
  opts?: RenderProgressOpts,
): Promise<{ dateiname: string; ziel: string }> {
  const { dateiname } = await starteAktienAnalyseRender(props, opts)
  for (;;) {
    const stand = await leseRenderStatus(dateiname)
    if (stand.status === 'fertig') return { dateiname, ziel: renderDateiPfad(dateiname) }
    if (stand.status === 'fehler') throw new Error(stand.fehler)
    await new Promise((r) => setTimeout(r, 2500))
  }
}
