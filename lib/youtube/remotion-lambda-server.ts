/**
 * Cloud-Rendering über Remotion Lambda (AWS) für schnelle 15-Minuten-Videos (~1–2 Min statt >90 Min lokal).
 * Nutzt ausschließlich `@remotion/lambda-client` (kein Bundler/Chromium), damit es auch auf Vercel Serverless läuft.
 */
import { createHash, createHmac } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import {
  getRenderProgress,
  presignUrl,
  renderMediaOnLambda,
  type AwsRegion,
  type RenderProgress,
} from '@remotion/lambda-client'
import type { RenderFortschritt, RenderPhase } from '@/lib/youtube/render-progress'

export type RemotionRenderEngine = 'lambda' | 'local' | 'auto'

export type RemotionLambdaConfig = {
  engine: RemotionRenderEngine
  region: AwsRegion
  accessKeyId: string
  secretAccessKey: string
  functionName: string
  serveUrl: string
  framesPerLambda: number | null
  concurrency: number
  concurrencyPerLambda: number
  allowShorts: boolean
}

export type LambdaRenderTokenParts = {
  renderId: string
  bucketName: string
  dateiname: string
}

export type LambdaRenderStand =
  | {
      ok: true
      status: 'laeuft'
      dateiname: string
      sekunden: number
      phase?: RenderPhase
      prozent?: number
      gerendertFrames?: number | null
      gesamtFrames?: number | null
      restSekunden?: number | null
    }
  | { ok: true; status: 'fertig'; dateiname: string }
  | { ok: false; status: 'fehler'; fehler: string }

export function leseRemotionLambdaConfig(): RemotionLambdaConfig {
  const rawEngine = (process.env.REMOTION_RENDER_ENGINE || 'auto').trim().toLowerCase()
  const engine: RemotionRenderEngine =
    rawEngine === 'lambda' || rawEngine === 'local' ? rawEngine : 'auto'
  const region = ((process.env.REMOTION_AWS_REGION || 'eu-central-1').trim() || 'eu-central-1') as AwsRegion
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
  const functionName = (process.env.REMOTION_LAMBDA_FUNCTION_NAME || '').trim()
  const serveUrl = (process.env.REMOTION_LAMBDA_SERVE_URL || '').trim()
  const rawFpl = Number(process.env.REMOTION_LAMBDA_FRAMES_PER_LAMBDA || '')
  const framesPerLambda = Number.isFinite(rawFpl) && rawFpl > 0 ? Math.round(rawFpl) : null
  const rawConc = Number(process.env.REMOTION_LAMBDA_CONCURRENCY || '')
  const concurrency = Number.isFinite(rawConc) && rawConc >= 1 ? Math.round(rawConc) : 8
  const rawCpl = Number(process.env.REMOTION_LAMBDA_CONCURRENCY_PER_LAMBDA || '')
  const concurrencyPerLambda = Number.isFinite(rawCpl) && rawCpl >= 1 ? Math.round(rawCpl) : 1
  const allowShorts = process.env.REMOTION_LAMBDA_SHORTS === '1'

  return {
    engine,
    region,
    accessKeyId,
    secretAccessKey,
    functionName,
    serveUrl,
    framesPerLambda,
    concurrency,
    concurrencyPerLambda,
    allowShorts,
  }
}

export function istRemotionLambdaBereit(opts: { longform: boolean }): boolean {
  const cfg = leseRemotionLambdaConfig()
  if (cfg.engine === 'local') return false
  if (!opts.longform && !cfg.allowShorts && cfg.engine !== 'lambda') return false
  return Boolean(cfg.accessKeyId && cfg.secretAccessKey && cfg.functionName && cfg.serveUrl)
}

export function hatLokaleUrlsInProps(props: unknown): boolean {
  try {
    const serialized = JSON.stringify(props)
    return /https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?/i.test(serialized)
  } catch {
    return false
  }
}

