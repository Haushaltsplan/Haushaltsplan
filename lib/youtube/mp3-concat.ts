/**
 * Reine TypeScript-MP3-Bereinigung & saubere Chunk-Konkatenation (browser- & Node-sicher, ohne FFmpeg).
 *
 * Hintergrund: ElevenLabs liefert pro Chunk ein eigenes MP3 mit ID3v2-Header und einem LAME `Info`/`Xing`-
 * Header-Frame (enthält die Chunk-Frame-Anzahl). Beim naiven `Buffer.concat` liest Chrome `<audio>` bzw.
 * `AudioContext.decodeAudioData()` das `Info`/`Xing`-Frame von Chunk 0 und stoppt die Wiedergabe exakt am
 * Ende von Chunk 0 — die restliche Hälfte des Kapitels läuft lautlos weiter!
 *
 * Diese Helfer parsen MPEG-1 / MPEG-2 / MPEG-2.5 Layer III Frames exakt, entfernen ALLE ID3v2-Tags,
 * trailing ID3v1-Tags sowie ALLE `Xing`/`Info`/`VBRI`-Metadaten-Frames und fügen nur echte Audio-Frames
 * lückenlos zusammen.
 */

const MPEG1_L3_BITRATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0] as const
const MPEG2_L3_BITRATES = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0] as const

const SAMPLE_RATES: Record<number, readonly [number, number, number, number]> = {
  3: [44100, 48000, 32000, 0], // MPEG 1
  2: [22050, 24000, 16000, 0], // MPEG 2
  0: [11025, 12000, 8000, 0], // MPEG 2.5
}

interface ParsedFrame {
  offset: number
  length: number
  isMeta: boolean
}

function id3v2LengthAt(bytes: Uint8Array, offset: number): number {
  if (offset + 10 > bytes.length) return 0
  if (bytes[offset] !== 0x49 || bytes[offset + 1] !== 0x44 || bytes[offset + 2] !== 0x33) return 0
  const b6 = bytes[offset + 6]!
  const b7 = bytes[offset + 7]!
  const b8 = bytes[offset + 8]!
  const b9 = bytes[offset + 9]!
  if ((b6 | b7 | b8 | b9) & 0x80) return 0
  const size = (b6 << 21) | (b7 << 14) | (b8 << 7) | b9
  const hasFooter = (bytes[offset + 5]! & 0x10) !== 0
  return Math.min(bytes.length - offset, 10 + size + (hasFooter ? 10 : 0))
}

function hasId3v1Tail(bytes: Uint8Array): boolean {
  if (bytes.length < 128) return false
  const start = bytes.length - 128
  return bytes[start] === 0x54 && bytes[start + 1] === 0x41 && bytes[start + 2] === 0x47 // "TAG"
}

function parseMpegFrameHeader(
  bytes: Uint8Array,
  offset: number,
): { length: number; versionId: number; channelMode: number } | null {
  if (offset + 4 > bytes.length) return null
  const b0 = bytes[offset]!
  const b1 = bytes[offset + 1]!
  const b2 = bytes[offset + 2]!
  const b3 = bytes[offset + 3]!

  if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) return null

  const versionId = (b1 >> 3) & 0x03 // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5, 1 = reserved
  const layer = (b1 >> 1) & 0x03 // 1 = Layer III
  if (versionId === 1 || layer !== 1) return null

  const bitrateIdx = (b2 >> 4) & 0x0f
  const sampleIdx = (b2 >> 2) & 0x03
  const padding = (b2 >> 1) & 0x01
  if (bitrateIdx === 0 || bitrateIdx === 15 || sampleIdx === 3) return null

  const bitrateKbps = versionId === 3 ? MPEG1_L3_BITRATES[bitrateIdx]! : MPEG2_L3_BITRATES[bitrateIdx]!
  const srTable = SAMPLE_RATES[versionId]
  const sampleRate = srTable ? srTable[sampleIdx]! : 0
  if (!bitrateKbps || !sampleRate) return null

  const coeff = versionId === 3 ? 144 : 72
  const length = Math.floor((coeff * bitrateKbps * 1000) / sampleRate) + padding
  if (length < 24 || offset + length > bytes.length) return null

  const channelMode = (b3 >> 6) & 0x03 // 3 = mono
  return { length, versionId, channelMode }
}

function matchesAscii4(bytes: Uint8Array, pos: number, a: number, b: number, c: number, d: number): boolean {
  if (pos + 4 > bytes.length) return false
  return bytes[pos] === a && bytes[pos + 1] === b && bytes[pos + 2] === c && bytes[pos + 3] === d
}

function isXingInfoVbriTagAt(bytes: Uint8Array, pos: number): boolean {
  return (
    matchesAscii4(bytes, pos, 0x58, 0x69, 0x6e, 0x67) || // "Xing"
    matchesAscii4(bytes, pos, 0x49, 0x6e, 0x66, 0x6f) || // "Info"
    matchesAscii4(bytes, pos, 0x56, 0x42, 0x52, 0x49) // "VBRI"
  )
}

