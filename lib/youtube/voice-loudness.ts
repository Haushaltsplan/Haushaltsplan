/**
 * Deterministische ITU-R BS.1770-4 Clean-Voice Loudness-Messung und -Normalisierung.
 * Isomorph (kein `server-only`) — läuft identisch in Node/FFmpeg-Server-Pipelines und im Browser-Web-Renderer.
 * Zielkorridor für YouTube: -14 LUFS bis -16 LUFS (Standardziel -15.0 LUFS, Peak-Ceiling -1.5 dBFS).
 */

export const VOICE_TARGET_LUFS = -15.0
export const VOICE_MAX_PEAK_DBFS = -1.5
export const VOICE_LUFS_TOLERANCE_DB = 0.5
export const VOICE_MAX_GAIN_BOOST_DB = 12.0
export const VOICE_MAX_GAIN_CUT_DB = -12.0

type BiquadCoeffs = {
  b0: number
  b1: number
  b2: number
  a1: number
  a2: number
}

export type VoiceLoudnessMeasurement = {
  lufs: number | null
  peakLinear: number
  peakDb: number
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

/**
 * Berechnet ITU-R BS.1770-4 K-Weighting Biquad-Koeffizienten (Stage 1 High-Shelf + Stage 2 RLB High-Pass)
 * via Bilinear-Transformation für beliebige Abtastraten (z. B. 24000, 44100, 48000 Hz).
 */
function buildKWeightingStages(sampleRate: number): { stage1: BiquadCoeffs; stage2: BiquadCoeffs } {
  const fs = Math.max(8000, sampleRate)

  // Stage 1: Acoustic Head Model Pre-Filter (High-Shelf)
  const f0Shelf = 1681.974450955533
  const gShelf = 3.999843853973347
  const qShelf = 0.7071752369554196
  const k1 = Math.tan((Math.PI * f0Shelf) / fs)
  const vh = Math.pow(10, gShelf / 20)
  const vb = Math.pow(vh, 0.4996667741545416)
  const a0_1 = 1 + k1 / qShelf + k1 * k1
  const stage1: BiquadCoeffs = {
    b0: (vh + (vb * k1) / qShelf + k1 * k1) / a0_1,
    b1: (2 * (k1 * k1 - vh)) / a0_1,
    b2: (vh - (vb * k1) / qShelf + k1 * k1) / a0_1,
    a1: (2 * (k1 * k1 - 1)) / a0_1,
    a2: (1 - k1 / qShelf + k1 * k1) / a0_1,
  }

  // Stage 2: Revised Low-Frequency B-Curve (RLB High-Pass)
  const f0Hp = 38.13547087602444
  const qHp = 0.5003270373238773
  const k2 = Math.tan((Math.PI * f0Hp) / fs)
  const a0_2 = 1 + k2 / qHp + k2 * k2
  const stage2: BiquadCoeffs = {
    b0: 1 / a0_2,
    b1: -2 / a0_2,
    b2: 1 / a0_2,
    a1: (2 * (k2 * k2 - 1)) / a0_2,
    a2: (1 - k2 / qHp + k2 * k2) / a0_2,
  }

  return { stage1, stage2 }
}

function applyBiquadToFloat32(input: Float32Array, c: BiquadCoeffs, out: Float32Array): void {
  let x1 = 0
  let x2 = 0
  let y1 = 0
  let y2 = 0
  const { b0, b1, b2, a1, a2 } = c
  for (let i = 0; i < input.length; i++) {
    const x0 = input[i] ?? 0
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    out[i] = y0
    x2 = x1
    x1 = x0
    y2 = y1
    y1 = y0
  }
}

function computeClipBlockEnergies(
  channels: readonly Float32Array[],
  sampleRate: number,
): { blockPowers: number[]; peakLinear: number } {
  const numChannels = channels.length
  if (numChannels === 0) return { blockPowers: [], peakLinear: 0 }
  const length = channels[0]?.length ?? 0
  if (length === 0) return { blockPowers: [], peakLinear: 0 }

  let peakLinear = 0
  for (let c = 0; c < numChannels; c++) {
    const ch = channels[c]!
    const n = Math.min(length, ch.length)
    for (let i = 0; i < n; i++) {
      const abs = Math.abs(ch[i] ?? 0)
      if (abs > peakLinear) peakLinear = abs
    }
  }

  const { stage1, stage2 } = buildKWeightingStages(sampleRate)
  const filtered: Float32Array[] = []
  const scratch = new Float32Array(length)
  for (let c = 0; c < numChannels; c++) {
    const ch = channels[c]!
    const s1 = scratch
    applyBiquadToFloat32(ch, stage1, s1)
    const s2 = new Float32Array(length)
    applyBiquadToFloat32(s1, stage2, s2)
    filtered.push(s2)
  }

  // ITU-R BS.1770-4 channel weight: 1.0 for Mono/L/R/C (channels <= 3)
  const channelWeight = (c: number) => (c >= 3 && c <= 4 ? 1.41 : 1.0)

  // Prefix sums of squared filtered samples per channel for O(1) 400ms block power queries
  const windowSamples = Math.max(1, Math.round(0.4 * sampleRate))
  const hopSamples = Math.max(1, Math.round(0.1 * sampleRate))
  const blockPowers: number[] = []

  const sumSqPerSample = new Float64Array(length + 1)
  for (let i = 0; i < length; i++) {
    let weightedSq = 0
    for (let c = 0; c < numChannels; c++) {
      const v = filtered[c]![i] ?? 0
      weightedSq += channelWeight(c) * v * v
    }
    sumSqPerSample[i + 1] = sumSqPerSample[i]! + weightedSq
  }

  if (length <= windowSamples) {
    const meanPower = sumSqPerSample[length]! / length
    blockPowers.push(meanPower)
    return { blockPowers, peakLinear }
  }

  for (let start = 0; start + windowSamples <= length; start += hopSamples) {
    const power = (sumSqPerSample[start + windowSamples]! - sumSqPerSample[start]!) / windowSamples
    blockPowers.push(power)
  }

  // Tail block if remaining audio >= 100ms
  const lastEnd = (blockPowers.length - 1) * hopSamples + windowSamples
  if (length - lastEnd >= hopSamples) {
    const start = length - windowSamples
    const power = (sumSqPerSample[length]! - sumSqPerSample[start]!) / windowSamples
    blockPowers.push(power)
  }

  return { blockPowers, peakLinear }
}

function integratedLufsFromBlockPowers(blockPowers: readonly number[]): number | null {
  if (!blockPowers.length) return null

  const absThreshold = Math.pow(10, (-70.0 + 0.691) / 10)
  let absSum = 0
  let absCount = 0
  for (let i = 0; i < blockPowers.length; i++) {
    const p = blockPowers[i]!
    if (p > absThreshold) {
      absSum += p
      absCount += 1
    }
  }
  if (absCount === 0 || absSum <= 0) return null

  const ungatedPower = absSum / absCount
  const ungatedLufs = -0.691 + 10 * Math.log10(ungatedPower)
  const relThreshold = Math.pow(10, (ungatedLufs - 10.0 + 0.691) / 10)

  let relSum = 0
  let relCount = 0
  for (let i = 0; i < blockPowers.length; i++) {
    const p = blockPowers[i]!
    if (p > absThreshold && p > relThreshold) {
      relSum += p
      relCount += 1
    }
  }
  if (relCount === 0 || relSum <= 0) {
    return Number(ungatedLufs.toFixed(2))
  }

  const gatedPower = relSum / relCount
  return Number((-0.691 + 10 * Math.log10(gatedPower)).toFixed(2))
}

export function measureIntegratedLufs(
  channels: readonly Float32Array[],
  sampleRate: number,
): VoiceLoudnessMeasurement {
  const { blockPowers, peakLinear } = computeClipBlockEnergies(channels, sampleRate)
  const lufs = integratedLufsFromBlockPowers(blockPowers)
  const peakDb = peakLinear > 1e-9 ? Number((20 * Math.log10(peakLinear)).toFixed(2)) : -96
  return { lufs, peakLinear, peakDb }
}

export function computeVoiceNormalizationGainDb(
  measurement: { lufs: number | null; peakDb: number },
  opts?: { targetLufs?: number; maxPeakDb?: number; allowSoftLimiter?: boolean },
): {
  gainDb: number
  gainLinear: number
  needsNormalization: boolean
  needsPeakLimiter: boolean
} {
  const targetLufs = opts?.targetLufs ?? VOICE_TARGET_LUFS
  const maxPeakDb = opts?.maxPeakDb ?? VOICE_MAX_PEAK_DBFS
  const allowSoftLimiter = opts?.allowSoftLimiter ?? true

  if (measurement.lufs == null || !Number.isFinite(measurement.lufs)) {
    const needsLimiter = measurement.peakDb > maxPeakDb + 0.1
    const cutDb = needsLimiter ? Math.max(VOICE_MAX_GAIN_CUT_DB, maxPeakDb - measurement.peakDb) : 0
    return {
      gainDb: Number(cutDb.toFixed(2)),
      gainLinear: Math.pow(10, cutDb / 20),
      needsNormalization: needsLimiter,
      needsPeakLimiter: false,
    }
  }

  let gainDb = clamp(targetLufs - measurement.lufs, VOICE_MAX_GAIN_CUT_DB, VOICE_MAX_GAIN_BOOST_DB)
  if (!allowSoftLimiter) {
    gainDb = Math.min(gainDb, maxPeakDb - measurement.peakDb)
    gainDb = clamp(gainDb, VOICE_MAX_GAIN_CUT_DB, VOICE_MAX_GAIN_BOOST_DB)
  }

  const projectedPeakDb = measurement.peakDb + gainDb
  const needsPeakLimiter = allowSoftLimiter && projectedPeakDb > maxPeakDb
  const needsNormalization =
    Math.abs(gainDb) >= VOICE_LUFS_TOLERANCE_DB || measurement.peakDb > maxPeakDb + 0.1

  return {
    gainDb: Number(gainDb.toFixed(2)),
    gainLinear: Math.pow(10, gainDb / 20),
    needsNormalization,
    needsPeakLimiter,
  }
}

export function applyGainAndCeiling(
  channels: readonly Float32Array[],
  gainLinear: number,
  maxPeakDb = VOICE_MAX_PEAK_DBFS,
): void {
  const peakLimit = Math.pow(10, maxPeakDb / 20)
  const kneeStart = Math.pow(10, (maxPeakDb - 1.0) / 20)
  const kneeRange = Math.max(1e-6, peakLimit - kneeStart)

  let hasPeakAboveLimit = false
  for (let c = 0; c < channels.length; c++) {
    const ch = channels[c]!
    for (let i = 0; i < ch.length; i++) {
      const scaled = (ch[i] ?? 0) * gainLinear
      ch[i] = scaled
      if (Math.abs(scaled) > peakLimit) {
        hasPeakAboveLimit = true
      }
    }
  }

  if (!hasPeakAboveLimit) return

  // Sanftes Soft-Knee-Ceiling nur für seltene Transienten oberhalb des Knee-Thresholds (kein Clipping, kein Pumpen)
  for (let c = 0; c < channels.length; c++) {
    const ch = channels[c]!
    for (let i = 0; i < ch.length; i++) {
      const v = ch[i] ?? 0
      const abs = Math.abs(v)
      if (abs > kneeStart) {
        const excess = abs - kneeStart
        const compressed = kneeStart + kneeRange * Math.tanh(excess / kneeRange)
        ch[i] = v >= 0 ? Math.min(peakLimit, compressed) : -Math.min(peakLimit, compressed)
      }
    }
  }
}

export function normalizeVoiceChannelsToLufs(
  channels: readonly Float32Array[],
  sampleRate: number,
  opts?: { targetLufs?: number; maxPeakDb?: number },
): { measuredLufs: number | null; gainDb: number; applied: boolean } {
  const measurement = measureIntegratedLufs(channels, sampleRate)
  const plan = computeVoiceNormalizationGainDb(measurement, {
    targetLufs: opts?.targetLufs,
    maxPeakDb: opts?.maxPeakDb,
    allowSoftLimiter: true,
  })
  if (!plan.needsNormalization) {
    return { measuredLufs: measurement.lufs, gainDb: 0, applied: false }
  }
  applyGainAndCeiling(channels, plan.gainLinear, opts?.maxPeakDb ?? VOICE_MAX_PEAK_DBFS)
  return { measuredLufs: measurement.lufs, gainDb: plan.gainDb, applied: true }
}

/**
 * Normalisiert mehrere zusammengehörende Sprach-Clips (z. B. satzweise Longform-Takes)
 * mit einem einheitlichen globalen Gain auf -15.0 LUFS, sodass keine Lautstärkesprünge zwischen Sätzen entstehen.
 */
export function normalizeMultiClipVoiceBuffers(
  clips: readonly { channels: Float32Array[]; sampleRate: number }[],
  opts?: { targetLufs?: number; maxPeakDb?: number },
): { measuredLufs: number | null; gainDb: number; applied: boolean } {
  if (!clips.length) return { measuredLufs: null, gainDb: 0, applied: false }

  const allBlockPowers: number[] = []
  let maxPeakLinear = 0
  for (const clip of clips) {
    const { blockPowers, peakLinear } = computeClipBlockEnergies(clip.channels, clip.sampleRate)
    for (let i = 0; i < blockPowers.length; i++) allBlockPowers.push(blockPowers[i]!)
    if (peakLinear > maxPeakLinear) maxPeakLinear = peakLinear
  }

  const lufs = integratedLufsFromBlockPowers(allBlockPowers)
  const peakDb = maxPeakLinear > 1e-9 ? Number((20 * Math.log10(maxPeakLinear)).toFixed(2)) : -96
  const plan = computeVoiceNormalizationGainDb(
    { lufs, peakDb },
    { targetLufs: opts?.targetLufs, maxPeakDb: opts?.maxPeakDb, allowSoftLimiter: true },
  )

  if (!plan.needsNormalization) {
    return { measuredLufs: lufs, gainDb: 0, applied: false }
  }

  const ceiling = opts?.maxPeakDb ?? VOICE_MAX_PEAK_DBFS
  for (const clip of clips) {
    applyGainAndCeiling(clip.channels, plan.gainLinear, ceiling)
  }

  return { measuredLufs: lufs, gainDb: plan.gainDb, applied: true }
}

/** Parst Standard-RIFF/WAVE 16-bit PCM (Mono/Stereo/Multichannel) robust in normalisierte Float32-Kanäle. */
export function parsePcm16WavToChannels(
  wavBuf: Buffer,
): { channels: Float32Array[]; sampleRate: number } | null {
  if (wavBuf.length < 44) return null
  if (wavBuf.toString('ascii', 0, 4) !== 'RIFF' || wavBuf.toString('ascii', 8, 12) !== 'WAVE') {
    return null
  }

  let audioFormat = 0
  let numChannels = 0
  let sampleRate = 0
  let bitsPerSample = 0
  let dataStart = -1
  let dataSize = 0

  let pos = 12
  while (pos + 8 <= wavBuf.length) {
    const id = wavBuf.toString('ascii', pos, pos + 4)
    const size = wavBuf.readUInt32LE(pos + 4)
    const bodyStart = pos + 8
    const bodyEnd = Math.min(wavBuf.length, bodyStart + size)
    if (id === 'fmt ' && bodyEnd - bodyStart >= 16) {
      audioFormat = wavBuf.readUInt16LE(bodyStart)
      numChannels = wavBuf.readUInt16LE(bodyStart + 2)
      sampleRate = wavBuf.readUInt32LE(bodyStart + 4)
      bitsPerSample = wavBuf.readUInt16LE(bodyStart + 14)
    } else if (id === 'data') {
      dataStart = bodyStart
      dataSize = bodyEnd - bodyStart
      break
    }
    pos = bodyStart + size + (size % 2)
  }

  if (
    audioFormat !== 1 ||
    numChannels < 1 ||
    numChannels > 8 ||
    sampleRate < 8000 ||
    bitsPerSample !== 16 ||
    dataStart < 0 ||
    dataSize < numChannels * 2
  ) {
    return null
  }

  const frameSize = numChannels * 2
  const frameCount = Math.floor(dataSize / frameSize)
  if (frameCount <= 0) return null

  const channels = Array.from({ length: numChannels }, () => new Float32Array(frameCount))
  let offset = dataStart
  for (let i = 0; i < frameCount; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = wavBuf.readInt16LE(offset)
      channels[c]![i] = sample < 0 ? sample / 0x8000 : sample / 0x7fff
      offset += 2
    }
  }

  return { channels, sampleRate }
}