function stelleAwsCredentialsInEnv(cfg: RemotionLambdaConfig): void {
  if (cfg.accessKeyId && !process.env.REMOTION_AWS_ACCESS_KEY_ID) {
    process.env.REMOTION_AWS_ACCESS_KEY_ID = cfg.accessKeyId
  }
  if (cfg.secretAccessKey && !process.env.REMOTION_AWS_SECRET_ACCESS_KEY) {
    process.env.REMOTION_AWS_SECRET_ACCESS_KEY = cfg.secretAccessKey
  }
}

function requireLambdaConfig(): RemotionLambdaConfig {
  const cfg = leseRemotionLambdaConfig()
  if (!cfg.accessKeyId || !cfg.secretAccessKey || !cfg.functionName || !cfg.serveUrl) {
    throw new Error(
      'Remotion Lambda ist nicht vollständig konfiguriert (REMOTION_AWS_ACCESS_KEY_ID, REMOTION_AWS_SECRET_ACCESS_KEY, REMOTION_LAMBDA_FUNCTION_NAME, REMOTION_LAMBDA_SERVE_URL).',
    )
  }
  stelleAwsCredentialsInEnv(cfg)
  return cfg
}

export function parseLambdaRenderToken(token: string): LambdaRenderTokenParts | null {
  const trimmed = String(token || '').trim()
  if (!trimmed.startsWith('LAMBDA--')) return null
  const teile = trimmed.split('--')
  if (teile.length < 4) return null
  const renderId = teile[1]?.trim() || ''
  const bucketName = teile[2]?.trim() || ''
  const dateiname = teile.slice(3).join('--').trim()
  if (!renderId || !bucketName || !dateiname) return null
  return { renderId, bucketName, dateiname }
}

function mapProgress(progress: RenderProgress, fallbackStartMs: number): RenderFortschritt {
  const startMs = progress.renderMetadata?.startedDate ?? fallbackStartMs
  const verstrichenSekunden = Math.max(0, Math.floor((Date.now() - startMs) / 1000))
  const gesamtFrames =
    progress.renderMetadata?.type === 'video'
      ? Math.max(1, progress.renderMetadata.frameRange[1] - progress.renderMetadata.frameRange[0] + 1)
      : null
  const encodingAktiv = progress.encodingStatus != null
  const phase: RenderPhase = encodingAktiv ? 'encoding' : 'rendering'
  const overall = Math.max(0, Math.min(1, progress.overallProgress || 0))
  const prozent = Math.round(overall * 100)
  const gerendertFrames = encodingAktiv
    ? progress.encodingStatus?.combinedFrames ?? progress.framesRendered
    : progress.framesRendered
  const restSekunden = progress.done
    ? 0
    : overall > 0.03 && overall < 1 && verstrichenSekunden >= 4
      ? Math.max(0, Math.round(verstrichenSekunden / overall - verstrichenSekunden))
      : null

  return {
    phase,
    prozent,
    gerendertFrames,
    gesamtFrames,
    restSekunden,
    verstrichenSekunden,
  }
}

function awsUriEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest()
}

function sha256Hex(data: string): string {
  return createHash('sha256').update(data, 'utf8').digest('hex')
}

function sanitizeDownloadFilename(name: string): string {
  const base = path.basename(String(name || 'video.mp4')).replace(/[^A-Za-z0-9._-]/g, '_')
  const cleaned = base.replace(/^_+/, '') || 'video.mp4'
  return cleaned.toLowerCase().endsWith('.mp4') ? cleaned : `${cleaned}.mp4`
}

/**
 * Erzeugt eine AWS4-HMAC-SHA256 signierte S3-Download-URL mit erzwungenem
 * `Content-Disposition: attachment` und `Content-Type: video/mp4` (ohne zusätzliche AWS-SDK-Abhängigkeit).
 */
