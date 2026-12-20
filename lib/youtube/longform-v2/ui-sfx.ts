/**
 * Prozedurale, sehr dezente UI-Soundeffekte (KEINE Hintergrundmusik, KEINE Loops!).
 * - Erzeugt reine PCM16-WAV-Buffer (42–175 ms) ohne externe Dateien oder Node-`Buffer`-Abhängigkeit.
 * - Pegel streng im Bereich -26 bis -20 dB (Standard: -23 dB).
 * - 100 % Browser-/Remotion-/Lambda-/Node-kompatibel.
 */

export type UiSfxKind = 'soft-pop' | 'whoosh' | 'subtle-tick'

export const UI_SFX_GAIN_DB_MIN = -26
export const UI_SFX_GAIN_DB_MAX = -20
export const UI_SFX_DEFAULT_DB = -23

const KIND_OFFSET_DB: Record<UiSfxKind, number> = {
  'soft-pop': 1, // -22 dB bei Standard -23 dB
  whoosh: -1, // -24 dB bei Standard -23 dB
  'subtle-tick': -2, // -25 dB bei Standard -23 dB
}

export function klemmeUiSfxDb(db: number): number {
  if (!Number.isFinite(db)) return UI_SFX_DEFAULT_DB
  return Math.max(UI_SFX_GAIN_DB_MIN, Math.min(UI_SFX_GAIN_DB_MAX, db))
}

export function dbZuLinear(db: number): number {
  return Math.pow(10, klemmeUiSfxDb(db) / 20)
}

export function uiSfxVolumenFuerTyp(kind: UiSfxKind, baseDb = UI_SFX_DEFAULT_DB): number {
  return dbZuLinear(baseDb + KIND_OFFSET_DB[kind])
}

function writeAscii(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i))
  }
}

/** Deterministischer LCG für reproduzierbares, sauberes Rauschen (Whoosh). */
function makeSeededRand(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return (s / 0xffffffff) * 2 - 1
  }
}

export function erzeugeUiSfxWavBuffer(kind: UiSfxKind, sampleRate = 22050): Uint8Array {
  const durationSec = kind === 'whoosh' ? 0.175 : kind === 'soft-pop' ? 0.095 : 0.042
  const numSamples = Math.max(256, Math.round(sampleRate * durationSec))
  const dataBytes = numSamples * 2
  const out = new Uint8Array(44 + dataBytes)
  const view = new DataView(out.buffer)

  // RIFF/WAVE PCM16 mono Header
  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true) // Subchunk1Size (PCM)
  view.setUint16(20, 1, true) // AudioFormat (PCM)
  view.setUint16(22, 1, true) // NumChannels (Mono)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // ByteRate
  view.setUint16(32, 2, true) // BlockAlign
  view.setUint16(34, 16, true) // BitsPerSample
  writeAscii(view, 36, 'data')
  view.setUint32(40, dataBytes, true)

  const rand = makeSeededRand(0x41475931)
  let lp1 = 0
  let lp2 = 0
  let phase = 0

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate
    const u = i / Math.max(1, numSamples - 1)
    let sample = 0

    if (kind === 'soft-pop') {
      // Warmer, kurzer Pitch-Drop ohne Klick
      const freq = 340 * Math.pow(0.38, u)
      phase += (2 * Math.PI * freq) / sampleRate
      const env = Math.sin(Math.min(1, u / 0.14) * (Math.PI / 2)) * Math.exp(-u * 4.4)
      sample = Math.sin(phase) * env * 0.72
    } else if (kind === 'whoosh') {
      // Sanft gefilterter Luft-Swell (weiches Glocken-Envelope)
      const white = rand()
      const cutoff = 0.04 + 0.16 * Math.sin(u * Math.PI)
      lp1 += cutoff * (white - lp1)
      lp2 += cutoff * (lp1 - lp2)
      const env = Math.pow(Math.sin(u * Math.PI), 1.65)
      sample = lp2 * env * 1.45
    } else {
      // Sehr feiner, gedämpfter Tick
      const env = Math.sin(Math.min(1, u / 0.08) * (Math.PI / 2)) * Math.exp(-u * 9.5)
      sample = (Math.sin(2 * Math.PI * 1250 * t) * 0.65 + Math.sin(2 * Math.PI * 2100 * t) * 0.35) * env * 0.6
    }

    const clamped = Math.max(-1, Math.min(1, sample))
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true)
  }

  return out
}

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function bytesToBase64(bytes: Uint8Array): string {
  let result = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!
    const b = i + 1 < bytes.length ? bytes[i + 1]! : 0
    const c = i + 2 < bytes.length ? bytes[i + 2]! : 0
    const triple = (a << 16) | (b << 8) | c
    result += B64_CHARS[(triple >> 18) & 63]!
    result += B64_CHARS[(triple >> 12) & 63]!
    result += i + 1 < bytes.length ? B64_CHARS[(triple >> 6) & 63]! : '='
    result += i + 2 < bytes.length ? B64_CHARS[triple & 63]! : '='
  }
  return result
}

const URI_CACHE: Partial<Record<UiSfxKind, string>> = {}

export function erzeugeUiSfxDataUri(kind: UiSfxKind): string {
  if (!URI_CACHE[kind]) {
    URI_CACHE[kind] = `data:audio/wav;base64,${bytesToBase64(erzeugeUiSfxWavBuffer(kind))}`
  }
  return URI_CACHE[kind]!
}
