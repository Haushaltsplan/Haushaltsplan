/** ElevenLabs-Wortzeiten aus Zeichen-Alignment + Skalierung nach FFmpeg-`atempo` — client- und servertauglich. */

export type VoiceWort = {
  text: string
  startMs: number
  endMs: number
}

export function woerterAusZeichen(
  characters: string[],
  starts: number[],
  ends: number[],
): VoiceWort[] {
  const out: VoiceWort[] = []
  let buf = ''
  let start = 0
  let end = 0
  let inBracketTag = false

  const flush = () => {
    const text = buf.replace(/\[[^\]]*\]/g, '').trim()
    if (text) out.push({ text, startMs: Math.round(start * 1000), endMs: Math.round(end * 1000) })
    buf = ''
  }

  for (let i = 0; i < characters.length; i++) {
    const ch = characters[i] ?? ''
    const s = Number(starts[i])
    const e = Number(ends[i])

    // Inline-Audio-Tags wie [curious], [calm, measured], [pause] niemals in Remotion-Captions aufnehmen
    if (ch === '[') {
      flush()
      inBracketTag = true
      continue
    }
    if (inBracketTag) {
      if (ch === ']') inBracketTag = false
      continue
    }

    if (!Number.isFinite(s) || !Number.isFinite(e)) continue
    if (/\s/.test(ch)) {
      flush()
      continue
    }
    if (!buf) start = s
    buf += ch
    end = e
  }
  flush()
  return out
}

/**
 * Skaliert gemessene Alignment-Wort-Timestamps exakt auf die beschleunigte Audio-Länge (`atempo`),
 * nachdem FFmpeg die Audio-Datei bereits vorab beschleunigt hat.
 */
export function skaliereWordTimingsNachAtempo<T extends VoiceWort>(
  woerter: T[],
  rawDurationMs: number,
  actualAcceleratedMs: number,
): T[] {
  if (!woerter.length || rawDurationMs <= 0 || actualAcceleratedMs <= 0) return woerter
  const factor = actualAcceleratedMs / rawDurationMs
  if (Math.abs(factor - 1) < 0.002) return woerter
  return woerter.map((w) => {
    const startMs = Math.max(0, Math.min(actualAcceleratedMs, Math.round(w.startMs * factor)))
    const endMs = Math.max(startMs, Math.min(actualAcceleratedMs, Math.round(w.endMs * factor)))
    return { ...w, startMs, endMs }
  })
}