export function signiereS3DownloadUrl(opts: {
  region: string
  bucketName: string
  objectKey: string
  accessKeyId: string
  secretAccessKey: string
  dateiname: string
  expiresInSeconds?: number
  now?: Date
}): string {
  const region = opts.region.trim()
  const bucket = opts.bucketName.trim()
  const key = opts.objectKey.replace(/^\/+/, '')
  const safeName = sanitizeDownloadFilename(opts.dateiname)
  const expires = Math.max(60, Math.min(7 * 86400, Math.round(opts.expiresInSeconds ?? 3600)))
  const now = opts.now ?? new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  const dateStamp = amzDate.slice(0, 8)
  const host = `${bucket}.s3.${region}.amazonaws.com`
  const canonicalUri = `/${key.split('/').map(awsUriEncode).join('/')}`
  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`

  const params: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${opts.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expires)],
    ['X-Amz-SignedHeaders', 'host'],
    ['response-content-disposition', `attachment; filename="${safeName}"`],
    ['response-content-type', 'video/mp4'],
  ]
  const canonicalQuery = params
    .map(([k, v]) => [awsUriEncode(k), awsUriEncode(v)] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&')

  const canonicalHeaders = `host:${host}\n`
  const canonicalRequest = [
    'GET',
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n')

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n')

  const kDate = hmacSha256(`AWS4${opts.secretAccessKey}`, dateStamp)
  const kRegion = hmacSha256(kDate, region)
  const kService = hmacSha256(kRegion, 's3')
  const kSigning = hmacSha256(kService, 'aws4_request')
  const signature = createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex')

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`
}

async function rufeLambdaRenderAuf(
  cfg: RemotionLambdaConfig,
  opts: { composition: string; props: Record<string, unknown>; outName: string },
) {
  return renderMediaOnLambda({
    region: cfg.region,
    functionName: cfg.functionName,
    serveUrl: cfg.serveUrl,
    composition: opts.composition,
    inputProps: opts.props,
    codec: 'h264',
    imageFormat: 'jpeg',
    jpegQuality: 92,
    x264Preset: 'veryfast',
    privacy: 'private',
    outName: opts.outName,
    downloadBehavior: { type: 'download', fileName: sanitizeDownloadFilename(opts.outName) },
    maxRetries: 2,
    timeoutInMilliseconds: 900_000,
    concurrencyPerLambda: cfg.concurrencyPerLambda,
    ...(cfg.framesPerLambda ? { framesPerLambda: cfg.framesPerLambda } : { concurrency: cfg.concurrency }),
  })
}

export async function starteLambdaRenderJob(opts: {
  composition: string
  props: Record<string, unknown>
  dateiname: string
}): Promise<{ token: string; renderId: string; bucketName: string }> {
  const cfg = requireLambdaConfig()
  const { renderId, bucketName } = await rufeLambdaRenderAuf(cfg, {
    composition: opts.composition,
    props: opts.props,
    outName: opts.dateiname,
  })
  return {
    token: `LAMBDA--${renderId}--${bucketName}--${opts.dateiname}`,
    renderId,
    bucketName,
  }
}

export async function leseLambdaRenderStatus(token: string): Promise<LambdaRenderStand> {
  const parsed = parseLambdaRenderToken(token)
  if (!parsed) return { ok: false, status: 'fehler', fehler: 'Ungültiges Lambda-Render-Token.' }
  const cfg = requireLambdaConfig()
  const progress = await getRenderProgress({
    renderId: parsed.renderId,
    bucketName: parsed.bucketName,
    functionName: cfg.functionName,
    region: cfg.region,
  })
  if (progress.fatalErrorEncountered) {
    const msg = progress.errors.map((e) => e.message).filter(Boolean).join(' | ') || 'Unbekannter Lambda-Renderfehler.'
    return { ok: false, status: 'fehler', fehler: msg }
  }
  if (progress.done) {
    return { ok: true, status: 'fertig', dateiname: token }
  }
  const p = mapProgress(progress, Date.now())
  return {
    ok: true,
    status: 'laeuft',
    dateiname: token,
    sekunden: p.verstrichenSekunden,
    phase: p.phase,
    prozent: p.prozent,
    gerendertFrames: p.gerendertFrames,
    gesamtFrames: p.gesamtFrames,
    restSekunden: p.restSekunden,
  }
}

