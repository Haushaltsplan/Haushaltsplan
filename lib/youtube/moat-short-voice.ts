/** ElevenLabs-Wortzeiten aus Zeichen-Alignment — client- und servertauglich. */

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
  const flush = () => {
    const text = buf.trim()
    if (text) out.push({ text, startMs: Math.round(start * 1000), endMs: Math.round(end * 1000) })
    buf = ''
  }
  for (let i = 0; i < characters.length; i++) {
    const ch = characters[i] ?? ''
    const s = Number(starts[i])
    const e = Number(ends[i])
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