function isMetadataFrame(bytes: Uint8Array, offset: number, length: number, versionId: number, channelMode: number): boolean {
  const isMono = channelMode === 3
  const sideInfoSize = versionId === 3 ? (isMono ? 17 : 32) : isMono ? 9 : 17
  const xingOffset = offset + 4 + sideInfoSize
  const vbriOffset = offset + 4 + 32

  if (xingOffset + 4 <= offset + length && isXingInfoVbriTagAt(bytes, xingOffset)) return true
  if (vbriOffset + 4 <= offset + length && isXingInfoVbriTagAt(bytes, vbriOffset)) return true

  // Fallback: ersten 64 Bytes des Frame-Payloads auf Xing/Info/VBRI prüfen
  const scanEnd = Math.min(offset + length - 4, offset + 4 + 64)
  for (let p = offset + 4; p <= scanEnd; p++) {
    if (isXingInfoVbriTagAt(bytes, p)) return true
  }
  return false
}

function walkMp3Frames(bytes: Uint8Array): { frames: ParsedFrame[]; metaCount: number } {
  const end = hasId3v1Tail(bytes) ? bytes.length - 128 : bytes.length
  const frames: ParsedFrame[] = []
  let metaCount = 0
  let o = 0

  while (o < end) {
    // ID3v2-Header am Anfang oder mitten im konkatenierten Stream überspringen
    const id3Len = id3v2LengthAt(bytes, o)
    if (id3Len > 0) {
      o += id3Len
      continue
    }

    const hdr = parseMpegFrameHeader(bytes, o)
    if (hdr && o + hdr.length <= end) {
      // Verifikation: nächste Position ist gültiges Stream-Ende, nächster MPEG-Sync oder ID3v2
      const next = o + hdr.length
      const nextOk =
        next === end ||
        parseMpegFrameHeader(bytes, next) !== null ||
        id3v2LengthAt(bytes, next) > 0 ||
        (frames.length > 0 && next + 4 > end)

      if (nextOk) {
        const isMeta = isMetadataFrame(bytes, o, hdr.length, hdr.versionId, hdr.channelMode)
        if (isMeta) metaCount += 1
        frames.push({ offset: o, length: hdr.length, isMeta })
        o = next
        continue
      }
    }

    o += 1
  }

  return { frames, metaCount }
}

function joinUint8Arrays(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0
  for (const p of parts) total += p.byteLength
  const out = new Uint8Array(total)
  let pos = 0
  for (const p of parts) {
    out.set(p, pos)
    pos += p.byteLength
  }
  return out
}

/** Zählt alle `Xing`/`Info`/`VBRI`-Metadaten-Frames im MP3-Stream. */
export function zaehleMp3MetaFrames(bytes: Uint8Array): number {
  if (bytes.byteLength < 32) return 0
  return walkMp3Frames(bytes).metaCount
}

/**
 * Entfernt alle ID3v2-Header, trailing ID3v1-Tags sowie alle `Xing`/`Info`/`VBRI`-Frames.
 * Falls keine gültigen MPEG-Layer-III-Frames erkannt werden, wird der Input unverändert zurückgegeben.
 */
export function strippeMp3MetaFrames(bytes: Uint8Array): Uint8Array {
  if (bytes.byteLength < 32) return bytes
  const { frames } = walkMp3Frames(bytes)
  const audioFrames = frames.filter((f) => !f.isMeta)
  if (audioFrames.length === 0) return bytes

  const totalLen = audioFrames.reduce((sum, f) => sum + f.length, 0)
  const out = new Uint8Array(totalLen)
  let pos = 0
  for (const f of audioFrames) {
    out.set(bytes.subarray(f.offset, f.offset + f.length), pos)
    pos += f.length
  }
  return out
}

/** Bereinigt jeden MP3-Chunk einzeln und fügt nur die reinen Audio-Frames nahtlos zusammen. */
export function verbindeMp3ChunksSauber(chunks: readonly Uint8Array[]): Uint8Array {
  if (chunks.length === 0) return new Uint8Array(0)
  const cleaned = chunks.map((chunk) => strippeMp3MetaFrames(chunk))
  return cleaned.length === 1 ? cleaned[0]! : joinUint8Arrays(cleaned)
}

/**
 * Bereinigt ein bereits konkateniertes MP3 (z. B. aus dem Cloud-Cache).
 * Fast-Path: Gibt den Input unverändert zurück, falls keine `Xing`/`Info`/`VBRI`-Frames enthalten sind
 * und kein ID3v2-/ID3v1-Tag bereinigt werden muss.
 */
export function bereinigeKonkateniertesMp3(bytes: Uint8Array): Uint8Array {
  if (bytes.byteLength < 32) return bytes
  const { frames, metaCount } = walkMp3Frames(bytes)
  if (frames.length === 0) return bytes
  if (metaCount === 0 && id3v2LengthAt(bytes, 0) === 0 && !hasId3v1Tail(bytes)) {
    return bytes
  }
  const audioFrames = frames.filter((f) => !f.isMeta)
  if (audioFrames.length === 0) return bytes

  const totalLen = audioFrames.reduce((sum, f) => sum + f.length, 0)
  const out = new Uint8Array(totalLen)
  let pos = 0
  for (const f of audioFrames) {
    out.set(bytes.subarray(f.offset, f.offset + f.length), pos)
    pos += f.length
  }
  return out
}

/** Erzeugt ein exakt geschnittenes `ArrayBuffer` (z. B. für Web Audio `ctx.decodeAudioData`). */
export function toCleanArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}