export async function holeLambdaDownloadUrl(token: string): Promise<{ url: string; dateiname: string }> {
  const parsed = parseLambdaRenderToken(token)
  if (!parsed) throw new Error('Ungültiges Lambda-Render-Token.')
  const cfg = requireLambdaConfig()
  const progress = await getRenderProgress({
    renderId: parsed.renderId,
    bucketName: parsed.bucketName,
    functionName: cfg.functionName,
    region: cfg.region,
  })
  if (!progress.done || !progress.outKey) {
    throw new Error('Render ist noch nicht abgeschlossen.')
  }
  const url = signiereS3DownloadUrl({
    region: cfg.region,
    bucketName: progress.outBucket || parsed.bucketName,
    objectKey: progress.outKey,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    dateiname: parsed.dateiname,
    expiresInSeconds: 3600,
  })
  return { url, dateiname: sanitizeDownloadFilename(parsed.dateiname) }
}

async function ladePresignedDateiHerunter(url: string, zielPfad: string): Promise<void> {
  await fs.mkdir(path.dirname(zielPfad), { recursive: true })
  const resp = await fetch(url)
  if (!resp.ok) {
    throw new Error(`Lambda-MP4 Download fehlgeschlagen (HTTP ${resp.status}).`)
  }
  if (resp.body) {
    await pipeline(
      Readable.fromWeb(resp.body as unknown as import('node:stream/web').ReadableStream),
      createWriteStream(zielPfad),
    )
    return
  }
  const buf = Buffer.from(await resp.arrayBuffer())
  await fs.writeFile(zielPfad, buf)
}

export async function rendereAufRemotionLambda(opts: {
  composition: string
  props: Record<string, unknown>
  zielPfad: string
  onProgress?: (p: RenderFortschritt) => void
}): Promise<{ costDisplay: string | null; renderId: string }> {
  const cfg = requireLambdaConfig()
  const gestartetMs = Date.now()
  await fs.mkdir(path.dirname(opts.zielPfad), { recursive: true })

  const { renderId, bucketName } = await rufeLambdaRenderAuf(cfg, {
    composition: opts.composition,
    props: opts.props,
    outName: path.basename(opts.zielPfad),
  })

  let costDisplay: string | null = null
  let outKey: string | null = null
  let outBucket: string = bucketName

  for (;;) {
    const progress = await getRenderProgress({
      renderId,
      bucketName,
      functionName: cfg.functionName,
      region: cfg.region,
    })

    if (progress.fatalErrorEncountered) {
      const msg = progress.errors.map((e) => e.message).filter(Boolean).join(' | ') || 'Unbekannter Lambda-Renderfehler.'
      throw new Error(`Remotion Lambda fehlgeschlagen: ${msg}`)
    }

    const mapped = mapProgress(progress, gestartetMs)
    try {
      opts.onProgress?.(mapped)
    } catch {
      /* Callback darf Render nie abbrechen */
    }

    if (progress.done) {
      costDisplay = progress.costs?.displayCost ?? null
      outKey = progress.outKey
      outBucket = progress.outBucket || bucketName
      break
    }

    await new Promise((r) => setTimeout(r, 2000))
  }

  if (!outKey) {
    throw new Error('Remotion Lambda hat keine Ausgabedatei in S3 hinterlegt.')
  }
  const signedUrl = await presignUrl({
    region: cfg.region,
    bucketName: outBucket,
    objectKey: outKey,
    expiresInSeconds: 3600,
  })
  await ladePresignedDateiHerunter(signedUrl, opts.zielPfad)

  return { costDisplay, renderId }
}
