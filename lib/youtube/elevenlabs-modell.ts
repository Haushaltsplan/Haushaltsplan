/** Gemeinsames ElevenLabs-Modell für Long-Form und Moat-Shorts. */

export const ELEVENLABS_MODELL_STANDARD = 'eleven_v4'
export const ELEVENLABS_V4_STABILITY_DEFAULT = 0.54
export const ELEVENLABS_V4_STABILITY_MIN = 0.44
export const ELEVENLABS_V4_STABILITY_MAX = 0.68
export const ELEVENLABS_V4_SIMILARITY_DEFAULT = 0.72
export const ELEVENLABS_V4_CLONE_STRENGTH_PVC = 0.45

export function elevenLabsModell(): string {
  return process.env.ELEVENLABS_MODEL_ID?.trim() || ELEVENLABS_MODELL_STANDARD
}

/** v4 kennt nur Stability, Similarity, use_speaker_boost und (bei PVC) clone_strength — KEIN style, KEIN speed, KEIN SSML. */
export function elevenLabsIstV4Familie(modell = elevenLabsModell()): boolean {
  return /^eleven_v4/i.test(modell)
}

/** Entfernt veraltete SSML-XML-Tags (<break .../>, <speak>, <phoneme>, <prosody>, etc.), da Eleven v4 Audio-Tags nutzt. */
export function entferneSsmlTags(raw: string): string {
  if (!raw) return ''
  return raw
    .replace(/<\/\s*(?:speak|break|phoneme|prosody|emphasis|say-as|sub|lang|voice|audio|p|s)\b[^>]*>/gi, '')
    .replace(/<\s*(?:speak|break|phoneme|prosody|emphasis|say-as|sub|lang|voice|audio|p|s)\b[^>]*\/?>/gi, ' ')
    .replace(/<[^>\n]{1,120}\/>/g, ' ')
    .replace(/[ \t]+([,.;:!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

export function klemmeV4Stability(v: number | undefined | null, fallback = ELEVENLABS_V4_STABILITY_DEFAULT): number {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.round(Math.min(ELEVENLABS_V4_STABILITY_MAX, Math.max(ELEVENLABS_V4_STABILITY_MIN, n)) * 100) / 100
}

export function elevenLabsVoiceSettings(opts: {
  stability?: number
  similarity?: number
  style?: number
  speed?: number
  cloneStrength?: number | null
  modell?: string
}): Record<string, number | boolean> {
  const istV4 = elevenLabsIstV4Familie(opts.modell)
  const rawStab = Number(opts.stability)
  const stability = istV4
    ? klemmeV4Stability(rawStab, ELEVENLABS_V4_STABILITY_DEFAULT)
    : Number.isFinite(rawStab)
      ? Math.min(1, Math.max(0, rawStab))
      : ELEVENLABS_V4_STABILITY_DEFAULT
  const rawSim = Number(opts.similarity)
  const similarity = Number.isFinite(rawSim) ? Math.min(1, Math.max(0, rawSim)) : ELEVENLABS_V4_SIMILARITY_DEFAULT

  const settings: Record<string, number | boolean> = {
    stability,
    similarity_boost: similarity,
    use_speaker_boost: true,
  }

  if (istV4) {
    // Eleven v4 unterstützt bei PVC optional `clone_strength`, aber niemals `style` oder `speed`.
    if (opts.cloneStrength != null && Number.isFinite(opts.cloneStrength)) {
      settings.clone_strength = Math.round(Math.min(1, Math.max(0, opts.cloneStrength)) * 100) / 100
    }
  } else {
    if (opts.style != null && Number.isFinite(opts.style)) settings.style = opts.style
    if (opts.speed != null && Number.isFinite(opts.speed)) settings.speed = opts.speed
  }
  return settings
}

const pvcCompatCache = new Map<string, number | null>()

/**
 * Prüft anhand des Voice-Metadaten-Endpunkts (oder `ELEVENLABS_CLONE_STRENGTH`),
 * ob ein Professional Voice Clone (PVC) vorliegt und `clone_strength: 0.2` gesetzt werden soll.
 */
export async function pruefePvcVoiceKompatibilitaet(voiceId: string, apiKey: string): Promise<number | null> {
  const override = process.env.ELEVENLABS_CLONE_STRENGTH?.trim().toLowerCase()
  if (override === '0' || override === 'false' || override === 'off') return null
  if (override) {
    const n = Number(override)
    if (Number.isFinite(n) && n > 0 && n <= 1) return Math.round(n * 100) / 100
  }

  const key = voiceId.trim()
  if (!key || !apiKey.trim()) return null
  if (pvcCompatCache.has(key)) return pvcCompatCache.get(key) ?? null

  try {
    const res = await fetch(`https://api.elevenlabs.io/v1/voices/${encodeURIComponent(key)}`, {
      method: 'GET',
      headers: { 'xi-api-key': apiKey.trim(), Accept: 'application/json' },
      signal: AbortSignal.timeout(5_000),
    })
    if (!res.ok) {
      pvcCompatCache.set(key, null)
      return null
    }
    const data = (await res.json()) as { category?: string }
    const result = data.category === 'professional' ? ELEVENLABS_V4_CLONE_STRENGTH_PVC : null
    pvcCompatCache.set(key, result)
    return result
  } catch {
    pvcCompatCache.set(key, null)
    return null
  }
}
